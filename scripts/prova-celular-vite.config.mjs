import tailwind from '@tailwindcss/vite';

// Configuração usada apenas pela prova de conforto no celular (Playwright); não integra o
// build. Serve o repositório inteiro para que a página de bancada em `scripts/prova-celular/`
// monte o código real de `web/` com a folha de estilo real, sem cópia nem reimplementação.
// Porta própria (5174) para não disputar com o servidor local de feedback (5173);
// FFCM_PROVA_CELULAR_PORTA troca quando outro worktree da VM já usa a 5174.
//
// O plugin do Tailwind é o mesmo de `web/vite.config.ts`. Sem ele, `tema.css` chegava sem as
// utilitárias e as telas eram medidas só com o CSS legado: enquanto o acesso e a casca
// dependiam de `web/styles.css`, a falta passava despercebida (achado da fatia 10y).
export default {
  cacheDir: 'node_modules/.vite-prova-celular',
  publicDir: 'web/public',
  plugins: [tailwind()],
  server: {
    host: '127.0.0.1',
    port: Number(process.env.FFCM_PROVA_CELULAR_PORTA ?? 5174),
    strictPort: true,
  },
};
