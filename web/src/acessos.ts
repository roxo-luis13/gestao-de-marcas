// Administração de usuários e níveis (só para quem tem a permissão "acessos"; o banco confere de novo).
import { supabase, Permissao } from './auth';

export interface UsuarioAdmin {
  id: string;
  email: string;
  criado_em: string;
  ultimo_acesso: string | null;
  confirmado: boolean;
  nivel_id: string | null;
  nivel: string | null;
  ativo: boolean | null;
  alterado_em: string | null;
  alterado_por: string | null;
  vendedor: string | null; // nome do vendedor nas planilhas (aba Meta)
}

export interface Nivel {
  id: string;
  nome: string;
  descricao: string | null;
  permissoes: Permissao[];
}

export interface Registro {
  id: number;
  em: string;
  quem: string | null;
  acao: string;
  detalhe: string | null;
}

function ok<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

export const listarUsuarios = async () => ok<UsuarioAdmin[]>(await supabase.rpc('admin_usuarios'));
export const listarNiveis = async () => ok<Nivel[]>(await supabase.from('niveis').select('id, nome, descricao, permissoes').order('nome'));
export const listarRegistro = async () =>
  ok<Registro[]>(await supabase.from('acessos_log').select('*').order('id', { ascending: false }).limit(200));

export async function definirAcesso(usuario: string, nivel: string, ativo: boolean) {
  ok(await supabase.rpc('admin_definir_acesso', { usuario, nivel, ativo }));
}
export async function definirVendedor(usuario: string, vendedor: string) {
  ok(await supabase.rpc('admin_definir_vendedor', { usuario, vendedor }));
}
export async function removerAcesso(usuario: string) {
  ok(await supabase.rpc('admin_remover_acesso', { usuario }));
}
export async function excluirUsuario(usuario: string) {
  ok(await supabase.rpc('admin_excluir_usuario', { usuario }));
}
export async function salvarNivel(n: { id: string | null; nome: string; descricao: string; permissoes: string[] }) {
  return ok<string>(await supabase.rpc('admin_salvar_nivel', { id: n.id, nome: n.nome, descricao: n.descricao, permissoes: n.permissoes }));
}
export async function excluirNivel(id: string) {
  ok(await supabase.rpc('admin_excluir_nivel', { id }));
}
