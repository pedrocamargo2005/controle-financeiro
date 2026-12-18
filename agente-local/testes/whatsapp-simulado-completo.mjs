// Teste de ponta a ponta da leitura COMPLETA pelo WhatsApp Web, numa página que
// imita o WhatsApp: carregamento lento (com "carregando"), mensagens antigas que
// somem da tela, formato @lid, horário "Editada", comprovante em imagem.
// Grava no mini-Supabase LOCAL (dev-local). Todos os dados são fictícios.
import { createRequire } from 'node:module';
import { mensagensDoWhatsAppWeb } from '../src/fonte-whatsapp-web.mjs';
import { Processador } from '../src/processador.mjs';
import { conectarSupabase, desconectarSupabase } from '../src/supabase.mjs';
import { encerrarOcr } from '../src/ocr.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const PAGINA = `<!doctype html><body style="margin:0;font-family:sans-serif">
<div id="side"><div contenteditable="true" style="border:1px solid #ccc;height:24px"></div>
  <div id="pane-side"><span title="ADM OBRA MS">ADM OBRA MS</span></div></div>
<div id="main"><header><span title="ADM OBRA MS" dir="auto">ADM OBRA MS</span></header>
  <div id="rolagem" style="height:420px;overflow-y:auto"><div id="lista"></div></div>
  <!-- armadilha: outro bloco com rolagem, maior (como painéis/menus do WhatsApp) -->
  <div style="height:150px;overflow-y:auto"><div style="height:5000px"></div></div></div>
<script>
  const lista = document.getElementById('lista'), rol = document.getElementById('rolagem');
  const NOMES = ['Luiz Teste', 'Taynara Teste'];
  function comprovante() {
    const c = document.createElement('canvas'); c.width = 700; c.height = 900;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 700, 900); x.fillStyle = '#000';
    x.font = 'bold 40px sans-serif'; x.fillText('Comprovante de transferência', 30, 80);
    x.font = '34px sans-serif'; x.fillText('Pix enviado', 30, 150); x.fillText('Data da transferência 05/12/2026', 30, 220);
    x.fillText('Valor', 30, 300); x.font = 'bold 44px sans-serif'; x.fillText('R$ 1.980,00', 30, 360);
    x.font = '34px sans-serif'; x.fillText('Destino', 30, 450); x.fillText('Nome', 30, 500); x.fillText('Loja Ficticia Materiais', 30, 550);
    return new Promise((ok) => c.toBlob((b) => ok(URL.createObjectURL(b)), 'image/png'));
  }
  async function bloco(d) {
    const dd = String(d).padStart(2, '0'); const el = document.createElement('div'); el.dataset.dia = d;
    let h = '<div><span dir="auto">' + dd + '/12/2026</span></div>';
    for (let i = 0; i < 5; i++) {
      const p = i % 2, part = p ? '5567900000001@c.us' : '123456789012345@lid';
      let corpo = 'conversa do dia ' + dd + ' numero ' + i;
      if (d === 7 && i === 1) corpo = 'paguei 350 do frete da colina';
      const img = d === 5 && i === 2 ? '<img src="' + (await comprovante()) + '" width="120"><span class="selectable-text copyable-text">material nova alvorada</span>' : '<span class="selectable-text copyable-text">' + corpo + '</span>';
      if (d === 3 && i === 1) { // sem cabeçalho de horário; mesmo remetente da anterior; formato @lid
        h += '<div data-id="false_1203@g.us_SEMPRE' + dd + '_123456789012345@lid"><span class="selectable-text copyable-text">mensagem sem cabecalho</span><span>Editada 10:15</span></div>';
        continue;
      }
      h += '<div data-id="false_1203@g.us_M' + dd + i + '_' + part + '"><div class="copyable-text" data-pre-plain-text="[1' + i + ':0' + i + ', ' + dd + '/12/2026] ' + NOMES[p === 0 ? 0 : 1] + ': ">' + img + '</div><div style="height:70px"></div></div>';
    }
    el.innerHTML = h; return el;
  }
  let maisAntigo = 10, ocultos = [], ocupado = false;
  (async () => { lista.append(await bloco(10)); rol.scrollTop = rol.scrollHeight; })();
  rol.addEventListener('scroll', async () => {
    if (ocupado) return;
    if (rol.scrollTop === 0 && maisAntigo > 1) {
      ocupado = true; const s = document.createElement('div'); s.setAttribute('role', 'progressbar'); document.body.append(s);
      await new Promise((r) => setTimeout(r, 2500));
      maisAntigo--; lista.prepend(await bloco(maisAntigo)); rol.scrollTop = 300; s.remove();
      // Simula o WhatsApp descarregando as mensagens mais novas, longe da tela
      if (lista.children.length > 4) { const ult = lista.lastElementChild; ocultos.push(ult); ult.remove(); }
      ocupado = false;
    } else if (rol.scrollTop + rol.clientHeight >= rol.scrollHeight - 5 && ocultos.length) {
      ocupado = true; await new Promise((r) => setTimeout(r, 800)); lista.append(ocultos.pop()); ocupado = false;
    }
  });
</script></body>`;

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const pagina = await b.newPage({ viewport: { width: 1000, height: 700 } });
await pagina.setContent(PAGINA);
await pagina.waitForTimeout(800);

const sb = await conectarSupabase();
const proc = new Processador(sb, { tipo: 'whatsapp_web', obraPadrao: 'NOVA ALVORADA', log: console.log });
await proc.iniciar();
const vistas = [];
const inicio = Date.now();
for await (const msg of mensagensDoWhatsAppWeb(pagina, { desde: new Date(2000, 0, 1), limiteMin: 15, jaProcessada: (c) => proc.jaProcessada(c), log: console.log })) {
  vistas.push(msg);
  if (msg.jaLida || msg.vazia) continue;
  await proc.processar(msg);
}
const r = await proc.finalizar();
console.log(`\nResumo: ${r.detalhes} | ${Math.round((Date.now() - inicio) / 1000)} s`);
const semData = vistas.filter((m) => !m.data && !m.jaLida).length;
const semRem = vistas.filter((m) => !m.remetente && !m.jaLida).length;
const lid = vistas.find((m) => String(m.chave).includes('SEMPRE'));
console.log(`mensagens: ${vistas.length} (esperado 50) | sem data: ${semData} | sem remetente: ${semRem}`);
console.log(`mensagem @lid sem cabeçalho → remetente: ${lid?.remetente}, data: ${lid?.data?.toLocaleString('pt-BR')}`);
console.log(`primeira: ${vistas[0]?.data?.toLocaleDateString('pt-BR')} | última: ${vistas.at(-1)?.data?.toLocaleDateString('pt-BR')}`);
await encerrarOcr();
await desconectarSupabase();
await b.close();
process.exit(vistas.length === 50 && !semData && !semRem && r.despesas_criadas === 2 ? 0 : 1);
