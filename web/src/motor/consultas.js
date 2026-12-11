import { q, um } from './db.js';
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
  // filtros digitados no cabeçalho da tabela de registros: "contém" em qualquer coluna da base
  if (f.colunas) {
    const existentes = new Set(todasColunas(tipo).map((x) => x.col));
    for (const [col, valor] of Object.entries(f.colunas)) {
      const v = String(valor ?? '').trim();
      if (!v || !existentes.has(col)) continue;
      cond.push(`CAST(${c(col)} AS text) ILIKE ?`);
      params.push(`%${v.replace(/[\\%_]/g, (x) => '\\' + x)}%`);
    }
  }
  if (f.busca && String(f.busca).trim()) {
    const termo = `%${String(f.busca).trim()}%`;
    cond.push(`(${t.busca.map((b) => `${c(b)} ILIKE ?`).join(' OR ')})`);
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

export async function meta(tipo) {
  const t = TIPOS[tipo];
  // As opções dos filtros vêm depois, por opcoes() (já em cascata): aqui só o essencial para abrir a tela
  const [r, ult] = await Promise.all([
    um(`SELECT MIN(data) AS min, MAX(data) AS max, COUNT(*) AS linhas FROM ${t.tabela}`),
    um(`SELECT MAX(importado_em) AS em FROM arquivos WHERE tipo = ?`, [tipo]),
  ]);
  const filtros = t.filtros.map((fl) => ({ campo: fl.campo, rotulo: fl.rotulo }));
  return { titulo: t.titulo, min: r.min, max: r.max, linhas: r.linhas, filtros, ultimaImportacao: ult?.em ?? null };
}

/**
 * Opções de cada filtro respeitando o período e os DEMAIS filtros já escolhidos
 * (filtros em cascata). O próprio campo não se filtra, para ainda dar para trocar a escolha.
 */
export async function opcoes(tipo, f = {}) {
  const t = TIPOS[tipo];
  const listas = await Promise.all(
    t.filtros.map((fl) => {
      const outros = { ...(f.campos ?? {}) };
      delete outros[fl.campo];
      const w = montarWhere(tipo, { ...f, campos: outros });
      return q(`SELECT COALESCE("${fl.campo}", '') AS valor, COUNT(*) AS n FROM ${t.tabela} ${w.sql} GROUP BY 1 ORDER BY n DESC`, w.params);
    })
  );
  const out = {};
  t.filtros.forEach((fl, i) => {
    const lista = listas[i];
    // valores já marcados continuam visíveis mesmo sem registros na seleção atual
    const presentes = new Set(lista.map((o) => o.valor));
    for (const v of f.campos?.[fl.campo] ?? []) if (!presentes.has(v)) lista.push({ valor: v, n: 0 });
    out[fl.campo] = lista;
  });
  return out;
}

// ---------- resumo (KPIs, série mensal, rankings) ----------

function totais(tipo, w) {
  const t = TIPOS[tipo];
  const extra =
    tipo === 'propostas'
      ? `, SUM(CASE WHEN situacao IN (${lista(SITUACAO_GANHA)}) THEN total ELSE 0 END) AS ganho,
         SUM(CASE WHEN situacao IN (${lista(SITUACAO_PERDIDA)}) THEN total ELSE 0 END) AS perdido,
         COUNT(DISTINCT CASE WHEN situacao IN (${lista(SITUACAO_GANHA)}) THEN numero END) AS "docsGanhos",
         COUNT(DISTINCT CASE WHEN situacao IN (${lista(SITUACAO_PERDIDA)}) THEN numero END) AS "docsPerdidos",
         SUM(CASE WHEN situacao NOT IN (${lista([...SITUACAO_GANHA, ...SITUACAO_PERDIDA])}) THEN total ELSE 0 END) AS aberto,
         SUM(CASE WHEN margem IS NOT NULL THEN margem * total END) / NULLIF(SUM(CASE WHEN margem IS NOT NULL THEN total END), 0) AS margem`
      : `, ${custoSql} AS custo` +
        (tipo === 'pedidos'
          ? `, SUM(CASE WHEN status = 'Aberto' THEN total ELSE 0 END) AS aberto,
             COUNT(DISTINCT CASE WHEN status = 'Aberto' THEN numero END) AS "docsAbertos"`
          : '');
  return um(
    `SELECT COALESCE(SUM(total),0) AS valor, COUNT(DISTINCT ${chaveSql(tipo)}) AS documentos,
            COUNT(DISTINCT cliente) AS clientes, COUNT(*) AS linhas ${extra}
     FROM ${t.tabela} ${w.sql}`,
    w.params
  );
}

function serieMensal(tipo, w) {
  return q(
    `SELECT substr(data,1,7) AS mes, SUM(total) AS valor, COUNT(DISTINCT ${chaveSql(tipo)}) AS documentos
     FROM ${TIPOS[tipo].tabela} ${w.sql} GROUP BY 1 ORDER BY 1`,
    w.params
  );
}

async function ranking(tipo, w, campo, limite = 10) {
  const t = TIPOS[tipo];
  const linhas = await q(
    `SELECT COALESCE("${campo}", '(vazio)') AS nome, SUM(total) AS valor, COUNT(DISTINCT ${chaveSql(tipo)}) AS documentos
     FROM ${t.tabela} ${w.sql} GROUP BY 1 ORDER BY valor DESC NULLS LAST`,
    w.params
  );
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

// Cada bloco da tela pede só a sua parte: números (KPIs), série mensal e rankings.
// O resumo completo (usado pelos insights) junta as três.

export async function kpis(tipo, f = {}) {
  const [atual, anterior] = await Promise.all([totais(tipo, montarWhere(tipo, f)), totais(tipo, montarWhere(tipo, f, { deslocarAnos: -1 }))]);
  return { atual, anterior };
}

export async function mensal(tipo, f = {}) {
  const [serie, serieAntLista] = await Promise.all([serieMensal(tipo, montarWhere(tipo, f)), serieMensal(tipo, montarWhere(tipo, f, { deslocarAnos: -1 }))]);
  const serieAnt = new Map(serieAntLista.map((s) => [s.mes, s]));
  return serie.map((s) => {
    const [y, m] = s.mes.split('-');
    const ant = serieAnt.get(`${Number(y) - 1}-${m}`);
    return { mes: s.mes, valor: s.valor, documentos: s.documentos, valorAnterior: ant?.valor ?? null };
  });
}

export async function rankings(tipo, f = {}) {
  const w = montarWhere(tipo, f);
  const pedidos = { cliente: [w, 'cliente'], vendedor: [w, 'vendedor'] };
  if (tipo === 'propostas') {
    pedidos.linha = [w, 'linha'];
    pedidos.situacao = [w, 'situacao', 12];
    const wPerd = montarWhere(tipo, { ...f, campos: { ...(f.campos ?? {}), situacao: SITUACAO_PERDIDA } });
    pedidos.motivo = [wPerd, 'motivo', 8];
  } else {
    pedidos.fornecedor = [w, 'fornecedor'];
    pedidos.uf = [w, 'uf', 8];
    if (tipo === 'notas') pedidos.operacao = [w, 'operacao'];
    if (tipo === 'pedidos') pedidos.status = [w, 'status'];
  }
  const nomes = Object.keys(pedidos);
  const rks = await Promise.all(nomes.map((k) => ranking(tipo, ...pedidos[k])));
  return Object.fromEntries(nomes.map((k, i) => [k, rks[i]]));
}

export async function resumo(tipo, f = {}) {
  const [k, m, r] = await Promise.all([memo('kpis', kpis, tipo, f), memo('mensal', mensal, tipo, f), memo('rankings', rankings, tipo, f)]);
  return { ...k, mensal: m, rankings: r };
}

// Guarda o que já foi consultado: voltar a uma aba ou a um filtro já visto é instantâneo.
// A tela limpa a memória quando os dados mudam (importação ou "Buscar dados mais recentes").
const memoria = new Map();
const VALIDADE = 10 * 60 * 1000;

export function memo(nome, fn, ...args) {
  const chave = `${nome}|${JSON.stringify(args)}`;
  const c = memoria.get(chave);
  if (c && Date.now() - c.em < VALIDADE) return c.p;
  const p = fn(...args);
  memoria.set(chave, { em: Date.now(), p });
  p.catch(() => memoria.delete(chave));
  if (memoria.size > 200) memoria.delete(memoria.keys().next().value);
  return p;
}

export function limparMemoria() {
  memoria.clear();
}

// ---------- linhas (tabela) ----------

export async function linhas(tipo, f, { pagina = 1, porPagina = 50, ordem = 'data', direcao = 'desc' } = {}) {
  const t = TIPOS[tipo];
  const cols = todasColunas(tipo).map((c) => c.col);
  if (!cols.includes(ordem)) ordem = 'data';
  const dir = direcao === 'asc' ? 'ASC' : 'DESC';
  const w = montarWhere(tipo, f);
  porPagina = Math.min(Math.max(Number(porPagina) || 50, 10), 500);
  pagina = Math.max(Number(pagina) || 1, 1);
  const [cont, dados] = await Promise.all([
    um(`SELECT COUNT(*) AS n FROM ${t.tabela} ${w.sql}`, w.params),
    q(
      `SELECT ${cols.map((c) => `"${c}"`).join(',')}${tipo === 'propostas' ? ', situacao_planilha' : ''} FROM ${t.tabela} ${w.sql}
       ORDER BY "${ordem}" ${dir} NULLS LAST, id ${dir} LIMIT ? OFFSET ?`,
      [...w.params, porPagina, (pagina - 1) * porPagina]
    ),
  ]);
  return {
    total: cont.n,
    pagina,
    porPagina,
    colunas: todasColunas(tipo).map((c) => ({ col: c.col, rotulo: c.rotulo, tipo: c.tipo })),
    padrao: t.tabelaColunas,
    dados,
  };
}

/** Arquivo CSV (separador ;) com todas as linhas do filtro, buscadas em partes. */
export async function linhasCsv(tipo, f) {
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
  const partes = ['\ufeff' + cols.map((c) => esc(c.rotulo)).join(';') + '\r\n'];
  const PAGINA = 10000;
  for (let ultimo = null; ; ) {
    // paginação pela chave (data, id) — estável e sem OFFSET
    const cond = ultimo ? `${w.sql ? `${w.sql} AND` : 'WHERE'} (COALESCE(data,''), id) < (?, ?)` : w.sql;
    const params = ultimo ? [...w.params, ultimo.data ?? '', ultimo.id] : w.params;
    const rows = await q(
      `SELECT id, ${cols.map((c) => `"${c.col}"`).join(',')} FROM ${t.tabela} ${cond} ORDER BY COALESCE(data,'') DESC, id DESC LIMIT ${PAGINA}`,
      params
    );
    for (const r of rows) partes.push(cols.map((c) => fmt(r[c.col], c.tipo)).join(';') + '\r\n');
    if (rows.length < PAGINA) break;
    ultimo = rows[rows.length - 1];
  }
  return partes;
}

// ---------- documentos de um mês (clique no gráfico mensal) ----------

const juntar = (c) => `string_agg(DISTINCT "${c}", ', ' ORDER BY "${c}")`;
const COLUNAS_MES = {
  propostas: [
    ['numero', 'Proposta', 'texto'],
    ['data', 'Emissão', 'data', 'MIN(data)'],
    ['cliente', 'Cliente', 'texto', 'MAX(cliente)'],
    ['vendedor', 'Vendedor', 'texto', 'MAX(vendedor)'],
    ['situacao', 'Situação', 'texto', 'MAX(situacao)'],
    ['linha', 'Marca', 'texto', juntar('linha')],
    ['motivo', 'Motivo', 'texto', 'MAX(motivo)'],
  ],
  pedidos: [
    ['numero', 'Pedido', 'texto'],
    ['data', 'Emissão', 'data', 'MIN(data)'],
    ['cliente', 'Cliente', 'texto', 'MAX(cliente)'],
    ['vendedor', 'Vendedor', 'texto', 'MAX(vendedor)'],
    ['status', 'Status', 'texto', 'MAX(status)'],
    ['fornecedor', 'Fornecedor', 'texto', juntar('fornecedor')],
  ],
  notas: [
    ['bloco', 'Bloco', 'texto'],
    ['numero', 'NF', 'texto'],
    ['data', 'Emissão', 'data', 'MIN(data)'],
    ['cliente', 'Cliente', 'texto', 'MAX(cliente)'],
    ['vendedor', 'Vendedor', 'texto', 'MAX(vendedor)'],
    ['operacao', 'Operação', 'texto', juntar('operacao')],
    ['fornecedor', 'Fornecedor', 'texto', juntar('fornecedor')],
  ],
};

/** Documentos (um por linha) de um mês 'AAAA-MM', com os filtros da tela. anterior = mesmo mês do ano anterior. */
export async function documentosMes(tipo, f, mes, anterior = false) {
  const t = TIPOS[tipo];
  const w = montarWhere(tipo, f, anterior ? { deslocarAnos: -1 } : {});
  const mesConsulta = anterior ? `${Number(mes.slice(0, 4)) - 1}${mes.slice(4)}` : mes;
  const cols = COLUNAS_MES[tipo];
  const grupo = t.chaveDocumento.map((k) => `"${k}"`).join(', ');
  const rows = await q(
    `SELECT ${cols.map(([c, , , expr]) => (expr ? `${expr} AS "${c}"` : `"${c}"`)).join(', ')},
            COUNT(*) AS itens, SUM(total) AS valor
     FROM ${t.tabela} ${w.sql ? `${w.sql} AND` : 'WHERE'} substr(data,1,7) = ?
     GROUP BY ${grupo} ORDER BY valor DESC NULLS LAST`,
    [...w.params, mesConsulta]
  );
  const linhas = rows.map((r) => [...cols.map(([c]) => r[c]), r.itens, r.valor]);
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
