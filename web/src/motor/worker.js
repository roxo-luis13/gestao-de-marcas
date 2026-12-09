// Worker: faz as consultas ao banco na nuvem fora da tela, para a interface não travar.
import { q, bancoConfigurado } from './db.js';
import { meta, opcoes, resumo, linhas, linhasCsv } from './consultas.js';
import { gerarInsights } from './insights.js';
import { esquema, consultar } from './ia.js';

const funcoes = {
  pronto: async () => {
    if (!bancoConfigurado) return { configurado: false, propostas: 0, pedidos: 0, notas: 0 };
    const [r] = await q(
      `SELECT (SELECT COUNT(*) FROM propostas) AS propostas, (SELECT COUNT(*) FROM pedidos) AS pedidos, (SELECT COUNT(*) FROM notas) AS notas,
              (SELECT MAX(importado_em) FROM arquivos) AS atualizado`
    );
    return { configurado: true, ...r };
  },
  meta: (tipo) => meta(tipo),
  opcoes: (tipo, f) => opcoes(tipo, f),
  resumo: (tipo, f) => resumo(tipo, f),
  insights: (tipo, f) => gerarInsights(tipo, f),
  linhas: (tipo, f, p) => linhas(tipo, f, p),
  csv: async (tipo, f) => new Blob(await linhasCsv(tipo, f), { type: 'text/csv;charset=utf-8' }),
  importacoes: async () => {
    const [importacoes, arquivos] = await Promise.all([
      q('SELECT * FROM importacoes ORDER BY id DESC LIMIT 50'),
      q('SELECT * FROM arquivos ORDER BY nome'),
    ]);
    return { importacoes: importacoes.map((r) => ({ ...r, detalhes: r.detalhes ? JSON.parse(r.detalhes) : [] })), arquivos };
  },
  iaEsquema: () => esquema(),
  iaConsultar: (sql) => consultar(sql),
};

// As chamadas rodam em paralelo; consultas pedidas ao mesmo tempo vão juntas para o banco
self.onmessage = async (e) => {
  const { id, fn, args } = e.data;
  try {
    const res = await funcoes[fn](...args);
    postMessage({ id, ok: true, res });
  } catch (err) {
    console.error(err);
    postMessage({ id, ok: false, erro: amigavel(err) });
  }
};

function amigavel(err) {
  const m = err?.message ?? String(err);
  if (/Não foi possível conectar|Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem conexão com o banco de dados na nuvem. Verifique a internet e tente de novo.';
  if (err?.status === 401 || /Invalid API key|No API key/i.test(m)) return 'A chave do Supabase configurada no site está errada. Confira o segredo SUPABASE_PUBLISHABLE_KEY no GitHub.';
  if (/relation .* does not exist|function public\.consultar|Could not find the function/i.test(m)) return 'As tabelas ainda não existem no banco. Rode "npm run migrar" no seu PC.';
  if (/statement timeout|canceling statement/i.test(m)) return 'A consulta demorou demais e foi cancelada. Tente um período menor.';
  return m;
}
