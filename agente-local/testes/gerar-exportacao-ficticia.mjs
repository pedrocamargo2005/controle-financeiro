// Gera um .zip de conversa exportada TOTALMENTE FICTÍCIO para testar a importação.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import JSZip from 'jszip';
const { chromium } = createRequire(import.meta.url)('playwright');
const destino = process.argv[2] || 'exportacao-ficticia.zip';

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const p = await b.newPage({ viewport: { width: 390, height: 640 }, deviceScaleFactor: 2 });
const foto = async (html) => { await p.setContent(`<body style="font-family:sans-serif;padding:24px;color:#222;margin:0">${html}</body>`); return p.screenshot({ type: 'jpeg', quality: 85 }); };
const pix = await foto(`<div style="font-weight:700;font-size:20px">Comprovante de transferência</div><div style="color:#777">Data da transferência 14/10/2026 - 09:12</div><h2>Pix enviado</h2>
  <div style="color:#777">Valor</div><div style="font-size:24px;font-weight:700">R$ 2.480,00</div><br><b>Destino</b><div>Nome</div><div>Deposito Ficticio de Materiais</div><div>CNPJ 00.000.000/0001-00</div><br><div>ID da transação E2E0000</div>`);
const boleto = await foto(`<div style="font-weight:700;font-size:20px">Comprovante de pagamento</div><div>Boleto pago</div><br><div>Beneficiário: ELETRICA FICTICIA LTDA</div><div>Data de vencimento 25/10/2026</div><div>Data do pagamento 22/10/2026</div><br><div>Valor pago R$ 615,40</div><div>Autenticação XYZ000</div>`);
const obra = await foto(`<div style="height:600px;background:linear-gradient(#9cc,#776)"><div style="padding-top:260px;text-align:center;font-size:40px;color:#433">▦ ▦ ▦</div></div>`);
await b.close();

const chat = [
  '14/10/2026 09:00 - As mensagens e as chamadas são protegidas com a criptografia de ponta a ponta.',
  '14/10/2026 09:13 - Fulano Teste: IMG-20261014-WA0001.jpg (arquivo anexado)',
  'material',
  '14/10/2026 09:14 - Fulano Teste: nova alvorada',
  '15/10/2026 17:40 - Ciclana Teste: IMG-20261015-WA0002.jpg (arquivo anexado)',
  'olha como ficou a laje',
  '16/10/2026 08:02 - Beltrano Teste: quanto ficou o orçamento do pedreiro?',
  '16/10/2026 08:30 - Ciclana Teste: paguei 350 do frete da colina',
  '22/10/2026 11:05 - Fulano Teste: IMG-20261022-WA0003.jpg (arquivo anexado)',
  '23/10/2026 07:50 - Fulano Teste: IMG-20261023-WA0004.jpg (arquivo anexado)',
  'mandei de novo sem querer',
].join('\n');
const zip = new JSZip();
zip.file('Conversa do WhatsApp com TESTE.txt', chat);
zip.file('IMG-20261014-WA0001.jpg', pix);
zip.file('IMG-20261015-WA0002.jpg', obra);
zip.file('IMG-20261022-WA0003.jpg', boleto);
zip.file('IMG-20261023-WA0004.jpg', boleto); // mesmo arquivo reenviado
fs.writeFileSync(destino, await zip.generateAsync({ type: 'nodebuffer' }));
console.log('gerado', destino);
