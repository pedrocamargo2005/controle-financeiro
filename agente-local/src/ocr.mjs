// Leitura de texto de imagens (OCR) e PDFs, 100% local e offline.
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import { createWorker } from 'tesseract.js';

const require = createRequire(import.meta.url);
const por = require('@tesseract.js-data/por');
let trabalhador = null;

async function obterTrabalhador() {
  if (!trabalhador) {
    trabalhador = await createWorker('por', 1, {
      langPath: por.langPath,
      gzip: por.gzip,
      cachePath: path.join(os.tmpdir(), 'agente-obras-ocr'),
    });
  }
  return trabalhador;
}

export async function textoDeImagem(bytes) {
  const w = await obterTrabalhador();
  const { data } = await w.recognize(Buffer.from(bytes));
  return data.text ?? '';
}

export async function textoDePdf(bytes) {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: true });
  return text ?? '';
}

/** Extrai texto de um anexo conforme o tipo. Retorna '' se não conseguir. */
export async function textoDoAnexo({ mime, bytes }) {
  try {
    if (mime === 'application/pdf') return await textoDePdf(bytes);
    if (mime?.startsWith('image/') && !/heic|heif/.test(mime)) return await textoDeImagem(bytes);
  } catch (e) {
    console.warn(`  (não foi possível ler o anexo: ${e.message})`);
  }
  return '';
}

export async function encerrarOcr() {
  if (trabalhador) { await trabalhador.terminate(); trabalhador = null; }
}
