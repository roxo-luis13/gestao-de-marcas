export type Tipo = 'propostas' | 'pedidos' | 'notas';

export interface Filtro {
  de?: string;
  ate?: string;
  busca?: string;
  campos?: Record<string, string[]>;
}

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(j.erro || r.statusText);
  return j as T;
}

const q = (f: Filtro) => `f=${encodeURIComponent(JSON.stringify(f))}`;

export const api = {
  meta: (t: Tipo) => get<any>(`/api/${t}/meta`),
  resumo: (t: Tipo, f: Filtro) => get<any>(`/api/${t}/resumo?${q(f)}`),
  insights: (t: Tipo, f: Filtro) => get<any[]>(`/api/${t}/insights?${q(f)}`),
  linhas: (t: Tipo, f: Filtro, p: { pagina: number; porPagina: number; ordem: string; direcao: string }) =>
    get<any>(`/api/${t}/linhas?${q(f)}&pagina=${p.pagina}&porPagina=${p.porPagina}&ordem=${p.ordem}&direcao=${p.direcao}`),
  csvUrl: (t: Tipo, f: Filtro) => `/api/${t}/csv?${q(f)}`,
  importacoes: () => get<any>('/api/importacoes'),
  importar: async (forcar = false) => {
    const r = await fetch('/api/importar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ forcar }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.erro || r.statusText);
    return j;
  },
};
