import { resolve } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { createServer, preview, type PreviewServer, type ViteDevServer } from 'vite';
import { criarErroPublico } from '../../packages/contracts/src/comum.js';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

const caso = pacientes.itens[0];
const detalhe = `/api/pacientes/${caso.id}`;
const turno = `${detalhe}/execucao-turno`;
const usuario = sessaoAdministrador.usuario.id;
const uuid = id(65, 1);
const instante = '2026-11-27T10:00:00.000Z';
const ativos = [
  '.agenda-individual',
  '.agenda-lista',
  '.agenda-acoes',
  '.agenda-realizacao',
  '.realizacao-compromisso',
  '.turno-proprio',
  '.escala-turno',
  '.turno-execucao',
  '[class*="turno-execucao__"]',
  '[class*="relatorios-turno"]',
  '.list-status',
  '.list-loading',
  '.loading-indicator',
  '.feedback',
].join(', ');
const diretorioCapturas = process.env.CAPTURAS_10Q;
const dist = process.env.DIST_10Q;
const antes = process.env.ETAPA_10Q === 'antes' && !!dist;
let servidor: ViteDevServer | PreviewServer;
let origem: string;

test.use({
  viewport: { width: 320, height: 844 },
  locale: 'pt-BR',
  serviceWorkers: 'block',
  timezoneId: 'America/Sao_Paulo',
  reducedMotion: 'reduce',
});

test.beforeAll(async () => {
  const config = { root: resolve('web'), configFile: resolve('web/vite.config.ts') };
  const enderecoLocal = { host: '127.0.0.1', port: 0 };
  if (dist) {
    servidor = await preview({ ...config, build: { outDir: dist }, preview: enderecoLocal });
  } else {
    servidor = await createServer({ ...config, server: enderecoLocal });
    await servidor.listen();
  }
  const endereco = servidor.httpServer?.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Vite sem porta local.');
  origem = `http://127.0.0.1:${endereco.port}`;
});

test.afterAll(async () => {
  if ('close' in servidor) await servidor.close();
  else await new Promise<void>((ok) => servidor.httpServer?.close(() => ok()));
});

const tarefa = {
  tarefa_id: uuid,
  versao: 1,
  ator_usuario_id: usuario,
  data: instante,
  tarefa: {
    descricao: 'Confirmar material da visita fictícia',
    responsavel: 'Profissional fictício',
    prazo: '2026-12-01',
    prioridade: 'alta',
    estado: 'pendente',
  },
};
const escala = {
  proximo_cursor: null,
  pode_gerir: false,
  profissionais: [],
  identidades: [{ usuario_id: usuario, rotulo: 'Profissional fictício' }],
  itens: [
    {
      escala_id: uuid,
      paciente_id: caso.id,
      versao: 1,
      profissional_previsto_usuario_id: usuario,
      profissional_assumiu_usuario_id: null,
      inicio_previsto: instante,
      fim_previsto: '2026-11-27T14:00:00.000Z',
      tipo: 'previsto',
      motivo: null,
      autor_usuario_id: usuario,
      registrado_em: instante,
    },
  ],
};

async function preparar(page: Page, perfil: 'profissional' | 'administrador') {
  await page.addInitScript(
    ({ agenda, sessao }) => {
      const modo = agenda ? 'google' : 'tecnica';
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(`fluxo-${agenda ? 'google' : 'tecnico'}`, 'AAAAAAAAAAAAAAAAAAAAAA');
      if (!agenda) sessionStorage.setItem('sessao-tecnica', sessao);
    },
    { agenda: perfil === 'profissional', sessao: sessaoAdministrador.session_id },
  );
  await page.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    const { pathname } = url;
    if (!pathname.startsWith('/api/')) return rota.continue();
    const dados = (valor: unknown) => rota.fulfill({ json: envelope(valor) });
    switch (pathname) {
      case '/api/sessao':
        return dados(
          perfil === 'administrador'
            ? sessaoAdministrador
            : {
                ...sessaoAdministrador,
                capacidades: [],
                usuario: { ...sessaoAdministrador.usuario, perfil },
              },
        );
      case detalhe:
        return dados({ ...caso, data_nascimento: null, contatos: [] });
      case `${detalhe}/tarefas/disponibilidade`:
        return dados({ escrita_disponivel: false });
      case `${detalhe}/tarefas`:
        return dados([tarefa]);
      case `${detalhe}/turnos/atual`:
      case `${detalhe}/turnos/ultimo`:
        return dados(null);
      case `${detalhe}/turnos/escala`:
        return dados(escala);
      case `${turno}/reconciliar`:
        return dados({ epoca: 1, resultado_pendente: null });
      case turno:
        return dados({ itens: [], proximo_cursor: null });
      case `${turno}/catalogo`:
        return dados([]);
      case `${turno}/relatorio`:
        return dados({
          paciente_id: caso.id,
          tipo: url.searchParams.get('tipo'),
          inicio: url.searchParams.get('inicio'),
          fim: url.searchParams.get('fim'),
          consulta_id: uuid,
          instante_corte: instante,
          rotulos_atuais: true,
          itens: [],
          lacunas: [],
          proximo_cursor: null,
        });
      case '/api/agenda/google/conexao':
        return rota.fulfill({
          json: {
            estado: 'conectado',
            versao: '1',
            operacao_id: uuid,
            autorizacao: 'comprovante-ficticio',
          },
        });
      case '/api/agenda/google/pendencia':
        return rota.fulfill({ json: { estado: 'nenhuma' } });
      case '/api/agenda/google/compromissos':
        return rota.fulfill({
          json: {
            dados: [
              {
                id: 'evt-1',
                titulo: 'Consulta fictícia',
                inicio: '2026-12-01T10:00:00Z',
                fim: '2026-12-01T11:00:00Z',
                etag: 'etag-1',
              },
            ],
          },
        });
      case '/api/agenda/google/vinculos/consulta':
        return rota.fulfill({ json: { dados: [] } });
      case '/api/agenda/realizacao/consulta':
        return dados({ agenda_usuario_id: usuario, compromissos: [] });
      case '/api/agenda/realizacao':
        return rota.fulfill({ status: 403, json: criarErroPublico('sem_permissao', uuid) });
      default: {
        const fixture = responder(url.href);
        return fixture
          ? rota.fulfill({ json: fixture })
          : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
      }
    }
  });
}

async function conferirPainel(page: Page, seletor: string, nome: string) {
  const painel = page.locator(seletor);
  await expect(painel).toBeVisible();
  const legadas =
    (await painel.locator(ativos).count()) +
    ((await painel.evaluate((no, css) => no.matches(css), ativos)) ? 1 : 0);
  if (!antes) {
    expect(legadas, `classes legadas em ${nome}`).toBe(0);
    const medidas = await painel.evaluate((no) => ({
      largura: no.clientWidth,
      conteudo: no.scrollWidth,
      documento: document.documentElement.scrollWidth,
    }));
    expect(medidas.conteudo, `${nome} cabe no painel a 320 px`).toBe(medidas.largura);
    expect(medidas.documento, `${nome} cabe na janela a 320 px`).toBe(320);
    expect((await conferirAxe(page, `10q — ${nome} a 320 px`)).toleradas).toEqual([]);
  }
  if (!diretorioCapturas) return;
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const folha = await page.evaluate(() =>
      Array.from(document.styleSheets, (css) => css.href).find((href) =>
        href?.match(/\/assets\/index-[\w-]+\.css$/),
      ),
    );
    expect(folha, 'folha compilada carregada no Chromium').toBeTruthy();
    if (!antes)
      expect((await conferirAxe(page, `10q — ${nome} a ${width} px`)).toleradas).toEqual([]);
    console.log(`${nome} ${width}px: ${folha}, ${legadas} marcas legadas`);
    // O painel pode ser mais alto que a janela. Oculta a barra fixa só na captura.
    await page.locator('.topbar').evaluateAll((barras) => {
      for (const barra of barras)
        if (barra instanceof HTMLElement)
          barra.style.setProperty('visibility', 'hidden', 'important');
    });
    try {
      await painel.screenshot({
        path: resolve(
          diretorioCapturas,
          `fatia-10q-${antes ? 'antes' : 'depois'}-${nome}-${width}.png`,
        ),
        animations: 'disabled',
      });
    } finally {
      await page.locator('.topbar').evaluateAll((barras) => {
        for (const barra of barras)
          if (barra instanceof HTMLElement) barra.style.removeProperty('visibility');
      });
    }
  }
  await page.setViewportSize({ width: 320, height: 844 });
}

async function conferirLegenda(grupo: Locator) {
  const recuo = await grupo.locator('legend').evaluate((no) => {
    const cartao = no.closest('fieldset')?.parentElement;
    if (!cartao) throw new Error('Grupo sem cartão.');
    return no.getBoundingClientRect().top - cartao.getBoundingClientRect().top;
  });
  expect(recuo, 'título dentro do cartão').toBeGreaterThanOrEqual(16);
}

test('Agenda lista compromissos e preserva a recusa de uma realização', async ({ page }) => {
  await preparar(page, 'profissional');
  await page.goto(`${origem}/#carteira`);
  const agenda = page.locator('#agenda-individual');
  if (!antes) {
    await page.getByRole('button', { name: 'Abrir menu', exact: true }).click();
    await page.getByRole('button', { name: 'Abrir agenda', exact: true }).click();
  }
  await expect(agenda.getByText('Consulta fictícia', { exact: true })).toBeVisible();
  await expect(agenda.getByText('Vínculo não disponível', { exact: true })).toBeVisible();
  await conferirPainel(page, '#agenda-individual', 'agenda');
  if (!antes) {
    await expect(agenda.getByText(/01\/12\/2026/)).toBeVisible();
    const marca = agenda.locator('[data-tom="contorno"]');
    await expect(marca).toBeVisible();
    const formato = await marca.evaluate((no) => ({
      largura: no.offsetWidth,
      linha: no.parentElement?.clientWidth ?? 0,
    }));
    expect(formato.largura).toBeLessThan(formato.linha);
  }
  await agenda.getByRole('button', { name: 'Registrar realização' }).click();
  const realizacao = antes
    ? agenda.locator('.realizacao-compromisso')
    : agenda.locator('#realizacao-compromisso');
  const recusa = page.waitForResponse((resposta) =>
    resposta.url().endsWith('/api/agenda/realizacao'),
  );
  await realizacao.getByRole('button', { name: 'Registrar', exact: true }).click();
  expect((await recusa).status()).toBe(403);
  await expect(realizacao.getByRole('status')).toHaveText(
    'Você não pode registrar a realização nesta agenda.',
  );
});

test('Tarefas mantém prazo civil, filtro e consulta sem escrita', async ({ page }) => {
  await preparar(page, 'profissional');
  await page.goto(`${origem}/#paciente/${caso.id}/tarefas`);
  const painel = page.locator('[data-secao=tarefas]');
  await expect(painel.getByText('Prazo: 01/12/2026')).toBeVisible();
  await expect(painel.getByRole('button', { name: 'Criar tarefa' })).toHaveCount(0);
  await conferirPainel(page, '[data-secao=tarefas]', 'tarefas');
  await painel.getByRole('combobox', { name: 'Filtrar por estado' }).click();
  await page.getByRole('option', { name: 'Concluída', exact: true }).click();
  await expect(
    painel.getByText('Nenhuma tarefa corresponde aos filtros selecionados.'),
  ).toBeVisible();
  await expect(painel.getByText(tarefa.tarefa.descricao)).toBeHidden();
});

test('Turno sem plantão aberto e Escala em consulta', async ({ page }) => {
  await preparar(page, 'profissional');
  await page.goto(`${origem}/#paciente/${caso.id}/meu-turno`);
  await expect(page.getByText('Você não tem turno aberto neste caso.')).toBeVisible();
  await page.getByRole('button', { name: 'Consultar execução', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Registrar aferição', exact: true }),
  ).toBeDisabled();
  await conferirPainel(page, '[data-secao=meu-turno]', 'meu-turno');

  await page.goto(`${origem}/#paciente/${caso.id}/escala-turnos`);
  const escala = page.locator('[data-secao=escala-turnos]');
  await expect(escala.getByText(/Previsto originalmente: Profissional fictício/)).toBeVisible();
  await expect(escala.getByRole('heading', { name: 'Planejar turno' })).toHaveCount(0);
  await conferirPainel(page, '[data-secao=escala-turnos]', 'escala');
  await escala.getByText('Consultar histórico da escala', { exact: true }).click();
  await expect(escala.getByText(/Previsão original/)).toBeVisible();
});

test('Execução e relatórios mantém o período consultado e os títulos dentro dos cartões', async ({
  page,
}) => {
  await preparar(page, 'administrador');
  await page.goto(`${origem}/#paciente/${caso.id}/execucao-cuidado`);
  const painel = page.locator('[data-secao=execucao-cuidado]');
  await expect(painel.getByText(/Catálogo consultado/)).toBeVisible();
  await painel.getByText('Relatórios e PDF', { exact: true }).click();
  const consultar = painel.getByRole('button', { name: 'Consultar relatório', exact: true });
  const periodo = painel.getByRole('group', { name: 'Período do relatório' });
  await expect(periodo).toBeVisible();
  if (!antes) {
    await conferirLegenda(periodo);
    await conferirLegenda(painel.getByRole('group', { name: 'Consultar série de registros' }));
  }
  const pedido = page.waitForRequest((req) => new URL(req.url()).pathname === `${turno}/relatorio`);
  await consultar.click();
  expect(new URL((await pedido).url()).searchParams.get('tipo')).toBe('diario');
  await expect(painel.getByText(/Corte dos registros:/)).toBeVisible();
  await conferirPainel(page, '[data-secao=execucao-cuidado]', 'relatorios');
});
