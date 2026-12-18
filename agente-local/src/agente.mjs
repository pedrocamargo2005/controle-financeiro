#!/usr/bin/env node
// Agente local do WhatsApp — Controle Financeiro de Obras
//
// Comandos:
//   conectar                      conecta o WhatsApp Web uma única vez (QR Code)
//   diagnostico                   mostra o que o agente consegue ler (não grava nada)
//   sincronizar [opções]          lê as mensagens novas do grupo agora
//   verificar                     roda "sincronizar" somente se passaram 3 dias (uso no agendamento)
//   importar <zip|pasta> [opções] importa uma conversa exportada pelo WhatsApp
//   testar <arquivo>              mostra o que o agente extrai de uma imagem/PDF
//
// Opções: --obra "NOVA ALVORADA"  sugere essa obra quando a mensagem não cita nenhuma
//         --desde AAAA-MM-DD  --ate AAAA-MM-DD  --simular (não grava nada)
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.mjs';
import { analisarMensagem } from './extrair.mjs';
import { encerrarOcr, textoDoAnexo } from './ocr.mjs';
import { Processador } from './processador.mjs';
import { conectarSupabase, desconectarSupabase } from './supabase.mjs';

export const VERSAO = '2026-12-18.4';
const [comando, ...resto] = process.argv.slice(2);
if (comando) console.log(`Robô do WhatsApp — versão ${VERSAO}`);
const opcoes = {};
const posicionais = [];
for (let i = 0; i < resto.length; i++) {
  if (resto[i].startsWith('--')) {
    const k = resto[i].slice(2);
    opcoes[k] = resto[i + 1] && !resto[i + 1].startsWith('--') ? resto[++i] : true;
  } else posicionais.push(resto[i]);
}
const lerData = (s, fimDoDia = false) => {
  if (!s) return null;
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error(`Data inválida: ${s} (use AAAA-MM-DD)`);
  return fimDoDia ? new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59) : new Date(+m[1], +m[2] - 1, +m[3]);
};

// ---------------------------------------------------------------- trava (evita duas execuções juntas)
const ARQ_TRAVA = path.join(config.pastaDados, 'agente.lock');
let temTrava = false;
function travar() {
  fs.mkdirSync(config.pastaDados, { recursive: true });
  if (fs.existsSync(ARQ_TRAVA) && Date.now() - fs.statSync(ARQ_TRAVA).mtimeMs < 3 * 3600e3) {
    throw new Error('Outra execução do agente está em andamento. Se não estiver, apague o arquivo dados/agente.lock.');
  }
  fs.writeFileSync(ARQ_TRAVA, String(process.pid));
  temTrava = true;
}
const destravar = () => { if (temTrava) fs.rmSync(ARQ_TRAVA, { force: true }); temTrava = false; };

// ---------------------------------------------------------------- registro em arquivo
const ARQ_LOG = path.join(config.pastaDados, 'agente.log');
function log(...partes) {
  const linha = partes.join(' ');
  console.log(linha);
  fs.mkdirSync(config.pastaDados, { recursive: true });
  fs.appendFileSync(ARQ_LOG, `${new Date().toISOString()} ${linha}\n`);
}

async function ultimaSincronizacao(sb) {
  const { data } = await sb.from('sincronizacoes').select('tipo, iniciada_em, finalizada_em, ultima_mensagem_em')
    .eq('status', 'concluida').order('finalizada_em', { ascending: false }).limit(10);
  return { qualquer: data?.[0] ?? null, web: data?.find((s) => s.tipo === 'whatsapp_web') ?? null };
}

// ---------------------------------------------------------------- comandos
async function conectar() {
  const { abrirNavegador, aguardarWhatsApp } = await import('./fonte-whatsapp-web.mjs');
  const nav = await abrirNavegador({ visivel: true });
  try {
    const pagina = nav.pages()[0] ?? (await nav.newPage());
    const estado = await aguardarWhatsApp(pagina, { esperarQrMin: 5 });
    log(estado === 'conectado' ? '✔ WhatsApp Web conectado neste perfil. Não é preciso repetir.' : 'Não conectado.');
  } finally { await nav.close(); }
}

async function diagnostico() {
  const { abrirNavegador, aguardarWhatsApp, diagnosticar } = await import('./fonte-whatsapp-web.mjs');
  const nav = await abrirNavegador({ visivel: true });
  try {
    const pagina = nav.pages()[0] ?? (await nav.newPage());
    if ((await aguardarWhatsApp(pagina)) !== 'conectado') throw new Error('WhatsApp não conectado. Rode primeiro: npm run conectar');
    await diagnosticar(pagina, Number(opcoes.quantidade ?? 15));
  } finally { await nav.close(); }
}

async function sincronizar() {
  const { abrirNavegador, aguardarWhatsApp, mensagensDoWhatsAppWeb } = await import('./fonte-whatsapp-web.mjs');
  travar();
  const sb = await conectarSupabase();
  const proc = new Processador(sb, { tipo: 'whatsapp_web', obraPadrao: opcoes.obra, simular: Boolean(opcoes.simular), log });
  let desde = lerData(opcoes.desde);
  let limiteMin = 25;
  if (opcoes.tudo) {
    desde = new Date(2000, 0, 1); // até o início do grupo
    limiteMin = 240;
    log('Leitura COMPLETA: o robô vai rolar até o início do grupo, esperando o WhatsApp carregar. Pode levar bastante tempo.');
  } else if (desde) limiteMin = 120;
  if (!desde) {
    const { web } = await ultimaSincronizacao(sb);
    desde = web?.ultima_mensagem_em
      ? new Date(new Date(web.ultima_mensagem_em).getTime() - 2 * 864e5) // margem de 2 dias (as já lidas são puladas)
      : new Date(Date.now() - config.diasPrimeiraLeitura * 864e5);
  }
  log(`\n=== Sincronização pelo WhatsApp Web ${opcoes.simular ? '(SIMULAÇÃO) ' : ''}— ${new Date().toLocaleString('pt-BR')}`);
  await proc.iniciar();
  const nav = await abrirNavegador({ visivel: !opcoes.oculto });
  let erro = null;
  try {
    const pagina = nav.pages()[0] ?? (await nav.newPage());
    if ((await aguardarWhatsApp(pagina)) !== 'conectado') throw new Error('WhatsApp Web desconectado. Rode "npm run conectar" e escaneie o QR Code.');
    for await (const msg of mensagensDoWhatsAppWeb(pagina, { desde, limiteMin, jaProcessada: (c) => proc.jaProcessada(c), log })) {
      if (msg.jaLida) { proc.resumo.ja_processadas++; continue; }
      if (msg.vazia) { proc.resumo.mensagens_lidas++; if (msg.data && (!proc.ultimaMensagem || msg.data > proc.ultimaMensagem)) proc.ultimaMensagem = msg.data; continue; }
      await proc.processar(msg);
    }
  } catch (e) { erro = e; }
  finally {
    await nav.close().catch(() => {});
    const r = await proc.finalizar(erro);
    log(erro ? `✘ Erro: ${erro.message}` : `✔ Concluído: ${r.detalhes}`);
    await encerrarOcr();
    await desconectarSupabase();
    destravar();
  }
  if (erro) process.exitCode = 1;
}

async function verificar() {
  const sb = await conectarSupabase();
  const { qualquer } = await ultimaSincronizacao(sb);
  await desconectarSupabase();
  const ultima = qualquer ? new Date(qualquer.finalizada_em ?? qualquer.iniciada_em) : null;
  const dias = ultima ? (Date.now() - ultima.getTime()) / 864e5 : Infinity;
  if (dias < config.intervaloDias) {
    const proxima = new Date(ultima.getTime() + config.intervaloDias * 864e5);
    log(`Última sincronização em ${ultima.toLocaleString('pt-BR')}. Próxima a partir de ${proxima.toLocaleString('pt-BR')} — nada a fazer agora.`);
    return;
  }
  log(ultima ? `Sincronização pendente: a última foi há ${dias.toFixed(1)} dias.` : 'Nenhuma sincronização anterior: iniciando a primeira.');
  await sincronizar();
}

async function importar() {
  const arquivo = posicionais[0];
  if (!arquivo || !fs.existsSync(arquivo)) throw new Error('Informe o .zip (ou a pasta) da conversa exportada. Ex.: npm run importar -- "C:\\Downloads\\WhatsApp Chat.zip" --obra "NOVA ALVORADA"');
  const { mensagensDaExportacao } = await import('./fonte-exportacao.mjs');
  travar();
  const sb = await conectarSupabase();
  const proc = new Processador(sb, { tipo: 'whatsapp_exportacao', obraPadrao: opcoes.obra, simular: Boolean(opcoes.simular), log });
  log(`\n=== Importação de conversa exportada ${opcoes.simular ? '(SIMULAÇÃO) ' : ''}— ${path.basename(arquivo)}`);
  await proc.iniciar();
  let erro = null;
  try {
    for await (const msg of mensagensDaExportacao(arquivo, { desde: lerData(opcoes.desde), ate: lerData(opcoes.ate, true) })) await proc.processar(msg);
  } catch (e) { erro = e; }
  finally {
    const r = await proc.finalizar(erro);
    log(erro ? `✘ Erro: ${erro.message}` : `✔ Concluído: ${r.detalhes}`);
    await encerrarOcr();
    await desconectarSupabase();
    destravar();
  }
  if (erro) process.exitCode = 1;
}

async function testar() {
  const arquivo = posicionais[0];
  if (!arquivo) throw new Error('Informe uma imagem ou PDF.');
  const ext = arquivo.split('.').pop().toLowerCase();
  const mime = ext === 'pdf' ? 'application/pdf' : ext === 'png' ? 'image/png' : 'image/jpeg';
  const texto = await textoDoAnexo({ mime, bytes: fs.readFileSync(arquivo) });
  console.log('--- Texto lido ---\n' + texto + '\n--- Resultado ---');
  console.log(analisarMensagem({ texto: opcoes.legenda ?? '', textoAnexo: texto, temAnexo: true }));
  await encerrarOcr();
}

const COMANDOS = { conectar, diagnostico, sincronizar, verificar, importar, testar };
if (!COMANDOS[comando]) {
  console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 15).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(comando ? 1 : 0);
}
COMANDOS[comando]().catch((e) => { log(`✘ ${e.message}`); destravar(); process.exit(1); });
