import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';
import { TIPOS, todasColunas } from './tipos.js';

let db;

export function abrirBanco() {
  if (db) return db;
  fs.mkdirSync(path.dirname(config.arquivoBanco), { recursive: true });
  db = new DatabaseSync(config.arquivoBanco);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 30000;');
  criarEstrutura(db);
  return db;
}

function criarEstrutura(db) {
  for (const [tipo, t] of Object.entries(TIPOS)) {
    const cols = todasColunas(tipo).map((c) => `"${c.col}" ${c.tipo === 'numero' ? 'REAL' : 'TEXT'}`);
    db.exec(`CREATE TABLE IF NOT EXISTS ${t.tabela} (
      id INTEGER PRIMARY KEY,
      ${cols.join(',\n      ')},
      arquivo TEXT NOT NULL
    )`);
    // Colunas novas (caso o app ganhe campos numa atualização)
    const existentes = new Set(db.prepare(`PRAGMA table_info(${t.tabela})`).all().map((r) => r.name));
    for (const c of todasColunas(tipo)) {
      if (!existentes.has(c.col)) db.exec(`ALTER TABLE ${t.tabela} ADD COLUMN "${c.col}" ${c.tipo === 'numero' ? 'REAL' : 'TEXT'}`);
    }
    const indices = new Set(['data', 'arquivo', 'cliente', ...t.chaveDocumento, ...t.filtros.map((f) => f.campo)]);
    for (const c of indices) db.exec(`CREATE INDEX IF NOT EXISTS ix_${t.tabela}_${c} ON ${t.tabela}("${c}")`);
  }

  db.exec(`CREATE TABLE IF NOT EXISTS arquivos (
    nome TEXT PRIMARY KEY,
    tipo TEXT NOT NULL,
    hash TEXT NOT NULL,
    tamanho INTEGER,
    modificado_em TEXT,
    importado_em TEXT NOT NULL,
    linhas INTEGER
  )`);

  db.exec(`CREATE TABLE IF NOT EXISTS importacoes (
    id INTEGER PRIMARY KEY,
    inicio TEXT NOT NULL,
    fim TEXT,
    origem TEXT,
    status TEXT,
    resumo TEXT,
    detalhes TEXT
  )`);
}
