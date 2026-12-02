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

test('agenda Google pelo simulador: consentimento, troca, id_token e conexão gravada, só pelo stub', async ({
  context,
  page,
}) => {
  test.skip(!stubUrl, 'modo sem simulador (FFCM_INTEGRACOES_STUB=0): roda a contraprova');
  await conectarPeloSimulador(context, page);
  // O callback trocou o código (PKCE), validou o id_token pelo JWKS do stub e gravou a credencial
  // no Vault (exige 20261202150000, aplicada pela pilha como migration pendente).
  await expect(page).toHaveURL(/\/\?agenda=conectada$/);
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

const semSelectId = process.env.FFCM_E2E_AGENDA_SEM_SELECT_ID === '1';

/** GET/POST autenticados na mesma origem, como a casca faz (x-sessao e x-fluxo). */
const chamarAgenda = (pedido: { caminho: string; sessaoId: string; corpo?: unknown }) =>
  fetch(pedido.caminho, {
    method: pedido.corpo === undefined ? 'GET' : 'POST',
    headers: {
      'x-sessao': pedido.sessaoId,
      'x-fluxo': 'E2eConectadoAgendaLoca',
      ...(pedido.corpo === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(pedido.corpo === undefined ? {} : { body: JSON.stringify(pedido.corpo) }),
  }).then(async (r) => ({ status: r.status, corpo: await r.json().catch(() => null) }));

test('agenda Google: reconectar e desconectar apagam o segredo anterior do Vault', async ({
  context,
  page,
}) => {
  test.skip(!stubUrl, 'modo sem simulador (FFCM_INTEGRACOES_STUB=0): roda a contraprova');
  // Contraprova (FFCM_E2E_AGENDA_SEM_SELECT_ID=1, pnpm run e2e:conectado revoga o grant): sem
  // SELECT (id) em vault.secrets, o DELETE do segredo anterior é recusado e a reconexão falha.
  test.fail(semSelectId, 'sem select (id) em vault.secrets a reconexão falha');
  await conectarPeloSimulador(context, page);
  await expect(page).toHaveURL(/\/\?agenda=conectada$/);
  await conectarPeloSimulador(context, page);
  await expect(page).toHaveURL(/\/\?agenda=conectada$/);

  const conexao = await page.evaluate(chamarAgenda, {
    caminho: '/api/agenda/google/conexao',
    sessaoId: sessao(pessoa),
  });
  expect(conexao.status).toBe(200);
  expect(conexao.corpo?.estado).toBe('conectado');
  const desconexao = await page.evaluate(chamarAgenda, {
    caminho: '/api/agenda/google/desconectar',
    sessaoId: sessao(pessoa),
    corpo: {
      operacao_id: conexao.corpo.operacao_id,
      versao: conexao.corpo.versao,
      autorizacao: conexao.corpo.autorizacao,
    },
  });
  expect(desconexao.status).toBe(200);
  expect(desconexao.corpo?.estado).toBe('desconectado');
  const depois = await page.evaluate(chamarAgenda, {
    caminho: '/api/agenda/google/conexao',
    sessaoId: sessao(pessoa),
  });
  expect(depois.corpo?.estado).toBe('desconectado');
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
