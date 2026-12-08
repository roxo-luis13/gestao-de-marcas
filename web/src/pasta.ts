// Acesso à pasta de origem (C:\Origem) pelo navegador — File System Access API (Chrome/Edge).
// O navegador guarda a autorização; os arquivos são lidos no próprio computador.
import { api, ArquivoOrigem } from './api';
import { idbLer, idbGravar, idbApagar } from './motor/idb.js';

const CHAVE = 'pasta-origem';
const ehExcel = (nome: string) => /\.(xlsx|xlsm)$/i.test(nome) && !nome.startsWith('~$');
// Formatos que o app não lê, mas que têm nome de base conhecida: avisamos em vez de ignorar calado
const ehFormatoAntigo = (nome: string) => /\.(xls|xlsb|csv)$/i.test(nome) && /^\s*geral[\s._-]*(prop|pv|nf)/i.test(nome) && !nome.startsWith('~$');

export const pastaSuportada = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

export type EstadoPasta = { nome: string; permissao: 'granted' | 'prompt' | 'denied' } | null;

async function obterHandle(): Promise<any | null> {
  return (await idbLer(CHAVE).catch(() => null)) ?? null;
}

export async function estadoPasta(): Promise<EstadoPasta> {
  const h = await obterHandle();
  if (!h) return null;
  const permissao = await h.queryPermission({ mode: 'read' });
  return { nome: h.name, permissao };
}

export async function conectarPasta(): Promise<EstadoPasta> {
  const h = await (window as any).showDirectoryPicker({ id: 'origem', mode: 'read', startIn: 'documents' });
  await idbGravar(CHAVE, h);
  navigator.storage?.persist?.().catch(() => {});
  return { nome: h.name, permissao: 'granted' };
}

export async function esquecerPasta() {
  await idbApagar(CHAVE);
}

async function importarDeArquivos(lista: { nome: string; file: File }[], origem: string, forcar: boolean, progresso: (t: string) => void, antigos: string[] = []) {
  const r: any = await importarLista(lista, origem, forcar, progresso);
  if (!antigos.length) return r;
  const aviso = `Não consigo ler ${antigos.join(', ')}: abra no Excel e use “Salvar como” → Pasta de Trabalho do Excel (.xlsx).`;
  return { ...r, status: r.status === 'ok' ? 'com avisos' : r.status, resumo: r.houveMudanca ? `${r.resumo}. ${aviso}` : aviso };
}

async function importarLista(lista: { nome: string; file: File }[], origem: string, forcar: boolean, progresso: (t: string) => void) {
  const metas: ArquivoOrigem[] = lista.map(({ nome, file }) => ({
    nome,
    tamanho: file.size,
    modificado: new Date(file.lastModified).toISOString(),
  }));
  const ler = new Set(await api.verificar(metas, forcar));
  if (!ler.size) return { status: 'ok', resumo: 'Nenhuma alteração encontrada', houveMudanca: false };
  const itens: ArquivoOrigem[] = [];
  for (const m of metas) {
    if (ler.has(m.nome)) {
      progresso(`Abrindo ${m.nome}…`);
      const f = lista.find((x) => x.nome === m.nome)!.file;
      itens.push({ ...m, buffer: await f.arrayBuffer() });
    } else itens.push(m);
  }
  return api.importar(itens, { origem, forcar }, progresso);
}

/**
 * Lê a pasta conectada e importa o que mudou.
 * pedirPermissao: true quando vem de um clique (o navegador só mostra o pedido de acesso após um clique).
 */
export async function atualizarDaPasta(opts: { pedirPermissao: boolean; origem: string; forcar?: boolean; progresso?: (t: string) => void }) {
  const progresso = opts.progresso ?? (() => {});
  const h = await obterHandle();
  if (!h) throw new Error('Nenhuma pasta conectada');
  let perm = await h.queryPermission({ mode: 'read' });
  if (perm !== 'granted' && opts.pedirPermissao) perm = await h.requestPermission({ mode: 'read' });
  if (perm !== 'granted') return { precisaPermissao: true };

  progresso(`Procurando arquivos em ${h.name}…`);
  const lista: { nome: string; file: File }[] = [];
  const antigos: string[] = [];
  for await (const [nome, entrada] of h.entries()) {
    if (entrada.kind !== 'file') continue;
    if (ehExcel(nome)) lista.push({ nome, file: await entrada.getFile() });
    else if (ehFormatoAntigo(nome)) antigos.push(nome);
  }
  return importarDeArquivos(lista, opts.origem, !!opts.forcar, progresso, antigos);
}

/** Alternativa sem conectar pasta: o usuário escolhe os arquivos. */
export async function importarArquivosEscolhidos(files: FileList, progresso: (t: string) => void) {
  const lista = [...files].filter((f) => ehExcel(f.name)).map((file) => ({ nome: file.name, file }));
  const antigos = [...files].filter((f) => ehFormatoAntigo(f.name)).map((f) => f.name);
  return importarDeArquivos(lista, 'arquivos escolhidos', false, progresso, antigos);
}
