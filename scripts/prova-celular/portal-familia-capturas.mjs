import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { instalarPortal, pessoas, tituloObjetivo } from './portal-familia-fixture-ui.mjs';

const [build, pasta, sha, modoComparativo] = process.argv.slice(2);
const antes = modoComparativo === 'antes';
assert.ok(build && pasta && /^[a-f\d]{40}$/.test(sha), 'Informe build, saída local e SHA.');
mkdirSync(pasta, { recursive: true });
const servidor = await preview({
  configFile: false,
  envDir: false,
  root: resolve('web'),
  build: { outDir: resolve(build) },
  preview: { host: '127.0.0.1', port: 0, cors: false },
});
const origem = `http://127.0.0.1:${servidor.httpServer.address().port}`;
const navegador = await chromium.launch();
const medidas = [];
const casos = [
  { width: 320, height: 800, modo: 'familiar' },
  { width: 390, height: 844, modo: 'familiar' },
  { width: 768, height: 900, modo: 'interno' },
  { width: 1440, height: 900, modo: 'interno' },
];
try {
  for (const { width, height, modo } of casos) {
    const contexto = await navegador.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      ...(width <= 390 ? { isMobile: true, hasTouch: true } : {}),
      serviceWorkers: 'block',
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
    });
    try {
      const { estado } = await instalarPortal(contexto, origem, { modo });
      const pagina = await contexto.newPage();
      await pagina.clock.setFixedTime(new Date('2026-12-03T12:00:00Z'));
      const inicial = new Set();
      const scripts = new Set();
      const falhas = [];
      let carregar = true;
      pagina.on('response', (resposta) => {
        const url = new URL(resposta.url());
        if (!resposta.ok() || !/\.js$/.test(url.pathname)) return;
        const caminho = url.pathname.slice(1);
        scripts.add(caminho);
        if (carregar) inicial.add(caminho);
      });
      pagina.on('pageerror', (erro) => falhas.push(erro.name));
      await pagina.goto(origem);
      const corpo = pagina.locator('[data-portal-familia]');
      const acao = pagina
        .locator('#ficha-view')
        .getByRole('link', { name: 'Contar como foi o dia', exact: true });
      const item = corpo.getByRole('link', { name: /Orientação compartilhada/ });
      await expect(acao).toBeVisible();
      carregar = false;
      await expect(item).toBeVisible();
      await expect(corpo.getByText(tituloObjetivo)).toBeVisible();
      await pagina.evaluate(() => document.fonts.ready);
      const acaoNoViewport = await acao.boundingBox();
      const itemNoViewport = await item.boundingBox();
      const identidade = await pagina.locator('#ficha-title').boundingBox();
      const acolhimento = await pagina.locator('.portal-familia-acolhimento').boundingBox();
      const indice = await pagina.getByRole('tablist', { name: 'Seções da ficha' }).boundingBox();
      const ordemDom = await pagina.evaluate(() => {
        const hero = document.querySelector('.portal-familia-acolhimento');
        const nome = document.querySelector('#ficha-title');
        return Boolean(
          hero && nome && hero.compareDocumentPosition(nome) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
      });
      if (!antes) {
        assert.ok(ordemDom, 'O acolhimento deve preceder a identidade no DOM.');
        assert.ok(acolhimento && identidade && acolhimento.y < identidade.y);
        if (width === 1440) {
          assert.ok(acaoNoViewport && identidade && acaoNoViewport.x > identidade.x);
          assert.ok(acaoNoViewport && identidade && Math.abs(acaoNoViewport.y - identidade.y) < 48);
        }
      }
      const limiteDobra = await pagina.evaluate(
        () =>
          document.querySelector('.casca-barra-movel')?.getBoundingClientRect().top ?? innerHeight,
      );
      await pagina.screenshot({ path: join(pasta, `portal-${width}.png`), animations: 'disabled' });
      const contextoDeDobra = JSON.stringify({
        width,
        height,
        acaoNoViewport,
        itemNoViewport,
        identidade,
      });

      assert.ok(identidade && identidade.y + identidade.height < height);
      assert.ok(
        acaoNoViewport && acaoNoViewport.y + acaoNoViewport.height < limiteDobra,
        contextoDeDobra,
      );
      assert.ok(
        itemNoViewport && itemNoViewport.y + itemNoViewport.height < limiteDobra,
        contextoDeDobra,
      );
      assert.ok(acaoNoViewport.height >= 44);
      const layout = await pagina.evaluate(() => ({
        vista: document.documentElement.clientWidth,
        rolagem: document.documentElement.scrollWidth,
        fontes: [...document.fonts]
          .filter((fonte) => fonte.status === 'loaded')
          .map(({ family }) => family)
          .filter((family, i, lista) => lista.indexOf(family) === i),
        tempoMs: globalThis.marcasPortal,
      }));
      assert.equal(layout.vista, layout.rolagem);
      assert.equal(layout.vista, width);
      assert.ok(layout.fontes.some((nome) => nome.includes('Cormorant')));
      assert.ok(layout.fontes.some((nome) => nome.includes('DM Sans')));
      if (width === 390 || width === 1440) {
        await pagina.locator('#ficha-view').screenshot({
          path: join(pasta, `regioes-${width}.png`),
          animations: 'disabled',
        });
      }
      const gzip = (arquivos) =>
        [...arquivos].reduce(
          (total, caminho) =>
            total + gzipSync(readFileSync(join(build, caminho)), { level: 9 }).length,
          0,
        );
      const pedidosIniciais = estado.pedidos.map(({ pathname, metodo }) => ({
        caminho: pathname.replace(pessoas[0].id, ':id'),
        metodo,
      }));
      assert.equal(pedidosIniciais.length, 4);
      assert.ok(pedidosIniciais.every(({ metodo }) => metodo === 'GET'));

      await acao.focus();
      await expect(acao).toBeFocused();
      const contorno = await acao.evaluate((link) => getComputedStyle(link).outlineStyle);
      assert.notEqual(contorno, 'none');
      if (width === 390) {
        await pagina.screenshot({ path: join(pasta, 'teclado-390.png'), animations: 'disabled' });
      }
      await pagina.keyboard.press('Enter');
      await expect(pagina).toHaveURL(/\/diario$/);
      await expect(pagina.locator('#ficha-title')).toBeFocused();
      await expect(pagina.getByRole('heading', { name: 'Contar como foi o dia' })).toBeVisible();
      assert.deepEqual(falhas, []);
      medidas.push({
        width,
        height,
        modo,
        ...layout,
        posicao: {
          acolhimento,
          indice,
          ordemDom,
          acao: acaoNoViewport,
          primeiroItem: itemNoViewport,
          identidade,
          limiteDobra,
        },
        pedidosIniciais,
        bytesGzipAtePrimeiraAcao: gzip(inicial),
        bytesGzipCarregadosIncluindoDiario: gzip(scripts),
      });
    } finally {
      await contexto.close();
    }
  }
  writeFileSync(
    join(pasta, 'medidas.json'),
    `${JSON.stringify({ sha, chromium: navegador.version(), medidas }, null, 2)}\n`,
  );
  console.log(
    `Portal ${sha}: 320/390/768/1440, primeira ação, primeira publicação e teclado verificados.`,
  );
} finally {
  await navegador.close();
  await new Promise((resolver) => servidor.httpServer.close(resolver));
}
