// Banco SQLite rodando dentro do navegador (sql.js / WebAssembly).
// Expõe a mesma interface usada pelas consultas: db.prepare(sql).all/get/run/iterate e db.exec.
// O arquivo do banco é guardado no IndexedDB do navegador, no próprio computador.
import initSqlJs from 'sql.js/dist/sql-wasm-browser.js';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { TIPOS, todasColunas, semPrefixoLinha, operacaoCfop } from './tipos.js';
import { idbLer, idbGravar, idbApagar } from './idb.js';

const CHAVE = 'banco-sqlite';
let SQL;
let bruto; // instância sql.js
let adaptador;
const abertos = new Set(); // statements a liberar ao fim de cada chamada

const valores = (p) => p.map((v) => (v === undefined ? null : v));

class Comando {
  constructor(sql) {
    this.st = bruto.prepare(sql);
    abertos.add(this);
  }
  all(...p) {
    const st = this.st;
    st.bind(valores(p));
    const out = [];
    while (st.step()) out.push(st.getAsObject());
    st.reset();
    return out;
  }
  get(...p) {
    const st = this.st;
    st.bind(valores(p));
    const r = st.step() ? st.getAsObject() : undefined;
    st.reset();
    return r;
  }
  run(...p) {
    this.st.run(valores(p));
    const changes = bruto.getRowsModified();
    const lastInsertRowid = bruto.exec('SELECT last_insert_rowid()')[0]?.values[0][0];
    return { changes, lastInsertRowid };
  }
  *iterate(...p) {
    const st = this.st;
    st.bind(valores(p));
    try {
      while (st.step()) yield st.getAsObject();
    } finally {
      st.reset();
    }
  }
  liberar() {
    try {
      this.st.free();
    } catch {
      /* já liberado */
    }
    abertos.delete(this);
  }
}

export async function iniciarBanco() {
  if (adaptador) return adaptador;
  SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const salvo = await idbLer(CHAVE).catch(() => null);
  bruto = salvo ? new SQL.Database(new Uint8Array(salvo)) : new SQL.Database();
  adaptador = {
    prepare: (sql) => new Comando(sql),
    exec: (sql) => bruto.exec(sql),
  };
  criarEstrutura(adaptador);
  return adaptador;
}

export function abrirBanco() {
  if (!adaptador) throw new Error('Banco ainda não carregado');
  return adaptador;
}

/** Libera os statements criados durante uma chamada. */
export function liberarComandos() {
  for (const c of [...abertos]) c.liberar();
}

export async function salvarBanco() {
  liberarComandos();
  const dados = bruto.export();
  await idbGravar(CHAVE, dados.buffer);
  return dados.byteLength;
}

export async function apagarBanco() {
  liberarComandos();
  bruto.close();
  await idbApagar(CHAVE);
  bruto = new SQL.Database();
  criarEstrutura(adaptador);
}

function criarEstrutura(db) {
  for (const [tipo, t] of Object.entries(TIPOS)) {
    const tipoSql = (c) => (c.tipo === 'numero' ? 'REAL' : 'TEXT');
    db.exec(`CREATE TABLE IF NOT EXISTS ${t.tabela} (
      id INTEGER PRIMARY KEY,
      ${todasColunas(tipo).map((c) => `"${c.col}" ${tipoSql(c)}`).join(',\n      ')},
      arquivo TEXT NOT NULL
    )`);
    const existentes = new Set(db.prepare(`PRAGMA table_info(${t.tabela})`).all().map((r) => r.name));
    for (const c of todasColunas(tipo)) {
      if (!existentes.has(c.col)) db.exec(`ALTER TABLE ${t.tabela} ADD COLUMN "${c.col}" ${tipoSql(c)}`);
    }
    // Poucos índices: o banco fica menor e as consultas em memória já são rápidas
    for (const c of ['data', 'arquivo', 'cliente']) db.exec(`CREATE INDEX IF NOT EXISTS ix_${t.tabela}_${c} ON ${t.tabela}("${c}")`);
  }
  db.exec(`CREATE TABLE IF NOT EXISTS arquivos (
    nome TEXT PRIMARY KEY, tipo TEXT NOT NULL, hash TEXT NOT NULL, tamanho INTEGER,
    modificado_em TEXT, importado_em TEXT NOT NULL, linhas INTEGER
  )`);
  migrarDados(db);
  db.exec(`CREATE TABLE IF NOT EXISTS importacoes (
    id INTEGER PRIMARY KEY, inicio TEXT NOT NULL, fim TEXT, origem TEXT, status TEXT, resumo TEXT, detalhes TEXT
  )`);
  liberarComandos();
}

// Ajusta dados já gravados quando as regras mudam (roda ao abrir; é idempotente)
function migrarDados(db) {
  for (const col of ['linha', 'nome_linha']) {
    const valores = db.prepare(`SELECT DISTINCT "${col}" AS v FROM propostas WHERE "${col}" LIKE 'LINHA%'`).all();
    const upd = db.prepare(`UPDATE propostas SET "${col}" = ? WHERE "${col}" = ?`);
    for (const { v } of valores) upd.run(semPrefixoLinha(v), v);
  }
  const cfops = db.prepare('SELECT DISTINCT cfop FROM notas WHERE operacao IS NULL').all();
  const upd = db.prepare('UPDATE notas SET operacao = ? WHERE cfop IS ? AND operacao IS NULL');
  for (const { cfop } of cfops) upd.run(operacaoCfop(cfop), cfop);
}

/**
 * Executa uma consulta SOMENTE DE LEITURA (usada pelo assistente de IA).
 * O texto já foi validado em ia.js; aqui o próprio SQLite também bloqueia escrita (query_only).
 */
export function consultaSomenteLeitura(sql, limite) {
  bruto.exec('PRAGMA query_only = 1');
  let st;
  try {
    st = bruto.prepare(sql);
    const colunas = st.getColumnNames();
    const linhas = [];
    let truncado = false;
    while (st.step()) {
      if (linhas.length >= limite) {
        truncado = true;
        break;
      }
      linhas.push(st.get());
    }
    return { colunas, linhas, truncado };
  } finally {
    try {
      st?.free();
    } catch {
      /* ignora */
    }
    bruto.exec('PRAGMA query_only = 0');
  }
}
