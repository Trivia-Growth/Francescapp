import { expect, test } from '@playwright/test';
import ambientes from '../../config/ambientes.json' with { type: 'json' };
import { responder } from '../../web/fixtures/despachante.js';
import { conferirAxe } from './axe.js';

/* Prova da fatia 10y (limpeza final, 2c): a tela de acesso, a saída, o aviso sem JavaScript,
 * o skip-link e o estado de rede deixam `web/styles.css` e `web/estilos/ui.css` e passam a
 * utilitárias e primitivas. O que se vê é medido pelo comparador de estilo computado; aqui
 * ficam o comportamento e a acessibilidade dessas peças no Chromium real. A API é dublê:
 * sem sessão, todo `/api/` responde 401, como na casca de `conforto-celular.pw.ts`. */

test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (rota) =>
    rota.fulfill({ status: 401, json: { codigo: 'nao_autenticado' } }),
  );
});

for (const [largura, altura] of [
  [320, 568],
  [390, 700],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1440, 900],
] as const) {
  test(`acesso a ${largura} × ${altura} ocupa uma tela e passa no axe`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: altura });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/web/index.html');
    await expect(page.locator('#login-view')).toBeVisible();
    const cartao = page.locator('.acesso-cartao');
    await expect(cartao).toHaveCSS('animation-name', 'none');
    const entrada = page.getByRole('button', { name: 'Entrar com Google da organização' });
    await expect(entrada).toHaveCSS('border-top-left-radius', '8px');
    const alturaMinima = await page.evaluate(() =>
      matchMedia('(min-width: 64rem) and (pointer: fine)').matches ? 38 : 44,
    );
    expect(
      await entrada.evaluate((no) => no.getBoundingClientRect().height),
    ).toBeGreaterThanOrEqual(alturaMinima);
    const medida = await page.evaluate(() => ({
      conteudo: document.documentElement.scrollWidth,
      janela: document.documentElement.clientWidth,
      altura: document.documentElement.scrollHeight,
    }));
    expect(medida.conteudo, 'sem rolagem horizontal').toBe(medida.janela);
    expect(medida.altura, 'sem rolagem do documento').toBe(altura);
    expect(await cartao.evaluate((no) => no.scrollHeight)).toBe(
      await cartao.evaluate((no) => no.clientHeight),
    );
    await expect(entrada).toBeInViewport({ ratio: 1 });
    expect((await conferirAxe(page, `Acesso · ${largura} × ${altura}`)).toleradas).toEqual([]);
    await expect(page.locator('#login-title')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(entrada).toBeFocused();
    await expect(entrada).toHaveCSS('outline-style', 'solid');
    expect(await entrada.evaluate((no) => no.matches(':focus-visible'))).toBe(true);
  });
}

test('acesso técnico aberto conserva o envio e o feedback em celular baixo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/web/index.html');
  const formulario = page.locator('#login-form');
  await expect(page.locator('#login-title')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#google-login-submit')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#acesso-interno > summary')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#acesso-tecnico > summary')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(formulario.getByLabel('E-mail', { exact: true })).toBeFocused();
  await page.keyboard.type('equipe@example.test');
  await page.keyboard.press('Tab');
  await expect(formulario.getByLabel('Senha', { exact: true })).toBeFocused();
  await page.keyboard.type('senha-ficticia');
  await page.keyboard.press('Tab');
  await expect(page.locator('#toggle-password')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#login-submit')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#login-feedback')).toContainText('Entrada não autorizada');
  await expect(page.locator('#login-feedback')).toBeInViewport({ ratio: 0.95 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(700);
});

test('Google aquece o DNS na intenção, preserva o fluxo e mede o retorno autorizado', async ({
  page,
}) => {
  await page.route('**/api/**', (rota) => {
    const dados = responder(rota.request().url());
    return dados ? rota.fulfill({ json: dados }) : rota.fulfill({ status: 503 });
  });
  await page.route('**/api/auth/google', async (rota) => {
    const fluxo = new URLSearchParams(rota.request().postData() ?? '').get('fluxo');
    expect(rota.request().method()).toBe('POST');
    expect(fluxo).toMatch(/^[A-Za-z0-9_-]{22}$/);
    return rota.fulfill({
      status: 303,
      headers: { location: `/web/index.html?fluxo=${fluxo}` },
    });
  });
  let liberarSessao!: () => void;
  const sessaoPendente = new Promise<void>((resolver) => {
    liberarSessao = resolver;
  });
  await page.route('**/api/sessao', async (rota) => {
    await sessaoPendente;
    return rota.fulfill({ json: responder('/api/sessao') });
  });

  await page.goto('/web/index.html');
  const dica = page.locator('link[rel="dns-prefetch"]#dns-login-google');
  expect(await dica.count()).toBe(0);
  const botao = page.getByRole('button', { name: 'Entrar com Google da organização' });
  await botao.focus();
  await expect(dica).toHaveAttribute('href', `https://${ambientes.supabase.ref}.supabase.co`);
  await botao.hover();
  await expect(dica).toHaveCount(1);
  await page.evaluate(() => {
    document.getElementById('google-login-form')?.addEventListener(
      'submit',
      () => {
        const inicio = performance
          .getEntriesByType('mark')
          .filter(({ name }) => name.startsWith('ffcm:google:'))
          .map(({ name }) => name);
        sessionStorage.setItem('teste:marcas-antes-do-redirect', JSON.stringify(inicio));
      },
      { once: true },
    );
  });
  await botao.click();
  const forma = page.locator('#abertura-esqueleto');
  const conteudo = page.locator('#conteudo');
  const progresso = page.locator('#progresso-acesso');
  await expect(forma).toBeVisible();
  await expect(conteudo).toHaveAttribute('aria-busy', 'true');
  await expect(progresso).toHaveText('Verificando seu acesso…');
  await expect(progresso).toHaveAttribute('role', 'status');
  await expect(progresso).toHaveCSS('width', '1px');
  await expect(page.locator('[aria-busy="true"] #progresso-acesso')).toHaveCount(0);
  await expect(page.locator('#revalidacao-status')).toBeHidden();
  await expect(page.locator('#login-view')).toBeHidden();
  await expect(page.locator('#patients-view')).toBeHidden();
  expect(await page.evaluate(() => sessionStorage.getItem('teste:marcas-antes-do-redirect'))).toBe(
    JSON.stringify(['ffcm:google:clique', 'ffcm:google:oauth-inicio']),
  );
  const marcasDoRetorno = () =>
    page.evaluate(() =>
      (performance.getEntriesByType('mark') as PerformanceMark[])
        .filter(({ name }) => name.startsWith('ffcm:google:'))
        .map(({ name, detail }) => ({ name, detail })),
    );
  await expect
    .poll(async () => (await marcasDoRetorno()).map(({ name }) => name))
    .toEqual(['ffcm:google:callback-retorno']);
  liberarSessao();
  await expect(page.locator('#patients-view')).toBeVisible();
  await expect(forma).toBeHidden();
  await expect(page.locator('#conteudo[aria-busy]')).toHaveCount(0);
  await expect(progresso).toBeEmpty();
  const marcas = await marcasDoRetorno();
  expect(marcas.map(({ name }) => name)).toEqual([
    'ffcm:google:callback-retorno',
    'ffcm:google:sessao-pronta',
  ]);
  expect(marcas[0]?.detail.desdeInicioMs).toBeGreaterThanOrEqual(0);
  expect(marcas[1]?.detail.desdeCliqueMs).toBeGreaterThanOrEqual(marcas[0]?.detail.desdeCliqueMs);
  expect(await page.evaluate(() => sessionStorage.getItem('tempos-login-google'))).toBeNull();
});

test('retorno Google divergente não consulta sessão nem marca sucesso', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('fluxo-google', 'A'.repeat(22));
    sessionStorage.setItem('tempos-login-google', JSON.stringify({ inicio: Date.now() }));
  });
  const pedidos: string[] = [];
  page.on('request', (pedido) => pedidos.push(new URL(pedido.url()).pathname));
  await page.goto(`/web/index.html?fluxo=${'B'.repeat(22)}`);
  await expect(page.locator('#login-feedback')).toContainText('Não foi possível entrar com Google');
  expect(pedidos).not.toContain('/api/sessao');
  expect(
    await page.evaluate(() =>
      performance.getEntriesByType('mark').some(({ name }) => name.startsWith('ffcm:google:')),
    ),
  ).toBe(false);
  expect(await page.evaluate(() => sessionStorage.getItem('tempos-login-google'))).toBeNull();
});

test('o skip-link aparece com o foco e leva ao conteúdo', async ({ page }) => {
  await page.goto('/web/index.html');
  await expect(page.locator('#login-view')).toBeVisible();
  const atalho = page.getByRole('link', { name: 'Ir para o conteúdo' });
  expect((await atalho.boundingBox())?.y ?? 0, 'fora da vista sem foco').toBeLessThan(0);
  await page.keyboard.press('Shift');
  await atalho.focus();
  await expect(atalho).toHaveCSS('top', '12px');
  expect(await atalho.evaluate((no) => no.matches(':focus-visible'))).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.locator('#conteudo')).toBeFocused();
});

test('sem JavaScript, o aviso do noscript aparece com o recuo de antes', async ({ browser }) => {
  const contexto = await browser.newContext({ javaScriptEnabled: false });
  const pagina = await contexto.newPage();
  await pagina.goto('/web/index.html');
  // `getByText` não procura dentro de `<noscript>`; o parágrafo é achado pelo texto.
  const aviso = pagina.locator('noscript p', { hasText: 'Ative JavaScript para entrar' });
  await expect(aviso).toBeVisible();
  await expect(aviso).toHaveCSS('padding-top', '24px');
  await expect(aviso).toHaveCSS('margin-top', '32px');
  await contexto.close();
});

test('sem rede, o aviso do aparelho aparece na tela de acesso', async ({ page, context }) => {
  await page.goto('/web/index.html');
  await expect(page.locator('#login-view')).toBeVisible();
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  const aviso = page.locator('#estado-rede');
  await expect(aviso).toBeVisible();
  await expect(aviso).toHaveCSS('border-left-width', '3px');
  expect((await conferirAxe(page, 'Acesso sem rede · 390 px')).toleradas).toEqual([]);
  await context.setOffline(false);
});
