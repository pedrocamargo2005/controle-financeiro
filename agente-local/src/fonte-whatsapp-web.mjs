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
export function lerMensagensNoNavegador() {
  const DIAS = { hoje: 0, ontem: 1 };
  const linhas = new Set(document.querySelectorAll('#main div[data-id]'));
  const nomes = {};
  const resultado = [];
  let dataSeparador = null;
  let anterior = null;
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
    const mp = id.match(/_(\d+@(?:c\.us|lid))$/);
    const participante = mp ? mp[1] : null;
    let remetente = null; let quando = null;
    if (pre) {
      const m = pre.match(/^\[(.+?), (.+?)\] (.*?): $/);
      if (m) { quando = { hora: m[1], data: m[2] }; remetente = m[3]; if (participante) nomes[participante] = remetente; }
    }
    if (!remetente) {
      if (participante && nomes[participante]) remetente = nomes[participante];
      else if (anterior && (!participante || participante === anterior.participante)) remetente = anterior.remetente;
      else if (participante) remetente = participante.replace(/@.*/, '');
    }
    if (!quando) {
      // Horário no rodapé da mensagem (ex.: "15:16" ou "Editada 15:16"): pega o último encontrado
      const horas = [...el.querySelectorAll('span')].map((x) => (x.innerText || '').trim().match(/(\d{1,2}:\d{2}(?: ?[AP]M)?)$/i)).filter(Boolean);
      const hora = horas.length ? horas[horas.length - 1][1] : null;
      const dia = dataSeparador ?? anterior?.quando?.data ?? null;
      if (hora && dia) quando = { hora, data: dia };
      else if (anterior?.quando) quando = anterior.quando; // mesma hora aproximada da anterior
    }
    const texto = [...el.querySelectorAll('.copyable-text span.selectable-text, span.selectable-text.copyable-text')].map((s) => s.innerText).join('\n').trim();
    const temImagem = Boolean(el.querySelector('img[src^="blob:"]')) && !el.querySelector('[data-icon="ptt-status"], audio');
    const documento = [...el.querySelectorAll('span[title], div[title]')].map((s) => s.getAttribute('title')).find((t) => /\.(pdf|jpe?g|png)$/i.test(t || '')) ?? null;
    const item = { id, remetente, participante, quando, texto, temImagem, documento, deMim: id.startsWith('true_') };
    resultado.push(item);
    anterior = item;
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

async function obterPainel(pagina) {
  return pagina.evaluateHandle(() => {
    // Parte da PRIMEIRA mensagem visível e sobe até o elemento que realmente rola
    const primeira = document.querySelector('#main div[data-id]');
    for (let el = primeira?.parentElement; el && el !== document.body; el = el.parentElement) {
      const oy = getComputedStyle(el).overflowY;
      if (/auto|scroll|overlay/.test(oy) && el.scrollHeight > el.clientHeight + 10) return el;
    }
    // Plano B: o maior bloco com rolagem dentro da conversa
    const els = [...document.querySelectorAll('#main div')].filter((d) => /auto|scroll|overlay/.test(getComputedStyle(d).overflowY) && d.clientHeight > 100);
    return els.sort((x, y) => (y.scrollHeight - y.clientHeight) - (x.scrollHeight - x.clientHeight))[0] ?? null;
  });
}

/** Descrição técnica do elemento de rolagem (para o diagnóstico; sem conteúdo). */
export async function descreverRolagem(pagina) {
  const painel = await obterPainel(pagina);
  return pagina.evaluate((p) => p ? {
    tag: p.tagName, dataTab: p.getAttribute('data-tab'), role: p.getAttribute('role'),
    altura: p.clientHeight, alturaTotal: p.scrollHeight, posicao: Math.round(p.scrollTop),
    mensagensDentro: p.querySelectorAll('div[data-id]').length,
  } : null, painel);
}

/** Rola para o topo como uma pessoa: leva a primeira mensagem para a tela, roda do mouse e posição de rolagem. */
async function rolarParaCima(pagina) {
  // 1) a primeira mensagem carregada vai para o topo da tela
  await pagina.evaluate(() => document.querySelector('#main div[data-id]')?.scrollIntoView({ block: 'start' })).catch(() => {});
  await pausa(300, 600);
  // 2) roda do mouse sobre a área das mensagens
  const painel = await obterPainel(pagina);
  const el = painel.asElement();
  const caixa = el ? await el.boundingBox().catch(() => null) : null;
  if (caixa) {
    await pagina.mouse.move(caixa.x + caixa.width / 2, caixa.y + Math.min(120, caixa.height / 4));
    for (let i = 0; i < 5; i++) { await pagina.mouse.wheel(0, -1500); await pausa(200, 400); }
  }
  // 3) posição de rolagem no topo
  await pagina.evaluate((p) => { if (p) p.scrollTop = 0; }, painel);
}

/** Junta leituras sucessivas do DOM (as mais antigas vão surgindo no topo). */
function juntar(colecao, lidas, anteriores = new Map()) {
  for (const m of lidas) {
    const velho = anteriores.get(m.id) ?? colecao.get(m.id) ?? {};
    const novo = { ...velho };
    for (const [k, v] of Object.entries(m)) if (v !== null && v !== undefined && v !== '') novo[k] = v; // não apaga o que já se sabia
    colecao.set(m.id, novo);
  }
}

/**
 * Rola o histórico para cima até a data limite ou até o início do grupo, esperando
 * com paciência o WhatsApp carregar. Devolve TODAS as mensagens vistas, em ordem.
 * @param limiteMin tempo máximo em minutos
 */
export async function carregarAte(pagina, limite, log = console.log, limiteMin = 25) {
  const colecao = new Map();
  let semMudanca = 0, pedidos = 0;
  const inicio = Date.now();
  const fim = (resultado) => {
    const mensagens = [...colecao.values()].map((m) => ({ ...m, data: converterData(m.quando) }));
    // ordem cronológica estável (sem data: fica junto da vizinha)
    let ultima = 0;
    const comChave = mensagens.map((m, i) => ({ m, i, t: m.data ? (ultima = m.data.getTime()) : ultima }));
    comChave.sort((x, y) => x.t - y.t || x.i - y.i);
    return { ...resultado, mensagens: comChave.map((x) => x.m) };
  };
  for (let i = 0; Date.now() - inicio < limiteMin * 60e3; i++) {
    const { mensagens, avisoAntigas } = await pagina.evaluate(lerMensagensNoNavegador);
    // Lê em ordem do DOM: mais antigas primeiro. Para manter a ordem, recria a coleção com as novas na frente.
    const antes = colecao.size;
    const nova = new Map();
    juntar(nova, mensagens, colecao);
    for (const [k, v] of colecao) if (!nova.has(k)) nova.set(k, v);
    colecao.clear(); for (const [k, v] of nova) colecao.set(k, v);
    const datas = [...colecao.values()].map((m) => converterData(m.quando)).filter(Boolean);
    const maisAntiga = datas.length ? new Date(Math.min(...datas)) : null;
    if (maisAntiga && maisAntiga <= limite) { log(`  histórico carregado até ${maisAntiga.toLocaleDateString('pt-BR')} (${colecao.size} mensagens)`); return fim({ completo: true, maisAntiga }); }
    if (i > 0) {
      if (colecao.size > antes) semMudanca = 0;
      else if (pedidos < 5 && (await pedirMensagensAntigas(pagina))) { pedidos++; continue; }
      else semMudanca++;
    }
    if (avisoAntigas && semMudanca >= 8) return fim({ completo: false, maisAntiga, motivo: 'O WhatsApp Web não tem mensagens mais antigas sincronizadas (só no celular). Para o restante, use a exportação da conversa.' });
    if (semMudanca >= 10) { log(`  chegou ao início do histórico disponível (${colecao.size} mensagens, desde ${maisAntiga?.toLocaleDateString('pt-BR') ?? '?'})`); return fim({ completo: false, maisAntiga, motivo: 'Início do histórico disponível no WhatsApp Web.' }); }
    if (i % 5 === 4) log(`  carregando histórico... ${colecao.size} mensagens, mais antiga: ${maisAntiga?.toLocaleDateString('pt-BR') ?? '?'} (${Math.round((Date.now() - inicio) / 60e3)} min)`);
    await rolarParaCima(pagina);
    // Paciência crescente (até ~30 s) quando nada novo chega
    const espera = Math.min(2500 + semMudanca * 3000, 30000);
    await pausa(espera, espera + 1500);
    for (let t = 0; t < 30 && (await carregandoAlgo(pagina)); t++) await pausa(2000); // até 60 s com "carregando"
  }
  return fim({ completo: false, motivo: `Tempo máximo de ${limiteMin} min atingido.` });
}

/** Garante que a mensagem esteja no DOM (o WhatsApp pode descarregar as distantes). */
async function garantirNaTela(pagina, id) {
  const linha = pagina.locator(`#main div[data-id="${id}"]`);
  if (await linha.count()) return linha;
  for (let i = 0; i < 60 && !(await linha.count()); i++) {
    const painel = await obterPainel(pagina);
    await pagina.evaluate((p) => { if (p) p.scrollTop += p.clientHeight * 0.8; }, painel);
    await pausa(800, 1400);
  }
  return linha;
}

/** Abre a imagem no visualizador do WhatsApp e obtém os bytes em resolução original. */
async function baixarImagem(pagina, id) {
  const linha = await garantirNaTela(pagina, id);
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
  const linha = await garantirNaTela(pagina, id);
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
export async function* mensagensDoWhatsAppWeb(pagina, { desde, jaProcessada, log = console.log, limiteMin = 25 }) {
  await abrirGrupo(pagina, config.grupo);
  log(`Grupo "${config.grupo}" aberto. Buscando mensagens desde ${desde.toLocaleDateString('pt-BR')}...`);
  const carga = await carregarAte(pagina, desde, log, limiteMin);
  if (!carga.completo) log(`  Observação: ${carga.motivo}`);
  const lista = carga.mensagens.filter((m) => !m.data || m.data >= desde);
  log(`  ${lista.length} mensagens no período. Analisando (da mais antiga para a mais nova)...`);
  for (let i = 0; i < lista.length; i++) {
    const m = lista[i];
    if (i && i % 50 === 0) log(`  ... ${i} de ${lista.length} mensagens analisadas`);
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
  console.log('\nTESTE DE ROLAGEM (só contagens):');
  console.log('  área de rolagem:', JSON.stringify(await descreverRolagem(pagina)));
  for (let i = 1; i <= 3; i++) {
    const antes = await pagina.locator('#main div[data-id]').count();
    await rolarParaCima(pagina);
    await pausa(6000);
    for (let t = 0; t < 15 && (await carregandoAlgo(pagina)); t++) await pausa(2000);
    const depois = (await pagina.evaluate(lerMensagensNoNavegador)).mensagens;
    const datas = depois.map((m) => converterData(m.quando)).filter(Boolean);
    console.log(`  rolagem ${i}: ${antes} → ${depois.length} mensagens na tela; mais antiga: ${datas.length ? new Date(Math.min(...datas)).toLocaleDateString('pt-BR') : '?'}`);
  }
  const avisos = await pagina.evaluate(() => [...document.querySelectorAll('#main span, #main div[role="button"], #main button')]
    .filter((e) => !e.closest('div[data-id]') && /antigas|older|celular|phone|sincroniz/i.test(e.innerText || '') && (e.innerText || '').length < 160)
    .map((e) => e.innerText.trim()).filter((t, i, a) => a.indexOf(t) === i).slice(0, 5));
  if (avisos.length) console.log('  avisos do WhatsApp na conversa:', avisos);
  if (!mensagens.length || process.env.RAIO_X) {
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
