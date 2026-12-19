// Leitura de uma conversa exportada pelo próprio WhatsApp
// (Conversa → Mais → Exportar conversa → Anexar mídia), em .zip ou pasta.
// É o método oficial e mais seguro: não automatiza nada na conta.
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { chaveTexto } from './processador.mjs';

const INVISIVEIS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', heic: 'image/heic' };

// Android: "05/12/2026 14:32 - Fulano: texto"   iOS: "[05/12/2026, 14:32:10] Fulano: texto"
const RE_ANDROID = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))? - ([^:]+?): ([\s\S]*)$/;
const RE_IOS = /^\[(\d{1,2})\/(\d{1,2})\/(\d{2,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?\] ([^:]+?): ([\s\S]*)$/;
const RE_INICIO_QUALQUER = /^\[?\d{1,2}\/\d{1,2}\/\d{2,4},? \d{1,2}:\d{2}/;
// Anexos: "IMG-20261205-WA0012.jpg (arquivo anexado)" | "<anexado: 0000-PHOTO-....jpg>" | "<attached: ...>"
const RE_ANEXO = /(?:<(?:anexado|attached):\s*([^>]+)>)|(?:^|\s)([\w.-]+\.(?:jpe?g|png|webp|pdf|heic|opus|mp4|vcf|webm|docx?|xlsx?))\s*\((?:arquivo anexado|file attached)\)/i;

/** Converte o texto _chat.txt em mensagens */
export function lerChat(texto) {
  const msgs = [];
  for (const bruta of texto.replace(INVISIVEIS, '').split(/\r?\n/)) {
    const m = bruta.match(RE_IOS) ?? bruta.match(RE_ANDROID);
    if (m) {
      let [, d, mes, a, h, mi, s, remetente, conteudo] = m;
      a = Number(a) < 100 ? 2000 + Number(a) : Number(a);
      const p2 = (n) => String(n).padStart(2, '0');
      // "quando" = data/hora exatamente como no arquivo (não depende do fuso do computador)
      const quando = `${a}-${p2(mes)}-${p2(d)} ${p2(h)}:${mi}:${p2(s ?? 0)}`;
      msgs.push({ data: new Date(a, Number(mes) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0)), quando, remetente: remetente.trim(), linhas: [conteudo] });
    } else if (RE_INICIO_QUALQUER.test(bruta)) {
      continue; // mensagem de sistema (ex.: "Fulano adicionou Beltrano")
    } else if (msgs.length) {
      msgs[msgs.length - 1].linhas.push(bruta); // continuação de mensagem com várias linhas
    }
  }
  return msgs.map(({ data, quando, remetente, linhas }) => {
    let texto = linhas.join('\n');
    let arquivo = null;
    const a = texto.match(RE_ANEXO);
    if (a) { arquivo = (a[1] ?? a[2]).trim(); texto = texto.replace(a[0], ' '); }
    texto = texto.replace(/<?(m[ií]dia oculta|imagem ocultada|media omitted|arquivo de m[ií]dia oculto)>?/gi, '').replace(/^\s+|\s+$/g, '');
    return { data, quando, remetente, texto, arquivo };
  });
}

async function abrirExportacao(caminho) {
  const stat = fs.statSync(caminho);
  if (stat.isDirectory()) {
    const arquivos = fs.readdirSync(caminho);
    const chat = arquivos.find((f) => /\.txt$/i.test(f));
    if (!chat) throw new Error('Pasta sem o arquivo de texto da conversa (.txt).');
    return { texto: fs.readFileSync(path.join(caminho, chat), 'utf8'), ler: async (n) => (fs.existsSync(path.join(caminho, n)) ? fs.readFileSync(path.join(caminho, n)) : null) };
  }
  const zip = await JSZip.loadAsync(fs.readFileSync(caminho));
  const nomes = Object.keys(zip.files);
  const chat = nomes.find((n) => /\.txt$/i.test(n));
  if (!chat) throw new Error('O .zip não contém o arquivo de texto da conversa.');
  const porNome = new Map(nomes.map((n) => [path.basename(n), n]));
  return { texto: await zip.file(chat).async('string'), ler: async (n) => (porNome.has(n) ? Buffer.from(await zip.file(porNome.get(n)).async('uint8array')) : null) };
}

/**
 * Gera as mensagens prontas para o Processador, em ordem cronológica.
 * @param opcoes.desde / opcoes.ate  Date (opcional) para limitar o período
 */
export async function* mensagensDaExportacao(caminho, { desde = null, ate = null } = {}) {
  const { texto, ler } = await abrirExportacao(caminho);
  const todas = lerChat(texto).sort((a, b) => a.data - b.data);
  for (let i = 0; i < todas.length; i++) {
    const m = todas[i];
    if ((desde && m.data < desde) || (ate && m.data > ate)) continue;
    // Contexto: mensagens de texto do mesmo remetente até 10 min antes/depois
    const contexto = todas.filter((o, j) => j !== i && o.remetente === m.remetente && Math.abs(o.data - m.data) <= 10 * 60e3 && o.texto).map((o) => o.texto).join('\n');
    const anexos = [];
    let observacao = null;
    if (m.arquivo) {
      const ext = m.arquivo.split('.').pop().toLowerCase();
      const bytes = MIME[ext] ? await ler(m.arquivo) : null;
      if (bytes) anexos.push({ nome: m.arquivo, mime: MIME[ext], bytes });
      else if (MIME[ext]) observacao = `anexo ${m.arquivo} não está no arquivo exportado`;
    }
    if (!m.texto && !anexos.length) continue; // áudio/vídeo/figurinha sem legenda
    yield {
      chave: chaveTexto('exportacao', m.quando, m.remetente, m.arquivo ?? m.texto),
      data: m.data, remetente: m.remetente, texto: [m.texto, observacao].filter(Boolean).join('\n'), anexos, contexto,
    };
  }
}
