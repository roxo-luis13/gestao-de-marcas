// Acesso do assistente de IA ao banco: descrição das tabelas e consultas somente de leitura.
import { abrirBanco, consultaSomenteLeitura } from './db.js';
import { TIPOS, todasColunas } from './tipos.js';

const LIMITE_LINHAS = 200;
const LIMITE_TEXTO = 300;

// Colunas de texto com poucos valores: mostramos os valores existentes para a IA filtrar certo
const COLUNAS_CATEGORICAS = {
  propostas: ['situacao', 'linha', 'vendedor', 'motivo', 'caracteristica'],
  pedidos: ['status', 'fornecedor', 'vendedor', 'caracteristica', 'modalidade', 'uf'],
  notas: ['operacao', 'fornecedor', 'vendedor', 'status', 'uf', 'bloco'],
};

/** Descrição do banco (tabelas, colunas, períodos e valores mais comuns) para o prompt da IA. */
export function esquema() {
  const db = abrirBanco();
  const tabelas = [];
  for (const [tipo, t] of Object.entries(TIPOS)) {
    const info = db.prepare(`SELECT COUNT(*) AS linhas, MIN(data) AS de, MAX(data) AS ate FROM ${t.tabela}`).get();
    const docs = db
      .prepare(`SELECT COUNT(*) AS n FROM (SELECT DISTINCT ${t.chaveDocumento.map((k) => `"${k}"`).join(',')} FROM ${t.tabela})`)
      .get().n;
    const colunas = todasColunas(tipo).map((c) => ({
      coluna: c.col,
      tipo: c.tipo === 'numero' ? 'REAL' : c.tipo === 'data' ? 'TEXT (data AAAA-MM-DD)' : 'TEXT',
      significado: c.rotulo,
      coluna_no_excel: c.header ?? '(calculada)',
    }));
    const valores = {};
    if (info.linhas) {
      for (const col of COLUNAS_CATEGORICAS[tipo] ?? []) {
        const vs = db
          .prepare(`SELECT "${col}" AS v, COUNT(*) AS n FROM ${t.tabela} GROUP BY 1 ORDER BY 2 DESC LIMIT 25`)
          .all()
          .map((r) => (r.v == null ? '(vazio)' : r.v));
        valores[col] = vs;
      }
    }
    tabelas.push({
      tabela: t.tabela,
      titulo: t.titulo,
      linhas: info.linhas,
      documentos: docs,
      chave_documento: t.chaveDocumento,
      periodo: info.linhas ? { de: info.de, ate: info.ate } : null,
      colunas,
      valores_mais_comuns: valores,
    });
  }
  const arquivos = db.prepare('SELECT nome, tipo, linhas, importado_em FROM arquivos ORDER BY nome').all();
  return { tabelas, arquivos };
}

// Remove textos entre aspas e comentários para a checagem de palavras-chave
function semLiterais(sql) {
  return sql
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/"(?:[^"]|"")*"/g, '""')
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ');
}

const PROIBIDAS =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|ATTACH|DETACH|PRAGMA|REPLACE|VACUUM|REINDEX|BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|ANALYZE|TRIGGER|LOAD_EXTENSION)\b/i;

/** Valida e executa uma consulta SELECT/WITH. Devolve no máximo 200 linhas. */
export function consultar(sql) {
  const texto = String(sql ?? '').trim().replace(/;\s*$/, '');
  if (!texto) throw new Error('Consulta vazia');
  const limpo = semLiterais(texto);
  if (limpo.includes(';')) throw new Error('Envie apenas uma consulta por vez (sem ";" no meio).');
  if (!/^\s*(SELECT|WITH)\b/i.test(limpo)) throw new Error('Só são permitidas consultas de leitura (SELECT ou WITH).');
  const proibida = limpo.match(PROIBIDAS);
  if (proibida) throw new Error(`Comando não permitido: ${proibida[1].toUpperCase()}. O acesso é somente leitura.`);

  const inicio = performance.now();
  const r = consultaSomenteLeitura(texto, LIMITE_LINHAS);
  const corta = (v) => (typeof v === 'string' && v.length > LIMITE_TEXTO ? v.slice(0, LIMITE_TEXTO) + '…' : v);
  return {
    colunas: r.colunas,
    linhas: r.linhas.map((l) => l.map(corta)),
    quantidade: r.linhas.length,
    truncado: r.truncado,
    aviso: r.truncado ? `Resultado cortado em ${LIMITE_LINHAS} linhas: agregue (GROUP BY, SUM, COUNT) ou use LIMIT.` : undefined,
    ms: Math.round(performance.now() - inicio),
  };
}
