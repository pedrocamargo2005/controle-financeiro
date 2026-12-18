// Processa mensagens (vindas do WhatsApp Web ou de uma conversa exportada)
// e registra as despesas encontradas como PENDENTES DE REVISÃO.
//
// Proteções contra duplicidade, em camadas:
//  1. mensagem já processada antes (tabela mensagens_processadas) → pula
//  2. arquivo idêntico já anexado (hash SHA-256 do comprovante)    → "duplicada"
//  3. mesmo valor com data próxima já existente                    → cria, mas marca
//     "possível duplicata" para a pessoa decidir na Revisão
import crypto from 'node:crypto';
import { analisarMensagem, identificarObra, sugerirCategoria } from './extrair.mjs';
import { textoDoAnexo } from './ocr.mjs';

const BUCKET = 'comprovantes';
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
export const chaveTexto = (...partes) => sha256(Buffer.from(partes.join('|'))).slice(0, 40);

const EXTENSAO = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf', 'image/heic': 'heic' };

export class Processador {
  /**
   * @param sb cliente Supabase autenticado (conta do agente)
   * @param opcoes.tipo 'whatsapp_web' | 'whatsapp_exportacao'
   * @param opcoes.obraPadrao nome da obra sugerida quando a mensagem não cita nenhuma (ex.: importação inicial)
   * @param opcoes.simular true = não grava nada, só mostra o que faria
   */
  constructor(sb, { tipo, obraPadrao = null, simular = false, log = console.log }) {
    Object.assign(this, { sb, tipo, obraPadraoNome: obraPadrao, simular, log });
    this.resumo = { mensagens_lidas: 0, despesas_criadas: 0, duplicadas_ignoradas: 0, ignoradas: 0, ja_processadas: 0, erros: 0 };
    this.ultimaMensagem = null;
  }

  async iniciar() {
    const [o, c] = await Promise.all([
      this.sb.from('obras').select('id, nome, apelidos, status'),
      this.sb.from('categorias').select('id, nome, palavras_chave').eq('ativa', true),
    ]);
    if (o.error) throw o.error;
    this.obras = o.data;
    this.categorias = c.data ?? [];
    if (this.obraPadraoNome) {
      this.obraPadrao = this.obras.find((x) => x.nome === this.obraPadraoNome.trim().toUpperCase());
      if (!this.obraPadrao) throw new Error(`Obra "${this.obraPadraoNome}" não encontrada. Obras cadastradas: ${this.obras.map((x) => x.nome).join(', ')}`);
    }
    if (!this.simular) {
      const { data, error } = await this.sb.from('sincronizacoes').insert({ tipo: this.tipo }).select('id').single();
      if (error) throw error;
      this.sincronizacaoId = data.id;
    }
  }

  async jaProcessada(chave) {
    const { data } = await this.sb.from('mensagens_processadas').select('mensagem_chave').eq('mensagem_chave', chave).maybeSingle();
    return Boolean(data);
  }

  async marcar(chave, msg, resultado, motivo, despesaId = null) {
    if (this.simular) return;
    await this.sb.from('mensagens_processadas').upsert({
      mensagem_chave: chave, mensagem_data: msg.data?.toISOString() ?? null, remetente: msg.remetente ?? null,
      resultado, motivo: motivo?.slice(0, 500) ?? null, despesa_id: despesaId,
    });
  }

  /**
   * @param msg { chave, data: Date, remetente, texto, anexos: [{ nome, mime, bytes }], contexto }
   *   contexto = mensagens vizinhas do mesmo remetente (ajuda a identificar a obra)
   */
  async processar(msg) {
    this.resumo.mensagens_lidas++;
    if (msg.data && (!this.ultimaMensagem || msg.data > this.ultimaMensagem)) this.ultimaMensagem = msg.data;
    const itens = msg.anexos?.length ? msg.anexos.map((a, i) => ({ anexo: a, chave: msg.anexos.length > 1 ? `${msg.chave}#${i}` : msg.chave })) : [{ anexo: null, chave: msg.chave }];
    for (const item of itens) {
      try { await this.processarItem(msg, item); }
      catch (e) {
        this.resumo.erros++;
        this.log(`  ✘ erro na mensagem de ${msg.remetente ?? '?'} (${msg.data?.toLocaleString('pt-BR') ?? ''}): ${e.message}`);
        await this.marcar(item.chave, msg, 'erro', e.message).catch(() => {});
      }
    }
  }

  async processarItem(msg, { anexo, chave }) {
    if (await this.jaProcessada(chave)) { this.resumo.ja_processadas++; return; }
    const quando = msg.data ? msg.data.toLocaleString('pt-BR') : 'data desconhecida';

    let hash = null;
    if (anexo) {
      hash = sha256(anexo.bytes);
      const { data: existente } = await this.sb.from('comprovantes').select('despesa_id').eq('hash_sha256', hash).maybeSingle();
      if (existente) {
        this.resumo.duplicadas_ignoradas++;
        this.log(`  = comprovante repetido (${quando}, ${msg.remetente}) — já cadastrado`);
        return this.marcar(chave, msg, 'duplicada', 'arquivo idêntico já cadastrado', existente.despesa_id);
      }
    }

    const textoAnexo = anexo ? await textoDoAnexo(anexo) : '';
    const analise = analisarMensagem({ texto: msg.texto ?? '', textoAnexo, temAnexo: Boolean(anexo) });
    if (!analise.ehDespesa) {
      this.resumo.ignoradas++;
      return this.marcar(chave, msg, 'ignorada', analise.motivo);
    }

    // Obra: só sugere se exatamente uma obra for citada; senão usa a obra padrão (se houver)
    const textoObra = [msg.texto, msg.contexto, textoAnexo].filter(Boolean).join('\n');
    let obra = identificarObra(textoObra, this.obras);
    if (obra) analise.motivos.push(`obra citada na mensagem: ${obra.nome}`);
    else if (this.obraPadrao) { obra = this.obraPadrao; analise.motivos.push(`obra não citada; sugerida ${obra.nome} (importação do histórico)`); }
    else analise.motivos.push('obra não identificada: precisa de classificação');
    const categoria = sugerirCategoria(textoObra, this.categorias);

    let duplicataDe = null;
    if (analise.valor && analise.data) {
      const { data: dups } = await this.sb.rpc('possiveis_duplicatas', { p_valor: analise.valor, p_data: analise.data });
      if (dups?.length) { duplicataDe = dups[0].id; analise.motivos.push('possível duplicidade: mesmo valor em data próxima'); }
    }

    const descricao = anexo
      ? [capitalizar(analise.tipo) ?? 'Comprovante', analise.fornecedor].filter(Boolean).join(' — ')
      : (msg.texto ?? '').trim().slice(0, 140);

    const despesa = {
      status: 'pendente_revisao', origem: this.tipo,
      obra_sugerida_id: obra?.id ?? null, categoria_id: categoria?.id ?? null,
      descricao, valor: analise.valor ?? null, data_despesa: analise.data ?? null,
      fornecedor: analise.fornecedor ?? null, forma_pagamento: analise.formaPagamento ?? null,
      remetente: msg.remetente ?? null, mensagem_data: msg.data?.toISOString() ?? null,
      mensagem_texto: msg.texto?.slice(0, 2000) || null, mensagem_chave: chave,
      texto_extraido: textoAnexo ? textoAnexo.slice(0, 8000) : null,
      dados_extraidos: { motivos: analise.motivos, tipo: analise.tipo, arquivo: anexo?.nome ?? null },
      confianca: analise.confianca, possivel_duplicata_de: duplicataDe, sincronizacao_id: this.sincronizacaoId ?? null,
    };

    const rotulo = `${quando} · ${msg.remetente ?? '?'} · ${analise.valor != null ? `R$ ${analise.valor.toFixed(2).replace('.', ',')}` : 'valor ?'} · ${obra?.nome ?? 'sem obra'}`;
    if (this.simular) {
      this.resumo.despesas_criadas++;
      this.log(`  + [simulação] ${rotulo} — ${descricao}`);
      return;
    }

    // 1º o arquivo (caminho pelo hash: reenviar o mesmo arquivo nunca duplica)
    const caminho = anexo ? await this.enviarArquivo(anexo, hash) : null;
    const { data: criada, error } = await this.sb.from('despesas').insert(despesa).select('id').single();
    if (error) {
      if (error.code !== '23505') throw new Error(error.message);
      // A despesa desta mensagem já existe (leitura anterior interrompida): completa o comprovante se faltar
      const { data: antiga } = await this.sb.from('despesas').select('id, comprovantes(id)').eq('mensagem_chave', chave).maybeSingle();
      if (antiga && anexo && !antiga.comprovantes?.length) await this.registrarComprovante(antiga.id, anexo, hash, caminho);
      this.resumo.duplicadas_ignoradas++;
      return this.marcar(chave, msg, 'duplicada', 'mensagem já registrada', antiga?.id ?? null);
    }
    if (anexo) await this.registrarComprovante(criada.id, anexo, hash, caminho);
    await this.marcar(chave, msg, 'despesa', analise.motivo, criada.id);
    this.resumo.despesas_criadas++;
    this.log(`  + ${rotulo} — ${descricao}${duplicataDe ? ' (possível duplicata)' : ''}`);
  }

  async enviarArquivo(anexo, hash) {
    const caminho = `whatsapp/${hash.slice(0, 2)}/${hash}.${EXTENSAO[anexo.mime] ?? 'bin'}`;
    const up = await this.sb.storage.from(BUCKET).upload(caminho, anexo.bytes, { contentType: anexo.mime, upsert: false });
    const jaExiste = up.error && /exist|duplicate|409/i.test(`${up.error.message} ${up.error.statusCode ?? ''}`);
    if (up.error && !jaExiste) throw new Error(`falha ao enviar o comprovante: ${up.error.message}`);
    return caminho;
  }

  async registrarComprovante(despesaId, anexo, hash, caminho) {
    const { error } = await this.sb.from('comprovantes').insert({
      despesa_id: despesaId, storage_path: caminho, nome_arquivo: anexo.nome ?? caminho.split('/').pop(),
      mime_type: anexo.mime, tamanho_bytes: anexo.bytes.length, hash_sha256: hash,
    });
    if (error && error.code !== '23505') throw new Error(`falha ao registrar o comprovante: ${error.message}`);
  }

  async finalizar(erro = null, detalhes = null) {
    const r = this.resumo;
    const texto = detalhes ?? `${r.despesas_criadas} despesa(s) para revisão, ${r.ignoradas} mensagem(ns) sem despesa, ${r.ja_processadas} já lida(s) antes, ${r.erros} erro(s)`;
    if (!this.simular && this.sincronizacaoId) {
      await this.sb.from('sincronizacoes').update({
        status: erro ? 'erro' : 'concluida', finalizada_em: new Date().toISOString(),
        mensagens_lidas: r.mensagens_lidas, despesas_criadas: r.despesas_criadas, duplicadas_ignoradas: r.duplicadas_ignoradas,
        ultima_mensagem_em: this.ultimaMensagem?.toISOString() ?? null, detalhes: texto, erro: erro ? String(erro.message ?? erro).slice(0, 1000) : null,
      }).eq('id', this.sincronizacaoId);
    }
    return { ...r, detalhes: texto };
  }
}

const capitalizar = (s) => (s ? s[0].toUpperCase() + s.slice(1) : null);
