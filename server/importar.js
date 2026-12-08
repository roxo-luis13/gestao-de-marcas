import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import { abrirBanco } from './db.js';
import { config } from './config.js';
import { TIPOS, tipoDoArquivo, todasColunas, limpa } from './tipos.js';

const normaliza = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const EXTENSOES = new Set(['.xlsx', '.xlsm']);

function hashArquivo(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

// ---------- conversão de valores ----------

function valorCelula(v) {
  if (v == null) return null;
  if (typeof v === 'object') {
    if (v instanceof Date) return v;
    if ('result' in v) return v.result; // fórmula
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return v.text; // hyperlink
    if ('error' in v) return null;
  }
  return v;
}

function paraNumero(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim();
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); // formato brasileiro 1.234,56
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const pad = (n) => String(n).padStart(2, '0');

function paraData(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) {
    // O ExcelJS entrega datas em UTC
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v === 'number') {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v * 86400000));
    return paraData(d);
  }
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

// ---------- leitura do Excel ----------

async function lerPlanilha(arquivo, tipo) {
  const t = TIPOS[tipo];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(arquivo);
  // A primeira aba com dados (o export vem com Sheet2/Sheet3 vazias)
  const ws = wb.worksheets.find((w) => w.actualRowCount > 1) ?? wb.worksheets[0];
  if (!ws) throw new Error('Planilha vazia');

  const cabecalho = ws.getRow(1).values; // índice 1..n
  const posicao = {};
  cabecalho.forEach((h, i) => {
    const k = normaliza(valorCelula(h));
    if (k && !(k in posicao)) posicao[k] = i;
  });

  const faltando = t.colunas.filter((c) => !(normaliza(c.header) in posicao)).map((c) => c.header);
  const obrigatorias = ['data', 'total', ...t.chaveDocumento];
  const faltandoObrig = t.colunas.filter((c) => obrigatorias.includes(c.col) && faltando.includes(c.header));
  if (faltandoObrig.length) {
    throw new Error(`Colunas obrigatórias não encontradas: ${faltandoObrig.map((c) => c.header).join(', ')}`);
  }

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
    // 1) Remove o que veio antes deste mesmo arquivo
    const apagadasArquivo = db.prepare(`DELETE FROM ${t.tabela} WHERE arquivo = ?`).run(nomeArquivo).changes;

    // 2) Documentos deste arquivo que já existiam vindos de OUTRO arquivo são substituídos
    //    (evita duplicar quando um período aparece em dois arquivos)
    db.exec('CREATE TEMP TABLE IF NOT EXISTS _chaves (k TEXT PRIMARY KEY)');
    db.exec('DELETE FROM _chaves');
    const insChave = db.prepare('INSERT OR IGNORE INTO _chaves (k) VALUES (?)');
    for (const r of linhas) insChave.run(chave(r));
    const substituidas = db
      .prepare(`DELETE FROM ${t.tabela} WHERE (${exprChave}) IN (SELECT k FROM _chaves)`)
      .run().changes;

    // 3) Insere as linhas novas
    const ins = db.prepare(
      `INSERT INTO ${t.tabela} (${cols.map((c) => `"${c}"`).join(',')}, arquivo) VALUES (${cols.map(() => '?').join(',')}, ?)`
    );
    for (const r of linhas) ins.run(...cols.map((c) => r[c] ?? null), nomeArquivo);

    db.exec('COMMIT');
    return { apagadasArquivo, substituidas };
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// ---------- rotina principal ----------

/**
 * Procura a pasta de origem e importa os arquivos novos ou alterados.
 * @param {{origem?: string, forcar?: boolean, log?: (msg:string)=>void}} opts
 */
export async function importarPasta(opts = {}) {
  const log = opts.log ?? ((m) => console.log(m));
  const pasta = opts.pasta ?? config.pastaOrigem;
  const db = abrirBanco();
  const inicio = new Date().toISOString();
  const idImp = Number(
    db.prepare('INSERT INTO importacoes (inicio, origem, status) VALUES (?, ?, ?)').run(inicio, opts.origem ?? 'manual', 'rodando')
      .lastInsertRowid
  );

  const detalhes = [];
  let status = 'ok';
  try {
    if (!fs.existsSync(pasta)) throw new Error(`Pasta não encontrada: ${pasta}`);
    const nomes = fs
      .readdirSync(pasta)
      .filter((n) => !n.startsWith('~$') && EXTENSOES.has(path.extname(n).toLowerCase()))
      .sort();

    for (const nome of nomes) {
      const tipo = tipoDoArquivo(nome);
      if (!tipo) {
        detalhes.push({ arquivo: nome, situacao: 'ignorado', mensagem: 'Nome não reconhecido (esperado geral.prop / geral.pv / geral.nf)' });
        continue;
      }
      const p = path.join(pasta, nome);
      const st = fs.statSync(p);
      const anterior = db.prepare('SELECT * FROM arquivos WHERE nome = ?').get(nome);
      const modificado = st.mtime.toISOString();

      // Mesmo tamanho e mesma data → nem abre o arquivo
      if (!opts.forcar && anterior && anterior.tamanho === st.size && anterior.modificado_em === modificado) {
        detalhes.push({ arquivo: nome, tipo, situacao: 'sem alteração' });
        continue;
      }
      const hash = hashArquivo(p);
      if (!opts.forcar && anterior && anterior.hash === hash) {
        db.prepare('UPDATE arquivos SET tamanho = ?, modificado_em = ? WHERE nome = ?').run(st.size, modificado, nome);
        detalhes.push({ arquivo: nome, tipo, situacao: 'sem alteração' });
        continue;
      }

      try {
        log(`Lendo ${nome}...`);
        const t0 = Date.now();
        const { linhas, faltando } = await lerPlanilha(p, tipo);
        const r = gravar(db, tipo, nome, linhas);
        db.prepare(
          `INSERT INTO arquivos (nome, tipo, hash, tamanho, modificado_em, importado_em, linhas)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(nome) DO UPDATE SET tipo=excluded.tipo, hash=excluded.hash, tamanho=excluded.tamanho,
             modificado_em=excluded.modificado_em, importado_em=excluded.importado_em, linhas=excluded.linhas`
        ).run(nome, tipo, hash, st.size, modificado, new Date().toISOString(), linhas.length);
        const seg = ((Date.now() - t0) / 1000).toFixed(1);
        log(`  ${linhas.length} linhas em ${seg}s`);
        detalhes.push({
          arquivo: nome,
          tipo,
          situacao: anterior ? 'atualizado' : 'novo',
          linhas: linhas.length,
          substituidas: r.substituidas,
          aviso: faltando.length ? `Colunas não encontradas: ${faltando.join(', ')}` : undefined,
        });
      } catch (e) {
        status = 'com erros';
        log(`  ERRO: ${e.message}`);
        detalhes.push({ arquivo: nome, tipo, situacao: 'erro', mensagem: e.message });
      }
    }
  } catch (e) {
    status = 'erro';
    detalhes.push({ situacao: 'erro', mensagem: e.message });
    log(`ERRO: ${e.message}`);
  }

  const importados = detalhes.filter((d) => d.situacao === 'novo' || d.situacao === 'atualizado');
  const resumo =
    status === 'erro'
      ? detalhes[detalhes.length - 1].mensagem
      : importados.length
        ? `${importados.length} arquivo(s) importado(s), ${importados.reduce((s, d) => s + d.linhas, 0).toLocaleString('pt-BR')} linhas`
        : 'Nenhuma alteração encontrada';

  db.prepare('UPDATE importacoes SET fim = ?, status = ?, resumo = ?, detalhes = ? WHERE id = ?').run(
    new Date().toISOString(),
    status,
    resumo,
    JSON.stringify(detalhes),
    idImp
  );
  log(resumo);
  return { id: idImp, status, resumo, detalhes };
}
