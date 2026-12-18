// Teste de ponta a ponta do site com navegador real (Playwright), contra o
// mini-Supabase local. Usa APENAS dados fictícios de teste.
import { createRequire } from 'node:module';
// Usa o Playwright instalado na máquina (NODE_PATH) ou no projeto
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import path from 'node:path';

const SITE = process.env.SITE || 'http://localhost:5173';
const API = 'http://localhost:54321';
const ANON = process.env.ANON_KEY;
const SAIDA = process.env.SAIDA || './capturas';
fs.mkdirSync(SAIDA, { recursive: true });
let falhas = 0;
const visivel = (loc, t = 6000) => loc.first().waitFor({ timeout: t }).then(() => true, () => false);
const linhas = async (pg, n) => { for (let i = 0; i < 30; i++) { if ((await pg.locator('table.tabela tbody tr').count()) === n) return true; await pg.waitForTimeout(100); } return false; };
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };

// Imagem fictícia de comprovante (PNG gerado no navegador)
const browser = await chromium.launch();
const pg0 = await browser.newPage();
const pngBase64 = await pg0.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 420; c.height = 560;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 420, 560);
  x.fillStyle = '#111'; x.font = 'bold 26px sans-serif'; x.fillText('COMPROVANTE PIX', 60, 70);
  x.font = '20px sans-serif'; x.fillText('DADOS FICTÍCIOS DE TESTE', 60, 120);
  x.fillText('Valor: R$ 321,00', 60, 200); x.fillText('Data: 10/11/2026', 60, 240); x.fillText('Para: Loja Teste', 60, 280);
  return c.toDataURL('image/png').split(',')[1];
});
await pg0.close();
const arqImg = path.resolve(SAIDA, 'comprovante-teste.png');
fs.writeFileSync(arqImg, Buffer.from(pngBase64, 'base64'));

// Robô cria uma despesa pendente com comprovante (simula o agente local)
const tokRobo = (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: 'robo@teste.local', password: 'senha-teste-123' }) })).json()).access_token;
const h = { apikey: ANON, authorization: `Bearer ${tokRobo}`, 'content-type': 'application/json', prefer: 'return=representation' };
const obras = await (await fetch(`${API}/rest/v1/obras?select=id,nome`, { headers: h })).json();
const na = obras.find((o) => o.nome === 'NOVA ALVORADA').id;
const [pend] = await (await fetch(`${API}/rest/v1/despesas`, { method: 'POST', headers: h, body: JSON.stringify({
  origem: 'whatsapp_web', obra_sugerida_id: na, valor: 321, data_despesa: '2026-11-10', fornecedor: 'Loja Teste', descricao: 'Pix Loja Teste',
  remetente: 'Fulano (teste)', mensagem_data: '2026-11-10T13:20:00Z', mensagem_texto: 'material nova alvorada', mensagem_chave: `e2e-${Date.now()}`,
  confianca: 0.82, texto_extraido: 'COMPROVANTE PIX\nValor: R$ 321,00', dados_extraidos: { motivos: ['imagem com palavras de comprovante', 'valor em reais encontrado'] } }) })).json();
const caminho = `${pend.id}/teste.png`;
await fetch(`${API}/storage/v1/object/comprovantes/${caminho}`, { method: 'POST', headers: { ...h, 'content-type': 'image/png' }, body: fs.readFileSync(arqImg) });
await fetch(`${API}/rest/v1/comprovantes`, { method: 'POST', headers: h, body: JSON.stringify({ despesa_id: pend.id, storage_path: caminho, nome_arquivo: 'teste.png', mime_type: 'image/png', hash_sha256: `e2e-${Date.now()}` }) });

const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
const p = await ctx.newPage();
const errosConsole = [];
p.on('pageerror', (e) => errosConsole.push(e.message));

// 1. Rota interna sem login → vai para o login
await p.goto(`${SITE}/despesas`);
await p.waitForURL('**/login');
ok(true, 'rota interna sem login redireciona para /login');
await p.fill('#email', 'admin@teste.local'); await p.fill('#senha', 'errada'); await p.click('button:has-text("Entrar")');
ok(await visivel(p.getByText('E-mail ou senha incorretos')), 'senha errada mostra mensagem clara');
await p.fill('#senha', 'senha-teste-123'); await p.click('button:has-text("Entrar")');
await p.getByRole('heading', { name: 'Painel financeiro' }).waitFor();
ok(true, 'login com sucesso abre o painel');
ok(await visivel(p.getByText('aguardando conferência')), 'painel avisa que há despesa pendente');

// 2. Lançamento manual com comprovante
await p.click('button:has-text("Nova despesa")');
await p.selectOption('#f-obra', { label: 'NOVA ALVORADA' });
await p.selectOption('#f-cat', { label: 'Material de construção' });
await p.fill('#f-valor', '1.250,90'); await p.fill('#f-data', '2026-12-05');
await p.fill('#f-desc', 'Cimento e areia (teste)'); await p.fill('#f-forn', 'Depósito Teste');
await p.selectOption('#f-pag', 'PIX');
await p.setInputFiles('input[type=file]', arqImg);
await p.click('.modal button:has-text("Salvar")');
await p.getByText('Despesa confirmada.').waitFor();
ok(true, 'despesa manual salva e confirmada com comprovante');
await p.waitForTimeout(500);
ok((await p.locator('.kpi-valor').first().innerText()).includes('1.250,90'), 'total do painel mostra R$ 1.250,90');

// 3. Mesmo comprovante de novo → bloqueado; mesmo valor/data → aviso de duplicidade
await p.click('button:has-text("Nova despesa")');
await p.selectOption('#f-obra', { label: 'COLINA' });
await p.fill('#f-valor', '1250,90'); await p.fill('#f-data', '2026-12-06');
await p.click('.modal button:has-text("Salvar")');
ok(await visivel(p.getByText('Possível despesa repetida')), 'aviso de possível duplicidade (mesmo valor, data próxima)');
await p.screenshot({ path: `${SAIDA}/03-aviso-duplicidade.png` });
await p.click('.modal button:has-text("Cancelar")');

// 4. Revisão: confirmar a despesa do robô
await p.click('a.nav-link:has-text("Revisão") >> nth=0');
await p.getByRole('heading', { name: 'Revisão de despesas' }).waitFor();
ok(await visivel(p.getByText('Obra sugerida pela leitura automática')), 'revisão mostra a obra sugerida');
await p.locator('.revisao-imagem img').waitFor({ timeout: 5000 });
ok(true, 'revisão exibe a imagem do comprovante (link temporário do bucket privado)');
await p.screenshot({ path: `${SAIDA}/04-revisao.png` });
await p.selectOption('#f-cat', { label: 'Material de construção' });
await p.click('button:has-text("Confirmar lançamento")');
await p.getByText('Despesa confirmada.').waitFor();
ok(await visivel(p.getByText('Nenhuma despesa aguardando revisão')), 'após confirmar, fila de revisão fica vazia');

// 5. Despesas: filtros e edição
await p.click('a.nav-link:has-text("Despesas") >> nth=0');
await p.locator('table.tabela tbody tr').first().waitFor();
ok(await linhas(p, 2), 'lista de despesas mostra as 2 confirmadas');
await p.selectOption('#d-obra', { label: 'COLINA' });
ok(await visivel(p.getByText('Nenhuma despesa encontrada')), 'filtro por obra: COLINA continua sem despesas (R$ 0,00)');
await p.selectOption('#d-obra', { label: 'NOVA ALVORADA' });
await p.selectOption('#d-mes', { label: 'novembro de 2026' });
ok(await linhas(p, 1), 'filtro por mês funciona');
await p.selectOption('#d-mes', '');
await p.screenshot({ path: `${SAIDA}/05-despesas.png` });

// 6. Detalhe da obra
await p.click('a.nav-link:has-text("Obras") >> nth=0');
await p.screenshot({ path: `${SAIDA}/06-obras.png` });
await p.click('a.cartao:has-text("NOVA ALVORADA")');
await p.getByText('Histórico por mês').waitFor();
ok((await p.locator('.kpi-valor').first().innerText()).includes('1.571,90'), 'Nova Alvorada: total acumulado R$ 1.571,90');
await p.screenshot({ path: `${SAIDA}/07-obra-detalhe.png`, fullPage: true });

// 7. Painel final + celular
await p.click('a.nav-link:has-text("Painel") >> nth=0');
await p.getByText('Comparação entre obras').waitFor();
await p.locator('.grafico svg').first().hover({ position: { x: 600, y: 150 } });
await p.screenshot({ path: `${SAIDA}/01-painel.png`, fullPage: true });

const cel = await browser.newContext({ ...devices['iPhone 13'] });
const pc = await cel.newPage();
await pc.goto(`${SITE}/login`);
await pc.fill('#email', 'membro@teste.local'); await pc.fill('#senha', 'senha-teste-123'); await pc.click('button:has-text("Entrar")');
await pc.getByRole('heading', { name: 'Painel financeiro' }).waitFor();
ok(await pc.locator('.barra-inferior').isVisible(), 'no celular aparece o menu inferior');
const larguraExtra = await pc.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
ok(larguraExtra <= 0, `no celular não há rolagem horizontal na página (${larguraExtra}px)`);
await pc.screenshot({ path: `${SAIDA}/02-painel-celular.png`, fullPage: true });

// 8. Não-membro
const ci = await browser.newContext();
const pi = await ci.newPage();
await pi.goto(`${SITE}/login`);
await pi.fill('#email', 'intruso@teste.local'); await pi.fill('#senha', 'senha-teste-123'); await pi.click('button:has-text("Entrar")');
ok(await visivel(pi.getByText('não tem acesso liberado')), 'conta sem cadastro de membro é barrada no login');

ok(errosConsole.length === 0, `sem erros de JavaScript na página ${errosConsole.join(' | ')}`);
await browser.close();
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTodos os testes de ponta a ponta passaram.');
process.exit(falhas ? 1 : 0);
