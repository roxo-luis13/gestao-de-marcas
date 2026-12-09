// Worker: roda o banco e as consultas fora da tela, para a interface não travar.
import { iniciarBanco, abrirBanco, liberarComandos, apagarBanco } from './db.js';
import { meta, opcoes, resumo, linhas, linhasCsv, documentosMes } from './consultas.js';
import { gerarInsights } from './insights.js';
import { verificar, importar } from './importacao.js';
import { esquema, consultar } from './ia.js';

const pronto = iniciarBanco();

const funcoes = {
  pronto: async () => {
    const db = abrirBanco();
    const n = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
    return { propostas: n('propostas'), pedidos: n('pedidos'), notas: n('notas') };
  },
  meta: (tipo) => meta(tipo),
  opcoes: (tipo, f) => opcoes(tipo, f),
  resumo: (tipo, f) => resumo(tipo, f),
  insights: (tipo, f) => gerarInsights(tipo, f),
  linhas: (tipo, f, p) => linhas(tipo, f, p),
  documentosMes: (tipo, f, mes, anterior) => documentosMes(tipo, f, mes, anterior),
  csv: (tipo, f) => new Blob([...linhasCsv(tipo, f)], { type: 'text/csv;charset=utf-8' }),
  importacoes: () => {
    const db = abrirBanco();
    return {
      importacoes: db
        .prepare('SELECT * FROM importacoes ORDER BY id DESC LIMIT 50')
        .all()
        .map((r) => ({ ...r, detalhes: r.detalhes ? JSON.parse(r.detalhes) : [] })),
      arquivos: db.prepare('SELECT * FROM arquivos ORDER BY nome').all(),
    };
  },
  verificar: (arquivos, forcar) => verificar(arquivos, forcar),
  importar: (arquivos, opts, id) => importar(arquivos, { ...opts, progresso: (texto) => postMessage({ id, progresso: texto }) }),
  apagar: () => apagarBanco(),
  iaEsquema: () => esquema(),
  iaConsultar: (sql) => consultar(sql),
};

// Uma chamada por vez (o banco não é usado em paralelo)
let fila = Promise.resolve();

self.onmessage = (e) => {
  const { id, fn, args } = e.data;
  fila = fila.then(async () => {
    try {
      await pronto;
      const res = await funcoes[fn](...args, id);
      postMessage({ id, ok: true, res });
    } catch (err) {
      console.error(err);
      postMessage({ id, ok: false, erro: err?.message ?? String(err) });
    } finally {
      try {
        liberarComandos();
      } catch {
        /* ignora */
      }
    }
  });
};
