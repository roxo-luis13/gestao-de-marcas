// Acesso do assistente de IA ao banco: descrição das tabelas e consultas somente de leitura.
// As consultas usam a chave pública do Supabase (papel anon), que não consegue alterar nada (e tem limite de 30 s).
import { q, um } from './db.js';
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
export async function esquema() {
  const tabelas = await Promise.all(
    Object.entries(TIPOS).map(async ([tipo, t]) => {
      const chave = t.chaveDocumento.map((k) => `COALESCE("${k}",'')`).join(` || '|' || `);
      const cats = COLUNAS_CATEGORICAS[tipo] ?? [];
      const [info, ...valoresCols] = await Promise.all([
        um(`SELECT COUNT(*) AS linhas, COUNT(DISTINCT ${chave}) AS documentos, MIN(data) AS de, MAX(data) AS ate FROM ${t.tabela}`),
        ...cats.map((col) => q(`SELECT "${col}" AS v, COUNT(*) AS n FROM ${t.tabela} GROUP BY 1 ORDER BY 2 DESC LIMIT 25`)),
      ]);
      const colunas = todasColunas(tipo).map((c) => ({
        coluna: c.col,
        tipo: c.tipo === 'numero' ? 'REAL' : c.tipo === 'data' ? 'TEXT (data AAAA-MM-DD)' : 'TEXT',
        significado: c.rotulo,
        coluna_no_excel: c.header ?? '(calculada)',
      }));
      const valores = {};
      if (info.linhas) cats.forEach((col, i) => (valores[col] = valoresCols[i].map((r) => (r.v == null ? '(vazio)' : r.v))));
      return {
        tabela: t.tabela,
        titulo: t.titulo,
        linhas: info.linhas,
        documentos: info.documentos,
        chave_documento: t.chaveDocumento,
        periodo: info.linhas ? { de: info.de, ate: info.ate } : null,
        colunas,
        valores_mais_comuns: valores,
      };
    })
  );
  const arquivos = await q('SELECT nome, tipo, linhas, importado_em FROM arquivos ORDER BY nome');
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
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|COPY|CALL|DO|SET|RESET|LOCK|VACUUM|REINDEX|BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|ANALYZE|LISTEN|NOTIFY|PREPARE|EXECUTE|DEALLOCATE|DISCARD|pg_sleep|pg_read_file|pg_terminate_backend|dblink)\b/i;

/** Valida e executa uma consulta SELECT/WITH. Devolve no máximo 200 linhas. */
export async function consultar(sql) {
  const texto = String(sql ?? '').trim().replace(/;\s*$/, '');
  if (!texto) throw new Error('Consulta vazia');
  const limpo = semLiterais(texto);
  if (limpo.includes(';')) throw new Error('Envie apenas uma consulta por vez (sem ";" no meio).');
  if (!/^\s*(SELECT|WITH)\b/i.test(limpo)) throw new Error('Só são permitidas consultas de leitura (SELECT ou WITH).');
  const proibida = limpo.match(PROIBIDAS);
  if (proibida) throw new Error(`Comando não permitido: ${proibida[1].toUpperCase()}. O acesso é somente leitura.`);

  const inicio = performance.now();
  // Limita o tamanho do resultado sem mudar a consulta da IA
  const r = await q(`SELECT * FROM (\n${texto}\n) AS _consulta LIMIT ${LIMITE_LINHAS + 1}`, [], { arrayMode: true });
  const truncado = r.linhas.length > LIMITE_LINHAS;
  const corta = (v) => (typeof v === 'string' && v.length > LIMITE_TEXTO ? v.slice(0, LIMITE_TEXTO) + '…' : v);
  const linhas = r.linhas.slice(0, LIMITE_LINHAS).map((l) => l.map(corta));
  return {
    colunas: r.colunas,
    linhas,
    quantidade: linhas.length,
    truncado,
    aviso: truncado ? `Resultado cortado em ${LIMITE_LINHAS} linhas: agregue (GROUP BY, SUM, COUNT) ou use LIMIT.` : undefined,
    ms: Math.round(performance.now() - inicio),
  };
}
