// Usado pelo Agendador de Tarefas do Windows (Importar.bat) e pelo "npm run importar".
import fs from 'node:fs';
import path from 'node:path';
import { importarPasta } from './importar.js';
import { config } from './config.js';

const args = process.argv.slice(2);
const logArquivo = path.join(path.dirname(config.arquivoBanco), 'importacao.log');
fs.mkdirSync(path.dirname(logArquivo), { recursive: true });

const log = (m) => {
  const linha = `[${new Date().toLocaleString('pt-BR')}] ${m}`;
  console.log(linha);
  fs.appendFileSync(logArquivo, linha + '\n');
};

log(`Importação iniciada — pasta ${config.pastaOrigem}`);
const r = await importarPasta({
  origem: args.includes('--agendado') ? 'agendado' : 'manual',
  forcar: args.includes('--forcar'),
  log,
});
process.exitCode = r.status === 'ok' ? 0 : 1;
