import { expect, test } from '@playwright/test';
import { envelope } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';

const pessoas = pacientes.itens.slice(0, 2).map((pessoa, indice) => ({
  ...pessoa,
  nome: indice ? '[TESTE] Bruno Fictício' : '[TESTE] Ana Fictícia',
  nome_preferencia: null,
}));

test.use({ serviceWorkers: 'block' });

for (const width of [390, 1440]) {
  test(`Registro rápido e busca em Casos a ${width} px`, async ({ page, baseURL }, prova) => {
    if (!baseURL) throw new Error('A prova precisa da URL do Vite local.');
    const { origin } = new URL(baseURL);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.addInitScript((sessaoId) => {
      sessionStorage.setItem('modo-acesso', 'tecnica');
      sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
      sessionStorage.setItem('sessao-tecnica', sessaoId);
    }, sessaoAdministrador.session_id);
    await page.route('**/*', (rota) => {
      const url = new URL(rota.request().url());
      if (url.origin !== origin) return rota.abort();
      if (!url.pathname.startsWith('/api/')) return rota.continue();
      if (url.pathname === '/api/pacientes')
        return rota.fulfill({ json: envelope({ itens: pessoas, proximo_cursor: null }) });
      if (url.pathname === '/api/diario/disponibilidade')
        return rota.fulfill({
          json: envelope({ disponivel: true, modelos: [], areas: ['Psicologia'] }),
        });
      const resposta = responder(url.href);
      return resposta ? rota.fulfill({ json: resposta }) : rota.fulfill({ status: 404 });
    });

    // A configuração comum do Playwright serve a raiz do repositório.
    await page.goto('/web/index.html#home');
    const abrir = page.getByRole('button', { name: 'Registrar atendimento', exact: true });
    await expect(abrir).toBeVisible();
    await abrir.click();
    const modal = page.getByRole('dialog', { name: 'Registro rápido' });
    const seletor = modal.getByRole('combobox', { name: 'Pessoa acompanhada' });
    await expect(seletor).toBeEnabled();
    await seletor.click();
    const ana = modal.getByRole('option', { name: pessoas[0].nome });
    await expect(ana).toBeVisible();
    await expect(ana).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: prova.outputPath(`registro-${width}.png`) });
    await page.keyboard.press('Escape');
    await expect(modal.getByRole('listbox')).toHaveCount(0);
    await expect(seletor).toBeFocused();
    await seletor.click();
    await modal.getByRole('option', { name: pessoas[1].nome }).click();
    await expect(seletor).toHaveText(pessoas[1].nome);
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);

    await page.goto('/web/index.html#carteira');
    const busca = page.locator('.francescato-busca-campo input:visible');
    await expect(busca).toBeVisible();
    await busca.focus();
    await expect(busca).toBeFocused();
    const estilo = await busca.evaluate(
      (elemento) => elemento.parentElement && getComputedStyle(elemento.parentElement).outlineStyle,
    );
    expect(estilo).toBe('solid');
    await busca.fill('Bruno');
    await expect(page.getByText(pessoas[1].nome, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(pessoas[0].nome, { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({ path: prova.outputPath(`busca-${width}.png`) });
  });
}
