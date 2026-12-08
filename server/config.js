import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function lerJson(arquivo) {
  const p = path.join(RAIZ, arquivo);
  if (!fs.existsSync(p)) return {};
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

// config.json vem com o app; config.local.json (opcional, fora do git) sobrescreve.
const cfg = { ...lerJson('config.json'), ...lerJson('config.local.json') };
if (process.env.GM_PASTA_ORIGEM) cfg.pastaOrigem = process.env.GM_PASTA_ORIGEM;
if (process.env.GM_BANCO) cfg.arquivoBanco = process.env.GM_BANCO;
if (process.env.GM_PORTA) cfg.porta = Number(process.env.GM_PORTA);

export const config = {
  pastaOrigem: cfg.pastaOrigem || 'C:\\Origem',
  porta: cfg.porta || 3000,
  arquivoBanco: path.resolve(RAIZ, cfg.arquivoBanco || 'dados/gestao.db'),
};
