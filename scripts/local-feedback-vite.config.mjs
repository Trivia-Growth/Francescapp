// Configuração usada apenas no servidor local de feedback; não integra o build.
// Os plugins são os de `web/vite.config.ts`: sem o Tailwind, `demonstracao.css` chegaria
// crua ao navegador e a demonstração apareceria sem as utilitárias do Sistema.
import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';

export default {
  cacheDir: '../node_modules/.vite-local-feedback',
  plugins: [react(), tailwind()],
  optimizeDeps: { include: ['zod'] },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/local-feedback': 'http://127.0.0.1:4174',
    },
  },
};
