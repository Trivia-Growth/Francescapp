import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { type ViteDevServer, createServer } from 'vite';
import { conferirAxe } from './axe.ts';

let servidor: ViteDevServer | undefined;
let origem: string;

test.beforeAll(async () => {
  servidor = await createServer({
    root: resolve('web'),
    configFile: resolve('web/vite.config.ts'),
    server: { host: '127.0.0.1', port: 0 },
  });
  await servidor.listen();
  const endereco = servidor.httpServer?.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Vite sem porta local.');
  origem = `http://127.0.0.1:${endereco.port}`;
});

test.afterAll(async () => {
  await servidor?.close();
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`primitivas a ${viewport.width} px`, () => {
    const toque = viewport.width === 390;
    test.use({ viewport, hasTouch: toque });
    test('seguem o Sistema e passam no axe', async ({ page }) => {
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(toque);
      await page.goto(`${origem}/demonstracao-componentes.html`);
      const campo = page.getByRole('textbox', { name: 'Nome completo obrigatório' });
      const botao = page.getByRole('button', { name: 'Ação do assunto' });
      const marca = page.getByText('Em acompanhamento', { exact: true }).first();
      for (const [controle, raio, fonte, entrelinha] of [
        [
          campo,
          '8px',
          viewport.width === 390 ? '16px' : '15px',
          viewport.width === 390 ? '24px' : '23px',
        ],
        [botao, '8px', '14px', '20px'],
      ] as const) {
        expect(
          await controle.evaluate((no) => no.getBoundingClientRect().height),
        ).toBeGreaterThanOrEqual(toque ? 44 : 38);
        await expect(controle).toHaveCSS('border-top-left-radius', raio);
        await expect(controle).toHaveCSS('font-size', fonte);
        await expect(controle).toHaveCSS('line-height', entrelinha);
      }
      await expect(marca).toHaveCSS('border-top-left-radius', '999px');
      await expect(marca).toHaveCSS('font-size', '12px');
      const lista = page.getByRole('list', { name: 'Pessoas acompanhadas' });
      const nome = 'Ana Fictícia Moreira Em acompanhamento';
      const nomeAcessivel = viewport.width === 390 ? nome : `${nome} Edilaine 2`;
      const linha = lista.getByRole('button', { name: nomeAcessivel, exact: true });
      await expect(linha).toBeVisible();
      await expect(linha).toHaveAccessibleDescription('Abrir ficha de Ana Fictícia Moreira');
      for (const texto of ['Ana Fictícia Moreira', 'Em acompanhamento']) {
        const celula = linha.getByText(texto, { exact: true });
        expect(await celula.evaluate((no) => no.scrollWidth)).toBeLessThanOrEqual(
          await celula.evaluate((no) => no.clientWidth),
        );
        const cabe = await celula.evaluate((no) => {
          const conteudo = document.createRange();
          conteudo.selectNodeContents(no);
          const { left, right } = no.getBoundingClientRect();
          return [...conteudo.getClientRects()].every(
            (linha) => linha.left >= left - 1 && linha.right <= right + 1,
          );
        });
        expect(cabe, `Texto inteiro na linha: ${texto}`).toBe(true);
      }
      const axe = await conferirAxe(page, `Galeria de primitivas · ${viewport.width} px`);
      expect(axe.toleradas).toEqual([]);
      await page.keyboard.press('Tab');
      for (const controle of [campo, botao]) {
        await controle.focus();
        await expect(controle).toBeFocused();
        await expect(controle).toHaveCSS('outline-style', 'solid');
      }
    });
  });
}

test('salvamento preserva foco e largura e admite um único envio pendente', async ({ page }) => {
  await page.goto(`${origem}/demonstracao-componentes.html`);
  const formulario = page.getByRole('form', { name: 'Prévia de gravação' });
  const salvar = formulario.getByRole('button', { name: 'Salvar' });
  await expect(salvar).toBeVisible();
  const largura = await salvar.evaluate((no) => no.getBoundingClientRect().width);
  await salvar.dblclick();
  const salvando = formulario.getByRole('button', { name: 'Salvando…' });
  await expect(salvando).toBeDisabled();
  await expect(salvando).toBeFocused();
  expect(await salvando.evaluate((no) => no.getBoundingClientRect().width)).toBe(largura);
  await page.keyboard.press('Enter');
  await formulario.locator('#demo-nome').press('Enter');
  await formulario.evaluate((no: HTMLFormElement) => no.requestSubmit());
  await expect(formulario.getByText('Envios aceitos: 1')).toBeVisible();
  await expect(salvar).toBeEnabled();
  await salvar.click();
  await expect(formulario.getByText('Envios aceitos: 2')).toBeVisible();
});
