// Dados da aba ToDo: listas e tarefas. Quem entrou (login) guarda na nuvem (tabela todo_estado, só a própria pessoa vê);
// sem login, ficam no navegador (IndexedDB).
import { idbLer, idbGravar } from '../motor/idb.js';
import { supabase } from '../auth';

export type Repetir = '' | 'diario' | 'uteis' | 'semanal' | 'mensal' | 'anual';

export interface Etapa { id: string; titulo: string; concluida: boolean }
export interface Retorno { id: string; texto: string; em: string; por?: string /* id de quem registrou */ }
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
  responsaveis?: string[]; // ids dos usuários da equipe marcados para fazer a tarefa
  atribuidaPor?: string; // id de quem marcou por último
  posicao?: number; // ordem escolhida pela pessoa (menor = mais acima); sem valor, a mais recente fica no topo
}

/** Posição da tarefa na ordem personalizada. */
export const posicaoDe = (t: Tarefa) => t.posicao ?? -Date.parse(t.criadaEm);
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

function normalizar(salvo: EstadoTodo | null): EstadoTodo {
  if (!salvo?.listas) return vazio();
  if (!salvo.listas.some((l) => l.id === LISTA_PADRAO)) salvo.listas.unshift({ id: LISTA_PADRAO, nome: 'Tarefas' });
  return salvo;
}

const carregarLocal = async () => normalizar((await idbLer(CHAVE).catch(() => null)) as EstadoTodo | null);

export async function carregar(usuarioId?: string | null): Promise<EstadoTodo> {
  const local = await carregarLocal();
  if (!usuarioId) return local;
  const { data, error } = await supabase.from('todo_estado').select('dados').eq('user_id', usuarioId).maybeSingle();
  if (error) throw new Error(error.message);
  if (data?.dados?.listas) return normalizar(data.dados as EstadoTodo);
  // primeira vez na nuvem: leva junto o que já estava neste navegador
  if (local.tarefas.length || local.listas.length > 1) await salvar(local, usuarioId);
  return local;
}

export async function salvar(e: EstadoTodo, usuarioId?: string | null) {
  if (!usuarioId) return idbGravar(CHAVE, e);
  const { error } = await supabase.from('todo_estado').upsert({ user_id: usuarioId, dados: e, atualizado_em: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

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

// ---------- ToDo da equipe (usuários liberados): uma linha por lista/tarefa, em tempo real ----------

interface Item {
  id: string;
  tipo: 'lista' | 'tarefa';
  dados: any;
  ordem: number;
}
export type EventoEquipe = { tipo: 'gravado'; item: Item } | { tipo: 'apagado'; id: string };

// identifica esta aba: os eventos que ela mesma gravou não voltam para ela
const CLIENTE = novoId();

function itens(e: EstadoTodo | null): Map<string, Item> {
  const m = new Map<string, Item>();
  if (!e) return m;
  e.listas.forEach((l, i) => m.set(l.id, { id: l.id, tipo: 'lista', dados: l, ordem: i }));
  for (const t of e.tarefas) m.set(t.id, { id: t.id, tipo: 'tarefa', dados: t, ordem: 0 });
  return m;
}

function montar(linhas: Item[]): EstadoTodo {
  const listas = linhas.filter((r) => r.tipo === 'lista').sort((a, b) => a.ordem - b.ordem).map((r) => r.dados);
  const tarefas = linhas.filter((r) => r.tipo === 'tarefa').map((r) => r.dados);
  return normalizar({ versao: 1, listas, tarefas });
}

export async function carregarEquipe(usuarioId: string): Promise<EstadoTodo> {
  const { data, error } = await supabase.from('todo_itens').select('id, tipo, dados, ordem');
  if (error) throw new Error(error.message);
  if (data.length) return montar(data as Item[]);
  // lista da equipe vazia: começa com o que a pessoa já tinha
  const proprio = await carregar(usuarioId);
  await sincronizarEquipe(null, proprio);
  return proprio;
}

/** Envia só o que mudou entre "antes" e "depois" (tarefas/listas novas, alteradas ou apagadas). */
export async function sincronizarEquipe(antes: EstadoTodo | null, depois: EstadoTodo) {
  const a = itens(antes);
  const d = itens(depois);
  const mudados = [...d.values()].filter((x) => {
    const y = a.get(x.id);
    return !y || y.ordem !== x.ordem || y.dados !== x.dados;
  });
  const apagados = [...a.keys()].filter((id) => !d.has(id));
  const agora = new Date().toISOString();
  for (let i = 0; i < mudados.length; i += 500) {
    const { error } = await supabase
      .from('todo_itens')
      .upsert(mudados.slice(i, i + 500).map((x) => ({ ...x, cliente: CLIENTE, atualizado_em: agora })));
    if (error) throw new Error(error.message);
  }
  for (let i = 0; i < apagados.length; i += 500) {
    const { error } = await supabase.from('todo_itens').delete().in('id', apagados.slice(i, i + 500));
    if (error) throw new Error(error.message);
  }
}

/** Recebe as alterações feitas pelos outros. Devolve a função que para de escutar. */
export function assinarEquipe(cb: (ev: EventoEquipe) => void, aoReconectar: () => void) {
  let conectou = false;
  const canal = supabase
    .channel('todo-equipe')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'todo_itens' }, (p: any) => {
      if (p.eventType === 'DELETE') {
        if (p.old?.id) cb({ tipo: 'apagado', id: p.old.id });
      } else if (p.new && p.new.cliente !== CLIENTE) {
        cb({ tipo: 'gravado', item: { id: p.new.id, tipo: p.new.tipo, dados: p.new.dados, ordem: p.new.ordem } });
      }
    })
    .subscribe((status) => {
      // caiu e voltou: recarrega tudo para não perder nada do que mudou nesse meio-tempo
      if (status === 'SUBSCRIBED') {
        if (conectou) aoReconectar();
        conectou = true;
      }
    });
  return () => {
    supabase.removeChannel(canal);
  };
}

/** Aplica no estado uma alteração que veio de outra pessoa. */
export function aplicarEvento(e: EstadoTodo, ev: EventoEquipe): EstadoTodo {
  if (ev.tipo === 'apagado') {
    return { ...e, listas: e.listas.filter((l) => l.id !== ev.id), tarefas: e.tarefas.filter((t) => t.id !== ev.id) };
  }
  const { item } = ev;
  if (item.tipo === 'tarefa') {
    const existe = e.tarefas.some((t) => t.id === item.id);
    return { ...e, tarefas: existe ? e.tarefas.map((t) => (t.id === item.id ? item.dados : t)) : [item.dados, ...e.tarefas] };
  }
  const listas = e.listas.filter((l) => l.id !== item.id);
  listas.splice(Math.min(item.ordem, listas.length), 0, item.dados);
  return { ...e, listas };
}

// ---------- membros da equipe (para atribuir tarefas) ----------

export interface Membro {
  id: string;
  email: string;
  nome: string;
  iniciais: string;
}

/** "luis.roxo@empresa.com" → "Luis Roxo" */
export function nomeDeEmail(email: string) {
  const local = (email.split('@')[0] || email).replace(/[0-9]+$/, '');
  return (
    local
      .split(/[._-]+/)
      .filter(Boolean)
      .map((p) => p[0].toUpperCase() + p.slice(1).toLowerCase())
      .join(' ') || email
  );
}

export async function carregarMembros(): Promise<Membro[]> {
  const { data, error } = await supabase.rpc('membros_equipe');
  if (error) throw new Error(error.message);
  return (data as { id: string; email: string }[]).map((m) => {
    const nome = nomeDeEmail(m.email);
    const partes = nome.split(' ');
    const iniciais = (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : partes[0][1] ?? '')).toUpperCase();
    return { ...m, nome, iniciais };
  });
}
