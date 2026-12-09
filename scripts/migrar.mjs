// Aplica as migrations (pasta migrations/) no banco, em ordem, uma única vez cada.
// Uso: npm run migrar   (precisa de DATABASE_URL no .env — usuário postgres do Supabase)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { conectar, descreverConexao } from './banco.mjs';

const pasta = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const db = conectar();

try {
  await db.connect();
  console.log(`Conectado em ${descreverConexao()}`);
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (nome text PRIMARY KEY, aplicada_em timestamptz NOT NULL DEFAULT now())`);
  const feitas = new Set((await db.query('SELECT nome FROM schema_migrations')).rows.map((r) => r.nome));
  const arquivos = fs.readdirSync(pasta).filter((f) => f.endsWith('.sql')).sort();
  let n = 0;
  for (const nome of arquivos) {
    if (feitas.has(nome)) continue;
    process.stdout.write(`Aplicando ${nome}… `);
    const sql = fs.readFileSync(path.join(pasta, nome), 'utf8');
    await db.query('BEGIN');
    try {
      await db.query(sql);
      await db.query('INSERT INTO schema_migrations (nome) VALUES ($1)', [nome]);
      await db.query('COMMIT');
      console.log('ok');
      n++;
    } catch (e) {
      await db.query('ROLLBACK');
      console.log('ERRO');
      throw e;
    }
  }
  console.log(n ? `${n} migration(s) aplicada(s).` : 'Banco já está atualizado.');
} catch (e) {
  console.error(`\nFalhou: ${e.message}`);
  process.exitCode = 1;
} finally {
  await db.end().catch(() => {});
}
