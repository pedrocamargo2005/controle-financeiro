const moedaFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const moedaCurta = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

export const moeda = (v: number | null | undefined) => (v == null ? '—' : moedaFmt.format(v));
export const moedaCompacta = (v: number) => (Math.abs(v) >= 10000 ? `R$ ${moedaCurta.format(v)}` : moedaFmt.format(v));

/** "2026-03-15" -> "15/03/2026" (sem converter fuso horário) */
export function dataBR(iso: string | null | undefined) {
  if (!iso) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}
export function dataHoraBR(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** "2026-03" -> "mar/26" */
export const mesCurto = (chave: string) => `${MESES[Number(chave.slice(5, 7)) - 1]}/${chave.slice(2, 4)}`;
/** "2026-03" -> "março de 2026" */
export const mesLongo = (chave: string) => `${MESES_LONGOS[Number(chave.slice(5, 7)) - 1]} de ${chave.slice(0, 4)}`;
export const chaveMes = (iso: string) => iso.slice(0, 7);
export const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Lista de meses entre duas chaves "AAAA-MM", inclusive */
export function intervaloMeses(inicio: string, fim: string) {
  const r: string[] = [];
  let [a, m] = inicio.split('-').map(Number);
  const [af, mf] = fim.split('-').map(Number);
  while (a < af || (a === af && m <= mf)) {
    r.push(`${a}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) { m = 1; a++; }
  }
  return r;
}

/** Converte "1.234,56" ou "1234.56" em número */
export function lerValor(txt: string): number | null {
  const limpo = txt.replace(/[R$\s]/g, '');
  if (!limpo) return null;
  const n = limpo.includes(',') ? Number(limpo.replace(/\./g, '').replace(',', '.')) : Number(limpo);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
