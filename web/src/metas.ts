// Aba Meta: metas de faturamento (tabela "metas") e realizado (notas fiscais de Revenda e Industrialização).
// O banco decide o que cada pessoa vê: quem edita metas vê tudo; os outros, a meta geral e a do próprio vendedor.
import { supabase } from './auth';

export type Operacao = 'revenda' | 'industrializacao' | 'ambas';
export const NOMES_OPERACAO: Record<Operacao, string> = {
  ambas: 'Revenda + Industrialização',
  revenda: 'Revenda',
  industrializacao: 'Industrialização',
};

/** mes 0 = meta do ano; marca '' = todas; vendedor '' = todos */
export interface Meta {
  ano: number;
  mes: number;
  operacao: Operacao;
  marca: string;
  vendedor: string;
  valor: number;
}
export interface Realizado {
  nivel: 'total' | 'detalhe';
  ano: number;
  mes: number;
  operacao: 'revenda' | 'industrializacao';
  marca: string;
  vendedor: string;
  valor: number;
}
export interface Escopo {
  marca: string;
  vendedor: string;
}
export const GERAL: Escopo = { marca: '', vendedor: '' };

function ok<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

export async function carregarMetas(ano: number) {
  const r = ok<any[]>(await supabase.from('metas').select('ano, mes, operacao, marca, vendedor, valor').eq('ano', ano));
  return r.map((m) => ({ ...m, valor: Number(m.valor) })) as Meta[];
}
/** Realizado do ano pedido e do anterior. */
export async function carregarRealizado(ano: number) {
  return ok<Realizado[]>(await supabase.rpc('metas_realizado', { p_ano: ano }));
}
export async function salvarMetas(itens: (Omit<Meta, 'valor'> & { valor: number | null })[]) {
  for (let i = 0; i < itens.length; i += 2000) ok(await supabase.rpc('metas_salvar', { itens: itens.slice(i, i + 2000) }));
}

/** "ACME BRASIL LTDA" → "ACME"; "XYZ DO BRASIL PRODUTOS…" → "XYZ" */
export function nomeMarca(fornecedor: string) {
  if (!fornecedor) return 'Todas as marcas';
  const curto = fornecedor
    .replace(/\s+(DO\s+BRASIL|BRASIL|BR)\b.*$/i, '')
    .replace(/\s+(LTDA|S\.?A\.?|EIRELI|IND\b|INDUSTRIA|COM\b|COMERCIO|ME|EPP)\b.*$/i, '')
    .trim();
  return curto || fornecedor;
}

// ---------- meta de um escopo num período ----------

const soma = (xs: (number | undefined)[]) => (xs.some((x) => x != null) ? xs.reduce<number>((a, x) => a + (x ?? 0), 0) : undefined);

/** Meta de uma operação concreta num mês (1..12) ou no ano (0: a anual; sem anual, a soma dos meses). */
function metaOp(metas: Meta[], e: Escopo, op: Operacao, mes: number): number | undefined {
  const achar = (m: number) => metas.find((x) => x.operacao === op && x.mes === m && x.marca === e.marca && x.vendedor === e.vendedor)?.valor;
  if (mes > 0) return achar(mes);
  return achar(0) ?? soma(Array.from({ length: 12 }, (_, i) => achar(i + 1)));
}

/** Meta do escopo. "ambas" usa a meta das duas juntas; sem ela, soma a de Revenda e a de Industrialização. */
export function metaDe(metas: Meta[], e: Escopo, op: Operacao, mes: number): number | undefined {
  if (op !== 'ambas') return metaOp(metas, e, op, mes);
  return metaOp(metas, e, 'ambas', mes) ?? soma([metaOp(metas, e, 'revenda', mes), metaOp(metas, e, 'industrializacao', mes)]);
}

/** Meta acumulada de janeiro até o mês. Sem metas mensais, usa a anual proporcional aos meses. */
export function metaAcumulada(metas: Meta[], e: Escopo, op: Operacao, ate: number): number | undefined {
  const mensais = soma(Array.from({ length: ate }, (_, i) => metaDe(metas, e, op, i + 1)));
  if (mensais != null) return mensais;
  const anual = metaDe(metas, e, op, 0);
  return anual == null ? undefined : (anual * ate) / 12;
}

/** Realizado do escopo nos meses pedidos (1..12) de um ano. */
export function realizadoDe(reais: Realizado[], e: Escopo, op: Operacao, ano: number, meses: number[]): number {
  const geral = !e.marca && !e.vendedor;
  let t = 0;
  for (const r of reais) {
    if (r.ano !== ano || !meses.includes(r.mes)) continue;
    if (op !== 'ambas' && r.operacao !== op) continue;
    if (geral ? r.nivel !== 'total' : r.nivel !== 'detalhe') continue;
    if (!geral && ((e.marca && r.marca !== e.marca) || (e.vendedor && r.vendedor !== e.vendedor))) continue;
    t += r.valor;
  }
  return t;
}

export const ate = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
