// Testa as regras de segurança (RLS) contra o mini-Supabase local.
const URL = process.env.SUPABASE_URL || 'http://localhost:54321';
const ANON = process.env.ANON_KEY;
let falhas = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) falhas++; };

async function login(email) {
  const r = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'senha-teste-123' }),
  });
  return (await r.json()).access_token;
}
const api = (token) => async (metodo, rota, corpo) => {
  const r = await fetch(`${URL}/rest/v1/${rota}`, {
    method: metodo,
    headers: { apikey: ANON, authorization: `Bearer ${token || ANON}`, 'content-type': 'application/json', prefer: 'return=representation' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const txt = await r.text();
  return { status: r.status, dados: txt ? JSON.parse(txt) : null };
};

const anon = api(null);
const admin = api(await login('admin@teste.local'));
const membro = api(await login('membro@teste.local'));
const robo = api(await login('robo@teste.local'));
const intruso = api(await login('intruso@teste.local'));

// Cadastro público desativado
const cad = await fetch(`${URL}/auth/v1/signup`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: 'novo@x.com', password: 'qualquer123' }) });
ok(cad.status >= 400, `criar conta pelo site é bloqueado (HTTP ${cad.status})`);

const r1 = await anon('GET', 'obras?select=*');
ok(r1.status >= 400 || (Array.isArray(r1.dados) && r1.dados.length === 0), `anônimo não vê obras (HTTP ${r1.status})`);
const r2 = await intruso('GET', 'obras?select=*');
ok(Array.isArray(r2.dados) && r2.dados.length === 0, 'conta que não é membro não vê obras');
const r3 = await membro('GET', 'obras?select=nome&order=nome');
ok(r3.dados?.length === 2, `membro vê as 2 obras: ${r3.dados?.map((o) => o.nome).join(', ')}`);

const obras = Object.fromEntries(r3.dados ? (await membro('GET', 'obras?select=id,nome')).dados.map((o) => [o.nome, o.id]) : []);

const r4 = await intruso('POST', 'despesas', { descricao: 'invasão', valor: 10, data_despesa: '2026-01-01', obra_id: obras['COLINA'], status: 'confirmada' });
ok(r4.status >= 400, `não-membro não consegue lançar despesa (HTTP ${r4.status})`);

const r5 = await robo('POST', 'despesas', { descricao: 'teste robô', valor: 50, data_despesa: '2026-01-01', obra_id: obras['COLINA'], status: 'confirmada', origem: 'whatsapp_web' });
ok(r5.status >= 400, `robô NÃO consegue lançar despesa já confirmada (HTTP ${r5.status})`);
const r6 = await robo('POST', 'despesas', { descricao: 'teste robô', valor: 50, data_despesa: '2026-01-01', obra_sugerida_id: obras['COLINA'], origem: 'whatsapp_web', mensagem_chave: 'teste-msg-1' });
ok(r6.status === 201 && r6.dados[0].status === 'pendente_revisao', 'robô lança despesa PENDENTE de revisão');
const r7 = await robo('POST', 'despesas', { descricao: 'repetida', valor: 50, data_despesa: '2026-01-01', origem: 'whatsapp_web', mensagem_chave: 'teste-msg-1' });
ok(r7.status === 409, `a mesma mensagem não é cadastrada duas vezes (HTTP ${r7.status})`);
const idPend = r6.dados?.[0]?.id;
const r8 = await robo('PATCH', `despesas?id=eq.${idPend}`, { status: 'confirmada', obra_id: obras['COLINA'] });
ok(r8.status >= 400 || r8.dados?.length === 0, 'robô não consegue confirmar despesa');

const r9 = await membro('PATCH', `despesas?id=eq.${idPend}`, { status: 'confirmada' });
ok(r9.status >= 400, `não é possível confirmar despesa sem obra (HTTP ${r9.status})`);
const r10 = await membro('PATCH', `despesas?id=eq.${idPend}`, { status: 'confirmada', obra_id: obras['COLINA'] });
ok(r10.status === 200 && r10.dados[0].confirmada_por, 'membro confirma a despesa e o sistema registra quem confirmou');

const r11 = await membro('POST', 'rpc/possiveis_duplicatas', { p_valor: 50, p_data: '2026-01-02' });
ok(r11.dados?.length === 1, 'busca de possível duplicata (mesmo valor, data próxima) funciona');

const r12 = await membro('POST', 'despesas', { descricao: 'valor negativo', valor: -5, data_despesa: '2026-01-01' });
ok(r12.status >= 400, 'valor negativo é recusado');

const r13 = await membro('DELETE', `despesas?id=eq.${idPend}`);
ok(r13.status === 200 && r13.dados.length === 1, 'membro exclui despesa');
const r14 = await membro('GET', `auditoria?registro_id=eq.${idPend}&select=acao&order=id`);
ok(r14.dados?.map((a) => a.acao).join(',') === 'insert,update,delete', `auditoria registrou: ${r14.dados?.map((a) => a.acao).join(', ')}`);
const r15 = await robo('GET', 'auditoria?select=id');
ok(r15.dados?.length === 0, 'robô não lê a auditoria');

const r16 = await membro('POST', 'membros', { user_id: '00000000-0000-0000-0000-000000000000', nome: 'x', email: 'x' });
ok(r16.status >= 400, 'membro comum não cadastra novos membros (só admin)');

// Storage
const tokAdmin = await login('admin@teste.local');
const up = await fetch(`${URL}/storage/v1/object/comprovantes/teste/a.txt`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${await login('intruso@teste.local')}`, 'content-type': 'text/plain' }, body: 'x' });
ok(up.status === 403, 'não-membro não envia comprovante');
const up2 = await fetch(`${URL}/storage/v1/object/comprovantes/teste/a.txt`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${tokAdmin}`, 'content-type': 'text/plain', 'x-upsert': 'true' }, body: 'x' });
ok(up2.status === 200, 'membro envia comprovante');

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTodos os testes de segurança passaram.');
process.exit(falhas ? 1 : 0);
