import { expect, type Page, test } from '@playwright/test';
import { criarErroPublicoSemCampos } from '../../packages/contracts/src/erros.js';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { sessaoAdministrador } from '../../web/fixtures/sessao.js';

/* Leituras antecipadas da recarga (`anteciparAbertura` em web/main.ts; item 2 do plano de
 * otimização de 03/12/2026). Na recarga de uma aba que já confirmou a sessão da equipe, a
 * primeira página da carteira sai junto com `/api/sessao`. O que se prova aqui, no Chromium
 * real com a API dublê:
 * - positivo: a lista sai antes de a sessão responder e aparece depois dela;
 * - sessão expirada (401): a lista antecipada chega com dados, mas nada é pintado, a aba volta
 *   ao acesso e esquece o perfil guardado;
 * - outra conta na mesma aba: a sessão confirmada não é a do pedido, e nada da antecipada
 *   chega à tela;
 * - Família (modo `interno`, achado do #150): nenhuma rota da equipe sai antes nem depois. */

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

const NOME = 'Ângela Souza Ficcional';
const SID = sessaoAdministrador.session_id;
const ESPERA_SESSAO_MS = 400;

async function recarregarComo(page: Page, modo: 'tecnica' | 'interno' | 'google', perfil: string) {
  await page.addInitScript(
    ({ sid, modo, perfil }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(`fluxo-${modo === 'tecnica' ? 'tecnico' : modo}`, 'A'.repeat(22));
      sessionStorage.setItem(`sessao-${modo}`, sid);
      sessionStorage.setItem('perfil-sessao', `${sid}|${perfil}`);
    },
    { sid: SID, modo, perfil },
  );
}

/** Intercepta a API: `/api/sessao` responde `sessao` depois de `ESPERA_SESSAO_MS`; o resto
 *  responde na hora com as fixtures. Devolve os pedidos, com o instante relativo à sessão. */
async function interceptar(
  page: Page,
  sessao: { status: number; json: unknown },
  segurarSessao?: Promise<void>,
) {
  const pedidos: { caminho: string; antesDaSessao: boolean }[] = [];
  let sessaoRespondida = false;
  await page.route('**/api/**', async (rota) => {
    const url = new URL(rota.request().url());
    pedidos.push({ caminho: url.pathname + url.search, antesDaSessao: !sessaoRespondida });
    if (url.pathname === '/api/sessao') {
      await (segurarSessao ?? new Promise((resolver) => setTimeout(resolver, ESPERA_SESSAO_MS)));
      sessaoRespondida = true;
      return rota.fulfill(sessao);
    }
    const corpo = responder(url.href);
    return corpo
      ? rota.fulfill({ json: corpo })
      : rota.fulfill({ status: 404, json: criarErroPublicoSemCampos('nao_encontrado', id(99, 9)) });
  });
  return pedidos;
}

/** O servidor compartilhado da prova serve o HTML sem a entrada antecipada do config web.
 * Insere a mesma entrada real depois da CSP, como web/vite.config.ts, só nestes cenários. */
async function servirComAberturaAntecipada(page: Page) {
  await page.route('**/web/index.html', async (rota) => {
    const resposta = await rota.fetch({ maxRedirects: 0 });
    const html = await resposta.text();
    const csp = /<meta http-equiv="Content-Security-Policy"[^>]*>/;
    expect(html).toMatch(csp);
    await rota.fulfill({
      response: resposta,
      body: html.replace(
        csp,
        (meta) =>
          `${meta}<script type="module" blocking="render" crossorigin src="/web/abertura.ts"></script>`,
      ),
    });
  });
}

for (const [tela, width, height] of [
  ['celular', 390, 844],
  ['desktop', 1440, 900],
] as const) {
  test(`#51 · ${tela}: primeira pintura neutra antes do pacote e da sessão`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await recarregarComo(page, 'tecnica', 'administrador');
    await servirComAberturaAntecipada(page);
    const pacote = Promise.withResolvers<void>();
    const sessao = Promise.withResolvers<void>();
    await page.route('**/web/main.ts', async (rota) => {
      await pacote.promise;
      await rota.continue();
    });
    const pedidos = await interceptar(
      page,
      { status: 200, json: responder('/api/sessao') },
      sessao.promise,
    );
    const forma = page.locator('#abertura-esqueleto');
    try {
      await page.goto('/web/index.html#carteira', { waitUntil: 'commit' });
      await expect(forma).toBeVisible({ timeout: 15_000 });
      const progresso = page.locator('#progresso-acesso');
      await expect(progresso).toHaveText('Verificando seu acesso…');
      await expect(progresso).toHaveAttribute('role', 'status');
      await expect(progresso).toHaveCSS('width', '1px');
      await expect(page.locator('[aria-busy="true"] #progresso-acesso')).toHaveCount(0);
      await expect(page.locator('#conteudo')).toHaveAttribute('aria-busy', 'true');
      await expect
        .poll(() => pedidos.filter(({ caminho }) => caminho === '/api/sessao').length)
        .toBe(1);
      await expect(page.locator('#login-view')).toBeHidden();
      await expect(page.locator('#topo-acesso')).toBeHidden();
      await expect(page.locator('#patients-view')).toBeHidden();
      await expect(page.locator('#session-role')).toBeHidden();
      await expect(page.getByText(NOME)).toHaveCount(0);
      await expect
        .poll(() => page.evaluate(() => performance.getEntriesByName('first-paint').length))
        .toBe(1);
      await testInfo.attach('abertura-pendente', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      });
    } finally {
      pacote.resolve();
      sessao.resolve();
    }
    await expect(page.getByText(NOME).first()).toBeVisible({ timeout: 15_000 });
    await expect(forma).toBeHidden();
    await expect(page.locator('#progresso-acesso')).toBeEmpty();
    await expect(page.locator('#login-view')).toBeHidden();
    expect(pedidos.filter(({ caminho }) => caminho === '/api/sessao')).toHaveLength(1);
    await testInfo.attach('medida-da-abertura', {
      body: JSON.stringify(
        await page.evaluate(() => ({
          primeiraPinturaMs: performance.getEntriesByName('first-paint')[0]?.startTime,
          respostaDaSessaoMs: (
            performance.getEntriesByName(new URL('/api/sessao', location.origin).href)[0] as
              | PerformanceResourceTiming
              | undefined
          )?.responseEnd,
          carteiraObservadaMs: performance.now(),
        })),
      ),
      contentType: 'application/json',
    });
  });

  test(`#51 · ${tela}: sem sessão a entrada aparece sem consulta`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await servirComAberturaAntecipada(page);
    const pedidos = await interceptar(page, { status: 200, json: responder('/api/sessao') });
    // Aguarda também a montagem do módulo para pegar chamadas tardias, além da antecipada.
    await page.goto('/web/index.html', { waitUntil: 'load' });
    await expect(page.locator('#login-view')).toBeVisible();
    await expect(page.locator('#abertura-esqueleto')).toBeHidden();
    await expect(page.locator('#progresso-acesso')).toBeEmpty();
    await expect(page.locator('#patients-view')).toBeHidden();
    expect(pedidos.filter(({ caminho }) => caminho === '/api/sessao')).toHaveLength(0);
  });
}

test('a carteira sai junto com a sessão e só aparece depois dela', async ({ page }) => {
  await recarregarComo(page, 'tecnica', 'administrador');
  const pedidos = await interceptar(page, { status: 200, json: responder('/api/sessao') });
  await page.goto('/web/index.html#carteira');
  await expect(page.getByText(NOME).first()).toBeVisible();
  expect(pedidos.find((p) => p.caminho === '/api/pacientes?limite=25')?.antesDaSessao).toBe(true);
  // Adotada, não repetida: uma página só.
  expect(pedidos.filter((p) => p.caminho === '/api/pacientes?limite=25')).toHaveLength(1);
});

test('sessão expirada: a antecipada é descartada e nada é pintado', async ({ page }) => {
  await recarregarComo(page, 'tecnica', 'administrador');
  const pedidos = await interceptar(page, {
    status: 401,
    json: criarErroPublicoSemCampos('nao_autenticado', id(99, 1)),
  });
  await page.goto('/web/index.html#carteira');
  await expect(page.locator('#login-view')).toBeVisible();
  // O dublê respondeu a lista com dados: a recusa é do cliente, que não a entregou.
  expect(pedidos.find((p) => p.caminho === '/api/pacientes?limite=25')?.antesDaSessao).toBe(true);
  await page.waitForTimeout(300);
  await expect(page.getByText(NOME)).toHaveCount(0);
  await expect(page.locator('#patients-view')).toBeHidden();
  expect(await page.evaluate(() => sessionStorage.getItem('perfil-sessao'))).toBeNull();
});

test('outra conta na mesma aba: a antecipada não chega à tela', async ({ page }) => {
  await recarregarComo(page, 'tecnica', 'administrador');
  const outra = {
    ...sessaoAdministrador,
    session_id: id(98, 1),
    usuario: { ...sessaoAdministrador.usuario, id: id(98, 2) },
  };
  const pedidos = await interceptar(page, { status: 200, json: envelope(outra) });
  await page.goto('/web/index.html#carteira');
  await expect(page.locator('#login-view')).toBeVisible();
  expect(pedidos.find((p) => p.caminho === '/api/pacientes?limite=25')?.antesDaSessao).toBe(true);
  await page.waitForTimeout(300);
  await expect(page.getByText(NOME)).toHaveCount(0);
});

test('Família pelo modo interno: nenhuma rota da equipe sai na recarga', async ({ page }) => {
  await recarregarComo(page, 'interno', 'familia');
  const familia = {
    ...sessaoAdministrador,
    usuario: { ...sessaoAdministrador.usuario, perfil: 'familia' },
    capacidades: [],
  };
  const pedidos = await interceptar(page, { status: 200, json: envelope(familia) });
  await page.goto('/web/index.html#carteira');
  await page.waitForTimeout(ESPERA_SESSAO_MS + 500);
  const daEquipe = pedidos.filter(
    (p) =>
      p.caminho.startsWith('/api/pacientes') ||
      p.caminho.startsWith('/api/admin/') ||
      p.caminho.startsWith('/api/avisos'),
  );
  expect(daEquipe).toEqual([]);
  expect(pedidos.filter((p) => p.antesDaSessao).map((p) => p.caminho)).toEqual(['/api/sessao']);
  // A carteira da Família é a dela, pedida depois da confirmação.
  await expect.poll(() => pedidos.some((p) => p.caminho.startsWith('/api/familiar/'))).toBe(true);
});

test('Família em Seu dia: só a carteira familiar sai após a confirmação da sessão', async ({
  page,
}) => {
  await recarregarComo(page, 'interno', 'familia');
  const familia = {
    ...sessaoAdministrador,
    usuario: { ...sessaoAdministrador.usuario, perfil: 'familia' },
    capacidades: [],
  };
  const pedidos = await interceptar(page, { status: 200, json: envelope(familia) });
  await page.goto('/web/index.html#home');
  await expect.poll(() => pedidos.some((p) => p.caminho.startsWith('/api/familiar/'))).toBe(true);
  expect(pedidos.filter((p) => p.antesDaSessao).map((p) => p.caminho)).toEqual(['/api/sessao']);
  expect(
    pedidos.filter(({ caminho }) => /^\/api\/(pacientes|avisos)([/?]|$)/.test(caminho)),
  ).toEqual([]);
});

/* Revisão independente do #189 (achado 1): no modo Google, outra aba pode ter trocado o cookie.
 * A sessão confirmada é outra, válida; a antecipada da sessão guardada não é adotada (seria
 * recusada e derrubaria o acesso) e a tela lê de novo com a sessão confirmada. */
test('Google com o cookie trocado noutra aba: abre com a sessão nova, sem adotar a antiga', async ({
  page,
}) => {
  await recarregarComo(page, 'google', 'administrador');
  const nova = { ...sessaoAdministrador, session_id: id(98, 1) };
  const pedidos = await interceptar(page, { status: 200, json: envelope(nova) });
  await page.goto('/web/index.html#carteira');
  await expect(page.getByText(NOME).first()).toBeVisible();
  await expect(page.locator('#login-view')).toBeHidden();
  const listas = pedidos.filter((p) => p.caminho === '/api/pacientes?limite=25');
  expect(listas.map((p) => p.antesDaSessao)).toEqual([true, false]);
});
