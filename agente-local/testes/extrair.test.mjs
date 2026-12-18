// Testes da extração. Textos FICTÍCIOS que imitam o layout de comprovantes reais.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analisarMensagem, extrairData, extrairFavorecido, extrairValor, identificarObra, sugerirCategoria } from '../src/extrair.mjs';

const HOJE = new Date('2026-12-18T12:00:00');

const PIX_APP = `Comprovante de transferência
Pix enviado
Valor
R$ 1.250,90
Data da transferência
05/12/2026 - 14:32
Destino
Nome
Deposito de Materiais Exemplo Ltda
CNPJ
12.345.678/0001-90
Instituição
Banco Exemplo
Origem
Saldo disponível R$ 3.000,00
ID da transação E2E000000000000`;

const NOTA = `DANFE - Documento Auxiliar da Nota Fiscal Eletrônica
LOJA DE CONSTRUÇÃO EXEMPLO LTDA
CNPJ 00.000.000/0001-00
DATA DE EMISSÃO 03/11/2026
CIMENTO CP II 50KG 10 UN 38,90 389,00
AREIA MEDIA M3 2 UN 150,00 300,00
DESCONTO 9,00
VALOR TOTAL R$ 680,00
Tributos aprox. R$ 120,00`;

const BOLETO = `Comprovante de pagamento de boleto
Beneficiário: ELETRICA EXEMPLO COMERCIO
Data de vencimento 20/11/2026
Data do pagamento 18/11/2026
Valor do documento 450,00
Valor pago R$ 450,00
Autenticação ABC123`;

test('valor do Pix ignora o saldo disponível', () => {
  assert.equal(extrairValor(PIX_APP).valor, 1250.9);
});
test('valor da nota é o total, não itens/desconto/tributos', () => {
  assert.equal(extrairValor(NOTA).valor, 680);
});
test('data do Pix e da nota', () => {
  assert.equal(extrairData(PIX_APP, HOJE).data, '2026-12-05');
  assert.equal(extrairData(NOTA, HOJE).data, '2026-11-03');
});
test('boleto: data do pagamento, não do vencimento', () => {
  assert.equal(extrairData(BOLETO, HOJE).data, '2026-11-18');
  assert.equal(extrairValor(BOLETO).valor, 450);
});
test('data por extenso', () => {
  assert.equal(extrairData('Pagamento realizado em 7 de outubro de 2026 às 10:00', HOJE).data, '2026-10-07');
  assert.equal(extrairData('Data: 07 OUT 2026', HOJE).data, '2026-10-07');
});
test('datas futuras ou impossíveis são rejeitadas', () => {
  assert.equal(extrairData('Data 31/02/2026', HOJE), null);
  assert.equal(extrairData('Data 10/05/2030', HOJE), null);
});
test('favorecido', () => {
  assert.equal(extrairFavorecido(PIX_APP), 'Deposito de Materiais Exemplo Ltda');
  assert.equal(extrairFavorecido(BOLETO), 'ELETRICA EXEMPLO COMERCIO');
});
test('Pix completo vira despesa com confiança alta', () => {
  const r = analisarMensagem({ texto: '', textoAnexo: PIX_APP, temAnexo: true }, HOJE);
  assert.equal(r.ehDespesa, true);
  assert.equal(r.valor, 1250.9);
  assert.equal(r.data, '2026-12-05');
  assert.equal(r.formaPagamento, 'PIX');
  assert.ok(r.confianca >= 0.75, `confiança ${r.confianca}`);
});
test('foto da obra (sem texto de comprovante) NÃO é despesa', () => {
  const r = analisarMensagem({ texto: 'olha como ficou a laje', textoAnexo: 'IIl  ~ ..', temAnexo: true }, HOJE);
  assert.equal(r.ehDespesa, false);
});
test('conversa e dúvidas NÃO são despesa', () => {
  for (const texto of ['quanto custa o cimento?', 'amanhã vou na obra', 'o orçamento deu 5.000,00 mas ainda não fechei', 'bom dia pessoal']) {
    assert.equal(analisarMensagem({ texto }, HOJE).ehDespesa, false, texto);
  }
});
test('mensagem de texto com gasto explícito vira despesa de baixa confiança', () => {
  const r = analisarMensagem({ texto: 'paguei 350 do frete da nova alvorada' }, HOJE);
  assert.equal(r.ehDespesa, true);
  assert.equal(r.valor, 350);
  assert.equal(r.data, null); // não inventa data
  assert.ok(r.confianca < 0.5);
});
test('comprovante sem valor legível fica com valor vazio (não inventa)', () => {
  const r = analisarMensagem({ texto: '', textoAnexo: 'Comprovante de pagamento Pix\nFavorecido: Fulano', temAnexo: true }, HOJE);
  assert.equal(r.ehDespesa, true);
  assert.equal(r.valor, null);
});

const OBRAS = [{ nome: 'NOVA ALVORADA', apelidos: ['nova alvorada', 'alvorada'] }, { nome: 'COLINA', apelidos: ['colina'] }];
test('obra identificada somente quando uma única obra é citada', () => {
  assert.equal(identificarObra('material pra Nova Alvorada', OBRAS).nome, 'NOVA ALVORADA');
  assert.equal(identificarObra('frete colina', OBRAS).nome, 'COLINA');
  assert.equal(identificarObra('dividir entre alvorada e colina', OBRAS), null);
  assert.equal(identificarObra('material do depósito', OBRAS), null);
  assert.equal(identificarObra('colinas verdes', OBRAS), null); // palavra inteira
});
test('categoria sugerida por palavras-chave', () => {
  const cats = [{ nome: 'Material de construção', palavras_chave: ['cimento', 'areia'] }, { nome: 'Transporte e frete', palavras_chave: ['frete'] }];
  assert.equal(sugerirCategoria(NOTA, cats).nome, 'Material de construção');
  assert.equal(sugerirCategoria('paguei o frete', cats).nome, 'Transporte e frete');
  assert.equal(sugerirCategoria('outra coisa', cats), null);
});
