import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, type Page, test } from '@playwright/test';
import { build } from 'vite';
import { criarErroPublico } from '../../packages/contracts/src/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { sessaoAdministrador } from '../../web/fixtures/sessao.js';

const CAPTURAS = process.env.FFCM_CAPTURAS_ATUALIZACAO;
const TIPOS: Readonly<Record<string, string>> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

let origem: string;
let pasta: string;
let servidor: Server;
let buildPublicado = 1;
let minimoApi = 1;
let sessaoExpirada = false;
let agendaIndisponivel = false;
let manterWorkerAnterior = false;

test.use({ serviceWorkers: 'allow', reducedMotion: 'reduce' });

test.beforeAll(async () => {
  test.setTimeout(90_000);
  // O runner de banco limpa prefixos ffcm-* no /tmp. Estes builds têm dono próprio.
  pasta = await mkdtemp(join(tmpdir(), 'prova-atualizacao-pwa-'));
  const flagOriginal = process.env.VITE_FFCM_SEM_SW;
  try {
    for (const versao of [1, 2, 3]) {
      process.env.VITE_FFCM_SEM_SW = versao === 3 ? '1' : '0';
      await build({
        root: resolve('web'),
        configFile: resolve('web/vite.config.ts'),
        define: { __FFCM_VERSAO_FRONT__: String(versao) },
        logLevel: 'error',
        plugins: [
          {
            name: 'versao-visivel-da-prova',
            transformIndexHtml: () => [
              { tag: 'meta', attrs: { name: 'versao-da-prova', content: String(versao) } },
            ],
          },
        ],
        build: { outDir: join(pasta, String(versao)), emptyOutDir: true },
      });
    }
  } finally {
    if (flagOriginal === undefined) Reflect.deleteProperty(process.env, 'VITE_FFCM_SEM_SW');
    else process.env.VITE_FFCM_SEM_SW = flagOriginal;
  }
  servidor = createServer(async (pedido, resposta) => {
    const url = new URL(pedido.url ?? '/', origem);
    if (url.pathname.startsWith('/api/')) {
      const expirou = sessaoExpirada && url.pathname === '/api/sessao';
      const dados = expirou
        ? criarErroPublico('nao_autenticado', sessaoAdministrador.session_id)
        : responder(url.href);
      resposta.writeHead(expirou ? 401 : dados ? 200 : 404, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'x-ffcm-versao-minima-front': String(minimoApi),
      });
      resposta.end(JSON.stringify(dados ?? {}));
      return;
    }
    if (agendaIndisponivel && /\/assets\/agenda-operacao-[\w-]+\.js$/.test(url.pathname)) {
      resposta.writeHead(404);
      resposta.end();
      return;
    }
    const publicada = manterWorkerAnterior && url.pathname === '/sw.js' ? 1 : buildPublicado;
    const raiz = join(pasta, String(publicada));
    const arquivo = resolve(raiz, `.${url.pathname === '/' ? '/index.html' : url.pathname}`);
    try {
      if (!arquivo.startsWith(`${raiz}${sep}`)) throw new Error('Fora do build.');
      const corpo = await readFile(arquivo);
      resposta.writeHead(200, {
        'Content-Type': TIPOS[extname(arquivo)] ?? 'application/octet-stream',
        // Simula uma entrada antiga ainda fresca no cache HTTP. O worker deve passar reto.
        'Cache-Control': 'public, max-age=3600',
      });
      resposta.end(corpo);
    } catch {
      resposta.writeHead(404);
      resposta.end();
    }
  });
  await new Promise<void>((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const endereco = servidor.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Servidor sem porta.');
  origem = `http://127.0.0.1:${endereco.port}`;
});

test.beforeEach(() => {
  buildPublicado = 1;
  minimoApi = 1;
  sessaoExpirada = false;
  agendaIndisponivel = false;
  manterWorkerAnterior = false;
});

test.afterAll(async () => {
  servidor?.closeAllConnections();
  await new Promise<void>((resolver) => (servidor ? servidor.close(() => resolver()) : resolver()));
  if (pasta) await rm(pasta, { recursive: true, force: true });
});

function versao(pagina: Page) {
  return pagina.locator('meta[name="versao-da-prova"]');
}

async function abrir(pagina: Page, comSessao = false) {
  if (comSessao) {
    await pagina.addInitScript((sessao) => {
      sessionStorage.setItem('modo-acesso', 'tecnica');
      sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
      sessionStorage.setItem('sessao-tecnica', sessao);
    }, sessaoAdministrador.session_id);
  }
  await pagina.goto(`${origem}/${comSessao ? '#regras' : ''}`);
  await expect(versao(pagina)).toHaveAttribute('content', '1');
  await pagina.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

const aviso = (pagina: Page) =>
  pagina.getByRole('complementary', { name: 'Atualização do aplicativo' });
const voltarAoApp = (pagina: Page) =>
  pagina.evaluate(() => window.dispatchEvent(new Event('focus')));

async function preencherEmail(pagina: Page) {
  const interno = pagina.locator('#acesso-interno');
  await interno.locator('summary').first().click();
  const email = interno.getByLabel('E-mail', { exact: true });
  await email.fill('profissional@example.test');
  return email;
}

for (const largura of [390, 1440]) {
  test(`dois builds: oferece atualização e preserva o formulário a ${largura} px`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 900 });
    await abrir(page);
    const cacheInicial = await page.evaluate(() => caches.keys());
    expect(cacheInicial).toHaveLength(1);
    const email = await preencherEmail(page);

    buildPublicado = 2;
    await voltarAoApp(page);
    await expect(aviso(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(largura);
    await expect(versao(page)).toHaveAttribute('content', '1');
    if (CAPTURAS) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(CAPTURAS, `aviso-${largura}.png`) });
    }
    const outra = await context.newPage();
    await outra.goto(`${origem}/`);
    await expect(versao(outra)).toHaveAttribute('content', '2');
    await outra.close();

    await aviso(page).getByRole('button', { name: 'Atualizar', exact: true }).click();
    await page.getByRole('button', { name: 'Continuar preenchendo' }).click();
    await expect(email).toHaveValue('profissional@example.test');
    await expect(versao(page)).toHaveAttribute('content', '1');
    await aviso(page).getByRole('button', { name: 'Atualizar', exact: true }).click();
    await page.getByRole('button', { name: 'Atualizar e descartar' }).click();
    await expect(versao(page)).toHaveAttribute('content', '2');
    await expect(aviso(page)).toBeHidden();
    const depois = await page.evaluate(async () => ({
      nomes: await caches.keys(),
      api: await caches.match('/api/sessao'),
    }));
    expect(depois.nomes).toHaveLength(1);
    expect(depois.nomes[0]).not.toBe(cacheInicial[0]);
    expect(depois.api).toBeUndefined();
  });
}

test('ativação pela outra aba não recarrega a aba que está editando', async ({ page, context }) => {
  await abrir(page);
  const email = await preencherEmail(page);
  const outra = await context.newPage();
  await abrir(outra);
  buildPublicado = 2;
  await voltarAoApp(outra);
  await aviso(outra).getByRole('button', { name: 'Atualizar', exact: true }).click();
  await expect(versao(outra)).toHaveAttribute('content', '2');
  await expect(aviso(page)).toBeVisible();
  await expect(email).toHaveValue('profissional@example.test');
  await expect(versao(page)).toHaveAttribute('content', '1');
});

test('tenta recarregar por incompatibilidade uma vez por versão, na próxima navegação', async ({
  page,
}) => {
  minimoApi = 2;
  await abrir(page, true);
  await expect(
    page.getByRole('heading', { name: 'Como funciona e onde pedir ajuda' }),
  ).toBeVisible();
  const instalar = page.getByRole('link', { name: 'Instalar o app', exact: true });
  let recargas = 0;
  page.on('domcontentloaded', () => {
    recargas += 1;
  });
  await instalar.click();
  await expect.poll(() => recargas).toBe(1);
  await expect(page.getByRole('heading', { name: 'Instalar o app', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Voltar para Como funciona' }).click();
  await expect(instalar).toBeVisible();
  expect(recargas).toBe(1);
});

test('na próxima navegação a incompatibilidade carrega o build compatível publicado', async ({
  page,
}) => {
  minimoApi = 2;
  await abrir(page, true);
  buildPublicado = 2;
  await page.getByRole('link', { name: 'Instalar o app', exact: true }).click();
  await expect(versao(page)).toHaveAttribute('content', '2');
  await expect(page.getByRole('heading', { name: 'Instalar o app', exact: true })).toBeVisible();
});

test('reversão publicada cancela o registro sem navegar a aba em edição', async ({ page }) => {
  await abrir(page);
  const email = await preencherEmail(page);
  buildPublicado = 3;
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
  await expect
    .poll(() =>
      page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
    )
    .toBe(0);
  await expect(email).toHaveValue('profissional@example.test');
  await expect(versao(page)).toHaveAttribute('content', '1');
});

test('build de reversão deixa de registrar o worker inclusive após recarregar', async ({
  page,
}) => {
  await abrir(page);
  // Mesmo quando o navegador ainda recebe o worker antigo, a página deve removê-lo.
  manterWorkerAnterior = true;
  await page.evaluate(async () => {
    await caches.open('outro-recurso-ficticio');
    sessionStorage.setItem('teste-preserva-marcador', 'sim');
  });
  await page.addInitScript(() => {
    sessionStorage.setItem('teste-registros-worker', '0');
    const registrar = navigator.serviceWorker.register.bind(navigator.serviceWorker);
    navigator.serviceWorker.register = (...args) => {
      sessionStorage.setItem('teste-registros-worker', '1');
      return registrar(...args);
    };
  });
  buildPublicado = 3;
  for (const tentativa of [1, 2]) {
    await page.reload();
    await expect(versao(page)).toHaveAttribute('content', '3');
    await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
    await expect
      .poll(
        () =>
          page.evaluate(async () => ({
            ativos: (await navigator.serviceWorker.getRegistrations()).length,
            caches: await caches.keys(),
            registros: sessionStorage.getItem('teste-registros-worker'),
            marcador: sessionStorage.getItem('teste-preserva-marcador'),
          })),
        { message: `recarga ${tentativa}` },
      )
      .toEqual({ ativos: 0, caches: ['outro-recurso-ficticio'], registros: '0', marcador: 'sim' });
  }
});

test('chunk antigo ausente recarrega o build publicado mantendo a rota', async ({ page }) => {
  await abrir(page, true);
  buildPublicado = 2;
  await page.evaluate(() => {
    window.location.hash = '#agenda';
  });
  await expect(versao(page)).toHaveAttribute('content', '2');
  await expect(page).toHaveURL(/#agenda$/);
});

test('chunk ainda indisponível no mesmo build tenta recarregar só uma vez', async ({ page }) => {
  agendaIndisponivel = true;
  await abrir(page, true);
  let recargas = 0;
  page.on('domcontentloaded', () => {
    recargas++;
  });
  await page.evaluate(() => {
    window.location.hash = '#agenda';
  });
  await expect(aviso(page).getByText('Atualize para continuar')).toBeVisible();
  expect(recargas).toBe(1);
});

test('falha de preload oferece atualização sem descartar a edição', async ({ page }) => {
  await abrir(page);
  const email = await preencherEmail(page);
  await page.evaluate(() =>
    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true })),
  );
  await expect(aviso(page).getByText('Atualize para continuar')).toBeVisible();
  await aviso(page).getByRole('button', { name: 'Atualizar', exact: true }).click();
  await page.getByRole('button', { name: 'Continuar preenchendo' }).click();
  await expect(email).toHaveValue('profissional@example.test');
});

test('sessão expirada com versão mínima superior pede login e recarrega uma vez', async ({
  page,
}) => {
  sessaoExpirada = true;
  minimoApi = 2;
  const negada = page.waitForResponse(
    (resposta) => new URL(resposta.url()).pathname === '/api/sessao' && resposta.status() === 401,
  );
  await abrir(page, true);
  expect((await negada).headers()['x-ffcm-versao-minima-front']).toBe('2');
  const login = page.getByRole('heading', { name: 'Entre na sua conta' });
  await expect(login).toBeVisible();
  let recargas = 0;
  page.on('domcontentloaded', () => {
    recargas++;
  });
  await page.evaluate(() => {
    window.location.hash = '#agenda';
  });
  await expect.poll(() => recargas).toBe(1);
  await expect(login).toBeVisible();
  await page.evaluate(() => {
    window.location.hash = '#regras';
  });
  await expect(
    page.getByRole('heading', { name: 'Como funciona e onde pedir ajuda' }),
  ).toBeHidden();
  await expect(login).toBeVisible();
  expect(recargas).toBe(1);
});
