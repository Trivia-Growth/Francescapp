import { join, resolve } from 'node:path';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

/** Item 36: convite discreto para avisos no aparelho, recusa que não volta, mensagem de push
 * simulada no service worker real (sem serviço de push externo), clique que abre a rota e
 * saída que desliga o aparelho. A API é dublê; o Web Push real não é exercitado aqui. */
const CAPTURAS = process.env.CAPTURAS_AVISOS_APARELHO;
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/aparelho-ficticio';
const CHAVE = `B${'A'.repeat(86)}`;
const CASO = '44000000-0000-4000-8000-000000000001';
let servidor: ViteDevServer;
let origem: string;

test.use({ serviceWorkers: 'allow', reducedMotion: 'reduce' });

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

type Pedido = { acao: string; endpoint?: string; inscricao?: { endpoint: string } };

async function preparar(
  pagina: Page,
  perfil: 'profissional' | 'financeiro' | 'familia' = 'profissional',
  permissaoInicial: NotificationPermission = 'default',
) {
  const pedidos: Pedido[] = [];
  let inscrito = false;
  await pagina.addInitScript(
    ({ sessao, endpoint, permissao }) => {
      sessionStorage.setItem('modo-acesso', 'tecnica');
      sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
      sessionStorage.setItem('sessao-tecnica', sessao);
      // O navegador de teste não fala com um serviço de push: permissão e inscrição são dublês.
      let atual: NotificationPermission = permissao;
      Object.defineProperty(Notification, 'permission', { get: () => atual });
      Notification.requestPermission = async () => {
        atual =
          (localStorage.getItem('prova:resposta-permissao') as NotificationPermission) ?? 'granted';
        return atual;
      };
      const chave = `B${'A'.repeat(86)}`;
      PushManager.prototype.getSubscription = async () => {
        if (localStorage.getItem('prova:inscrito') !== '1') return null;
        return {
          endpoint,
          toJSON: () => ({ endpoint, keys: { p256dh: chave, auth: 'Q'.repeat(22) } }),
          unsubscribe: async () => {
            // A saída limpa o armazenamento local: a marca fica na janela.
            (window as unknown as { provaCancelada?: boolean }).provaCancelada = true;
            localStorage.removeItem('prova:inscrito');
            return true;
          },
        } as unknown as PushSubscription;
      };
      PushManager.prototype.subscribe = async function (opcoes) {
        const servidor = opcoes?.applicationServerKey as Uint8Array;
        localStorage.setItem('prova:chave-servidor', String(servidor?.length));
        localStorage.setItem('prova:inscrito', '1');
        return (await this.getSubscription()) as PushSubscription;
      };
    },
    { sessao: sessaoAdministrador.session_id, endpoint: ENDPOINT, permissao: permissaoInicial },
  );
  await pagina.route('**/*', async (rota) => {
    const pedido = rota.request();
    const { origin, pathname } = new URL(pedido.url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    if (pathname === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil },
        }),
      });
    if (pathname === '/api/avisos/aparelho') {
      const corpo = pedido.postDataJSON() as Pedido;
      pedidos.push(corpo);
      if (corpo.acao === 'inscrever') inscrito = true;
      if (corpo.acao === 'remover') inscrito = false;
      const endpoint = corpo.inscricao?.endpoint ?? corpo.endpoint;
      return rota.fulfill({
        json: envelope({
          ativo: perfil !== 'financeiro',
          inscrito: inscrito && endpoint === ENDPOINT,
          chave_publica: perfil !== 'financeiro' ? CHAVE : null,
        }),
      });
    }
    const json = responder(pedido.url());
    return json ? rota.fulfill({ json }) : rota.fulfill({ status: 404 });
  });
  return pedidos;
}

const convite = (pagina: Page) =>
  pagina.getByRole('complementary', { name: 'Convite para receber avisos' });

async function capturar(pagina: Page, nome: string) {
  if (CAPTURAS) {
    await pagina.evaluate(() => document.fonts.ready);
    await pagina.screenshot({ path: join(CAPTURAS, `${nome}.png`), fullPage: true });
  }
}

async function worker(contexto: BrowserContext) {
  const atual = contexto.serviceWorkers()[0];
  return atual ?? (await contexto.waitForEvent('serviceworker'));
}

test.describe('celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('convida, liga com um toque e não convida de novo', async ({ page }) => {
    const pedidos = await preparar(page);
    await page.goto(`${origem}/#regras`);
    await expect(convite(page)).toBeVisible();
    await expect(convite(page)).toContainText('Receber avisos neste aparelho');
    await expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    expect((await conferirAxe(page, 'Convite de avisos · 390 px')).toleradas).toEqual([]);
    await capturar(page, 'convite-avisos-390');
    await convite(page).getByRole('button', { name: 'Ativar' }).click();
    await expect(page.getByText('Pronto. Este aparelho vai receber os avisos.')).toBeVisible();
    // A chave do servidor chega decodificada (65 bytes) e o servidor recebe só endpoint e chaves.
    expect(await page.evaluate(() => localStorage.getItem('prova:chave-servidor'))).toBe('65');
    const inscrever = pedidos.find((p) => p.acao === 'inscrever');
    expect(inscrever).toEqual({
      acao: 'inscrever',
      inscricao: { endpoint: ENDPOINT, p256dh: CHAVE, segredo: 'Q'.repeat(22) },
    });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Como funciona' }).first()).toBeVisible();
    await expect(convite(page)).toBeHidden();
  });

  test('"Agora não" não volta depois de recarregar nem depois de sair', async ({ page }) => {
    const pedidos = await preparar(page);
    await page.goto(`${origem}/#regras`);
    await convite(page).getByRole('button', { name: 'Agora não' }).click();
    await expect(convite(page)).toBeHidden();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Como funciona' }).first()).toBeVisible();
    await expect(convite(page)).toBeHidden();
    expect(pedidos.some((p) => p.acao === 'inscrever')).toBe(false);
  });

  test('recusar no navegador conta como resposta', async ({ page }) => {
    await preparar(page);
    await page.addInitScript(() => localStorage.setItem('prova:resposta-permissao', 'denied'));
    await page.goto(`${origem}/#regras`);
    await convite(page).getByRole('button', { name: 'Ativar' }).click();
    await expect(convite(page)).toBeHidden();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Como funciona' }).first()).toBeVisible();
    await expect(convite(page)).toBeHidden();
  });

  test('Financeiro não é convidado (não recebe nenhum aviso)', async ({ page }) => {
    const pedidos = await preparar(page, 'financeiro');
    await page.goto(`${origem}/#regras`);
    await expect(page.getByRole('heading', { name: 'Como funciona' }).first()).toBeVisible();
    await expect(convite(page)).toBeHidden();
    expect(pedidos).toEqual([]);
  });

  test('push simulado: só o tipo na notificação, clique abre a rota e sair desliga', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['notifications'], { origin: origem });
    const pedidos = await preparar(page, 'profissional', 'granted');
    await page.addInitScript(() => localStorage.setItem('prova:inscrito', '1'));
    await page.goto(`${origem}/#regras`);
    await expect(page.getByRole('heading', { name: 'Como funciona' }).first()).toBeVisible();
    const sw = await worker(context);
    await sw.evaluate(async () => {
      while (!(self as unknown as ServiceWorkerGlobalScope).registration.active)
        await new Promise((r) => setTimeout(r, 50));
    });

    const mostrada = await sw.evaluate(async (caso) => {
      const escopo = self as unknown as ServiceWorkerGlobalScope;
      const enviar = (dados: string) =>
        new Promise<void>((pronto) => {
          const evento = new PushEvent('push', { data: dados });
          escopo.dispatchEvent(evento);
          setTimeout(pronto, 300);
        });
      await enviar(JSON.stringify({ t: 'tarefa_atribuida', r: `#paciente/${caso}/pendencias` }));
      // Conteúdo forjado não vira texto nem rota: genérico e `#home`.
      await enviar(JSON.stringify({ t: 'Maria piorou', r: 'https://atacante.example' }));
      const lista = await escopo.registration.getNotifications();
      return lista.map((n) => ({ titulo: n.title, corpo: n.body, dados: n.data }));
    }, CASO);
    expect(mostrada).toEqual(
      expect.arrayContaining([
        {
          titulo: 'Francescato',
          corpo: 'Uma tarefa foi atribuída a você.',
          dados: { rota: `#paciente/${CASO}/pendencias` },
        },
        { titulo: 'Francescato', corpo: 'Há um aviso novo.', dados: { rota: '#home' } },
      ]),
    );

    await sw.evaluate(async () => {
      const escopo = self as unknown as ServiceWorkerGlobalScope;
      const [notificacao] =
        (await escopo.registration.getNotifications({ tag: 'tarefa_atribuida' })) ?? [];
      if (!notificacao) throw new Error('sem notificação');
      escopo.dispatchEvent(
        new NotificationEvent('notificationclick', { notification: notificacao }),
      );
    });
    await expect(page).toHaveURL(new RegExp(`#paciente/${CASO}/pendencias$`));

    await page.goto(`${origem}/#regras`);
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await expect
      .poll(() => pedidos.some((p) => p.acao === 'remover' && p.endpoint === ENDPOINT))
      .toBe(true);
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { provaCancelada?: boolean }).provaCancelada),
      )
      .toBe(true);
  });
});

test('computador: convite discreto a 1440 px', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await preparar(page);
  await page.goto(`${origem}/#regras`);
  await expect(convite(page)).toBeVisible();
  expect((await conferirAxe(page, 'Convite de avisos · 1440 px')).toleradas).toEqual([]);
  await capturar(page, 'convite-avisos-1440');
});
