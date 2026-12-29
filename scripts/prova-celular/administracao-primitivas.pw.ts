/**
 * Fatia 10r — Administração operacional e de configuração sem o CSS legado.
 *
 * Roda pela casca real (`web/index.html`) com a folha real e um dublê de rede local. Os dados
 * são fictícios e o dublê não autoriza nada: as provas de servidor e banco continuam nos
 * testes de autorização próprios. O que se mede aqui é o que jsdom não mede — largura,
 * rolagem horizontal, axe e as classes legadas presentes no DOM renderizado.
 *
 * `CAPTURA=antes|depois` grava as capturas de aprovação visual a 390 e 1440 px.
 */
import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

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

/** Prefixos das classes que saíram de `web/styles.css` nesta fatia. */
const LEGADAS =
  /^(financeiro($|__)|solicitacoes-titular|configuracao-sistema|habilitacao-crise|acessos-(administracao|lista))/;

/** Áreas da família, na ordem da faixa de abas. */
const AREAS = [
  'papel-declarado',
  'estado-emocional',
  'acessos',
  'integracoes',
  'configuracao',
  'equipe',
  'convidar-equipe',
  'plano-de-crise',
  'financeiro-concessao',
  'financeiro',
  'solicitacoes',
] as const;

const PROFISSIONAL = id(12, 1);
const CASO = PACIENTE_IDS[0];

const valores = [
  {
    valor_id: id(61, 1),
    profissional_usuario_id: PROFISSIONAL,
    valor_turno_centavos: 18_550,
    vigencia: { inicio: '2026-01-05', fim: null },
    motivo: 'Combinado fictício de turno para conferir a tela, sem relação com pessoa real.',
    autor_usuario_id: id(10, 1),
    registrado_em: '2026-01-04T12:00:00.000Z',
  },
  {
    valor_id: id(61, 2),
    profissional_usuario_id: PROFISSIONAL,
    valor_turno_centavos: 16_000,
    vigencia: { inicio: '2025-07-01', fim: '2026-01-04' },
    motivo: 'Vigência anterior, encerrada com o novo combinado.',
    autor_usuario_id: id(10, 1),
    registrado_em: '2025-06-30T12:00:00.000Z',
  },
];

const despesas = [
  {
    despesa_id: id(62, 1),
    paciente_id: CASO,
    descricao: 'Transporte fictício de ida e volta ao acompanhamento.',
    valor_centavos: 4_790,
    data: '2026-02-11',
    responsavel_usuario_id: PROFISSIONAL,
    autorizacao: 'Autorização fictícia da coordenação',
    autor_usuario_id: id(10, 1),
    registrado_em: '2026-02-11T15:00:00.000Z',
    versao: 2,
    retificacao_de_versao: 1,
    motivo_retificacao: 'Valor corrigido conforme o recibo.',
    tem_comprovante: false,
  },
  {
    despesa_id: id(62, 1),
    paciente_id: CASO,
    descricao: 'Transporte fictício de ida e volta ao acompanhamento.',
    valor_centavos: 4_500,
    data: '2026-02-11',
    responsavel_usuario_id: PROFISSIONAL,
    autorizacao: 'Autorização fictícia da coordenação',
    autor_usuario_id: id(10, 1),
    registrado_em: '2026-02-11T14:00:00.000Z',
    versao: 1,
    retificacao_de_versao: null,
    motivo_retificacao: null,
    tem_comprovante: true,
  },
];

const apuracao = {
  origem: 'consulta_aberta',
  consultado_em: '2026-02-28T15:00:00.000Z',
  profissional_usuario_id: PROFISSIONAL,
  periodo_inicio: '2026-02-01',
  periodo_fim: '2026-02-28',
  linhas: [
    {
      situacao: 'apurada',
      turno_id: id(63, 1),
      profissional_usuario_id: PROFISSIONAL,
      data: '2026-02-11T12:00:00.000Z',
      valor_centavos: 18_550,
      vigencia_id: id(61, 1),
    },
    {
      situacao: 'pendente_valor',
      turno_id: id(63, 2),
      profissional_usuario_id: PROFISSIONAL,
      data: '2026-02-12T12:00:00.000Z',
      valor_centavos: null,
      vigencia_id: null,
    },
  ],
  total_centavos: 18_550,
  pendentes: 1,
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript((sessao) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessao);
  }, sessaoAdministrador.session_id);
  await page.route('**/*', (rota) => {
    const req = rota.request();
    const { origin, pathname } = new URL(req.url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    if (pathname === `/api/financeiro/profissionais/${PROFISSIONAL}/valores-acordados`)
      return rota.fulfill({ json: envelope(valores) });
    if (pathname === '/api/financeiro/valores-acordados' && req.method() === 'POST')
      return rota.fulfill({ status: 201, json: envelope(valores[0]) });
    if (pathname === `/api/financeiro/casos/${CASO}/despesas`)
      return rota.fulfill({ json: envelope(despesas) });
    if (pathname === '/api/financeiro/apuracoes') return rota.fulfill({ json: envelope(apuracao) });
    const json = responder(req.url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
});

async function abrir(page: Page, area: string) {
  await page.goto(`${origem}/#administracao/${area}`);
  // As subáreas de pessoas mantêm Contas e permissões em destaque no índice compacto.
  const emContas = ['equipe', 'convidar-equipe', 'plano-de-crise', 'financeiro-concessao'].includes(
    area,
  );
  const marcado = page.locator('#administracao-abas a[aria-current]');
  await expect(marcado).toHaveCount(1);
  await expect(marcado).toHaveAttribute('href', `#administracao/${emContas ? 'acessos' : area}`);
  await expect(page.locator('#administracao-conteudo')).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#administracao-conteudo h2').first()).toBeVisible();
}

async function legadasNoDom(page: Page): Promise<string[]> {
  const classes = await page
    .locator('#administracao-conteudo')
    .evaluate((raiz) => [...raiz.querySelectorAll('[class]')].flatMap((no) => [...no.classList]));
  return [...new Set(classes.filter((classe) => LEGADAS.test(classe)))];
}

async function semRolagemHorizontal(page: Page, area: string) {
  const medidas = await page.locator('#administracao-conteudo').evaluate((no) => {
    const limite = no.getBoundingClientRect().right;
    const largos = [...no.querySelectorAll('*')]
      // Quem mora numa faixa com rolagem própria (as abas) não empurra a página.
      .filter((filho) => {
        for (let pai = filho.parentElement; pai && pai !== no; pai = pai.parentElement)
          if (/auto|scroll/.test(getComputedStyle(pai).overflowX)) return false;
        return filho.getBoundingClientRect().right > limite + 0.5;
      })
      .slice(0, 3)
      .map(
        (filho) => `${filho.tagName.toLowerCase()}.${[...filho.classList].slice(0, 3).join('.')}`,
      );
    return {
      largura: no.clientWidth,
      conteudo: no.scrollWidth,
      documento: document.documentElement.scrollWidth,
      janela: window.innerWidth,
      largos,
    };
  });
  expect(medidas.largos, `${area}: elementos além do painel`).toEqual([]);
  expect(medidas.conteudo, `${area}: conteúdo cabe no painel`).toBeLessThanOrEqual(medidas.largura);
  expect(medidas.documento, 'documento sem rolagem horizontal').toBe(medidas.janela);
}

async function consultarFinanceiro(page: Page, aba: string) {
  const painel = page.getByRole('tabpanel');
  await page.getByRole('tab', { name: aba }).click();
  if (aba === 'Valor por turno') {
    await painel.getByRole('combobox', { name: 'Profissional' }).selectOption(PROFISSIONAL);
    await painel.getByRole('button', { name: 'Consultar valores' }).click();
    await expect(painel.getByText('Consulta concluída.')).toBeAttached();
  } else if (aba === 'Despesas do caso') {
    await painel.getByRole('combobox', { name: 'Caso' }).selectOption(CASO);
    await painel.getByRole('button', { name: 'Consultar despesas' }).click();
    await expect(painel.getByText('Consulta concluída.')).toBeAttached();
  } else {
    await painel.getByRole('combobox', { name: 'Profissional' }).selectOption(PROFISSIONAL);
    await painel.getByRole('textbox', { name: 'Início do período' }).fill('01/02/2026');
    await painel.getByRole('textbox', { name: 'Fim do período' }).fill('28/02/2026');
    await painel.getByRole('button', { name: 'Apurar período' }).click();
    await expect(painel.getByText('Consulta concluída.')).toBeAttached();
  }
}

test('família sem classe legada, sem rolagem horizontal e sem violação de axe a 320 px', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const achados: Record<string, string[]> = {};
  for (const area of AREAS) {
    await abrir(page, area);
    if (area === 'financeiro') {
      for (const aba of ['Valor por turno', 'Despesas do caso', 'Apuração']) {
        await consultarFinanceiro(page, aba);
        achados[`${area}/${aba}`] = await legadasNoDom(page);
        await semRolagemHorizontal(page, `${area}/${aba}`);
        expect(
          (await conferirAxe(page, `Administração — ${area}/${aba} a 320 px`)).toleradas,
        ).toEqual([]);
      }
      continue;
    }
    achados[area] = await legadasNoDom(page);
    await semRolagemHorizontal(page, area);
    expect((await conferirAxe(page, `Administração — ${area} a 320 px`)).toleradas).toEqual([]);
  }
  expect(
    Object.fromEntries(Object.entries(achados).filter(([, lista]) => lista.length > 0)),
    'classes legadas da família no DOM',
  ).toEqual({});
});

test('Financeiro mostra datas em dd/mm/aaaa e registra o valor com a vigência em ISO', async ({
  page,
}) => {
  await abrir(page, 'financeiro');
  const abas = page.getByRole('tablist', { name: 'Seções do financeiro' });
  await expect(abas.getByRole('tab', { name: 'Apuração' })).toBeInViewport({ ratio: 1 });
  expect(await abas.evaluate((faixa) => faixa.scrollWidth)).toBeLessThanOrEqual(
    await abas.evaluate((faixa) => faixa.clientWidth),
  );
  await consultarFinanceiro(page, 'Valor por turno');
  const painel = page.getByRole('tabpanel');
  await expect(painel.getByText('Vigente desde 05/01/2026', { exact: true })).toBeVisible();
  await expect(
    painel.getByText('Vigente de 01/07/2025 a 04/01/2026', { exact: true }),
  ).toBeVisible();

  await painel.getByRole('textbox', { name: 'Valor por turno' }).fill('190,00');
  await painel.getByRole('textbox', { name: 'Início da vigência' }).fill('01/03/2026');
  await painel.getByRole('textbox', { name: 'Motivo' }).fill('Reajuste fictício.');
  const pedido = page.waitForRequest(
    (req) =>
      req.method() === 'POST' &&
      new URL(req.url()).pathname === '/api/financeiro/valores-acordados',
  );
  await painel.getByRole('button', { name: 'Registrar valor' }).click();
  expect((await pedido).postDataJSON()).toMatchObject({
    profissional_usuario_id: PROFISSIONAL,
    valor_turno_centavos: 19_000,
    vigencia: { inicio: '2026-03-01', fim: null },
    motivo: 'Reajuste fictício.',
  });
  await expect(painel.getByText('Valor registrado.', { exact: true })).toBeVisible();

  await consultarFinanceiro(page, 'Despesas do caso');
  await expect(painel.getByText(/R\$\s?47,90 — 11\/02\/2026/)).toBeVisible();
  await consultarFinanceiro(page, 'Apuração');
  await expect(painel.getByText(/consultado em 28\/02\/2026/)).toBeVisible();
  await expect(painel.getByText(/11\/02\/2026/)).toBeVisible();
});

test('Solicitações do titular: marca do estado com a largura do texto e resposta enviada', async ({
  page,
}) => {
  await abrir(page, 'solicitacoes');
  await expect(page.getByRole('heading', { level: 3 }).first()).toBeVisible();
  const marca = page.getByText('Sem resposta registrada', { exact: true }).first();
  await expect(marca).toBeVisible();
  const medidas = await marca.evaluate((no) => ({
    marca: no.getBoundingClientRect().width,
    linha: (no.parentElement as HTMLElement).getBoundingClientRect().width,
  }));
  expect(medidas.marca, 'marca do estado não estica na linha').toBeLessThan(medidas.linha);
  const pedido = page.waitForRequest(
    (req) =>
      req.method() === 'POST' && new URL(req.url()).pathname.includes('solicitacoes-titular'),
  );
  const primeiro = page.getByRole('textbox', {
    name: 'Resposta dada e, se houver guarda, o motivo dela',
  });
  await primeiro.first().fill('Resposta fictícia registrada.');
  await page.getByRole('button', { name: 'Registrar resposta' }).first().click();
  expect((await pedido).postDataJSON()).toMatchObject({
    resposta: 'Resposta fictícia registrada.',
  });
});

/* Defeito da base registrado na 10r: a primeira carga de Solicitações chamava `flushSync`
   dentro do efeito de montagem, e o React avisava no console. */
test('Solicitações do titular carrega sem aviso de flushSync no console', async ({ page }) => {
  const avisos: string[] = [];
  page.on('console', (mensagem) => {
    if (/flushSync/.test(mensagem.text())) avisos.push(mensagem.text().slice(0, 160));
  });
  await abrir(page, 'solicitacoes');
  await expect(page.getByText('Sem resposta registrada', { exact: true }).first()).toBeVisible();
  expect(avisos).toEqual([]);
});

const CAPTURA = process.env.CAPTURA;

test('capturas de aprovação visual', async ({ page }) => {
  test.skip(CAPTURA !== 'antes' && CAPTURA !== 'depois', 'Só com CAPTURA=antes|depois.');
  const pasta = resolve('docs/auditoria-visual-2026-11');
  for (const largura of [390, 1440]) {
    await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 900 });
    const telas: [string, () => Promise<void>][] = [
      [
        'valores',
        async () => {
          await abrir(page, 'financeiro');
          await consultarFinanceiro(page, 'Valor por turno');
        },
      ],
      [
        'despesas',
        async () => {
          await abrir(page, 'financeiro');
          await consultarFinanceiro(page, 'Despesas do caso');
        },
      ],
      [
        'apuracao',
        async () => {
          await abrir(page, 'financeiro');
          await consultarFinanceiro(page, 'Apuração');
        },
      ],
      ['solicitacoes', () => abrir(page, 'solicitacoes')],
    ];
    for (const [nome, preparar] of telas) {
      await preparar();
      // Folha carregada de verdade: o fundo da página vem do tema, não do padrão do navegador.
      expect(
        await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
        'folha de estilo carregada antes da captura',
      ).not.toBe('rgba(0, 0, 0, 0)');
      await page.evaluate(async () => {
        // Sem foco nem rolagem residual: a captura mostra a tela, não o atalho de teclado.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        window.scrollTo(0, 0);
        await document.fonts.ready;
      });
      await page.screenshot({
        path: `${pasta}/fatia-10r-${CAPTURA}-${nome}-${String(largura)}.png`,
        fullPage: true,
      });
    }
  }
});

test('revisão de todas as áreas da família', async ({ page }) => {
  const pasta = process.env.REVISAO;
  test.skip(!pasta, 'Só com REVISAO=<pasta>.');
  for (const largura of [390, 1440]) {
    await page.setViewportSize({ width: largura, height: 900 });
    for (const area of AREAS) {
      await abrir(page, area);
      await page.screenshot({ path: `${pasta}/${area}-${String(largura)}.png`, fullPage: true });
    }
  }
});
