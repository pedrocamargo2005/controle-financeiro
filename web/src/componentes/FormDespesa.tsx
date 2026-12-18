import { useRef, useState } from 'react';
import { enviarComprovante, possiveisDuplicatas, removerComprovante, salvarDespesa, useDados, type DadosDespesa } from '../lib/dados';
import { dataBR, hojeISO, lerValor, moeda } from '../lib/formatar';
import { FORMAS_PAGAMENTO, ROTULO_STATUS_DESPESA, type Despesa, type StatusDespesa } from '../lib/tipos';
import { Miniaturas } from './Comprovantes';
import { IconeAnexo } from './Icones';
import { Modal } from './Modal';
import { useToast } from './Toast';

interface Campos {
  obra_id: string; categoria_id: string; descricao: string; valor: string; data_despesa: string;
  fornecedor: string; forma_pagamento: string; observacoes: string;
}

/** Data (AAAA-MM-DD) no fuso do navegador */
const dataLocal = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const paraCampos = (d?: Despesa | null, obraInicial?: string): Campos => ({
  obra_id: d?.obra_id ?? d?.obra_sugerida_id ?? obraInicial ?? '',
  categoria_id: d?.categoria_id ?? '',
  descricao: d?.descricao ?? '',
  valor: d?.valor != null ? d.valor.toFixed(2).replace('.', ',') : '',
  data_despesa: d?.data_despesa ?? (d ? '' : hojeISO()),
  fornecedor: d?.fornecedor ?? '',
  forma_pagamento: d?.forma_pagamento ?? '',
  observacoes: d?.observacoes ?? '',
});

/**
 * Formulário de despesa. modo "manual" = lançamento/edição; modo "revisao" =
 * conferência de uma despesa vinda do WhatsApp (botões Confirmar/Descartar).
 */
export function FormularioDespesa({ despesa, modo, aoConcluir, aoCancelar, obraInicial }: {
  despesa?: Despesa | null; modo: 'manual' | 'revisao'; aoConcluir: () => void; aoCancelar?: () => void; obraInicial?: string;
}) {
  const { obras, categorias, obraPorId, recarregar } = useDados();
  const toast = useToast();
  const [c, setC] = useState<Campos>(() => paraCampos(despesa, obraInicial));
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [duplicatas, setDuplicatas] = useState<Despesa[] | null>(null);
  const entradaArquivo = useRef<HTMLInputElement>(null);
  const muda = (k: keyof Campos) => (e: { target: { value: string } }) => { setC({ ...c, [k]: e.target.value }); setDuplicatas(null); };

  const sugerida = despesa?.obra_sugerida_id && !despesa.obra_id ? obraPorId.get(despesa.obra_sugerida_id) : null;

  async function salvar(status: StatusDespesa) {
    setErro(null);
    const valor = lerValor(c.valor);
    if (status !== 'descartada') {
      if (c.valor && (valor == null || valor <= 0)) return setErro('Valor inválido. Use o formato 1.234,56.');
      if (status === 'confirmada' && (!c.obra_id || !valor || !c.data_despesa)) return setErro('Para confirmar, informe obra, valor e data.');
      // Aviso de possível duplicidade (mesmo valor, data próxima) — pede confirmação uma vez
      if (valor && c.data_despesa && duplicatas === null) {
        const achadas = await possiveisDuplicatas(valor, c.data_despesa, despesa?.id);
        if (achadas.length) { setDuplicatas(achadas); return; }
      }
    }
    setSalvando(true);
    try {
      const dados: DadosDespesa = {
        obra_id: status === 'descartada' ? despesa?.obra_id ?? null : c.obra_id || null,
        categoria_id: c.categoria_id || null,
        descricao: c.descricao.trim() || null,
        valor, data_despesa: c.data_despesa || null,
        fornecedor: c.fornecedor.trim() || null,
        forma_pagamento: c.forma_pagamento || null,
        observacoes: c.observacoes.trim() || null,
        status,
      };
      const salva = await salvarDespesa(dados, despesa?.id);
      const falhas: string[] = [];
      for (const a of arquivos) await enviarComprovante(salva.id, a).catch((e: Error) => falhas.push(e.message));
      await recarregar();
      if (falhas.length) toast(falhas.join(' '), true);
      toast(status === 'confirmada' ? 'Despesa confirmada.' : status === 'descartada' ? 'Item descartado.' : 'Despesa salva como pendente de revisão.');
      aoConcluir();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar');
    } finally {
      setSalvando(false);
    }
  }

  async function remover(id: string, caminho: string) {
    if (!confirm('Remover este comprovante?')) return;
    try { await removerComprovante(id, caminho); await recarregar(); toast('Comprovante removido.'); }
    catch (e) { toast((e as Error).message, true); }
  }

  const completo = Boolean(c.obra_id && lerValor(c.valor) && c.data_despesa);
  const statusManual: StatusDespesa = completo ? 'confirmada' : 'pendente_revisao';

  const botoes = modo === 'revisao' ? (
    <>
      <button type="button" className="botao perigo" disabled={salvando} onClick={() => salvar('descartada')} title="Não é uma despesa ou está repetida">Descartar</button>
      <button type="button" className="botao" disabled={salvando} onClick={() => salvar('pendente_revisao')}>Salvar e revisar depois</button>
      <button type="button" className="botao sucesso" disabled={salvando} onClick={() => salvar('confirmada')}>
        {duplicatas?.length ? 'Confirmar mesmo assim' : 'Confirmar lançamento'}
      </button>
    </>
  ) : (
    <>
      {aoCancelar && <button type="button" className="botao" onClick={aoCancelar}>Cancelar</button>}
      <button type="button" className="botao primario" disabled={salvando} onClick={() => salvar(statusManual)}>
        {salvando ? 'Salvando…' : duplicatas?.length ? 'Salvar mesmo assim' : 'Salvar'}
      </button>
    </>
  );

  return (
    <form onSubmit={(e) => { e.preventDefault(); salvar(modo === 'revisao' ? 'confirmada' : statusManual); }}>
      {erro && <div className="aviso perigo">{erro}</div>}
      {sugerida && <div className="aviso info">Obra sugerida pela leitura automática: <b>{sugerida.nome}</b>. Confira antes de confirmar.</div>}
      {duplicatas && duplicatas.length > 0 && (
        <div className="aviso alerta">
          <b>Possível despesa repetida.</b> Já existe{duplicatas.length > 1 ? 'm' : ''} lançamento{duplicatas.length > 1 ? 's' : ''} com o mesmo valor em data próxima:
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {duplicatas.map((d) => (
              <li key={d.id}>{dataBR(d.data_despesa)} · {moeda(d.valor)} · {d.descricao || d.fornecedor || 'sem descrição'} · {obraPorId.get(d.obra_id ?? '')?.nome ?? 'sem obra'} ({ROTULO_STATUS_DESPESA[d.status]})</li>
            ))}
          </ul>
          Se não for repetida, clique novamente para salvar. Se for, use “Descartar” ou cancele.
        </div>
      )}
      <div className="form-grade">
        <div className="campo">
          <label htmlFor="f-obra">Obra {modo === 'revisao' && '*'}</label>
          <select id="f-obra" value={c.obra_id} onChange={muda('obra_id')}>
            <option value="">— Pendente de classificação —</option>
            {obras.map((o) => <option key={o.id} value={o.id}>{o.nome}{o.status === 'concluida' ? ' (concluída)' : ''}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="f-cat">Categoria</label>
          <select id="f-cat" value={c.categoria_id} onChange={muda('categoria_id')}>
            <option value="">— Sem categoria —</option>
            {categorias.filter((x) => x.ativa || x.id === c.categoria_id).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="f-valor">Valor (R$) *</label>
          <input id="f-valor" inputMode="decimal" placeholder="0,00" value={c.valor} onChange={muda('valor')} autoComplete="off" />
        </div>
        <div className="campo">
          <label htmlFor="f-data">Data da despesa *</label>
          <input id="f-data" type="date" value={c.data_despesa} onChange={muda('data_despesa')} />
          {!c.data_despesa && despesa?.mensagem_data && (
            <button type="button" className="botao pequeno" style={{ alignSelf: 'flex-start' }}
              onClick={() => setC({ ...c, data_despesa: dataLocal(despesa.mensagem_data!) })}>
              Usar a data da mensagem ({dataBR(dataLocal(despesa.mensagem_data))})
            </button>
          )}
        </div>
        <div className="campo inteiro">
          <label htmlFor="f-desc">Descrição</label>
          <input id="f-desc" placeholder="Ex.: 20 sacos de cimento" value={c.descricao} onChange={muda('descricao')} />
        </div>
        <div className="campo">
          <label htmlFor="f-forn">Fornecedor / favorecido</label>
          <input id="f-forn" value={c.fornecedor} onChange={muda('fornecedor')} />
        </div>
        <div className="campo">
          <label htmlFor="f-pag">Forma de pagamento</label>
          <select id="f-pag" value={c.forma_pagamento} onChange={muda('forma_pagamento')}>
            <option value="">—</option>
            {FORMAS_PAGAMENTO.map((f) => <option key={f}>{f}</option>)}
            {c.forma_pagamento && !FORMAS_PAGAMENTO.includes(c.forma_pagamento) && <option>{c.forma_pagamento}</option>}
          </select>
        </div>
        <div className="campo inteiro">
          <label htmlFor="f-obs">Observações</label>
          <textarea id="f-obs" value={c.observacoes} onChange={muda('observacoes')} />
        </div>
        <div className="campo inteiro">
          <label>Comprovantes</label>
          {despesa?.comprovantes?.length ? <Miniaturas comprovantes={despesa.comprovantes} aoRemover={(x) => remover(x.id, x.storage_path)} /> : null}
          <div className="area-arquivo" role="button" tabIndex={0} onClick={() => entradaArquivo.current?.click()}
            onKeyDown={(e) => e.key === 'Enter' && entradaArquivo.current?.click()}>
            <IconeAnexo /> {arquivos.length ? `${arquivos.length} arquivo(s) para enviar: ${arquivos.map((a) => a.name).join(', ')}` : 'Anexar foto ou PDF do comprovante'}
          </div>
          <input ref={entradaArquivo} type="file" multiple hidden accept="image/*,application/pdf"
            onChange={(e) => setArquivos([...arquivos, ...Array.from(e.target.files ?? [])])} />
        </div>
      </div>
      {modo === 'manual' && !completo && (
        <p className="suave pequeno" style={{ marginBottom: 0 }}>Sem obra, valor ou data, a despesa fica como <b>pendente de revisão</b> e não entra nos totais.</p>
      )}
      <div className="acoes" style={{ justifyContent: 'flex-end', marginTop: 16 }}>{botoes}</div>
    </form>
  );
}

export function ModalDespesa({ despesa, aoFechar, obraInicial }: { despesa?: Despesa | null; aoFechar: () => void; obraInicial?: string }) {
  return (
    <Modal titulo={despesa ? 'Editar despesa' : 'Nova despesa'} aoFechar={aoFechar}>
      <FormularioDespesa despesa={despesa} modo="manual" aoConcluir={aoFechar} aoCancelar={aoFechar} obraInicial={obraInicial} />
    </Modal>
  );
}
