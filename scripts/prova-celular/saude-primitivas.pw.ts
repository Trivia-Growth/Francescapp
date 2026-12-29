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
const detalhe = `/api/pacientes/${caso}`;
const caminho = `${detalhe}/saude`;
const registro = {
  id: 'registro-ficticio',
  tipo: 'avaliacao',
  descricao: 'Registro fictício de acompanhamento.',
  origem: 'Conversa de acompanhamento',
  natureza: 'relato_leigo',
  data: '2026-11-18',
  situacao: 'hipotese',
};

async function preparar(pagina: Page, familia = false) {
  const modo = familia ? 'familiar' : 'tecnica';
  await pagina.addInitScript(
    ({ id, modo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(
        modo === 'tecnica' ? 'fluxo-tecnico' : 'fluxo-familiar',
        'AAAAAAAAAAAAAAAAAAAAAA',
      );
      sessionStorage.setItem(`sessao-${modo}`, id);
    },
    { id: sessaoAdministrador.session_id, modo },
  );
  const consultas: string[] = [];
  await pagina.route('**/*', (rota) => {
    const req = rota.request();
    const { origin, pathname } = new URL(req.url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    consultas.push(pathname);
    if (['/api/sessao', '/api/familiar/sessao'].includes(pathname))
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil: familia ? 'familia' : 'profissional' },
          capacidades: [],
        }),
      });
    if (pathname === detalhe || pathname === `/api/familiar/pacientes/${caso}`)
      return rota.fulfill({
        json: envelope({ ...pacientes.itens[0], data_nascimento: null, contatos: [] }),
      });
    if (pathname === '/api/familiar/pacientes') return rota.fulfill({ json: envelope(pacientes) });
    if (pathname === caminho)
      return rota.fulfill({
        json:
          req.method() === 'PATCH'
            ? envelope({ versao: 3, registros: [{ ...registro, data: '2026-11-19' }] })
            : envelope({ versao: 2, registros: [registro] }),
      });
    const json = responder(req.url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await pagina.goto(`${origem}/#paciente/${caso}/saude`);
  return consultas;
}

test('Saúde mantém hipótese e relato identificados e envia os valores visíveis a 320 px', async ({
  page,
}) => {
  await preparar(page);
  const painel = page.locator('[data-secao=saude]');
  const titulo = 'Avaliação — Relato de quem convive — Hipótese';
  await painel.getByRole('button', { name: 'Editar histórico de saúde' }).click();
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
  await expect(grupo.getByRole('textbox', { name: 'Origem' })).toHaveCSS('border-radius', '8px');
  await conferirAlinhamentoDaData(grupo.locator('[data-aprimorada=data]'));
  const medida = await painel.evaluate((no) => ({
    largura: no.clientWidth,
    conteudo: no.scrollWidth,
    documento: document.documentElement.scrollWidth,
  }));
  expect(medida.conteudo, 'registro cabe no painel de Saúde').toBe(medida.largura);
  expect(medida.documento).toBe(320);
  expect((await conferirAxe(page, 'Histórico de saúde — 320 px')).toleradas).toEqual([]);
  const data = grupo.getByRole('textbox', { name: 'Data', exact: true });
  await data.fill('19/11/2026');
  const pedido = page.waitForRequest(
    (req) => req.method() === 'PATCH' && new URL(req.url()).pathname === caminho,
  );
  await painel.getByRole('button', { name: 'Salvar histórico de saúde' }).click();
  expect((await pedido).postDataJSON()).toMatchObject({
    versao_esperada: 2,
    registros: [{ ...registro, data: '2026-11-19' }],
  });
  await expect(painel.getByRole('textbox', { name: 'Data', exact: true })).toHaveValue(
    '19/11/2026',
  );
});

test('Família não abre o Histórico de saúde interno nem consulta a rota técnica', async ({
  page,
}) => {
  const consultas = await preparar(page, true);
  const ficha = page.locator('#ficha-view');
  await expect(ficha.getByRole('tab', { name: 'Dados da pessoa acompanhada' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(ficha.getByRole('heading', { name: 'Histórico de saúde' })).toHaveCount(0);
  expect(consultas).not.toContain(caminho);
});
