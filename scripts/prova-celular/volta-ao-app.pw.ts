import { expect, type Page, type TestInfo, test } from '@playwright/test';
import { criarErroPublicoSemCampos } from '../../packages/contracts/src/erros.js';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';

/* A abertura inicial reserva a página. Na volta à aba, a rota e a moldura
 * permanecem enquanto a sessão é confirmada. A Carteira espera a leitura
 * autorizada do recorte antes de mostrar novamente os dados. */

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

const NOME_A = pacientes.itens[0].nome;
const NOME_B = 'Outra Pessoa Ficcional';
const SID = sessaoAdministrador.session_id;

type Resposta = { status?: number; json: unknown };

/** API dublê com portões: um caminho segurado só responde quando `liberar` é chamado. */
async function montarApi(page: Page, respostas: Record<string, () => Resposta>) {
  const pedidos: string[] = [];
  const portoes = new Map<string, { aberto: Promise<void>; abrir: () => void }>();
  await page.route('**/api/**', async (rota) => {
    const url = new URL(rota.request().url());
    pedidos.push(
      url.pathname === '/api/tour' && rota.request().method() !== 'GET'
        ? 'escrita de tour'
        : url.pathname,
    );
    await portoes.get(url.pathname)?.aberto;
    const propria = respostas[url.pathname]?.();
    if (propria) return rota.fulfill(propria);
    const corpo = responder(url.href);
    return corpo
      ? rota.fulfill({ json: corpo })
      : rota.fulfill({ status: 404, json: criarErroPublicoSemCampos('nao_encontrado', id(99, 9)) });
  });
  return {
    pedidos,
    segurar(caminho: string) {
      let abrir = () => {};
      const aberto = new Promise<void>((resolver) => {
        abrir = resolver;
      });
      portoes.set(caminho, { aberto, abrir });
    },
    liberar(caminho: string) {
      portoes.get(caminho)?.abrir();
      portoes.delete(caminho);
    },
  };
}

async function visibilidade(page: Page, oculta: boolean) {
  return page.evaluate((oculta) => {
    const inicio = performance.now();
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => oculta });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (oculta ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
    return inicio;
  }, oculta);
}

async function entrarComoTecnica(page: Page) {
  await page.addInitScript((sid) => {
    if (sessionStorage.getItem('modo-acesso')) return;
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'A'.repeat(22));
    sessionStorage.setItem('sessao-tecnica', sid);
  }, SID);
}

const nomeNaTela = (page: Page, nome: string) =>
  page.locator('#patients-view').getByText(nome).first();

const TELAS = [
  ['celular', 390, 844],
  ['desktop', 1440, 900],
] as const;

async function conferirAberturaPendente(page: Page) {
  const progresso = page.locator('#progresso-acesso');
  await expect(progresso).toHaveText('Verificando seu acesso…');
  await expect(progresso).toHaveAttribute('role', 'status');
  await expect(progresso).toHaveCSS('width', '1px');
  await expect(page.locator('[aria-busy="true"] #progresso-acesso')).toHaveCount(0);
  await Promise.all([
    expect.soft(page.locator('#abertura-esqueleto')).toBeVisible({ timeout: 1_000 }),
    expect.soft(page.locator('#revalidacao-status')).toBeHidden({ timeout: 1_000 }),
    expect.soft(page.locator('#conteudo')).toHaveAttribute('aria-busy', 'true', { timeout: 1_000 }),
    expect.soft(page.locator('#topo-acesso')).toBeHidden({ timeout: 1_000 }),
  ]);
  await expect(page.locator('#login-view')).toBeHidden();
  await expect(page.locator('#patients-view')).toBeHidden();
  await expect(page.locator('#session-role')).toBeHidden();
  await expect(page.getByText(NOME_A)).toHaveCount(0);
}

async function conferirEsqueletoDeRetomada(page: Page) {
  const esqueleto = page.locator('#abertura-esqueleto');
  await expect(esqueleto).toBeVisible();
  await expect(esqueleto).toHaveAttribute('aria-hidden', 'true');
  expect(await esqueleto.textContent()).toMatch(/^\s*$/);
}

async function conferirRetomadaPendente(page: Page, rota: RegExp) {
  const status = page.locator('#revalidacao-status');
  await expect(page).toHaveURL(rota);
  await expect(page.locator('html[data-retomada]')).toHaveCount(1);
  await expect(page.locator('#casca-barra')).toBeVisible();
  await expect(status).toBeVisible();
  await expect(status).toHaveRole('status');
  await expect(status).toHaveText('Confirmando acesso…');
  await expect(status).toHaveCSS('max-width', 'max-content');
  await conferirEsqueletoDeRetomada(page);
  await expect(page.locator('#login-view')).toBeHidden();
  await expect(page.locator('#patients-view')).toBeHidden();
  await expect(page.locator('#session-role')).toBeHidden();
  await expect(page.getByText(NOME_A)).toHaveCount(0);
}

async function capturar(page: Page, info: TestInfo, nome: string) {
  await info.attach(nome, {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png',
  });
}

for (const [tela, width, height] of TELAS) {
  test(`#51 · ${tela}: a ficha recupera o foco após 31 s e o reload inicia outra abertura`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    await entrarComoTecnica(page);
    const api = await montarApi(page, {
      [`/api/pacientes/${pacientes.itens[0].id}/vinculo`]: () => ({
        json: envelope({ paciente_id: pacientes.itens[0].id }),
      }),
    });
    await page.goto('/web/index.html#carteira');
    const linha = page.locator(`[data-paciente-id="${pacientes.itens[0].id}"]`);
    await linha.click();
    const voltar = page.locator('#ficha-voltar');
    await voltar.focus();
    await expect(voltar).toBeFocused();
    const rota = page.url();
    await visibilidade(page, true);
    await page.clock.setSystemTime(Date.now() + 31_000);
    api.segurar('/api/sessao');
    await visibilidade(page, false);
    await expect(page.locator('#patients-view')).toBeHidden();
    await conferirEsqueletoDeRetomada(page);
    api.liberar('/api/sessao');
    await expect(voltar).toBeFocused();
    await expect(page).toHaveURL(rota);
    await voltar.click();
    await expect(linha).toBeFocused();
    api.segurar('/api/sessao');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await conferirAberturaPendente(page);
    api.liberar('/api/sessao');
    await expect(linha).toBeVisible();
  });

  for (const pausa of [0, 61] as const) {
    test(`#51 · ${tela}: retorno após ${pausa} s espera sessão e recorte novo`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      if (pausa) await page.clock.install();
      await entrarComoTecnica(page);
      const api = await montarApi(page, {});
      await page.goto('/web/index.html#carteira');
      await expect(nomeNaTela(page, NOME_A)).toBeVisible({ timeout: 15_000 });
      await visibilidade(page, true);
      if (pausa) await page.clock.setSystemTime(Date.now() + pausa * 1_000);
      await expect(page.locator('#patients-view')).toBeHidden();
      await expect(page.getByText(NOME_A)).toHaveCount(0);

      api.segurar('/api/sessao');
      api.segurar('/api/pacientes');
      const antes = api.pedidos.length;
      const pedidosNaVolta = () => api.pedidos.slice(antes);
      const inicio = performance.now();
      try {
        await visibilidade(page, false);
        await expect.poll(pedidosNaVolta).toContain('/api/sessao');
        await conferirRetomadaPendente(page, /#carteira$/);
        expect(pedidosNaVolta()).not.toContain('/api/pacientes');
        await capturar(page, info, 'sessao-pendente');

        const sessaoLiberada = performance.now();
        api.liberar('/api/sessao');
        await expect.poll(pedidosNaVolta).toContain('/api/pacientes');
        await expect(page).toHaveURL(/#carteira$/);
        await expect(page.getByText(NOME_A)).toHaveCount(0);
        await capturar(page, info, 'recorte-pendente');

        const recorteLiberado = performance.now();
        api.liberar('/api/pacientes');
        await expect(nomeNaTela(page, NOME_A)).toBeVisible();
        const recorteVisivel = performance.now();
        await expect(page.locator('#revalidacao-status')).toBeHidden();
        await expect(page.locator('#abertura-esqueleto')).toBeHidden();
        await expect(page.locator('#conteudo')).not.toHaveAttribute('aria-busy', 'true');
        const consultas = pedidosNaVolta().filter((pedido) => pedido === '/api/sessao').length;
        expect(consultas).toBe(1);
        await info.attach('medida-da-retomada', {
          body: JSON.stringify({
            consultas,
            esperaDaSessaoMs: sessaoLiberada - inicio,
            esperaDoRecorteMs: recorteLiberado - sessaoLiberada,
            liberacaoDoRecorteAteCarteiraMs: recorteVisivel - recorteLiberado,
          }),
          contentType: 'application/json',
        });
        await capturar(page, info, 'recorte-confirmado');
      } finally {
        api.liberar('/api/sessao');
        api.liberar('/api/pacientes');
      }
    });
  }
}

/** Resumo de "Seu dia" da semana corrente (segunda a segunda, em São Paulo). O resumo não tem
 *  limite de idade na exibição: só o descarte da volta o impede de reaparecer depois de 60 s. */
function resumoDaSemana(total: number) {
  const hoje = new Date(Date.now() - 3 * 3_600_000);
  const inicio = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate()));
  inicio.setUTCDate(inicio.getUTCDate() - ((inicio.getUTCDay() + 6) % 7));
  const fim = new Date(inicio);
  fim.setUTCDate(fim.getUTCDate() + 7);
  return {
    escopo: 'carteira_autorizada',
    total_casos: total,
    casos_com_pendencia_aberta: 0,
    cadastros_na_semana: 0,
    semana: {
      inicio: inicio.toISOString().slice(0, 10),
      fim_exclusivo: fim.toISOString().slice(0, 10),
      fuso: 'America/Sao_Paulo',
    },
    casos_aguardando_retorno: 0,
    casos_ativos: total,
    distribuicao_por_situacao: [],
  };
}

test('volta depois de 60 s: o guardado foi descartado e a tela espera a releitura', async ({
  page,
}) => {
  await page.clock.install();
  await entrarComoTecnica(page);
  const api = await montarApi(page, {
    // Recorte do Profissional: sem casos ativos nem distribuição, que são da Administradora.
    '/api/pacientes/resumo': () => ({
      json: envelope({
        ...resumoDaSemana(739),
        casos_ativos: null,
        distribuicao_por_situacao: null,
      }),
    }),
    // A Home da Administradora é a Central (J3), sem o resumo; o do Profissional o mostra.
    '/api/sessao': () => ({
      json: envelope({
        ...sessaoAdministrador,
        capacidades: [],
        usuario: { ...sessaoAdministrador.usuario, perfil: 'profissional' },
      }),
    }),
  });
  await page.goto('/web/index.html#home');
  const total = page.locator('#home-view').getByText('739').first();
  await expect(total).toBeVisible({ timeout: 15_000 });
  await visibilidade(page, true);
  // O relógio salta sem disparar timers, como num celular que congelou a aba: o descarte não
  // pode depender do coletor do cache, que roda num timer.
  await page.clock.setSystemTime(Date.now() + 61_000);

  api.segurar('/api/pacientes/resumo');
  const antes = api.pedidos.length;
  await visibilidade(page, false);
  await expect.poll(() => api.pedidos.slice(antes)).toContain('/api/pacientes/resumo');
  await expect(page.locator('#home-view')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.locator('#home-view').getByText('739')).toHaveCount(0);
  api.liberar('/api/pacientes/resumo');
  await expect(total).toBeVisible();
});

for (const [tela, width, height] of TELAS) {
  for (const [cenario, status, codigo, mensagem] of [
    ['sessão expirada ou encerrada', 401, 'nao_autenticado', /Seu acesso foi encerrado/],
    ['acesso revogado', 403, 'sem_permissao', /Entre com uma conta autorizada/],
  ] as const) {
    test(`#51 · ${tela}: ${cenario} ao voltar`, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      await entrarComoTecnica(page);
      let recusada = false;
      const api = await montarApi(page, {
        '/api/sessao': () =>
          recusada
            ? { status, json: criarErroPublicoSemCampos(codigo, id(99, 1)) }
            : { json: envelope(sessaoAdministrador) },
      });
      await page.goto('/web/index.html#carteira');
      await expect(nomeNaTela(page, NOME_A)).toBeVisible({ timeout: 15_000 });
      await visibilidade(page, true);
      recusada = true;
      api.segurar('/api/sessao');
      await visibilidade(page, false);
      try {
        await conferirRetomadaPendente(page, /#carteira$/);
        await capturar(page, info, 'sessao-pendente');
      } finally {
        api.liberar('/api/sessao');
      }
      await expect(page.locator('#login-view')).toBeVisible();
      await expect(page.locator('#login-feedback')).toHaveText(mensagem);
      await expect(page.locator('#abertura-esqueleto')).toBeHidden();
      await expect(page.getByText(NOME_A)).toHaveCount(0);
      await expect(page.locator('#patients-view')).toBeHidden();
      await capturar(page, info, 'sessao-recusada');
    });
  }

  test(`#51 · ${tela}: a próxima conta não vê o guardado da anterior`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await entrarComoTecnica(page);
    const contaB = {
      ...sessaoAdministrador,
      session_id: id(98, 1),
      usuario: { ...sessaoAdministrador.usuario, id: id(98, 2) },
    };
    let sessaoAtual: unknown = sessaoAdministrador;
    const listaB = {
      itens: [{ ...pacientes.itens[1], id: id(97, 1), nome: NOME_B }],
      proximo_cursor: null,
    };
    const api = await montarApi(page, {
      '/api/sessao': () => ({ json: envelope(sessaoAtual) }),
      '/api/auth/tecnica': () => ({ json: envelope(contaB) }),
      '/api/pacientes': () =>
        sessaoAtual === contaB ? { json: envelope(listaB) } : { json: envelope(pacientes) },
    });
    await page.goto('/web/index.html#carteira');
    // Primeira carga: a VM compartilhada pode estar carregada.
    await expect(nomeNaTela(page, NOME_A)).toBeVisible({ timeout: 15_000 });
    await visibilidade(page, true);
    // Noutra aba, a pessoa saiu e entrou com outra conta: o cookie agora é da conta B.
    sessaoAtual = contaB;
    api.segurar('/api/sessao');
    await visibilidade(page, false);
    try {
      await conferirRetomadaPendente(page, /#carteira$/);
      await capturar(page, info, 'sessao-pendente');
    } finally {
      api.liberar('/api/sessao');
    }
    await expect(page.locator('#login-view')).toBeVisible();
    await expect(page.locator('#abertura-esqueleto')).toBeHidden();
    await expect(page.getByText(NOME_A)).toHaveCount(0);

    // A conta B entra nesta aba; a lista dela fica segurada: nada da conta A pode aparecer.
    api.segurar('/api/pacientes');
    const antesDaContaB = api.pedidos.length;
    await page.locator('#acesso-tecnico > summary').click();
    await page.locator('#email').fill('tecnica@example.test');
    await page.locator('#password').fill('senha-ficticia');
    await page.locator('#login-form').evaluate((form) => (form as HTMLFormElement).requestSubmit());
    await expect(page.locator('#patients-view')).toBeVisible();
    await expect.poll(() => api.pedidos.slice(antesDaContaB)).toContain('/api/pacientes');
    await expect(page.getByText(NOME_A)).toHaveCount(0);
    api.liberar('/api/pacientes');
    await expect(nomeNaTela(page, NOME_B)).toBeVisible();
    await expect(page.getByText(NOME_A)).toHaveCount(0);
  });
}

for (const [tela, width, height] of TELAS) {
  test(`#51 · ${tela}: logout limpa a Carteira antes da resposta`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await entrarComoTecnica(page);
    const saida = '/api/sessao/sair';
    const api = await montarApi(page, {
      [saida]: () => ({ json: envelope({ encerrada_localmente: true, pendencia_externa: false }) }),
    });
    await page.goto('/web/index.html#carteira');
    await expect(nomeNaTela(page, NOME_A)).toBeVisible({ timeout: 15_000 });
    api.segurar(saida);
    const menu =
      width === 390
        ? page
            .getByRole('navigation', { name: 'Área de trabalho' })
            .getByRole('button', { name: 'Mais', exact: true })
        : page.locator('details.casca-conta > summary[aria-label="Conta"]');
    try {
      await menu.click();
      await page.getByRole('button', { name: 'Sair', exact: true }).click();
      await expect.poll(() => api.pedidos).toContain(saida);
      await expect(page.locator('#patients-view')).toBeHidden();
      await expect(page.getByText(NOME_A)).toHaveCount(0);
      await expect(page.locator('#login-view')).toBeHidden();
      await capturar(page, info, 'logout-pendente');
      const sessoes = api.pedidos.filter((p) => p === '/api/sessao').length;
      await visibilidade(page, true);
      await visibilidade(page, false);
      expect(api.pedidos.filter((p) => p === '/api/sessao')).toHaveLength(sessoes);
    } finally {
      api.liberar(saida);
    }
    await expect(page.locator('#login-view')).toBeVisible();
    await expect(page.getByText(NOME_A)).toHaveCount(0);
    await capturar(page, info, 'logout-confirmado');
  });
}

for (const [tela, width, height] of TELAS) {
  test(`#51 · ${tela}: Financeiro oculto em 503 e despesa antiga ausente em 403`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height });
    await entrarComoTecnica(page);
    const caso = id(81, 1);
    const descricao = '[TESTE] Despesa protegida';
    const sessao = '/api/sessao';
    const audiencia = '/api/financeiro/audiencia';
    const despesas = `/api/financeiro/casos/${caso}/despesas`;
    let rodada = 0;
    const api = await montarApi(page, {
      [sessao]: () => ({
        json: envelope({
          ...sessaoAdministrador,
          capacidades: [],
          usuario: { ...sessaoAdministrador.usuario, perfil: 'financeiro' },
        }),
      }),
      [audiencia]: () =>
        rodada === 1
          ? { status: 503, json: criarErroPublicoSemCampos('servico_indisponivel', id(99, 1)) }
          : { json: envelope({ permitida: true }) },
      '/api/financeiro/catalogo': () => ({
        json: envelope({
          equipe: [],
          casos: [{ paciente_id: caso, nome: '[TESTE] Caso financeiro' }],
        }),
      }),
      [despesas]: () =>
        rodada === 2
          ? { status: 403, json: criarErroPublicoSemCampos('sem_permissao', id(99, 2)) }
          : {
              json: envelope([
                {
                  despesa_id: id(81, 2),
                  paciente_id: caso,
                  descricao,
                  valor_centavos: 2000,
                  data: '2026-12-05',
                  responsavel_usuario_id: sessaoAdministrador.usuario.id,
                  autorizacao: '[TESTE] Autorização',
                  autor_usuario_id: sessaoAdministrador.usuario.id,
                  registrado_em: '2026-12-05T12:00:00.000Z',
                  versao: 1,
                  retificacao_de_versao: null,
                  motivo_retificacao: null,
                  tem_comprovante: false,
                },
              ]),
            },
    });
    await page.goto('/web/index.html#administracao/financeiro/despesas');
    const seletor = page.getByRole('combobox', { name: 'Caso', exact: true });
    await expect(seletor.locator(`option[value="${caso}"]`)).toHaveCount(1);
    await seletor.selectOption(caso);
    await page.getByRole('button', { name: 'Consultar despesas' }).click();
    await expect(page.getByText(descricao)).toBeVisible();
    await visibilidade(page, true);
    rodada = 1;
    api.segurar(sessao);
    api.segurar(audiencia);
    const antes = api.pedidos.length;
    try {
      await visibilidade(page, false);
      await expect.poll(() => api.pedidos.slice(antes)).toContain(sessao);
      await conferirRetomadaPendente(page, /#administracao\/financeiro\/despesas$/);
      expect(api.pedidos.slice(antes)).not.toContain(audiencia);
      await expect(page.getByText(descricao)).toHaveCount(0);
      await capturar(page, info, 'financeiro-sessao-pendente');

      api.liberar(sessao);
      await expect.poll(() => api.pedidos.slice(antes)).toContain(audiencia);
      await expect(page.locator('#patients-view')).toBeHidden();
      expect(api.pedidos.slice(antes)).not.toContain(despesas);
      await expect(page.getByText(descricao)).toHaveCount(0);
      await capturar(page, info, 'financeiro-audiencia-pendente');
    } finally {
      api.liberar(sessao);
      api.liberar(audiencia);
    }
    await expect(
      page.getByText('Não foi possível confirmar o acesso ao Financeiro.'),
    ).toBeVisible();
    await expect(page.getByText(descricao)).toHaveCount(0);
    await capturar(page, info, 'financeiro-503');
    rodada = 2;
    api.segurar(despesas);
    try {
      await page.getByRole('button', { name: 'Tentar novamente' }).click();
      await expect.poll(() => api.pedidos.slice(antes)).toContain(despesas);
      await expect(page.getByText(descricao)).toHaveCount(0);
    } finally {
      api.liberar(despesas);
    }
    await expect(page.getByText('Sua conta não tem acesso ao financeiro.')).toBeVisible();
    await expect(page.getByText(descricao)).toHaveCount(0);
    await capturar(page, info, 'financeiro-403');
  });
}

test('#51 · espera da retomada sobrevive à sondagem inicial do Financeiro', async ({ page }) => {
  await entrarComoTecnica(page);
  const caminhoAudiencia = '/api/financeiro/audiencia';
  const caminhoSessao = '/api/sessao';
  const api = await montarApi(page, {
    [caminhoAudiencia]: () => ({ json: envelope({ permitida: false }) }),
  });
  api.segurar(caminhoAudiencia);
  await page.goto('/web/index.html#administracao/financeiro');
  await expect.poll(() => api.pedidos).toContain(caminhoAudiencia);
  const formulario = page.locator('#login-fields');
  await expect(formulario).toHaveAttribute('disabled', '');
  const sessoesConsultadas = () => api.pedidos.filter((pedido) => pedido === caminhoSessao).length;

  await visibilidade(page, true);
  api.segurar(caminhoSessao);
  try {
    await visibilidade(page, false);
    await expect.poll(sessoesConsultadas).toBe(2);
    api.liberar(caminhoAudiencia);
    // A abertura inicial termina enquanto a retomada ainda espera a confirmação da sessão.
    await expect(formulario).not.toHaveAttribute('disabled', '');
    await conferirAberturaPendente(page);
  } finally {
    api.liberar(caminhoAudiencia);
    api.liberar(caminhoSessao);
  }
  await expect(page.locator('#patients-view')).toBeVisible();
  await expect(page.locator('#abertura-esqueleto')).toBeHidden();
  await expect(page.locator('#progresso-acesso')).toBeEmpty();
  expect(sessoesConsultadas()).toBe(2);
});

test('#51 · a retomada inconclusiva oferece nova tentativa', async ({ page }) => {
  await entrarComoTecnica(page);
  let indisponivel = false;
  const api = await montarApi(page, {
    '/api/sessao': () =>
      indisponivel
        ? { status: 503, json: criarErroPublicoSemCampos('servico_indisponivel', id(99, 1)) }
        : { json: envelope(sessaoAdministrador) },
  });
  await page.goto('/web/index.html#carteira');
  await expect(nomeNaTela(page, NOME_A)).toBeVisible({ timeout: 15_000 });
  await visibilidade(page, true);
  indisponivel = true;
  await visibilidade(page, false);

  const status = page.locator('#revalidacao-status');
  const tentar = page
    .locator('#revalidacao-status + div')
    .getByRole('button', { name: 'Tentar novamente', exact: true });
  await expect(status).toBeVisible();
  await expect(status).toHaveText('Não foi possível confirmar a sessão.');
  await expect(tentar).toBeFocused();
  await expect(page.locator('#abertura-esqueleto')).toBeHidden();
  await expect(page.locator('#progresso-acesso')).toBeEmpty();
  // Ao sair para a barra do navegador, o Chromium pode conservar activeElement.
  // O evento blur confirma a saída mesmo quando a árvore de foco não muda.
  await tentar.evaluate((botao) => {
    botao.addEventListener('blur', () => botao.setAttribute('data-perdeu-foco', 'sim'), {
      once: true,
    });
  });
  await page.keyboard.press('Shift+Tab');
  await expect(tentar).toHaveAttribute('data-perdeu-foco', 'sim');
  await page.keyboard.press('Tab');
  await expect(tentar).toBeFocused();

  indisponivel = false;
  api.segurar('/api/sessao');
  try {
    await page.keyboard.press('Enter');
    await conferirRetomadaPendente(page, /#carteira$/);
  } finally {
    api.liberar('/api/sessao');
  }
  await expect(nomeNaTela(page, NOME_A)).toBeVisible();
  await expect(tentar).toBeHidden();
});

const sessaoFamilia = {
  ...sessaoAdministrador,
  usuario: { ...sessaoAdministrador.usuario, perfil: 'familia' },
  capacidades: [],
};

for (const [cenario, modo] of [
  ['recente', 'familiar'],
  ['recente', 'interno'],
  ['antiga', 'familiar'],
  ['expirada', 'familiar'],
  ['outra conta', 'familiar'],
  ['escopo alterado', 'interno'],
] as const) {
  test(`Família (${modo}) na volta: ${cenario}`, async ({ page }) => {
    if (cenario === 'antiga') await page.clock.install();
    const rotaSessao = modo === 'interno' ? '/api/sessao' : '/api/familiar/sessao';
    await page.addInitScript(
      ({ sid, modo }) => {
        sessionStorage.setItem('modo-acesso', modo);
        sessionStorage.setItem(`fluxo-${modo}`, 'A'.repeat(22));
        sessionStorage.setItem(`sessao-${modo}`, sid);
      },
      { sid: SID, modo },
    );
    let sessao: Resposta = { json: envelope(sessaoFamilia) };
    const api = await montarApi(page, {
      [rotaSessao]: () => sessao,
      '/api/familiar/pacientes': () => ({ json: envelope(pacientes) }),
    });
    await page.goto('/web/index.html#carteira');
    await expect(nomeNaTela(page, NOME_A)).toBeVisible({ timeout: 15_000 });

    // O tour inicial é importado sob demanda e também atende o perfil familiar.
    // Aguarde essa consulta antes de medir os pedidos da retomada.
    await expect.poll(() => api.pedidos).toContain('/api/tour');

    if (cenario === 'antiga') {
      // A página envelhece antes da ocultação. Voltar logo depois não renova a
      // idade da leitura, mesmo com os timers congelados.
      await page.clock.setSystemTime(Date.now() + 61_000);
    }
    await visibilidade(page, true);
    await expect(page.locator('#patients-view')).toBeHidden();
    await expect(page.getByText(NOME_A)).toHaveCount(0);
    if (cenario === 'expirada')
      sessao = { status: 401, json: criarErroPublicoSemCampos('nao_autenticado', id(99, 2)) };
    if (cenario === 'outra conta')
      sessao = {
        json: envelope({
          ...sessaoFamilia,
          session_id: id(98, 3),
          usuario: { ...sessaoFamilia.usuario, id: id(98, 4) },
        }),
      };
    if (cenario === 'escopo alterado')
      sessao = {
        json: envelope({ ...sessaoFamilia, capacidades: ['consultar_carteira_integral'] }),
      };
    api.segurar(rotaSessao);
    api.segurar('/api/familiar/pacientes');
    const antes = api.pedidos.length;
    const pedidosNaVolta = () => api.pedidos.slice(antes);
    await visibilidade(page, false);
    await expect.poll(pedidosNaVolta).toContain(rotaSessao);
    await expect(page.locator('#patients-view')).toBeHidden();
    await expect(page.getByText(NOME_A)).toHaveCount(0);
    expect(pedidosNaVolta()).not.toContain('/api/familiar/pacientes');

    api.liberar(rotaSessao);
    if (cenario === 'expirada' || cenario === 'outra conta') {
      await expect(page.locator('#login-view')).toBeVisible();
      await expect(page.getByText(NOME_A)).toHaveCount(0);
      expect(pedidosNaVolta()).not.toContain('/api/familiar/pacientes');
    } else {
      await expect.poll(pedidosNaVolta).toContain('/api/familiar/pacientes');
      await expect(page.locator('#patients-view')).toBeVisible();
      await expect(page.getByText(NOME_A)).toHaveCount(0);
      api.liberar('/api/familiar/pacientes');
      await expect(nomeNaTela(page, NOME_A)).toBeVisible();
    }
    // A troca de escopo reinicia a consulta do tour da sessão. Só a leitura do
    // próprio tour é admitida além das rotas da Família nesse cenário.
    const tourPermitido = cenario === 'escopo alterado' ? '/api/tour' : undefined;
    expect(
      pedidosNaVolta().filter(
        (caminho) =>
          caminho !== rotaSessao &&
          caminho !== tourPermitido &&
          !caminho.startsWith('/api/familiar/'),
      ),
    ).toEqual([]);
  });
}
