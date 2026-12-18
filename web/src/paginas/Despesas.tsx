import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BotaoComprovante } from '../componentes/Comprovantes';
import { ModalDespesa } from '../componentes/FormDespesa';
import { IconeMais } from '../componentes/Icones';
import { Cabecalho } from '../componentes/Layout';
import { Confirmar } from '../componentes/Modal';
import { useToast } from '../componentes/Toast';
import { baixarCSV, soma } from '../lib/calculos';
import { corDaObra, useModoEscuro } from '../lib/cores';
import { excluirDespesa, useDados } from '../lib/dados';
import { chaveMes, dataBR, mesLongo, moeda } from '../lib/formatar';
import { ROTULO_ORIGEM, ROTULO_STATUS_DESPESA, type Despesa } from '../lib/tipos';

export function Despesas() {
  const { despesas, obras, categorias, obraPorId, categoriaPorId, indiceObra, recarregar, carregando } = useDados();
  const escuro = useModoEscuro();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [editando, setEditando] = useState<Despesa | null | undefined>(undefined);
  const [excluindo, setExcluindo] = useState<Despesa | null>(null);

  const f = {
    obra: params.get('obra') ?? '', mes: params.get('mes') ?? '', categoria: params.get('categoria') ?? '',
    origem: params.get('origem') ?? '', status: params.get('status') ?? 'confirmada', busca: params.get('busca') ?? '',
  };
  const setF = (k: keyof typeof f, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v); else p.delete(k);
    if (k === 'status' && !v) p.set('status', 'todas');
    setParams(p, { replace: true });
  };

  const meses = useMemo(() => [...new Set(despesas.filter((d) => d.data_despesa).map((d) => chaveMes(d.data_despesa!)))].sort().reverse(), [despesas]);

  const lista = useMemo(() => {
    const b = f.busca.trim().toLowerCase();
    return despesas.filter((d) =>
      (!f.obra || (f.obra === 'sem' ? !d.obra_id : d.obra_id === f.obra)) &&
      (!f.mes || d.data_despesa?.startsWith(f.mes)) &&
      (!f.categoria || (f.categoria === 'sem' ? !d.categoria_id : d.categoria_id === f.categoria)) &&
      (!f.origem || (f.origem === 'whatsapp' ? d.origem !== 'manual' : d.origem === f.origem)) &&
      (f.status === 'todas' || d.status === f.status) &&
      (!b || [d.descricao, d.fornecedor, d.observacoes, d.remetente].some((x) => x?.toLowerCase().includes(b))));
  }, [despesas, f.obra, f.mes, f.categoria, f.origem, f.status, f.busca]);

  const total = soma(lista.filter((d) => d.status === 'confirmada'));

  const exportar = () => baixarCSV(`despesas-${new Date().toISOString().slice(0, 10)}.csv`, [
    ['Data', 'Obra', 'Categoria', 'Descrição', 'Fornecedor', 'Forma de pagamento', 'Valor', 'Status', 'Origem', 'Enviado por', 'Observações'],
    ...lista.map((d) => [dataBR(d.data_despesa), obraPorId.get(d.obra_id ?? '')?.nome ?? '', categoriaPorId.get(d.categoria_id ?? '')?.nome ?? '',
      d.descricao, d.fornecedor, d.forma_pagamento, d.valor?.toFixed(2).replace('.', ',') ?? '', ROTULO_STATUS_DESPESA[d.status], ROTULO_ORIGEM[d.origem], d.remetente, d.observacoes]),
  ]);

  const confirmarExclusao = async () => {
    if (!excluindo) return;
    try { await excluirDespesa(excluindo); await recarregar(); toast('Despesa excluída.'); }
    catch (e) { toast((e as Error).message, true); }
    setExcluindo(null);
  };

  if (carregando) return <div className="carregando">Carregando…</div>;

  return (
    <>
      <Cabecalho titulo="Despesas" subtitulo="Histórico completo, com filtros por obra, mês e categoria.">
        <button className="botao" onClick={exportar} disabled={!lista.length}>Exportar (Excel/CSV)</button>
        <button className="botao primario" onClick={() => setEditando(null)}><IconeMais /> Nova despesa</button>
      </Cabecalho>

      <div className="cartao">
        <div className="filtros">
          <div className="campo"><label htmlFor="d-obra">Obra</label>
            <select id="d-obra" value={f.obra} onChange={(e) => setF('obra', e.target.value)}>
              <option value="">Todas</option>{obras.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}<option value="sem">Sem obra (pendente)</option>
            </select></div>
          <div className="campo"><label htmlFor="d-mes">Mês</label>
            <select id="d-mes" value={f.mes} onChange={(e) => setF('mes', e.target.value)}>
              <option value="">Todos</option>{meses.map((m) => <option key={m} value={m}>{mesLongo(m)}</option>)}
            </select></div>
          <div className="campo"><label htmlFor="d-cat">Categoria</label>
            <select id="d-cat" value={f.categoria} onChange={(e) => setF('categoria', e.target.value)}>
              <option value="">Todas</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}<option value="sem">Sem categoria</option>
            </select></div>
          <div className="campo"><label htmlFor="d-origem">Origem</label>
            <select id="d-origem" value={f.origem} onChange={(e) => setF('origem', e.target.value)}>
              <option value="">Todas</option><option value="whatsapp">WhatsApp</option><option value="manual">Manual</option>
            </select></div>
          <div className="campo"><label htmlFor="d-status">Situação</label>
            <select id="d-status" value={f.status} onChange={(e) => setF('status', e.target.value)}>
              <option value="confirmada">Confirmadas</option><option value="pendente_revisao">Pendentes de revisão</option><option value="todas">Todas</option>
            </select></div>
          <div className="campo"><label htmlFor="d-busca">Buscar</label>
            <input id="d-busca" type="search" placeholder="Descrição, fornecedor…" value={f.busca} onChange={(e) => setF('busca', e.target.value)} /></div>
        </div>

        {lista.length === 0 ? (
          <div className="vazio"><strong>Nenhuma despesa encontrada</strong>Ajuste os filtros ou lance uma nova despesa.</div>
        ) : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Data</th><th>Descrição</th><th>Obra</th><th>Categoria</th><th>Origem</th><th className="direita">Valor</th><th>Comprovante</th><th></th></tr></thead>
              <tbody>
                {lista.map((d) => {
                  const obra = obraPorId.get(d.obra_id ?? '');
                  return (
                    <tr key={d.id}>
                      <td className="nowrap num">{dataBR(d.data_despesa)}</td>
                      <td className="descricao-celula">
                        <div>{d.descricao || d.fornecedor || <span className="suave">Sem descrição</span>}</div>
                        <div className="suave pequeno">{[d.descricao && d.fornecedor, d.forma_pagamento, d.remetente && `enviado por ${d.remetente}`].filter(Boolean).join(' · ')}</div>
                        {d.status !== 'confirmada' && <span className="etiqueta alerta" style={{ marginTop: 4 }}>{ROTULO_STATUS_DESPESA[d.status]}</span>}
                      </td>
                      <td className="nowrap">{obra ? <span className="etiqueta"><i className="ponto" style={{ background: corDaObra(indiceObra.get(obra.id) ?? 99, escuro) }} />{obra.nome}</span> : <span className="etiqueta alerta">Sem obra</span>}</td>
                      <td>{categoriaPorId.get(d.categoria_id ?? '')?.nome ?? <span className="suave">—</span>}</td>
                      <td><span className="etiqueta">{ROTULO_ORIGEM[d.origem]}</span></td>
                      <td className="direita num nowrap">{moeda(d.valor)}</td>
                      <td><BotaoComprovante comprovantes={d.comprovantes ?? []} /></td>
                      <td className="nowrap">
                        <button className="botao pequeno" onClick={() => setEditando(d)}>Editar</button>{' '}
                        <button className="botao pequeno perigo" onClick={() => setExcluindo(d)}>Excluir</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr><td colSpan={5}>{lista.length} lançamento{lista.length > 1 ? 's' : ''}{f.status !== 'confirmada' && ' (total considera só as confirmadas)'}</td><td className="direita num nowrap">{moeda(total)}</td><td colSpan={2}></td></tr></tfoot>
            </table>
          </div>
        )}
      </div>

      {editando !== undefined && <ModalDespesa despesa={editando} aoFechar={() => setEditando(undefined)} />}
      {excluindo && (
        <Confirmar titulo="Excluir despesa" perigo textoBotao="Excluir definitivamente" aoFechar={() => setExcluindo(null)} aoConfirmar={confirmarExclusao}
          mensagem={<>Excluir <b>{excluindo.descricao || excluindo.fornecedor || 'esta despesa'}</b> de {moeda(excluindo.valor)} ({dataBR(excluindo.data_despesa)})? Os comprovantes anexados também serão apagados. A exclusão fica registrada no histórico de auditoria.</>} />
      )}
    </>
  );
}
