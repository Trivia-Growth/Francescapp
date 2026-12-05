import { join, resolve } from 'node:path';
import { type Page, expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

/* V2 e V3 da revisão visual (`tasks.md`).
 * V2: a 1440 px, a lista de Equipe ficava presa a ~780 px (o limite de 78ch do conteúdo da
 * Administração) com ~350 px livres ao lado, e o e-mail quebrava no meio.
 * V3: o vazio de Acessos era uma linha de 13 px no status, e não o estado vazio das outras
 * telas. Capturas em `CAPTURAS_ADMINISTRACAO`, quando definido. */

const CAPTURAS = process.env.CAPTURAS_ADMINISTRACAO;
let servidor: ViteDevServer | undefined;
let origem: string;

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

test.beforeAll(async () => {
  servidor = await createServer({
    root: resolve('web'),
    configFile: resolve('web/vite.config.ts'),
    server: { host: '127.0.0.1', port: 0 },
  });
  await servidor.listen();
  const endereco = servidor.httpServer?.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Vite sem porta local.');
  origem = `http://127.0.0.1:${endereco.port}`;
});

test.afterAll(async () => {
  await servidor?.close();
});

async function abrir(pagina: Page, area: string) {
  await pagina.addInitScript((sessao) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessao);
  }, sessaoAdministrador.session_id);
  await pagina.route('**/*', (rota) => {
    const { origin, pathname } = new URL(rota.request().url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    if (pathname === '/api/acessos')
      return rota.fulfill({ json: envelope({ itens: [], proximo_cursor: null }) });
    const json = responder(rota.request().url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await pagina.goto(`${origem}/#administracao/${area}`);
  await expect(pagina.locator('#administracao-conteudo')).not.toHaveAttribute('aria-busy', 'true');
}

async function semRolagem(pagina: Page) {
  const medida = await pagina.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(medida[0], 'sem rolagem horizontal').toBe(medida[1]);
}

test('V2: Equipe ocupa a largura do conteúdo a 1440 px e o e-mail não quebra no meio', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrir(page, 'equipe');
  const conteudo = page.locator('#administracao-conteudo');
  const equipe = conteudo.locator('section').first();
  const email = equipe
    .getByText('coordenacao.ficticia@exemplo.test', { exact: true })
    .filter({ visible: true })
    .first();
  await expect(email).toBeVisible();
  if (CAPTURAS) await page.screenshot({ path: join(CAPTURAS, 'equipe-1440.png'), fullPage: true });
  const larguras = await equipe.evaluate((no) => ({
    secao: Math.round(no.getBoundingClientRect().width),
    conteudo: Math.round((no.parentElement as HTMLElement).getBoundingClientRect().width),
  }));
  expect(larguras.secao, 'a seção usa a largura do conteúdo').toBe(larguras.conteudo);
  // Com o índice administrativo ao lado (redesign 3.1) o painel útil a 1440 px tem ~880 px;
  // o defeito original era a seção presa a ~780 px dentro dele.
  expect(larguras.secao, 'não fica presa a ~780 px').toBeGreaterThan(840);
  const linhas = await email.evaluate((no) => {
    const faixa = document.createRange();
    faixa.selectNodeContents(no);
    return new Set([...faixa.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect(linhas, 'e-mail numa linha só').toBe(1);
  expect((await conferirAxe(page, 'Equipe · 1440 px')).toleradas).toEqual([]);
  for (const largura of [320, 390]) {
    await page.setViewportSize({ width: largura, height: 844 });
    await semRolagem(page);
    if (CAPTURAS && largura === 390)
      await page.screenshot({ path: join(CAPTURAS, 'equipe-390.png'), fullPage: true });
  }
});

// CI da main dd2095de: a 1440 → 320 px o índice ainda estava em `data-modo="amplo"` quando a
// largura foi medida (o ResizeObserver avisa depois do layout) e a página rolava de lado
// (scrollWidth 445). Força aqui o mesmo estado transitório, sem depender da corrida.
test('V2b: índice amplo atrasado não estoura a página a 320 e 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrir(page, 'equipe');
  await expect(page.locator('.administracao-indice')).toHaveAttribute('data-modo', 'amplo');
  for (const largura of [320, 390]) {
    await page.setViewportSize({ width: largura, height: 844 });
    await page.locator('.administracao-indice').evaluate((nav) => {
      (nav as HTMLElement).dataset.modo = 'amplo';
      const seletor = nav.querySelector('details');
      if (seletor) seletor.open = true;
    });
    await semRolagem(page);
    if (CAPTURAS)
      await page.screenshot({
        path: join(CAPTURAS, `equipe-amplo-atrasado-${largura}.png`),
        fullPage: true,
      });
  }
});

test('V3: Acessos sem nenhum acesso mostra o estado vazio das outras telas', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrir(page, 'acessos');
  const vazio = page.getByText('Nenhum acesso criado por esta administração ainda.', {
    exact: true,
  });
  await expect(vazio).toBeVisible();
  if (CAPTURAS) await page.screenshot({ path: join(CAPTURAS, 'acessos-390.png'), fullPage: true });
  // Mesmo componente das outras telas: título em corpo semibold de 15 px, bloco tracejado.
  await expect(vazio).toHaveCSS('font-size', '15px');
  await expect(vazio).toHaveCSS('font-weight', '600');
  await expect(vazio.locator('xpath=..')).toHaveCSS('border-top-style', 'dashed');
  await expect(page.locator('output[aria-live]').filter({ hasText: 'Nenhum acesso' })).toHaveCount(
    0,
  );
  for (const largura of [320, 1440]) {
    await page.setViewportSize({ width: largura, height: 900 });
    await semRolagem(page);
    expect((await conferirAxe(page, `Acessos vazio · ${largura} px`)).toleradas).toEqual([]);
    if (CAPTURAS && largura === 1440)
      await page.screenshot({ path: join(CAPTURAS, 'acessos-1440.png'), fullPage: true });
  }
});
