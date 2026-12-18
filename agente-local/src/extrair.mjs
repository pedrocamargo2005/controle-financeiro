// Extração de informações de comprovantes, notas e mensagens (português do Brasil).
// Regra de ouro: NUNCA inventar. Se algo não foi encontrado, fica vazio (null)
// e a pessoa completa na tela de Revisão.

export const normalizar = (s = '') =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const MESES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };

// Palavras que indicam documento de pagamento/compra
const PALAVRAS_COMPROVANTE = [
  'comprovante', 'pix', 'transferencia', 'pagamento', 'pago', 'recibo', 'nota fiscal', 'nf-e', 'nfe', 'nfc-e', 'danfe',
  'cupom fiscal', 'boleto', 'autenticacao', 'id da transacao', 'id transacao', 'e2e', 'cnpj', 'valor total', 'total a pagar',
  'favorecido', 'recebedor', 'destinatario', 'pagador', 'debito', 'credito', 'ted', 'doc', 'agencia', 'chave pix', 'codigo de barras',
];
// Verbos/expressões de gasto em mensagens de texto
const PALAVRAS_GASTO = ['paguei', 'pagamos', 'pago', 'comprei', 'compramos', 'gastei', 'gastamos', 'pix', 'transferi', 'boleto', 'nota', 'recibo', 'diaria', 'frete', 'compra'];

// ---------------------------------------------------------------- VALOR
const RE_DINHEIRO = /(R\$\s*)?(-?\d{1,3}(?:\.\d{3})+,\d{2}|-?\d+,\d{2})(?!\d)/g;
const TEM_DINHEIRO = new RegExp(RE_DINHEIRO.source);

export function paraNumero(txt) {
  const n = Number(txt.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Encontra o valor pago. Retorna { valor, confianca, trecho } ou null. */
export function extrairValor(texto) {
  const linhas = texto.split(/\r?\n/);
  const candidatos = [];
  linhas.forEach((linha, i) => {
    const n = normalizar(linha);
    const anterior = normalizar(linhas[i - 1] ?? '');
    for (const m of linha.matchAll(RE_DINHEIRO)) {
      const valor = paraNumero(m[2]);
      if (valor == null || valor <= 0 || valor > 5_000_000) continue;
      let pontos = m[1] ? 2 : 0; // tem "R$"
      const contexto = `${anterior} ${n}`;
      if (/valor (total|pago|da transferencia|do pagamento|do pix|a pagar|cobrado)|total a pagar|valor total|total pago|^\s*valor\b|\bvalor:/.test(contexto)) pontos += 4;
      else if (/\btotal\b|\bvalor\b|\bpago\b/.test(contexto)) pontos += 2;
      if (/saldo|limite|disponivel|troco|desconto|juros|multa|tarifa|tributos|aprox|cashback|parcela de|subtotal|icms|ipi|pis|cofins|acrescimo/.test(n)) pontos -= 5;
      candidatos.push({ valor, pontos, trecho: linha.trim() });
    }
  });
  if (!candidatos.length) return null;
  candidatos.sort((a, b) => b.pontos - a.pontos || b.valor - a.valor);
  const melhor = candidatos[0];
  if (melhor.pontos < 0) return null;
  // Confiança: alta se tem rótulo claro; média se só "R$"; baixa caso contrário
  const confianca = melhor.pontos >= 5 ? 0.9 : melhor.pontos >= 2 ? 0.65 : 0.4;
  // Se há valores diferentes com a mesma pontuação máxima, a leitura é ambígua
  const empatados = new Set(candidatos.filter((c) => c.pontos === melhor.pontos).map((c) => c.valor));
  return { valor: melhor.valor, confianca: empatados.size > 1 ? Math.min(confianca, 0.5) : confianca, trecho: melhor.trecho };
}

// ---------------------------------------------------------------- DATA
function dataValida(a, m, d, hoje = new Date()) {
  if (a < 100) a += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  const limiteFuturo = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1);
  if (a < 2015 || dt.getTime() > limiteFuturo) return null;
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Encontra a data do pagamento/compra. Retorna { data, confianca, trecho } ou null. */
export function extrairData(texto, hoje = new Date()) {
  const linhas = texto.split(/\r?\n/);
  const candidatos = [];
  linhas.forEach((linha, i) => {
    const n = normalizar(linha);
    const contexto = `${normalizar(linhas[i - 1] ?? '')} ${n}`;
    const achados = [];
    for (const m of n.matchAll(/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?!\d)/g)) achados.push(dataValida(+m[3], +m[2], +m[1], hoje));
    for (const m of n.matchAll(/(?<!\d)(\d{1,2})(?:\s+de\s+|\s*[/ .-]\s*)(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?(?:\s+de\s+|\s*[/ .-]\s*)(\d{4}|\d{2})(?!\d)/g)) achados.push(dataValida(+m[3], MESES[m[2]], +m[1], hoje));
    for (const data of achados.filter(Boolean)) {
      let pontos = 0;
      if (/data (do pagamento|da transferencia|de pagamento|da compra|da transacao|de emissao|emissao)|realizad[oa]|efetuad[oa]|pago em|pagamento em|\bem\b.*\bas\b/.test(contexto)) pontos += 3;
      else if (/\bdata\b|emissao/.test(contexto)) pontos += 2;
      if (/vencimento|validade|nascimento|abertura|vigencia|previsao/.test(n)) pontos -= 4;
      candidatos.push({ data, pontos, trecho: linha.trim() });
    }
  });
  if (!candidatos.length) return null;
  candidatos.sort((a, b) => b.pontos - a.pontos);
  const melhor = candidatos[0];
  if (melhor.pontos < 0) return null;
  const distintas = new Set(candidatos.filter((c) => c.pontos === melhor.pontos).map((c) => c.data));
  return { data: melhor.data, confianca: melhor.pontos >= 2 && distintas.size === 1 ? 0.85 : 0.55, trecho: melhor.trecho };
}

// ---------------------------------------------------------------- FAVORECIDO
const RE_ROTULO_FAVORECIDO = /^(para|destino|destinatario|recebedor|favorecido|beneficiario|nome do recebedor|nome do favorecido|quem recebeu|razao social|estabelecimento|loja|empresa|cedente)\b\s*:?\s*/;

export function extrairFavorecido(texto) {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < linhas.length; i++) {
    const n = normalizar(linhas[i]);
    const m = n.match(RE_ROTULO_FAVORECIDO);
    if (!m) continue;
    let nome = linhas[i].slice(m[0].length).trim();
    if (!nome || /^(nome|instituicao|cpf|cnpj)\b/.test(normalizar(nome))) {
      // nome na linha seguinte (pulando "Nome" e similares)
      nome = linhas.slice(i + 1, i + 4).find((l) => !/^(nome|cpf|cnpj|instituicao|banco|agencia|conta|chave)\b/i.test(normalizar(l)) && /[a-z]{3}/i.test(l)) ?? '';
    }
    nome = nome.replace(/^nome\s*:?\s*/i, '').replace(/\s{2,}/g, ' ').trim();
    if (nome.length >= 3 && /[a-z]{3}/i.test(nome) && !TEM_DINHEIRO.test(nome)) return nome.slice(0, 120);
  }
  return null;
}

// ---------------------------------------------------------------- FORMA / TIPO
export function extrairFormaPagamento(texto) {
  const n = normalizar(texto);
  if (/\bpix\b/.test(n)) return 'PIX';
  if (/boleto|codigo de barras|linha digitavel/.test(n)) return 'Boleto';
  if (/cartao de credito|\bcredito\b.*(visa|master|elo)|\bcredito a vista\b/.test(n)) return 'Cartão de crédito';
  if (/cartao de debito|\bdebito\b.*(visa|master|elo)/.test(n)) return 'Cartão de débito';
  if (/\bted\b|\bdoc\b|transferencia/.test(n)) return 'Transferência';
  if (/dinheiro|especie/.test(n)) return 'Dinheiro';
  return null;
}

export function tipoDocumento(texto) {
  const n = normalizar(texto);
  if (/nf-?e|nfc-?e|danfe|nota fiscal/.test(n)) return 'nota fiscal';
  if (/cupom fiscal|cupom/.test(n)) return 'cupom fiscal';
  if (/\bpix\b/.test(n) && /comprovante|transferencia|enviado|realizado/.test(n)) return 'comprovante pix';
  if (/boleto|codigo de barras/.test(n)) return 'boleto';
  if (/recibo/.test(n)) return 'recibo';
  if (/comprovante|transferencia|pagamento/.test(n)) return 'comprovante de pagamento';
  return null;
}

// ---------------------------------------------------------------- OBRA / CATEGORIA
const contemTermo = (textoNorm, termo) => {
  const t = normalizar(termo).trim();
  if (!t) return false;
  return new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(textoNorm);
};

/** Retorna a obra citada no texto, SOMENTE se exatamente uma obra for citada. */
export function identificarObra(texto, obras) {
  const n = normalizar(texto);
  const achadas = obras.filter((o) => [o.nome, ...(o.apelidos ?? [])].some((a) => contemTermo(n, a)));
  return achadas.length === 1 ? achadas[0] : null;
}

export function sugerirCategoria(texto, categorias) {
  const n = normalizar(texto);
  let melhor = null;
  for (const c of categorias) {
    const acertos = (c.palavras_chave ?? []).filter((p) => contemTermo(n, p)).length;
    if (acertos && (!melhor || acertos > melhor.acertos)) melhor = { categoria: c, acertos };
  }
  return melhor?.categoria ?? null;
}

// ---------------------------------------------------------------- DECISÃO
/**
 * Analisa uma mensagem (texto + texto lido dos anexos) e decide se é despesa.
 * @returns {{ ehDespesa: boolean, motivo: string, motivos: string[], valor, data, fornecedor,
 *            formaPagamento, tipo, confianca: number }}
 */
export function analisarMensagem({ texto = '', textoAnexo = '', temAnexo = false }, hoje = new Date()) {
  const motivos = [];
  const nAnexo = normalizar(textoAnexo);
  const nTexto = normalizar(texto);
  const palavrasDoc = PALAVRAS_COMPROVANTE.filter((p) => nAnexo.includes(p));
  const palavrasGasto = PALAVRAS_GASTO.filter((p) => contemTermo(nTexto, p));

  const vAnexo = textoAnexo ? extrairValor(textoAnexo) : null;
  const vTexto = texto ? extrairValor(texto) ?? extrairValorSolto(texto) : null;
  const dAnexo = textoAnexo ? extrairData(textoAnexo, hoje) : null;

  let ehDespesa = false;
  let confianca = 0;
  if (temAnexo && palavrasDoc.length >= 2 && vAnexo) {
    ehDespesa = true; confianca = 0.55 + Math.min(palavrasDoc.length, 4) * 0.05 + (vAnexo.confianca - 0.4) * 0.4;
    motivos.push(`documento com termos de pagamento (${palavrasDoc.slice(0, 3).join(', ')})`, `valor encontrado: "${vAnexo.trecho}"`);
  } else if (temAnexo && palavrasDoc.length >= 2) {
    ehDespesa = true; confianca = 0.35;
    motivos.push(`documento com termos de pagamento (${palavrasDoc.slice(0, 3).join(', ')}), mas o valor não pôde ser lido`);
  } else if (temAnexo && vAnexo && vAnexo.confianca >= 0.65) {
    ehDespesa = true; confianca = 0.4;
    motivos.push(`imagem com valor em reais ("${vAnexo.trecho}"), sem outros termos de comprovante`);
  } else if (temAnexo && palavrasGasto.length && vTexto) {
    ehDespesa = true; confianca = 0.45;
    motivos.push(`anexo com legenda de gasto ("${texto.trim().slice(0, 60)}")`);
  } else if (!temAnexo && palavrasGasto.length && vTexto) {
    ehDespesa = true; confianca = 0.4;
    motivos.push(`mensagem de texto citando gasto (${palavrasGasto.slice(0, 2).join(', ')}) e valor`);
  }

  if (!ehDespesa) {
    const motivo = temAnexo
      ? (textoAnexo.trim() ? 'imagem/documento sem sinais de comprovante (ex.: foto da obra)' : 'não foi possível ler texto no anexo')
      : 'conversa sem evidência de despesa';
    return { ehDespesa: false, motivo, motivos: [motivo], confianca: 0 };
  }

  const valor = vAnexo?.valor ?? vTexto?.valor ?? null;
  if (vAnexo && vTexto && vAnexo.valor !== vTexto.valor) motivos.push(`atenção: valor no texto (${vTexto.valor}) difere do comprovante (${vAnexo.valor})`);
  const textoTodo = `${textoAnexo}\n${texto}`;
  const data = dAnexo?.data ?? extrairData(texto, hoje)?.data ?? null;
  if (!data) motivos.push('data não encontrada no comprovante (use a data da mensagem se for o caso)');
  if (!valor) confianca = Math.min(confianca, 0.35);
  if (!data) confianca -= 0.1;

  return {
    ehDespesa: true,
    motivo: motivos[0],
    motivos,
    valor,
    data,
    fornecedor: extrairFavorecido(textoAnexo) ?? null,
    formaPagamento: extrairFormaPagamento(textoTodo),
    tipo: tipoDocumento(textoAnexo),
    confianca: Math.max(0.1, Math.min(0.95, Math.round(confianca * 100) / 100)),
  };
}

/** Em mensagens de texto as pessoas escrevem "paguei 350 no frete" (sem centavos) */
function extrairValorSolto(texto) {
  const m = normalizar(texto).match(/(?:r\$\s*|(?:paguei|pagamos|gastei|gastamos|pix de|comprei .{0,30}? por)\s+(?:r\$\s*)?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?(?![\d,])/);
  if (!m) return null;
  const valor = Number(m[1].replace(/\./g, '') + (m[2] ? `.${m[2]}` : ''));
  return valor > 0 ? { valor, confianca: 0.5, trecho: m[0] } : null;
}
