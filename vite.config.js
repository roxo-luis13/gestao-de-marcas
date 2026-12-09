import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// O site acessa o banco pela API do Supabase com a chave PUBLISHABLE (pública, só leitura).
// URL e chave vêm do .env local ou dos segredos SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY do GitHub Actions.
// A DATABASE_URL (senha do banco, escrita) NUNCA entra no site: só os scripts de importação a usam.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const url = (env.SUPABASE_URL || '').trim();
  const chave = (env.SUPABASE_PUBLISHABLE_KEY || '').trim();

  if (chave) {
    if (/^sb_secret_/i.test(chave)) throw new Error('SUPABASE_PUBLISHABLE_KEY recebeu a chave SECRETA. Use a chave sb_publishable_...');
    if (chave.split('.').length === 3) {
      let papel = '';
      try { papel = JSON.parse(Buffer.from(chave.split('.')[1], 'base64url').toString()).role; } catch { /* não é JWT */ }
      if (papel && papel !== 'anon') throw new Error(`SUPABASE_PUBLISHABLE_KEY é uma chave "${papel}". Use a chave publishable (ou anon).`);
    }
    if (/postgres(ql)?:\/\//i.test(chave)) throw new Error('SUPABASE_PUBLISHABLE_KEY recebeu uma string de conexão. Use a chave sb_publishable_...');
  }
  if (url && !/^https?:\/\//.test(url)) throw new Error('SUPABASE_URL deve ser https://xxxx.supabase.co');

  return {
    root: 'web',
    base: './', // funciona no GitHub Pages (/gestao-de-marcas/) e localmente
    plugins: [react()],
    worker: { format: 'es' },
    define: {
      __SUPABASE_URL__: JSON.stringify(url),
      __SUPABASE_KEY__: JSON.stringify(chave),
    },
    build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  };
});
