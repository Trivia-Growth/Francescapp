import { expect, type Page } from '@playwright/test';

/** As abas primárias entram em Mais quando falta espaço na ficha. */
export async function abrirAbaDaFicha(page: Page, id: string) {
  const aba = page.locator(`#ficha-aba-${id}`);
  await expect(aba).toHaveCount(1);
  if ((await aba.getAttribute('role')) !== 'tab') {
    const mais = page.locator('#ficha-mais-secoes');
    await mais.locator(':scope > summary').click();
    await mais.getByRole('button', { name: 'Seções da ficha', exact: true }).click();
  }
  await aba.click();
}
