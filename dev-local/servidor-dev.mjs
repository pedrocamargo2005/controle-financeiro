// Mini-Supabase LOCAL, somente para desenvolvimento e testes.
// Junta num único endereço (http://localhost:54321), como o Supabase real:
//   /auth/v1/*     -> Supabase Auth (GoTrue) em :9999
//   /rest/v1/*     -> PostgREST em :3000
//   /storage/v1/*  -> Storage SIMULADO (arquivos em ./.storage), que aplica a
//                     mesma regra das políticas: só membros ativos.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const PORTA = 54321;
const SEGREDO = process.env.JWT_SECRET || 'super-secret-jwt-token-with-at-least-32-characters-long';
const PASTA = path.resolve('.storage');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/obras' });

const b64url = (b) => Buffer.from(b).toString('base64url');
export function assinarJwt(payload) {
  const h = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = b64url(JSON.stringify(payload));
  const s = crypto.createHmac('sha256', SEGREDO).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${s}`;
}
function lerJwt(token) {
  const [h, p, s] = (token || '').split('.');
  if (!s) return null;
  const esperado = crypto.createHmac('sha256', SEGREDO).update(`${h}.${p}`).digest('base64url');
  if (s.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(esperado))) return null;
  const dados = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (dados.exp && dados.exp < Date.now() / 1000) return null;
  return dados;
}

async function papelNoBanco(claims) {
  if (!claims || claims.role !== 'authenticated') return { membro: false, pessoa: false };
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await c.query('set local role authenticated');
    const r = await c.query('select public.eh_membro() as membro, public.eh_pessoa() as pessoa');
    await c.query('commit');
    return r.rows[0];
  } finally { c.release(); }
}

function corpo(req) {
  return new Promise((ok) => { const partes = []; req.on('data', (d) => partes.push(d)); req.on('end', () => ok(Buffer.concat(partes))); });
}
function json(res, status, dados) {
  res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
  res.end(JSON.stringify(dados));
}
const caminhoSeguro = (bucket, nome) => {
  const alvo = path.resolve(PASTA, bucket, nome);
  if (!alvo.startsWith(path.resolve(PASTA, bucket) + path.sep)) throw new Error('caminho inválido');
  return alvo;
};
const tokenAssinado = (bucket, nome, exp) =>
  crypto.createHmac('sha256', SEGREDO).update(`${bucket}/${nome}:${exp}`).digest('hex') + '.' + exp;

async function storage(req, res, url) {
  const rota = decodeURIComponent(url.pathname.replace(/^\/storage\/v1/, ''));
  // Download por link assinado (não exige login; o token expira)
  let m = rota.match(/^\/object\/sign\/([^/]+)\/(.+)$/);
  if (req.method === 'GET' && m) {
    const [assinatura, exp] = (url.searchParams.get('token') || '').split('.');
    if (!exp || Number(exp) < Date.now() / 1000 || tokenAssinado(m[1], m[2], exp) !== `${assinatura}.${exp}`)
      return json(res, 400, { error: 'link inválido ou expirado' });
    const arq = caminhoSeguro(m[1], m[2]);
    if (!fs.existsSync(arq)) return json(res, 404, { error: 'não encontrado' });
    const meta = JSON.parse(fs.readFileSync(arq + '.meta.json', 'utf8'));
    res.writeHead(200, { 'content-type': meta.mime, 'access-control-allow-origin': '*' });
    return fs.createReadStream(arq).pipe(res);
  }
  const claims = lerJwt((req.headers.authorization || '').replace(/^Bearer /, ''));
  const { membro, pessoa } = await papelNoBanco(claims);
  if (!membro) return json(res, 403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });

  m = rota.match(/^\/object\/sign\/([^/]+)\/(.+)$/);
  if (req.method === 'POST' && m) {
    const { expiresIn = 60 } = JSON.parse((await corpo(req)).toString() || '{}');
    const exp = Math.floor(Date.now() / 1000) + expiresIn;
    return json(res, 200, { signedURL: `/object/sign/${m[1]}/${encodeURI(m[2])}?token=${tokenAssinado(m[1], m[2], exp)}` });
  }
  m = rota.match(/^\/object\/sign\/([^/]+)$/);
  if (req.method === 'POST' && m) {
    const { expiresIn = 60, paths = [] } = JSON.parse((await corpo(req)).toString());
    const exp = Math.floor(Date.now() / 1000) + expiresIn;
    return json(res, 200, paths.map((p) => ({ path: p, error: null, signedURL: `/object/sign/${m[1]}/${encodeURI(p)}?token=${tokenAssinado(m[1], p, exp)}` })));
  }
  m = rota.match(/^\/object\/(?:authenticated\/)?([^/]+)\/(.+)$/);
  if (req.method === 'POST' && m) {
    const arq = caminhoSeguro(m[1], m[2]);
    if (fs.existsSync(arq) && req.headers['x-upsert'] !== 'true') return json(res, 409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
    let dados = await corpo(req);
    let mime = req.headers['content-type'] || 'application/octet-stream';
    if (mime.startsWith('multipart/form-data')) {
      const limite = '--' + mime.split('boundary=')[1];
      const txt = dados.toString('latin1');
      const parte = txt.split(limite).find((p) => p.includes('filename='));
      const ini = parte.indexOf('\r\n\r\n') + 4;
      mime = (parte.match(/Content-Type: ([^\r\n]+)/i) || [])[1] || 'application/octet-stream';
      dados = Buffer.from(parte.slice(ini, parte.length - 2), 'latin1');
    }
    fs.mkdirSync(path.dirname(arq), { recursive: true });
    fs.writeFileSync(arq, dados);
    fs.writeFileSync(arq + '.meta.json', JSON.stringify({ mime, tamanho: dados.length }));
    return json(res, 200, { Key: `${m[1]}/${m[2]}`, Id: crypto.randomUUID() });
  }
  m = rota.match(/^\/object\/authenticated\/([^/]+)\/(.+)$/);
  if (req.method === 'GET' && m) {
    const arq = caminhoSeguro(m[1], m[2]);
    if (!fs.existsSync(arq)) return json(res, 404, { error: 'não encontrado' });
    res.writeHead(200, { 'access-control-allow-origin': '*' });
    return fs.createReadStream(arq).pipe(res);
  }
  m = rota.match(/^\/object\/([^/]+)$/);
  if (req.method === 'DELETE' && m) {
    if (!pessoa) return json(res, 403, { error: 'sem permissão' });
    const { prefixes = [] } = JSON.parse((await corpo(req)).toString());
    for (const p of prefixes) { const a = caminhoSeguro(m[1], p); fs.rmSync(a, { force: true }); fs.rmSync(a + '.meta.json', { force: true }); }
    return json(res, 200, prefixes.map((name) => ({ name })));
  }
  json(res, 404, { error: `rota de storage não simulada: ${req.method} ${rota}` });
}

function repassar(req, res, porta, prefixo) {
  const destino = req.url.replace(prefixo, '') || '/';
  const p = http.request({ host: '127.0.0.1', port: porta, path: destino, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${porta}` } }, (r) => {
    res.writeHead(r.statusCode, { ...r.headers, 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range, x-total-count' });
    r.pipe(res);
  });
  p.on('error', (e) => json(res, 502, { error: e.message }));
  req.pipe(p);
}

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': req.headers['access-control-request-headers'] || '*',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    });
    return res.end();
  }
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/auth/v1')) return repassar(req, res, 9999, '/auth/v1');
    if (url.pathname.startsWith('/rest/v1')) return repassar(req, res, 3000, '/rest/v1');
    if (url.pathname.startsWith('/storage/v1')) return await storage(req, res, url);
    json(res, 404, { error: 'rota desconhecida' });
  } catch (e) { json(res, 500, { error: e.message }); }
}).listen(PORTA, () => {
  console.log(`Mini-Supabase em http://localhost:${PORTA}`);
  console.log('ANON_KEY=' + assinarJwt({ role: 'anon', iss: 'supabase-local', iat: 1700000000, exp: 2000000000 }));
  console.log('SERVICE_ROLE_KEY=' + assinarJwt({ role: 'service_role', iss: 'supabase-local', iat: 1700000000, exp: 2000000000 }));
});
