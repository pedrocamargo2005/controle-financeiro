import type { Serie, PontoMes } from '../componentes/Graficos';
import { corDaObra, MAX_SERIES } from './cores';
import { chaveMes, intervaloMeses } from './formatar';
import type { Categoria, Despesa, Obra } from './tipos';

/** Só despesas confirmadas entram em qualquer total */
export const confirmadas = (ds: Despesa[]) => ds.filter((d) => d.status === 'confirmada' && d.valor != null && d.data_despesa);
export const soma = (ds: Despesa[]) => Math.round(ds.reduce((s, d) => s + (d.valor ?? 0), 0) * 100) / 100;

export function totalPorObra(ds: Despesa[]) {
  const m = new Map<string, number>();
  for (const d of confirmadas(ds)) m.set(d.obra_id!, (m.get(d.obra_id!) ?? 0) + d.valor!);
  return m;
}

/** Séries do gráfico mensal: uma por obra, na ordem fixa de cadastro (cor estável). */
export function seriesDasObras(obras: Obra[], indice: Map<string, number>, escuro: boolean, ids?: Set<string>): Serie[] {
  const lista = obras.filter((o) => !ids || ids.has(o.id));
  const series = lista.slice(0, MAX_SERIES).map((o) => ({ id: o.id, nome: o.nome, cor: corDaObra(indice.get(o.id) ?? 99, escuro) }));
  if (lista.length > MAX_SERIES) series.push({ id: '__outras', nome: 'Outras obras', cor: corDaObra(99, escuro) });
  return series;
}

export function porMes(ds: Despesa[], series: Serie[], mesInicial?: string, mesFinal?: string): PontoMes[] {
  const conf = confirmadas(ds);
  if (!conf.length) return [];
  const ids = new Set(series.map((s) => s.id));
  const chaves = conf.map((d) => chaveMes(d.data_despesa!)).sort();
  const meses = intervaloMeses(mesInicial && mesInicial > chaves[0] ? mesInicial : chaves[0], mesFinal ?? chaves[chaves.length - 1]);
  const pontos = new Map(meses.map((m) => [m, { chave: m, valores: {} as Record<string, number> }]));
  for (const d of conf) {
    const p = pontos.get(chaveMes(d.data_despesa!));
    if (!p) continue;
    const id = ids.has(d.obra_id!) ? d.obra_id! : '__outras';
    p.valores[id] = Math.round(((p.valores[id] ?? 0) + d.valor!) * 100) / 100;
  }
  return [...pontos.values()];
}

export function porCategoria(ds: Despesa[], categoriaPorId: Map<string, Categoria>) {
  const m = new Map<string, number>();
  for (const d of confirmadas(ds)) m.set(d.categoria_id ?? '', (m.get(d.categoria_id ?? '') ?? 0) + d.valor!);
  const total = [...m.values()].reduce((a, b) => a + b, 0) || 1;
  return [...m.entries()]
    .map(([id, valor]) => ({ id: id || 'sem', nome: categoriaPorId.get(id)?.nome ?? 'Sem categoria', valor, sub: `${Math.round((valor / total) * 100)}%` }))
    .sort((a, b) => b.valor - a.valor);
}

export function baixarCSV(nome: string, linhas: (string | number | null)[][]) {
  const esc = (v: string | number | null) => {
    const s = v == null ? '' : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // ";" e BOM para abrir corretamente no Excel em português
  const csv = '\ufeff' + linhas.map((l) => l.map(esc).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = nome;
  a.click();
  URL.revokeObjectURL(a.href);
}
