// Testa a lógica de carregamento/leitura numa página que IMITA a estrutura do
// WhatsApp Web (mensagens fictícias, carregamento lento das mais antigas).
import { createRequire } from 'node:module';
import { carregarAte, converterData } from '../src/fonte-whatsapp-web.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const p = await b.newPage();
await p.setContent(`<div id="main"><header><span title="ADM OBRA MS">ADM OBRA MS</span></header>
  <div id="rolagem" style="height:300px;overflow-y:auto"><div id="lista"></div></div></div>
  <script>
    let dia = 18, carregando = false;
    const lista = document.getElementById('lista'), rol = document.getElementById('rolagem');
    function bloco(d) {
      const dd = String(d).padStart(2,'0'); let h = '<div><span dir="auto">' + dd + '/11/2026</span></div>';
      for (let i = 0; i < 6; i++) h += '<div data-id="false_123@g.us_MSG' + dd + i + '_5567999000' + (i%2) + '@c.us"><div class="copyable-text" data-pre-plain-text="[1' + i + ':0' + i + ', ' + dd + '/11/2026] Pessoa ' + (i%2) + ': "><span class="selectable-text copyable-text">mensagem ' + dd + '-' + i + '</span></div><div style="height:40px"></div></div>';
      return h;
    }
    lista.innerHTML = bloco(18);
    rol.addEventListener('scroll', () => {
      if (rol.scrollTop > 0 || carregando || dia <= 10) return;
      carregando = true; const s = document.createElement('div'); s.setAttribute('role','progressbar'); s.id='spin'; document.body.append(s);
      setTimeout(() => { dia--; lista.insertAdjacentHTML('afterbegin', bloco(dia)); rol.scrollTop = 200; document.getElementById('spin').remove(); carregando = false; }, 3000);
    });
    rol.scrollTop = rol.scrollHeight;
  </script>`);
const inicio = Date.now();
const r = await carregarAte(p, new Date(2026, 10, 14), () => {});
console.log('carregou até:', r.maisAntiga?.toLocaleDateString('pt-BR'), '| completo:', r.completo, '| segundos:', Math.round((Date.now() - inicio) / 1000));
console.log('data convertida:', converterData({ hora: '14:05', data: '14/11/2026' })?.toLocaleString('pt-BR'));
await b.close();
process.exit(r.completo ? 0 : 1);
