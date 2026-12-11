// Worker: faz as consultas ao banco na nuvem (e a leitura das planilhas) fora da tela, para a interface não travar.
import { q, rpc, bancoConfigurado, definirSessao } from './db.js';
import { meta, opcoes, kpis, mensal, rankings, resumo, linhas, linhasCsv, documentosMes, memo, limparMemoria } from './consultas.js';
import { gerarInsights } from './insights.js';
import { verificar, importar } from './importacao.js';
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
  sessao: (token) => definirSessao(token),
  limpar: () => limparMemoria(),
  situacoes: () =>
    memo('situacoes', async () =>
      (await q(`SELECT s FROM (SELECT situacao_planilha AS s FROM propostas UNION SELECT situacao FROM propostas) x WHERE s IS NOT NULL ORDER BY 1`)).map((r) => r.s)
    ),
  clientes: () =>
    memo('clientes', async () =>
      (await q(`SELECT cliente FROM (SELECT cliente FROM pedidos UNION SELECT cliente FROM notas UNION SELECT cliente FROM propostas) c WHERE cliente IS NOT NULL ORDER BY 1`)).map((r) => r.cliente)
    ),
  meta: (tipo) => memo('meta', meta, tipo),
  opcoes: (tipo, f) => memo('opcoes', opcoes, tipo, f),
  kpis: (tipo, f) => memo('kpis', kpis, tipo, f),
  mensal: (tipo, f) => memo('mensal', mensal, tipo, f),
  rankings: (tipo, f) => memo('rankings', rankings, tipo, f),
  resumo: (tipo, f) => resumo(tipo, f),
  insights: (tipo, f) => memo('insights', gerarInsights, tipo, f),
  linhas: (tipo, f, p) => memo('linhas', linhas, tipo, f, p),
  documentosMes: (tipo, f, mes, anterior) => documentosMes(tipo, f, mes, anterior),
  csv: async (tipo, f) => new Blob(await linhasCsv(tipo, f), { type: 'text/csv;charset=utf-8' }),
  importacoes: async () => {
    const [importacoes, arquivos] = await Promise.all([
      q('SELECT * FROM importacoes ORDER BY id DESC LIMIT 50'),
      q('SELECT * FROM arquivos ORDER BY nome'),
    ]);
    return { importacoes: importacoes.map((r) => ({ ...r, detalhes: r.detalhes ? JSON.parse(r.detalhes) : [] })), arquivos };
  },
  verificar: (arquivos, forcar) => verificar(arquivos, forcar),
  importar: (arquivos, opts, id) => (limparMemoria(), importar(arquivos, { ...opts, progresso: (texto) => postMessage({ id, progresso: texto }) })),
  apagar: () => (limparMemoria(), rpc('imp_apagar_tudo', {})),
  iaEsquema: () => esquema(),
  iaConsultar: (sql) => consultar(sql),
};

// As chamadas rodam em paralelo; consultas pedidas ao mesmo tempo vão juntas para o banco
self.onmessage = async (e) => {
  const { id, fn, args } = e.data;
  try {
    const res = await funcoes[fn](...args, id);
    postMessage({ id, ok: true, res });
  } catch (err) {
    console.error(err);
    postMessage({ id, ok: false, erro: amigavel(err) });
  }
};

function amigavel(err) {
  const m = err?.message ?? String(err);
  if (/Não foi possível conectar|Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem conexão com o banco de dados na nuvem. Verifique a internet e tente de novo.';
  if (err?.status === 401 && /JWT|token/i.test(m)) return 'Sua sessão expirou. Entre de novo pelo botão Entrar, no topo.';
  if (err?.status === 401 || /Invalid API key|No API key/i.test(m)) return 'A chave do Supabase configurada no site está errada.';
  if (err?.code === '42501' || /permission denied/i.test(m))
    return /Sem permissão para importar/.test(m) ? m : 'Sem permissão para isso. Entre (botão Entrar, no topo) com um usuário liberado para importar.';
  if (/statement timeout|canceling statement/i.test(m)) return 'A consulta demorou demais e foi cancelada. Tente um período menor.';
  return m;
}
