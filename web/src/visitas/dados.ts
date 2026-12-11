// Visitas a clientes, guardadas no Supabase (tabela visitas, migrations/0005). Só a equipe liberada lê e grava.
import { supabase } from '../auth';

export interface Visita {
  id?: string;
  data: string; // AAAA-MM-DD
  empresa: string;
  contato?: string | null;
  resumo?: string | null;
  assuntos?: string | null;
  proximos_passos?: string | null;
  oportunidades?: string | null;
  transcricao?: string | null;
  autor?: string | null;
  autor_email?: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface FiltroVisitas {
  de?: string;
  ate?: string;
  empresa?: string;
  texto?: string;
  autor?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export async function listarVisitas(f: FiltroVisitas = {}, limite = 500): Promise<Visita[]> {
  let q = supabase.from('visitas').select('*').order('data', { ascending: false }).order('criado_em', { ascending: false }).limit(limite);
  if (f.de) q = q.gte('data', f.de);
  if (f.ate) q = q.lte('data', f.ate);
  if (f.empresa?.trim()) q = q.ilike('empresa', `%${f.empresa.trim()}%`);
  if (f.autor) q = q.eq('autor', f.autor);
  if (f.texto?.trim()) {
    const t = f.texto.trim().replace(/[%,()]/g, ' ');
    q = q.or(['empresa', 'contato', 'resumo', 'assuntos', 'proximos_passos', 'oportunidades', 'transcricao'].map((c) => `${c}.ilike.%${t}%`).join(','));
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data as Visita[];
}

export async function salvarVisita(v: Visita, autorEmail?: string): Promise<Visita> {
  const { id, autor, criado_em, ...campos } = v;
  const linha = { ...campos, atualizado_em: new Date().toISOString() };
  const r = id
    ? await supabase.from('visitas').update(linha).eq('id', id).select().single()
    : await supabase.from('visitas').insert({ ...linha, autor_email: autorEmail ?? null }).select().single();
  if (r.error) throw new Error(r.error.message);
  return r.data as Visita;
}

export async function apagarVisita(id: string) {
  const { error } = await supabase.from('visitas').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export const CAMPOS_VISITA: { campo: keyof Visita; rotulo: string; tipo: 'texto' | 'data' }[] = [
  { campo: 'data', rotulo: 'Data', tipo: 'data' },
  { campo: 'empresa', rotulo: 'Empresa', tipo: 'texto' },
  { campo: 'contato', rotulo: 'Contato', tipo: 'texto' },
  { campo: 'autor_email', rotulo: 'Registrado por', tipo: 'texto' },
  { campo: 'resumo', rotulo: 'Resumo', tipo: 'texto' },
  { campo: 'assuntos', rotulo: 'Assuntos', tipo: 'texto' },
  { campo: 'proximos_passos', rotulo: 'Próximos passos', tipo: 'texto' },
  { campo: 'oportunidades', rotulo: 'Oportunidades', tipo: 'texto' },
  { campo: 'transcricao', rotulo: 'Transcrição', tipo: 'texto' },
];
