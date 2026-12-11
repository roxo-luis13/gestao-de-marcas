// Leitura dos Excel (no navegador) e envio para o banco na nuvem.
// As gravações passam pelas funções imp_* do banco, que só aceitam quem está logado como importador.
import ExcelJS from 'exceljs';
import { q, rpc } from './db.js';
import { TIPOS, tipoDoArquivo, ordemDoArquivo, todasColunas, limpa } from './tipos.js';

const normaliza = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

export const ehExcel = (nome) => /\.(xlsx|xlsm)$/i.test(nome) && !nome.startsWith('~$');

async function hash(buffer) {
  const d = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- conversão de valores ----------

function valorCelula(v) {
  if (v == null) return null;
  if (typeof v === 'object') {
    if (v instanceof Date) return v;
    if ('result' in v) return v.result;
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return v.text;
    if ('error' in v) return null;
  }
  return v;
}

function paraNumero(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim();
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,56
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const pad = (n) => String(n).padStart(2, '0');

function paraData(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === 'number') return paraData(new Date(Date.UTC(1899, 11, 30) + Math.round(v * 86400000)));
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

function converter(valor, tipo) {
  const v = valorCelula(valor);
  if (tipo === 'numero') return paraNumero(v);
  if (tipo === 'data') return paraData(v);
  if (v instanceof Date) return paraData(v);
  const s = limpa(v);
  return s === '' ? null : s;
}

// ---------- leitura ----------

async function lerPlanilha(buffer, tipo) {
  const t = TIPOS[tipo];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets.find((w) => w.actualRowCount > 1) ?? wb.worksheets[0];
  if (!ws) throw new Error('Planilha vazia');

  const posicao = {};
  ws.getRow(1).values.forEach((h, i) => {
    const k = normaliza(valorCelula(h));
    if (k && !(k in posicao)) posicao[k] = i;
  });

  const faltando = t.colunas.filter((c) => !(normaliza(c.header) in posicao)).map((c) => c.header);
  const obrigatorias = ['data', 'total', ...t.chaveDocumento];
  const faltandoObrig = t.colunas.filter((c) => obrigatorias.includes(c.col) && faltando.includes(c.header));
  if (faltandoObrig.length) throw new Error(`Colunas obrigatórias não encontradas: ${faltandoObrig.map((c) => c.header).join(', ')}`);

  const linhas = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1) return;
    const vals = row.values;
    const r = {};
    let vazia = true;
    for (const c of t.colunas) {
      const idx = posicao[normaliza(c.header)];
      const v = idx ? converter(vals[idx], c.tipo) : null;
      if (v != null) vazia = false;
      r[c.col] = v;
    }
    if (vazia) return;
    t.transformar?.(r);
    for (const d of t.derivadas) r[d.col] = d.calc(r);
    linhas.push(r);
  });
  return { linhas, faltando };
}

// ---------- gravação ----------

const LOTE = 1000; // linhas por envio
const LOTE_CHAVES = 5000;
const PARALELO = 3; // envios ao mesmo tempo

async function emParalelo(tarefas, limite) {
  let i = 0;
  const rodar = async () => {
    while (i < tarefas.length) await tarefas[i++]();
  };
  await Promise.all(Array.from({ length: Math.min(limite, tarefas.length) }, rodar));
}

async function gravar(tipo, nomeArquivo, linhas, progresso) {
  const t = TIPOS[tipo];
  const cols = todasColunas(tipo).map((c) => c.col);
  const chave = (r) => t.chaveDocumento.map((k) => r[k] ?? '').join('|');
  const fmt = (n) => n.toLocaleString('pt-BR');

  // 1) remove o que veio antes deste mesmo arquivo
  progresso(`Enviando ${nomeArquivo}: limpando a versão anterior…`);
  await rpc('imp_apagar_arquivo', { tipo, arquivo: nomeArquivo });

  // 2) insere em lotes
  let enviadas = 0;
  const tarefas = [];
  for (let i = 0; i < linhas.length; i += LOTE) {
    const lote = linhas.slice(i, i + LOTE).map((r) => {
      const o = { arquivo: nomeArquivo };
      for (const c of cols) o[c] = r[c] ?? null;
      return o;
    });
    tarefas.push(async () => {
      await rpc('imp_inserir', { tipo, linhas: lote });
      enviadas += lote.length;
      progresso(`Enviando ${nomeArquivo}: ${fmt(enviadas)} de ${fmt(linhas.length)} linhas…`);
    });
  }
  await emParalelo(tarefas, PARALELO);

  // 3) documentos deste arquivo que estavam em OUTRO arquivo: a versão antiga sai (sem duplicar).
  //    Fica por último: se algo falhar no meio, nada é perdido (no máximo fica duplicado até a próxima importação).
  const chaves = [...new Set(linhas.map(chave))];
  let substituidas = 0;
  for (let i = 0; i < chaves.length; i += LOTE_CHAVES) {
    substituidas += await rpc('imp_substituir', { tipo, arquivo: nomeArquivo, chaves: chaves.slice(i, i + LOTE_CHAVES) });
  }
  return { substituidas };
}

// ---------- fluxo ----------

/**
 * Recebe a lista de arquivos da pasta (nome, tamanho, modificado) e devolve os nomes
 * que precisam ser lidos (novos ou com tamanho/data diferentes).
 */
export async function verificar(arquivos, forcar = false) {
  const salvos = new Map((await q('SELECT nome, tamanho, modificado_em FROM arquivos')).map((r) => [r.nome, r]));
  return arquivos
    .filter((a) => ehExcel(a.nome) && tipoDoArquivo(a.nome))
    .filter((a) => {
      if (forcar) return true;
      const ant = salvos.get(a.nome);
      return !ant || Number(ant.tamanho) !== a.tamanho || ant.modificado_em !== a.modificado;
    })
    .map((a) => a.nome);
}

/**
 * @param {{nome:string, tamanho:number, modificado:string, buffer?:ArrayBuffer}[]} arquivos todos os arquivos vistos;
 *        os que precisam ser lidos vêm com buffer
 */
export async function importar(arquivos, { origem = 'manual', forcar = false, progresso = () => {} } = {}) {
  const idImp = await rpc('imp_inicio', { origem });
  const salvos = new Map((await q('SELECT nome, hash FROM arquivos')).map((r) => [r.nome, r]));
  const detalhes = [];
  let status = 'ok';
  const paraLer = arquivos.filter((a) => a.buffer);
  let feitos = 0;

  try {
    for (const a of [...arquivos].sort((x, y) => ordemDoArquivo(x.nome).localeCompare(ordemDoArquivo(y.nome)))) {
      if (!ehExcel(a.nome)) continue;
      const tipo = tipoDoArquivo(a.nome);
      if (!tipo) {
        detalhes.push({ arquivo: a.nome, situacao: 'ignorado', mensagem: 'Nome não reconhecido (esperado periodo.mês.seção.ano com seção prop, pv ou nf, ou começando com geral.prop / geral.pv / geral.nf)' });
        continue;
      }
      if (!a.buffer) {
        detalhes.push({ arquivo: a.nome, tipo, situacao: 'sem alteração' });
        continue;
      }
      feitos++;
      try {
        progresso(`Lendo ${a.nome} (${feitos} de ${paraLer.length})…`);
        const anterior = salvos.get(a.nome);
        const h = await hash(a.buffer);
        if (!forcar && anterior && anterior.hash === h) {
          await rpc('imp_tocar_arquivo', { nome: a.nome, tamanho: a.tamanho, modificado: a.modificado });
          detalhes.push({ arquivo: a.nome, tipo, situacao: 'sem alteração' });
          continue;
        }
        const { linhas, faltando } = await lerPlanilha(a.buffer, tipo);
        const r = await gravar(tipo, a.nome, linhas, progresso);
        await rpc('imp_registrar_arquivo', { nome: a.nome, tipo, hash: h, tamanho: a.tamanho, modificado: a.modificado, linhas: linhas.length });
        detalhes.push({
          arquivo: a.nome,
          tipo,
          situacao: anterior ? 'atualizado' : 'novo',
          linhas: linhas.length,
          substituidas: r.substituidas,
          aviso: faltando.length ? `Colunas não encontradas: ${faltando.join(', ')}` : undefined,
        });
      } catch (e) {
        status = 'com erros';
        detalhes.push({ arquivo: a.nome, tipo, situacao: 'erro', mensagem: e.message });
        if (e?.code === '42501' || e?.status === 401) throw e; // sem permissão: não adianta tentar os outros
      }
    }
  } catch (e) {
    status = 'com erros';
    if (!detalhes.some((d) => d.mensagem === e.message)) detalhes.push({ situacao: 'erro', mensagem: e.message });
  }

  const importados = detalhes.filter((d) => d.situacao === 'novo' || d.situacao === 'atualizado');

  // Propostas: registra o que a planilha mudou de situação e reaplica as alterações feitas no site (migrations/0006)
  let extra = '';
  if (importados.some((d) => d.tipo === 'propostas')) {
    try {
      progresso('Mantendo as situações alteradas no site…');
      const s = await rpc('imp_situacoes', {});
      const partes = [];
      if (s?.mudancas_planilha) partes.push(`${s.mudancas_planilha.toLocaleString('pt-BR')} situação(ões) mudaram na planilha`);
      if (s?.alteracoes_encerradas) partes.push(`${s.alteracoes_encerradas} alteração(ões) do site substituída(s) pela planilha`);
      if (partes.length) extra = ` · ${partes.join(' · ')}`;
      detalhes.push({ arquivo: 'Situações das propostas', situacao: 'conferidas', mensagem: `${s?.mudancas_planilha ?? 0} mudança(s) vinda(s) da planilha; ${s?.alteracoes_encerradas ?? 0} alteração(ões) do site substituída(s); as demais alterações do site foram mantidas` });
    } catch (e) {
      status = 'com erros';
      detalhes.push({ situacao: 'erro', mensagem: `Não foi possível reaplicar as situações alteradas no site: ${e.message}` });
    }
  }

  const resumo = importados.length
    ? `${importados.length} arquivo(s) importado(s), ${importados.reduce((s, d) => s + d.linhas, 0).toLocaleString('pt-BR')} linhas`
    : detalhes.some((d) => d.situacao === 'erro')
      ? `Erro ao importar: ${detalhes.find((d) => d.situacao === 'erro').mensagem}`
      : !detalhes.length
        ? 'Nenhum arquivo de propostas, pedidos ou notas encontrado (periodo.mês.seção.ano com seção prop, pv ou nf)'
        : 'Nenhuma alteração encontrada';
  const resumoFinal = resumo + extra;

  await rpc('imp_fim', { id: idImp, status, resumo: resumoFinal, detalhes: JSON.stringify(detalhes) }).catch(() => {});
  return { status, resumo: resumoFinal, detalhes, houveMudanca: importados.length > 0 };
}
