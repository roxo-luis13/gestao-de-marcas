import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { config, RAIZ } from './config.js';
import { abrirBanco } from './db.js';
import { TIPOS } from './tipos.js';
import { meta, resumo, linhas, linhasCsv } from './consultas.js';
import { gerarInsights } from './insights.js';
import { importarPasta } from './importar.js';

const app = express();
app.use(express.json());
abrirBanco();

const tipoValido = (req, res, next) => (TIPOS[req.params.tipo] ? next() : res.status(404).json({ erro: 'Tipo desconhecido' }));

function lerFiltro(req) {
  if (!req.query.f) return {};
  try {
    return JSON.parse(req.query.f);
  } catch {
    return {};
  }
}

const rota = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (e) {
    console.error(e);
    res.status(500).json({ erro: e.message });
  }
};

app.get('/api/:tipo/meta', tipoValido, rota((req) => meta(req.params.tipo)));
app.get('/api/:tipo/resumo', tipoValido, rota((req) => resumo(req.params.tipo, lerFiltro(req))));
app.get('/api/:tipo/insights', tipoValido, rota((req) => gerarInsights(req.params.tipo, lerFiltro(req))));
app.get(
  '/api/:tipo/linhas',
  tipoValido,
  rota((req) => linhas(req.params.tipo, lerFiltro(req), req.query))
);
app.get('/api/:tipo/csv', tipoValido, (req, res) => {
  const nome = `${req.params.tipo}-${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${nome}"`);
  for (const pedaco of linhasCsv(req.params.tipo, lerFiltro(req))) res.write(pedaco);
  res.end();
});

// ---------- importação ----------
let importando = null;
app.post(
  '/api/importar',
  rota(async (req) => {
    if (importando) return { emAndamento: true };
    importando = importarPasta({ origem: 'botão no app', forcar: !!req.body?.forcar, log: (m) => console.log(m) });
    try {
      return await importando;
    } finally {
      importando = null;
    }
  })
);
app.get(
  '/api/importacoes',
  rota(() => {
    const db = abrirBanco();
    return {
      pastaOrigem: config.pastaOrigem,
      emAndamento: !!importando,
      importacoes: db
        .prepare('SELECT * FROM importacoes ORDER BY id DESC LIMIT 50')
        .all()
        .map((r) => ({ ...r, detalhes: r.detalhes ? JSON.parse(r.detalhes) : [] })),
      arquivos: db.prepare('SELECT * FROM arquivos ORDER BY nome').all(),
    };
  })
);

// ---------- telas ----------
const dist = path.join(RAIZ, 'web', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  app.get('/', (req, res) => res.send('Telas não compiladas. Rode "npm run build" (o Iniciar.bat faz isso automaticamente).'));
}

const servidor = app.listen(config.porta, '127.0.0.1', () => {
  console.log(`\n  Gestão de Marcas rodando em http://localhost:${config.porta}`);
  console.log(`  Banco: ${config.arquivoBanco}`);
  console.log(`  Pasta de origem: ${config.pastaOrigem}\n  (feche esta janela para encerrar)\n`);
});

servidor.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.log(`\n  O app já está aberto em http://localhost:${config.porta} (porta em uso).\n`);
    process.exit(0);
  }
  throw e;
});
