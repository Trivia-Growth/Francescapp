import { resolve } from 'node:path';
import { type BrowserContext, expect, type Locator, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';
import { abrirAbaDaFicha } from './navegacao-ficha.js';

let servidor: ViteDevServer | undefined;
let origem: string;

test.use({
  viewport: { width: 320, height: 844 },
  serviceWorkers: 'block',
  reducedMotion: 'reduce',
});

test.beforeAll('aquece o Vite com a Carteira e a ficha', async ({ browser }) => {
  test.setTimeout(180_000);
  servidor = await createServer({
    root: resolve('web'),
    configFile: resolve('web/vite.config.ts'),
    server: { host: '127.0.0.1', port: 0 },
  });
  await servidor.listen();
  const endereco = servidor.httpServer?.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Vite sem porta local.');
  origem = `http://127.0.0.1:${endereco.port}`;

  // A primeira carga compila dependências do Vite e os módulos sob demanda da ficha.
  const aquecimento = await browser.newPage({ serviceWorkers: 'block' });
  try {
    await preparar(aquecimento, 'profissional');
    await aquecimento.goto(`${origem}/#carteira`, { timeout: 90_000 });
    await aquecimento.locator(`[data-paciente-id="${caso}"]`).click({ timeout: 45_000 });
    await expect(aquecimento.locator('#ficha-painel [data-secao="visao"]')).toBeVisible({
      timeout: 30_000,
    });
  } finally {
    await aquecimento.close();
  }
});

test.afterAll(async () => {
  await servidor?.close();
});

const caso = PACIENTE_IDS[0];
const detalhe = `/api/pacientes/${caso}`;

// Respostas de leitura dos módulos reais. Rotas novas ou esquecidas continuam a receber 404.
const paginaVazia = { itens: [], proximo_cursor: null };
const leiturasDaFicha = new Map<string, unknown>([
  ['/api/diario/disponibilidade', { disponivel: true, areas: ['Acompanhamento'], modelos: [] }],
  ['/api/documentos/disponibilidade', { disponivel: true, categorias: ['Laudo'] }],
  ['/api/anamnese/historico/disponibilidade', { disponivel: false, roteiro: [] }],
  ['/api/vinculo-familia', { itens: [] }],
  [
    `/api/complexidade-caso/${caso}`,
    {
      versao: 1,
      nivel: 'moderada',
      justificativa: 'Classificação fictícia.',
      registrada_em: '2026-12-01T12:00:00Z',
      editavel: true,
    },
  ],
  [
    `/api/relatorios-mensais/${caso}`,
    {
      pode_gerar: true,
      competencia_atual: '2026-12-01',
      relatorios: [],
    },
  ],
  [`${detalhe}/linha-tempo`, { ...paginaVazia, paciente_id: caso, papel: 'colaborador' }],
  [`${detalhe}/diario`, []],
  [`${detalhe}/saude`, { versao: 1, registros: [] }],
  [`${detalhe}/plano-crise`, null],
  [`${detalhe}/orientacoes`, []],
  [`${detalhe}/encaminhamentos`, []],
  [`${detalhe}/contexto-cuidado`, { versao: 1, conteudo: [] }],
  [`${detalhe}/rede-cuidado`, { versao: 1, conteudo: [] }],
  [`${detalhe}/circulo`, paginaVazia],
  [`${detalhe}/ficha-plantao/pendencias`, { pendencias: [] }],
  [`${detalhe}/tarefas/disponibilidade`, { escrita_disponivel: false }],
  [
    `${detalhe}/turnos/escala`,
    { ...paginaVazia, pode_gerir: false, profissionais: [], identidades: [] },
  ],
  [`${detalhe}/turnos/atual`, null],
  [`${detalhe}/turnos/ultimo`, null],
  [`${detalhe}/execucao-turno/catalogo`, []],
  [`${detalhe}/execucao-turno/consentimento`, null],
  [`${detalhe}/execucao-turno`, paginaVazia],
  [`${detalhe}/alteracoes-familia`, { itens: [] }],
  [`${detalhe}/contatos-familia/alteracoes`, { itens: [] }],
  [`${detalhe}/exportacoes`, { paciente_id: caso, exportacoes: [] }],
]);

async function preparar(pagina: Page, perfil: 'profissional' | 'familia' | 'administrador') {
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
          capacidades:
            perfil === 'administrador' ? ['administrar_cadastro', 'administrar_concessoes'] : [],
        }),
      });
    if (url.pathname === detalhe && perfil === 'administrador') {
      const { id, nome, nome_preferencia, versao } = pacientes.itens[0];
      return rota.fulfill({
        json: envelope({
          id,
          nome,
          nome_preferencia,
          versao,
          data_nascimento: null,
          contatos: [],
          acompanhamento: [],
        }),
      });
    }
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
    if (
      rota.request().method() === 'POST' &&
      url.pathname === `${detalhe}/execucao-turno/reconciliar`
    )
      return rota.fulfill({ json: envelope({ epoca: 1, resultado_pendente: null }) });
    if (rota.request().method() === 'GET' && leiturasDaFicha.has(url.pathname))
      return rota.fulfill({ json: envelope(leiturasDaFicha.get(url.pathname)) });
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
  test.setTimeout(120_000);
  await preparar(page, 'profissional');
  await page.goto(`${origem}/#carteira`, { timeout: 90_000 });
  const linha = page.locator(`[data-paciente-id="${caso}"]`);
  await linha.click();

  const ficha = page.locator('#ficha-view');
  await expect(ficha.locator('#ficha-title')).toHaveText('Ângela Souza Ficcional');
  await expect(
    ficha.getByRole('heading', { name: 'Visão do caso', exact: true, level: 2 }),
  ).toBeVisible();
  await expect(ficha.getByRole('button', { name: 'Voltar aos casos' })).toHaveCSS(
    'border-radius',
    '8px',
  );
  await expect(ficha.locator('[data-situacao=ativo]')).toHaveCSS('border-radius', '999px');

  const faixa = ficha.getByRole('tablist', { name: 'Seções da ficha' });
  const mais = ficha.locator('#ficha-mais-secoes');
  await expect(faixa.getByRole('tab', { name: 'Visão do caso' })).toBeVisible();
  await mais.locator('summary').press('Enter');
  await mais.getByRole('button', { name: 'Saúde e contexto' }).press('Enter');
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
  const anamnese = ficha.locator('#ficha-aba-anamnese');
  await expect(anamnese).toHaveCount(1);
  const anamneseNaFaixa = (await anamnese.getAttribute('role')) === 'tab';
  await visao.focus();
  await visao.press('ArrowRight');
  if (anamneseNaFaixa) {
    await expect(anamnese).toBeFocused();
  } else {
    // Quando só Visão cabe, a seta mantém o foco nela e o restante segue no grupo de seções.
    await expect(faixa.getByRole('tab')).toHaveCount(1);
    await expect(visao).toBeFocused();
    await expect(mais.locator('#ficha-mais-abas #ficha-aba-anamnese')).toHaveCount(1);
    await expect(mais).not.toHaveAttribute('open');
    await mais.locator(':scope > summary').press('Enter');
    await mais.getByRole('button', { name: 'Seções da ficha', exact: true }).press('Enter');
    await page.keyboard.press('Tab');
    await expect(anamnese).toBeFocused();
  }
  await expect(visao).toHaveAttribute('aria-selected', 'true');
  await anamnese.press('Enter');
  await expect(anamnese).toHaveAttribute(
    anamneseNaFaixa ? 'aria-selected' : 'aria-current',
    'true',
  );
  await expect(mais).not.toHaveAttribute('open');
  await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'ficha-aba-anamnese');
  await expect(page).toHaveURL(/\/anamnese$/);

  const voltar = ficha.getByRole('button', { name: 'Voltar aos casos' });
  await voltar.press('Enter');
  await expect(linha).toBeFocused();
});

const marcadoresDeConteudo: Readonly<Record<string, string | RegExp>> = {
  visao: 'Frequência a combinar',
  anamnese: 'Anamnese de coordenação',
  diario: 'Ainda não há registros no diário deste caso.',
  plano: 'Nenhum objetivo nesta página.',
  pendencias: 'Falta combinar a frequência de atualização do caso.',
  tarefas: 'Nenhuma tarefa neste caso.',
  documentos: 'Nenhum documento anexado a este caso ainda.',
  'linha-tempo': 'Nada registrado neste caso ainda.',
  saude: 'Nenhum registro de saúde. Adicione o primeiro abaixo.',
  crise: 'Nenhum plano de crise registrado ainda.',
  encaminhamentos: 'Encaminhamentos',
  orientacoes: 'Nenhuma orientação registrada nesta prévia.',
  contexto: 'Nenhum elemento registrado ainda.',
  rede: 'Nenhuma pessoa registrada ainda.',
  'escala-turnos': 'Nenhum turno previsto registrado neste caso.',
  'meu-turno': 'Você não tem turno aberto neste caso.',
  cadastro: 'Confira o cadastro para começar a editar.',
  equipe: 'Vínculos consultados.',
  'acesso-familia': 'Nenhuma conta da família acompanha este caso ainda.',
  'gestao-caso': 'Nível atual: Moderada',
  'execucao-cuidado': /^Catálogo consultado\./,
  'relatorio-mensal': /^Ainda não há relatório de /,
  exportacao: 'Nenhuma exportação registrada neste caso.',
};

async function conferirConteudo(painel: Locator, secao: string) {
  const texto = marcadoresDeConteudo[secao];
  if (!texto) throw new Error(`A seção ${secao} precisa de um marcador de conteúdo pronto.`);
  const conteudo = painel.locator(`[data-secao="${secao}"]`);
  if (secao === 'visao') await conteudo.locator('[data-bloco=pendencias]').scrollIntoViewIfNeeded();
  await expect(
    conteudo.getByText(texto, { exact: typeof texto === 'string' }).first(),
  ).toBeVisible();
  await expect(conteudo).not.toHaveAttribute('aria-busy', 'true');
  await expect(
    conteudo.getByText('Não foi possível abrir esta seção.', { exact: true }),
  ).toHaveCount(0);
}

// Regressão de 40d579ad, agora partindo de Tarefas. Na base o destino é direto;
// na v2 há um disclosure. As asserções são as mesmas para as duas versões.
test.describe('Atalho de Tarefas no WebKit', () => {
  test.use({ hasTouch: true });

  for (const largura of [1440, 390]) {
    test(`Tarefas → Rede com um único gesto no destino a ${largura} px`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: 844 });
      await preparar(page, 'profissional');
      await page.goto(`${origem}/#paciente/${caso}/tarefas`);
      const painel = page.locator('#ficha-painel');
      await conferirConteudo(painel, 'tarefas');
      const mais = page.locator('#ficha-mais-secoes');
      const ativar = (alvo: Locator) => (largura === 390 ? alvo.tap() : alvo.click());
      await ativar(mais.locator(':scope > summary'));
      const rede = mais.getByRole('button', { name: 'Rede de cuidado', exact: true });
      if (await mais.locator('#ficha-mais-grupo-1').count()) {
        await ativar(mais.getByRole('button', { name: 'Saúde e contexto', exact: true }));
      }
      await expect(rede).toBeVisible();
      await ativar(rede);

      await expect(page).toHaveURL(/\/rede$/);
      await conferirConteudo(painel, 'rede');
      await expect(mais).not.toHaveAttribute('open');
      await expect(painel).toHaveAccessibleName('Rede de cuidado');
      await expect(painel).toBeFocused();
    });
  }
  // Neste host o WebKit foca o botão diretamente. Isola a transferência de foco
  // observada na falha entre as duas fases de um clique real, sem disparar click via DOM.
  test('Tarefas → Rede mantém o clique quando o foco vai para o ancestral', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 844 });
    await preparar(page, 'profissional');
    await page.goto(`${origem}/#paciente/${caso}/tarefas`);
    const painel = page.locator('#ficha-painel');
    await conferirConteudo(painel, 'tarefas');
    const mais = page.locator('#ficha-mais-secoes');
    await mais.locator(':scope > summary').click();
    if (await mais.locator('#ficha-mais-grupo-1').count()) {
      await mais.getByRole('button', { name: 'Saúde e contexto', exact: true }).click();
    }
    const rede = mais.getByRole('button', { name: 'Rede de cuidado', exact: true });
    await expect(rede).toBeVisible();
    await rede.scrollIntoViewIfNeeded();
    const alvo = await rede.boundingBox();
    if (!alvo) throw new Error('O botão Rede de cuidado precisa receber o clique real.');
    const clique = await rede.evaluateHandle((botao) => {
      const estado = { confiavel: false };
      botao.addEventListener(
        'click',
        (evento) => {
          estado.confiavel = evento.isTrusted;
        },
        { once: true },
      );
      return estado;
    });
    await page.mouse.move(alvo.x + alvo.width / 2, alvo.y + alvo.height / 2);
    await page.mouse.down();
    let durante: { foco: string | undefined; aberto: boolean };
    try {
      // A v2 oferece o ancestral como superfície de foco. Na base, a transferência
      // cai no painel de Tarefas, que fica fora do menu e aciona seu onBlur.
      durante = await mais.locator('.ficha-equipe-grupos').evaluate((grupo) => {
        if (!(grupo instanceof HTMLElement)) throw new Error('Contêiner do menu ausente.');
        grupo.focus();
        if (document.activeElement !== grupo) {
          document.getElementById('ficha-painel')?.focus();
        }
        return {
          foco: document.activeElement === grupo ? 'menu' : document.activeElement?.id,
          aberto: grupo.closest('details')?.open === true,
        };
      });
    } finally {
      await page.mouse.up();
    }
    const confiavel = await clique.evaluate((estado) => estado.confiavel);
    await clique.dispose();
    const observado = { ...durante, confiavel, hash: await page.evaluate(() => location.hash) };
    await test.info().attach('foco-e-clique-em-rede', {
      body: JSON.stringify(observado, null, 2),
      contentType: 'application/json',
    });
    expect(observado).toMatchObject({ foco: 'menu', aberto: true, confiavel: true });
    await expect(page).toHaveURL(/\/rede$/);
    await conferirConteudo(painel, 'rede');
    await expect(mais).not.toHaveAttribute('open');
    await expect(painel).toBeFocused();
  });
});

const destinosComuns = [
  ['visao', 'Visão do caso'],
  ['anamnese', 'Anamnese'],
  ['diario', 'Diário'],
  ['plano', 'Plano de cuidado'],
  ['pendencias', 'Pendências'],
  ['documentos', 'Documentos'],
  ['linha-tempo', 'Linha do tempo'],
  ['saude', 'Saúde'],
  ['crise', 'Plano de crise'],
  ['encaminhamentos', 'Encaminhamentos'],
  ['orientacoes', 'Orientações'],
  ['contexto', 'Rotina e recursos'],
  ['rede', 'Rede de cuidado'],
  ['escala-turnos', 'Escala de turnos'],
] as const;
const destinosRestritos = [
  ['cadastro', 'Cadastro'],
  ['equipe', 'Equipe com acesso'],
  ['acesso-familia', 'Acesso da família'],
  ['gestao-caso', 'Complexidade e responsável'],
  ['execucao-cuidado', 'Execução e relatórios'],
  ['relatorio-mensal', 'Relatório à família'],
  ['exportacao', 'Exportação'],
] as const;

function criarVerificadorDaMatriz(
  contexto: BrowserContext,
  perfil: 'administrador' | 'profissional',
  largura: number,
) {
  const falhas: string[] = [];
  const caminho = `#paciente/${caso}`;

  async function controles(page: Page) {
    page.setDefaultTimeout(3500);
    page.setDefaultNavigationTimeout(7000);
    await page.setViewportSize({ width: largura, height: 844 });
    await preparar(page, perfil);
    const ficha = page.locator('#ficha-view');
    const mais = ficha.locator('#ficha-mais-secoes');
    const painel = ficha.locator('#ficha-painel');
    const subnav = ficha.getByRole('navigation', { name: 'Configuração do caso' });
    const aba = (id: string) => ficha.locator(`#ficha-aba-${id}`);
    const conferir = async (id: string, rotulo: string) => {
      await expect(page).toHaveURL((url) => url.hash === `${caminho}/${id}`);
      await conferirConteudo(painel, id);
      await expect(painel).toHaveAccessibleName(rotulo);
      await expect(mais).not.toHaveAttribute('open');
      await expect(aba(id)).toHaveCount(1);
      const marcador =
        (await aba(id).getAttribute('role')) === 'tab' ? 'aria-selected' : 'aria-current';
      await expect(aba(id)).toHaveAttribute(marcador, 'true');
    };
    return { page, mais, painel, subnav, aba, conferir };
  }

  type Controles = Awaited<ReturnType<typeof controles>>;
  async function verificar(
    rotulo: string,
    acao: (etapa: Controles) => Promise<void>,
    inicio = `${caminho}/tarefas`,
  ) {
    const page = await contexto.newPage();
    try {
      // Os prazos de navegação, ações e asserções falham na própria operação aguardada.
      // Um prazo em test.step deixaria a função da etapa anterior continuar no navegador.
      await test.step(rotulo, async () => {
        const etapa = await controles(page);
        await page.goto(`${origem}/${inicio}`);
        if (inicio === `${caminho}/tarefas`) await etapa.conferir('tarefas', 'Tarefas');
        await acao(etapa);
      });
    } catch (erro) {
      falhas.push(`${rotulo}: ${erro instanceof Error ? erro.message : String(erro)}`);
    } finally {
      await page.close();
    }
  }

  return { verificar, falhas, caminho };
}

test('matriz isola um erro com Mais aberto e mantém a falha agregada', async ({ context }) => {
  const { verificar, falhas } = criarVerificadorDaMatriz(context, 'profissional', 390);
  let paginaAnterior: Page | undefined;
  let confirmouRede = false;
  await verificar('Falha injetada com Mais aberto', async ({ page, mais }) => {
    paginaAnterior = page;
    await mais.locator(':scope > summary').click();
    await expect(mais).toHaveAttribute('open', '');
    throw new Error('Falha fictícia depois de abrir Mais.');
  });
  await verificar('Rede depois da falha', async ({ page, mais, aba, conferir }) => {
    expect(paginaAnterior?.isClosed()).toBe(true);
    expect(page).not.toBe(paginaAnterior);
    await expect(mais).not.toHaveAttribute('open');
    await mais.locator(':scope > summary').click();
    await mais.getByRole('button', { name: 'Saúde e contexto', exact: true }).click();
    await aba('rede').click();
    await conferir('rede', 'Rede de cuidado');
    confirmouRede = true;
  });
  expect(confirmouRede).toBe(true);
  expect(falhas).toEqual(['Falha injetada com Mais aberto: Falha fictícia depois de abrir Mais.']);
});

for (const largura of [390, 1440]) {
  for (const perfil of ['administrador', 'profissional'] as const) {
    test(`atalhos permitidos e negados da ficha de ${perfil} a ${largura} px`, async ({
      context,
    }) => {
      test.setTimeout(240_000);
      const { verificar, falhas, caminho } = criarVerificadorDaMatriz(context, perfil, largura);
      const destinos =
        perfil === 'administrador'
          ? [...destinosComuns, ...destinosRestritos]
          : ([...destinosComuns, ['meu-turno', 'Meu turno']] as const);
      await verificar('Posição do controle Tarefas conforme a largura', async ({ mais }) => {
        const recolhidas = mais.locator('#ficha-mais-abas #ficha-aba-tarefas');
        await expect(recolhidas).toHaveCount(largura === 390 ? 1 : 0);
      });

      for (const [id, rotulo] of destinos) {
        await verificar(rotulo, async ({ aba, mais, subnav, painel, conferir }) => {
          const destino = aba(id);
          if (destinosRestritos.slice(0, 4).some(([secao]) => secao === id)) {
            await mais.locator(':scope > summary').click();
            await mais.getByRole('button', { name: 'Configuração do caso', exact: true }).click();
            if (id !== 'cadastro') {
              await expect(subnav).toBeVisible();
              if (largura === 390) await subnav.getByRole('button', { expanded: false }).click();
              await destino.click();
            }
            await expect(subnav).toBeVisible();
            await expect(painel).toBeFocused();
          } else {
            await expect(destino).toHaveCount(1);
            const grupo = destino.locator('..');
            const idGrupo = await grupo.getAttribute('id');
            if (idGrupo?.startsWith('ficha-mais-')) {
              await mais.locator(':scope > summary').click();
              await mais.locator(`button[aria-controls="${idGrupo}"]`).click();
            }
            await destino.click();
            await expect(subnav).toHaveCount(0);
          }
          await conferir(id, rotulo);
        });
      }

      await verificar('Retorno a Tarefas pelo índice', async ({ page, aba, conferir }) => {
        await aba('visao').click();
        await conferir('visao', 'Visão do caso');
        await abrirAbaDaFicha(page, 'tarefas');
        await conferir('tarefas', 'Tarefas');
      });

      // Abertura pela Carteira cria a entrada. Trocas dentro da ficha mantêm essa entrada.
      await verificar(
        'Histórico e retorno de foco na Carteira',
        async ({ page, conferir }) => {
          const linha = page.locator(`[data-paciente-id="${caso}"]`);
          await linha.click();
          await abrirAbaDaFicha(page, 'tarefas');
          await conferir('tarefas', 'Tarefas');
          await page.goBack();
          await expect(page).toHaveURL(/#carteira$/);
          await expect(linha).toBeFocused();
          await page.goForward();
          await conferir('tarefas', 'Tarefas');
        },
        '#carteira',
      );

      if (perfil === 'profissional') {
        for (const [id, rotulo] of destinosRestritos) {
          await verificar(`Recusa de ${rotulo}`, async ({ page, aba, subnav, conferir }) => {
            await expect(subnav).toHaveCount(0);
            await expect(aba(id)).toHaveCount(0);
            await page.goto(`${origem}/${caminho}/${id}`);
            await conferir('tarefas', 'Tarefas');
            await expect(page.locator('#workspace-feedback')).toHaveText(
              'Você não tem acesso a esta seção.',
            );
            await expect(aba(id)).toHaveCount(0);
          });
        }
      }

      await verificar('Largura da ficha', async ({ page }) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(largura);
      });
      expect(falhas, 'Todos os destinos e controles da matriz devem passar.').toEqual([]);
    });
  }
}

test('redimensionar de 1440 para 390 devolve a Mais o foco da aba recolhida', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 844 });
  await preparar(page, 'profissional');
  await page.goto(`${origem}/#paciente/${caso}/tarefas`);
  const painel = page.locator('#ficha-painel');
  await conferirConteudo(painel, 'tarefas');
  const mais = page.locator('#ficha-mais-secoes');
  const resumo = mais.locator(':scope > summary');
  const tarefas = page.getByRole('tab', { name: 'Tarefas', exact: true });
  await tarefas.focus();
  await expect(tarefas).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });

  await expect(mais.locator('#ficha-mais-abas #ficha-aba-tarefas')).toHaveCount(1);
  await expect(resumo).toBeFocused();
  await expect(mais).not.toHaveAttribute('open');
  await expect(page).toHaveURL(/\/tarefas$/);
  await resumo.press('Enter');
  await mais.getByRole('button', { name: 'Seções da ficha', exact: true }).press('Enter');
  await mais.getByRole('button', { name: 'Tarefas', exact: true }).press('Enter');
  await expect(painel).toBeFocused();
  await conferirConteudo(painel, 'tarefas');
});

for (const largura of [320, 390, 768, 820, 1024, 1440]) {
  test(`Mais abre Rede de cuidado por teclado a ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 844 });
    await preparar(page, 'profissional');
    await page.goto(`${origem}/#carteira`);
    const linha = page.locator(`[data-paciente-id="${caso}"]`);
    await linha.click();

    const ficha = page.locator('#ficha-view');
    const indice = ficha.locator('#ficha-mais-secoes');
    const resumo = indice.locator(':scope > summary');
    const grupo = indice.getByRole('button', { name: 'Saúde e contexto' });
    const rede = indice.getByRole('button', { name: 'Rede de cuidado', exact: true });
    await expect(resumo).toHaveAccessibleName('Seções');
    await resumo.press('Enter');
    await expect(rede).toHaveCount(0);
    await grupo.press('Enter');
    await expect(rede).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(indice).not.toHaveAttribute('open');
    await expect(resumo).toBeFocused();

    await resumo.press('Enter');
    await page.keyboard.press('Tab');
    await expect(indice.getByRole('button').first()).toBeFocused();
    await grupo.press('Enter');
    await rede.press('Enter');
    await expect(page).toHaveURL(/\/rede$/);
    await expect(resumo).toHaveAttribute('data-ativo', 'true');
    await expect(indice).not.toHaveAttribute('open');
    await expect(ficha.getByRole('tabpanel', { name: 'Rede de cuidado' })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(largura);

    await resumo.press('Enter');
    await grupo.press('Enter');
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
    await painel.locator('[data-bloco=pendencias]').scrollIntoViewIfNeeded();
    await conferirLarguraDaMarca(painel.getByText('Frequência a combinar', { exact: true }));
    const ajuda = painel.getByRole('button', { name: 'Ajuda sobre Frequência de atualização' });
    await ajuda.press('Enter');
    await expect(
      page.getByRole('dialog', { name: 'Ajuda sobre Frequência de atualização' }),
    ).toHaveAccessibleDescription(/Ainda não foi combinado/);
    await page.keyboard.press('Escape');
    await abrirAbaDaFicha(page, 'pendencias');
    await expect(painel.getByRole('heading', { name: 'Pendências do caso' })).toBeVisible();
    await conferirLarguraDaMarca(painel.getByText('Frequência a combinar', { exact: true }));
  });
}
