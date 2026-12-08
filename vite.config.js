import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// A string de conexão SOMENTE LEITURA é embutida no site na hora do build
// (vem do .env local ou do segredo DATABASE_URL_READONLY do GitHub Actions).
// A DATABASE_URL (escrita) NUNCA entra no site: só os scripts de importação a usam.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const leitura = (env.DATABASE_URL_READONLY || '').trim();

  if (leitura) {
    let usuario = '';
    try { usuario = decodeURIComponent(new URL(leitura).username); } catch {
      throw new Error('DATABASE_URL_READONLY não é uma URL postgresql:// válida.');
    }
    if (!usuario || usuario === 'neondb_owner' || (env.DATABASE_URL && leitura === env.DATABASE_URL.trim())) {
      throw new Error('DATABASE_URL_READONLY deve usar o usuário "leitura", nunca o dono do banco.');
    }
    if (/USUARIO|SENHA/.test(leitura)) {
      throw new Error('DATABASE_URL_READONLY ainda tem os valores de exemplo do .env.example.');
    }
  }

  return {
    root: 'web',
    base: './', // funciona no GitHub Pages (/gestao-de-marcas/) e localmente
    plugins: [react()],
    worker: { format: 'es' },
    define: {
      __DATABASE_URL_READONLY__: JSON.stringify(leitura),
      // Só para testes locais (servidor que imita o Neon). Vazio em produção.
      __NEON_FETCH_ENDPOINT__: JSON.stringify(env.NEON_FETCH_ENDPOINT || ''),
    },
    build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  };
});
