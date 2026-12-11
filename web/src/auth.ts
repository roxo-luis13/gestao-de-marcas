// Login (Supabase Auth, e-mail e senha). Sem login o banco não devolve nenhum dado; depois de entrar,
// o nível de acesso (definido por um administrador) diz o que cada pessoa vê e pode fazer.
import { createClient, Session } from '@supabase/supabase-js';
import { api } from './api';

declare const __SUPABASE_URL__: string;
declare const __SUPABASE_KEY__: string;

export const supabase = createClient(__SUPABASE_URL__, __SUPABASE_KEY__, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'gm.sessao' },
});

/** O que cada nível pode ter (a mesma lista do banco, migração 0007). */
export const PERMISSOES = [
  { id: 'meta', rotulo: 'Ver a aba Meta (sem editar metas: só a geral e a do próprio vendedor)' },
  { id: 'editar_metas', rotulo: 'Preencher metas e ver as de todos' },
  { id: 'propostas', rotulo: 'Ver Propostas' },
  { id: 'pedidos', rotulo: 'Ver Pedidos de Venda' },
  { id: 'notas', rotulo: 'Ver Notas Fiscais' },
  { id: 'visitas', rotulo: 'Visitas' },
  { id: 'todo', rotulo: 'ToDo da equipe' },
  { id: 'ia', rotulo: 'Assistente IA' },
  { id: 'importar', rotulo: 'Atualizar dados (importar planilhas)' },
  { id: 'editar_situacao', rotulo: 'Alterar situação das propostas' },
  { id: 'exportar', rotulo: 'Baixar Excel/CSV' },
  { id: 'acessos', rotulo: 'Administrar usuários e níveis' },
] as const;
export type Permissao = (typeof PERMISSOES)[number]['id'];

export interface Usuario {
  id: string;
  email: string;
  /** nome do nível; null enquanto um administrador não liberar */
  nivel: string | null;
  /** false quando o acesso foi bloqueado */
  ativo: boolean;
  permissoes: Permissao[];
  /** atalho para permissoes.includes('importar') */
  importador: boolean;
}

export function pode(u: Usuario | null | undefined, p: Permissao) {
  return !!u?.permissoes.includes(p);
}

async function montarUsuario(s: Session | null): Promise<Usuario | null> {
  if (!s?.user) return null;
  const { data, error } = await supabase.rpc('meu_acesso');
  if (error) throw new Error(traduzir(error.message));
  const permissoes: Permissao[] = Array.isArray(data?.permissoes) ? data.permissoes : [];
  return {
    id: s.user.id,
    email: s.user.email ?? '',
    nivel: data?.nivel ?? null,
    ativo: data?.ativo === true,
    permissoes,
    importador: permissoes.includes('importar'),
  };
}

/** Avisa a tela sempre que a pessoa entra, sai ou o token é renovado (e repassa o token ao worker).
 *  `recuperacao` é true quando a pessoa chegou pelo link de "esqueci a senha". */
export function observarUsuario(cb: (u: Usuario | null, recuperacao?: boolean) => void, erro: (m: string) => void) {
  let ultimoId: string | null | undefined;
  const { data } = supabase.auth.onAuthStateChange((evento, s) => {
    api.sessao(s?.access_token ?? null);
    const id = s?.user?.id ?? null;
    const recuperacao = evento === 'PASSWORD_RECOVERY';
    if (id === ultimoId && evento !== 'USER_UPDATED' && !recuperacao) return;
    const trocou = id !== ultimoId;
    ultimoId = id;
    // os dados guardados no worker eram de outra pessoa (ou de ninguém)
    if (trocou) api.limparCache();
    // fora do callback: o Supabase não permite outra chamada dentro dele
    setTimeout(
      () =>
        montarUsuario(s)
          .then((u) => cb(u, recuperacao))
          .catch((e) => erro(e.message)),
      0
    );
  });
  return () => data.subscription.unsubscribe();
}

/** Confere de novo o nível de acesso (depois de um administrador liberar). */
export async function atualizarUsuario(): Promise<Usuario | null> {
  const { data } = await supabase.auth.getSession();
  return montarUsuario(data.session);
}

function traduzir(m: string) {
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/Email not confirmed/i.test(m)) return 'E-mail ainda não confirmado. Abra o link que chegou no seu e-mail (ou peça para confirmarem sua conta).';
  if (/User already registered/i.test(m)) return 'Este e-mail já tem conta. Use “Entrar”.';
  if (/Password should be at least/i.test(m)) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (/should be different from the old/i.test(m)) return 'A nova senha precisa ser diferente da atual.';
  if (/rate limit/i.test(m)) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão com o servidor. Verifique a internet.';
  return m;
}

export async function entrar(email: string, senha: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
  if (error) throw new Error(traduzir(error.message));
}

/** Cria a conta. Devolve true se já entrou; false se precisa confirmar o e-mail antes. */
export async function criarConta(email: string, senha: string): Promise<boolean> {
  const destino = location.origin + location.pathname;
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password: senha, options: { emailRedirectTo: destino } });
  if (error) throw new Error(traduzir(error.message));
  return !!data.session;
}

/** Manda o link de "esqueci a senha" para o e-mail. */
export async function recuperarSenha(email: string) {
  const destino = location.origin + location.pathname;
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: destino });
  if (error) throw new Error(traduzir(error.message));
}

export async function trocarSenha(nova: string) {
  const { error } = await supabase.auth.updateUser({ password: nova });
  if (error) throw new Error(traduzir(error.message));
}

export async function sair() {
  await supabase.auth.signOut();
}
