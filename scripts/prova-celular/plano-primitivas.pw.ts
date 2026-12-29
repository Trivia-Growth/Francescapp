import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';
import { conferirAlinhamentoDaData } from './controles-nativos.js';

let servidor: ViteDevServer | undefined;
let origem: string;

test.use({
  viewport: { width: 320, height: 844 },
  serviceWorkers: 'block',
  timezoneId: 'America/Sao_Paulo',
  reducedMotion: 'reduce',
});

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

const caso = PACIENTE_IDS[0];
const plano = `/api/pacientes/${caso}/plano`;
const objetivo = {
  objetivo_id: id(52, 1),
  ator_usuario_id: sessaoAdministrador.usuario.id,
  data: '2026-11-18T12:00:00Z',
  versao: 1,
  visibilidade: 'publica',
  objetivo: {
    descricao: 'Organizar uma rotina de leitura',
    area: 'Cuidado',
    responsavel: 'Equipe do caso',
    situacaoInicial: 'Horário em definição',
    observacaoProgresso: 'RegistroFicticioSemEspacos'.repeat(10),
    dataRevisao: '2026-12-01',
    estado: 'em andamento',
  },
};
const privado = {
  ...objetivo,
  objetivo_id: id(52, 2),
  visibilidade: 'interna',
  objetivo: { ...objetivo.objetivo, descricao: 'Objetivo interno fictício' },
};

async function preparar(pagina: Page, perfil: 'profissional' | 'familia') {
  const modo = perfil === 'familia' ? 'familiar' : 'tecnica';
  await pagina.addInitScript(
    ({ modo, id }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(
        modo === 'tecnica' ? 'fluxo-tecnico' : 'fluxo-familiar',
        'AAAAAAAAAAAAAAAAAAAAAA',
      );
      sessionStorage.setItem(`sessao-${modo}`, id);
    },
    { modo, id: sessaoAdministrador.session_id },
  );
  const caminhoPaciente = modo === 'familiar' ? '/api/familiar/pacientes' : '/api/pacientes';
  const consultas: Array<{ metodo: string; caminho: string }> = [];
  await pagina.route('**/*', (rota) => {
    const requisicao = rota.request();
    const { origin, pathname } = new URL(requisicao.url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    consultas.push({ metodo: requisicao.method(), caminho: pathname });
    if (['/api/sessao', '/api/familiar/sessao'].includes(pathname))
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil },
          capacidades: [],
        }),
      });
    if (pathname === `${caminhoPaciente}/${caso}`)
      return rota.fulfill({
        json: envelope({ ...pacientes.itens[0], data_nascimento: null, contatos: [] }),
      });
    if (pathname === '/api/familiar/pacientes') return rota.fulfill({ json: envelope(pacientes) });
    if (pathname === plano)
      return rota.fulfill({
        json: envelope({
          itens: perfil === 'familia' ? [objetivo] : [objetivo, privado],
          proximo_cursor: null,
        }),
      });
    if (pathname === `${plano}/${objetivo.objetivo_id}/historico`)
      return rota.fulfill({
        json: envelope({
          itens: [{ ...objetivo, objetivo: { ...objetivo.objetivo, dataRevisao: '2026-11-28' } }],
          proximo_cursor: null,
        }),
      });
    const resposta = responder(requisicao.url());
    return resposta
      ? rota.fulfill({ json: resposta })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await pagina.goto(`${origem}/#paciente/${caso}/plano`);
  return consultas;
}

test('Plano mantém o objetivo completo e envia a data e o estado exibidos ao revisar', async ({
  page,
}) => {
  await preparar(page, 'profissional');
  const painel = page.locator('[data-secao=plano]');
  const cartao = painel.getByRole('article').filter({ hasText: objetivo.objetivo.descricao });
  await expect(cartao.getByRole('heading')).toHaveText(objetivo.objetivo.descricao);
  await expect(cartao.getByText('01/12/2026', { exact: true })).toBeVisible();
  await expect(cartao.getByText('em andamento', { exact: true })).toHaveCSS(
    'border-radius',
    '999px',
  );
  const progresso = cartao.getByText(objetivo.objetivo.observacaoProgresso, { exact: true });
  const medidas = await progresso.evaluate((no) => ({
    visivel: no.clientWidth,
    conteudo: no.scrollWidth,
    documento: document.documentElement.scrollWidth,
  }));
  expect(medidas.conteudo, 'progresso inteiro na largura do cartão').toBe(medidas.visivel);
  expect(medidas.documento).toBe(320);

  await cartao.getByRole('button', { name: 'Revisar objetivo' }).click();
  const formulario = painel.locator('form');
  await expect(formulario).toBeVisible();
  await expect(formulario.getByRole('textbox', { name: 'Área', exact: true })).toHaveCSS(
    'border-radius',
    '8px',
  );
  await expect(formulario.getByRole('button', { name: 'Salvar revisão' })).toHaveCSS(
    'min-height',
    '44px',
  );
  await conferirAlinhamentoDaData(formulario.locator('[data-aprimorada=data]').first());
  expect((await conferirAxe(page, 'Plano de cuidado — revisão a 320 px')).toleradas).toEqual([]);

  await formulario
    .getByRole('textbox', { name: 'Data de revisão', exact: true })
    .fill('07/12/2026');
  await formulario.getByRole('combobox', { name: 'Estado', exact: true }).click();
  await formulario.getByRole('option', { name: 'atingido', exact: true }).click();
  await formulario.getByRole('textbox', { name: 'Motivo da revisão' }).fill('Revisão fictícia');
  let liberar = () => {};
  const resposta = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  const caminho = `${plano}/${objetivo.objetivo_id}`;
  await page.route(`**${caminho}`, async (rota) => {
    await resposta;
    return rota.fulfill({ json: envelope({ ...objetivo, visibilidade: 'interna', versao: 2 }) });
  });
  const pedido = page.waitForRequest(
    (req) => req.method() === 'PATCH' && new URL(req.url()).pathname === caminho,
  );
  try {
    await formulario.getByRole('button', { name: 'Salvar revisão' }).click();
    expect((await pedido).postDataJSON()).toMatchObject({
      versao_esperada: 1,
      motivo: 'Revisão fictícia',
      visibilidade: 'interna',
      objetivo: { dataRevisao: '2026-12-07', estado: 'atingido' },
    });
    const salvar = formulario.getByRole('button', { name: 'Salvar revisão' });
    await expect(salvar).toBeDisabled();
    await expect(salvar).toHaveAttribute('aria-busy', 'true');
    await expect(salvar.locator('.loading-indicator')).toHaveCount(0);
  } finally {
    liberar();
  }
  await expect(formulario).toHaveCount(0);
});

test('Família lê o objetivo público sem consultar catálogo, histórico ou escrita', async ({
  page,
}) => {
  const consultas = await preparar(page, 'familia');
  const painel = page.locator('[data-secao=plano]');
  await expect(painel.getByRole('heading', { name: objetivo.objetivo.descricao })).toBeVisible();
  await expect(painel.getByText('01/12/2026', { exact: true })).toBeVisible();
  await expect(painel.getByText(privado.objetivo.descricao, { exact: true })).toHaveCount(0);
  for (const nome of [
    'Adicionar objetivo',
    'Revisar objetivo',
    'Aprovar esta versão',
    'Consultar histórico',
  ])
    await expect(painel.getByRole('button', { name: nome })).toHaveCount(0);
  expect(consultas.filter(({ caminho }) => caminho.startsWith(plano))).toEqual([
    { metodo: 'GET', caminho: plano },
  ]);
  expect(
    consultas.some(
      ({ caminho }) =>
        caminho.startsWith('/api/admin/') || caminho.startsWith('/api/plano/reserva'),
    ),
  ).toBe(false);
  expect((await conferirAxe(page, 'Plano de cuidado — Família a 320 px')).toleradas).toEqual([]);
});

test('Plano põe as ações na mesma linha e formata a revisão no histórico', async ({ page }) => {
  await preparar(page, 'profissional');
  const cartao = page.getByRole('article').filter({ hasText: objetivo.objetivo.descricao });
  const revisar = cartao.getByRole('button', { name: 'Revisar objetivo' });
  const historico = cartao.getByRole('button', { name: 'Consultar histórico' });
  await expect(revisar).toBeVisible();
  await expect(historico).toBeVisible();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const [a, b] = await Promise.all([revisar.boundingBox(), historico.boundingBox()]);
    if (!a || !b) throw new Error('Ações do objetivo sem caixa visível.');
    expect(b.y, `revisão e histórico na mesma linha a ${width} px`).toBeCloseTo(a.y, 0);
    expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
  }
  await historico.click();
  await cartao.locator('summary').filter({ hasText: 'Ver objetivo na versão 1' }).click();
  await expect(cartao.locator('.historico-meta time[datetime="2026-11-28"]')).toHaveText(
    '28/11/2026',
  );
});
