import { useEffect, useRef, useState } from 'react';
import { moeda, moedaCompacta, mesCurto, mesLongo } from '../lib/formatar';

export interface Serie { id: string; nome: string; cor: string }
export interface PontoMes { chave: string; valores: Record<string, number> }

function useLargura<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [largura, setLargura] = useState(600);
  useEffect(() => {
    if (!ref.current) return;
    const obs = new ResizeObserver(([e]) => setLargura(e.contentRect.width));
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);
  return [ref, largura] as const;
}

/** Escala "redonda" para o eixo Y */
function marcasEixo(max: number, qtd = 4) {
  if (max <= 0) return [0];
  const bruto = max / qtd;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto) ?? bruto;
  const r: number[] = [];
  for (let v = 0; v <= max + passo * 0.001; v += passo) r.push(v);
  if (r[r.length - 1] < max) r.push(r[r.length - 1] + passo);
  return r;
}

/** Retângulo com cantos superiores arredondados (ponta de dado), base reta */
function barraArredondada(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export function Legenda({ series }: { series: Serie[] }) {
  if (series.length < 2) return null;
  return (
    <div className="legenda">
      {series.map((s) => <span key={s.id}><i className="ponto" style={{ background: s.cor }} />{s.nome}</span>)}
    </div>
  );
}

/** Barras mensais empilhadas por obra */
export function BarrasMensais({ meses, series, altura = 260 }: { meses: PontoMes[]; series: Serie[]; altura?: number }) {
  const [ref, largura] = useLargura<HTMLDivElement>();
  const [ativo, setAtivo] = useState<number | null>(null);
  const [tabela, setTabela] = useState(false);

  const totais = meses.map((m) => series.reduce((s, x) => s + (m.valores[x.id] ?? 0), 0));
  const marcas = marcasEixo(Math.max(0, ...totais));
  const topo = marcas[marcas.length - 1] || 1;
  const esq = 64, dir = 8, cima = 10, baixo = 26;
  const areaL = Math.max(10, largura - esq - dir);
  const areaA = altura - cima - baixo;
  const passo = areaL / Math.max(1, meses.length);
  const larguraBarra = Math.max(4, Math.min(36, passo * 0.62));
  const y = (v: number) => cima + areaA - (v / topo) * areaA;
  const cadaQuantos = Math.ceil(meses.length / Math.max(1, Math.floor(areaL / 52)));

  if (!meses.length) return <div className="vazio"><strong>Sem despesas confirmadas no período</strong>Os gráficos aparecem depois da primeira despesa confirmada.</div>;

  return (
    <div>
      <div className="acoes" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <Legenda series={series} />
        <button className="botao pequeno" onClick={() => setTabela(!tabela)}>{tabela ? 'Ver gráfico' : 'Ver tabela'}</button>
      </div>
      {tabela ? (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead><tr><th>Mês</th>{series.map((s) => <th key={s.id} className="direita">{s.nome}</th>)}{series.length > 1 && <th className="direita">Total</th>}</tr></thead>
            <tbody>{meses.map((m, i) => (
              <tr key={m.chave}><td>{mesLongo(m.chave)}</td>
                {series.map((s) => <td key={s.id} className="direita num">{moeda(m.valores[s.id] ?? 0)}</td>)}
                {series.length > 1 && <td className="direita num"><b>{moeda(totais[i])}</b></td>}</tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div className="grafico" ref={ref} onMouseLeave={() => setAtivo(null)}>
          <svg height={altura} role="img" aria-label="Gastos por mês">
            {marcas.map((v) => (
              <g key={v}>
                <line className={v === 0 ? 'linha-base' : 'linha-grade'} x1={esq} x2={esq + areaL} y1={y(v)} y2={y(v)} />
                <text className="eixo" x={esq - 8} y={y(v) + 4} textAnchor="end">{moedaCompacta(v)}</text>
              </g>
            ))}
            {meses.map((m, i) => {
              const cx = esq + passo * i + passo / 2;
              let acumulado = 0;
              const visiveis = series.filter((s) => (m.valores[s.id] ?? 0) > 0);
              return (
                <g key={m.chave}>
                  <rect className={`alvo-hover${ativo === i ? ' ativo' : ''}`} x={esq + passo * i} y={cima} width={passo} height={areaA}
                    onMouseEnter={() => setAtivo(i)} onClick={() => setAtivo(i)} />
                  {visiveis.map((s, j) => {
                    const v = m.valores[s.id];
                    const y0 = y(acumulado), y1 = y(acumulado + v);
                    acumulado += v;
                    const h = Math.max(1, y0 - y1 - (j > 0 ? 2 : 0)); // 2px de respiro entre segmentos
                    const ultimo = j === visiveis.length - 1;
                    return ultimo
                      ? <path key={s.id} d={barraArredondada(cx - larguraBarra / 2, y1, larguraBarra, h, 4)} fill={s.cor} pointerEvents="none" />
                      : <rect key={s.id} x={cx - larguraBarra / 2} y={y1} width={larguraBarra} height={h} fill={s.cor} pointerEvents="none" />;
                  })}
                  {i % cadaQuantos === 0 && <text className="eixo" x={cx} y={altura - 8} textAnchor="middle">{mesCurto(m.chave)}</text>}
                </g>
              );
            })}
          </svg>
          {ativo !== null && (
            <div className="dica" style={{ left: Math.min(Math.max(esq + passo * ativo + passo / 2, 90), largura - 90), top: Math.max(y(totais[ativo]) - 8, 60) }}>
              <div className="dica-titulo">{mesLongo(meses[ativo].chave)}</div>
              {series.filter((s) => meses[ativo].valores[s.id]).map((s) => (
                <div className="dica-linha" key={s.id}><span><i className="ponto" style={{ background: s.cor }} />{s.nome}</span><b className="num">{moeda(meses[ativo].valores[s.id])}</b></div>
              ))}
              {series.length > 1 && <div className="dica-linha" style={{ borderTop: '1px solid var(--borda)', marginTop: 4, paddingTop: 4 }}><span>Total</span><b className="num">{moeda(totais[ativo])}</b></div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Barras horizontais ordenadas (comparação entre obras ou categorias) */
export function BarrasHorizontais({ itens, corPadrao = 'var(--primaria)', vazio = 'Sem dados' }: {
  itens: { id: string; nome: string; valor: number; cor?: string; sub?: string }[]; corPadrao?: string; vazio?: string;
}) {
  const max = Math.max(0, ...itens.map((i) => i.valor));
  if (!itens.length || max === 0) return <div className="vazio">{vazio}</div>;
  return (
    <div className="barras-h">
      {itens.map((i) => (
        <div className="barra-h-linha" key={i.id} title={`${i.nome}: ${moeda(i.valor)}${i.sub ? ` (${i.sub})` : ''}`}>
          <div className="barra-h-nome">{i.cor && <i className="ponto" style={{ background: i.cor }} />}{i.nome}</div>
          <div className="barra-h-trilho"><div className="barra-h-preench" style={{ width: `${(i.valor / max) * 100}%`, background: i.cor ?? corPadrao }} /></div>
          <div className="barra-h-valor">{moeda(i.valor)}{i.sub && <div className="suave pequeno" style={{ fontWeight: 400 }}>{i.sub}</div>}</div>
        </div>
      ))}
    </div>
  );
}
