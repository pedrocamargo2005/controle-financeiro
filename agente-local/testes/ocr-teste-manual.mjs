// Gera uma imagem FICTÍCIA de comprovante e testa o OCR + extração.
import { createRequire } from 'node:module';
import { textoDeImagem, encerrarOcr } from '../src/ocr.mjs';
import { analisarMensagem } from '../src/extrair.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const p = await b.newPage({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 2 });
await p.setContent(`<body style="font-family:sans-serif;padding:24px;color:#222">
<div style="color:#8a05be;font-weight:700;font-size:20px">Comprovante de transferência</div>
<div style="font-size:13px;color:#777">05 DEZ 2026 - 14:32:10</div><h2>Pix enviado</h2>
<div style="color:#777">Valor</div><div style="font-size:24px;font-weight:700">R$ 1.250,90</div><br>
<b>Destino</b><div style="color:#777">Nome</div><div>Deposito de Materiais Exemplo Ltda</div>
<div style="color:#777">CNPJ</div><div>12.345.678/0001-90</div><br><b>Origem</b><div>DADOS FICTICIOS DE TESTE</div>
<div style="color:#777">ID da transação: E2E00000000000000000</div></body>`);
const png = await p.screenshot();
await b.close();
console.time('ocr');
const texto = await textoDeImagem(png);
console.timeEnd('ocr');
console.log('--- texto lido ---\n' + texto);
console.log('--- análise ---', analisarMensagem({ textoAnexo: texto, temAnexo: true }));
await encerrarOcr();
