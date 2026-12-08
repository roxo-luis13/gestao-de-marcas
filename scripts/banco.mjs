// Conexão com o Postgres (Neon) para os comandos que rodam no seu PC.
// Usa SÓ a variável DATABASE_URL (usuário com permissão de escrita), lida do arquivo .env.
import pg from 'pg';

export function conectar() {
  const url = process.env.DATABASE_URL;
  if (!url || url.includes('USUARIO') || url.includes('SENHA')) {
    console.error('\nFalta configurar DATABASE_URL no arquivo .env (veja o .env.example).\n');
    process.exit(1);
  }
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  // Nunca imprimimos a string de conexão: ela contém a senha.
  return new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: true } });
}

/** Mostra só o servidor e o usuário (sem senha), para conferência. */
export function descreverConexao() {
  try {
    const u = new URL(process.env.DATABASE_URL);
    return `${u.username}@${u.hostname}${u.pathname}`;
  } catch {
    return '(string de conexão inválida)';
  }
}
