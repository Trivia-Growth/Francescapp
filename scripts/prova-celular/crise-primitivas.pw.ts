import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { criarErroPublico } from '../../packages/contracts/src/comum.js';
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
const detalhe = `/api/pacientes/${caso}`;
const caminho = `${detalhe}/plano-crise`;
const plano = {
  registro_id: id(52, 1),
  versao: 2,
  aprovacao: null,
  conteudo: {
    responsaveis: [
      {
        id: 'resp-fixture',
        nome: 'Pessoa Fictícia',
        papel: 'Coordenação',
        contato: 'cuidado@exemplo.test',
      },
    ],
    contatos: [
      {
        id: 'contato-fixture',
        descricao: 'Contato fictício de referência',
        telefone: '(11) 0000-0000',
      },
    ],
    limites_servico: 'Registro fictício para verificar a interface.',
    data_revisao: '2026-12-08',
  },
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript((id) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', id);
  }, sessaoAdministrador.session_id);
  await page.route('**/*', (rota) => {
    const req = rota.request();
    const { origin, pathname } = new URL(req.url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    if (pathname === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil: 'profissional' },
          capacidades: [],
        }),
      });
    if (pathname === detalhe)
      return rota.fulfill({
        json: envelope({ ...pacientes.itens[0], data_nascimento: null, contatos: [] }),
      });
    if (pathname === caminho)
      return rota.fulfill({
        json:
          req.method() === 'PATCH'
            ? envelope({
                ...plano,
                versao: 3,
                conteudo: { ...plano.conteudo, data_revisao: '2026-12-09' },
              })
            : envelope(plano),
      });
    if (pathname === `${caminho}/aprovacao`)
      return rota.fulfill({
        status: 403,
        json: criarErroPublico('sem_permissao', id(52, 8)),
      });
    const json = responder(req.url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await page.goto(`${origem}/#paciente/${caso}/crise`);
});

test('Plano de crise mantém avisos e envia a data de revisão exibida a 320 px', async ({
  page,
}) => {
  const painel = page.locator('[data-secao=crise]');
  await expect(
    painel.getByText('Versão 2 ainda sem aprovação do case manager habilitado.', { exact: true }),
  ).toBeVisible();
  for (const titulo of ['Responsável', 'Contato de urgência']) {
    const grupo = painel.getByRole('group', { name: titulo, exact: true });
    await expect(grupo).toBeVisible();
    const tituloVisivel = grupo.getByText(titulo, { exact: true }).and(grupo.locator('p, span'));
    const alinhamento = await tituloVisivel.evaluate((no) => {
      const cartao = no.closest('fieldset');
      if (!cartao) throw new Error('Título sem grupo de campos.');
      return {
        inicio: no.getBoundingClientRect().top - cartao.getBoundingClientRect().top,
        recuo: Number.parseFloat(getComputedStyle(cartao).paddingTop),
      };
    });
    expect(alinhamento.inicio, 'título dentro do recuo superior do cartão').toBeGreaterThanOrEqual(
      alinhamento.recuo,
    );
  }
  await expect(painel.getByRole('textbox', { name: 'Nome', exact: true })).toHaveCSS(
    'border-radius',
    '999px',
  );
  await conferirAlinhamentoDaData(painel.locator('[data-aprimorada=data]'));
  const medidas = await painel.evaluate((no) => ({
    largura: no.clientWidth,
    conteudo: no.scrollWidth,
    documento: document.documentElement.scrollWidth,
  }));
  expect(medidas.conteudo, 'grupos cabem no painel do Plano de crise').toBe(medidas.largura);
  expect(medidas.documento).toBe(320);
  expect(
    (await conferirAxe(page, 'Plano de crise — versão em revisão a 320 px')).toleradas,
  ).toEqual([]);

  const data = painel.getByRole('textbox', { name: 'Data de revisão', exact: true });
  await data.fill('09/12/2026');
  const pedido = page.waitForRequest(
    (req) => req.method() === 'PATCH' && new URL(req.url()).pathname === caminho,
  );
  await painel.getByRole('button', { name: 'Salvar plano de crise' }).click();
  expect((await pedido).postDataJSON()).toMatchObject({
    versao_esperada: 2,
    conteudo: { ...plano.conteudo, data_revisao: '2026-12-09' },
  });
  await expect(data).toHaveValue('09/12/2026');
});

test('Recusa de aprovação mantém o plano aberto e identifica a habilitação exigida', async ({
  page,
}) => {
  const painel = page.locator('[data-secao=crise]');
  const pedido = page.waitForRequest(
    (req) => req.method() === 'POST' && new URL(req.url()).pathname === `${caminho}/aprovacao`,
  );
  await painel.getByRole('button', { name: 'Aprovar esta versão' }).click();
  expect((await pedido).postDataJSON()).toEqual({ registro_id: plano.registro_id, versao: 2 });
  await expect(painel.getByText(/Aprovação exige ser o case manager atual/)).toBeVisible();
  await expect(
    painel.getByText('Versão 2 ainda sem aprovação do case manager habilitado.', { exact: true }),
  ).toBeVisible();
  expect(
    (await conferirAxe(page, 'Plano de crise — aprovação recusada a 320 px')).toleradas,
  ).toEqual([]);
});
