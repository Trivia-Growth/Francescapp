import { readFile } from 'node:fs/promises';
import { expect, type Locator, type Page, test } from '@playwright/test';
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
const caminhoSaida = '/api/sessao/sair';
const acao = (page: Page) => page.getByRole('button', { name: 'Anotar ajuste', exact: true });
const dialogo = (page: Page) => page.getByRole('dialog', { name: 'Anotar ajuste' });
const confirmarSaida = (page: Page) =>
  page.getByRole('dialog', { name: 'Sair e apagar anotações?' });
const sair = (page: Page) => page.locator('#logout');
const editor = (page: Page) =>
  dialogo(page).getByRole('textbox', { name: 'O que precisa de ajuste?' });
const salvar = (page: Page) => dialogo(page).getByRole('button', { name: 'Salvar anotação' });

async function preparar(
  page: Page,
  baseURL: string | undefined,
  hora: string,
  administrador = false,
) {
  if (!baseURL) throw new Error('Servidor local necessário.');
  await page.clock.install({ time: new Date(hora) });
  await page.addInitScript((sid) => {
    if (sessionStorage.getItem('modo-acesso')) return;
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'A'.repeat(22));
    sessionStorage.setItem('sessao-tecnica', sid);
  }, sessaoAdministrador.session_id);
  const inicial = administrador
    ? sessaoAdministrador
    : {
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
  const envios: { id: string; texto: string; tela: string }[] = [];
  let falhar = false;
  await page.route('**/*', async (rota) => {
    const { origin, pathname } = new URL(rota.request().url());
    if (origin !== baseURL) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    pedidos.push(pathname);
    if (pathname === '/api/perfil/anotacoes-ajustes') {
      if (rota.request().method() === 'GET')
        return rota.fulfill({
          json: envelope({
            itens: [
              {
                id: id(94, 1),
                ordem: 1,
                autor: 'profissional · 00000001',
                data: '2026-12-29T12:00:00Z',
                tela: 'Agenda',
                texto: 'Ampliar a coluna de horário.',
              },
            ],
            proxima: null,
          }),
        });
      const dados = rota.request().postDataJSON();
      expect(JSON.stringify(dados)).not.toContain(caso);
      expect(Object.keys(dados).sort()).toEqual(['id', 'tela', 'texto']);
      envios.push(dados);
      if (falhar) {
        falhar = false;
        return rota.fulfill({ status: 503, json: { codigo: 'servico_indisponivel' } });
      }
      return rota.fulfill({ json: envelope({ id: dados.id }) });
    }
    if (pathname === '/api/sessao') {
      await espera;
      return rota.fulfill({ json: envelope(sessao) });
    }
    if (pathname === '/api/auth/tecnica') {
      if (sessao === inicial) sessao = { ...inicial, session_id: id(98, 3) };
      return rota.fulfill({ json: envelope(sessao) });
    }
    if (pathname === caminhoSaida)
      return rota.fulfill({
        json: envelope({ encerrada_localmente: true, pendencia_externa: false }),
      });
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
      return rota.fulfill({
        json: envelope({
          versao: 2,
          secoes: [
            {
              id: 'Rotina',
              camposEsperados: ['Atividade preferida'],
              respostas: [
                {
                  campo: 'Atividade preferida',
                  estado: 'informado',
                  valor: 'Leitura em conjunto.',
                  fonte: 'Conversa fictícia',
                  data: '2026-11-19',
                },
              ],
            },
          ],
        }),
      });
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
    envios,
    falharEnvio() {
      falhar = true;
    },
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

async function exportar(page: Page, origem: Page | Locator = page) {
  const baixando = page.waitForEvent('download');
  await origem.getByRole('button', { name: rotuloExportar }).click();
  const arquivo = await baixando;
  expect(arquivo.suggestedFilename()).toBe('anotacoes-de-ajustes.txt');
  return readFile(await arquivo.path(), 'utf8');
}

async function entrar(page: Page) {
  await page.locator('#acesso-tecnico > summary').click();
  await page.locator('#email').fill('tecnica@example.test');
  await page.locator('#password').fill('Senha fictícia');
  await page.locator('#login-form').getByRole('button', { name: 'Entrar', exact: true }).click();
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
  await editor(page).fill('Nota privada da coleta anterior.');
  await salvar(page).press('Enter');
  await expect(page.getByText('Anotação salva neste navegador.')).toBeVisible();
  expect(pedidos).not.toContain('/api/perfil/anotacoes-ajustes');
  await page.clock.setSystemTime(new Date('2026-12-29T12:00:00Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await acao(page).press('Enter');
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(acao(page)).toBeFocused();

  await acao(page).press('Enter');
  await expect(
    dialogo(page).getByRole('paragraph').filter({ hasText: 'Anamnese · 29/12/2026' }),
  ).toBeVisible();
  await expect(dialogo(page).getByText(/29\/12\/2026, 09:00 \(Brasília\)/)).toBeVisible();
  await expect(dialogo(page).getByText(/Não inclua nomes nem dados de pacientes/)).toBeVisible();
  await expect(dialogo(page).getByText(/você envia o texto/)).toBeVisible();
  await editor(page).fill('Rever espaçamento das perguntas.');
  await page.screenshot({ path: prova.outputPath('anotar-ajuste-1440.png') });
  const pedidosAntesDaNota = pedidos.length;
  await salvar(page).press('Enter');
  await expect(page.getByText('Anotação salva neste navegador.')).toBeVisible();
  await expect(
    page.locator('.anotar-flutuante').getByText('Enviada à Administração.'),
  ).toBeVisible();
  expect(pedidos.slice(pedidosAntesDaNota)).toEqual(['/api/perfil/anotacoes-ajustes']);

  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, `#paciente/${caso}/saude`);
  await expect(page.locator('[data-secao=saude]')).toBeVisible();
  await acao(page).click();
  await expect(dialogo(page).getByText('Saúde', { exact: true })).toBeVisible();
  await editor(page).fill('Rever largura dos campos.');
  await salvar(page).click();
  await expect(
    page.locator('.anotar-flutuante').getByText('Enviada à Administração.'),
  ).toBeVisible();
  await page.reload();
  await expect(acao(page)).toBeVisible();
  await page.getByLabel('Conta', { exact: true }).click();
  const texto = await exportar(page);
  expect(texto).toContain('Anamnese\n14/12/2026');
  expect(texto).toContain('Nota privada da coleta anterior.');
  expect(texto).toContain('Anamnese\n29/12/2026');
  expect(texto).toContain('Saúde\n29/12/2026');
  expect(pedidos.filter((caminho) => caminho === '/api/perfil/anotacoes-ajustes')).toHaveLength(2);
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

    await page.clock.pauseAt(new Date('2026-12-21T02:59:58.500Z'));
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

  test('390 · avisa da perda na saída mesmo depois do fim da coleta', async ({
    page,
    baseURL,
  }, prova) => {
    const { pedidos } = await preparar(page, baseURL, '2026-12-20T12:00:00Z');
    await page.goto(ajuda);
    const menu = page.getByRole('button', { name: 'Abrir menu' });
    await menu.tap();
    await page.getByRole('button', { name: rotuloAtivar }).tap();
    await page.getByRole('button', { name: 'Fechar menu' }).tap();
    await acao(page).tap();
    await editor(page).fill('Ajuste no título da ajuda.');
    await salvar(page).tap();

    await page.clock.setSystemTime(new Date('2026-12-21T03:00:00Z'));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(acao(page)).toHaveCount(0);
    await menu.tap();
    await sair(page).tap();
    const aviso = confirmarSaida(page);
    await expect(aviso.getByText(/anotações locais serão apagadas/)).toBeVisible();
    await page.screenshot({ path: prova.outputPath('aviso-de-saida-390.png') });
    await aviso.getByRole('button', { name: 'Voltar' }).tap();
    await expect(aviso).toHaveCount(0);
    await expect(sair(page)).toBeFocused();
    expect(pedidos).not.toContain(caminhoSaida);

    await sair(page).tap();
    expect(await exportar(page, aviso)).toBe(
      'Como funciona\n20/12/2026, 09:00 (Brasília)\n\nAjuste no título da ajuda.\n',
    );
    await expect(aviso).toBeVisible();
    expect(pedidos).not.toContain(caminhoSaida);
    await aviso.getByRole('button', { name: 'Sair', exact: true }).tap();
    await expect(page.locator('#login-feedback')).toHaveText('Sessão encerrada.');
    expect(pedidos.filter((caminho) => caminho === caminhoSaida)).toHaveLength(1);
  });
});

test('1440 · exporta antes de sair e ainda protege o rascunho da Ficha', async ({
  page,
  baseURL,
}, prova) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { pedidos } = await preparar(page, baseURL, '2026-12-14T12:00:00Z');
  await page.goto(`${ficha}/anamnese`);
  const painel = page.locator('[data-secao=anamnese]');
  await expect(painel.getByRole('heading', { name: 'Anamnese de coordenação' })).toBeVisible();
  const conta = page.getByLabel('Conta', { exact: true });
  await conta.press('Enter');
  await page.getByRole('button', { name: rotuloAtivar }).press('Enter');
  await page.keyboard.press('Escape');
  await acao(page).press('Enter');
  await expect(dialogo(page).getByText(/Exporte antes de sair da conta/)).toBeVisible();
  await editor(page).fill('Rever espaço abaixo do campo.');
  await salvar(page).press('Enter');
  await expect(page.getByText('Anotação salva neste navegador.')).toBeVisible();

  await painel.getByRole('button', { name: 'Editar esta seção · Rotina', exact: true }).click();
  const resposta = painel.getByRole('textbox', { name: 'Resposta' });
  await resposta.fill('Rascunho fictício que ficou na ficha.');
  await conta.press('Enter');
  await sair(page).press('Enter');
  const aviso = confirmarSaida(page);
  const voltar = aviso.getByRole('button', { name: 'Voltar' });
  await expect(voltar).toBeFocused();
  await page.screenshot({ path: prova.outputPath('aviso-de-saida-1440.png') });
  await voltar.press('Enter');
  await expect(sair(page)).toBeFocused();
  expect(pedidos).not.toContain(caminhoSaida);
  await sair(page).press('Enter');
  await page.evaluate(() => {
    const criar = URL.createObjectURL;
    URL.createObjectURL = () => {
      URL.createObjectURL = criar;
      throw new DOMException('Download indisponível');
    };
  });
  await aviso.getByRole('button', { name: rotuloExportar }).press('Enter');
  await expect(aviso.getByRole('status')).toHaveText(
    'Não foi possível exportar as anotações deste navegador.',
  );
  expect(pedidos).not.toContain(caminhoSaida);
  expect(await exportar(page, aviso)).toBe(
    'Anamnese\n14/12/2026, 09:00 (Brasília)\n\nRever espaço abaixo do campo.\n',
  );
  await expect(aviso).toBeVisible();
  expect(pedidos).not.toContain(caminhoSaida);

  await aviso.getByRole('button', { name: 'Sair', exact: true }).press('Enter');
  const pendencia = page.getByRole('dialog', {
    name: 'Sair e descartar o que ainda não foi confirmado?',
  });
  await expect(pendencia.getByText(/alterações de anamnese não confirmadas/)).toBeVisible();
  expect(pedidos).not.toContain(caminhoSaida);
  await pendencia.getByRole('button', { name: 'Continuar nesta seção' }).press('Enter');
  await expect(resposta).toHaveValue('Rascunho fictício que ficou na ficha.');

  await sair(page).press('Enter');
  await aviso.getByRole('button', { name: 'Sair', exact: true }).press('Enter');
  await pendencia.getByRole('button', { name: 'Sair e descartar' }).press('Enter');
  await expect(page.locator('#login-feedback')).toHaveText('Sessão encerrada.');
  expect(pedidos.filter((caminho) => caminho === caminhoSaida)).toHaveLength(1);
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((chave) => chave.startsWith('ffcm.anotacoes-ajustes.')),
    ),
  ).toEqual([]);
  await entrar(page);
  await conta.click();
  await expect(page.getByRole('button', { name: rotuloAtivar })).toBeVisible();
  await expect(page.getByRole('button', { name: rotuloExportar })).toHaveCount(0);
  await expect(acao(page)).toHaveCount(0);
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
  await entrar(page);

  await page.getByLabel('Conta', { exact: true }).click();
  await expect(acao(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: rotuloExportar })).toHaveCount(0);
  await page.getByRole('button', { name: rotuloAtivar }).click();
  await page.keyboard.press('Escape');
  await acao(page).click();
  await expect(editor(page)).toHaveValue('');
  await page.keyboard.press('Escape');
  await page.getByLabel('Conta', { exact: true }).click();
  await sair(page).click();
  await expect(page.locator('#login-feedback')).toHaveText('Sessão encerrada.');
  await expect(confirmarSaida(page)).toHaveCount(0);
  expect(api.pedidos.filter((caminho) => caminho === caminhoSaida)).toHaveLength(1);
});

test('recupera uma confirmação perdida com o mesmo identificador e restringe a consulta à Administração', async ({
  page,
  baseURL,
}) => {
  const api = await preparar(page, baseURL, '2026-12-29T12:00:00Z');
  await page.goto(ajuda);
  await acao(page).click();
  await editor(page).fill('Alterar o tamanho do título.');
  api.falharEnvio();
  await salvar(page).click();
  await expect(
    page.locator('.anotar-flutuante').getByText(/Envio à Administração não confirmado/),
  ).toBeVisible();
  await page.reload();
  await page.getByLabel('Conta', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Anotações da apresentação' })).toHaveCount(0);
  const repetir = page.getByRole('button', { name: 'Reenviar anotações pendentes (1)' });
  await repetir.click();
  await expect(page.getByText('Envio à Administração confirmado.')).toBeVisible();
  await expect(repetir).toHaveCount(0);
  expect(api.envios).toHaveLength(2);
  expect(api.envios[1]).toEqual(api.envios[0]);
});

test('a Administração consulta uma nota recebida sem depender da exportação local', async ({
  page,
  baseURL,
}) => {
  await preparar(page, baseURL, '2026-12-29T12:00:00Z', true);
  await page.goto(ajuda);
  await page.getByLabel('Conta', { exact: true }).click();
  await page.getByRole('button', { name: 'Anotações da apresentação' }).click();
  const janela = page.getByRole('dialog', { name: 'Anotações da apresentação' });
  await expect(janela.getByText('Ampliar a coluna de horário.')).toBeVisible();
  await expect(janela.getByText('Agenda', { exact: true })).toBeVisible();
  await expect(janela.getByText(/29\/12\/2026, 09:00 · profissional · 00000001/)).toBeVisible();
});
