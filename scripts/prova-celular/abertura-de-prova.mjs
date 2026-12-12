/** @param {string} html */
export function inserirAberturaDeProva(html) {
  const csp = /<meta http-equiv="Content-Security-Policy"[^>]*>/;
  if (!csp.test(html)) throw new Error('CSP ausente da página de abertura da prova.');
  return html.replace(
    csp,
    (meta) =>
      `${meta}<script type="module" blocking="render" crossorigin src="/web/abertura.ts"></script>`,
  );
}

/** Carrega a entrada real nos cenários de navegação direta.
 * @param {import('@playwright/test').Page} page
 */
export async function servirComAberturaAntecipada(page) {
  await page.route('**/web/index.html', async (rota) => {
    const resposta = await rota.fetch({ maxRedirects: 0 });
    await rota.fulfill({ response: resposta, body: inserirAberturaDeProva(await resposta.text()) });
  });
}
