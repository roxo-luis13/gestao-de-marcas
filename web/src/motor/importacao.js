// Leitura dos Excel e gravação no banco do navegador.
import ExcelJS from 'exceljs';
import { abrirBanco, salvarBanco } from './db.js';
import { TIPOS, tipoDoArquivo, todasColunas, limpa } from './tipos.js';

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

function gravar(db, tipo, nomeArquivo, linhas) {
  const t = TIPOS[tipo];
  const cols = todasColunas(tipo).map((c) => c.col);
  const chave = (r) => t.chaveDocumento.map((k) => r[k] ?? '').join('|');
  const exprChave = t.chaveDocumento.map((k) => `COALESCE("${k}",'')`).join(` || '|' || `);

  db.exec('BEGIN');
  try {
    // 1) remove o que veio antes deste mesmo arquivo
    db.prepare(`DELETE FROM ${t.tabela} WHERE arquivo = ?`).run(nomeArquivo);
    // 2) documentos deste arquivo que vieram de OUTRO arquivo são substituídos (sem duplicar)
    db.exec('CREATE TEMP TABLE IF NOT EXISTS _chaves (k TEXT PRIMARY KEY); DELETE FROM _chaves;');
    const insChave = db.prepare('INSERT OR IGNORE INTO _chaves (k) VALUES (?)');
    for (const r of linhas) insChave.run(chave(r));
    const substituidas = db.prepare(`DELETE FROM ${t.tabela} WHERE (${exprChave}) IN (SELECT k FROM _chaves)`).run().changes;
    // 3) insere
    const ins = db.prepare(
      `INSERT INTO ${t.tabela} (${cols.map((c) => `"${c}"`).join(',')}, arquivo) VALUES (${cols.map(() => '?').join(',')}, ?)`
    );
    for (const r of linhas) ins.run(...cols.map((c) => r[c] ?? null), nomeArquivo);
    db.exec('COMMIT');
    return { substituidas };
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// ---------- fluxo ----------

/**
 * Recebe a lista de arquivos da pasta (nome, tamanho, modificado) e devolve os nomes
 * que precisam ser lidos (novos ou com tamanho/data diferentes).
 */
export function verificar(arquivos, forcar = false) {
  const db = abrirBanco();
  const sel = db.prepare('SELECT tamanho, modificado_em FROM arquivos WHERE nome = ?');
  return arquivos
    .filter((a) => ehExcel(a.nome) && tipoDoArquivo(a.nome))
    .filter((a) => {
      if (forcar) return true;
      const ant = sel.get(a.nome);
      return !ant || ant.tamanho !== a.tamanho || ant.modificado_em !== a.modificado;
    })
    .map((a) => a.nome);
}

/**
 * @param {{nome:string, tamanho:number, modificado:string, buffer?:ArrayBuffer}[]} arquivos todos os arquivos vistos;
 *        os que precisam ser lidos vêm com buffer
 */
export async function importar(arquivos, { origem = 'manual', forcar = false, progresso = () => {} } = {}) {
  const db = abrirBanco();
  const inicio = new Date().toISOString();
  const idImp = Number(db.prepare('INSERT INTO importacoes (inicio, origem, status) VALUES (?, ?, ?)').run(inicio, origem, 'rodando').lastInsertRowid);
  const detalhes = [];
  let status = 'ok';
  const paraLer = arquivos.filter((a) => a.buffer);
  let feitos = 0;

  for (const a of [...arquivos].sort((x, y) => x.nome.localeCompare(y.nome))) {
    if (!ehExcel(a.nome)) continue;
    const tipo = tipoDoArquivo(a.nome);
    if (!tipo) {
      detalhes.push({ arquivo: a.nome, situacao: 'ignorado', mensagem: 'Nome não reconhecido (esperado geral.prop / geral.pv / geral.nf)' });
      continue;
    }
    if (!a.buffer) {
      detalhes.push({ arquivo: a.nome, tipo, situacao: 'sem alteração' });
      continue;
    }
    feitos++;
    try {
      progresso(`Lendo ${a.nome} (${feitos} de ${paraLer.length})…`);
      const anterior = db.prepare('SELECT hash FROM arquivos WHERE nome = ?').get(a.nome);
      const h = await hash(a.buffer);
      if (!forcar && anterior && anterior.hash === h) {
        db.prepare('UPDATE arquivos SET tamanho = ?, modificado_em = ? WHERE nome = ?').run(a.tamanho, a.modificado, a.nome);
        detalhes.push({ arquivo: a.nome, tipo, situacao: 'sem alteração' });
        continue;
      }
      const { linhas, faltando } = await lerPlanilha(a.buffer, tipo);
      progresso(`Gravando ${a.nome} (${linhas.length.toLocaleString('pt-BR')} linhas)…`);
      const r = gravar(db, tipo, a.nome, linhas);
      db.prepare(
        `INSERT INTO arquivos (nome, tipo, hash, tamanho, modificado_em, importado_em, linhas) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(nome) DO UPDATE SET tipo=excluded.tipo, hash=excluded.hash, tamanho=excluded.tamanho,
           modificado_em=excluded.modificado_em, importado_em=excluded.importado_em, linhas=excluded.linhas`
      ).run(a.nome, tipo, h, a.tamanho, a.modificado, new Date().toISOString(), linhas.length);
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
    }
  }

  const importados = detalhes.filter((d) => d.situacao === 'novo' || d.situacao === 'atualizado');
  const resumo = importados.length
    ? `${importados.length} arquivo(s) importado(s), ${importados.reduce((s, d) => s + d.linhas, 0).toLocaleString('pt-BR')} linhas`
    : detalhes.some((d) => d.situacao === 'erro')
      ? 'Erro ao importar'
      : !detalhes.length
        ? 'Nenhum arquivo geral.prop / geral.pv / geral.nf encontrado'
        : 'Nenhuma alteração encontrada';

  db.prepare('UPDATE importacoes SET fim = ?, status = ?, resumo = ?, detalhes = ? WHERE id = ?').run(
    new Date().toISOString(), status, resumo, JSON.stringify(detalhes), idImp
  );
  progresso('Salvando no navegador…');
  await salvarBanco();
  return { status, resumo, detalhes, houveMudanca: importados.length > 0 };
}
