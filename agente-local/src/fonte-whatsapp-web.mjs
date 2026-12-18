// Leitura do grupo pelo WhatsApp Web, com Playwright.
//
// Segurança da conta:
//  * SOMENTE LEITURA: o agente nunca digita no campo de mensagem nem envia nada.
//  * Usa um perfil de navegador PRÓPRIO (pasta "perfil-whatsapp"), conectado
//    uma única vez como "aparelho conectado" pelo QR Code oficial.
//  * Abre apenas o grupo com o nome EXATO configurado.
//  * Ritmo humano: pausas entre ações, rolagem gradual, poucas leituras (a cada 3 dias).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { config } from './config.mjs';

const require = createRequire(import.meta.url);
const pausa = (min, max = min) => new Promise((r) => setTimeout(r, min + Math.random() * (max - min)));
const URL_WA = 'https://web.whatsapp.com/';

export async function abrirNavegador({ visivel = true } = {}) {
  const { chromium } = require('playwright');
  fs.mkdirSync(config.pastaPerfil, { recursive: true });
  const opcoes = {
    headless: !visivel,
    viewport: { width: 1280, height: 860 },
    locale: 'pt-BR',
    acceptDownloads: true,
    args: ['--disable-blink-features=AutomationControlled'],
  };
  try {
    return await chromium.launchPersistentContext(config.pastaPerfil, { ...opcoes, channel: config.navegador === 'chrome' ? 'chrome' : undefined });
  } catch (e) {
    if (config.navegador !== 'chrome') throw e;
    console.warn('Google Chrome não encontrado; usando o Chromium do Playwright.');
    return chromium.launchPersistentContext(config.pastaPerfil, opcoes);
  }
}

/** Há algum indicador de carregamento visível no WhatsApp? */
async function carregandoAlgo(pagina) {
  return pagina.evaluate(() => {
    const visivel = (el) => el && el.getClientRects().length > 0;
    if ([...document.querySelectorAll('[role="progressbar"], progress, [data-icon*="loading"], [data-icon="spinner"], svg circle[class*="spin"]')].some(visivel)) return true;
    const texto = (document.body.innerText || '').toLowerCase();
    return /carregando (suas )?(conversas|mensagens)|sincronizando|loading (your )?(chats|messages)|syncing/.test(texto);
  }).catch(() => false);
}

/** Espera o WhatsApp terminar de carregar/sincronizar (até ~3 min). */
async function esperarSincronizar(pagina, maxSeg = 180) {
  await pausa(4000);
  for (let s = 0; s < maxSeg; s += 3) {
    if (!(await carregandoAlgo(pagina))) return;
    if (s % 15 === 0) console.log('  aguardando o WhatsApp terminar de carregar...');
    await pausa(3000);
  }
}

/** Espera as mensagens da conversa aberta pararem de mudar (carregamento concluído). */
async function esperarMensagensEstaveis(pagina, maxSeg = 60) {
  let anterior = -1, iguais = 0;
  for (let s = 0; s < maxSeg; s += 2) {
    const n = await pagina.locator('#main div[data-id]').count().catch(() => 0);
    const carregando = await carregandoAlgo(pagina);
    iguais = n === anterior && n > 0 && !carregando ? iguais + 1 : 0;
    if (iguais >= 2) return n;
    anterior = n;
    await pausa(2000);
  }
  return anterior;
}

/** Clica no aviso "carregar mensagens mais antigas", se existir (pede ao celular). */
async function pedirMensagensAntigas(pagina) {
  const botao = pagina.locator('#main').getByText(/(clique|toque) (aqui )?para (obter|carregar|ver) mensagens (mais )?antigas|get older messages|load older messages|carregar mensagens anteriores/i).first();
  if (await botao.isVisible().catch(() => false)) {
    await botao.click().catch(() => {});
    console.log('  pedindo mensagens mais antigas ao celular (pode demorar)...');
    await pausa(8000, 12000);
    return true;
  }
  return false;
}

/** Espera o WhatsApp carregar. Retorna 'conectado' ou 'qrcode'. */
export async function aguardarWhatsApp(pagina, { esperarQrMin = 0 } = {}) {
  await pagina.goto(URL_WA, { waitUntil: 'domcontentloaded' });
  const lista = pagina.locator('#pane-side, [aria-label="Lista de conversas"], [aria-label="Chat list"]').first();
  const qr = pagina.locator('canvas[aria-label], [data-ref] canvas, div[data-ref]').first();
  const fim = Date.now() + 90_000;
  while (Date.now() < fim) {
    if (await lista.isVisible().catch(() => false)) { await esperarSincronizar(pagina); return 'conectado'; }
    if (await qr.isVisible().catch(() => false)) {
      if (!esperarQrMin) return 'qrcode';
      console.log(`\nEscaneie o QR Code com o celular: WhatsApp → Configurações → Aparelhos conectados → Conectar um aparelho.\nAguardando até ${esperarQrMin} minutos...`);
      await lista.waitFor({ timeout: esperarQrMin * 60_000 });
      await esperarSincronizar(pagina);
      return 'conectado';
    }
    await pausa(1000);
  }
  throw new Error('O WhatsApp Web não carregou em 90 segundos.');
}

/** Abre o grupo com nome EXATO (maiúsculas e espaços). */
export async function abrirGrupo(pagina, nome) {
  const busca = pagina.locator('#side [contenteditable="true"], #side input[type="text"], [aria-label="Pesquisar ou começar uma nova conversa"], [aria-label="Caixa de texto de pesquisa"]').first();
  await busca.click();
  await pausa(400, 900);
  await pagina.keyboard.type(nome, { delay: 60 + Math.random() * 60 });
  await pausa(1500, 2500);
  // Resultado com título exatamente igual (comparação sensível a maiúsculas)
  const candidatos = pagina.locator('#pane-side span[title], [aria-label*="esultados"] span[title], #side span[title]');
  const n = await candidatos.count();
  let alvo = null;
  for (let i = 0; i < n; i++) {
    if ((await candidatos.nth(i).getAttribute('title')) === nome) { alvo = candidatos.nth(i); break; }
  }
  if (!alvo) throw new Error(`Grupo "${nome}" não encontrado com o nome exato. Verifique maiúsculas e espaços.`);
  await alvo.click();
  await pausa(1500, 2500);
  // Confere o cabeçalho da conversa aberta
  const titulo = await pagina.locator('#main header span[title], #main header span[dir="auto"]').first().innerText().catch(() => '');
  if (titulo.trim() !== nome) throw new Error(`A conversa aberta ("${titulo}") não é o grupo "${nome}". Nada foi lido.`);
  // Limpa a busca para não deixar texto digitado (Esc)
  await pagina.keyboard.press('Escape').catch(() => {});
  console.log('  grupo aberto; aguardando as mensagens carregarem...');
  await esperarMensagensEstaveis(pagina);
}

/** Lê do DOM as mensagens carregadas (sem baixar imagens). Executado no navegador. */
function lerMensagensNoNavegador() {
  const DIAS = { hoje: 0, ontem: 1 };
  const linhas = new Set(document.querySelectorAll('#main div[data-id]'));
  const nomes = {};
  const resultado = [];
  let dataSeparador = null;
  const formatar = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  // Percorre o painel em ordem, acompanhando os separadores de data ("HOJE", "05/12/2026"...)
  const todos = document.querySelectorAll('#main [role="application"] > div, #main div[data-id], #main span[dir="auto"]');
  const ordem = [...todos];
  for (const el of ordem) {
    if (!el.matches('div[data-id]')) {
      if (el.closest('div[data-id]')) continue; // texto dentro de uma mensagem, não é separador
      const t = (el.innerText || '').trim().toLowerCase();
      if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(t)) dataSeparador = t;
      else if (t in DIAS) { const d = new Date(); d.setDate(d.getDate() - DIAS[t]); dataSeparador = formatar(d); }
      continue;
    }
    if (!linhas.has(el) || el.querySelector('div[data-id]')) continue;
    const id = el.getAttribute('data-id');
    const pre = el.querySelector('[data-pre-plain-text]')?.getAttribute('data-pre-plain-text') ?? null;
    const participante = (id.match(/_(\d+)@c\.us$|_(\d+@lid)$/) || [])[1] || (id.match(/_([^_]+)$/) || [])[1] || null;
    let remetente = null; let quando = null;
    if (pre) {
      const m = pre.match(/^\[(.+?), (.+?)\] (.*?): $/);
      if (m) { quando = { hora: m[1], data: m[2] }; remetente = m[3]; if (participante) nomes[participante] = remetente; }
    }
    if (!remetente && participante) remetente = nomes[participante] ?? null;
    if (!quando) {
      const hora = [...el.querySelectorAll('span')].map((s) => s.innerText.trim()).find((t) => /^\d{1,2}:\d{2}( ?[AP]M)?$/i.test(t));
      if (hora) quando = { hora, data: dataSeparador };
    }
    const texto = [...el.querySelectorAll('.copyable-text span.selectable-text, span.selectable-text.copyable-text')].map((s) => s.innerText).join('\n').trim();
    const temImagem = Boolean(el.querySelector('img[src^="blob:"]')) && !el.querySelector('[data-icon="ptt-status"], audio');
    const documento = [...el.querySelectorAll('span[title], div[title]')].map((s) => s.getAttribute('title')).find((t) => /\.(pdf|jpe?g|png)$/i.test(t || '')) ?? null;
    resultado.push({ id, remetente, participante, quando, texto, temImagem, documento, deMim: id.startsWith('true_') });
  }
  const avisoAntigas = /mensagens mais antigas|older messages/i.test(document.querySelector('#main')?.innerText ?? '');
  return { mensagens: resultado, avisoAntigas };
}

export function converterData(quando) {
  if (!quando?.data || !quando?.hora) return null;
  const [d1, d2, a] = quando.data.split('/').map(Number);
  const pm = /pm/i.test(quando.hora), am = /am/i.test(quando.hora);
  let [h, mi] = quando.hora.replace(/\s?[AP]M/i, '').split(':').map(Number);
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  const ingles = am || pm; // WhatsApp em inglês usa mês/dia/ano
  const [dia, mes] = ingles ? [d2, d1] : [d1, d2];
  const dt = new Date(a < 100 ? 2000 + a : a, mes - 1, dia, h, mi);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/** Rola o histórico para cima até alcançar a data limite (ou o início disponível). */
export async function carregarAte(pagina, limite, log = console.log) {
  const painel = await pagina.evaluateHandle(() => {
    const els = [...document.querySelectorAll('#main div')].filter((d) => d.scrollHeight > d.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(d).overflowY));
    return els.sort((a, b) => b.clientHeight - a.clientHeight)[0] ?? null;
  });
  let semMudanca = 0, pedidos = 0;
  const inicio = Date.now();
  for (let i = 0; i < 600 && Date.now() - inicio < 25 * 60e3; i++) {
    const { mensagens, avisoAntigas } = await pagina.evaluate(lerMensagensNoNavegador);
    const datas = mensagens.map((m) => converterData(m.quando)).filter(Boolean);
    const maisAntiga = datas.length ? new Date(Math.min(...datas)) : null;
    if (maisAntiga && maisAntiga <= limite) { log(`  histórico carregado até ${maisAntiga.toLocaleDateString('pt-BR')}`); return { completo: true, maisAntiga }; }
    const antes = mensagens.length;
    await pagina.evaluate((p) => { if (p) p.scrollTop = 0; }, painel);
    // Espera com paciência crescente: o WhatsApp pode demorar para trazer as mais antigas
    await pausa(2500 + semMudanca * 2500, 4000 + semMudanca * 3000);
    for (let t = 0; t < 15 && (await carregandoAlgo(pagina)); t++) await pausa(2000); // no máx. 30 s
    const depois = (await pagina.evaluate(lerMensagensNoNavegador)).mensagens.length;
    if (depois > antes) { semMudanca = 0; }
    else {
      if (pedidos < 5 && (await pedirMensagensAntigas(pagina))) { pedidos++; continue; }
      semMudanca++;
    }
    if (avisoAntigas && semMudanca >= 4) return { completo: false, maisAntiga, motivo: 'O WhatsApp Web não tem mensagens mais antigas sincronizadas (só no celular). Para o histórico antigo, use a exportação da conversa.' };
    if (semMudanca >= 6) return { completo: false, maisAntiga, motivo: 'Início do histórico disponível no WhatsApp Web.' };
    if (i % 5 === 4) log(`  carregando histórico... (${depois} mensagens, mais antiga: ${maisAntiga?.toLocaleDateString('pt-BR') ?? '?'})`);
  }
  return { completo: false, motivo: 'Limite de rolagem atingido.' };
}

/** Abre a imagem no visualizador do WhatsApp e obtém os bytes em resolução original. */
async function baixarImagem(pagina, id) {
  const linha = pagina.locator(`#main div[data-id="${id}"]`);
  await linha.scrollIntoViewIfNeeded();
  await pausa(500, 1000);
  const miniatura = linha.locator('img[src^="blob:"]').last();
  await miniatura.click();
  await pausa(1200, 2000);
  // A maior imagem blob na tela é a do visualizador
  const dados = await pagina.evaluate(async () => {
    const imgs = [...document.querySelectorAll('img[src^="blob:"]')].sort((a, b) => b.naturalWidth * b.naturalHeight - a.naturalWidth * a.naturalHeight);
    const img = imgs[0];
    if (!img) return null;
    const r = await fetch(img.src);
    const buf = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { base64: btoa(bin), mime: r.headers.get('content-type') || 'image/jpeg' };
  });
  await pagina.keyboard.press('Escape');
  await pausa(600, 1100);
  return dados ? { bytes: Buffer.from(dados.base64, 'base64'), mime: dados.mime.split(';')[0] } : null;
}

async function baixarDocumento(pagina, id, nome) {
  const linha = pagina.locator(`#main div[data-id="${id}"]`);
  await linha.scrollIntoViewIfNeeded();
  await pausa(500, 1000);
  try {
    const [download] = await Promise.all([
      pagina.waitForEvent('download', { timeout: 15_000 }),
      linha.locator(`[title="${nome.replace(/"/g, '\\"')}"]`).first().click(),
    ]);
    const caminho = await download.path();
    const bytes = fs.readFileSync(caminho);
    await pagina.keyboard.press('Escape').catch(() => {});
    return { bytes, mime: nome.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg' };
  } catch {
    await pagina.keyboard.press('Escape').catch(() => {});
    return null;
  }
}

/**
 * Lê o grupo e entrega as mensagens a partir de "desde" para o Processador.
 * @param jaProcessada (chave) => Promise<boolean>  evita baixar imagens já lidas
 */
export async function* mensagensDoWhatsAppWeb(pagina, { desde, jaProcessada, log = console.log }) {
  await abrirGrupo(pagina, config.grupo);
  log(`Grupo "${config.grupo}" aberto. Buscando mensagens desde ${desde.toLocaleDateString('pt-BR')}...`);
  const carga = await carregarAte(pagina, desde, log);
  if (!carga.completo) log(`  Atenção: ${carga.motivo}`);
  const { mensagens } = await pagina.evaluate(lerMensagensNoNavegador);
  const lista = mensagens.map((m) => ({ ...m, data: converterData(m.quando) })).filter((m) => !m.data || m.data >= desde);
  log(`  ${lista.length} mensagens no período.`);
  for (let i = 0; i < lista.length; i++) {
    const m = lista[i];
    if (await jaProcessada(m.id)) { yield { chave: m.id, jaLida: true }; continue; }
    const contexto = lista.filter((o, j) => j !== i && o.participante === m.participante && o.data && m.data && Math.abs(o.data - m.data) <= 10 * 60e3 && o.texto).map((o) => o.texto).join('\n');
    const anexos = [];
    let obs = null;
    if (m.temImagem) {
      const img = await baixarImagem(pagina, m.id).catch(() => null);
      if (img) anexos.push({ nome: `whatsapp-${m.id.slice(-12)}.${img.mime.includes('png') ? 'png' : 'jpg'}`, ...img });
      else obs = '(não foi possível baixar a imagem desta mensagem)';
    } else if (m.documento) {
      const doc = await baixarDocumento(pagina, m.id, m.documento);
      if (doc) anexos.push({ nome: m.documento, ...doc });
      else obs = `(documento "${m.documento}" não pôde ser baixado; confira no WhatsApp)`;
    }
    if (!m.texto && !anexos.length && !obs) { yield { chave: m.id, vazia: true, data: m.data, remetente: m.remetente }; continue; }
    yield { chave: m.id, data: m.data, remetente: m.remetente ?? (m.deMim ? 'Conta do agente' : m.participante), texto: [m.texto, obs].filter(Boolean).join('\n'), anexos, contexto };
  }
  return carga;
}

/** Diagnóstico: mostra o que o agente enxerga, sem gravar nada no sistema. */
/** Raio-x da estrutura da página: só contagens e nomes técnicos, NUNCA o texto das mensagens. */
export async function estruturaDaPagina(pagina) {
  return pagina.evaluate(() => {
    const c = (sel) => { try { return document.querySelectorAll(sel).length; } catch { return 'erro'; } };
    const seletores = ['#main', '#main header', '#main div[data-id]', 'div[data-id]', '[data-pre-plain-text]', '#main [role="row"]',
      '[role="row"]', '[role="application"]', '#main [role="application"]', 'span.selectable-text', '.copyable-text', 'img[src^="blob:"]',
      '#main span[dir="auto"]', '[data-testid]', '#pane-side', '[data-tab]'];
    const contagens = Object.fromEntries(seletores.map((s) => [s, c(s)]));
    // Atributos usados nos elementos que parecem linhas de mensagem
    const linha = document.querySelector('#main [role="row"]') || document.querySelector('#main div[data-id]');
    const atributos = linha ? [...linha.querySelectorAll('*')].slice(0, 60).flatMap((e) => [...e.attributes].map((a) => a.name)).filter((n, i, a) => a.indexOf(n) === i) : [];
    const exemploId = document.querySelector('[data-id]')?.getAttribute('data-id')?.replace(/[0-9A-F]{8,}/gi, '#') ?? null;
    const testids = [...new Set([...document.querySelectorAll('#main [data-testid]')].map((e) => e.getAttribute('data-testid')))].slice(0, 25);
    return { contagens, atributos, exemploId, testids, largura: innerWidth, altura: innerHeight };
  });
}

export async function diagnosticar(pagina, quantidade = 15) {
  await abrirGrupo(pagina, config.grupo);
  let leitura = await pagina.evaluate(lerMensagensNoNavegador);
  if (!leitura.mensagens.length) {
    console.log('  nenhuma mensagem ainda; aguardando mais 30 segundos...');
    await pausa(30000);
    leitura = await pagina.evaluate(lerMensagensNoNavegador);
  }
  const { mensagens, avisoAntigas } = leitura;
  const ultimas = mensagens.slice(-quantidade);
  console.log(`\n${mensagens.length} mensagens carregadas na tela. Últimas ${ultimas.length}:`);
  for (const m of ultimas) {
    const d = converterData(m.quando);
    console.log(`- ${d ? d.toLocaleString('pt-BR') : 'SEM DATA'} | ${m.remetente ?? 'SEM REMETENTE'} | ${m.temImagem ? '[imagem] ' : ''}${m.documento ? `[doc ${m.documento}] ` : ''}${(m.texto || '').slice(0, 60).replace(/\n/g, ' ')}`);
  }
  if (avisoAntigas) console.log('\nAviso do WhatsApp: mensagens mais antigas só estão disponíveis no celular.');
  if (!mensagens.length) {
    console.log('\nRAIO-X DA PÁGINA (só estrutura, sem conteúdo de mensagens):');
    console.log(JSON.stringify(await estruturaDaPagina(pagina), null, 1));
  }
  const semData = ultimas.filter((m) => !converterData(m.quando)).length;
  const semRemetente = ultimas.filter((m) => !m.remetente).length;
  console.log(`\nResumo: ${semData} sem data, ${semRemetente} sem remetente (idealmente 0).`);
  fs.mkdirSync(config.pastaDados, { recursive: true });
  const arq = path.join(config.pastaDados, 'diagnostico.png');
  await pagina.screenshot({ path: arq });
  console.log(`Captura salva LOCALMENTE em ${arq} (não é enviada para lugar nenhum).`);
}
