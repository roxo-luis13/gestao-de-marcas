import { abrirBanco } from './db.js';
import { TIPOS, todasColunas } from './tipos.js';

// ---------- filtros ----------

/** f = { de, ate, busca, campos: { coluna: [valores] } } */
export function montarWhere(tipo, f = {}, { deslocarAnos = 0, semPeriodo = false, alias = '' } = {}) {
  const t = TIPOS[tipo];
  const c = (nome) => (alias ? `${alias}."${nome}"` : `"${nome}"`);
  const cond = [];
  const params = [];
  if (!semPeriodo) {
    if (f.de) {
      cond.push(`${c('data')} >= ?`);
      params.push(deslocar(f.de, deslocarAnos));
    }
    if (f.ate) {
      cond.push(`${c('data')} <= ?`);
      params.push(deslocar(f.ate, deslocarAnos));
    }
  }
  const validos = new Set(t.filtros.map((x) => x.campo));
  for (const [campo, valores] of Object.entries(f.campos ?? {})) {
    if (!validos.has(campo) || !Array.isArray(valores) || !valores.length) continue;
    const temVazio = valores.includes('');
    const cheios = valores.filter((v) => v !== '');
    const partes = [];
    if (cheios.length) {
      partes.push(`${c(campo)} IN (${cheios.map(() => '?').join(',')})`);
      params.push(...cheios);
    }
    if (temVazio) partes.push(`${c(campo)} IS NULL`);
    cond.push(`(${partes.join(' OR ')})`);
  }
  if (f.busca && String(f.busca).trim()) {
    const termo = `%${String(f.busca).trim()}%`;
    cond.push(`(${t.busca.map((b) => `${c(b)} LIKE ?`).join(' OR ')})`);
    params.push(...t.busca.map(() => termo));
  }
  return { sql: cond.length ? `WHERE ${cond.join(' AND ')}` : '', params };
}

function deslocar(iso, anos) {
  if (!anos) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  const ny = y + anos;
  const ultimo = new Date(Date.UTC(ny, m, 0)).getUTCDate(); // 29/02 → 28/02
  return `${ny}-${String(m).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

const chaveSql = (tipo) => TIPOS[tipo].chaveDocumento.map((k) => `COALESCE("${k}",'')`).join(` || '|' || `);
const custoSql = `SUM(COALESCE(custo_medio,0) * COALESCE(qtde,0))`;

// Situações de proposta
export const SITUACAO_GANHA = ['Pedido Vendas'];
export const SITUACAO_PERDIDA = ['Perdida', 'Excluída'];

const lista = (arr) => arr.map((s) => `'${s.replace(/'/g, "''")}'`).join(',');

// ---------- metadados (datas e opções dos filtros) ----------

export function meta(tipo) {
  const db = abrirBanco();
  const t = TIPOS[tipo];
  const r = db.prepare(`SELECT MIN(data) AS min, MAX(data) AS max, COUNT(*) AS linhas FROM ${t.tabela}`).get();
  const filtros = t.filtros.map((fl) => ({
    campo: fl.campo,
    rotulo: fl.rotulo,
    opcoes: db
      .prepare(
        `SELECT COALESCE("${fl.campo}", '') AS valor, COUNT(*) AS n FROM ${t.tabela} GROUP BY 1 ORDER BY n DESC`
      )
      .all()
      .map((o) => ({ valor: o.valor, n: o.n })),
  }));
  const ultimaImportacao = db.prepare(`SELECT MAX(importado_em) AS em FROM arquivos WHERE tipo = ?`).get(tipo)?.em ?? null;
  return { titulo: t.titulo, min: r.min, max: r.max, linhas: r.linhas, filtros, ultimaImportacao };
}

/**
 * Opções de cada filtro respeitando o período e os DEMAIS filtros já escolhidos
 * (filtros em cascata). O próprio campo não se filtra, para ainda dar para trocar a escolha.
 */
export function opcoes(tipo, f = {}) {
  const db = abrirBanco();
  const t = TIPOS[tipo];
  const out = {};
  for (const fl of t.filtros) {
    const outros = { ...(f.campos ?? {}) };
    delete outros[fl.campo];
    const w = montarWhere(tipo, { ...f, campos: outros });
    const lista = db
      .prepare(`SELECT COALESCE("${fl.campo}", '') AS valor, COUNT(*) AS n FROM ${t.tabela} ${w.sql} GROUP BY 1 ORDER BY n DESC`)
      .all(...w.params)
      .map((o) => ({ valor: o.valor, n: o.n }));
    // valores já marcados continuam visíveis mesmo sem registros na seleção atual
    const presentes = new Set(lista.map((o) => o.valor));
    for (const v of f.campos?.[fl.campo] ?? []) if (!presentes.has(v)) lista.push({ valor: v, n: 0 });
    out[fl.campo] = lista;
  }
  return out;
}

// ---------- resumo (KPIs, série mensal, rankings) ----------

function totais(tipo, w) {
  const db = abrirBanco();
  const t = TIPOS[tipo];
  const extra =
    tipo === 'propostas'
      ? `, SUM(CASE WHEN situacao IN (${lista(SITUACAO_GANHA)}) THEN total ELSE 0 END) AS ganho,
         SUM(CASE WHEN situacao IN (${lista(SITUACAO_PERDIDA)}) THEN total ELSE 0 END) AS perdido,
         COUNT(DISTINCT CASE WHEN situacao IN (${lista(SITUACAO_GANHA)}) THEN numero END) AS docsGanhos,
         COUNT(DISTINCT CASE WHEN situacao IN (${lista(SITUACAO_PERDIDA)}) THEN numero END) AS docsPerdidos,
         SUM(CASE WHEN situacao NOT IN (${lista([...SITUACAO_GANHA, ...SITUACAO_PERDIDA])}) THEN total ELSE 0 END) AS aberto,
         SUM(CASE WHEN margem IS NOT NULL THEN margem * total END) / NULLIF(SUM(CASE WHEN margem IS NOT NULL THEN total END), 0) AS margem`
      : `, ${custoSql} AS custo` +
        (tipo === 'pedidos'
          ? `, SUM(CASE WHEN status = 'Aberto' THEN total ELSE 0 END) AS aberto,
             COUNT(DISTINCT CASE WHEN status = 'Aberto' THEN numero END) AS docsAbertos`
          : '');
  return db
    .prepare(
      `SELECT COALESCE(SUM(total),0) AS valor, COUNT(DISTINCT ${chaveSql(tipo)}) AS documentos,
              COUNT(DISTINCT cliente) AS clientes, COUNT(*) AS linhas ${extra}
       FROM ${t.tabela} ${w.sql}`
    )
    .get(...w.params);
}

function serieMensal(tipo, w) {
  const db = abrirBanco();
  return db
    .prepare(
      `SELECT substr(data,1,7) AS mes, SUM(total) AS valor, COUNT(DISTINCT ${chaveSql(tipo)}) AS documentos
       FROM ${TIPOS[tipo].tabela} ${w.sql} GROUP BY 1 ORDER BY 1`
    )
    .all(...w.params);
}

function ranking(tipo, w, campo, limite = 10) {
  const db = abrirBanco();
  const t = TIPOS[tipo];
  const linhas = db
    .prepare(
      `SELECT COALESCE("${campo}", '(vazio)') AS nome, SUM(total) AS valor, COUNT(DISTINCT ${chaveSql(tipo)}) AS documentos
       FROM ${t.tabela} ${w.sql} GROUP BY 1 ORDER BY valor DESC`
    )
    .all(...w.params);
  const total = linhas.reduce((s, l) => s + (l.valor || 0), 0);
  const top = linhas.slice(0, limite);
  const resto = linhas.slice(limite);
  if (resto.length) {
    top.push({
      nome: `Outros (${resto.length})`,
      valor: resto.reduce((s, l) => s + (l.valor || 0), 0),
      documentos: resto.reduce((s, l) => s + l.documentos, 0),
      outros: true,
    });
  }
  return { total, itens: top };
}

export function resumo(tipo, f) {
  const w = montarWhere(tipo, f);
  const wAnt = montarWhere(tipo, f, { deslocarAnos: -1 });
  const atual = totais(tipo, w);
  const anterior = totais(tipo, wAnt);

  const serie = serieMensal(tipo, w);
  const serieAnt = new Map(serieMensal(tipo, wAnt).map((s) => [s.mes, s]));
  const mensal = serie.map((s) => {
    const [y, m] = s.mes.split('-');
    const ant = serieAnt.get(`${Number(y) - 1}-${m}`);
    return { mes: s.mes, valor: s.valor, documentos: s.documentos, valorAnterior: ant?.valor ?? null };
  });

  const rankings = {
    cliente: ranking(tipo, w, 'cliente'),
    vendedor: ranking(tipo, w, 'vendedor'),
  };
  if (tipo === 'propostas') {
    rankings.linha = ranking(tipo, w, 'linha');
    rankings.situacao = ranking(tipo, w, 'situacao', 12);
    const wPerd = montarWhere(tipo, { ...f, campos: { ...(f.campos ?? {}), situacao: SITUACAO_PERDIDA } });
    rankings.motivo = ranking(tipo, wPerd, 'motivo', 8);
  } else {
    rankings.fornecedor = ranking(tipo, w, 'fornecedor');
    rankings.uf = ranking(tipo, w, 'uf', 8);
    if (tipo === 'notas') rankings.operacao = ranking(tipo, w, 'operacao');
    if (tipo === 'pedidos') rankings.status = ranking(tipo, w, 'status');
  }
  return { atual, anterior, mensal, rankings };
}

// ---------- linhas (tabela) ----------

export function linhas(tipo, f, { pagina = 1, porPagina = 50, ordem = 'data', direcao = 'desc' } = {}) {
  const db = abrirBanco();
  const t = TIPOS[tipo];
  const cols = todasColunas(tipo).map((c) => c.col);
  if (!cols.includes(ordem)) ordem = 'data';
  const dir = direcao === 'asc' ? 'ASC' : 'DESC';
  const w = montarWhere(tipo, f);
  const total = db.prepare(`SELECT COUNT(*) AS n FROM ${t.tabela} ${w.sql}`).get(...w.params).n;
  porPagina = Math.min(Math.max(Number(porPagina) || 50, 10), 500);
  pagina = Math.max(Number(pagina) || 1, 1);
  const dados = db
    .prepare(
      `SELECT ${cols.map((c) => `"${c}"`).join(',')} FROM ${t.tabela} ${w.sql}
       ORDER BY "${ordem}" ${dir}, id ${dir} LIMIT ? OFFSET ?`
    )
    .all(...w.params, porPagina, (pagina - 1) * porPagina);
  return {
    total,
    pagina,
    porPagina,
    colunas: todasColunas(tipo).map((c) => ({ col: c.col, rotulo: c.rotulo, tipo: c.tipo })),
    padrao: t.tabelaColunas,
    dados,
  };
}

export function* linhasCsv(tipo, f) {
  const db = abrirBanco();
  const t = TIPOS[tipo];
  const cols = todasColunas(tipo);
  const w = montarWhere(tipo, f);
  const esc = (v) => {
    if (v == null) return '';
    const s = String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const fmt = (v, tp) => {
    if (v == null) return '';
    if (tp === 'numero') return String(v).replace('.', ',');
    if (tp === 'data') return v.split('-').reverse().join('/');
    return esc(v);
  };
  yield '﻿' + cols.map((c) => esc(c.rotulo)).join(';') + '\r\n';
  const stmt = db.prepare(
    `SELECT ${cols.map((c) => `"${c.col}"`).join(',')} FROM ${t.tabela} ${w.sql} ORDER BY data DESC, id DESC`
  );
  for (const r of stmt.iterate(...w.params)) {
    yield cols.map((c) => fmt(r[c.col], c.tipo)).join(';') + '\r\n';
  }
}

// ---------- documentos de um mês (clique no gráfico mensal) ----------

const COLUNAS_MES = {
  propostas: [
    ['numero', 'Proposta', 'texto'],
    ['data', 'Emissão', 'data', 'MIN(data)'],
    ['cliente', 'Cliente', 'texto', 'MAX(cliente)'],
    ['vendedor', 'Vendedor', 'texto', 'MAX(vendedor)'],
    ['situacao', 'Situação', 'texto', 'MAX(situacao)'],
    ['linha', 'Marca', 'texto', "replace(group_concat(DISTINCT linha), ',', ', ')"],
    ['motivo', 'Motivo', 'texto', 'MAX(motivo)'],
  ],
  pedidos: [
    ['numero', 'Pedido', 'texto'],
    ['data', 'Emissão', 'data', 'MIN(data)'],
    ['cliente', 'Cliente', 'texto', 'MAX(cliente)'],
    ['vendedor', 'Vendedor', 'texto', 'MAX(vendedor)'],
    ['status', 'Status', 'texto', 'MAX(status)'],
    ['fornecedor', 'Fornecedor', 'texto', "replace(group_concat(DISTINCT fornecedor), ',', ', ')"],
  ],
  notas: [
    ['bloco', 'Bloco', 'texto'],
    ['numero', 'NF', 'texto'],
    ['data', 'Emissão', 'data', 'MIN(data)'],
    ['cliente', 'Cliente', 'texto', 'MAX(cliente)'],
    ['vendedor', 'Vendedor', 'texto', 'MAX(vendedor)'],
    ['operacao', 'Operação', 'texto', "replace(group_concat(DISTINCT operacao), ',', ', ')"],
    ['fornecedor', 'Fornecedor', 'texto', "replace(group_concat(DISTINCT fornecedor), ',', ', ')"],
  ],
};

/** Documentos (um por linha) de um mês 'AAAA-MM', com os filtros da tela. anterior = mesmo mês do ano anterior. */
export function documentosMes(tipo, f, mes, anterior = false) {
  const db = abrirBanco();
  const t = TIPOS[tipo];
  const w = montarWhere(tipo, f, anterior ? { deslocarAnos: -1 } : {});
  const mesConsulta = anterior ? `${Number(mes.slice(0, 4)) - 1}${mes.slice(4)}` : mes;
  const cols = COLUNAS_MES[tipo];
  const grupo = t.chaveDocumento.map((k) => `"${k}"`).join(', ');
  const linhas = db
    .prepare(
      `SELECT ${cols.map(([c, , , expr]) => (expr ? `${expr} AS "${c}"` : `"${c}"`)).join(', ')},
              COUNT(*) AS itens, SUM(total) AS valor
       FROM ${t.tabela} ${w.sql ? `${w.sql} AND` : 'WHERE'} substr(data,1,7) = ?
       GROUP BY ${grupo} ORDER BY valor DESC`
    )
    .all(...w.params, mesConsulta)
    .map((r) => [...cols.map(([c]) => r[c]), r.itens, r.valor]);
  return {
    mes: mesConsulta,
    lista: {
      colunas: [...cols.map(([, nome, tipoCol]) => ({ nome, tipo: tipoCol })), { nome: 'Itens', tipo: 'int' }, { nome: 'Valor', tipo: 'moeda' }],
      linhas,
      total: linhas.length,
    },
    valor: linhas.reduce((s, l) => s + (l[l.length - 1] ?? 0), 0),
  };
}
