import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BotaoComprovante } from '../componentes/Comprovantes';
import { ModalDespesa } from '../componentes/FormDespesa';
import { BarrasHorizontais, BarrasMensais } from '../componentes/Graficos';
import { IconeMais } from '../componentes/Icones';
import { Cabecalho } from '../componentes/Layout';
import { Confirmar, Modal } from '../componentes/Modal';
import { useToast } from '../componentes/Toast';
import { baixarCSV, confirmadas, porCategoria, porMes, soma } from '../lib/calculos';
import { corDaObra, useModoEscuro } from '../lib/cores';
import { excluirObra, salvarObra, useDados } from '../lib/dados';
import { chaveMes, dataBR, hojeISO, lerValor, mesLongo, moeda } from '../lib/formatar';
import { ROTULO_ORIGEM, ROTULO_STATUS_OBRA, type Despesa, type Obra, type StatusObra } from '../lib/tipos';

export function Obras() {
  const { obras, despesas, indiceObra, carregando } = useDados();
  const escuro = useModoEscuro();
  const [editando, setEditando] = useState<Obra | null | undefined>(undefined);
  if (carregando) return <div className="carregando">Carregando…</div>;

  return (
    <>
      <Cabecalho titulo="Obras" subtitulo="Cada obra tem seu próprio controle financeiro.">
        <button className="botao primario" onClick={() => setEditando(null)}><IconeMais /> Nova obra</button>
      </Cabecalho>
      <div className="grade-obras">
        {obras.map((o) => {
          const dela = despesas.filter((d) => d.obra_id === o.id);
          const conf = confirmadas(dela);
          const total = soma(conf);
          const pend = despesas.filter((d) => d.status === 'pendente_revisao' && (d.obra_id ?? d.obra_sugerida_id) === o.id).length;
          const ultima = conf[0]?.data_despesa;
          return (
            <Link key={o.id} to={`/obras/${o.id}`} className="cartao" style={{ textDecoration: 'none', color: 'inherit', borderTop: `4px solid ${corDaObra(indiceObra.get(o.id) ?? 99, escuro)}` }}>
              <div className="cartao-titulo" style={{ marginBottom: 6 }}>
                <h2>{o.nome}</h2>
                <span className={`etiqueta ${o.status === 'em_andamento' ? 'sucesso' : ''}`}>{ROTULO_STATUS_OBRA[o.status]}</span>
              </div>
              <div className="kpi-rotulo">Total gasto desde o início</div>
              <div className="kpi-valor">{moeda(total)}</div>
              <div className="kpi-sub">
                {conf.length} despesa{conf.length === 1 ? '' : 's'} confirmada{conf.length === 1 ? '' : 's'}
                {ultima && ` · última em ${dataBR(ultima)}`}
              </div>
              {o.orcamento ? <div className="kpi-sub">Orçamento: {moeda(o.orcamento)} ({Math.round((total / o.orcamento) * 100)}% utilizado)</div> : null}
              {pend > 0 && <div style={{ marginTop: 10 }}><span className="etiqueta alerta">{pend} pendente{pend > 1 ? 's' : ''} de revisão</span></div>}
            </Link>
          );
        })}
      </div>
      {obras.length === 0 && <div className="cartao vazio"><strong>Nenhuma obra cadastrada</strong>Cadastre a primeira obra.</div>}
      {editando !== undefined && <ModalObra obra={editando} aoFechar={() => setEditando(undefined)} />}
    </>
  );
}

function ModalObra({ obra, aoFechar }: { obra: Obra | null; aoFechar: () => void }) {
  const { recarregar } = useDados();
  const toast = useToast();
  const [c, setC] = useState({
    nome: obra?.nome ?? '', apelidos: (obra?.apelidos ?? []).join(', '), status: obra?.status ?? 'em_andamento',
    endereco: obra?.endereco ?? '', cliente: obra?.cliente ?? '', responsavel: obra?.responsavel ?? '',
    data_inicio: obra?.data_inicio ?? '', orcamento: obra?.orcamento != null ? String(obra.orcamento).replace('.', ',') : '', observacoes: obra?.observacoes ?? '',
  });
  const [erro, setErro] = useState<string | null>(null);
  const muda = (k: keyof typeof c) => (e: { target: { value: string } }) => setC({ ...c, [k]: e.target.value });

  const salvar = async () => {
    if (!c.nome.trim()) return setErro('Informe o nome da obra.');
    const orcamento = c.orcamento ? lerValor(c.orcamento) : null;
    if (c.orcamento && orcamento == null) return setErro('Orçamento inválido.');
    try {
      await salvarObra({
        nome: c.nome.trim().toUpperCase(), apelidos: c.apelidos.split(','), status: c.status as StatusObra,
        endereco: c.endereco || null, cliente: c.cliente || null, responsavel: c.responsavel || null,
        data_inicio: c.data_inicio || null, orcamento, observacoes: c.observacoes || null,
      }, obra?.id);
      await recarregar();
      toast(obra ? 'Obra atualizada.' : 'Obra cadastrada.');
      aoFechar();
    } catch (e) { setErro((e as Error).message); }
  };

  return (
    <Modal titulo={obra ? 'Editar obra' : 'Nova obra'} aoFechar={aoFechar}
      rodape={<><button className="botao" onClick={aoFechar}>Cancelar</button><button className="botao primario" onClick={salvar}>Salvar</button></>}>
      {erro && <div className="aviso perigo">{erro}</div>}
      <div className="form-grade">
        <div className="campo"><label htmlFor="o-nome">Nome *</label><input id="o-nome" value={c.nome} onChange={muda('nome')} /></div>
        <div className="campo"><label htmlFor="o-status">Situação</label>
          <select id="o-status" value={c.status} onChange={muda('status')}>
            {Object.entries(ROTULO_STATUS_OBRA).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select></div>
        <div className="campo inteiro"><label htmlFor="o-apelidos">Como a obra é chamada no WhatsApp</label>
          <input id="o-apelidos" placeholder="Ex.: nova alvorada, alvorada" value={c.apelidos} onChange={muda('apelidos')} />
          <span className="ajuda">Separe por vírgula. O agente usa esses nomes para reconhecer a obra nas mensagens.</span></div>
        <div className="campo inteiro"><label htmlFor="o-end">Endereço</label><input id="o-end" value={c.endereco} onChange={muda('endereco')} /></div>
        <div className="campo"><label htmlFor="o-cli">Cliente / proprietário</label><input id="o-cli" value={c.cliente} onChange={muda('cliente')} /></div>
        <div className="campo"><label htmlFor="o-resp">Responsável</label><input id="o-resp" value={c.responsavel} onChange={muda('responsavel')} /></div>
        <div className="campo"><label htmlFor="o-ini">Data de início</label><input id="o-ini" type="date" value={c.data_inicio} onChange={muda('data_inicio')} /></div>
        <div className="campo"><label htmlFor="o-orc">Orçamento previsto (R$)</label><input id="o-orc" inputMode="decimal" value={c.orcamento} onChange={muda('orcamento')} /></div>
        <div className="campo inteiro"><label htmlFor="o-obs">Observações</label><textarea id="o-obs" value={c.observacoes} onChange={muda('observacoes')} /></div>
      </div>
    </Modal>
  );
}

function agruparPorMes(ds: Despesa[]) {
  const grupos = new Map<string, Despesa[]>();
  for (const d of ds) {
    const k = d.data_despesa ? chaveMes(d.data_despesa) : 'sem-data';
    grupos.set(k, [...(grupos.get(k) ?? []), d]);
  }
  return [...grupos.entries()].sort(([a], [b]) => b.localeCompare(a));
}

export function ObraDetalhe() {
  const { id } = useParams();
  const { obraPorId, despesas, categoriaPorId, indiceObra, carregando, recarregar } = useDados();
  const escuro = useModoEscuro();
  const toast = useToast();
  const navegar = useNavigate();
  const [editando, setEditando] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [despesaAberta, setDespesaAberta] = useState<Despesa | null | undefined>(undefined);

  if (carregando) return <div className="carregando">Carregando…</div>;
  const obra = obraPorId.get(id ?? '');
  if (!obra) return <div className="cartao vazio"><strong>Obra não encontrada</strong><Link to="/obras">Voltar</Link></div>;

  const conf = confirmadas(despesas.filter((d) => d.obra_id === obra.id));
  const total = soma(conf);
  const mesAtual = chaveMes(hojeISO());
  const doMes = soma(conf.filter((d) => chaveMes(d.data_despesa!) === mesAtual));
  const serie = [{ id: obra.id, nome: obra.nome, cor: corDaObra(indiceObra.get(obra.id) ?? 99, escuro) }];
  const meses = porMes(conf, serie, undefined, conf.length ? mesAtual : undefined);
  const mesesComGasto = meses.filter((m) => m.valores[obra.id]).length;
  const pendentes = despesas.filter((d) => d.status === 'pendente_revisao' && (d.obra_id ?? d.obra_sugerida_id) === obra.id).length;

  const exportar = () => baixarCSV(`${obra.nome.toLowerCase().replace(/\s+/g, '-')}-despesas.csv`, [
    ['Data', 'Categoria', 'Descrição', 'Fornecedor', 'Forma de pagamento', 'Valor', 'Origem', 'Enviado por'],
    ...[...conf].reverse().map((d) => [dataBR(d.data_despesa), categoriaPorId.get(d.categoria_id ?? '')?.nome ?? '', d.descricao, d.fornecedor, d.forma_pagamento, d.valor!.toFixed(2).replace('.', ','), ROTULO_ORIGEM[d.origem], d.remetente]),
  ]);

  const apagar = async () => {
    try { await excluirObra(obra.id); await recarregar(); toast('Obra excluída.'); navegar('/obras'); }
    catch (e) { toast((e as Error).message, true); setExcluir(false); }
  };

  return (
    <>
      <p style={{ margin: '0 0 8px' }}><Link to="/obras" className="pequeno">← Obras</Link></p>
      <Cabecalho titulo={obra.nome} subtitulo={[ROTULO_STATUS_OBRA[obra.status], obra.endereco, obra.cliente && `Cliente: ${obra.cliente}`, obra.data_inicio && `Início: ${dataBR(obra.data_inicio)}`].filter(Boolean).join(' · ')}>
        <button className="botao" onClick={exportar} disabled={!conf.length}>Exportar</button>
        <button className="botao" onClick={() => setEditando(true)}>Editar obra</button>
        <button className="botao primario" onClick={() => setDespesaAberta(null)}><IconeMais /> Nova despesa</button>
      </Cabecalho>
      {pendentes > 0 && <div className="aviso alerta">{pendentes} despesa(s) sugerida(s) para esta obra aguardando revisão. <Link to={`/revisao`}>Revisar →</Link></div>}

      <div className="grade-kpi">
        <div className="cartao"><div className="kpi-rotulo">Total acumulado desde o início</div><div className="kpi-valor">{moeda(total)}</div><div className="kpi-sub">{conf.length} despesas confirmadas</div></div>
        <div className="cartao"><div className="kpi-rotulo">Gasto em {mesLongo(mesAtual)}</div><div className="kpi-valor">{moeda(doMes)}</div></div>
        <div className="cartao"><div className="kpi-rotulo">Média por mês com gasto</div><div className="kpi-valor">{moeda(mesesComGasto ? total / mesesComGasto : 0)}</div><div className="kpi-sub">{mesesComGasto} mês(es) com despesas</div></div>
        <div className="cartao"><div className="kpi-rotulo">Orçamento</div><div className="kpi-valor">{obra.orcamento ? `${Math.round((total / obra.orcamento) * 100)}%` : '—'}</div><div className="kpi-sub">{obra.orcamento ? `${moeda(total)} de ${moeda(obra.orcamento)}` : 'Não informado'}</div></div>
      </div>

      <div className="grade-2">
        <div className="cartao"><div className="cartao-titulo"><h2>Gastos por mês</h2></div><BarrasMensais meses={meses} series={serie} /></div>
        <div className="cartao"><div className="cartao-titulo"><h2>Por categoria</h2></div><BarrasHorizontais itens={porCategoria(conf, categoriaPorId)} corPadrao={serie[0].cor} vazio="Sem despesas confirmadas" /></div>
      </div>

      <div className="cartao">
        <div className="cartao-titulo"><h2>Histórico por mês</h2></div>
        {conf.length === 0 ? <div className="vazio"><strong>Nenhuma despesa confirmada nesta obra</strong>Saldo de despesas: {moeda(0)}.</div> :
          agruparPorMes(conf).map(([mes, lista]) => (
            <div className="grupo-mes" key={mes}>
              <div className="grupo-mes-cab"><h3 style={{ textTransform: 'capitalize' }}>{mesLongo(mes)}</h3><b className="num">{moeda(soma(lista))}</b></div>
              <div className="tabela-rolagem">
                <table className="tabela">
                  <tbody>{lista.map((d) => (
                    <tr key={d.id}>
                      <td className="nowrap num" style={{ width: 96 }}>{dataBR(d.data_despesa)}</td>
                      <td className="descricao-celula"><div>{d.descricao || d.fornecedor || '—'}</div><div className="suave pequeno">{[categoriaPorId.get(d.categoria_id ?? '')?.nome, d.fornecedor && d.descricao ? d.fornecedor : null, ROTULO_ORIGEM[d.origem]].filter(Boolean).join(' · ')}</div></td>
                      <td className="direita num nowrap">{moeda(d.valor)}</td>
                      <td style={{ width: 70 }}><BotaoComprovante comprovantes={d.comprovantes ?? []} /></td>
                      <td style={{ width: 70 }}><button className="botao pequeno" onClick={() => setDespesaAberta(d)}>Editar</button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
          ))}
      </div>
      {obra.observacoes && <div className="cartao" style={{ marginTop: 16 }}><h3>Observações</h3><p style={{ whiteSpace: 'pre-wrap' }}>{obra.observacoes}</p></div>}
      <p style={{ marginTop: 20 }}><button className="botao pequeno perigo" onClick={() => setExcluir(true)}>Excluir obra</button></p>

      {editando && <ModalObra obra={obra} aoFechar={() => setEditando(false)} />}
      {despesaAberta !== undefined && <ModalDespesa despesa={despesaAberta} obraInicial={obra.id} aoFechar={() => setDespesaAberta(undefined)} />}
      {excluir && <Confirmar titulo="Excluir obra" perigo textoBotao="Excluir" aoFechar={() => setExcluir(false)} aoConfirmar={apagar}
        mensagem={<>Excluir a obra <b>{obra.nome}</b>? Só é possível se ela não tiver despesas vinculadas. Para obras finalizadas, prefira mudar a situação para “Concluída”.</>} />}
    </>
  );
}
