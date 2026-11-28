import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

const caso = PACIENTE_IDS[0];
const detalhe = `/api/pacientes/${caso}`;
const caminho = `${detalhe}/exportacoes`;
const exportacao = {
  id: id(69, 1),
  finalidade: 'portabilidade_titular',
  criado_em: '2026-11-24T12:00:00Z',
  ator_usuario_id: id(69, 2),
  terceiros_reduzidos: true,
  itens: [],
  entregas: [],
};
const registro = { paciente_id: caso, exportacoes: [exportacao] };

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

async function abrir(page: Page, administrador = true) {
  await page.addInitScript((id) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', id);
  }, sessaoAdministrador.session_id);
  const consultas: string[] = [];
  await page.route('**/*', (rota) => {
    const req = rota.request();
    const url = new URL(req.url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    consultas.push(url.pathname);
    if (url.pathname === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: {
            ...sessaoAdministrador.usuario,
            perfil: administrador ? 'administrador' : 'profissional',
          },
          capacidades: administrador ? ['administrar_cadastro'] : [],
        }),
      });
    if (url.pathname === detalhe)
      return rota.fulfill({
        json: envelope({ ...pacientes.itens[0], data_nascimento: null, contatos: [] }),
      });
    if (url.pathname === caminho) return rota.fulfill({ json: envelope(registro) });
    if (url.pathname === `${caminho}/entrega`)
      return rota.fulfill({
        json: envelope({
          ...registro,
          exportacoes: [
            {
              ...exportacao,
              entregas: [
                { ato: 'entregue', criado_em: '2026-11-24T13:00:00Z', ator_usuario_id: id(69, 2) },
              ],
            },
          ],
        }),
      });
    const json = responder(url.href);
    return json ? rota.fulfill({ json }) : rota.fulfill({ status: 404, json: {} });
  });
  await page.goto(`${origem}/#paciente/${caso}/exportacao`);
  return consultas;
}

test('Exportação mantém visíveis o aviso, os dados que vão no POST e as ações a 320 px', async ({
  page,
}) => {
  await abrir(page);
  const painel = page.locator('[data-secao=exportacao]');
  const baixar = painel.getByRole('button', { name: 'Baixar índice dos registros', exact: true });
  await expect(baixar).toHaveCSS('border-radius', '999px');
  await expect(painel.getByText(/são declaração de quem entregou/)).toBeVisible();
  await expect(
    painel.getByText(/Dados de outras pessoas entraram apenas como papel e primeiro nome/),
  ).toBeVisible();
  const medidas = await painel.evaluate((no) => ({
    conteudo: no.scrollWidth,
    largura: no.clientWidth,
    documento: document.documentElement.scrollWidth,
  }));
  expect(medidas.conteudo, 'formulário e ações cabem no painel').toBe(medidas.largura);
  expect(medidas.documento).toBe(320);
  expect((await conferirAxe(page, 'Exportação — 320 px')).toleradas).toEqual([]);

  const arquivo = page.waitForEvent('download');
  await baixar.click();
  expect((await arquivo).suggestedFilename()).toBe(`exportacao-${exportacao.id.slice(0, 8)}.zip`);

  const destino = painel.getByRole('textbox', { name: 'Destinatário' });
  const proposito = painel.getByRole('textbox', { name: 'Propósito' });
  await destino.fill('Equipe fictícia');
  await proposito.fill('Conferência fictícia de registros');
  const selecao = painel.getByRole('combobox', { name: 'Finalidade' });
  await selecao.click();
  await page.getByRole('option', { name: 'Pedido do titular', exact: true }).click();
  const pedido = page.waitForRequest(
    (req) => req.method() === 'POST' && new URL(req.url()).pathname === caminho,
  );
  await painel.getByRole('button', { name: 'Registrar exportação', exact: true }).click();
  expect((await pedido).postDataJSON()).toEqual({
    finalidade: 'portabilidade_titular',
    destinatario: 'Equipe fictícia',
    proposito: 'Conferência fictícia de registros',
  });
  await expect(destino).toHaveValue('');
  await expect(proposito).toHaveValue('');
  await expect(selecao).toHaveText('Pedido do titular');

  const entrega = page.waitForRequest(
    (req) => new URL(req.url()).pathname === `${caminho}/entrega`,
  );
  await painel.getByRole('button', { name: 'Registrar que entreguei' }).click();
  expect((await entrega).postDataJSON()).toEqual({ exportacao_id: exportacao.id, ato: 'entregue' });
  await expect(painel.getByText(/Conferência de quem entregou ainda pendente/)).toBeVisible();
});

test('Profissional sem administrar cadastro não abre a Exportação por link direto', async ({
  page,
}) => {
  const consultas = await abrir(page, false);
  await expect(page.locator('#ficha-view')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Visão do caso' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.locator('[data-secao=exportacao]')).toHaveCount(0);
  expect(consultas).not.toContain(caminho);
});
