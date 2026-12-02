import { expect, test } from '@playwright/test';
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

for (const largura of [320, 390, 1440]) {
  test(`acesso a ${largura} px cabe na janela e passa no axe`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 900 });
    await page.goto('/web/index.html');
    await expect(page.locator('#login-view')).toBeVisible();
    const entrada = page.getByRole('button', { name: 'Entrar com Google da organização' });
    await expect(entrada).toHaveCSS('border-top-left-radius', '9px');
    expect(
      await entrada.evaluate((no) => no.getBoundingClientRect().height),
    ).toBeGreaterThanOrEqual(44);
    const medida = await page.evaluate(() => ({
      conteudo: document.documentElement.scrollWidth,
      janela: document.documentElement.clientWidth,
    }));
    expect(medida.conteudo, 'sem rolagem horizontal').toBe(medida.janela);
    expect((await conferirAxe(page, `Acesso · ${largura} px`)).toleradas).toEqual([]);
    await page.keyboard.press('Tab');
    await entrada.focus();
    await expect(entrada).toBeFocused();
    await expect(entrada).toHaveCSS('outline-style', 'solid');
    expect(await entrada.evaluate((no) => no.matches(':focus-visible'))).toBe(true);
  });
}

test('Google envia o formulário da organização com o fluxo preenchido', async ({ page }) => {
  await page.goto('/web/index.html');
  const envio = page.waitForRequest(
    (req) => req.method() === 'POST' && new URL(req.url()).pathname === '/api/auth/google',
  );
  await page.getByRole('button', { name: 'Entrar com Google da organização' }).click();
  const corpo = new URLSearchParams((await envio).postData() ?? '');
  expect(corpo.get('fluxo')).toMatch(/^[A-Za-z0-9_-]{20,}$/);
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
