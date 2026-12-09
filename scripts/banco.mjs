// Conexão com o Postgres (Supabase) para os comandos que rodam no seu PC.
// Usa SÓ a variável DATABASE_URL (usuário postgres, com permissão de escrita), lida do arquivo .env.
import fs from 'node:fs';
import pg from 'pg';

export function conectar() {
  const bruta = (process.env.DATABASE_URL || '').trim();
  if (!bruta || /USUARIO|SENHA|\[YOUR-PASSWORD\]/.test(bruta)) {
    console.error('\nFalta configurar DATABASE_URL no arquivo .env (veja o .env.example).\n');
    process.exit(1);
  }
  let url;
  try { url = new URL(bruta); } catch {
    console.error('\nDATABASE_URL no .env não é uma string de conexão válida (postgresql://...).\n');
    process.exit(1);
  }
  // O SSL é configurado abaixo; parâmetros sslmode/channel_binding da URL atrapalhariam.
  for (const p of ['sslmode', 'sslrootcert', 'channel_binding', 'uselibpqcompat']) url.searchParams.delete(p);
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  // Conexão sempre criptografada. Se DATABASE_CA apontar para o certificado do Supabase
  // (Project Settings > Database > SSL Configuration > Download certificate), o servidor também é verificado.
  const ca = process.env.DATABASE_CA && fs.existsSync(process.env.DATABASE_CA) ? fs.readFileSync(process.env.DATABASE_CA, 'utf8') : null;
  const ssl = local ? false : ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false };
  // Nunca imprimimos a string de conexão: ela contém a senha.
  return new pg.Client({ connectionString: url.toString(), ssl });
}

/** Mostra só o servidor e o usuário (sem senha), para conferência. */
export function descreverConexao() {
  try {
    const u = new URL(process.env.DATABASE_URL);
    return `${decodeURIComponent(u.username)}@${u.hostname}${u.pathname}`;
  } catch {
    return '(string de conexão inválida)';
  }
}
