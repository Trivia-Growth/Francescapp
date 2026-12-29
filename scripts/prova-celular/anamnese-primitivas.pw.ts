import { join, resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import {
  camposProvaAnamnese,
  escolhaLonga,
  provarFocoMultiplaAnamnese,
  provarFocoRadioAnamnese,
} from './anamnese-orientada.js';
import { conferirAxe } from './axe.js';
import { conferirAlinhamentoDaData } from './controles-nativos.js';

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
const anamnese = `${detalhe}/anamnese`;
const anterior = 'RegistroFicticioSemEspacos'.repeat(12);
const secaoVazia = { id: 'Seção registrada sem campos', camposEsperados: [], respostas: [] };
const secoes = (valor: string, data = '2026-11-18') => [
  {
    id: 'Rotina',
    camposEsperados: ['Atividade preferida'],
    respostas: [
      {
        campo: 'Atividade preferida',
        estado: 'informado',
        valor,
        fonte: 'Conversa fictícia',
        data,
      },
    ],
  },
];

const roteiro = [
  'Rotina :: Outro assunto',
  'História clínica :: Acompanhamentos',
  'adulto | Funcionalidade :: Trabalho',
  'infantil | Infância :: Brincadeira',
];
const perguntasOrientadas = [
  { campo: camposProvaAnamnese.unica, tipo: 'unica', opcoes: ['Com apoio', 'Por conta própria'] },
  {
    campo: camposProvaAnamnese.multipla,
    tipo: 'multipla',
    opcoes: [escolhaLonga, 'Usar lembretes'],
  },
] as const;

async function preparar(
  pagina: Page,
  opcoes: {
    perfil?: 'familia' | 'administrador';
    novo?: boolean;
    composta?: boolean;
    guia?: boolean;
    orientada?: 'radio' | 'multipla';
  } = {},
) {
  const modo = opcoes.perfil === 'familia' ? 'familiar' : 'tecnica';
  const perfil = opcoes.perfil ?? 'profissional';
  await pagina.addInitScript(
    ({ id, modo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(
        modo === 'tecnica' ? 'fluxo-tecnico' : 'fluxo-familiar',
        'AAAAAAAAAAAAAAAAAAAAAA',
      );
      sessionStorage.setItem(`sessao-${modo}`, id);
    },
    { id: sessaoAdministrador.session_id, modo },
  );
  const consultas: string[] = [];
  const orientadas = perguntasOrientadas.slice(
    0,
    opcoes.orientada === 'multipla' ? 2 : opcoes.orientada === 'radio' ? 1 : 0,
  );
  const dadosAtuais = opcoes.novo
    ? null
    : {
        versao: 2,
        secoes: [
          ...secoes('Leitura em conjunto.'),
          ...(orientadas.length
            ? [
                {
                  id: 'Funcionalidade',
                  camposEsperados: orientadas.map(({ campo }) => campo),
                  respostas: orientadas.map(({ campo, tipo, opcoes }) => ({
                    campo,
                    estado: 'pendente',
                    pergunta: { versao: 1, tipo, opcoes },
                  })),
                },
              ]
            : []),
          ...(opcoes.composta
            ? [
                secaoVazia,
                {
                  id: 'Seção personalizada',
                  camposEsperados: ['Acordo da equipe'],
                  respostas: [
                    {
                      campo: 'Acordo da equipe',
                      estado: 'informado',
                      valor: 'Rascunho original fictício',
                      fonte: 'Equipe fictícia',
                      data: '2026-11-18',
                    },
                  ],
                },
              ]
            : []),
        ],
      };
  await pagina.route('**/*', (rota) => {
    const req = rota.request();
    const { origin, pathname } = new URL(req.url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    consultas.push(pathname);
    if (['/api/sessao', '/api/familiar/sessao'].includes(pathname))
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: {
            ...sessaoAdministrador.usuario,
            perfil,
            ...(opcoes.guia ? { funcao: 'case_manager' } : {}),
          },
          capacidades: [],
        }),
      });
    if (pathname === detalhe || pathname === `/api/familiar/pacientes/${caso}`)
      return rota.fulfill({
        json: envelope({ ...pacientes.itens[0], data_nascimento: null, contatos: [] }),
      });
    if (pathname === '/api/familiar/pacientes') return rota.fulfill({ json: envelope(pacientes) });
    if (pathname === '/api/meus-casos')
      return rota.fulfill({
        json: envelope({
          motivos_disponiveis: false,
          revisao_disponivel: false,
          casos: [{ paciente_id: caso, paciente_nome: 'Pessoa fictícia', papel: 'titular' }],
        }),
      });
    if (pathname === `${detalhe}/vinculo`)
      return rota.fulfill({ json: envelope({ paciente_id: caso }) });
    if (pathname === `/api/anamnese/pre-anamnese/${caso}`)
      return rota.fulfill({ json: envelope({ links: [] }) });
    if (pathname === '/api/anamnese/historico/disponibilidade')
      return rota.fulfill({
        json: envelope({
          disponivel: true,
          roteiro: [
            ...roteiro,
            ...orientadas.map(
              ({ campo, tipo, opcoes }) =>
                `Funcionalidade :: ${campo} :: @${tipo} :: ${opcoes.join(' | ')}`,
            ),
          ],
        }),
      });
    if (pathname === anamnese)
      return rota.fulfill({
        headers:
          perfil === 'administrador'
            ? { 'x-ffcm-anamnese-edicao': 'false' }
            : { 'x-ffcm-anamnese-faixa': 'adulto' },
        json: envelope(
          req.method() === 'PATCH' ? { versao: 3, secoes: req.postDataJSON().secoes } : dadosAtuais,
        ),
      });
    if (pathname === `${anamnese}/historico`)
      return rota.fulfill({
        json: envelope({ versao: 1, criado_em: '2026-11-10T12:00:00Z', secoes: secoes(anterior) }),
      });
    const json = responder(req.url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  const passo = opcoes.orientada ? 'funcionalidade' : 'historia';
  await pagina.goto(
    `${origem}/#paciente/${caso}/${opcoes.guia ? `cadastro-guiado/${passo}` : 'anamnese'}`,
  );
  if (!opcoes.guia && !opcoes.novo && !opcoes.perfil) await editarRespostas(pagina);
  return consultas;
}

async function editarRespostas(pagina: Page) {
  const painel = pagina.locator('[data-secao=anamnese]');
  const leitura = painel.getByRole('region', { name: 'Respostas salvas' });
  await expect(leitura.getByText('Leitura em conjunto.')).toBeVisible();
  const salvar = painel.getByRole('button', { name: 'Salvar anamnese', exact: true });
  await expect(salvar).toBeHidden();
  await painel.getByRole('button', { name: 'Editar respostas', exact: true }).click();
  await expect(painel.getByRole('button', { name: 'Ver respostas salvas' })).toBeVisible();
  await expect(salvar).toBeVisible();
}

for (const largura of [390, 1440]) {
  test.describe(`Alvo visual da Anamnese a ${largura} px`, () => {
    test.use({
      viewport: { width: largura, height: largura === 390 ? 844 : 1000 },
      hasTouch: largura === 390,
    });
    for (const modo of ['ficha', 'guia'] as const) {
      test(`foco do rádio nativo e alvo visual na ${modo}`, async ({ page }) => {
        const gravacoes: string[] = [];
        page.on('request', (pedido) => {
          if (pedido.method() === 'PATCH' && new URL(pedido.url()).pathname === anamnese)
            gravacoes.push(anamnese);
        });
        await preparar(page, { guia: modo === 'guia', orientada: 'radio' });
        await provarFocoRadioAnamnese(page, modo);
        expect(gravacoes).toEqual([]);
      });
    }
  });
}

test.describe('Precedência de erros na ficha a 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('transfere o erro da data corrigida para a caixa nativa', async ({ page }, testInfo) => {
    let gravacoes = 0;
    page.on('request', (pedido) => {
      if (pedido.method() === 'PATCH' && new URL(pedido.url()).pathname === anamnese) gravacoes++;
    });
    await preparar(page, { orientada: 'multipla' });
    const eventos = await page.evaluateHandle(() => {
      const descrever = (alvo: EventTarget | null) =>
        alvo instanceof HTMLElement
          ? { tag: alvo.tagName, id: alvo.id, tipo: alvo.getAttribute('type') }
          : null;
      const registros: {
        evento: string;
        alvo: ReturnType<typeof descrever>;
        ativo: ReturnType<typeof descrever>;
        relacionado: ReturnType<typeof descrever>;
        status: string;
      }[] = [];
      const registrar = (evento: Event) => {
        const form = evento.target instanceof Element ? evento.target.closest('form') : null;
        if (!form?.querySelector('#anamnese-salvar')) return;
        registros.push({
          evento: evento.type,
          alvo: descrever(evento.target),
          ativo: descrever(document.activeElement),
          relacionado: descrever(evento instanceof FocusEvent ? evento.relatedTarget : null),
          status: form.querySelector('p[role="status"]')?.textContent?.trim() ?? '',
        });
      };
      document.addEventListener('focusin', registrar, true);
      document.addEventListener('focusout', registrar, true);
      document.addEventListener('submit', registrar);
      return registros;
    });
    try {
      await provarFocoMultiplaAnamnese(page, 'ficha', { verificarPrecedencia: true });
      const envios = (await eventos.jsonValue()).filter(({ evento }) => evento === 'submit');
      expect(envios.slice(-3)).toMatchObject([
        {
          ativo: { tipo: 'text', id: expect.stringMatching(/^anamnese-data-.+-texto$/) },
          status: expect.stringContaining('Informe uma data válida'),
        },
        ...Array.from({ length: 2 }, () => ({
          ativo: { tipo: 'checkbox', id: expect.stringMatching(/^anamnese-valor-/) },
          status: expect.stringContaining('Marque pelo menos uma opção'),
        })),
      ]);
      const unica = page.getByRole('group', {
        name: `Funcionalidade — ${camposProvaAnamnese.unica}`,
        exact: true,
      });
      const data = unica.getByRole('textbox', { name: 'Data', exact: true });
      await data.fill('');
      await expect(data).toHaveValue('');
      await expect(unica.locator('input[type="date"]')).toHaveValue('');
      expect(gravacoes).toBe(0);
    } finally {
      await testInfo.attach('transicoes-de-foco-da-anamnese', {
        body: JSON.stringify({ gravacoes, eventos: await eventos.jsonValue() }, null, 2),
        contentType: 'application/json',
      });
      await eventos.dispose();
    }
  });
});

test('Anamnese conserva histórico integral, fonte e data no envio a 320 px', async ({ page }) => {
  await preparar(page);
  const painel = page.locator('[data-secao=anamnese]');
  await painel
    .locator('summary')
    .filter({ hasText: /^Rotina$/ })
    .click();
  const titulo = 'Rotina — Atividade preferida';
  const grupo = painel.getByRole('group', { name: titulo, exact: true });
  await expect(grupo).toBeVisible();
  const tituloVisivel = grupo.getByText('Atividade preferida', { exact: true });
  const alinhamento = await tituloVisivel.evaluate((no) => {
    const cartao = no.closest('fieldset');
    if (!cartao) throw new Error('Título sem grupo de campos.');
    return {
      inicio: no.getBoundingClientRect().top - cartao.getBoundingClientRect().top,
      recuo: Number.parseFloat(getComputedStyle(cartao).paddingTop),
    };
  });
  expect(alinhamento.inicio, 'título dentro do recuo superior do cartão').toBeGreaterThanOrEqual(
    alinhamento.recuo,
  );
  await expect(painel.getByRole('textbox', { name: 'Fonte' })).toHaveCSS('border-radius', '8px');
  await conferirAlinhamentoDaData(grupo.locator('[data-aprimorada=data]'));
  const salvar = painel.getByRole('button', { name: 'Salvar anamnese', exact: true });
  expect(await salvar.evaluate((no) => no.getBoundingClientRect().height)).toBeGreaterThanOrEqual(
    44,
  );

  const leitura = page.waitForRequest(
    (req) => new URL(req.url()).pathname === `${anamnese}/historico`,
  );
  await painel.getByRole('button', { name: 'Consultar histórico', exact: true }).click();
  await leitura;
  await expect(painel.getByText(/Versão 1 · 10\/11\/2026, 09:00:00/)).toBeVisible();
  const historico = painel.locator('[data-historico]');
  const trecho = historico.getByRole('definition').filter({ hasText: anterior });
  await expect(trecho).toBeVisible();
  await historico.locator('summary').filter({ hasText: 'Fontes e datas' }).click();
  await expect(
    historico.getByText('Atividade preferida · Conversa fictícia · 18/11/2026'),
  ).toBeVisible();
  const medidas = await trecho.evaluate((no) => ({
    texto: no.scrollWidth,
    disponivel: no.clientWidth,
    documento: document.documentElement.scrollWidth,
  }));
  expect(medidas.texto, 'histórico cabe sem cortar o texto').toBe(medidas.disponivel);
  expect(medidas.documento).toBe(320);
  expect((await conferirAxe(page, 'Anamnese e histórico — 320 px')).toleradas).toEqual([]);

  const data = painel.getByRole('textbox', { name: 'Data', exact: true });
  await data.fill('19/11/2026');
  const pedido = page.waitForRequest(
    (req) => req.method() === 'PATCH' && new URL(req.url()).pathname === anamnese,
  );
  await salvar.click();
  expect((await pedido).postDataJSON()).toMatchObject({
    versao_esperada: 2,
    secoes: secoes('Leitura em conjunto.', '2026-11-19'),
  });
  const leituraSalva = painel.getByRole('region', { name: 'Respostas salvas' });
  await leituraSalva.locator('summary').filter({ hasText: 'Fontes e datas' }).click();
  await expect(leituraSalva.getByText(/19\/11\/2026/)).toBeVisible();
  await editarRespostas(page);
  const rotina = painel
    .locator('details')
    .filter({ has: page.locator('summary').filter({ hasText: /^Rotina$/ }) });
  if ((await rotina.getAttribute('open')) === null) await rotina.locator('summary').click();
  await expect(data).toHaveValue('19/11/2026');
});

test('Família não abre a Anamnese interna nem consulta histórico por link direto', async ({
  page,
}) => {
  const consultas = await preparar(page, { perfil: 'familia' });
  const ficha = page.locator('#ficha-view');
  await expect(ficha.getByRole('tab', { name: 'Dados da pessoa acompanhada' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(ficha.getByRole('heading', { name: 'Anamnese de coordenação' })).toHaveCount(0);
  expect(consultas.some((pedido) => pedido.includes('/anamnese'))).toBe(false);
});

const capturas = process.env.CAPTURAS_ANAMNESE_57;

test('registra a tela anterior com a mesma fixture preenchida', async ({ page }) => {
  test.skip(process.env.CAPTURAS_ANTES_ANAMNESE_57 !== '1' || !capturas);
  for (const largura of [390, 1440]) {
    await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 900 });
    if (largura === 390) await preparar(page, { composta: true });
    else {
      await page.reload();
      await editarRespostas(page);
    }
    const painel = page.locator('[data-secao=anamnese]');
    await expect(painel.getByRole('textbox', { name: 'Resposta' }).first()).toBeVisible();
    await page.screenshot({ path: join(capturas ?? '', `preenchida-antes-${largura}.png`) });
  }
});

test('mantém os controles abertos no passo de história do cadastro', async ({ page }) => {
  await preparar(page, { guia: true });
  await expect(
    page.getByRole('heading', { name: 'Anamnese — Contexto e história clínica' }),
  ).toBeVisible();
  const grupo = page.getByRole('combobox', { name: 'Perguntas sugeridas' });
  await expect(grupo).toBeVisible();
  await expect(page.getByRole('button', { name: 'Salvar e continuar' })).toBeVisible();
  await expect(page.locator('form details')).toHaveCount(0);
  await grupo.click();
  await expect(
    page.getByRole('option', { name: 'História clínica — Acompanhamentos' }),
  ).toBeVisible();
  await expect(page.getByRole('option', { name: 'Funcionalidade — Trabalho' })).toHaveCount(0);
});

for (const largura of [390, 1440]) {
  test.describe(`Anamnese em seções a ${largura} px`, () => {
    test.use({
      viewport: { width: largura, height: largura === 390 ? 844 : 900 },
      hasTouch: largura === 390,
    });

    async function abrir(secao: ReturnType<Page['locator']>) {
      if (largura === 390) await secao.tap();
      else await secao.press('Enter');
    }

    test('organiza o roteiro de um caso novo sem consultas ou alterações ao abrir', async ({
      page,
    }) => {
      const consultas = await preparar(page, { novo: true });
      const painel = page.locator('[data-secao=anamnese]');
      const sessoes = painel.locator('form .anamnese-grupo > details,form details.autonomia');
      const titulos = sessoes.locator(':scope > summary');
      await expect(titulos).toHaveText([
        'Rotina',
        'História clínica',
        'Funcionalidade',
        'Avaliar autonomia',
      ]);
      await expect(painel.locator('summary').filter({ hasText: /Pré-anamnese/ })).toBeVisible();
      await expect(painel.getByText('Nenhuma pergunta registrada ainda.')).toBeVisible();
      await expect(painel.getByRole('button', { name: 'Adicionar Trabalho' })).toBeHidden();
      expect(
        await sessoes
          .locator('summary')
          .first()
          .evaluate((el) => el.getBoundingClientRect().height),
      ).toBeGreaterThanOrEqual(44);
      if (capturas)
        await page.screenshot({ path: join(capturas, `novo-recolhida-${largura}.png`) });
      const rotaOriginal = page.url();
      const feitas = consultas.length;
      await abrir(titulos.nth(0));
      await abrir(titulos.nth(2));
      await expect(painel.locator('details[open] > summary')).toHaveText([
        'Rotina',
        'Funcionalidade',
      ]);
      await expect(painel.getByRole('button', { name: 'Adicionar Trabalho' })).toBeVisible();
      await expect(painel.locator('fieldset')).toHaveCount(0);
      await expect(painel.getByText(/Seções com pendências/)).toHaveCount(0);
      expect(consultas).toHaveLength(feitas);
      expect(page.url()).toBe(rotaOriginal);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(largura);
      expect((await conferirAxe(page, `Anamnese · caso novo · ${largura} px`)).toleradas).toEqual(
        [],
      );
      await painel.getByRole('button', { name: 'Adicionar Trabalho' }).click();
      await expect(painel.getByRole('combobox', { name: 'Estado' })).toBeFocused();
      await expect(painel.getByRole('group', { name: 'Funcionalidade — Trabalho' })).toBeVisible();
      await expect(painel.getByText('Seções com pendências: Funcionalidade.')).toBeVisible();
      expect(consultas).toHaveLength(feitas);
    });

    test('preserva a seção vazia registrada sem criar outra ao abrir', async ({ page }) => {
      const consultas = await preparar(page, { composta: true });
      const painel = page.locator('[data-secao=anamnese]');
      await expect(
        painel.locator('form .anamnese-grupo > details > summary,form details.autonomia > summary'),
      ).toHaveText([
        'Rotina',
        'Seção personalizada',
        'História clínica',
        'Funcionalidade',
        secaoVazia.id,
        'Avaliar autonomia',
      ]);
      const registrada = painel.locator('details').filter({
        has: page.locator('summary').filter({ hasText: secaoVazia.id }),
      });
      const vazio = registrada.getByText('Nenhuma pergunta registrada nesta seção.');
      await expect(registrada.locator('summary')).toBeVisible();
      await expect(
        painel.locator('form .anamnese-grupo > details[open],form details.autonomia[open]'),
      ).toHaveCount(0);
      await expect(vazio).toBeHidden();
      if (capturas) {
        await registrada.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: join(capturas, `preenchida-recolhida-${largura}.png`),
          animations: 'disabled',
        });
      }
      const feitas = consultas.length;
      await abrir(registrada.locator('summary'));
      await expect(vazio).toBeVisible();
      await expect(registrada.locator('fieldset')).toHaveCount(0);
      await expect(painel.getByText(/Seções com pendências/)).toHaveCount(0);
      if (capturas)
        await registrada.screenshot({
          path: join(capturas, `registrada-vazia-${largura}.png`),
          animations: 'disabled',
        });
      await painel.getByRole('textbox', { name: 'Outra seção' }).fill('Seção ainda não adicionada');
      await expect(
        painel.locator('summary').filter({ hasText: 'Seção ainda não adicionada' }),
      ).toHaveCount(0);
      expect(consultas).toHaveLength(feitas);
    });

    test('revela erros e grava alterações de duas seções em um PATCH', async ({ page }) => {
      await preparar(page, { composta: true });
      const painel = page.locator('[data-secao=anamnese]');
      const rotina = painel.locator('summary').filter({ hasText: /^Rotina$/ });
      const personalizada = painel.locator('summary').filter({ hasText: 'Seção personalizada' });
      await abrir(rotina);
      await abrir(personalizada);
      const respostaRotina = painel
        .getByRole('group', { name: 'Rotina — Atividade preferida' })
        .getByRole('textbox', { name: 'Resposta' });
      await respostaRotina.fill('Nova rotina fictícia.');
      const grupo = painel.getByRole('group', { name: 'Seção personalizada — Acordo da equipe' });
      const resposta = grupo.getByRole('textbox', { name: 'Resposta' });
      const fonte = grupo.getByRole('textbox', { name: 'Fonte' });
      await resposta.fill('Alteração fictícia mantida ao recolher.');
      await fonte.fill('');
      await abrir(personalizada);
      await expect(resposta).toBeHidden();
      const salvar = painel.getByRole('button', { name: 'Salvar anamnese' });
      const gravacoes: string[] = [];
      page.on('request', (req) => {
        if (req.method() === 'PATCH' && new URL(req.url()).pathname === anamnese)
          gravacoes.push(req.url());
      });
      await salvar.click();
      await expect(fonte).toBeFocused();
      await expect(respostaRotina).toHaveValue('Nova rotina fictícia.');
      await expect(resposta).toHaveValue('Alteração fictícia mantida ao recolher.');
      expect(gravacoes).toHaveLength(0);
      await fonte.fill('Fonte fictícia corrigida');
      if (capturas)
        await page.screenshot({ path: join(capturas, `preenchida-aberta-${largura}.png`) });
      await abrir(personalizada);
      await expect(resposta).toBeHidden();
      const gravar = page.waitForRequest(
        (req) => req.method() === 'PATCH' && new URL(req.url()).pathname === anamnese,
      );
      await salvar.click();
      expect((await gravar).postDataJSON()).toMatchObject({
        versao_esperada: 2,
        secoes: [
          ...secoes('Nova rotina fictícia.'),
          secaoVazia,
          {
            id: 'Seção personalizada',
            camposEsperados: ['Acordo da equipe'],
            respostas: [
              {
                campo: 'Acordo da equipe',
                estado: 'informado',
                valor: 'Alteração fictícia mantida ao recolher.',
                fonte: 'Fonte fictícia corrigida',
                data: '2026-11-18',
              },
            ],
          },
        ],
      });
      await expect(painel.getByRole('status').filter({ hasText: 'Anamnese salva.' })).toBeVisible();
      expect(gravacoes).toHaveLength(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(largura);
    });

    test('mostra somente a leitura administrativa autorizada', async ({ page }) => {
      await preparar(page, { perfil: 'administrador', composta: true });
      const painel = page.locator('[data-secao=anamnese]');
      const leitura = painel.getByRole('region', { name: 'Respostas salvas' });
      await expect(leitura.getByRole('heading')).toHaveText(['Rotina', 'Seção personalizada']);
      const resposta = leitura.getByText('Leitura em conjunto.');
      await expect(resposta).toBeVisible();
      await painel.getByRole('button', { name: 'Recolher seções' }).click();
      await expect(resposta).toBeHidden();
      await leitura.getByRole('button', { name: 'Rotina', exact: true }).click();
      await expect(resposta).toBeVisible();
      await expect(
        painel.getByRole('button', { name: /Editar respostas|Editar esta seção/ }),
      ).toHaveCount(0);
      await expect(
        painel.getByText('Nenhuma pendência identificada nos campos informados.'),
      ).toBeVisible();
      await expect(painel.getByText(/Seções com pendências:/)).toHaveCount(0);
      await expect(painel.getByRole('heading', { name: 'Perguntas sugeridas' })).toHaveCount(0);
      await expect(painel.getByRole('button', { name: 'Salvar anamnese' })).toHaveCount(0);
      if (capturas) {
        await painel
          .getByRole('heading', { name: 'Anamnese de coordenação' })
          .scrollIntoViewIfNeeded();
        await page.screenshot({
          path: join(capturas, `d5-resumo-${largura}.png`),
          animations: 'disabled',
        });
      }
    });
  });
}

test('abre e foca a seção recolhida ao adicionar um campo personalizado', async ({ page }) => {
  await preparar(page, { composta: true });
  const painel = page.locator('[data-secao=anamnese]');
  const titulo = painel.locator('summary').filter({ hasText: 'Seção personalizada' });
  await expect(titulo).toBeVisible();
  await painel.getByRole('textbox', { name: 'Outra seção' }).fill('Seção personalizada');
  await painel.getByRole('textbox', { name: 'Outro campo' }).fill('Pergunta nova');
  await painel.getByRole('button', { name: 'Adicionar campo' }).click();
  const grupo = painel.getByRole('group', { name: 'Seção personalizada — Pergunta nova' });
  await expect(grupo.getByRole('combobox', { name: 'Estado' })).toBeFocused();
  await expect(
    painel.getByRole('group', { name: 'Seção personalizada — Acordo da equipe' }),
  ).toBeVisible();
  await expect(painel.getByRole('textbox', { name: 'Outro campo' })).toBeEmpty();
});
