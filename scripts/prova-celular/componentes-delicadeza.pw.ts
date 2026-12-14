import { join } from 'node:path';
import { type Locator, expect, test } from '@playwright/test';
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
  { largura: 390, toque: true },
  { largura: 1024, toque: true },
]) {
  test.describe(`componentes a ${largura} px`, () => {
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
      const salvar = page.getByRole('button', { name: 'Adicionar pessoa' });
      const editar = page.getByRole('button', { name: 'Editar' });
      const aba = page.getByRole('tab', { name: 'Registro 2' });
      const outraAba = page.getByRole('tab', { name: 'Acesso' });
      const texto = page.getByRole('textbox', { name: 'Turnos do dia' });

      const caixa = page.getByRole('checkbox', { name: 'Fotos nos registros' });
      const chave = page.getByRole('switch', { name: 'Ver o financeiro' });
      const quadroCaixa = caixa.locator('xpath=..').locator('span[aria-hidden=true]');
      const trilho = chave.locator('xpath=..').locator('span[aria-hidden=true]');

      await expect(entrada).toBeVisible();
      for (const controle of [entrada, tipo, salvar]) {
        const { altura, largura } = await medidas(controle);
        expect(altura).toBe(toque ? 44 : 38);
        if (toque) expect(largura).toBeGreaterThanOrEqual(44);
      }
      expect((await medidas(editar)).altura).toBe(toque ? 44 : 32);
      expect((await medidas(aba)).altura).toBe(toque ? 44 : 40);
      await expect(outraAba).toHaveCSS('font-weight', '400');
      await expect(aba).toHaveCSS('font-weight', '500');
      await expect(aba).toHaveCSS('border-bottom-width', '2px');

      expect(await medidas(quadroCaixa)).toEqual({ altura: 18, largura: 18 });
      expect(await medidas(trilho)).toEqual({ altura: 20, largura: 34 });
      if (toque) {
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
      expect(await entrada.evaluate((no) => getComputedStyle(no, '::placeholder').fontStyle)).toBe(
        'italic',
      );
      expect(await entrada.evaluate((no) => getComputedStyle(no, '::placeholder').color)).toBe(
        'rgb(119, 116, 106)',
      );
      await expect(entrada).toHaveCSS('font-size', toque ? '16px' : '15px');
      await expect(texto).toHaveCSS('font-size', toque ? '16px' : '15px');
      await expect(texto).toHaveCSS('min-height', '84px');

      if (process.env.CAPTURAS_COMPONENTES)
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
      for (const controle of [entrada, tipo, salvar, aba]) {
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
      await expect(page.getByRole('switch', { name: 'Aprovar plano de crise' })).toBeDisabled();

      if (toque) {
        await page.getByText('Ver o financeiro', { exact: true }).tap();
        await expect(chave).not.toBeChecked();
      }
      expect((await conferirAxe(page, `Componentes · ${largura} px`)).toleradas).toEqual([]);
    });
  });
}
