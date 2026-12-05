import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';
import { instalarPortal, pessoas as pessoasPortal } from './portal-familia-fixture-ui.mjs';

/* Item 27 (ecomapa, FR-124). Equipe: mapa com natureza do vínculo, registro antigo com traço
 * neutro, lista acessível e detalhe. Família: só o publicado, sem natureza. Dados fictícios.
 * Com ECOMAPA_CAPTURAS definido, grava as capturas comparativas nessa pasta. */

const capturas = process.env.ECOMAPA_CAPTURAS;
if (capturas) mkdirSync(capturas, { recursive: true });
const caso = PACIENTE_IDS[0];
const detalhe = `/api/pacientes/${caso}`;
const rede = [
  {
    id: 'mae',
    nome: 'Helena Souza',
    vinculos: ['familiar', 'responsavel_legal'],
    contato: '(11) 90000-0001',
    observacao: 'Acompanha as consultas.',
    natureza: 'forte',
    publicar_familia: true,
  },
  {
    id: 'irmao',
    nome: 'Rafael Souza',
    vinculos: ['familiar'],
    contato: null,
    observacao: 'Conversas difíceis sobre a rotina.',
    natureza: 'tensao',
  },
  // Registro antigo, anterior aos campos do ecomapa: só o tipo.
  {
    id: 'avo',
    nome: 'Dona Cida',
    vinculos: ['contato_emergencia'],
    contato: null,
    observacao: null,
  },
  {
    id: 'cuidadora',
    nome: 'Joana Prado',
    vinculos: ['cuidador'],
    contato: null,
    observacao: null,
    natureza: 'forte',
    publicar_familia: true,
  },
  {
    id: 'fono',
    nome: 'Dra. Lúcia Ramos',
    vinculos: ['profissional'],
    contato: null,
    observacao: null,
    natureza: 'fraco',
  },
  {
    id: 'escola',
    nome: 'Escola Aurora',
    vinculos: [],
    contato: 'secretaria@exemplo.test',
    observacao: null,
    servico: 'escola',
    natureza: 'forte',
    publicar_familia: true,
  },
  {
    id: 'clinica',
    nome: 'Clínica Horizonte',
    vinculos: [],
    contato: null,
    observacao: null,
    servico: 'clinica',
    natureza: 'fraco',
    publicar_familia: true,
  },
  {
    id: 'ubs',
    nome: 'UBS Vila Nova',
    vinculos: [],
    contato: null,
    observacao: null,
    servico: 'medico',
  },
];
let servidor: ViteDevServer | undefined;
let origem: string;

test.use({ serviceWorkers: 'block' });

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

async function abrirEquipe(page: Page) {
  await page.addInitScript((id) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', id);
  }, sessaoAdministrador.session_id);
  await page.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    const caminho = url.pathname;
    if (!caminho.startsWith('/api/')) return rota.continue();
    if (caminho === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil: 'profissional' },
          capacidades: [],
        }),
      });
    if (caminho === detalhe)
      return rota.fulfill({
        json: envelope({ ...pacientes.itens[0], data_nascimento: null, contatos: [] }),
      });
    if (caminho === `${detalhe}/rede-cuidado`)
      return rota.fulfill({ json: envelope({ versao: 4, conteudo: rede }) });
    const json = responder(url.href);
    return json ? rota.fulfill({ json }) : rota.fulfill({ status: 404, json: {} });
  });
  await page.goto(`${origem}/#paciente/${caso}/rede`);
  const painel = page.locator('[data-secao=rede]');
  await expect(painel.locator('.ecomapa-svg')).toBeVisible();
  return painel;
}

/** Barras fixas da casca se repetem no recorte de elemento alto; somem só na captura. */
async function capturar(page: Page, alvo: Locator, arquivo: string) {
  if (!capturas) return;
  await page.evaluate(() => {
    for (const no of document.querySelectorAll('body *')) {
      const { position } = getComputedStyle(no);
      if (position === 'fixed' || position === 'sticky') no.setAttribute('data-captura-oculta', '');
    }
  });
  // Painel com rolagem própria: recorte maior que a janela sai corrompido. A janela cresce
  // só durante a captura, na mesma largura.
  const janela = page.viewportSize();
  const caixa = await alvo.boundingBox();
  if (janela && caixa && caixa.height > janela.height - 40)
    await page.setViewportSize({ width: janela.width, height: Math.ceil(caixa.height) + 400 });
  await alvo.scrollIntoViewIfNeeded();
  await alvo.screenshot({
    path: join(capturas, arquivo),
    animations: 'disabled',
    style: '[data-captura-oculta]{visibility:hidden !important}',
  });
  if (janela) await page.setViewportSize(janela);
}

async function semRolagemLateral(page: Page) {
  const medida = await page.evaluate(() => ({
    conteudo: document.documentElement.scrollWidth,
    largura: document.documentElement.clientWidth,
  }));
  expect(medida.conteudo, 'sem rolagem horizontal').toBeLessThanOrEqual(medida.largura);
}

for (const largura of [390, 1440]) {
  test(`Equipe a ${largura} px: mapa com natureza, registro antigo neutro, lista e detalhe`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 960 });
    const painel = await abrirEquipe(page);
    const mapa = painel.locator('.ecomapa-svg');
    await expect(mapa).toHaveAttribute('role', 'img');
    await expect(mapa).toHaveAttribute('aria-label', /Família: 3, Profissionais: 2, Serviços: 3/);
    await expect(mapa.locator('.ecomapa-traco[data-natureza="tensao"]')).toHaveCount(1);
    await expect(mapa.locator('.ecomapa-traco[data-natureza="nao_informado"]')).toHaveCount(2);
    await expect(
      painel.getByRole('button', { name: /Dona Cida.*Vínculo não informado/ }),
    ).toBeVisible();
    await semRolagemLateral(page);
    if (capturas)
      await page.screenshot({
        path: join(capturas, `depois-equipe-${largura}.png`),
        animations: 'disabled',
      });
    expect((await conferirAxe(page, `Ecomapa equipe — ${largura} px`)).toleradas).toEqual([]);
    await capturar(page, painel.locator('.ecomapa'), `equipe-${largura}-mapa.png`);

    // Teclado: Tab até o item, Enter abre o detalhe com foco no título; Escape devolve.
    const item = painel.getByRole('button', { name: /^Rafael Souza/ });
    await item.focus();
    await page.keyboard.press('Enter');
    const detalhe = painel.getByRole('region', { name: 'Rafael Souza' });
    await expect(detalhe).toBeVisible();
    await expect(detalhe.getByRole('heading', { name: 'Rafael Souza' })).toBeFocused();
    await expect(detalhe.getByText('Vínculo com tensão')).toBeVisible();
    await expect(detalhe.getByText('Não publicado')).toBeVisible();
    await capturar(page, painel.locator('.ecomapa'), `equipe-${largura}-detalhe.png`);
    await page.keyboard.press('Escape');
    await expect(detalhe).toBeHidden();
    await expect(item).toBeFocused();

    // Ponteiro no desenho abre o mesmo detalhe.
    await mapa.locator('.ecomapa-no').filter({ hasText: 'EA' }).click();
    await expect(painel.getByRole('region', { name: 'Escola Aurora' })).toBeVisible();
    if (capturas && largura === 1440)
      await page.screenshot({ path: join(capturas, 'equipe-1440-pagina.png'), fullPage: false });
  });
}

for (const largura of [390, 1440]) {
  test(`Família a ${largura} px: só o publicado, sem natureza, contato ou observação`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 960 });
    const [gabriel] = pessoasPortal;
    // Mesmo servidor da equipe (config real de `web/`, com a CSP de desenvolvimento): a
    // bancada genérica bloqueia os <style> que o Vite injeta e mostraria o mapa sem CSS.
    await instalarPortal(page.context(), origem);
    // A projeção chega pronta do servidor; a rota é a única fonte do Portal.
    await page.context().route(`**/api/familiar/pacientes/${gabriel.id}/rede`, (rota) =>
      rota.fulfill({
        json: envelope({
          pessoas: [
            { id: 'mae', nome: 'Helena Souza', grupo: 'familia', servico: null },
            { id: 'cuidadora', nome: 'Joana Prado', grupo: 'profissionais', servico: null },
            { id: 'escola', nome: 'Escola Aurora', grupo: 'servicos', servico: 'escola' },
            { id: 'clinica', nome: 'Clínica Horizonte', grupo: 'servicos', servico: 'clinica' },
          ],
        }),
      }),
    );
    await page.goto(`${origem}/`);
    const secao = page.getByRole('region', { name: 'Rede de cuidado' });
    await expect(secao.locator('.ecomapa-svg')).toBeVisible();
    await expect(secao.locator('.ecomapa-svg')).toHaveAttribute(
      'aria-label',
      /Família: 1, Profissionais: 1, Serviços: 2/,
    );
    await expect(secao.locator('.ecomapa-legenda')).toHaveCount(0);
    await expect(secao.locator('[data-natureza]:not([data-natureza="neutro"])')).toHaveCount(0);
    await secao.getByRole('button', { name: /Escola Aurora/ }).click();
    const detalhe = secao.getByRole('region', { name: 'Escola Aurora' });
    await expect(detalhe).toBeVisible();
    await expect(secao).not.toContainText(/tensão|Vínculo|forte|fraco|secretaria@/);
    await semRolagemLateral(page);
    expect((await conferirAxe(page, `Ecomapa família — ${largura} px`)).toleradas).toEqual([]);
    await capturar(page, secao, `familia-${largura}-mapa.png`);
    if (capturas) {
      if (largura === 1440)
        await page.screenshot({ path: join(capturas, 'familia-1440-pagina.png'), fullPage: true });
    }
  });
}

test('Família: interruptor desligado (404) some com a seção, sem erro na tela', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { estado } = await instalarPortal(page.context(), origem);
  await page.goto(`${origem}/`);
  await expect(page.getByRole('region', { name: 'Atualizações do caso' })).toBeVisible();
  await expect
    .poll(() => estado.pedidos.some(({ pathname }) => pathname.endsWith('/rede')))
    .toBe(true);
  await expect(page.getByRole('region', { name: 'Rede de cuidado' })).toHaveCount(0);
  await expect(page.getByText(/rede de cuidado agora/)).toHaveCount(0);
});
