// Login (Supabase Auth, e-mail e senha). Só é preciso para IMPORTAR planilhas e para guardar o ToDo na nuvem;
// para consultar os dados não precisa entrar.
import { createClient, Session } from '@supabase/supabase-js';
import { api } from './api';

declare const __SUPABASE_URL__: string;
declare const __SUPABASE_KEY__: string;

export const supabase = createClient(__SUPABASE_URL__, __SUPABASE_KEY__, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'gm.sessao' },
});

export interface Usuario {
  id: string;
  email: string;
  importador: boolean;
}

async function montarUsuario(s: Session | null): Promise<Usuario | null> {
  if (!s?.user) return null;
  const { data } = await supabase.rpc('eh_importador');
  return { id: s.user.id, email: s.user.email ?? '', importador: data === true };
}

/** Avisa a tela sempre que a pessoa entra, sai ou o token é renovado (e repassa o token ao worker). */
export function observarUsuario(cb: (u: Usuario | null) => void) {
  let ultimoId: string | null | undefined;
  const { data } = supabase.auth.onAuthStateChange((evento, s) => {
    api.sessao(s?.access_token ?? null);
    const id = s?.user?.id ?? null;
    if (id === ultimoId && evento !== 'USER_UPDATED') return;
    ultimoId = id;
    // fora do callback: o Supabase não permite outra chamada dentro dele
    setTimeout(() => montarUsuario(s).then(cb), 0);
  });
  return () => data.subscription.unsubscribe();
}

/** Confere de novo se a pessoa está liberada para importar (depois de ser liberada no banco). */
export async function atualizarUsuario(): Promise<Usuario | null> {
  const { data } = await supabase.auth.getSession();
  return montarUsuario(data.session);
}

function traduzir(m: string) {
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/Email not confirmed/i.test(m)) return 'E-mail ainda não confirmado. Abra o link que chegou no seu e-mail (ou peça para confirmarem sua conta).';
  if (/User already registered/i.test(m)) return 'Este e-mail já tem conta. Use “Entrar”.';
  if (/Password should be at least/i.test(m)) return 'A senha precisa ter pelo menos 6 caracteres.';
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

export async function sair() {
  await supabase.auth.signOut();
}
