import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce', timezoneId: 'UTC' });

const caso = PACIENTE_IDS[0];
const ficha = `/web/index.html#paciente/${caso}`;
const detalhe = `/api/pacientes/${caso}`;
const ajuda = '/web/index.html#regras';
const rotuloAtivar = 'Ativar anotações de ajustes';
const rotuloExportar = 'Exportar anotações';
const acao = (page: Page) => page.getByRole('button', { name: 'Anotar ajuste', exact: true });
const dialogo = (page: Page) => page.getByRole('dialog', { name: 'Anotar ajuste' });
const editor = (page: Page) =>
  dialogo(page).getByRole('textbox', { name: 'O que precisa de ajuste?' });
const salvar = (page: Page) => dialogo(page).getByRole('button', { name: 'Salvar anotação' });

async function preparar(page: Page, baseURL: string | undefined, hora: string) {
  if (!baseURL) throw new Error('Servidor local necessário.');
  await page.clock.install({ time: new Date(hora) });
  await page.addInitScript((sid) => {
    if (sessionStorage.getItem('modo-acesso')) return;
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'A'.repeat(22));
    sessionStorage.setItem('sessao-tecnica', sid);
  }, sessaoAdministrador.session_id);
  const inicial = {
    ...sessaoAdministrador,
    usuario: { ...sessaoAdministrador.usuario, perfil: 'profissional' },
    capacidades: [],
  };
  const outra = {
    ...inicial,
    usuario: { ...inicial.usuario, id: id(98, 2) },
    session_id: id(98, 1),
  };
  let sessao = inicial;
  let espera: Promise<void> | undefined;
  const pedidos: string[] = [];
  await page.route('**/*', async (rota) => {
    const { origin, pathname } = new URL(rota.request().url());
    if (origin !== baseURL) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    pedidos.push(pathname);
    if (pathname === '/api/sessao') {
      await espera;
      return rota.fulfill({ json: envelope(sessao) });
    }
    if (pathname === '/api/auth/tecnica') return rota.fulfill({ json: envelope(outra) });
    if (pathname === detalhe)
      return rota.fulfill({
        json: envelope({ ...pacientes.itens[0], data_nascimento: null, contatos: [] }),
      });
    if (
      pathname === '/api/anamnese/historico/disponibilidade' ||
      pathname === `${detalhe}/saude/disponibilidade`
    )
      return rota.fulfill({ json: envelope({ disponivel: true }) });
    if (pathname === `${detalhe}/anamnese`)
      return rota.fulfill({ json: envelope({ versao: 2, secoes: [] }) });
    if (pathname === `${detalhe}/saude`)
      return rota.fulfill({ json: envelope({ versao: 2, registros: [] }) });
    if (pathname === '/api/tour')
      return rota.fulfill({
        json: envelope({ ativo: true, tour: 'profissional', estado: 'concluido' }),
      });
    const json = responder(rota.request().url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  return {
    pedidos,
    trocarConta() {
      sessao = outra;
    },
    segurarSessao() {
      let liberar = () => {};
      espera = new Promise<void>((resolver) => {
        liberar = resolver;
      });
      return liberar;
    },
  };
}

async function exportar(page: Page) {
  const baixando = page.waitForEvent('download');
  await page.getByRole('button', { name: rotuloExportar }).click();
  const arquivo = await baixando;
  expect(arquivo.suggestedFilename()).toBe('anotacoes-de-ajustes.txt');
  return readFile(await arquivo.path(), 'utf8');
}

async function visibilidade(page: Page, oculta: boolean) {
  await page.evaluate((oculta) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => oculta });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (oculta ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, oculta);
}

test('1440 · adere pelo teclado, registra Anamnese e Saúde e exporta após recarregar', async ({
  page,
  baseURL,
}, prova) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { pedidos } = await preparar(page, baseURL, '2026-12-14T12:00:00Z');
  await page.goto(`${ficha}/anamnese`);
  const painel = page.locator('[data-secao=anamnese]');
  await expect(painel.getByRole('heading', { name: 'Anamnese de coordenação' })).toBeVisible();
  await expect(acao(page)).toHaveCount(0);
  await page.getByLabel('Conta', { exact: true }).press('Enter');
  await page.getByRole('button', { name: rotuloAtivar }).press('Enter');
  await page.keyboard.press('Escape');
  await acao(page).press('Enter');
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(acao(page)).toBeFocused();

  await acao(page).press('Enter');
  await expect(dialogo(page).getByText('Anamnese', { exact: true })).toBeVisible();
  await expect(dialogo(page).getByText(/14\/12\/2026, 09:00 \(Brasília\)/)).toBeVisible();
  await expect(dialogo(page).getByText(/Não inclua nomes nem dados de pacientes/)).toBeVisible();
  await editor(page).fill('Rever espaçamento das perguntas.');
  await page.screenshot({ path: prova.outputPath('anotar-ajuste-1440.png') });
  const pedidosAntesDaNota = pedidos.length;
  await salvar(page).press('Enter');
  await expect(page.getByText('Anotação salva neste navegador.')).toBeVisible();
  expect(pedidos.length).toBe(pedidosAntesDaNota);

  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, `#paciente/${caso}/saude`);
  await expect(page.locator('[data-secao=saude]')).toBeVisible();
  await acao(page).click();
  await expect(dialogo(page).getByText('Saúde', { exact: true })).toBeVisible();
  await editor(page).fill('Rever largura dos campos.');
  await salvar(page).click();

  await page.reload();
  await expect(acao(page)).toBeVisible();
  await page.getByLabel('Conta', { exact: true }).click();
  const texto = await exportar(page);
  expect(texto).toContain('Anamnese\n14/12/2026');
  expect(texto).toContain('Saúde\n14/12/2026');
  expect(texto).toContain('Rever espaçamento das perguntas.');
  expect(texto).toContain('Rever largura dos campos.');
  expect(texto).not.toMatch(/#paciente|\/api\//);
  expect(texto).not.toContain(caso);
  expect(texto).not.toContain(pacientes.itens[0].nome);
});

test.describe('toque', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('390 e 320 · janela, falha local, aba aberta no corte e exportação', async ({
    page,
    baseURL,
  }, prova) => {
    await preparar(page, baseURL, '2026-12-14T02:58:00Z');
    await page.goto(ajuda);
    await expect(page.getByRole('heading', { name: 'Canais de retorno' })).toBeVisible();
    const menu = page.getByRole('button', { name: 'Abrir menu' });
    await menu.tap();
    await expect(page.getByRole('button', { name: rotuloAtivar })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(acao(page)).toHaveCount(0);

    // A aba segue aberta na virada de Brasília.
    await page.clock.fastForward(121_000);
    await menu.tap();
    await page.getByRole('button', { name: rotuloAtivar }).tap();
    await page.keyboard.press('Escape');
    await acao(page).tap();
    await expect(dialogo(page).getByText('Como funciona', { exact: true })).toBeVisible();
    await page.screenshot({ path: prova.outputPath('anotar-ajuste-390.png') });
    await page.setViewportSize({ width: 320, height: 760 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    const botaoSalvar = await salvar(page).boundingBox();
    expect(botaoSalvar?.height).toBeGreaterThanOrEqual(44);
    await editor(page).fill('Ajustar tamanho do título.');
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (chave, valor) {
        if (chave.startsWith('ffcm.anotacoes-ajustes.') && chave.includes('.nota.'))
          throw new DOMException('Armazenamento cheio', 'QuotaExceededError');
        setItem.call(this, chave, valor);
      };
    });
    await salvar(page).tap();
    await expect(dialogo(page).getByText(/Não foi possível salvar a anotação/)).toBeVisible();
    await expect(editor(page)).toHaveValue('Ajustar tamanho do título.');
    // Reload restaura a API local e permite uma gravação real.
    await page.reload();
    await acao(page).tap();
    await editor(page).fill('Ajustar tamanho do título.');
    await salvar(page).tap();
    await expect(page.getByText('Anotação salva neste navegador.')).toBeVisible();

    await page.clock.setSystemTime(new Date('2026-12-21T02:59:58.500Z'));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await acao(page).tap();
    await editor(page).fill('Rascunho antes do limite.');
    await page.clock.fastForward(1600);
    await expect(dialogo(page)).toHaveCount(0);
    await expect(acao(page)).toHaveCount(0);
    await menu.tap();
    await expect(page.getByRole('button', { name: /ativar anotações de ajustes/i })).toHaveCount(0);
    const texto = await exportar(page);
    expect(texto).toContain('Ajustar tamanho do título.');
    expect(texto).not.toContain('Rascunho antes do limite.');
  });
});

test('sessão pendente remove o editor e nova conta não herda ativação nem notas', async ({
  page,
  baseURL,
}) => {
  const api = await preparar(page, baseURL, '2026-12-20T12:00:00Z');
  await page.goto(ajuda);
  await page.getByLabel('Conta', { exact: true }).click();
  await page.getByRole('button', { name: rotuloAtivar }).click();
  await page.keyboard.press('Escape');
  await acao(page).click();
  await editor(page).fill('Nota da conta inicial.');
  await salvar(page).click();
  await acao(page).click();
  await editor(page).fill('Rascunho privado da conta inicial.');

  await visibilidade(page, true);
  const liberar = api.segurarSessao();
  api.trocarConta();
  await visibilidade(page, false);
  try {
    await expect(page.locator('#abertura-esqueleto')).toBeVisible();
    await expect(acao(page)).toHaveCount(0);
    await expect(dialogo(page)).toHaveCount(0);
  } finally {
    liberar();
  }
  await expect(page.locator('#login-view')).toBeVisible();
  await page.locator('#acesso-tecnico > summary').click();
  await page.locator('#email').fill('tecnica@example.test');
  await page.locator('#password').fill('Senha fictícia');
  await page.locator('#login-form').getByRole('button', { name: 'Entrar', exact: true }).click();

  await page.getByLabel('Conta', { exact: true }).click();
  await expect(acao(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: rotuloExportar })).toHaveCount(0);
  await page.getByRole('button', { name: rotuloAtivar }).click();
  await page.keyboard.press('Escape');
  await acao(page).click();
  await expect(editor(page)).toHaveValue('');
});
