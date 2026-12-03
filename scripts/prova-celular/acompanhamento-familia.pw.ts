import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { preview } from 'vite';
import { expect, test } from '@playwright/test';
import { id } from '../../web/fixtures/comum.ts';
import { instalarPortal, pessoas, vinculos } from './portal-familia-fixture-ui.mjs';

const [pessoa] = pessoas;
const encontro = 'Terapia ocupacional';
const recado = 'A equipe deixou uma orientação de leitura para a semana.';
const profissional = 'Ana Martins Fictícia';
const turno = {
  profissional,
  instante: '2026-12-03T13:00:00Z',
  descricao:
    'A atividade de leitura aconteceu com pausas. Gabriel escolheu o livro e participou até o final.',
};
const foto = readFileSync(
  new URL('./fixtures/retrato-familia-ficticio.webp', import.meta.url),
).toString('base64');
const dados = {
  identidade: { foto, idade: 8, condicao: 'TEA', modalidade: 'Domiciliar' },
  compromissos: [
    {
      id: id(88, 1),
      titulo: encontro,
      inicio: '2026-12-04T13:30:00Z',
      fim: '2026-12-04T14:20:00Z',
      profissional,
    },
    {
      id: id(88, 2),
      titulo: 'Fonoaudiologia',
      inicio: '2026-12-07T17:00:00Z',
      fim: null,
      profissional: null,
    },
    {
      id: id(88, 3),
      titulo: 'Reunião com a equipe',
      inicio: '2026-12-08T16:00:00Z',
      fim: null,
      profissional: null,
    },
  ],
  recados: [{ id: id(89, 1), instante: '2026-12-03T14:00:00Z', texto: recado }],
  retorno: { instante: '2026-12-02T17:00:00Z' },
};
const larguras = [
  { width: 390, height: 844, modo: 'familiar' },
  { width: 1440, height: 900, modo: 'interno' },
] as const;
for (const { width, height, modo } of larguras) {
  test(`Acompanhamento familiar em ${width}px · ${modo}`, async ({ browser, baseURL }) => {
    if (!baseURL) throw new Error('A prova exige servidor local.');
    const pasta = process.env.FFCM_CAPTURAS_ACOMPANHAMENTO;
    const servidor = pasta
      ? await preview({
          configFile: false,
          root: resolve('web'),
          build: { outDir: 'dist' },
          preview: { host: '127.0.0.1', port: 0, cors: false },
        })
      : undefined;
    const endereco = servidor?.httpServer.address();
    const origem =
      endereco && typeof endereco !== 'string' ? `http://127.0.0.1:${endereco.port}` : baseURL;
    const contexto = await browser.newContext({
      viewport: { width, height },
      serviceWorkers: 'block',
    });
    try {
      await instalarPortal(contexto, origem, { modo, acompanhamento: dados, ultimoTurno: turno });
      const page = await contexto.newPage();
      await page.clock.setFixedTime(new Date('2026-12-03T15:00:00Z'));
      await page.goto(servidor ? origem : `${origem}/web/index.html`);
      await expect(page.locator('#ficha-title')).toHaveText(pessoa.nome);
      await expect(page.getByRole('list', { name: 'Dados compartilhados' })).toContainText(
        '8 anos',
      );
      await expect(page.locator('[data-portal-foto] img')).toBeVisible();
      await expect
        .poll(() =>
          page
            .locator('[data-portal-foto] img')
            .evaluate((img) => (img as HTMLImageElement).naturalWidth),
        )
        .toBe(112);
      await expect(page.getByRole('region', { name: 'Próximos compromissos' })).toContainText(
        encontro,
      );
      await expect(page.getByRole('region', { name: 'Último turno compartilhado' })).toContainText(
        turno.descricao,
      );
      await expect(page.getByRole('region', { name: 'Última mensagem' })).toContainText(recado);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const atalhos = page.getByRole('navigation', { name: 'Ações do acompanhamento' });
      const agenda = atalhos.getByRole('link', { name: 'Agenda', exact: true });
      const falar = atalhos.getByRole('link', { name: 'Falar com a equipe' });
      if (pasta) {
        const comunicacao = await falar.boundingBox();
        expect(comunicacao?.height).toBeGreaterThanOrEqual(44);
        if (width === 390) {
          const barra = await page.locator('.casca-barra-movel').boundingBox();
          if (!comunicacao || !barra) throw new Error('Barra ou atalho ausente.');
          expect(comunicacao.y + comunicacao.height).toBeLessThan(barra.y);
        }
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: join(pasta, `acompanhamento-${width}.png`),
          animations: 'disabled',
        });
        await page.locator('#ficha-view').screenshot({
          path: join(pasta, `acompanhamento-regioes-${width}.png`),
          animations: 'disabled',
        });
      }
      await agenda.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/agenda-familiar$/);
      await expect(page.getByText('Reunião com a equipe')).toBeVisible();
      await page.getByRole('tab', { name: 'Dados do paciente' }).click();
      await page.getByRole('link', { name: 'Ver mensagens' }).click();
      await expect(page.getByText(recado)).toBeVisible();
      await expect(page.getByText('A equipe respondeu a um relato seu no Diário.')).toBeVisible();
      await page.getByRole('link', { name: 'Ver conversas no Diário' }).click();
      await expect(page.getByRole('heading', { name: 'Diário e evolução' })).toBeVisible();
      const retorno = page.getByRole('checkbox', { name: 'Gostaria de um retorno da coordenação' });
      await expect(retorno).not.toBeChecked();
      await page.getByRole('tab', { name: 'Dados do paciente' }).click();
      await falar.click();
      await expect(page).toHaveURL(/falar-com-equipe$/);
      await expect(retorno).toBeChecked();
    } finally {
      await contexto.close();
      servidor?.httpServer.close();
    }
  });
}

test('agenda recupera 503 por teclado sem esconder o turno autorizado', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('A prova exige servidor local.');
  const { estado, segurar } = await instalarPortal(page.context(), baseURL, {
    acompanhamento: dados,
    acompanhamentoFalha: 'servico_indisponivel',
    ultimoTurno: turno,
  });
  await page.goto('/web/index.html');
  const tentar = page.getByRole('button', { name: 'Tentar acompanhamento novamente' });
  const agenda = page.getByRole('region', { name: 'Próximos compromissos' });
  const titulo = agenda.getByRole('heading');
  await expect(tentar).toBeVisible();
  const liberar = segurar(`${vinculos}/${pessoa.id}/acompanhamento`);
  try {
    estado.acompanhamentoFalha = undefined;
    await tentar.focus();
    await page.keyboard.press('Enter');
    await expect(titulo).toBeFocused();
    await expect(agenda.locator('[aria-busy="true"]')).toBeVisible();
    await expect(page.getByText(turno.descricao)).toBeVisible();
  } finally {
    liberar();
  }
  await expect(agenda.getByText(encontro)).toBeVisible();
  await expect(titulo).toBeFocused();
});
