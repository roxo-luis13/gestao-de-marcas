// Ponte entre as telas e o "motor" (banco + consultas) que roda num Web Worker no navegador.
export type Tipo = 'propostas' | 'pedidos' | 'notas';

export interface Filtro {
  de?: string;
  ate?: string;
  busca?: string;
  campos?: Record<string, string[]>;
}

const worker = new Worker(new URL('./motor/worker.js', import.meta.url), { type: 'module' });
let seq = 0;
const pendentes = new Map<number, { ok: (v: any) => void; falha: (e: Error) => void; progresso?: (t: string) => void }>();

worker.onmessage = (e) => {
  const { id, ok, res, erro, progresso } = e.data;
  const p = pendentes.get(id);
  if (!p) return;
  if (progresso !== undefined) return p.progresso?.(progresso);
  pendentes.delete(id);
  ok ? p.ok(res) : p.falha(new Error(erro));
};

function chamar<T = any>(fn: string, args: any[] = [], opts: { transferir?: Transferable[]; progresso?: (t: string) => void } = {}): Promise<T> {
  const id = ++seq;
  return new Promise<T>((ok, falha) => {
    pendentes.set(id, { ok, falha, progresso: opts.progresso });
    worker.postMessage({ id, fn, args }, opts.transferir ?? []);
  });
}

export const api = {
  pronto: () => chamar<{ configurado: boolean; propostas: number; pedidos: number; notas: number; atualizado?: string | null }>('pronto'),
  meta: (t: Tipo) => chamar('meta', [t]),
  opcoes: (t: Tipo, f: Filtro) => chamar<Record<string, { valor: string; n: number }[]>>('opcoes', [t, f]),
  resumo: (t: Tipo, f: Filtro) => chamar('resumo', [t, f]),
  insights: (t: Tipo, f: Filtro) => chamar<any[]>('insights', [t, f]),
  linhas: (t: Tipo, f: Filtro, p: { pagina: number; porPagina: number; ordem: string; direcao: string }) => chamar('linhas', [t, f, p]),
  baixarCsv: async (t: Tipo, f: Filtro) => {
    const blob = await chamar<Blob>('csv', [t, f]);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${t}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
  importacoes: () => chamar('importacoes'),
  iaEsquema: () => chamar('iaEsquema'),
  iaConsultar: (sql: string) => chamar<{ colunas: string[]; linhas: any[][]; quantidade: number; truncado: boolean; aviso?: string; ms: number }>('iaConsultar', [sql]),
};
