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
  opcoes: { sessao?: string; assinaturaCompartilhada?: boolean } = {},
) {
  const pedidos: Pedido[] = [];
  const sessao = opcoes.sessao ?? sessaoAdministrador.session_id;
  let inscrito = opcoes.assinaturaCompartilhada ?? false;
  await pagina.addInitScript(
    ({ sessao, endpoint, permissao, assinaturaCompartilhada }) => {
      sessionStorage.setItem('modo-acesso', 'tecnica');
      sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
      sessionStorage.setItem('sessao-tecnica', sessao);
      // O navegador de teste não fala com um serviço de push: permissão e inscrição são dublês.
      // A permissão dada sobrevive à recarga, como no navegador.
      const lida = () =>
        (localStorage.getItem('prova:permissao') as NotificationPermission | null) ?? permissao;
      Object.defineProperty(Notification, 'permission', { get: lida });
      Notification.requestPermission = async () => {
        const resposta =
          (localStorage.getItem('prova:resposta-permissao') as NotificationPermission) ?? 'granted';
        localStorage.setItem('prova:permissao', resposta);
        return resposta;
      };
      const chave = `B${'A'.repeat(86)}`;
      let assinaturaFisica = assinaturaCompartilhada;
      PushManager.prototype.getSubscription = async () => {
        if (!assinaturaFisica && localStorage.getItem('prova:inscrito') !== '1') return null;
        return {
          endpoint,
          toJSON: () => ({ endpoint, keys: { p256dh: chave, auth: 'Q'.repeat(22) } }),
          unsubscribe: async () => {
            // A saída limpa o armazenamento local: a marca fica na janela.
            (window as unknown as { provaCancelada?: boolean }).provaCancelada = true;
            assinaturaFisica = false;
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
    {
      sessao,
      endpoint: ENDPOINT,
      permissao: permissaoInicial,
      assinaturaCompartilhada: opcoes.assinaturaCompartilhada ?? false,
    },
  );
  await pagina.route('**/*', async (rota) => {
    const pedido = rota.request();
    const { origin, pathname } = new URL(pedido.url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    if (pathname === '/api/sessao/sair')
      return rota.fulfill({
        json: envelope({ encerrada_localmente: true, pendencia_externa: false }),
      });
    if (pathname === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          session_id: sessao,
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

  test('push simulado: só o tipo na notificação, clique abre a rota e sair preserva a assinatura compartilhada', async ({
    page,
    context,
  }) => {
    const pedidos = await preparar(page, 'profissional', 'granted', {
      assinaturaCompartilhada: true,
    });
    await page.goto(`${origem}/#regras`);
    await expect(page.getByRole('heading', { name: 'Como funciona' }).first()).toBeVisible();
    const sw = await worker(context);
    await sw.evaluate(async () => {
      while (!(self as unknown as ServiceWorkerGlobalScope).registration.active)
        await new Promise((r) => setTimeout(r, 50));
    });

    // O Chromium sem interface recusa `showNotification` mesmo com a permissão concedida: o teste
    // registra as chamadas no próprio worker. O handler de push e o de clique são os reais.
    const mostrada = await sw.evaluate(async (caso) => {
      const escopo = self as unknown as ServiceWorkerGlobalScope & {
        provaMostradas: { titulo: string; corpo?: string; dados: unknown; tag?: string }[];
      };
      escopo.provaMostradas = [];
      Object.defineProperty(escopo.registration, 'showNotification', {
        configurable: true,
        value: async (titulo: string, opcoes: NotificationOptions) => {
          escopo.provaMostradas.push({
            titulo,
            corpo: opcoes.body,
            dados: opcoes.data,
            tag: opcoes.tag,
          });
        },
      });
      for (const dados of [
        JSON.stringify({ t: 'tarefa_atribuida', r: `#paciente/${caso}/pendencias` }),
        // Decisão de 07/12/2026: pedido de remarcação sem resposta, só o tipo, rota da agenda.
        JSON.stringify({
          t: 'remarcacao_expirada',
          r: `#paciente/${caso}/agenda-familiar/${caso}`,
        }),
        // Conteúdo forjado não vira texto nem rota: genérico e `#home`.
        JSON.stringify({ t: 'Maria piorou', r: 'https://atacante.example' }),
      ]) {
        escopo.dispatchEvent(new PushEvent('push', { data: dados }));
        await new Promise((pronto) => setTimeout(pronto, 100));
      }
      return escopo.provaMostradas.map(({ titulo, corpo, dados }) => ({ titulo, corpo, dados }));
    }, CASO);
    expect(mostrada).toEqual([
      {
        titulo: 'Francescato',
        corpo: 'Uma tarefa foi atribuída a você',
        dados: { rota: `#paciente/${CASO}/pendencias` },
      },
      {
        titulo: 'Francescato',
        corpo: 'Seu pedido de remarcação expirou sem resposta',
        dados: { rota: `#paciente/${CASO}/agenda-familiar/${CASO}` },
      },
      { titulo: 'Francescato', corpo: 'Há um aviso novo', dados: { rota: '#home' } },
    ]);

    await sw.evaluate(async () => {
      const escopo = self as unknown as ServiceWorkerGlobalScope & {
        provaMostradas: { dados: unknown }[];
      };
      const notificacao = { data: escopo.provaMostradas[0]?.dados, close: () => undefined };
      const evento = Object.assign(new Event('notificationclick'), {
        notification: notificacao,
        waitUntil: (promessa: Promise<unknown>) => promessa,
      });
      escopo.dispatchEvent(evento);
    });
    await expect(page).toHaveURL(new RegExp(`#paciente/${CASO}/pendencias$`));

    await page.goto(`${origem}/#regras`);
    const outra = await context.newPage();
    const pedidosOutra = await preparar(outra, 'profissional', 'granted', {
      sessao: '44444444-4444-4444-8444-444444444444',
      assinaturaCompartilhada: true,
    });
    await outra.goto(`${origem}/#regras`);
    await expect.poll(() => pedidosOutra.some((p) => p.endpoint === ENDPOINT)).toBe(true);
    await page.bringToFront();
    // No celular, "Sair" fica no menu "Mais".
    await page.getByRole('button', { name: 'Mais', exact: true }).click();
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
    expect(pedidos.some((p) => p.acao === 'remover')).toBe(false);
    expect(
      await page.evaluate(() => (window as unknown as { provaCancelada?: boolean }).provaCancelada),
    ).not.toBe(true);
    const consultasDaOutra = pedidosOutra.length;
    await outra.bringToFront();
    await outra.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => pedidosOutra.length).toBeGreaterThan(consultasDaOutra);
    expect(pedidosOutra.at(-1)).toEqual({ acao: 'consultar', endpoint: ENDPOINT });
    await expect(convite(outra)).toBeHidden();
    await sw.evaluate(() =>
      self.dispatchEvent(
        new PushEvent('push', { data: JSON.stringify({ t: 'tarefa_atribuida', r: '#home' }) }),
      ),
    );
    await expect
      .poll(() =>
        sw.evaluate(() => (self as unknown as { provaMostradas: unknown[] }).provaMostradas.length),
      )
      .toBe(4);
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
