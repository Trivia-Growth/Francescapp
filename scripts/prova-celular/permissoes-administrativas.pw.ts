import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.js';
import { aprovadoresPlano } from '../../web/fixtures/administracao.js';
import { responder } from '../../web/fixtures/despachante.js';
import { concessoesFinanceiras } from '../../web/fixtures/governanca.js';
import { sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

const capturas = process.env.CAPTURAS_PERMISSOES;
let servidor: ViteDevServer | undefined;
let origem: string;

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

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

async function conferirColunaDeChaves(chaves: Locator, nome: string) {
  const medidas = await chaves.evaluateAll((controles) =>
    controles.map((controle) => ({
      rotulo: controle.closest('label')?.getBoundingClientRect().left,
      chave: controle.nextElementSibling?.getBoundingClientRect().right,
    })),
  );
  expect(medidas.length).toBeGreaterThan(1);
  expect(medidas[0]?.rotulo).toBeGreaterThan(0);
  expect(medidas[0]?.chave).toBeGreaterThan(0);
  for (const medida of medidas) expect(medida).toEqual(medidas[0]);
  if (capturas)
    await writeFile(join(capturas, `coluna-${nome}-1440.json`), JSON.stringify(medidas, null, 2));
}

async function preparar(page: Page) {
  await page.addInitScript((sid) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sid);
  }, sessaoAdministrador.session_id);
  await page.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    if (url.pathname === '/api/tour')
      return rota.fulfill({
        json: envelope({ ativo: false, tour: 'administrador', estado: null }),
      });
    if (url.pathname === '/api/acessos' && rota.request().method() === 'GET')
      return rota.fulfill({ json: envelope({ itens: [], proximo_cursor: null }) });
    const json = responder(url.href);
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
}

for (const [largura, toque] of [
  [1440, false],
  [390, true],
] as const) {
  test.describe(`Permissões a ${largura} px`, () => {
    test.use({
      viewport: { width: largura, height: largura === 390 ? 844 : 900 },
      hasTouch: toque,
    });

    test('financeiro: confirmação pelo teclado, reversão e reenvio da mesma alteração', async ({
      page,
    }) => {
      await preparar(page);
      const pessoa = concessoesFinanceiras[0];
      if (!pessoa) throw new Error('Concessão fictícia ausente.');
      const pedidos: { chave: string | null; corpo: unknown }[] = [];
      const responderFalha = Promise.withResolvers<void>();
      await page.route(`${origem}/api/financeiro/concessoes`, async (rota) => {
        if (rota.request().method() !== 'POST') return rota.fallback();
        pedidos.push({
          chave: await rota.request().headerValue('x-chave-idempotencia'),
          corpo: rota.request().postDataJSON(),
        });
        if (pedidos.length === 1) {
          await responderFalha.promise;
          return rota.abort('failed');
        }
        return rota.fulfill({
          json: envelope({ ...pessoa, habilitado: false, versao: pessoa.versao + 1 }),
        });
      });

      await page.goto(`${origem}/#administracao/financeiro-concessao`);
      const chave = page.locator(`#financeiro-concessao-${pessoa.concessao_id}`);
      await expect(chave).toBeChecked();
      const linha = chave.locator('xpath=../..');
      const aviso = linha.getByRole('status');
      await expect(aviso).toHaveAttribute('aria-live', 'polite');
      await expect(aviso).not.toHaveCSS('display', 'none');
      await expect(aviso).toBeEmpty();
      if (!toque) await conferirColunaDeChaves(page.getByRole('switch'), 'financeiro');
      if (toque)
        expect((await chave.locator('xpath=..').boundingBox())?.height).toBeGreaterThanOrEqual(44);
      if (capturas)
        await page.screenshot({
          path: join(capturas, `quem-ve-financeiro-${largura}.png`),
          fullPage: true,
        });
      await chave.focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(chave).toBeFocused();
      await expect(chave.locator('xpath=following-sibling::span')).toHaveCSS(
        'outline-style',
        'solid',
      );
      await page.keyboard.press('Space');

      const dialogo = page.getByRole('dialog');
      const confirmar = dialogo.getByRole('button', { name: 'Retirar acesso' });
      await expect(dialogo.getByRole('button', { name: 'Cancelar' })).toBeFocused();
      for (let passo = 0; passo < 4; passo++) {
        await page.keyboard.press('Tab');
        expect(await dialogo.evaluate((no) => no.contains(document.activeElement))).toBe(true);
      }
      await page.keyboard.press('Escape');
      await expect(dialogo).toBeHidden();
      await expect(chave).toBeFocused();
      expect(pedidos).toHaveLength(0);

      await page.keyboard.press('Space');
      try {
        await confirmar.press('Enter');
        await expect.poll(() => pedidos.length).toBe(1);
        await expect(chave).not.toBeChecked();
        await expect(linha.getByText('Salvando…')).toBeVisible();
        await chave.press('Space');
        expect(pedidos).toHaveLength(1);
      } finally {
        responderFalha.resolve();
      }
      await expect(aviso).toHaveText('Não foi salvo. Tente de novo.');
      await expect(chave).toBeChecked();
      const repetir = linha.getByRole('button', { name: 'Tentar desativar de novo' });
      await repetir.press('Enter');
      await expect(aviso).toHaveText('Salvo');
      await expect(chave).not.toBeChecked();
      expect(pedidos).toHaveLength(2);
      expect(pedidos[1]).toEqual(pedidos[0]);
      expect(pedidos[0]?.chave).toMatch(/^[a-f0-9-]{36}$/);
      await conferirAxe(page, `Permissão de financeiro · ${largura} px`);
      await page.goto(`${origem}/#administracao/plano-de-crise`);
      await expect(page.getByRole('switch').first()).toBeVisible({ timeout: 10_000 });
      if (!toque) await conferirColunaDeChaves(page.getByRole('switch'), 'crise');
      if (capturas)
        await page.screenshot({
          path: join(capturas, `quem-aprova-crise-${largura}.png`),
          fullPage: true,
        });
    });

    test('modelo: campo nasce ativo e mudança de aprovador exige confirmação', async ({ page }) => {
      await preparar(page);
      const alvo = aprovadoresPlano[0];
      if (!alvo) throw new Error('Aprovador fictício ausente.');
      let aprovador = alvo;
      const pedidos: unknown[] = [];
      const liberarConsulta = Promise.withResolvers<void>();
      await page.route(`${origem}/api/admin/aprovador-plano`, async (rota) => {
        if (rota.request().method() === 'GET') {
          if (toque && pedidos.length > 0) await liberarConsulta.promise;
          return rota.fulfill({ json: envelope([aprovador, ...aprovadoresPlano.slice(1)]) });
        }
        pedidos.push(rota.request().postDataJSON());
        aprovador = { ...aprovador, ativo: false, versao: aprovador.versao + 1 };
        if (toque) return rota.abort('failed');
        return rota.fulfill({ json: envelope(aprovador) });
      });
      await page.goto(`${origem}/#administracao/plano-cuidado`);
      const campoNovo = page.getByRole('textbox', { name: 'Nome', exact: true });
      await expect(campoNovo).toBeVisible();
      await expect(campoNovo).toHaveAttribute('placeholder', 'Ex.: Sessões contratadas no mês');
      await expect(page.getByRole('switch', { name: 'Campo ativo' })).toHaveCount(0);
      if (capturas)
        await page.screenshot({
          path: join(capturas, `campos-adicionais-${largura}.png`),
          fullPage: true,
        });

      await page.getByRole('tab', { name: /Aprovadores/ }).click();
      const chaves = page.getByRole('list', { name: 'Aprovadores' }).getByRole('switch');
      const chave = chaves.first();
      await expect(chave).toBeChecked();
      if (!toque) await conferirColunaDeChaves(chaves, 'aprovadores');
      const aviso = chave.locator('xpath=../..').getByRole('status');
      await expect(aviso).toHaveAttribute('aria-live', 'polite');
      await expect(aviso).not.toHaveCSS('display', 'none');
      await expect(aviso).toBeEmpty();
      if (capturas)
        await page.screenshot({
          path: join(capturas, `aprovadores-${largura}.png`),
          fullPage: true,
        });
      await chave.press('Space');
      const dialogo = page.getByRole('dialog', {
        name: /Retirar de .* permissão para aprovar objetivos/,
      });
      await expect(dialogo).toBeVisible();
      expect(pedidos).toHaveLength(0);
      await dialogo.getByRole('button', { name: 'Retirar permissão' }).press('Enter');
      if (toque) {
        await expect(aviso).toHaveText('Não foi possível confirmar.');
        await expect(chave).toBeChecked();
        try {
          await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
          await expect(aviso).toHaveText('Conferindo…');
        } finally {
          liberarConsulta.resolve();
        }
      }
      await expect(chave).not.toBeChecked();
      await expect(aviso).toHaveText('Salvo');
      expect(pedidos).toEqual([
        { usuario_id_aprovador: alvo.usuario_id, ativo: false, versao_esperada: alvo.versao },
      ]);
      await conferirAxe(page, `Aprovadores · ${largura} px`);
    });
  });
}

test('Dar acesso não cria a conta ao cancelar e só envia uma criação depois de aceitar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await preparar(page);
  const criacoes: { operacao_id: string }[] = [];
  await page.route(`${origem}/api/acessos`, (rota) => {
    if (rota.request().method() !== 'POST') return rota.fallback();
    const dados = rota.request().postDataJSON();
    criacoes.push(dados);
    return rota.fulfill({
      json: envelope({
        operacao_id: dados.operacao_id,
        usuario_id: id(51, 1),
        nome: dados.nome,
        email: dados.email,
        funcao: dados.funcao,
        metodo: dados.metodo,
        estado: 'aguardando_google',
        criado_em: '2026-12-12T12:00:00.000Z',
        criado_por_usuario_id: sessaoAdministrador.usuario.id,
      }),
    });
  });
  await page.goto(`${origem}/#administracao/dar-acesso`);
  const continuar = page.getByRole('button', { name: 'Continuar', exact: true });
  await page.getByRole('textbox', { name: /^Nome/ }).fill('Pessoa fictícia');
  await page.getByRole('textbox', { name: /^E-mail/ }).fill('nova@exemplo.test');
  await continuar.click();
  await page.getByRole('radio', { name: /^Profissional/ }).check();
  await continuar.click();
  await page.getByRole('radio', { name: /^Google da empresa/ }).check();
  await continuar.click();
  await page.getByRole('textbox', { name: /Por que/ }).fill('Acompanhamento fictício.');
  if (capturas) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(capturas, 'dar-acesso-revisao-390.png'), fullPage: true });
  }
  const dar = page.getByRole('button', { name: 'Continuar para confirmar', exact: true });
  await dar.focus();
  await dar.press('Enter');
  const dialogo = page.getByRole('dialog', { name: 'Dar acesso a Pessoa fictícia?' });
  await expect(dialogo).toHaveAccessibleDescription('Criar a conta de Pessoa fictícia.');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  if (capturas) await page.screenshot({ path: join(capturas, 'dar-acesso-confirmacao-390.png') });
  await page.keyboard.press('Escape');
  await expect(dar).toBeFocused();
  expect(criacoes).toHaveLength(0);
  await dar.press('Enter');
  await dialogo.getByRole('button', { name: 'Confirmar acesso' }).press('Enter');
  await expect.poll(() => criacoes.length).toBe(1);
  await expect(dialogo).toBeHidden();
});
