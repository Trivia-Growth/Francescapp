import { expect, test, type Page } from '@playwright/test';
import { criarErroPublico } from '../../packages/contracts/src/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { envelope } from '../../web/fixtures/comum.js';
import {
  concessoesEquipe,
  PACIENTE_IDS,
  pacientes,
  sessaoAdministrador,
} from '../../web/fixtures/sessao.js';
import { caminhoAgenda, compromisso, obterResposta } from './francescato-fixture.mjs';

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

test('a entrada interna limpa a senha e mantém a área privada oculta após recusa', async ({
  page,
}) => {
  let liberarResposta = () => {};
  const espera = new Promise<void>((resolver) => {
    liberarResposta = resolver;
  });
  await page.route('**/api/auth/interno', async (rota) => {
    await espera;
    return rota.fulfill({
      status: 401,
      json: criarErroPublico('nao_autenticado', PACIENTE_IDS[0]),
    });
  });
  await page.goto('/web/index.html#administracao/configuracao');
  const interno = page.locator('#acesso-interno');
  await interno.locator('summary').first().click();
  const senha = interno.getByLabel('Senha', { exact: true });
  await interno.getByLabel('E-mail', { exact: true }).fill('equipe@example.test');
  await senha.fill('senha-ficticia');
  try {
    await interno.getByRole('button', { name: 'Entrar com e-mail e senha' }).click();
    await expect(senha).toHaveValue('');
    await expect(interno).toHaveAttribute('aria-busy', 'true');
    await expect(
      page.getByRole('button', { name: 'Entrar com Google da organização' }),
    ).toBeDisabled();
  } finally {
    liberarResposta();
  }
  await expect(interno.locator('#interno-feedback')).toHaveText(
    'Confira o e-mail, a senha e a liberação da conta pela Administração.',
  );
  await expect(senha).toHaveValue('');
  await expect(interno).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#administracao-view')).toBeHidden();
});

/** A Home da Administradora é a Central (J3); fila e atalhos de Seu dia são do Profissional. */
const sessaoProfissional = envelope({
  ...sessaoAdministrador,
  capacidades: [],
  usuario: { ...sessaoAdministrador.usuario, perfil: 'profissional' },
});

async function prepararSessao(pagina: Page, modo: 'tecnica' | 'google' | 'familiar') {
  await pagina.addInitScript(
    ({ modo, id }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(
        `fluxo-${modo === 'tecnica' ? 'tecnico' : modo}`,
        'AAAAAAAAAAAAAAAAAAAAAA',
      );
      sessionStorage.setItem(`sessao-${modo}`, id);
    },
    { modo, id: sessaoAdministrador.session_id },
  );
}

test('entrada interna continua funcionando após falha de renderização na navegação', async ({
  page,
}) => {
  await prepararSessao(page, 'tecnica');
  await page.route('**/web/navegacao-casca.tsx', (rota) =>
    rota.fulfill({
      contentType: 'application/javascript',
      body: `export function navegacaoFamiliar() { return false; }
      export function NavegacaoCasca({ estado }) {
        if (!estado.visivel) return null;
        if (!window.navegacaoRecuperada) {
          window.navegacaoFalhou = true;
          throw new Error('Falha fictícia de navegação');
        }
        return 'Navegação fictícia recuperada';
      }`,
    }),
  );
  let expirou = false;
  await page.route('**/api/**', (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname === '/api/sessao' && expirou)
      return rota.fulfill({
        status: 401,
        json: criarErroPublico('nao_autenticado', PACIENTE_IDS[0]),
      });
    if (url.pathname === '/api/auth/interno') {
      expirou = false;
      return rota.fulfill({ json: envelope(sessaoAdministrador) });
    }
    const fixture = responder(url.href);
    return fixture
      ? rota.fulfill({ json: fixture })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await page.goto('/web/index.html#carteira');
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'navegacaoFalhou'))).toBe(true);
  const interno = page.locator('#acesso-interno');
  await expect(interno.locator('form').first()).toHaveCount(1);
  await expect(page.locator('#casca-barra')).toContainText('Tente abrir a área de novo.');

  expirou = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#login-view')).toBeVisible();
  await interno.locator('summary').first().click();
  await interno.getByLabel('E-mail', { exact: true }).fill('equipe@example.test');
  await interno.getByLabel('Senha', { exact: true }).fill('senha-ficticia');
  await page.evaluate(() => Reflect.set(window, 'navegacaoRecuperada', true));
  const login = page.waitForResponse('**/api/auth/interno');
  await interno.getByRole('button', { name: 'Entrar com e-mail e senha' }).click();
  expect((await login).status()).toBe(200);
  await expect(page.locator('#login-view')).toBeHidden();
  await expect(page.locator('#casca-barra')).toContainText('Navegação fictícia recuperada');
});

test('Cadastro recupera os campos dentro do diálogo e restaura o aviso sobre a equipe', async ({
  page,
}) => {
  await prepararSessao(page, 'tecnica');
  await page.route('**/web/campos-caso-novo.tsx', async (rota) => {
    const resposta = await rota.fetch();
    const original = await resposta.text();
    const assinatura = /export function CamposCasoNovo\(\{[\s\S]*?\}\) \{/;
    if (!assinatura.test(original)) throw new Error('Componente de cadastro não identificado.');
    return rota.fulfill({
      response: resposta,
      body: original.replace(
        assinatura,
        (inicio) =>
          `${inicio}\nif (!window.cadastroRecuperado) throw new Error('Falha fictícia no Cadastro');`,
      ),
    });
  });
  await page.route('**/api/**', (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          capacidades: sessaoAdministrador.capacidades.filter(
            (capacidade) => capacidade !== 'administrar_concessoes',
          ),
        }),
      });
    const fixture = responder(url.href);
    return fixture
      ? rota.fulfill({ json: fixture })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });

  await page.goto('/web/index.html#carteira');
  await page.getByRole('button', { name: 'Novo caso' }).click();
  const dialogo = page.locator('#cadastro-dialogo');
  const tentar = dialogo.getByRole('button', { name: 'Tentar novamente' });
  await expect(tentar).toBeVisible();
  await page.evaluate(() => Reflect.set(window, 'cadastroRecuperado', true));
  await tentar.click();
  await expect(dialogo.locator('#create-title')).toBeFocused();
  await expect(dialogo.locator('#case-manager')).toBeDisabled();
  await expect(dialogo.locator('#manager-state')).toContainText(
    'Seu acesso não permite listar a equipe',
  );
  await expect(tentar).toHaveCount(0);
});

test('link antigo, consulta da URL, histórico e foco da gaveta', async ({ page }) => {
  await prepararSessao(page, 'tecnica');
  await page.route('**/api/**', (rota) => {
    const fixture = responder(rota.request().url());
    return fixture
      ? rota.fulfill({ json: fixture })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await page.goto('/web/index.html?agenda=conectada#administracao/configuracao');
  const admin = page.getByRole('heading', { name: 'Administração', level: 1 });
  const carteira = page.getByRole('heading', { name: 'Casos', level: 2, exact: true });
  const menu = page.getByRole('navigation', { name: 'Área de trabalho' }).getByRole('button', {
    name: 'Mais',
    exact: true,
  });
  const atalho = page.getByRole('button', { name: 'Abrir menu', exact: true });
  const gaveta = page.getByRole('dialog', { name: 'Mais' });
  await expect(admin).toBeVisible();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.click();
  await expect(gaveta).toHaveAttribute('id', 'patients-sidebar');
  await expect(page.locator('#patients-sidebar')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Fechar menu' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await atalho.click();
  await expect(gaveta).toBeVisible();
  const fundo = page.locator('#sidebar-backdrop');
  const caixa = await gaveta.boundingBox();
  if (!caixa) throw new Error('Não foi possível medir a gaveta.');
  const ponto = { x: caixa.x + caixa.width / 2, y: caixa.y / 2 };
  await expect
    .poll(() =>
      fundo.evaluate((elemento, { x, y }) => document.elementFromPoint(x, y) === elemento, ponto),
    )
    .toBe(true);
  await page.mouse.click(ponto.x, ponto.y);
  await expect(gaveta).toHaveCount(0);
  await expect(atalho).toBeFocused();
  await page.getByRole('link', { name: 'Casos', exact: true }).click();
  await expect(carteira).toBeFocused();
  await expect(page).toHaveURL(/\?agenda=conectada#carteira$/);
  await page.goBack();
  await expect(admin).toBeVisible();
  await expect(page).toHaveURL(/#administracao\/configuracao$/);
  await page.goForward();
  await expect(carteira).toBeVisible();
  await expect(carteira).toBeFocused();
  await expect(page).toHaveURL(/\?agenda=conectada#carteira$/);
  await menu.press('Enter');
  await gaveta.getByRole('link', { name: 'Como funciona' }).click();
  await expect(gaveta).toHaveCount(0);
  await expect(page.locator('#titulo-casca')).toBeFocused();
  await expect(page).toHaveURL(/#regras$/);
});

test('link direto de Administração não monta área nem consulta recursos para Família', async ({
  page,
}) => {
  await prepararSessao(page, 'familiar');
  const recursosAdministrativos: string[] = [];
  await page.route('**/api/**', (rota) => {
    const { pathname } = new URL(rota.request().url());
    if (pathname.startsWith('/api/admin/')) recursosAdministrativos.push(pathname);
    if (pathname === '/api/familiar/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil: 'familia' },
          capacidades: [],
        }),
      });
    if (pathname === '/api/familiar/pacientes')
      return rota.fulfill({ json: envelope({ itens: [], proximo_cursor: null }) });
    return rota.fulfill({ status: 403, json: { codigo: 'sem_permissao' } });
  });
  await page.goto('/web/index.html#administracao/configuracao');
  await expect(page.getByRole('heading', { name: 'Meu acompanhamento' })).toBeVisible();
  await expect(page.getByText(/fale com a equipe pelo canal que já usa/)).toBeVisible();
  await expect(page).toHaveURL(/#carteira$/);
  await expect(page.locator('#administracao-view')).toBeHidden();
  await expect(page.locator('#filtros-carteira')).toBeEmpty();
  await page.getByRole('button', { name: 'Mais', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Administração' })).toHaveCount(0);
  expect(recursosAdministrativos).toEqual([]);
  await page.goto('/web/index.html#carteira/registrar-evolucao');
  await expect(page).toHaveURL(/#carteira$/);
  await expect(page.getByRole('heading', { name: /Escolher caso para registrar/ })).toHaveCount(0);
});

test('sair limpa os filtros mesmo com os responsáveis em consulta', async ({ page }) => {
  await prepararSessao(page, 'tecnica');
  let liberarEquipe = () => {};
  const esperaEquipe = new Promise<void>((resolver) => {
    liberarEquipe = resolver;
  });
  const caminhoEquipe = '/api/admin/concessoes-equipe';
  await page.route('**/api/**', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname === caminhoEquipe) await esperaEquipe;
    if (url.pathname === '/api/sessao/sair')
      return rota.fulfill({
        json: envelope({ encerrada_localmente: true, pendencia_externa: false }),
      });
    if (url.pathname === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          capacidades: ['administrar_concessoes', 'consultar_carteira_integral'],
        }),
      });
    const fixture = responder(url.href);
    return fixture
      ? rota.fulfill({ json: fixture })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  const filtros = page.locator('.francescato-filtros');
  const consultaEquipe = page.waitForRequest(
    (pedido) => new URL(pedido.url()).pathname === caminhoEquipe,
  );
  try {
    await page.goto('/web/index.html#carteira');
    await filtros.locator('summary').click();
    await consultaEquipe;
    const filtragem = page.waitForRequest((pedido) => {
      const url = new URL(pedido.url());
      return (
        url.pathname === '/api/pacientes' && url.searchParams.get('filtro_revisao') === 'vencida'
      );
    });
    await filtros.getByLabel('Revisão do caso').selectOption('vencida');
    await filtragem;
    await expect(filtros.locator('summary')).toContainText('Filtros (1)');
    await filtros.locator('summary').press('Enter');
    await expect(filtros).not.toHaveAttribute('open', '');
    const recorte = filtros
      .locator('summary')
      .getByText('Revisão do caso vencida', { exact: true });
    await expect(recorte).toBeVisible();
    await expect(recorte).toHaveCSS('clip-path', 'none');
    await page.getByRole('button', { name: 'Mais', exact: true }).click();
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await expect(page.locator('#login-title')).toBeVisible();
  } finally {
    liberarEquipe();
  }
  await expect(filtros).toBeHidden();
  await expect(filtros).toHaveCount(0);
});

test('falha dos filtros preserva a Carteira e a navegação', async ({ page }) => {
  await prepararSessao(page, 'tecnica');
  await page.route('**/web/filtros-carteira.tsx', (rota) =>
    rota.fulfill({
      contentType: 'application/javascript',
      body: `export function SinalCarteira() { return null; }
        export function filtroRapidoDeAtencao() { return false; }
        export function BarraFiltrosCarteira() {
          window.filtrosFalharam = true;
          throw new Error('Falha fictícia nos filtros');
        }`,
    }),
  );
  await page.route('**/api/**', (rota) => {
    const fixture = responder(rota.request().url());
    return fixture
      ? rota.fulfill({ json: fixture })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await page.goto('/web/index.html#carteira');
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'filtrosFalharam'))).toBe(true);
  await expect(page.locator('#lista-view button[data-paciente-id]').first()).toBeVisible();
  await expect(page.locator('.francescato-casos-controles')).toContainText(
    'Tente abrir a área de novo.',
  );
  await page.getByRole('button', { name: 'Mais', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Fechar menu' })).toBeFocused();
});

test('receber responsáveis mantém os filtros abertos e com foco', async ({ page }) => {
  await prepararSessao(page, 'tecnica');
  const caminhoEquipe = '/api/admin/concessoes-equipe';
  let liberar = () => {};
  const espera = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  await page.route('**/api/**', async (rota) => {
    if (new URL(rota.request().url()).pathname === caminhoEquipe) await espera;
    const fixture = responder(rota.request().url());
    return fixture
      ? rota.fulfill({ json: fixture })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  const filtros = page.locator('.francescato-filtros');
  const painel = filtros;
  const revisao = filtros.getByLabel('Revisão do caso', { exact: true });
  const consultaEquipe = page.waitForRequest(
    (pedido) => new URL(pedido.url()).pathname === caminhoEquipe,
  );
  try {
    await page.goto('/web/index.html#carteira');
    await painel.locator('summary').click();
    await consultaEquipe;
    await revisao.selectOption('vencida');
    await revisao.focus();
  } finally {
    liberar();
  }
  const responsavel = filtros.getByLabel('Responsável', { exact: true });
  const opcao = responsavel.locator('option').nth(2);
  await expect(opcao).toBeAttached();
  await expect(painel).toHaveAttribute('open', '');
  await expect(revisao).toBeFocused();
  await expect(revisao).toHaveValue('vencida');
  const usuario = await opcao.getAttribute('value');
  if (!usuario) throw new Error('Responsável fictício ausente.');
  const pedido = page.waitForRequest((requisicao) => {
    const url = new URL(requisicao.url());
    return (
      url.pathname === '/api/pacientes' && url.searchParams.get('filtro_responsavel') === usuario
    );
  });
  await responsavel.selectOption(usuario);
  await pedido;
});

test('volta da ficha devolve foco à linha da Carteira', async ({ page }) => {
  await prepararSessao(page, 'tecnica');
  await page.route('**/api/**', (rota) => {
    const fixture = responder(rota.request().url());
    return fixture
      ? rota.fulfill({ json: fixture })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await page.goto('/web/index.html#carteira');
  const linha = page.locator(`[data-paciente-id="${PACIENTE_IDS[0]}"]`);
  await linha.click();
  await expect(page.locator('#ficha-title')).toBeVisible();
  await page.goBack();
  await expect(linha).toBeFocused();
  await page.goForward();
  await expect(page.locator('#ficha-title')).toBeVisible();
  await page.getByRole('link', { name: 'Casos', exact: true }).click();
  await expect(linha).toBeFocused();

  const pendencias = page.locator(`[data-pendencias-paciente-id="${PACIENTE_IDS[0]}"]`);
  await expect(pendencias).toBeVisible();
  await pendencias.click({ timeout: 5000 });
  await expect(page).toHaveURL(new RegExp(`#paciente/${PACIENTE_IDS[0]}/pendencias$`));
  await page.locator('#ficha-voltar').click({ timeout: 5000 });
  await expect(pendencias).toBeFocused();

  const apoio = page.locator(`[data-apoio-pendencias="${PACIENTE_IDS[0]}"]`);
  await expect(apoio).toHaveAttribute('href', `#paciente/${PACIENTE_IDS[0]}/pendencias`);
  await apoio.press('Enter');
  await expect(page).toHaveURL(new RegExp(`#paciente/${PACIENTE_IDS[0]}/pendencias$`));
  await page.locator('#ficha-voltar').click();
  await expect(apoio).toBeFocused();
});

for (const moverRolagem of [false, true]) {
  test(`volta pelo painel de atenção ${moverRolagem ? 'respeita a rolagem posterior' : 'conserva o recorte e a posição após a Agenda lenta'}`, async ({
    page,
  }) => {
    await prepararSessao(page, 'google');
    let consultasAgenda = 0;
    let liberarAgenda = () => {};
    const espera = new Promise<void>((resolver) => {
      liberarAgenda = resolver;
    });
    await page.route('**/api/**', async (rota) => {
      const pedido = rota.request();
      const url = new URL(pedido.url());
      if (url.pathname === caminhoAgenda && ++consultasAgenda > 1) await espera;
      const fixture = obterResposta(url, pedido.method(), {
        perfil: 'profissional',
        extra: 'normal',
      });
      return rota.fulfill(
        fixture ? { status: fixture.status, json: fixture.corpo } : { status: 404, json: {} },
      );
    });

    const carteira = page.locator('.francescato-casos');
    const agenda = carteira.getByRole('region', { name: 'Próximos compromissos' });
    const filtros = carteira.locator('.francescato-filtros');
    const busca = carteira.getByRole('searchbox');
    const atalho = carteira
      .getByRole('region', { name: 'Casos que exigem atenção' })
      .getByRole('link', { name: /Abrir pendências/ });
    const posicao = () =>
      atalho.evaluate((el) => ({
        y: el.getBoundingClientRect().top,
        rolagem: window.scrollY,
        altura: document.documentElement.scrollHeight,
      }));

    try {
      await page.goto('/web/index.html#carteira');
      await expect(agenda.getByText(compromisso)).toBeVisible();
      await filtros.locator('summary').press('Enter');
      await filtros.getByLabel('Pendências', { exact: true }).selectOption('abertas');
      await expect(carteira.getByText('2 casos nesta página.')).toBeVisible();
      await filtros.locator('summary').press('Enter');
      await carteira.getByRole('button', { name: 'Próxima' }).click();
      await expect(carteira.getByText('Página 2')).toBeVisible();
      await busca.fill('Prova 7');
      await expect(atalho).toHaveCount(1);
      await atalho.focus();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const antes = await posicao();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/pendencias$/);
      await page.locator('#ficha-voltar').click();
      await expect(agenda.getByText('Carregando compromissos…')).toBeVisible();
      await expect(atalho).toBeFocused();
      if (moverRolagem) {
        await page.mouse.move(50, 300);
        await page.mouse.wheel(0, -10_000);
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      }
      liberarAgenda();
      await expect(agenda.getByText(compromisso)).toBeVisible();
      await expect(busca).toHaveValue('Prova 7');
      await expect(carteira.getByText('Página 2')).toBeVisible();
      await expect(filtros.locator('summary')).toContainText('Com pendência em aberto');
      await expect(atalho).toBeFocused();
      if (moverRolagem) {
        await page.evaluate(
          () =>
            new Promise<void>((resolver) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolver())),
            ),
        );
        expect(await page.evaluate(() => scrollY)).toBe(0);
        return;
      }
      await expect.poll(async () => Math.abs((await posicao()).y - antes.y)).toBeLessThanOrEqual(1);
      const depois = await posicao();
      if (Math.abs(depois.altura - antes.altura) <= 1)
        expect(Math.abs(depois.rolagem - antes.rolagem)).toBeLessThanOrEqual(1);
    } finally {
      liberarAgenda();
    }
  });
}

test('trilho revela rótulo e preserva foco ao cruzar 1024 px', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepararSessao(page, 'tecnica');
  await page.route('**/api/**', (rota) => {
    const fixture = responder(rota.request().url());
    return fixture
      ? rota.fulfill({ json: fixture })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await page.goto('/web/index.html#carteira');
  const titulo = page.getByRole('heading', { name: 'Casos', level: 2, exact: true });
  await expect(titulo).toBeFocused();
  await page.getByRole('button', { name: 'Compactar navegação' }).click();
  const link = page.getByRole('link', { name: 'Casos', exact: true });
  const rotulo = link.locator('.casca-rotulo-trilho');
  await link.hover();
  await expect(rotulo).toBeVisible();
  await page.mouse.move(800, 200);
  await link.focus();
  await expect(rotulo).toBeVisible();
  await page.setViewportSize({ width: 1023, height: 900 });
  const menu = page.getByRole('button', { name: 'Abrir menu', exact: true });
  await expect(menu).toBeFocused();
  await menu.click();
  await expect(page.getByRole('button', { name: 'Fechar menu' })).toBeFocused();
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeFocused();
});

test('fila de Seu dia abre o caso sem nova identificação e volta à mesma ação', async ({
  page,
}) => {
  await prepararSessao(page, 'tecnica');
  const leituras: string[] = [];
  let adiarResumo = false;
  let liberarResumo = () => {};
  const resumoAtrasado = new Promise<void>((resolver) => {
    liberarResumo = resolver;
  });
  await page.route('**/api/**', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname === '/api/sessao') return rota.fulfill({ json: sessaoProfissional });
    // O resumo da Home é agregado. Só as consultas a um UUID identificam um caso.
    if (/^\/api\/pacientes\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(url.pathname))
      leituras.push(url.pathname);
    if (url.pathname === '/api/pacientes')
      return rota.fulfill({
        json: envelope({
          itens: [
            {
              id: PACIENTE_IDS[0],
              nome: 'Pessoa fictícia da fila',
              nome_preferencia: null,
              versao: 1,
            },
          ],
          proximo_cursor: null,
        }),
      });
    if (url.pathname === '/api/pacientes/resumo') {
      if (adiarResumo) await resumoAtrasado;
      const resumo = obterResposta(url, 'GET', { perfil: 'profissional' });
      return rota.fulfill({ status: resumo?.status ?? 404, json: resumo?.corpo ?? {} });
    }
    const fixture = responder(url.href);
    return fixture
      ? rota.fulfill({ json: fixture })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await page.goto('/web/index.html#home');
  const resumoPronto = page.locator('#home-view').getByText('Total de casos', { exact: true });
  await expect(resumoPronto).toBeVisible();
  const link = page.locator(`#home-view a[data-paciente-id="${PACIENTE_IDS[0]}"]`).first();
  await link.focus();
  const posicao = await page.evaluate(() => scrollY);
  await page.keyboard.press('Enter');
  await expect(page.locator('#ficha-title')).toBeVisible();
  await expect(page.locator('#home-view')).toBeHidden();
  expect(leituras).toEqual([]);
  await page.locator('#ficha-voltar').click();
  await expect(link).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(posicao);
  await link.press('Enter');
  await expect(page.locator('#ficha-title')).toBeVisible();
  await page.goBack();
  await expect(link).toBeFocused();
  const recente = page.locator(`#home-view a[href="#paciente/${PACIENTE_IDS[0]}/visao"]`);
  await recente.scrollIntoViewIfNeeded();
  const topoRecentes = await recente.evaluate((alvo) => alvo.getBoundingClientRect().top);
  await recente.press('Enter');
  await expect(page.locator('#ficha-title')).toBeVisible();
  adiarResumo = true;
  const pedidoResumo = page.waitForRequest('**/api/pacientes/resumo');
  await page.goBack();
  await pedidoResumo;
  await expect(recente).toBeFocused();
  liberarResumo();
  await expect(resumoPronto).toBeVisible();
  await expect
    .poll(() =>
      recente.evaluate(
        (alvo, topo) => Math.abs(alvo.getBoundingClientRect().top - topo),
        topoRecentes,
      ),
    )
    .toBeLessThan(2);
});

test('link direto mostra espera neutra até confirmar a pessoa fora da primeira página', async ({
  page,
}) => {
  await prepararSessao(page, 'tecnica');
  const id = PACIENTE_IDS[0];
  const caso = `/api/pacientes/${id}`;
  let liberar = () => {};
  const espera = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  await page.route('**/api/**', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname === '/api/pacientes')
      return rota.fulfill({ json: envelope({ itens: [], proximo_cursor: null }) });
    if (url.pathname === caso) {
      await espera;
      return rota.fulfill({
        json: envelope({
          id,
          nome: 'Pessoa confirmada no link direto',
          nome_preferencia: null,
          versao: 3,
          data_nascimento: null,
          contatos: [],
          acompanhamento: [],
        }),
      });
    }
    const fixture = responder(url.href);
    return fixture
      ? rota.fulfill({ json: fixture })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  const consultando = page.waitForRequest((pedido) => new URL(pedido.url()).pathname === caso);
  try {
    await page.goto(`/web/index.html#paciente/${id}/pendencias`);
    await consultando;
    await expect(page.getByText('Confirmando acesso à ficha…')).toBeVisible();
    await expect(page.locator('#ficha-view')).toBeHidden();
    await expect(page.locator('#lista-view')).toBeHidden();
  } finally {
    liberar();
  }
  await expect(page.locator('#ficha-title')).toHaveText('Pessoa confirmada no link direto');
  await expect(page.getByText('Confirmando acesso à ficha…')).toHaveCount(0);
});

test('endereço antigo de Registrar evolução abre o editor após escolher e confirmar o caso, com rascunho protegido', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepararSessao(page, 'tecnica');
  const caso = PACIENTE_IDS[1];
  const chamadas: string[] = [];
  const chaves: (string | undefined)[] = [];
  let negarDiario = true;
  let liberarCatalogo = () => {};
  const catalogo = new Promise<void>((resolver) => {
    liberarCatalogo = resolver;
  });
  await page.route('**/api/**', async (rota) => {
    const url = new URL(rota.request().url());
    if (PACIENTE_IDS.some((id) => url.pathname.startsWith(`/api/pacientes/${id}`)))
      chamadas.push(url.pathname);
    if (url.pathname === `/api/pacientes/${caso}/vinculo`)
      return rota.fulfill({ json: envelope({ paciente_id: caso }) });
    if (url.pathname === '/api/diario/disponibilidade') {
      await catalogo;
      return rota.fulfill({ json: envelope({ disponivel: true, areas: [] }) });
    }
    if (url.pathname === `/api/pacientes/${caso}/diario`) {
      if (negarDiario)
        return rota.fulfill({
          status: 403,
          json: criarErroPublico('sem_permissao', PACIENTE_IDS[0]),
        });
      if (rota.request().method() === 'GET') return rota.fulfill({ json: envelope([]) });
      chaves.push(rota.request().headers()['x-chave-idempotencia']);
      return rota.fulfill({
        status: 503,
        json: criarErroPublico('servico_indisponivel', PACIENTE_IDS[0]),
      });
    }
    const fixture = responder(url.href);
    return rota.fulfill({ status: fixture ? 200 : 404, json: fixture ?? {} });
  });
  // Jornadas, fatia 1: o seletor saiu da lateral e da busca; links antigos continuam valendo.
  await page.goto('/web/index.html#carteira/registrar-evolucao');
  const linha = page.getByRole('button', { name: /Registrar evolução de Bruno/ });
  await expect(linha).toBeVisible();
  expect(chamadas).toEqual([]);
  await linha.click();
  const painel = page.locator('#ficha-painel');
  await expect(page.locator('#workspace-feedback')).toContainText('Esta área não está liberada');
  await expect(
    painel.getByRole('heading', { name: 'Registrar evolução profissional' }),
  ).toHaveCount(0);
  await page.locator('#ficha-voltar').click();
  await expect(linha).toBeFocused();
  negarDiario = false;
  chamadas.length = 0;
  await linha.click();
  await expect(painel.getByText('Ainda não há registros no diário deste caso.')).toBeVisible();
  await expect(
    painel.getByRole('heading', { name: 'Registrar evolução profissional' }),
  ).toHaveCount(0);
  liberarCatalogo();
  await expect(
    painel.getByRole('heading', { name: 'Registrar evolução profissional' }),
  ).toBeVisible();
  const area = painel.getByLabel('Área (obrigatória)', { exact: true });
  const atividade = painel.getByLabel('Atividade (obrigatória para publicar)', { exact: true });
  await expect(area).toBeFocused();
  expect(chamadas).toEqual([
    `/api/pacientes/${caso}/vinculo`,
    `/api/pacientes/${caso}/retrato-equipe`,
    `/api/pacientes/${caso}/diario`,
  ]);
  await area.fill('Acompanhamento fictício');
  await painel.getByLabel('Data do atendimento (obrigatória)').fill('02/12/2026');
  await atividade.fill('Registro fictício em edição');
  const salvar = painel.getByRole('button', { name: 'Salvar rascunho' });
  await salvar.click();
  await expect(salvar).toBeEnabled();
  await salvar.click();
  await expect.poll(() => chaves.length).toBe(2);
  expect(chaves[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(chaves[1]).toBe(chaves[0]);

  await page.locator('#ficha-voltar').click();
  await page.getByRole('button', { name: 'Continuar nesta seção' }).click();
  await expect(atividade).toHaveValue('Registro fictício em edição');
  await page.locator('#ficha-voltar').click();
  await page.getByRole('button', { name: 'Sair e descartar' }).click();
  await expect(linha).toBeFocused();
});

test('anexar documento aguarda vínculo e audiência e uma confirmação atrasada não reabre a ficha', async ({
  page,
}) => {
  await prepararSessao(page, 'tecnica');
  const caso = PACIENTE_IDS[1];
  const caminho = `/api/pacientes/${caso}`;
  const chamadas: string[] = [];
  const envios: { chave: string | undefined; id: string | undefined }[] = [];
  let liberar = () => {};
  const atraso = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  let resposta: 'atrasada' | 'negada' | 'sem-audiencia' | 'permitida' = 'atrasada';
  let liberarCategorias = () => {};
  const aguardarCategorias = new Promise<void>((resolver) => {
    liberarCategorias = resolver;
  });
  await page.route('**/api/**', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname.startsWith(caminho)) chamadas.push(url.pathname);
    if (url.pathname === `${caminho}/vinculo`) {
      if (resposta === 'atrasada') {
        await atraso;
        return rota.fulfill({ json: envelope({ paciente_id: caso }) }).catch(() => {});
      }
      if (resposta === 'negada')
        return rota.fulfill({
          status: 403,
          json: criarErroPublico('sem_permissao', PACIENTE_IDS[0]),
        });
      return rota.fulfill({ json: envelope({ paciente_id: caso }) });
    }
    if (url.pathname === `${caminho}/documentos`) {
      if (resposta === 'sem-audiencia')
        return rota.fulfill({
          status: 403,
          json: criarErroPublico('sem_permissao', PACIENTE_IDS[0]),
        });
      if (rota.request().method() === 'POST') {
        envios.push({
          chave: rota.request().headers()['x-chave-idempotencia'],
          id: rota
            .request()
            .postData()
            ?.match(/name="documento_id"\r\n\r\n([0-9a-f-]{36})/)?.[1],
        });
        return rota.fulfill({
          status: 503,
          json: criarErroPublico('servico_indisponivel', PACIENTE_IDS[0]),
        });
      }
      return rota.fulfill({ json: envelope({ documentos: [] }) });
    }
    if (url.pathname === '/api/documentos/disponibilidade') {
      await aguardarCategorias;
      return rota.fulfill({
        json: envelope({ disponivel: true, categorias: ['Relatório fictício'] }),
      });
    }
    const fixture = responder(url.href);
    return rota.fulfill({ status: fixture ? 200 : 404, json: fixture ?? {} });
  });
  await page.goto('/web/index.html#carteira/anexar-documento');
  const linha = page.getByRole('button', { name: /Anexar documento de Bruno/ });
  await expect(linha).toBeVisible();
  expect(chamadas).toEqual([]);
  const pedidoVinculo = page.waitForRequest(`**${caminho}/vinculo`);
  await linha.click();
  await pedidoVinculo;
  await expect(page.locator('#ficha-view')).toBeHidden();
  await page.goBack();
  await expect(linha).toBeVisible();
  liberar();
  resposta = 'negada';
  await linha.click();
  await expect(page.locator('#workspace-feedback')).toContainText('Escolha o caso');
  await expect(page.locator('#ficha-view')).toBeHidden();
  expect(chamadas).toEqual([`${caminho}/vinculo`, `${caminho}/vinculo`]);

  resposta = 'sem-audiencia';
  await linha.click();
  await expect(page.locator('#workspace-feedback')).toContainText('Esta área não está liberada');
  await expect(page.getByLabel('Arquivo', { exact: true })).toHaveCount(0);
  await page.locator('#ficha-voltar').click();
  await expect(linha).toBeFocused();

  resposta = 'permitida';
  await linha.click();
  await expect(page.getByText('Nenhum documento anexado a este caso ainda.')).toBeVisible();
  await expect(page.getByLabel('Arquivo', { exact: true })).toHaveCount(0);
  liberarCategorias();
  await expect(page.getByRole('heading', { name: 'Anexar documento' })).toBeVisible();
  await expect(page.getByLabel('Arquivo', { exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Anexar', exact: true })).toBeEnabled();
  await page.locator('#documento-arquivo').setInputFiles({
    name: 'documento-ficticio.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nAnexo fictício'),
  });
  await page.locator('#documento-categoria').selectOption('Relatório fictício');
  await page.locator('#documento-audiencia').selectOption('equipe');
  const anexar = page.getByRole('button', { name: 'Anexar', exact: true });
  await anexar.click();
  await expect(page.locator('#ficha-painel')).toContainText('O envio pode ter sido concluído.');
  await page.getByRole('button', { name: 'Repetir o mesmo envio' }).click();
  await expect.poll(() => envios.length).toBe(2);
  expect(envios[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
  expect(envios[0]?.chave).toMatch(/^[0-9a-f-]{36}$/);
  expect(envios[1]).toEqual(envios[0]);

  resposta = 'negada';
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#ficha-view')).toBeHidden();
  await expect(page.getByLabel('Arquivo', { exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/#carteira$/);
});

test('Ver fila completa do Seu dia abre a carteira com o filtro do servidor', async ({ page }) => {
  await prepararSessao(page, 'tecnica');
  await page.route('**/api/**', (rota) => {
    // A fila de Seu dia é do Profissional; a Home da Administradora é a Central (J3).
    if (new URL(rota.request().url()).pathname === '/api/sessao')
      return rota.fulfill({ json: sessaoProfissional });
    const fixture = responder(rota.request().url());
    return rota.fulfill({ status: fixture ? 200 : 404, json: fixture ?? {} });
  });
  await page.goto('/web/index.html#home');
  const recorte = page.waitForRequest(
    (pedido) => new URL(pedido.url()).searchParams.get('filtro_pendencia') === 'abertas',
  );
  await page.getByRole('button', { name: /Ver fila completa/ }).click();
  await recorte;
  await expect(page).toHaveURL(/#carteira\/pendencias$/);
});

for (const negarEscrita of [false, true]) {
  test(`Verificar disponibilidade para agendar na Home do Case Manager ${negarEscrita ? 'aguarda recusa do serviço' : 'abre o editor após confirmar a conexão e grava pela operação existente'}`, async ({
    page,
  }) => {
    await prepararSessao(page, 'google');
    let consultasEscrita = 0;
    let liberarEscrita = () => {};
    const aguardarEscrita = new Promise<void>((resolver) => {
      liberarEscrita = resolver;
    });
    const operacoes: unknown[] = [];
    await page.route('**/api/**', async (rota) => {
      const pedido = rota.request();
      const url = new URL(pedido.url());
      if (url.pathname === '/api/agenda/google/pendencia') {
        consultasEscrita++;
        await aguardarEscrita;
        if (negarEscrita) return rota.fulfill({ status: 403, json: { codigo: 'sem_permissao' } });
      }
      if (url.pathname === '/api/agenda/google/operacoes') {
        operacoes.push(pedido.postDataJSON());
        return rota.fulfill({ json: { estado: 'confirmado' } });
      }
      const fixture = obterResposta(url, pedido.method(), {
        perfil: 'profissional',
        funcao: 'case_manager',
      });
      return rota.fulfill({ status: fixture?.status ?? 404, json: fixture?.corpo ?? {} });
    });
    await page.goto('/web/index.html');
    const agendar = page.getByRole('button', { name: 'Verificar disponibilidade para agendar' });
    await expect(agendar).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Agendar compromisso', exact: true }),
    ).toHaveCount(0);
    expect(consultasEscrita).toBe(0);
    await agendar.click();
    const agenda = page.locator('#agenda-individual');
    await expect(agenda.getByRole('heading', { name: 'Minha agenda' })).toBeVisible();
    await expect.poll(() => consultasEscrita).toBe(1);
    try {
      await expect(agenda.getByLabel('Início', { exact: true })).toBeHidden();
      expect(operacoes).toEqual([]);
    } finally {
      liberarEscrita();
    }
    if (negarEscrita) {
      await expect(agenda).toContainText('O acesso para alterar a agenda não está disponível.');
      await expect(agenda.getByRole('button', { name: 'Novo compromisso' })).toHaveCount(0);
      await expect(agenda.getByLabel('Início', { exact: true })).toBeHidden();
      expect(operacoes).toEqual([]);
      await page.goBack();
      await expect(agendar).toHaveCount(0);
    } else {
      const inicio = agenda.getByLabel('Início', { exact: true });
      await expect(inicio).toBeFocused();
      await inicio.fill('2026-12-03T13:00');
      await agenda.getByLabel('Fim', { exact: true }).fill('2026-12-03T14:00');
      await agenda.getByRole('button', { name: 'Salvar compromisso' }).click();
      await expect(agenda).toContainText('Operação confirmada no Google Calendar.');
      expect(operacoes).toEqual([
        {
          acao: 'criar',
          operacao_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          inicio: '2026-12-03T16:00:00.000Z',
          fim: '2026-12-03T17:00:00.000Z',
        },
      ]);
    }
  });
}

test('reconcilia operação da Agenda quando a lista de 30 dias está indisponível', async ({
  page,
}) => {
  await prepararSessao(page, 'google');
  let pendente = true;
  await page.route('**/api/**', (rota) => {
    const pedido = rota.request();
    const url = new URL(pedido.url());
    if (url.pathname === caminhoAgenda) {
      const duracao =
        Date.parse(url.searchParams.get('fim') ?? '') -
        Date.parse(url.searchParams.get('inicio') ?? '');
      if (duracao > 86_400_000) return rota.fulfill({ status: 503, json: {} });
    }
    if (url.pathname === '/api/agenda/google/pendencia')
      return rota.fulfill({ json: { estado: pendente ? 'pendente' : 'nenhuma' } });
    if (url.pathname === '/api/agenda/google/reconciliar') {
      pendente = false;
      return rota.fulfill({ json: { estado: 'confirmado' } });
    }
    const fixture = obterResposta(url, pedido.method(), {
      perfil: 'profissional',
      funcao: 'case_manager',
    });
    return rota.fulfill({ status: fixture?.status ?? 404, json: fixture?.corpo ?? {} });
  });
  await page.goto('/web/index.html');
  await page.getByRole('button', { name: 'Verificar disponibilidade para agendar' }).click();
  const agenda = page.locator('#agenda-individual');
  await expect(agenda).toContainText('Não foi possível consultar a agenda');
  await expect(agenda.getByRole('button', { name: 'Novo compromisso' })).toHaveCount(0);
  await agenda.getByRole('button', { name: 'Verificar situação no Google' }).click();
  await expect(agenda).toContainText('Operação confirmada no Google Calendar.');
  await expect(agenda.getByLabel('Início', { exact: true })).toBeHidden();
});

for (const negarCatalogo of [false, true]) {
  test(`Carteira entrega os nomes separadamente dos casos (catálogo ${negarCatalogo ? 'negado' : 'autorizado'})`, async ({
    page,
  }) => {
    await prepararSessao(page, 'tecnica');
    let consultasCatalogo = 0;
    let liberar = () => {};
    const espera = new Promise<void>((resolver) => {
      liberar = resolver;
    });
    await page.route('**/api/**', async (rota) => {
      const url = new URL(rota.request().url());
      if (url.pathname === '/api/admin/concessoes-equipe') {
        consultasCatalogo++;
        await espera;
        return negarCatalogo
          ? rota.fulfill({ status: 403, json: criarErroPublico('sem_permissao', PACIENTE_IDS[0]) })
          : rota.fulfill({ json: envelope(concessoesEquipe) });
      }
      if (url.pathname === '/api/pacientes') {
        return rota.fulfill({
          json: envelope(
            url.searchParams.has('cursor')
              ? { itens: [pacientes.itens[0]], proximo_cursor: null }
              : { itens: [pacientes.itens[1]], proximo_cursor: 'segunda-pagina' },
          ),
        });
      }
      const fixture = responder(url.href);
      return fixture
        ? rota.fulfill({ json: fixture })
        : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
    });

    try {
      await page.goto('/web/index.html#carteira');
      await expect(page.getByRole('cell', { name: 'Sem responsável indicado' })).toBeVisible();
      expect(consultasCatalogo).toBe(0);
      const consulta = page.waitForRequest('**/api/admin/concessoes-equipe?*');
      await page.getByRole('button', { name: 'Próxima' }).click();
      await consulta;
      await expect(page.getByRole('button', { name: /Abrir ficha de Gela/ })).toBeEnabled();
      await expect(page.getByText('Nome indisponível')).toBeVisible();
    } finally {
      liberar();
    }
    if (negarCatalogo) {
      await expect(page.getByText('Nome indisponível')).toBeVisible();
      await page.getByRole('button', { name: 'Anterior' }).click();
      await page.getByRole('button', { name: 'Próxima' }).click();
      await expect(page.getByText('Nome indisponível')).toBeVisible();
      await expect(page.getByText(/Ana Ficticia/)).toHaveCount(0);
    } else await expect(page.getByRole('cell', { name: /Ana Ficticia/ })).toBeVisible();
    expect(consultasCatalogo).toBe(1);
  });
}

test('seletor de Documentos não consulta Agenda ao entrar nem ao voltar da Ficha', async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('modo-acesso', 'google');
    sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
  });
  const agenda: string[] = [];
  page.on('request', (pedido) => {
    const caminho = new URL(pedido.url()).pathname;
    if (caminho.startsWith('/api/agenda/')) agenda.push(caminho);
  });
  await page.route('**/api/**', (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          capacidades: [],
          usuario: {
            ...sessaoAdministrador.usuario,
            perfil: 'profissional',
            funcao: 'case_manager',
          },
        }),
      });
    if (url.pathname === `/api/pacientes/${PACIENTE_IDS[1]}/vinculo`)
      return rota.fulfill({ json: envelope({ paciente_id: PACIENTE_IDS[1] }) });
    if (url.pathname.startsWith('/api/agenda/')) {
      if (url.pathname === '/api/agenda/google/conexao')
        return rota.fulfill({
          json: {
            estado: 'conectado',
            versao: '1',
            operacao_id: PACIENTE_IDS[0],
            autorizacao: 'comprovante-ficticio',
          },
        });
      return rota.fulfill({ json: { dados: [] } });
    }
    const fixture = responder(url.href);
    return fixture
      ? rota.fulfill({ json: fixture })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await page.goto('/web/index.html#carteira/documentos');
  const linha = page.getByRole('button', { name: /Consultar documentos de Bruno/ });
  await expect(linha).toBeVisible();
  expect(agenda).toEqual([]);
  await linha.click();
  await expect(page.locator('#ficha-title')).toContainText('Bruno');
  await page.locator('#ficha-voltar').click();
  await expect(linha).toBeFocused();
  expect(agenda).toEqual([]);

  const consultaLegitima = page.waitForRequest('**/api/agenda/google/compromissos**');
  await page.getByRole('button', { name: 'Voltar ao Seu dia' }).click();
  await consultaLegitima;
  expect(agenda).toEqual(['/api/agenda/google/conexao', '/api/agenda/google/compromissos']);
});

test('foco da busca sobrevive às duas travessias do limite de 1024 px', async ({ page }) => {
  await prepararSessao(page, 'tecnica');
  await page.route('**/api/**', (rota) => {
    const dados = responder(rota.request().url());
    return rota.fulfill({ status: dados ? 200 : 404, json: dados ?? {} });
  });
  await page.setViewportSize({ width: 1024, height: 844 });
  await page.goto('/web/index.html#home');
  const busca = page.getByRole('search', { name: 'Destinos' });
  const campo = busca.getByRole('searchbox', { name: 'Buscar no Francescato' });
  const abrir = busca.getByRole('button', { name: 'Buscar no Francescato' });
  await campo.fill('funciona');
  await campo.press('Tab');
  await expect(busca.getByRole('link', { name: 'Como funciona' })).toBeFocused();
  await page.setViewportSize({ width: 1023, height: 844 });
  await expect(abrir).toBeFocused({ timeout: 2000 });
  await abrir.press('Enter');
  await expect(campo).toBeFocused();
  await page.setViewportSize({ width: 1024, height: 844 });
  await expect(campo).toBeFocused({ timeout: 2000 });
});

for (const manterBusca of [true, false]) {
  test(`recusa de seção descarta resultado e ${manterBusca ? 'recupera seu foco' : 'respeita o foco externo'}`, async ({
    page,
  }) => {
    await prepararSessao(page, 'tecnica');
    const id = PACIENTE_IDS[0];
    let liberarIdentidade = () => {};
    const identidadePendente = new Promise<void>((resolver) => {
      liberarIdentidade = resolver;
    });
    let liberar = () => {};
    const espera = new Promise<void>((resolver) => {
      liberar = resolver;
    });
    await page.route('**/api/**', async (rota) => {
      const url = new URL(rota.request().url());
      if (url.pathname === `/api/pacientes/${id}`) await identidadePendente;
      if (url.pathname === `/api/pacientes/${id}/diario`) {
        await espera;
        return rota.fulfill({ status: 403, json: criarErroPublico('sem_permissao', id) });
      }
      const dados = obterResposta(url, rota.request().method(), { perfil: 'administrador' });
      return rota.fulfill({ status: dados?.status ?? 404, json: dados?.corpo ?? {} });
    });
    try {
      await page.goto(`/web/index.html#paciente/${id}/diario`);
      await expect(page.locator('#workspace-feedback')).toContainText('Confirmando acesso à ficha');
      const busca = page.getByRole('search', { name: 'Destinos' });
      await busca.getByRole('button', { name: 'Buscar no Francescato' }).press('Enter');
      const campo = busca.getByRole('searchbox', { name: 'Buscar no Francescato' });
      await campo.fill('Diário');
      const resultado = busca.getByRole('link', { name: 'Diário', exact: true });
      await expect(resultado).toHaveCount(0);
      const pedidoDiario = page.waitForRequest(`**/api/pacientes/${id}/diario`);
      liberarIdentidade();
      await pedidoDiario;
      await expect(page.locator('#ficha-title')).toBeVisible();
      await expect(campo).toBeFocused();
      await expect(campo).toHaveValue('Diário');
      await expect(resultado).toHaveAttribute('href', `#paciente/${id}/diario`);
      await campo.press('Tab');
      await expect(resultado).toBeFocused();
      const voltar = page.locator('#ficha-voltar');
      if (!manterBusca) await voltar.focus();
      liberar();
      await expect(page.locator('#workspace-feedback')).toContainText(
        'Esta área não está liberada',
      );
      await expect(resultado).toHaveCount(0);
      if (manterBusca) {
        await expect(campo).toBeFocused({ timeout: 2000 });
        await expect(busca.getByRole('status')).toHaveText('Nada encontrado.');
      } else {
        await expect(voltar).toBeFocused();
      }
    } finally {
      liberarIdentidade();
      liberar();
    }
  });
}

test('buscar a seção atual conserva rascunho, histórico e foco sem confirmação', async ({
  page,
}) => {
  await prepararSessao(page, 'tecnica');
  const id = PACIENTE_IDS[0];
  await page.route('**/api/**', (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname === `/api/pacientes/${id}/diario`) return rota.fulfill({ json: envelope([]) });
    const dados = obterResposta(url, rota.request().method(), { perfil: 'administrador' });
    return rota.fulfill({ status: dados?.status ?? 404, json: dados?.corpo ?? {} });
  });
  await page.goto(`/web/index.html#paciente/${id}/diario`);
  const tamanho = await page.evaluate(() => history.length);
  const atividade = page.locator('#ficha-painel textarea').first();
  await atividade.fill('Rascunho fictício ainda aberto');
  const busca = page.getByRole('search', { name: 'Destinos' });
  await busca.getByRole('button', { name: 'Buscar no Francescato' }).press('Enter');
  const campo = busca.getByRole('searchbox', { name: 'Buscar no Francescato' });
  await campo.fill('Diário');
  await campo.press('Tab');
  await busca.getByRole('link', { name: 'Diário' }).press('Enter');
  await expect(page.getByRole('tabpanel', { name: 'Diário' })).toBeFocused({ timeout: 2000 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/diario$/);
  await expect(atividade).toHaveValue('Rascunho fictício ainda aberto');
  expect(await page.evaluate(() => history.length)).toBe(tamanho);
});

for (const { largura, origem } of [
  { largura: 1440, origem: 'busca' },
  { largura: 390, origem: 'busca' },
  // A gaveta "Mais" do app já não repete as seções do caso (item 34, problema 8): elas vivem
  // só nas abas da Ficha, cobertas em `ficha-primitivas.pw.ts`.
] as const) {
  test(`navegação por ${origem} a ${largura} px foca o título da Ficha enquanto o Plano carrega`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: largura, height: 844 });
    await prepararSessao(page, 'tecnica');
    const id = PACIENTE_IDS[0];
    let liberarPlano = () => {};
    const espera = new Promise<void>((resolver) => {
      liberarPlano = resolver;
    });
    await page.route('**/api/**', async (rota) => {
      const url = new URL(rota.request().url());
      if (url.pathname === `/api/pacientes/${id}/diario`)
        return rota.fulfill({ json: envelope([]) });
      if (url.pathname === `/api/pacientes/${id}/plano`) await espera;
      const dados = obterResposta(url, rota.request().method(), { perfil: 'administrador' });
      return rota.fulfill({ status: dados?.status ?? 404, json: dados?.corpo ?? {} });
    });
    try {
      await page.goto(`/web/index.html#paciente/${id}/diario`);
      const tamanho = await page.evaluate(() => history.length);
      const ficha = page.locator('#ficha-view');
      const titulo = ficha.getByRole('heading', { level: 2, name: pacientes.itens[0].nome });
      const diario = ficha.getByRole(largura === 390 ? 'tabpanel' : 'tab', { name: 'Diário' });
      const plano = ficha.locator('#ficha-aba-plano');
      const atividade = ficha.locator('#ficha-painel textarea').first();
      const rascunho = 'Rascunho fictício ainda em edição';
      await atividade.fill(rascunho);

      const busca = page.getByRole('search', { name: 'Destinos' });
      const abrirBusca = busca.getByRole('button', { name: 'Buscar no Francescato' });
      const campo = busca.getByRole('searchbox', { name: 'Buscar no Francescato' });
      async function ativar(rotulo: string) {
        if (largura === 390) await abrirBusca.press('Enter');
        await campo.fill(rotulo);
        await campo.press('Tab');
        const link = busca.getByRole('link', { name: rotulo, exact: true });
        await expect(link).toBeFocused();
        await link.press('Enter');
      }

      await ativar('Diário');
      await expect(diario).toBeFocused();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(atividade).toHaveValue(rascunho);
      expect(await page.evaluate(() => history.length)).toBe(tamanho);

      const descarte = page.getByRole('dialog', {
        name: 'Sair e descartar o que ainda não foi confirmado?',
      });
      await ativar('Plano de cuidado');
      await descarte.getByRole('button', { name: 'Continuar nesta seção' }).press('Enter');
      await expect(descarte).toHaveCount(0);
      const controleOrigem = largura === 390 ? abrirBusca : campo;
      await expect(controleOrigem).toBeFocused();
      await expect(page).toHaveURL(/\/diario$/);
      await expect(atividade).toHaveValue(rascunho);
      expect(await page.evaluate(() => history.length)).toBe(tamanho);

      await ativar('Plano de cuidado');
      await descarte.getByRole('button', { name: 'Sair e descartar' }).press('Enter');
      await expect(page).toHaveURL(/\/plano$/);
      const marcadorAtivo =
        (await plano.getAttribute('role')) === 'tab' ? 'aria-selected' : 'aria-current';
      await expect(plano).toHaveAttribute(marcadorAtivo, 'true');
      await expect(ficha.getByText('Carregando plano de cuidado…')).toBeVisible();
      const tituloPlano = ficha.getByRole('heading', { name: 'Plano de cuidado', exact: true });
      await expect(tituloPlano).toHaveCount(0);
      await expect(titulo).toBeFocused({ timeout: 2000 });
      await expect(titulo).toBeInViewport();
      liberarPlano();
      await expect(
        ficha
          .getByRole('region', { name: 'Etapas do plano' })
          .getByRole('heading', { name: 'Plano de cuidado', exact: true }),
      ).toBeVisible();
      await expect(titulo).toBeFocused();
      expect(await page.evaluate(() => history.length)).toBe(tamanho + 1);
    } finally {
      liberarPlano();
    }
  });
}

test('Administração aberta pelo endereço informa a recusa ao profissional', async ({ page }) => {
  await prepararSessao(page, 'tecnica');
  await page.route('**/api/**', (rota) => {
    const pedido = rota.request();
    const url = new URL(pedido.url());
    if (url.pathname === '/api/financeiro/audiencia')
      return rota.fulfill({ json: envelope({ permitida: false }) });
    const fixture = obterResposta(url, pedido.method(), { perfil: 'profissional' });
    return rota.fulfill({ status: fixture?.status ?? 404, json: fixture?.corpo ?? {} });
  });

  await page.goto('/web/index.html#administracao/configuracao');
  await expect(page).toHaveURL(/#carteira$/);
  await expect(page.locator('#administracao-view')).toBeHidden();
  await expect(page.locator('#workspace-feedback')).toHaveText(
    'Você não tem acesso a esta área da Administração.',
  );
});

for (const papel of ['atuo', 'titular', 'substituto'] as const) {
  test(`Relatório mensal pelo endereço com papel ${papel}`, async ({ page }) => {
    await prepararSessao(page, 'tecnica');
    const id = PACIENTE_IDS[0];
    let consultas = 0;
    await page.route('**/api/**', (rota) => {
      const pedido = rota.request();
      const url = new URL(pedido.url());
      if (url.pathname === '/api/meus-casos')
        return rota.fulfill({
          json: envelope({
            casos: [{ paciente_id: id, paciente_nome: 'Pessoa fictícia', papel }],
            motivos_disponiveis: false,
            revisao_disponivel: false,
          }),
        });
      if (url.pathname === `/api/relatorios-mensais/${id}`) {
        consultas += 1;
        return rota.fulfill({
          json: envelope({ pode_gerar: true, competencia_atual: '2026-12-01', relatorios: [] }),
        });
      }
      const fixture = obterResposta(url, pedido.method(), { perfil: 'profissional' });
      return rota.fulfill({ status: fixture?.status ?? 404, json: fixture?.corpo ?? {} });
    });

    const enderecoCaso = `#paciente/${id}/`;
    await page.goto(`/web/index.html${enderecoCaso}relatorio-mensal`);
    const aviso = page.locator('#workspace-feedback');
    if (papel === 'atuo') {
      await expect(page).toHaveURL(new RegExp(`${enderecoCaso}visao$`));
      await expect(aviso).toHaveText('Você não tem acesso a esta seção.');
    } else {
      await expect.poll(() => consultas).toBeGreaterThan(0);
      await expect(page).toHaveURL(new RegExp(`${enderecoCaso}relatorio-mensal$`));
      await expect(aviso).toBeEmpty();
    }
    // A seção vive só no "Mais" da Ficha (item 34, problema 8), com um nome só.
    const mais = page.locator('#ficha-mais-secoes');
    await mais.locator('summary').click();
    const destino = mais.locator('#ficha-aba-relatorio-mensal');
    if (papel === 'atuo') {
      await expect(destino).toHaveCount(0);
      expect(consultas).toBe(0);
    } else {
      await mais.getByRole('button', { name: 'Documentos e relatórios' }).click();
      await expect(destino).toBeVisible();
    }
    await page.getByRole('button', { name: 'Abrir menu', exact: true }).click();
    await expect(page.getByRole('link', { name: /^Relatório/ })).toHaveCount(0);
  });
}

// Jornadas, fatia 1: seção sem permissão, aberta por endereço, é recusa anunciada.
for (const secao of ['cadastro', 'xyz']) {
  test(`endereço da seção ${secao} ${secao === 'xyz' ? 'desconhecida volta à Visão sem anunciar recusa' : 'fora do acesso anuncia a recusa'}`, async ({
    page,
  }) => {
    await prepararSessao(page, 'tecnica');
    await page.route('**/api/**', (rota) => {
      const pedido = rota.request();
      const url = new URL(pedido.url());
      if (url.pathname === `/api/pacientes/${PACIENTE_IDS[0]}/vinculo`)
        return rota.fulfill({ json: envelope({ paciente_id: PACIENTE_IDS[0] }) });
      const fixture = obterResposta(url, pedido.method(), { perfil: 'profissional' });
      return rota.fulfill({ status: fixture?.status ?? 404, json: fixture?.corpo ?? {} });
    });
    await page.goto(`/web/index.html#paciente/${PACIENTE_IDS[0]}/${secao}`);
    await expect(page.locator('#ficha-title')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#paciente/${PACIENTE_IDS[0]}/visao$`));
    const aviso = page.locator('#workspace-feedback');
    if (secao === 'xyz') await expect(aviso).toBeEmpty();
    else {
      await expect(aviso).toHaveText('Você não tem acesso a esta seção.');
      await expect(aviso).toHaveAttribute('role', 'status');
      // O aviso vale para a recusa, não para a próxima seção escolhida.
      await page.locator(`a[href="#paciente/${PACIENTE_IDS[0]}/diario"]`).first().click();
      await expect(page).toHaveURL(new RegExp(`#paciente/${PACIENTE_IDS[0]}/diario$`));
      await expect(aviso).toBeEmpty();
      // Com a Ficha já aberta, digitar o endereço da seção negada também anuncia.
      await page.evaluate((id) => {
        location.hash = `#paciente/${id}/cadastro`;
      }, PACIENTE_IDS[0]);
      await expect(aviso).toHaveText('Você não tem acesso a esta seção.');
      await expect(page).toHaveURL(new RegExp(`#paciente/${PACIENTE_IDS[0]}/diario$`));
    }
  });
}

// Jornadas, fatia 1: a busca do topo acha a pessoa e abre a Ficha só pelo teclado.
for (const largura of [390, 1440]) {
  test(`busca do topo abre a Ficha de uma pessoa pelo teclado a ${largura} px`, async ({
    page,
  }) => {
    await page.setViewportSize(
      largura === 390 ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    );
    await prepararSessao(page, 'tecnica');
    await page.route('**/api/**', (rota) => {
      const url = new URL(rota.request().url());
      if (url.pathname === '/api/busca')
        return rota.fulfill({
          json: envelope({
            itens: [
              {
                tipo: 'caso',
                paciente_id: PACIENTE_IDS[1],
                id: PACIENTE_IDS[1],
                rotulo: 'Bruno Costa Ficcional',
                secao: 'visao',
              },
            ],
            parcial: [],
            compromissosDisponiveis: false,
          }),
        });
      if (url.pathname === `/api/pacientes/${PACIENTE_IDS[1]}/vinculo`)
        return rota.fulfill({ json: envelope({ paciente_id: PACIENTE_IDS[1] }) });
      const fixture = responder(url.href);
      return fixture
        ? rota.fulfill({ json: fixture })
        : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
    });
    await page.goto('/web/index.html#home');
    const busca = page.getByRole('search', { name: 'Destinos' });
    const campo = busca.getByRole('searchbox', { name: 'Buscar no Francescato' });
    if (largura === 390)
      await busca.getByRole('button', { name: 'Buscar no Francescato' }).press('Enter');
    else await campo.focus();
    await expect(campo).toBeFocused();
    await campo.pressSequentially('bruno');
    const pessoa = busca.getByRole('link', { name: 'Bruno Costa Ficcional' });
    await expect(pessoa).toBeVisible();
    // Enter no campo leva ao primeiro resultado; a pessoa vem antes dos destinos.
    await campo.press('Enter');
    await expect(pessoa).toBeFocused();
    await pessoa.press('Enter');
    await expect(page).toHaveURL(new RegExp(`#paciente/${PACIENTE_IDS[1]}/visao$`));
    await expect(page.locator('#ficha-title')).toContainText('Bruno');
    await expect(busca.getByRole('link', { name: 'Bruno Costa Ficcional' })).toHaveCount(0);
  });
}
