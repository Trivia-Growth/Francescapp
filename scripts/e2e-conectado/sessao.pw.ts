/**
 * Sessão de ponta a ponta na pilha local (lote da sessão, fixture `scripts/paridade-edge/sessao.sql`):
 * pessoas 1 (administrador) e 2 (profissional) vigentes; 3 sem concessão; 4 com sessão encerrada;
 * 5 inativa. Todas fictícias. O navegador fica no estado de quem voltou do Google: modo `google`,
 * fluxo de 22 caracteres e o cookie `ffcm-auth-<fluxo>` gravado pelo próprio `@supabase/ssr`.
 * Roda contra o destino da tabela de encaminhamento e, com FFCM_LOCAL_EDGE=/api/sessao no
 * servidor local, contra a Edge Function: os mesmos fluxos provam os dois lados.
 */
import { type BrowserContext, expect, test } from '@playwright/test';
import { cookiesDaSessao, jwtDaPessoa } from '../paridade-edge/sessao-ficticia.ts';

const supabaseUrl = process.env.FFCM_SUPABASE_URL ?? '';
const anon = process.env.FFCM_SUPABASE_ANON_KEY ?? '';
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET ?? '';
const edgeBase = process.env.FFCM_PROVA_EDGE_BASE ?? 'http://127.0.0.1:55426';
const fluxo = 'E2eConectadoFluxoLocal';

test.beforeAll(() => {
  expect(supabaseUrl, 'rode com o ambiente da pilha local').toMatch(
    /^http:\/\/(127\.0\.0\.1|localhost):/,
  );
  expect(fluxo).toMatch(/^[A-Za-z0-9_-]{22}$/);
});

async function entrarComo(context: BrowserContext, n: number, opcoes: { segredo?: string } = {}) {
  const token = jwtDaPessoa(supabaseUrl, segredoJwt, n, opcoes);
  const cookies = await cookiesDaSessao(supabaseUrl, anon, token, { fluxo });
  await context.addCookies(
    [...cookies].map(([name, value]) => ({ name, value, domain: 'localhost', path: '/' })),
  );
  await context.addInitScript((f) => {
    sessionStorage.setItem('modo-acesso', 'google');
    sessionStorage.setItem('fluxo-google', f);
  }, fluxo);
}

const telaDeAcesso = (page: import('@playwright/test').Page) =>
  expect(page.getByRole('button', { name: /Entrar com Google/ })).toBeVisible();

test('administrador vigente entra', async ({ context, page }) => {
  await entrarComo(context, 1);
  const sessao = page.waitForResponse((r) => r.url().endsWith('/api/sessao'));
  await page.goto('/');
  expect((await sessao).status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1, name: 'Seu dia', exact: true })).toBeVisible();
});

test('profissional vigente entra', async ({ context, page }) => {
  await entrarComo(context, 2);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Seu dia', exact: true })).toBeVisible();
});

for (const [nome, n] of [
  ['sem concessão de equipe', 3],
  ['com a sessão encerrada no banco', 4],
  ['com o usuário inativo', 5],
] as const) {
  test(`negativo: pessoa ${nome} não entra`, async ({ context, page }) => {
    await entrarComo(context, n);
    const sessao = page.waitForResponse((r) => r.url().endsWith('/api/sessao'));
    await page.goto('/');
    expect((await sessao).status()).toBe(401);
    await telaDeAcesso(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Seu dia', exact: true })).toHaveCount(
      0,
    );
  });
}

test('negativo: JWT assinado por outro emissor não entra', async ({ context, page }) => {
  await entrarComo(context, 1, { segredo: 'segredo-ficticio-de-outro-emissor-32c' });
  await page.goto('/');
  await telaDeAcesso(page);
});

test('negativo: Edge Function chamada direto, sem a assinatura da CDN, responde 404', async ({
  request,
}) => {
  const token = jwtDaPessoa(supabaseUrl, segredoJwt, 1);
  const cookies = await cookiesDaSessao(supabaseUrl, anon, token, { fluxo });
  const resposta = await request.get(`${edgeBase}/auth/api/sessao`, {
    headers: {
      cookie: [...cookies].map(([n, v]) => `${n}=${v}`).join('; '),
      'x-fluxo': fluxo,
    },
  });
  expect(resposta.status()).toBe(404);
});
