import { defineConfig } from '@playwright/test';

/**
 * E2E conectado (N3): navegador real contra a pilha Supabase LOCAL (Auth, PostgREST, banco com o
 * esquema de produção e fixture fictícia), a Edge Function servida por Deno e as funções Netlify,
 * tudo atrás do servidor local de uma origem (`scripts/local/servidor-local.ts`), que assina o
 * rewrite como a CDN da Netlify. Separado da prova de celular (`playwright.config.ts`), que usa
 * dublês de API. Rode com `pnpm run e2e:conectado` (sobe o servidor e confere a pilha).
 */
export default defineConfig({
  testDir: './scripts/e2e-conectado',
  testMatch: '**/*.pw.ts',
  fullyParallel: false,
  workers: 1,
  outputDir: `${process.env.FFCM_TESTES_SAIDA ?? 'test-results/avulso'}/conectado`,
  reporter: [['list']],
  use: {
    baseURL: `https://localhost:${process.env.FFCM_SERVIDOR_LOCAL_PORTA ?? 55427}`,
    // O cache da casca offline não entra na prova de sessão.
    serviceWorkers: 'block',
    // Certificado autoassinado do servidor local (scripts/local/servidor-local.ts).
    ignoreHTTPSErrors: true,
  },
});
