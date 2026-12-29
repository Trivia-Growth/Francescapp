import { resolve } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

/* Fatia 10s: Cadastro, Documentos, Acesso da família, revogação de vínculo e Dados do
 * paciente da família com as primitivas do Sistema. Dados fictícios, sem tráfego externo. */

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
// Orca 27: a seção usa o vínculo de conta Família (o convite por e-mail segue desligado).
const rotaFamilia = '/api/vinculo-familia';
const rotaRevogacaoFamilia = '/api/vinculo-familia/revogacao';
const paciente = {
  id: caso,
  nome: 'Ângela Souza Ficcional',
  nome_preferencia: 'Gela',
  versao: 3,
  data_nascimento: '1958-03-14',
  contatos: [],
  acompanhamento: [
    {
      versao: 1,
      situacao: 'ativo',
      responsavel_id: id(12, 1),
      responsavel_ativo: true,
      ator_id: id(12, 1),
      criado_em: '2026-10-02T13:00:00.000Z',
      motivo: null,
    },
  ],
};
const documento = {
  documento_id: id(18, 1),
  registro_id: id(18, 2),
  versao: 2,
  categoria: 'Laudo',
  origem: 'Clínica fictícia',
  data_documento: '2026-10-15',
  audiencia: 'equipe',
  estado: 'disponivel',
  nome_visivel: 'laudo-ficticio-de-acompanhamento-com-nome-longo.pdf',
  drive_file_id: 'arquivo-ficticio',
};
const acessoFamilia = {
  acesso_id: id(19, 2),
  nome: 'Helena Fictícia',
  email: 'helena@example.test',
  concedido_em: '2026-11-02T12:00:00.000Z',
  revogada_em: null,
};

const acessoEncerrado = {
  acesso_id: id(19, 4),
  nome: null,
  email: null,
  concedido_em: '2026-10-03T12:00:00.000Z',
  revogada_em: '2026-10-20T12:00:00.000Z',
};

/** Classes do CSS legado que esta família usava. Nenhuma pode voltar ao DOM. */
const LEGADAS = [
  'ficha-dados',
  'caso-resumo',
  'visao-lista',
  'visao-aviso',
  'loading-indicator',
  'list-loading',
  'documentos-envio',
  'documento-item',
  'documentos-lista',
  'secao-documentos',
  'lista-registros',
];

async function preparar(pagina: Page, secao: string, familia = false) {
  const modo = familia ? 'familiar' : 'tecnica';
  await pagina.addInitScript(
    ({ sid, modo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(
        modo === 'tecnica' ? 'fluxo-tecnico' : 'fluxo-familiar',
        'AAAAAAAAAAAAAAAAAAAAAA',
      );
      sessionStorage.setItem(`sessao-${modo}`, sid);
    },
    { sid: sessaoAdministrador.session_id, modo },
  );
  const consultas: string[] = [];
  let familiaRevogada = false;
  const pacienteFamiliar = {
    id: caso,
    nome: paciente.nome,
    nome_preferencia: null,
    versao: paciente.versao,
  };
  await pagina.route('**/*', (rota) => {
    const req = rota.request();
    const { origin, pathname } = new URL(req.url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    consultas.push(`${req.method()} ${pathname}`);
    if (['/api/sessao', '/api/familiar/sessao'].includes(pathname))
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: {
            ...sessaoAdministrador.usuario,
            perfil: familia ? 'familia' : 'administrador',
          },
          capacidades: familia ? [] : sessaoAdministrador.capacidades,
        }),
      });
    // A abertura da ficha confirma o vínculo na página autorizada antes de resolver a seção.
    if (familia && req.method() === 'GET' && pathname === '/api/familiar/pacientes')
      return rota.fulfill({ json: envelope({ itens: [pacienteFamiliar], proximo_cursor: null }) });
    if (pathname === `/api/familiar/pacientes/${caso}`)
      return rota.fulfill({ json: envelope(pacienteFamiliar) });
    if (pathname === detalhe) return rota.fulfill({ json: envelope(paciente) });
    if (pathname === '/api/pacientes/edicao/reserva/encerrar')
      return rota.fulfill({ json: envelope({ estado: 'vazia' }) });
    if (pathname === '/api/documentos/disponibilidade')
      return rota.fulfill({ json: envelope({ disponivel: true, categorias: ['Laudo'] }) });
    if (pathname === `${detalhe}/documentos`)
      return rota.fulfill({ json: envelope({ documentos: [documento] }) });
    if (pathname === rotaRevogacaoFamilia && req.method() === 'POST') {
      familiaRevogada = true;
      return rota.fulfill({
        json: envelope({ acesso_id: acessoFamilia.acesso_id, repeticao: false }),
      });
    }
    if (pathname === rotaFamilia) {
      const acesso = familiaRevogada
        ? { ...acessoFamilia, revogada_em: '2026-12-12T13:00:00.000Z' }
        : acessoFamilia;
      return rota.fulfill({ json: envelope({ itens: [acesso, acessoEncerrado] }) });
    }
    const json = responder(req.url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await pagina.goto(`${origem}/#paciente/${caso}/${secao}`);
  return consultas;
}

async function conferirPainel(pagina: Page, rotulo: string) {
  const painel = pagina.locator('#ficha-painel');
  const medida = await painel.evaluate((no, legadas) => {
    return {
      largura: no.clientWidth,
      conteudo: no.scrollWidth,
      documento: document.documentElement.scrollWidth,
      legadas: legadas.filter((classe) => no.querySelector(`.${classe}`)),
    };
  }, LEGADAS);
  expect(medida.legadas, `${rotulo}: classes legadas no DOM`).toEqual([]);
  expect(medida.conteudo, `${rotulo}: conteúdo cabe no painel`).toBe(medida.largura);
  expect(medida.documento, `${rotulo}: sem rolagem horizontal`).toBe(320);
  expect((await conferirAxe(pagina, `${rotulo} — 320 px`)).toleradas).toEqual([]);
}

/** A marca de estado tem a largura do próprio texto: nunca esticada pela grade. */
async function conferirMarcaCompacta(marca: Locator) {
  const larguras = await marca.evaluate((no) => {
    const intervalo = document.createRange();
    intervalo.selectNodeContents(no);
    return {
      marca: no.getBoundingClientRect().width,
      texto: intervalo.getBoundingClientRect().width,
    };
  });
  expect(larguras.marca, 'marca com a largura do texto').toBeLessThan(larguras.texto + 40);
}

test('Cadastro mostra o título do formulário dentro do cartão e cabe em 320 px', async ({
  page,
}) => {
  await preparar(page, 'cadastro');
  await page.getByRole('button', { name: 'Conferir o que foi salvo' }).click();
  const grupo = page.getByRole('group', { name: 'Editar cadastro', exact: true });
  await expect(grupo.getByRole('textbox', { name: 'Nome', exact: true })).toHaveValue(
    paciente.nome,
  );
  // Defeito da base registrado na 10s: a espera da conferência ficava sob o formulário pronto.
  await expect(page.getByText('Conferindo o cadastro…')).toHaveCount(0);
  const alinhamento = await page
    .locator('#ficha-painel form')
    .filter({ has: grupo })
    .evaluate((cartao) => {
      const titulo = [...cartao.querySelectorAll('p')].find(
        (no) => no.textContent === 'Editar cadastro',
      );
      if (!titulo) throw new Error('Título visível ausente.');
      return {
        inicio: titulo.getBoundingClientRect().top - cartao.getBoundingClientRect().top,
        recuo: Number.parseFloat(getComputedStyle(cartao).paddingTop),
      };
    });
  expect(alinhamento.inicio, 'título dentro do recuo do cartão').toBeGreaterThanOrEqual(
    alinhamento.recuo,
  );
  await expect(page.getByText('Desde 02/10/2026.', { exact: false })).toBeVisible();
  await conferirPainel(page, 'Cadastro');
});

test('Documentos mostra data em dd/mm/aaaa, marca compacta e baixar acessível', async ({
  page,
}) => {
  await preparar(page, 'documentos');
  const painel = page.locator('#ficha-painel');
  const item = painel.getByRole('listitem').filter({ hasText: documento.nome_visivel });
  await expect(item).toContainText('15/10/2026');
  await expect(item).not.toContainText('2026-10-15');
  await conferirMarcaCompacta(item.locator('[data-tom]', { hasText: 'Disponível' }));
  await expect(
    item.getByRole('button', { name: `Baixar ${documento.nome_visivel}` }),
  ).toBeVisible();
  await item.getByText('Editar dados do documento').click();
  await expect(item.getByRole('textbox', { name: 'Origem (opcional)' })).toHaveValue(
    documento.origem,
  );
  await expect(painel.getByLabel('Arquivo', { exact: true })).toHaveAttribute('type', 'file');
  await conferirPainel(page, 'Documentos');
});

test('Acesso da família exige motivo e envia o encerramento do item visível', async ({ page }) => {
  await preparar(page, 'acesso-familia');
  const painel = page.locator('#ficha-painel');
  const item = painel.getByRole('listitem').filter({ hasText: 'Helena Fictícia' });
  const encerrado = painel.getByRole('listitem').filter({ hasText: '20/10/2026' });
  await expect(encerrado.locator('[data-tom]')).toHaveText('Acesso encerrado');
  await expect(encerrado.getByText('De 03/10/2026 a 20/10/2026', { exact: true })).toBeVisible();
  await expect(encerrado.getByRole('button')).toHaveCount(0);
  await expect(
    item.getByRole('button', { name: 'Encerrar acesso de Helena Fictícia' }),
  ).toHaveAttribute('data-peso', 'discreto');
  await conferirMarcaCompacta(item.locator('[data-tom]', { hasText: 'Acompanha o caso' }));
  await conferirPainel(page, 'Acesso da família');
  const abrir = item.getByRole('button', { name: 'Encerrar acesso de Helena Fictícia' });
  const dialogo = page.getByRole('dialog', { name: 'Encerrar o acesso de Helena Fictícia?' });
  await abrir.focus();
  await abrir.press('Enter');
  await expect(dialogo).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialogo).toBeHidden();
  await expect(abrir).toBeFocused();
  await abrir.press('Enter');
  const encerrar = dialogo.getByRole('button', { name: 'Encerrar acesso', exact: true });
  await encerrar.click();
  await expect(dialogo.getByText('Informe o motivo para encerrar o acesso.')).toBeVisible();
  await dialogo
    .getByRole('textbox', { name: 'Motivo do encerramento' })
    .fill('Encerramento fictício.');
  const pedido = page.waitForRequest(
    (req) => req.method() === 'POST' && new URL(req.url()).pathname === rotaRevogacaoFamilia,
  );
  await encerrar.click();
  expect((await pedido).postDataJSON()).toEqual({
    paciente_id: caso,
    acesso_id: acessoFamilia.acesso_id,
    motivo: 'Encerramento fictício.',
  });
  await expect(abrir).toHaveCount(0);
  await expect(
    painel.getByRole('heading', { name: 'Acesso da família', exact: true }),
  ).toBeFocused();
  await expect(
    painel
      .getByRole('status')
      .filter({ hasText: 'Acesso encerrado. A família deixou de ver o caso.' }),
  ).toHaveAttribute('aria-live', 'polite');
});

test('Revogação de vínculo aparece num cartão do Sistema a 320 px', async ({ page }) => {
  await preparar(page, 'equipe');
  await page
    .getByRole('button', { name: /Selecionar para revogação/ })
    .first()
    .click();
  const motivo = page.getByRole('textbox', { name: /Motivo da revogação/ });
  const cartao = page.locator('section').filter({ has: motivo }).last();
  await expect(cartao).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(cartao.getByRole('heading', { name: 'Revogar acesso' })).toBeVisible();
  await conferirPainel(page, 'Revogação de vínculo');
});

test('Família vê os próprios dados e não abre Acesso da família nem Cadastro', async ({ page }) => {
  const consultas = await preparar(page, 'acesso-familia', true);
  const ficha = page.locator('#ficha-view');
  await expect(ficha.getByRole('tab', { name: 'Dados da pessoa acompanhada' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page).toHaveURL(`${origem}/#paciente/${caso}/dados`);
  await expect(ficha.locator('dd').first()).toHaveText(paciente.nome);
  await expect(ficha.getByText('Não informado', { exact: true })).toBeVisible();
  await expect(ficha.getByRole('tab', { name: 'Acesso da família' })).toHaveCount(0);
  await expect(ficha.getByRole('tab', { name: 'Cadastro' })).toHaveCount(0);
  await conferirPainel(page, 'Dados da pessoa acompanhada (família)');
  expect(consultas.some((linha) => linha.endsWith(rotaFamilia))).toBe(false);
  expect(consultas.some((linha) => linha.endsWith(detalhe))).toBe(false);
});
