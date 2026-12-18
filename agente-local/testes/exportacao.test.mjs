// Formatos de exportação de conversa (dados FICTÍCIOS)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerChat } from '../src/fonte-exportacao.mjs';

const ANDROID = `05/12/2026 14:30 - As mensagens e as chamadas são protegidas com a criptografia de ponta a ponta.
05/12/2026 14:31 - Fulano Teste: bom dia
05/12/2026 14:32 - Fulano Teste: \u200eIMG-20261205-WA0012.jpg (arquivo anexado)
material nova alvorada
05/12/2026 14:40 - Ciclana Teste: <Mídia oculta>
05/12/2026 14:41 - Ciclana Teste: paguei 350 do frete
segunda linha
06/12/26 09:05 - +55 67 90000-0000: DOC-20261206-WA0001.pdf (arquivo anexado)`;

const IOS = `[05/12/2026, 14:32:10] Fulano Teste: \u200e<anexado: 00000012-PHOTO-2026-12-05-14-32-10.jpg>
[05/12/2026, 14:33:00] Fulano Teste: esse é da colina
[05/12/2026, 14:35:22] Beltrano Teste: \u200eimagem ocultada`;

test('Android: mensagens, anexos, legenda e várias linhas', () => {
  const m = lerChat(ANDROID);
  assert.equal(m.length, 5); // aviso de criptografia (sistema) é ignorado
  assert.equal(m[1].arquivo, 'IMG-20261205-WA0012.jpg');
  assert.equal(m[1].texto, 'material nova alvorada');
  assert.equal(m[1].data.getHours(), 14);
  assert.equal(m[2].texto, ''); // mídia oculta
  assert.equal(m[3].texto, 'paguei 350 do frete\nsegunda linha');
  assert.equal(m[4].arquivo, 'DOC-20261206-WA0001.pdf');
  assert.equal(m[4].data.getFullYear(), 2026);
  assert.equal(m[4].remetente, '+55 67 90000-0000');
});

test('iPhone: anexos e textos', () => {
  const m = lerChat(IOS);
  assert.equal(m.length, 3);
  assert.equal(m[0].arquivo, '00000012-PHOTO-2026-12-05-14-32-10.jpg');
  assert.equal(m[0].data.getSeconds(), 10);
  assert.equal(m[1].texto, 'esse é da colina');
  assert.equal(m[2].texto, '');
});
