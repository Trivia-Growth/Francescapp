import { join, resolve } from 'node:path';
import { devices, expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { ROTA_INSTALACAO } from '../../web/instalacao.js';
import { conferirAxe } from './axe.js';

const CAPTURAS = process.env.CAPTURAS_GUIA_INSTALACAO;
const android = devices['Pixel 7'].userAgent;
let servidor: ViteDevServer;
let origem: string;

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

test.beforeAll(async () => {
  servidor = await createServer({
    root: resolve('web'),
    configFile: resolve('web/vite.config.ts'),
    server: { host: '127.0.0.1', port: 0 },
  });
  await servidor.listen();
  origem = new URL(servidor.resolvedUrls?.local[0] ?? '').origin;
});

test.afterAll(async () => {
  await servidor?.close();
});

async function preparar(
  pagina: Page,
  perfil: 'profissional' | 'financeiro' | null = 'profissional',
) {
  if (perfil) {
    await pagina.addInitScript((sessao) => {
      sessionStorage.setItem('modo-acesso', 'tecnica');
      sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
      sessionStorage.setItem('sessao-tecnica', sessao);
    }, sessaoAdministrador.session_id);
  }
  await pagina.route('**/*', (rota) => {
    const { origin, pathname } = new URL(rota.request().url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    if (pathname === '/api/sessao' && perfil)
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil },
        }),
      });
    const json = responder(rota.request().url());
    return json ? rota.fulfill({ json }) : rota.fulfill({ status: 404 });
  });
}

const aviso = (pagina: Page) =>
  pagina.getByRole('complementary', { name: 'Convite para instalar o app' });
const guia = (pagina: Page) => pagina.getByRole('heading', { name: 'Instalar o app', exact: true });
const abrirComoFunciona = (pagina: Page) => pagina.goto(`${origem}/#regras`);

async function capturar(pagina: Page, nome: string) {
  if (CAPTURAS) {
    await pagina.evaluate(() => document.fonts.ready);
    await pagina.screenshot({ path: join(CAPTURAS, `${nome}.png`), fullPage: true });
  }
}

test.describe('Android', () => {
  test.use({ userAgent: android, viewport: { width: 390, height: 844 }, hasTouch: true });

  test('aviso, escolha do aparelho, confirmação simulada e alternativa pelo menu', async ({
    page,
  }) => {
    await preparar(page);
    await abrirComoFunciona(page);
    await expect(aviso(page)).toBeVisible();
    await capturar(page, 'depois-como-funciona-390');
    // O navegador pode oferecer a instalação antes de a pessoa abrir o guia.
    const preveniu = await page.evaluate(() => {
      const evento = new Event('beforeinstallprompt', { cancelable: true });
      Object.assign(evento, {
        prompt: async () => {
          document.documentElement.dataset.solicitouInstalacao = 'sim';
          return { outcome: 'dismissed' };
        },
      });
      window.dispatchEvent(evento);
      return evento.defaultPrevented;
    });
    expect(preveniu).toBe(true);
    await aviso(page).getByRole('link', { name: 'Instalar o app' }).click();
    await expect(aviso(page)).toBeHidden();
    await expect(guia(page)).toBeFocused();
    const aparelho = page.getByRole('combobox', { name: 'Aparelho' });
    await expect(aparelho).toHaveValue('android');
    await aparelho.selectOption('ios');
    await expect(page.getByText('Adicionar à Tela de Início', { exact: true })).toBeVisible();
    const instalarAgora = page.getByRole('button', { name: 'Instalar agora' });
    await expect(instalarAgora).toBeHidden();
    await aparelho.selectOption('android');
    await expect(instalarAgora).toBeVisible();
    await expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    expect((await conferirAxe(page, 'Instalação · Android · 390 px')).toleradas).toEqual([]);
    await capturar(page, 'guia-android-390');
    await instalarAgora.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-solicitou-instalacao', 'sim');
    await expect(instalarAgora).toBeHidden();
    await expect(page.getByText('Instalar app', { exact: true })).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await expect(page.getByText('O FFCMApp já está instalado neste aparelho.')).toBeVisible();
  });

  test('lembra a dispensa após recarregar e conserva o atalho em Como funciona', async ({
    page,
  }) => {
    await preparar(page);
    await abrirComoFunciona(page);
    await aviso(page).getByRole('button', { name: 'Agora não' }).click();
    await expect(aviso(page)).toBeHidden();
    await page.reload();
    const atalho = page.getByRole('link', { name: 'Instalar o app', exact: true });
    await expect(atalho).toHaveCount(1);
    await expect(aviso(page)).toBeHidden();
    await atalho.click();
    await expect(guia(page)).toBeFocused();
    await page.getByRole('link', { name: 'Voltar para Como funciona' }).click();
    await expect(atalho).toBeVisible();
  });
});

test('no computador, o guia é acessível em Como funciona e orienta Chrome e Edge', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await preparar(page);
  await abrirComoFunciona(page);
  const atalho = page.getByRole('link', { name: 'Instalar o app', exact: true });
  await expect(atalho).toBeVisible();
  await expect(aviso(page)).toBeHidden();
  await capturar(page, 'depois-como-funciona-1440');
  await atalho.click();
  await expect(page.getByRole('combobox', { name: 'Aparelho' })).toHaveValue('computador');
  await expect(page.getByText('Edge', { exact: true })).toBeVisible();
  expect((await conferirAxe(page, 'Instalação · Computador · 1440 px')).toleradas).toEqual([]);
  await capturar(page, 'guia-computador-1440');
});

test.describe('iPad com agente de computador', () => {
  test.use({ viewport: { width: 1024, height: 800 }, hasTouch: true });

  test('detecta iPad e reconhece abertura em modo aplicativo', async ({ page }) => {
    await preparar(page, 'financeiro');
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });
      Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 });
    });
    await page.goto(`${origem}/${ROTA_INSTALACAO}`);
    await expect(page.getByRole('combobox', { name: 'Aparelho' })).toHaveValue('ios');
    await page.addInitScript(() => {
      const media = window.matchMedia.bind(window);
      window.matchMedia = (consulta) => {
        const resultado = media(consulta);
        if (consulta === '(display-mode: standalone)')
          Object.defineProperty(resultado, 'matches', { value: true });
        return resultado;
      };
    });
    await page.reload();
    await expect(page.getByText('O FFCMApp já está instalado neste aparelho.')).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Aparelho' })).toBeHidden();
    await page.getByRole('link', { name: 'Voltar para Como funciona' }).click();
    await expect(page.getByRole('link', { name: 'Instalar o app', exact: true })).toHaveCount(1);
    await expect(aviso(page)).toBeHidden();
  });
});

test('o link direto exige sessão para abrir na casca', async ({ page }) => {
  await preparar(page, null);
  await page.goto(`${origem}/${ROTA_INSTALACAO}`);
  await expect(page.locator('#login-view')).toBeVisible();
  await expect(guia(page)).toBeHidden();
});
