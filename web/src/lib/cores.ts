// Paleta categórica validada (claro / escuro). A cor acompanha a OBRA,
// em ordem fixa de cadastro — nunca muda quando um filtro é aplicado.
const CLARO = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const ESCURO = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
export const COR_OUTRAS = { claro: '#9aa0a6', escuro: '#7d8288' };

export function corDaObra(indice: number, escuro = false) {
  if (indice < 0 || indice >= CLARO.length) return escuro ? COR_OUTRAS.escuro : COR_OUTRAS.claro;
  return (escuro ? ESCURO : CLARO)[indice];
}
export const MAX_SERIES = CLARO.length;

import { useEffect, useState } from 'react';
export function useModoEscuro() {
  const consulta = '(prefers-color-scheme: dark)';
  const [escuro, setEscuro] = useState(() => window.matchMedia?.(consulta).matches ?? false);
  useEffect(() => {
    const m = window.matchMedia(consulta);
    const f = () => setEscuro(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return escuro;
}
