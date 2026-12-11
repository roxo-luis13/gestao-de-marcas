// Ponte entre as telas e o "motor" (consultas ao banco na nuvem e leitura das planilhas), que roda num Web Worker.
export type Tipo = 'propostas' | 'pedidos' | 'notas';

export interface Filtro {
  de?: string;
  ate?: string;
  busca?: string;
  campos?: Record<string, string[]>;
  colunas?: Record<string, string>; // só a tabela de registros: "contém" por coluna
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

export interface ArquivoOrigem {
  nome: string;
  tamanho: number;
  modificado: string;
  buffer?: ArrayBuffer;
}

export const api = {
  pronto: () => chamar<{ configurado: boolean; propostas: number; pedidos: number; notas: number; atualizado?: string | null }>('pronto'),
  sessao: (token: string | null) => chamar('sessao', [token]),
  meta: (t: Tipo) => chamar('meta', [t]),
  opcoes: (t: Tipo, f: Filtro) => chamar<Record<string, { valor: string; n: number }[]>>('opcoes', [t, f]),
  limparCache: () => chamar('limpar'),
  clientes: () => chamar<string[]>('clientes'),
  situacoes: () => chamar<string[]>('situacoes'),
  kpis: (t: Tipo, f: Filtro) => chamar('kpis', [t, f]),
  mensal: (t: Tipo, f: Filtro) => chamar<any[]>('mensal', [t, f]),
  rankings: (t: Tipo, f: Filtro) => chamar<Record<string, any>>('rankings', [t, f]),
  resumo: (t: Tipo, f: Filtro) => chamar('resumo', [t, f]),
  insights: (t: Tipo, f: Filtro) => chamar<any[]>('insights', [t, f]),
  linhas: (t: Tipo, f: Filtro, p: { pagina: number; porPagina: number; ordem: string; direcao: string }) => chamar('linhas', [t, f, p]),
  documentosMes: (t: Tipo, f: Filtro, mes: string, anterior: boolean) =>
    chamar<{ mes: string; valor: number; lista: { colunas: { nome: string; tipo: any }[]; linhas: any[][]; total: number } }>('documentosMes', [t, f, mes, anterior]),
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
  verificar: (arquivos: ArquivoOrigem[], forcar = false) => chamar<string[]>('verificar', [arquivos, forcar]),
  importar: (arquivos: ArquivoOrigem[], opts: { origem: string; forcar?: boolean }, progresso?: (t: string) => void) =>
    chamar('importar', [arquivos, opts], { transferir: arquivos.map((a) => a.buffer).filter(Boolean) as ArrayBuffer[], progresso }),
  apagar: () => chamar('apagar'),
  iaEsquema: () => chamar('iaEsquema'),
  iaConsultar: (sql: string) => chamar<{ colunas: string[]; linhas: any[][]; quantidade: number; truncado: boolean; aviso?: string; ms: number }>('iaConsultar', [sql]),
};
