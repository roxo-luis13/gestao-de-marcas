// Situação das propostas alterada no site, com histórico (migrations/0006). Só a equipe liberada altera e vê o histórico.
import { createContext, useContext } from 'react';
import { supabase } from './auth';

/** Abre a janela de alterar a situação de uma proposta (null quando a pessoa não pode alterar). */
export const EditarSituacao = createContext<((numero: string) => void) | null>(null);
export const useEditarSituacao = () => useContext(EditarSituacao);

export interface Proposta {
  numero: string;
  cliente: string | null;
  vendedor: string | null;
  data: string | null;
  valor: number;
  situacao: string | null;
  situacaoPlanilha: string | null;
}
export interface Mudanca {
  id: number;
  de: string | null;
  para: string | null;
  origem: 'site' | 'planilha' | 'planilha_substituiu';
  obs: string | null;
  autor_email: string | null;
  em: string;
}

const erro = (e: any) => {
  if (e) throw new Error(e.message);
};

export async function carregarProposta(numero: string): Promise<Proposta | null> {
  const { data, error } = await supabase.from('propostas').select('cliente, vendedor, data, total, situacao, situacao_planilha').eq('numero', numero);
  erro(error);
  if (!data?.length) return null;
  const p = data[0];
  return {
    numero,
    cliente: p.cliente,
    vendedor: p.vendedor,
    data: p.data,
    valor: data.reduce((s, l) => s + (l.total || 0), 0),
    situacao: p.situacao,
    situacaoPlanilha: p.situacao_planilha,
  };
}

export async function historicoSituacao(numero: string): Promise<Mudanca[]> {
  const { data, error } = await supabase.from('situacao_historico').select('*').eq('numero', numero).order('em', { ascending: false });
  erro(error);
  return data as Mudanca[];
}

export async function alterarSituacao(numero: string, situacao: string, obs: string) {
  const { error } = await supabase.rpc('alterar_situacao', { numero, situacao, obs: obs.trim() || null });
  erro(error);
}
