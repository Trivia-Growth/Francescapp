/**
 * Agenda Google de ponta a ponta contra o SIMULADOR (scripts/local/stub-integracoes.ts):
 * `conectar` devolve a URL de consentimento, o navegador vai ao "Google" do stub, volta ao
 * `callback`, o servidor troca o código (PKCE), valida o id_token pelo JWKS do stub e grava a
 * conexão. Nenhuma chamada sai da máquina: as URLs vêm de integracao-url.ts.
 *
 * Dois modos, cada um com a sua prova (pnpm run e2e:conectado):
 * - com o stub (padrão): o fluxo completo;
 * - FFCM_INTEGRACOES_STUB=0 (contraprova): sem simulador, `conectar` falha fechado (503) porque
 *   a integração é recusada antes do fetch.
 */
import { type BrowserContext, expect, test } from '@playwright/test';
import { cookiesDaSessao, jwtDaPessoa } from '../paridade-edge/sessao-ficticia.ts';
import { sessao } from '../paridade-edge/tipos.ts';

const supabaseUrl = process.env.FFCM_SUPABASE_URL ?? '';
const anon = process.env.FFCM_SUPABASE_ANON_KEY ?? '';
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET ?? '';
const stubUrl = process.env.FFCM_INTEGRACOES_STUB_URL;
const fluxo = 'E2eConectadoAgendaLoca';
// Pessoa 2 da fixture da sessão (profissional); o stub devolve a identidade Google dela.
const pessoa = 2;

async function entrarComo(context: BrowserContext, n: number) {
  const token = jwtDaPessoa(supabaseUrl, segredoJwt, n);
  const cookies = await cookiesDaSessao(supabaseUrl, anon, token, { fluxo });
  await context.addCookies(
    [...cookies].map(([name, value]) => ({ name, value, domain: 'localhost', path: '/' })),
  );
  await context.addInitScript((f) => {
    sessionStorage.setItem('modo-acesso', 'google');
    sessionStorage.setItem('fluxo-google', f);
  }, fluxo);
}

const conectar = (sessaoId: string) =>
  fetch('/api/agenda/google/conectar', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-sessao': sessaoId,
      'x-fluxo': 'E2eConectadoAgendaLoca',
    },
  }).then(async (r) => ({ status: r.status, corpo: await r.json().catch(() => null) }));

/** Conectar e consentir no "Google" do stub; devolve a página no destino final do callback. */
async function conectarPeloSimulador(
  context: BrowserContext,
  page: import('@playwright/test').Page,
) {
  await entrarComo(context, pessoa);
  await page.goto('/');
  await fetch(`${stubUrl}/__chamadas`, { method: 'DELETE' });
  const resposta = await page.evaluate(conectar, sessao(pessoa));
  expect(resposta.status).toBe(200);
  expect(String(resposta.corpo?.url)).toMatch(
    new RegExp(`^${stubUrl}/google-contas/o/oauth2/v2/auth\\?`),
  );
  await page.goto(resposta.corpo.url);
  await page.waitForLoadState('load');
}

test('agenda Google pelo simulador: consentimento, troca do código e id_token só pelo stub', async ({
  context,
  page,
}) => {
  test.skip(!stubUrl, 'modo sem simulador (FFCM_INTEGRACOES_STUB=0): roda a contraprova');
  await conectarPeloSimulador(context, page);
  // O callback trocou o código (PKCE) e validou o id_token pelo JWKS do stub: nada saiu da máquina.
  const chamadas = (await (await fetch(`${stubUrl}/__chamadas`)).json()) as {
    metodo: string;
    caminho: string;
  }[];
  expect(chamadas.map((c) => `${c.metodo} ${c.caminho}`)).toEqual([
    'GET /google-contas/o/oauth2/v2/auth',
    'POST /google-oauth/token',
    'GET /google-apis/oauth2/v3/certs',
  ]);
});

test('agenda Google pelo simulador: a conexão é gravada e a casca volta conectada', async ({
  context,
  page,
}) => {
  test.skip(!stubUrl, 'modo sem simulador (FFCM_INTEGRACOES_STUB=0): roda a contraprova');
  // Dívida registrada (02/12/2026): identidade.agenda_google_vault chama
  // vault.create_secret(p_refresh, null, null, null), e o supabase_vault 0.3.2 (o de produção)
  // recusa description nula. Falha esperada: quando a migration corrigir, este teste passa a
  // reprovar por "passou inesperadamente" e a marcação sai.
  test.fail(true, 'agenda_google_vault grava o segredo com description nula');
  await conectarPeloSimulador(context, page);
  await expect(page).toHaveURL(/\/\?agenda=conectada$/);
});

test('contraprova: sem o simulador, conectar falha fechado antes de chamar o Google', async ({
  context,
  page,
}) => {
  test.skip(Boolean(stubUrl), 'modo com simulador: roda o fluxo completo');
  await entrarComo(context, pessoa);
  await page.goto('/');
  const resposta = await page.evaluate(conectar, sessao(pessoa));
  expect(resposta.status).toBe(503);
});
