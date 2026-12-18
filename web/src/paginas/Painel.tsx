import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BotaoComprovante } from '../componentes/Comprovantes';
import { BarrasHorizontais, BarrasMensais } from '../componentes/Graficos';
import { ModalDespesa } from '../componentes/FormDespesa';
import { IconeMais } from '../componentes/Icones';
import { Cabecalho } from '../componentes/Layout';
import { confirmadas, porCategoria, porMes, seriesDasObras, soma, totalPorObra } from '../lib/calculos';
import { corDaObra, useModoEscuro } from '../lib/cores';
import { useDados } from '../lib/dados';
import { chaveMes, dataBR, hojeISO, intervaloMeses, mesLongo, moeda } from '../lib/formatar';
import { ROTULO_ORIGEM } from '../lib/tipos';

export function Painel() {
  const { obras, despesas, categoriaPorId, obraPorId, indiceObra, carregando, erro } = useDados();
  const escuro = useModoEscuro();
  const [obraFiltro, setObraFiltro] = useState('');
  const [periodo, setPeriodo] = useState('12');
  const [novaDespesa, setNovaDespesa] = useState(false);

  const mesAtual = chaveMes(hojeISO());
  const mesAnterior = intervaloMeses('2000-01', mesAtual).at(-2)!;
  const filtradas = useMemo(() => (obraFiltro ? despesas.filter((d) => d.obra_id === obraFiltro) : despesas), [despesas, obraFiltro]);
  const conf = confirmadas(filtradas);
  const total = soma(conf);
  const doMes = soma(conf.filter((d) => chaveMes(d.data_despesa!) === mesAtual));
  const doMesAnterior = soma(conf.filter((d) => chaveMes(d.data_despesa!) === mesAnterior));
  const pendentes = despesas.filter((d) => d.status === 'pendente_revisao').length;
  const emAndamento = obras.filter((o) => o.status === 'em_andamento').length;

  const totais = totalPorObra(despesas);
  const series = seriesDasObras(obras, indiceObra, escuro, obraFiltro ? new Set([obraFiltro]) : new Set(totais.keys()));
  const inicio = periodo === 'tudo' ? undefined : intervaloMeses('2000-01', mesAtual).at(-Number(periodo));
  const meses = porMes(filtradas, series, inicio, mesAtual);
  const comparacao = obras.map((o) => ({ id: o.id, nome: o.nome, valor: totais.get(o.id) ?? 0, cor: corDaObra(indiceObra.get(o.id) ?? 99, escuro) }))
    .sort((a, b) => b.valor - a.valor);
  const categorias = porCategoria(filtradas, categoriaPorId);
  const ultimas = conf.slice(0, 8);

  if (carregando) return <div className="carregando">Carregando…</div>;

  const variacao = doMesAnterior ? Math.round(((doMes - doMesAnterior) / doMesAnterior) * 100) : null;

  return (
    <>
      <Cabecalho titulo="Painel financeiro" subtitulo="Somente despesas confirmadas entram nos totais.">
        <button className="botao primario" onClick={() => setNovaDespesa(true)}><IconeMais /> Nova despesa</button>
      </Cabecalho>
      {erro && <div className="aviso perigo">Erro ao carregar dados: {erro}</div>}
      {pendentes > 0 && (
        <div className="aviso alerta">
          Há <b>{pendentes}</b> despesa{pendentes > 1 ? 's' : ''} aguardando conferência. <Link to="/revisao">Revisar agora →</Link>
        </div>
      )}

      <div className="filtros">
        <div className="campo">
          <label htmlFor="p-obra">Obra</label>
          <select id="p-obra" value={obraFiltro} onChange={(e) => setObraFiltro(e.target.value)}>
            <option value="">Todas as obras</option>
            {obras.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="p-periodo">Período do gráfico</label>
          <select id="p-periodo" value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            <option value="6">Últimos 6 meses</option>
            <option value="12">Últimos 12 meses</option>
            <option value="tudo">Desde o início</option>
          </select>
        </div>
      </div>

      <div className="grade-kpi">
        <div className="cartao">
          <div className="kpi-rotulo">{obraFiltro ? `Total gasto — ${obraPorId.get(obraFiltro)?.nome}` : 'Total gasto em todas as obras'}</div>
          <div className="kpi-valor">{moeda(total)}</div>
          <div className="kpi-sub">{conf.length} despesa{conf.length === 1 ? '' : 's'} confirmada{conf.length === 1 ? '' : 's'}</div>
        </div>
        <div className="cartao">
          <div className="kpi-rotulo">Gasto em {mesLongo(mesAtual)}</div>
          <div className="kpi-valor">{moeda(doMes)}</div>
          <div className="kpi-sub">{variacao === null ? `Mês anterior: ${moeda(doMesAnterior)}` : `${variacao >= 0 ? '▲' : '▼'} ${Math.abs(variacao)}% vs. mês anterior (${moeda(doMesAnterior)})`}</div>
        </div>
        <div className="cartao">
          <div className="kpi-rotulo">Obras em andamento</div>
          <div className="kpi-valor">{emAndamento}</div>
          <div className="kpi-sub">{obras.length} obra{obras.length === 1 ? '' : 's'} cadastrada{obras.length === 1 ? '' : 's'}</div>
        </div>
        <Link to="/revisao" className="cartao" style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="kpi-rotulo">Pendentes de revisão</div>
          <div className="kpi-valor">{pendentes}</div>
          <div className="kpi-sub">{pendentes ? 'Não entram nos totais até confirmar' : 'Tudo conferido'}</div>
        </Link>
      </div>

      <div className="grade-2">
        <div className="cartao">
          <div className="cartao-titulo"><h2>Gastos por mês</h2></div>
          <BarrasMensais meses={meses} series={series} />
        </div>
        <div className="cartao">
          <div className="cartao-titulo"><h2>Comparação entre obras</h2><span className="suave pequeno">total acumulado</span></div>
          <BarrasHorizontais itens={comparacao} vazio="Nenhuma obra com despesas confirmadas" />
        </div>
      </div>

      <div className="grade-2">
        <div className="cartao">
          <div className="cartao-titulo"><h2>Últimas despesas</h2><Link to="/despesas" className="pequeno">Ver todas →</Link></div>
          {ultimas.length ? (
            <div className="tabela-rolagem">
              <table className="tabela">
                <thead><tr><th>Data</th><th>Descrição</th><th>Obra</th><th>Origem</th><th className="direita">Valor</th><th></th></tr></thead>
                <tbody>{ultimas.map((d) => (
                  <tr key={d.id}>
                    <td className="nowrap num">{dataBR(d.data_despesa)}</td>
                    <td className="descricao-celula"><div>{d.descricao || d.fornecedor || '—'}</div><div className="suave pequeno">{categoriaPorId.get(d.categoria_id ?? '')?.nome ?? 'Sem categoria'}</div></td>
                    <td className="nowrap">{obraPorId.get(d.obra_id!)?.nome}</td>
                    <td><span className="etiqueta">{ROTULO_ORIGEM[d.origem]}</span></td>
                    <td className="direita num nowrap">{moeda(d.valor)}</td>
                    <td><BotaoComprovante comprovantes={d.comprovantes ?? []} /></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <div className="vazio"><strong>Nenhuma despesa confirmada ainda</strong>Lance uma despesa ou confira as pendentes.</div>}
        </div>
        <div className="cartao">
          <div className="cartao-titulo"><h2>Por categoria</h2></div>
          <BarrasHorizontais itens={categorias} vazio="Sem despesas confirmadas" />
        </div>
      </div>
      {novaDespesa && <ModalDespesa despesa={null} aoFechar={() => setNovaDespesa(false)} />}
    </>
  );
}
