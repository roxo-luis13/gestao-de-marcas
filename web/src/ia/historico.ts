// Histórico das conversas com a IA: fica só neste navegador (IndexedDB), nunca no GitHub.
import { idbLer, idbGravar } from '../motor/idb.js';

const CHAVE = 'ia-conversas';
const CHAVE_SALVAR = 'gm.ia.salvar';

export interface Consulta {
  objetivo: string;
  sql: string;
  ok?: boolean;
  resumo?: string;
}

export interface Turno {
  pergunta: string;
  resposta: string;
  consultas: Consulta[];
  quando: string;
  tokens?: number;
  modelo?: string;
  erro?: string;
}

export interface Conversa {
  id: string;
  titulo: string;
  criada: string;
  atualizada: string;
  turnos: Turno[];
  mensagens: any[]; // conversa no formato da API (mantém o contexto ao continuar)
}

export const salvarAtivo = () => localStorage.getItem(CHAVE_SALVAR) !== '0';
export const definirSalvar = (v: boolean) => localStorage.setItem(CHAVE_SALVAR, v ? '1' : '0');

export async function listarConversas(): Promise<Conversa[]> {
  const lista = ((await idbLer(CHAVE).catch(() => null)) as Conversa[] | null) ?? [];
  return lista.sort((a, b) => b.atualizada.localeCompare(a.atualizada));
}

export async function gravarConversa(c: Conversa) {
  const lista = await listarConversas();
  await idbGravar(CHAVE, [c, ...lista.filter((x) => x.id !== c.id)]);
}

export async function apagarConversa(id: string) {
  const lista = await listarConversas();
  await idbGravar(CHAVE, lista.filter((x) => x.id !== id));
}

export async function apagarTodas() {
  await idbGravar(CHAVE, []);
}

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Conversa em Markdown, para guardar ou mandar para alguém. */
export function paraMarkdown(c: Conversa): string {
  const partes = [`# ${c.titulo}`, '', `_Conversa com o assistente de IA · ${dataHora(c.criada)}_`, ''];
  for (const t of c.turnos) {
    partes.push(`## Pergunta (${dataHora(t.quando)})`, '', t.pergunta, '', '### Resposta', '', t.erro ? `> ${t.erro}` : t.resposta, '');
    if (t.consultas.length) {
      partes.push('<details><summary>Consultas feitas no banco</summary>', '');
      for (const q of t.consultas) partes.push(`**${q.objetivo}**${q.resumo ? ` — ${q.resumo}` : ''}`, '', '```sql', q.sql, '```', '');
      partes.push('</details>', '');
    }
  }
  return partes.join('\n');
}

export function baixarMarkdown(c: Conversa) {
  const blob = new Blob([paraMarkdown(c)], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const nome = c.titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').slice(0, 50).replace(/^-|-$/g, '');
  a.download = `conversa-${c.criada.slice(0, 10)}-${nome || 'ia'}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
