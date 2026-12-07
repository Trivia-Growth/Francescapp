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
const anamnese = `${detalhe}/anamnese`;
const anterior = 'RegistroFicticioSemEspacos'.repeat(12);
const secoes = (valor: string, data = '2026-11-18') => [
  {
    id: 'Rotina',
    camposEsperados: ['Atividade preferida'],
    respostas: [
      {
        campo: 'Atividade preferida',
        estado: 'informado',
        valor,
        fonte: 'Conversa fictícia',
        data,
      },
    ],
  },
];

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
    if (pathname === '/api/anamnese/historico/disponibilidade')
      return rota.fulfill({
        json: envelope({ disponivel: true, roteiro: ['Rotina :: Outro assunto'] }),
      });
    if (pathname === anamnese)
      return rota.fulfill({
        json:
          req.method() === 'PATCH'
            ? envelope({ versao: 3, secoes: secoes('Leitura em conjunto.', '2026-11-19') })
            : envelope({ versao: 2, secoes: secoes('Leitura em conjunto.') }),
      });
    if (pathname === `${anamnese}/historico`)
      return rota.fulfill({
        json: envelope({ versao: 1, criado_em: '2026-11-10T12:00:00Z', secoes: secoes(anterior) }),
      });
    const json = responder(req.url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await pagina.goto(`${origem}/#paciente/${caso}/anamnese`);
  return consultas;
}

test('Anamnese conserva histórico integral, fonte e data no envio a 320 px', async ({ page }) => {
  await preparar(page);
  const painel = page.locator('[data-secao=anamnese]');
  const titulo = 'Rotina — Atividade preferida';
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
  await expect(painel.getByRole('textbox', { name: 'Fonte' })).toHaveCSS('border-radius', '10px');
  await conferirAlinhamentoDaData(painel.locator('[data-aprimorada=data]'));
  const salvar = painel.getByRole('button', { name: 'Salvar anamnese', exact: true });
  expect(await salvar.evaluate((no) => no.getBoundingClientRect().height)).toBeGreaterThanOrEqual(
    44,
  );

  const leitura = page.waitForRequest(
    (req) => new URL(req.url()).pathname === `${anamnese}/historico`,
  );
  await painel.getByRole('button', { name: 'Consultar histórico', exact: true }).click();
  await leitura;
  await expect(painel.getByText(/Versão 1 — 10\/11\/2026, 09:00:00/)).toBeVisible();
  const trecho = painel.getByText(anterior, { exact: false });
  await expect(trecho).toBeVisible();
  await expect(trecho).toContainText('Conversa fictícia — 18/11/2026');
  const medidas = await trecho.evaluate((no) => ({
    texto: no.scrollWidth,
    disponivel: no.clientWidth,
    documento: document.documentElement.scrollWidth,
  }));
  expect(medidas.texto, 'histórico cabe sem cortar o texto').toBe(medidas.disponivel);
  expect(medidas.documento).toBe(320);
  expect((await conferirAxe(page, 'Anamnese e histórico — 320 px')).toleradas).toEqual([]);

  const data = painel.getByRole('textbox', { name: 'Data', exact: true });
  await data.fill('19/11/2026');
  const pedido = page.waitForRequest(
    (req) => req.method() === 'PATCH' && new URL(req.url()).pathname === anamnese,
  );
  await salvar.click();
  expect((await pedido).postDataJSON()).toMatchObject({
    versao_esperada: 2,
    secoes: secoes('Leitura em conjunto.', '2026-11-19'),
  });
  await expect(data).toHaveValue('19/11/2026');
});

test('Família não abre a Anamnese interna nem consulta histórico por link direto', async ({
  page,
}) => {
  const consultas = await preparar(page, true);
  const ficha = page.locator('#ficha-view');
  await expect(ficha.getByRole('tab', { name: 'Dados da pessoa acompanhada' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(ficha.getByRole('heading', { name: 'Anamnese de coordenação' })).toHaveCount(0);
  expect(consultas.some((pedido) => pedido.includes('/anamnese'))).toBe(false);
});
