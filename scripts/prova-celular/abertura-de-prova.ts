import { expect, type Page } from '@playwright/test';

/** O servidor compartilhado da prova serve o HTML sem a entrada antecipada do config web.
 * Insere a mesma entrada real depois da CSP, como web/vite.config.ts, nos cenários que pedem a abertura antecipada. */
export async function servirComAberturaAntecipada(page: Page) {
  await page.route(
    (url) => url.pathname === '/web/index.html',
    async (rota) => {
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
    },
  );
}
