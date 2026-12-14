import { join } from 'node:path';
import { type Locator, expect, test } from '@playwright/test';
import { simularSemFieldSizing } from './area-texto-sem-field-sizing.js';
import { conferirAxe } from './axe.js';

const url = '/scripts/prova-celular/componentes-delicadeza.html';

function medidas(no: Locator) {
  return no.evaluate((elemento) => {
    const caixa = elemento.getBoundingClientRect();
    return { altura: caixa.height, largura: caixa.width };
  });
}

for (const { largura, toque } of [
  { largura: 1440, toque: false },
  { largura: 390, toque: false },
  { largura: 390, toque: true },
  { largura: 1024, toque: true },
]) {
  test.describe(`componentes a ${largura} px com ${toque ? 'toque' : 'mouse'}`, () => {
    test.use({
      viewport: { width: largura, height: 900 },
      hasTouch: toque,
      reducedMotion: 'reduce',
    });

    test('medidas, teclado e contraste na folha real', async ({ page }) => {
      await page.goto(url);
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(toque);
      const entrada = page.getByRole('textbox', { name: /Nome do campo/ });
      const tipo = page.getByRole('combobox', { name: 'Tipo' });
      const data = page.getByRole('textbox', { name: 'Data de início' });
      const calendario = page.getByRole('button', { name: 'Escolher no calendário' });
      const salvar = page.getByRole('button', { name: 'Adicionar pessoa' });
      const editar = page.getByRole('button', { name: 'Editar' });
      const aba = page.getByRole('tab', { name: 'Registro 2' });
      const outraAba = page.getByRole('tab', { name: 'Acesso' });
      const texto = page.getByRole('textbox', { name: 'Turnos do dia' });

      const caixa = page.getByRole('checkbox', { name: 'Fotos nos registros' });
      const caixaDesligada = page.getByRole('checkbox', { name: 'Campo ativo' });
      const chave = page.getByRole('switch', { name: 'Ver o financeiro' });
      const chaveDesligada = page.getByRole('switch', { name: 'Aprovar plano de crise' });
      const quadroCaixa = caixa.locator('xpath=..').locator('span[aria-hidden=true]');
      const trilho = chave.locator('xpath=..').locator('span[aria-hidden=true]');
      const alvoAmplo = toque || largura < 1024;

      await expect(entrada).toBeVisible();
      for (const controle of [entrada, tipo, data, calendario, salvar]) {
        const { altura, largura } = await medidas(controle);
        expect(altura).toBe(alvoAmplo ? 44 : 38);
        if (alvoAmplo) expect(largura).toBeGreaterThanOrEqual(44);
      }
      const iconeCalendario = calendario.locator('svg[aria-hidden=true]');
      await expect(iconeCalendario).toBeVisible();
      expect(await medidas(iconeCalendario)).toEqual({ altura: 16, largura: 16 });
      expect((await medidas(editar)).altura).toBe(alvoAmplo ? 44 : 32);
      expect((await medidas(aba)).altura).toBe(alvoAmplo ? 44 : 40);
      await expect(outraAba).toHaveCSS('font-weight', '400');
      await expect(aba).toHaveCSS('font-weight', '500');
      await expect(aba).toHaveCSS('border-bottom-width', '2px');

      expect(await medidas(quadroCaixa)).toEqual({ altura: 18, largura: 18 });
      expect(await medidas(trilho)).toEqual({ altura: 20, largura: 34 });
      if (alvoAmplo) {
        for (const rotulo of [caixa.locator('xpath=..'), chave.locator('xpath=..')]) {
          const alvo = await medidas(rotulo);
          expect(alvo.altura).toBeGreaterThanOrEqual(44);
          expect(alvo.largura).toBeGreaterThanOrEqual(44);
        }
      }

      const marca = page.getByText('Ativa', { exact: true });
      await expect(marca).toHaveCSS('font-size', '12px');
      await expect(marca).toHaveCSS('font-weight', '500');
      expect((await medidas(marca)).altura).toBe(22);
      expect(await marca.evaluate((no) => getComputedStyle(no, '::before').width)).toBe('6px');
      for (const texto of ['Ativa', 'Aguardando', 'Atenção', 'Encerrada']) {
        const selo = page.getByText(texto, { exact: true });
        expect(await selo.evaluate((no) => getComputedStyle(no, '::before').backgroundColor)).toBe(
          await selo.evaluate((no) => getComputedStyle(no).color),
        );
      }
      expect(await entrada.evaluate((no) => getComputedStyle(no, '::placeholder').fontStyle)).toBe(
        'italic',
      );
      expect(await entrada.evaluate((no) => getComputedStyle(no, '::placeholder').color)).toBe(
        'rgb(119, 116, 106)',
      );
      await expect(entrada).toHaveCSS('font-size', alvoAmplo ? '16px' : '15px');
      await expect(data).toHaveCSS('font-size', alvoAmplo ? '16px' : '15px');
      await expect(texto).toHaveCSS('font-size', alvoAmplo ? '16px' : '15px');
      await expect(texto).toHaveCSS('min-height', '84px');

      if (process.env.CAPTURAS_COMPONENTES && (largura !== 390 || toque))
        await page.screenshot({
          path: join(process.env.CAPTURAS_COMPONENTES, `componentes-${largura}.png`),
          fullPage: true,
        });

      await texto.fill('Manhã\nTarde\nNoite\nEquipe de apoio\nPlantão');
      expect((await medidas(texto)).altura).toBeGreaterThan(84);
      expect(await texto.evaluate((no) => no.scrollHeight)).toBeLessThanOrEqual(
        await texto.evaluate((no) => no.clientHeight),
      );
      await page.keyboard.press('Tab');
      for (const controle of [entrada, tipo, data, calendario, salvar, aba]) {
        await controle.focus();
        await expect(controle).toBeFocused();
        await expect(controle).toHaveCSS('outline-style', 'solid');
      }
      await caixa.focus();
      await expect(caixa).toBeFocused();
      await expect(quadroCaixa).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Space');
      await expect(caixa).toBeChecked();

      await chave.focus();
      await expect(chave).toBeFocused();
      await expect(trilho).toHaveCSS('outline-style', 'solid');
      const posicao = () => trilho.evaluate((no) => getComputedStyle(no, '::before').translate);
      const posicaoDesligada = await posicao();
      await page.keyboard.press('Space');
      await expect(chave).toBeChecked();
      expect(await posicao()).not.toBe(posicaoDesligada);
      for (const controle of [caixaDesligada, chaveDesligada]) {
        await expect(controle).toBeDisabled();
        await expect(controle).toBeChecked();
        await expect(controle.locator('xpath=..').locator('span[aria-hidden=true]')).toHaveCSS(
          'opacity',
          '0.6',
        );
      }
      await expect(
        page.getByRole('button', { name: 'Encerrar acesso' }).locator('svg[aria-hidden=true]'),
      ).toBeVisible();

      if (toque) {
        await page.getByText('Ver o financeiro', { exact: true }).tap();
        await expect(chave).not.toBeChecked();
      }
      expect((await conferirAxe(page, `Componentes · ${largura} px`)).toleradas).toEqual([]);
    });
  });
}

test('fallback sem field-sizing cresce e volta à altura mínima', async ({ page }) => {
  await simularSemFieldSizing(page);
  await page.goto(url);
  const texto = page.getByRole('textbox', { name: 'Turnos do dia' });
  await expect(texto).toBeVisible();
  expect(await page.evaluate(() => CSS.supports('field-sizing', 'content'))).toBe(false);
  await expect(texto).toHaveCSS('field-sizing', 'fixed');
  const alturaVazia = (await medidas(texto)).altura;
  await texto.fill('Manhã\nTarde\nNoite\nEquipe de apoio\nPlantão\nRetaguarda\nRevisão');
  expect((await medidas(texto)).altura).toBeGreaterThan(alturaVazia);
  expect(await texto.evaluate((no) => no.scrollHeight <= no.clientHeight)).toBe(true);
  await texto.fill('');
  expect((await medidas(texto)).altura).toBe(84);
  expect(alturaVazia).toBe(84);
  await expect(texto).toHaveCSS('resize', 'vertical');
});
