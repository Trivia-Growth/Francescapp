import { resolve } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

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
  const consultas: string[] = [];
  await pagina.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    consultas.push(url.pathname);
    if (['/api/sessao', '/api/familiar/sessao'].includes(url.pathname))
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil },
          capacidades: [],
        }),
      });
    if (url.pathname === detalhe || url.pathname === `/api/familiar/pacientes/${caso}`)
      return rota.fulfill({
        json: envelope({ ...pacientes.itens[0], data_nascimento: null, contatos: [] }),
      });
    if (url.pathname === '/api/familiar/pacientes')
      return rota.fulfill({ json: envelope(pacientes) });
    if (url.pathname === `${detalhe}/pendencias`)
      return rota.fulfill({
        json: envelope({
          paciente_id: caso,
          estado: 'informacao_insuficiente',
          acordo: null,
          ultima_atualizacao_em: null,
          pendencias: [],
          perfil_escrita_acordo: false,
        }),
      });
    if (url.pathname === `${detalhe}/plano`)
      return rota.fulfill({ json: envelope({ itens: [], proximo_cursor: null }) });
    if (url.pathname === `${detalhe}/tarefas`) return rota.fulfill({ json: envelope([]) });
    if (url.pathname === `${detalhe}/documentos`)
      return rota.fulfill({ json: envelope({ documentos: [] }) });
    if (url.pathname === `${detalhe}/anamnese`) return rota.fulfill({ json: envelope(null) });
    const resposta = responder(url.href);
    return resposta
      ? rota.fulfill({ json: resposta })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  return consultas;
}

test('moldura da ficha exibe as seções completas a 320 px e mantém a navegação por teclado', async ({
  page,
}) => {
  await preparar(page, 'profissional');
  await page.goto(`${origem}/#carteira`);
  const linha = page.locator(`[data-paciente-id="${caso}"]`);
  await linha.click();

  const ficha = page.locator('#ficha-view');
  await expect(ficha.locator('#ficha-title')).toHaveText('Ângela Souza Ficcional');
  await expect(ficha.getByRole('heading', { name: 'Visão do caso' })).toBeVisible();
  await expect(ficha.getByRole('button', { name: 'Voltar aos casos' })).toHaveCSS(
    'border-radius',
    '8px',
  );
  await expect(ficha.locator('[data-situacao=ativo]')).toHaveCSS('border-radius', '999px');

  const faixa = ficha.getByRole('tablist', { name: 'Seções da ficha' });
  await expect(faixa.getByRole('tab')).toHaveText([
    'Visão do caso',
    'Anamnese',
    'Diário',
    'Plano de cuidado',
    'Pendências',
    'Tarefas',
    'Documentos',
    'Linha do tempo',
    'Meu turno',
  ]);
  const mais = ficha.locator('#ficha-mais-secoes');
  await mais.locator('summary').press('Enter');
  await expect(mais.getByRole('button', { name: 'Rede de cuidado' })).toBeVisible();
  const medidas = await ficha.evaluate((no) => {
    const resumo = (elemento: Element | null) => {
      if (!elemento) throw new Error('Região esperada da ficha não encontrada.');
      return [elemento.scrollWidth, elemento.clientWidth];
    };
    return {
      documento: resumo(document.documentElement),
      ficha: resumo(no),
      mais: resumo(no.querySelector('#ficha-mais-secoes')),
    };
  });
  for (const [regiao, [conteudo, largura]] of Object.entries(medidas))
    expect(conteudo, `largura disponível em ${regiao}`).toBe(largura);
  await expect(
    ficha.locator(
      '.ficha-cabecalho, .ficha-identidade, .ficha-abas, .ficha-aba, .ficha-mais, .ficha-painel, .pessoa-situacao, .avatar',
    ),
  ).toHaveCount(0);
  const axe = await conferirAxe(page, 'Moldura da ficha com Mais aberto a 320 px');
  expect(axe.toleradas).toEqual([]);

  const visao = faixa.getByRole('tab', { name: 'Visão do caso' });
  const anamnese = faixa.getByRole('tab', { name: 'Anamnese' });
  const diario = faixa.getByRole('tab', { name: 'Diário' });
  await visao.focus();
  await visao.press('ArrowRight');
  await expect(anamnese).toBeFocused();
  await anamnese.press('ArrowRight');
  await expect(diario).toBeFocused();
  await expect(visao).toHaveAttribute('aria-selected', 'true');

  const plano = faixa.getByRole('tab', { name: 'Plano de cuidado' });
  await diario.press('ArrowRight');
  await expect(plano).toBeFocused();
  await plano.press('Enter');
  await expect(plano).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'ficha-aba-plano');
  await expect(page).toHaveURL(/\/plano$/);

  const voltar = ficha.getByRole('button', { name: 'Voltar aos casos' });
  await voltar.press('Enter');
  await expect(linha).toBeFocused();
});

// No WebKit, o foco pode sair do resumo antes de o botão receber o clique.
// O teste por teclado não reproduz essa sequência. Rode também com --browser=webkit.
test.describe('Escolha em Mais da ficha', () => {
  test.use({ hasTouch: true });

  for (const gesto of ['clique', 'toque'] as const) {
    test(`abre Rede de cuidado com um único ${gesto}`, async ({ page }) => {
      await page.setViewportSize({ width: gesto === 'toque' ? 390 : 1440, height: 844 });
      await preparar(page, 'profissional');
      await page.goto(`${origem}/#carteira`);
      await page.locator(`[data-paciente-id="${caso}"]`).click();

      const mais = page.locator('#ficha-mais-secoes');
      const ativar = (alvo: Locator) => (gesto === 'toque' ? alvo.tap() : alvo.click());
      await ativar(mais.locator('summary'));
      await ativar(mais.getByRole('button', { name: 'Rede de cuidado', exact: true }));

      await expect(page).toHaveURL(/\/rede$/);
      await expect(mais).not.toHaveAttribute('open');
      await expect(page.getByRole('tabpanel', { name: 'Rede de cuidado' })).toBeFocused();
    });
  }
});

// Item 34, problema 8: uma navegação só. "Mais" guarda o que não está nas abas fixas, uma vez
// cada, agrupado por tarefa; a seção aberta ali aparece no próprio "Mais".
for (const largura of [320, 390, 768, 820, 1024, 1440]) {
  test(`Mais mostra a seção atual e abre Rede de cuidado por teclado a ${largura} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: largura, height: 844 });
    const consultas = await preparar(page, 'profissional');
    await page.goto(`${origem}/#carteira`);
    const linha = page.locator(`[data-paciente-id="${caso}"]`);
    await linha.click();

    const ficha = page.locator('#ficha-view');
    const indice = ficha.locator('#ficha-mais-secoes');
    const resumo = indice.locator('summary');
    await expect(resumo).toBeVisible();
    await expect(resumo).toHaveAccessibleName('Mais');
    // A Visão lê cada bloco quando ele chega perto da vista (carregamento progressivo): os de
    // baixo da dobra ficam em espera de propósito. A garantia é a mesma: depois que as leituras
    // da abertura terminam, abrir "Mais" não consulta nada.
    await page.waitForLoadState('networkidle');
    const antes = consultas.length;
    await resumo.press('Enter');

    const grupo = indice.getByRole('group', { name: 'Plano e contexto' });
    const rede = grupo.getByRole('button', { name: 'Rede de cuidado', exact: true });
    await expect(rede).toBeVisible();
    await expect(resumo).toBeFocused();
    // Nada das abas fixas se repete em "Mais".
    for (const fixa of [
      'Visão do caso',
      'Anamnese',
      'Diário',
      'Documentos',
      'Tarefas',
      'Meu turno',
    ])
      await expect(indice.getByRole('button', { name: fixa, exact: true })).toHaveCount(0);
    await expect(indice.getByRole('button', { name: 'Equipe com acesso' })).toHaveCount(0);
    expect(consultas.slice(antes)).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(indice).not.toHaveAttribute('open');
    await expect(resumo).toBeFocused();

    await resumo.press('Enter');
    await page.keyboard.press('Tab');
    await expect(indice.getByRole('button').first()).toBeFocused();
    await rede.press('Enter');
    await expect(page).toHaveURL(/\/rede$/);
    await expect(resumo).toHaveAccessibleName('Mais · Rede de cuidado');
    await expect(indice).not.toHaveAttribute('open');
    await expect(ficha.getByRole('tabpanel')).toHaveAccessibleName('Rede de cuidado');
    await expect(ficha.getByRole('tabpanel')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(largura);

    await resumo.press('Enter');
    await expect(rede).toHaveAttribute('aria-current', 'true');
    await ficha.getByRole('button', { name: 'Voltar aos casos' }).press('Enter');
    await expect(linha).toBeFocused();
  });
}

test('link direto do Cadastro não expõe a seção nem consulta o cadastro para Família', async ({
  page,
}) => {
  const consultas = await preparar(page, 'familia');
  await page.goto(`${origem}/#paciente/${caso}/cadastro`);
  const ficha = page.locator('#ficha-view');
  await expect(ficha.locator('#ficha-title')).toHaveText('Ângela Souza Ficcional');
  const abas = ficha.getByRole('tablist').getByRole('tab');
  await expect(abas.first()).toHaveText('Dados da pessoa acompanhada');
  await expect(abas.first()).toHaveAttribute('aria-selected', 'true');
  await expect(ficha.getByText('Mais seções', { exact: true })).toHaveCount(0);
  await expect(ficha.getByRole('tab', { name: 'Cadastro' })).toHaveCount(0);
  expect(consultas).not.toContain(detalhe);
  expect(consultas).not.toContain('/api/contatos/barreira');
});

async function conferirLarguraDaMarca(marca: Locator) {
  await expect(marca).toBeVisible();
  const medidas = await marca.evaluate(async (no) => {
    await document.fonts.ready;
    const texto = document.createRange();
    texto.selectNodeContents(no);
    const {
      paddingInlineStart,
      paddingInlineEnd,
      borderInlineStartWidth,
      borderInlineEndWidth,
      columnGap,
    } = getComputedStyle(no);
    const ponto = getComputedStyle(no, '::before');
    const caixa = no.getBoundingClientRect();
    const celula = no.parentElement?.getBoundingClientRect();
    return {
      marca: caixa.width,
      interna:
        texto.getBoundingClientRect().width +
        Number.parseFloat(paddingInlineStart) +
        Number.parseFloat(paddingInlineEnd) +
        Number.parseFloat(borderInlineStartWidth) +
        Number.parseFloat(borderInlineEndWidth) +
        Number.parseFloat(columnGap) +
        Number.parseFloat(ponto.width),
      linhas: new Set([...texto.getClientRects()].map(({ top }) => top)).size,
      cabeNaCelula: !!celula && caixa.left >= celula.left && caixa.right <= celula.right,
    };
  });
  expect(medidas.marca, 'marca ajustada ao texto, ponto, intervalo e bordas').toBeCloseTo(
    medidas.interna,
    0,
  );
  expect(medidas.linhas, 'o texto do selo cabe em uma linha').toBe(1);
  expect(medidas.cabeNaCelula, 'o selo inteiro cabe na célula').toBe(true);
}

for (const largura of [320, 1440]) {
  test(`marcas da ficha acompanham o texto a ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 900 });
    await preparar(page, 'profissional');
    await page.goto(`${origem}/#carteira`);
    await page.locator(`[data-paciente-id="${caso}"]`).click();
    const ficha = page.locator('#ficha-view');
    await conferirLarguraDaMarca(ficha.locator('[data-situacao=ativo]'));
    const painel = ficha.getByRole('tabpanel');
    await conferirLarguraDaMarca(painel.getByText('Frequência a combinar', { exact: true }));
    const ajuda = painel.getByRole('button', { name: 'Ajuda sobre Frequência de atualização' });
    await ajuda.press('Enter');
    await expect(
      page.getByRole('dialog', { name: 'Ajuda sobre Frequência de atualização' }),
    ).toHaveAccessibleDescription(/Ainda não foi combinado/);
    await page.keyboard.press('Escape');
    await ficha.getByRole('tab', { name: 'Pendências' }).click();
    await expect(painel.getByRole('heading', { name: 'Pendências do caso' })).toBeVisible();
    await conferirLarguraDaMarca(painel.getByText('Frequência a combinar', { exact: true }));
  });
}
