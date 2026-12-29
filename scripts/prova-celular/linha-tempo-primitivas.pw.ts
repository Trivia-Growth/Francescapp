import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';
import { conferirAlinhamentoDaData } from './controles-nativos.js';

const caso = PACIENTE_IDS[0];
const detalhe = `/api/pacientes/${caso}`;
const caminho = `${detalhe}/linha-tempo`;
const area = 'AreaFicticiaSemEspacos'.repeat(5);
const item = {
  id: id(67, 1),
  registro_id: id(68, 1),
  fonte: 'diario',
  subtipo: null,
  tipo_evento: 'registro',
  registrado_em: '2026-11-24T12:00:00Z',
  aconteceu_em: '2026-11-23',
  autor_usuario_id: null,
  audiencia: 'equipe_e_familia',
  versao: 1,
  objetivo_id: null,
  area,
  detalhe: {},
};
const retificacao = {
  ...item,
  id: id(67, 2),
  fonte: 'documento',
  tipo_evento: 'retificacao',
  aconteceu_em: null,
  audiencia: 'equipe',
  area: null,
  detalhe: { estado: 'indisponivel' },
};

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

async function abrir(page: Page, familia = false) {
  const modo = familia ? 'familiar' : 'tecnica';
  await page.addInitScript(
    ({ id, modo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(
        modo === 'familiar' ? 'fluxo-familiar' : 'fluxo-tecnico',
        'AAAAAAAAAAAAAAAAAAAAAA',
      );
      sessionStorage.setItem(`sessao-${modo}`, id);
    },
    { id: sessaoAdministrador.session_id, modo },
  );
  const consultas: string[] = [];
  await page.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    consultas.push(url.pathname);
    if (['/api/sessao', '/api/familiar/sessao'].includes(url.pathname))
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil: familia ? 'familia' : 'profissional' },
          capacidades: [],
        }),
      });
    if (url.pathname === detalhe || url.pathname === `/api/familiar/pacientes/${caso}`)
      return rota.fulfill({
        json: envelope({ ...pacientes.itens[0], data_nascimento: null, contatos: [] }),
      });
    if (url.pathname === '/api/familiar/pacientes')
      return rota.fulfill({ json: envelope(pacientes) });
    if (url.pathname === `${detalhe}/vinculo`)
      return rota.fulfill({ json: envelope({ paciente_id: caso }) });
    if (url.pathname === '/api/meus-casos')
      return rota.fulfill({
        json: envelope({
          casos: [{ paciente_id: caso, paciente_nome: pacientes.itens[0].nome, papel: 'atuo' }],
          motivos_disponiveis: false,
          revisao_disponivel: false,
        }),
      });
    if (url.pathname === caminho)
      return rota.fulfill({
        json: envelope({
          paciente_id: caso,
          papel: 'colaborador',
          itens: [item, retificacao],
          proximo_cursor: null,
        }),
      });
    const json = responder(url.href);
    return json ? rota.fulfill({ json }) : rota.fulfill({ status: 404, json: {} });
  });
  await page.goto(`${origem}/#paciente/${caso}/linha-tempo`);
  return consultas;
}

test('Linha do tempo distingue datas e mostra um nome de área longo por inteiro a 320 px', async ({
  page,
}) => {
  await abrir(page);
  const painel = page.locator('[data-secao=linha-tempo]');
  const lista = painel.getByRole('list', { name: 'Registros na linha do tempo' });
  const publicado = lista.getByRole('listitem').filter({ hasText: 'Aconteceu em 23/11/2026' });
  await expect(publicado.getByText('Registrado em 24/11/2026', { exact: true })).toBeVisible();
  await expect(publicado.getByText('Visível também para a família', { exact: true })).toBeVisible();

  const retificado = lista.getByRole('listitem').filter({ hasText: 'Retificado' });
  await expect(retificado.getByText('Conteúdo indisponível')).toBeVisible();
  await expect(retificado.getByText(/Aconteceu em/)).toHaveCount(0);
  await expect(retificado.getByText(/Visível também/)).toHaveCount(0);
  await conferirAlinhamentoDaData(painel.locator('[data-aprimorada=data]'));

  const medidas = await publicado.getByText(`Área: ${area}`, { exact: true }).evaluate((no) => ({
    conteudo: no.scrollWidth,
    largura: no.clientWidth,
    documento: document.documentElement.scrollWidth,
  }));
  expect(medidas.conteudo, 'nome inteiro da área cabe no registro').toBe(medidas.largura);
  expect(medidas.documento).toBe(320);
  expect((await conferirAxe(page, 'Linha do tempo com registros — 320 px')).toleradas).toEqual([]);

  await page.setViewportSize({ width: 1440, height: 900 });
  const topo = await painel
    .getByRole('textbox', { name: 'Registrado a partir de', exact: true })
    .evaluate((campo) => campo.getBoundingClientRect().top);
  for (const nome of ['Tipo de registro', 'Área']) {
    const selecao = await painel
      .getByRole('combobox', { name: nome, exact: true })
      .evaluate((controle) => controle.getBoundingClientRect().top);
    expect(selecao, `alinhamento vertical do filtro ${nome}`).toBeCloseTo(topo, 0);
  }
});

test('Família não abre a Linha do tempo técnica por link direto', async ({ page }) => {
  const consultas = await abrir(page, true);
  await expect(page.getByRole('tab', { name: 'Dados da pessoa acompanhada' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.locator('[data-secao=linha-tempo]')).toHaveCount(0);
  expect(consultas).not.toContain(caminho);
});
