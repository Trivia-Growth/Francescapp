import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import type { SinalOperacional } from '../../packages/contracts/src/pendencia.js';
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
const detalhe = `/api/pacientes/${caso}`;
const caminho = `${detalhe}/pendencias`;
const motivo = 'OrigemFicticiaSemEspacos'.repeat(10);
const sinal: SinalOperacional = {
  paciente_id: caso,
  estado: 'atencao_operacional',
  acordo: {
    versao: 1,
    dias_entre_atualizacoes: 14,
    dias_antecedencia_revisao: 7,
    dias_retorno_encaminhamento: 21,
    proxima_revisao_em: '2026-12-08',
  },
  ultima_atualizacao_em: '2026-11-18T12:00:00Z',
  pendencias: [
    {
      tipo: 'revisao_proxima',
      chave_origem: 'revisao-ficticia',
      motivo,
      desde: '2026-11-28',
      estado: 'aberta',
      atribuido_usuario_id: null,
      tratada_em: null,
    },
  ],
  perfil_escrita_acordo: true,
};

async function preparar(pagina: Page, perfil: 'administrador' | 'profissional') {
  await pagina.addInitScript((id) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', id);
  }, sessaoAdministrador.session_id);

  const consultas: string[] = [];
  await pagina.route('**/*', (rota) => {
    const req = rota.request();
    const { origin, pathname } = new URL(req.url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    consultas.push(pathname);
    if (pathname === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil },
          capacidades: perfil === 'administrador' ? sessaoAdministrador.capacidades : [],
        }),
      });
    if (pathname === detalhe)
      return rota.fulfill({
        json: envelope({
          id: caso,
          nome: pacientes.itens[0].nome,
          nome_preferencia: pacientes.itens[0].nome_preferencia,
          versao: 3,
          data_nascimento: null,
          contatos: [],
          ...(perfil === 'administrador' ? { acompanhamento: [] } : {}),
        }),
      });
    if (pathname === caminho)
      return rota.fulfill({
        json: envelope({ ...sinal, perfil_escrita_acordo: perfil === 'administrador' }),
      });
    if (pathname === `${caminho}/acordo`)
      return rota.fulfill({
        json: envelope({
          ...sinal,
          acordo: { ...sinal.acordo, proxima_revisao_em: '2026-12-09', versao: 2 },
        }),
      });
    if (pathname === `${detalhe}/plano`)
      return rota.fulfill({ json: envelope({ itens: [], proximo_cursor: null }) });
    if (pathname === `${detalhe}/tarefas`) return rota.fulfill({ json: envelope([]) });
    if (pathname === `${detalhe}/anamnese`) return rota.fulfill({ json: envelope(null) });
    if (pathname === `${detalhe}/ficha-plantao/pendencias`)
      return rota.fulfill({ json: envelope({ pendencias: [] }) });
    const json = responder(req.url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  return consultas;
}

test('Visão e Pendências conservam o motivo integral e a data confirmada pelo formulário', async ({
  page,
}) => {
  await preparar(page, 'administrador');
  await page.goto(`${origem}/#paciente/${caso}/visao`);
  const painel = page.getByRole('tabpanel');
  const resumo = painel.locator('[data-bloco=pendencias]');
  await resumo.scrollIntoViewIfNeeded();
  await expect(resumo.getByText(motivo, { exact: false })).toBeVisible();
  expect((await conferirAxe(page, 'Visão do caso — 320 px')).toleradas).toEqual([]);
  await resumo.getByRole('link', { name: 'Ver em Pendências' }).click();
  await expect(painel.getByRole('heading', { name: 'Pendências do caso' })).toBeVisible();

  const conteudo = painel.getByText(motivo, { exact: true });
  const medidas = await conteudo.evaluate((no) => ({
    largura: no.clientWidth,
    texto: no.scrollWidth,
    documento: document.documentElement.scrollWidth,
  }));
  expect(medidas.texto, 'motivo em linhas dentro do cartão').toBe(medidas.largura);
  expect(medidas.documento).toBe(320);
  await expect(painel.locator('[class^=pendencia-], [class*=" pendencia-"]')).toHaveCount(0);
  await expect(painel.getByText('Situação: Aberta', { exact: true })).toHaveCSS(
    'border-radius',
    '999px',
  );

  await painel.getByRole('link', { name: 'Editar periodicidade' }).click();
  await expect(painel.getByRole('heading', { name: 'Preferências do caso' })).toBeVisible();
  const botao = painel.getByRole('button', { name: 'Salvar periodicidade' });
  await expect(botao).toHaveCSS('border-radius', '8px');
  await conferirAlinhamentoDaData(painel.locator('[data-aprimorada=data]'));
  expect((await conferirAxe(page, 'Preferências do caso — 320 px')).toleradas).toEqual([]);
  const data = painel.getByRole('textbox', { name: 'Revisão do caso acordada', exact: true });
  await data.fill('09/12/2026');
  const envio = page.waitForRequest(
    (req) => req.method() === 'PUT' && new URL(req.url()).pathname === `${caminho}/acordo`,
  );
  await botao.click();
  expect((await envio).postDataJSON()).toMatchObject({
    versao_esperada: 1,
    proxima_revisao_em: '2026-12-09',
  });
  await expect(data).toHaveValue('09/12/2026');
});

test('Profissional lê a periodicidade sem permissão de alterá-la', async ({ page }) => {
  const consultas = await preparar(page, 'profissional');
  await page.goto(`${origem}/#paciente/${caso}/pendencias`);
  const painel = page.getByRole('tabpanel');
  await expect(painel.getByRole('definition').filter({ hasText: 'A cada 14 dias' })).toBeVisible();
  await expect(painel.getByRole('link', { name: 'Editar periodicidade' })).toHaveCount(0);
  await page.goto(`${origem}/#paciente/${caso}/preferencias`);
  await expect(painel.getByRole('definition').filter({ hasText: 'A cada 14 dias' })).toBeVisible();
  await expect(painel.getByRole('button', { name: 'Salvar periodicidade' })).toHaveCount(0);
  expect(consultas).not.toContain(`${caminho}/acordo`);
});

test('Atribuir a permanece visível e alinhado ao seletor na linha das ações', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await preparar(page, 'administrador');
  await page.goto(`${origem}/#paciente/${caso}/pendencias`);
  const painel = page.getByRole('tabpanel');
  const rotulo = painel.getByText('Atribuir a', { exact: true });
  const seletor = painel.getByRole('combobox', { name: 'Atribuir a' });
  const reconhecer = painel.getByRole('button', { name: 'Reconhecer' });
  await expect(rotulo).toBeVisible();
  await expect(seletor).toBeVisible();
  await expect(reconhecer).toBeVisible();
  const [a, b, c] = await Promise.all([
    rotulo.boundingBox(),
    seletor.boundingBox(),
    reconhecer.boundingBox(),
  ]);
  if (!a || !b || !c) throw new Error('Controles de tratativa sem caixa visível.');
  expect(b.x, 'rótulo ao lado do seletor').toBeGreaterThanOrEqual(a.x + a.width);
  expect(a.y + a.height / 2, 'centro vertical do rótulo').toBeCloseTo(b.y + b.height / 2, 0);
  expect(c.y + c.height / 2, 'centro vertical da ação').toBeCloseTo(b.y + b.height / 2, 0);
});
