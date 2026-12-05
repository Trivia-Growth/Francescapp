import { resolve } from 'node:path';
import { type Page, expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { responder } from '../../web/fixtures/despachante.js';
import { sessaoAdministrador } from '../../web/fixtures/sessao.js';

/* Redesign 3.4 (SC-VIS-026-D). Leituras de Carteira só com consumidor real: Auditoria
 * abre fria sem pedir pacientes e pede no máximo um GET da primeira página quando o filtro
 * de caso é usado; Como funciona não pede pacientes. */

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

async function abrirFrio(pagina: Page, hash: string): Promise<string[]> {
  const pedidos: string[] = [];
  await pagina.addInitScript((sessao) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessao);
  }, sessaoAdministrador.session_id);
  await pagina.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    if (rota.request().method() === 'GET') pedidos.push(`${url.pathname}${url.search}`);
    const json = responder(rota.request().url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await pagina.goto(`${origem}/${hash}`);
  return pedidos;
}

const dePacientes = (pedidos: readonly string[]) =>
  pedidos.filter((caminho) => /^\/api\/pacientes(\?|$)/.test(caminho));

test('Auditoria fria não lê a Carteira até o filtro de caso ser usado, e lê uma vez', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const pedidos = await abrirFrio(page, '#administracao/auditoria');
  await expect(page.getByRole('table', { name: 'Registros de auditoria' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(dePacientes(pedidos), 'sem consumidor, zero GET de pacientes').toEqual([]);
  const caso = page.getByRole('combobox', { name: 'Caso' });
  await caso.click();
  await expect(page.getByRole('option', { name: 'Gela' })).toBeVisible();
  await page.keyboard.press('Escape');
  await caso.click();
  await page.keyboard.press('Escape');
  expect(dePacientes(pedidos), 'um GET da primeira página').toHaveLength(1);
});

test('Como funciona frio não lê pacientes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pedidos = await abrirFrio(page, '#regras');
  await expect(page.locator('#regras-view')).toBeVisible();
  await page.waitForTimeout(800);
  expect(dePacientes(pedidos)).toEqual([]);
});
