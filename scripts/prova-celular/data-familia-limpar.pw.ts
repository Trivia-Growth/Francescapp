import { expect, test } from '@playwright/test';
import { instalarPortal } from './portal-familia-fixture-ui.mjs';

/** Item 35, I11 (caderno v2, FAM-02): depois de digitar uma data em "Informar data",
 * selecionar tudo e apagar (ou o preenchimento automático) não limpava o campo. Dados
 * fictícios; o portal é a fixture da prova de acompanhamento. */
test('Falar com a equipe: selecionar tudo e apagar limpa a data informada', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('A prova exige servidor local.');
  const contexto = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
  });
  try {
    await instalarPortal(contexto, baseURL, {
      modo: 'familiar',
      registros: [],
      acompanhamento: {
        identidade: { foto: null, idade: 8, condicao: 'TEA', modalidade: 'Domiciliar' },
        compromissos: [],
        recados: [],
        retorno: null,
      },
    });
    const page = await contexto.newPage();
    await page.goto(`${baseURL}/web/index.html`);
    await page
      .getByRole('navigation', { name: 'Ações do acompanhamento' })
      .getByRole('link', { name: 'Falar com a equipe' })
      .click();
    await page.getByText('Informar data (opcional)').click();
    const data = page.getByRole('textbox', { name: 'Data do acontecimento' });
    for (const digitado of ['31/02/2026', '20/11/2026']) {
      await data.click();
      await data.pressSequentially(digitado.replaceAll('/', ''));
      await expect(data).toHaveValue(digitado);
      await data.press('ControlOrMeta+a');
      await data.press('Delete');
      await expect(data).toHaveValue('');
      await data.fill('20112026');
      await expect(data).toHaveValue('20/11/2026');
      await data.fill('');
      await expect(data).toHaveValue('');
    }
  } finally {
    await contexto.close();
  }
});
