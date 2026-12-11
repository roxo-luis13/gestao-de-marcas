// O usuário logado fica disponível para qualquer componente, sem passar de pai em filho.
import { createContext, useContext } from 'react';
import { pode, Permissao, Usuario } from './auth';

export const UsuarioAtual = createContext<Usuario | null>(null);

/** true se o nível de acesso de quem está logado inclui a permissão. */
export function usePode(p: Permissao) {
  return pode(useContext(UsuarioAtual), p);
}
