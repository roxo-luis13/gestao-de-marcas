const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const brl2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brlC = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
const num = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

export const moeda = (v: number | null | undefined) => (v == null ? '—' : brl.format(v));
export const moedaCentavos = (v: number | null | undefined) => (v == null ? '—' : brl2.format(v));
export const moedaCurta = (v: number | null | undefined) =>
  v == null ? '—' : Math.abs(v) >= 100000 ? brlC.format(v) : brl.format(v);
export const numero = (v: number | null | undefined) => (v == null ? '—' : num.format(v));
export const pct = (v: number | null | undefined, casas = 1) =>
  v == null || !Number.isFinite(v)
    ? '—'
    : `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
export const dataBR = (iso?: string | null) => (iso ? iso.split('-').reverse().join('/') : '—');
export const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const mesCurto = (ym: string) => {
  const [y, m] = ym.split('-');
  return `${MESES[Number(m) - 1]}/${y.slice(2)}`;
};
export const dataHora = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
