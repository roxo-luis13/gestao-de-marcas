// Dados da aba ToDo: listas e tarefas, guardados no navegador (IndexedDB), como o resto do app.
import { idbLer, idbGravar } from '../motor/idb.js';

export type Repetir = '' | 'diario' | 'uteis' | 'semanal' | 'mensal' | 'anual';

export interface Etapa { id: string; titulo: string; concluida: boolean }
export interface Retorno { id: string; texto: string; em: string }
export interface Tarefa {
  id: string;
  listaId: string;
  titulo: string;
  concluida: boolean;
  concluidaEm?: string;
  importante: boolean;
  meuDia?: string; // data (AAAA-MM-DD) em que foi colocada em "Meu dia"
  prazo?: string; // AAAA-MM-DD
  repetir: Repetir;
  etapas: Etapa[];
  notas: string;
  retornos: Retorno[];
  criadaEm: string;
}
export interface Lista { id: string; nome: string }
export interface EstadoTodo { versao: 1; listas: Lista[]; tarefas: Tarefa[] }

const CHAVE = 'todo';
export const LISTA_PADRAO = 'tarefas';

export const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const hoje = () => iso(new Date());
export function somarDias(data: string, dias: number) {
  const d = new Date(`${data}T12:00:00`);
  d.setDate(d.getDate() + dias);
  return iso(d);
}

export function vazio(): EstadoTodo {
  return { versao: 1, listas: [{ id: LISTA_PADRAO, nome: 'Tarefas' }], tarefas: [] };
}

export async function carregar(): Promise<EstadoTodo> {
  const salvo = (await idbLer(CHAVE).catch(() => null)) as EstadoTodo | null;
  if (!salvo?.listas) return vazio();
  if (!salvo.listas.some((l) => l.id === LISTA_PADRAO)) salvo.listas.unshift({ id: LISTA_PADRAO, nome: 'Tarefas' });
  return salvo;
}

export const salvar = (e: EstadoTodo) => idbGravar(CHAVE, e);

export function novaTarefa(titulo: string, listaId: string, extra: Partial<Tarefa> = {}): Tarefa {
  return {
    id: novoId(),
    listaId,
    titulo,
    concluida: false,
    importante: false,
    repetir: '',
    etapas: [],
    notas: '',
    retornos: [],
    criadaEm: new Date().toISOString(),
    ...extra,
  };
}

/** Próximo prazo de uma tarefa que se repete. */
export function proximoPrazo(prazo: string, repetir: Repetir): string {
  const d = new Date(`${prazo}T12:00:00`);
  if (repetir === 'diario') d.setDate(d.getDate() + 1);
  else if (repetir === 'uteis') {
    do d.setDate(d.getDate() + 1);
    while (d.getDay() === 0 || d.getDay() === 6);
  } else if (repetir === 'semanal') d.setDate(d.getDate() + 7);
  else if (repetir === 'mensal') {
    const dia = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  } else if (repetir === 'anual') d.setFullYear(d.getFullYear() + 1);
  return iso(d);
}

export const NOMES_REPETIR: Record<Repetir, string> = {
  '': 'Não repete',
  diario: 'Todo dia',
  uteis: 'Dias úteis',
  semanal: 'Toda semana',
  mensal: 'Todo mês',
  anual: 'Todo ano',
};

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
/** "Hoje", "Amanhã", "Ontem", "qua, 10/12" ou "10/12/2027". */
export function dataAmigavel(data: string) {
  const h = hoje();
  if (data === h) return 'Hoje';
  if (data === somarDias(h, 1)) return 'Amanhã';
  if (data === somarDias(h, -1)) return 'Ontem';
  const [y, m, d] = data.split('-');
  const dia = DIAS[new Date(`${data}T12:00:00`).getDay()];
  return y === h.slice(0, 4) ? `${dia}, ${d}/${m}` : `${d}/${m}/${y}`;
}
