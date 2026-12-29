import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { criarErroPublicoSemCampos } from '../../packages/contracts/src/erros.ts';
import { id } from '../../web/fixtures/comum.ts';
import { obterRespostaCasos } from './casos-francescato-fixture.mjs';
import { rotaDistribuicao, rotaListaRica } from './casos-francescato-rico-fixture.mjs';
import {
  acessoFixture,
  caminhoAgenda,
  caminhoLista,
  caminhoListaFamiliar,
  caminhoResumo,
  casoNegado,
  cookieFixture,
  exigeTransporteFixture,
  fluxoFixture,
  objetivo,
  transporteFixtureValido,
} from './francescato-fixture.mjs';

const [build, saida, recorte] = process.argv.slice(2);
assert.ok(
  build && saida && (!recorte || recorte === '--320'),
  'Uso: casos-francescato-smoke.mjs BUILD SAIDA [--320]',
);
mkdirSync(saida, { recursive: true });
const servidor = await preview({
  root: resolve('web'),
  preview: { host: '127.0.0.1', port: 0 },
  build: { outDir: resolve(build) },
});
const endereco = servidor.httpServer.address();
assert.ok(endereco && typeof endereco !== 'string');
const origem = `http://127.0.0.1:${endereco.port}`;
const catalogo = '/api/admin/concessoes-equipe';
const porCaso = /^\/api\/(?:familiar\/)?pacientes\/[0-9a-f-]{36}(?:\/|$)/i;

const foto = async (pagina, nome, largura) => {
  await pagina.evaluate(() => document.fonts.ready);
  await pagina.screenshot({ path: join(saida, `${nome}-${largura}.jpg`), quality: 85 });
};

async function executar(navegador, perfil, largura, roteiro, rota = '#carteira') {
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: largura === 1440 ? 900 : 844 },
    isMobile: largura !== 1440,
    hasTouch: largura !== 1440,
    serviceWorkers: 'block',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  const esperas = new Map();
  const pedidos = [];
  const erros = [];
  const cenario = { perfil };
  let falhaDaLista;
  const reter = (caminho) => {
    const portao = Promise.withResolvers();
    esperas.set(caminho, portao);
    return () => {
      if (esperas.get(caminho) === portao) esperas.delete(caminho);
      portao.resolve();
    };
  };
  const removerIds = (valor) =>
    valor.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ':id');
  try {
    await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true }]);
    const pagina = await contexto.newPage();
    pagina.on('pageerror', ({ name }) => erros.push(name));
    const trilha = new WeakMap();
    pagina.on('requestfailed', (pedido) => {
      const registro = trilha.get(pedido);
      if (registro) registro.cancelado = pedido.failure()?.errorText === 'net::ERR_ABORTED';
    });
    await pagina.addInitScript(
      ({ modo, chaveFluxo, sessao, fluxo }) => {
        sessionStorage.setItem('modo-acesso', modo);
        sessionStorage.setItem(chaveFluxo, fluxo);
        sessionStorage.setItem(`sessao-${modo}`, sessao);
      },
      { ...acessoFixture(perfil), fluxo: fluxoFixture },
    );
    await pagina.route('**/*', async (rota) => {
      const pedido = rota.request();
      const url = new URL(pedido.url());
      if (url.origin !== origem) return rota.abort();
      const caminho = url.pathname;
      if (!caminho.startsWith('/api/')) return rota.continue();
      const metodo = pedido.method();
      const registro = {
        caminho: removerIds(caminho),
        metodo,
        porCaso: porCaso.test(caminho),
        filtros: Object.fromEntries(
          [...url.searchParams]
            .filter(([chave]) => chave.startsWith('filtro_'))
            .map(([chave, valor]) => [chave, removerIds(valor)]),
        ),
        cursor: url.searchParams.has('cursor'),
        status: null,
      };
      pedidos.push(registro);
      trilha.set(pedido, registro);
      const transporteValido =
        !exigeTransporteFixture(caminho) ||
        transporteFixtureValido(caminho, await pedido.allHeaders(), perfil);
      const resposta = transporteValido ? obterRespostaCasos(url, metodo, cenario) : undefined;
      const falha = caminho === caminhoLista ? falhaDaLista : undefined;
      if (falha) falhaDaLista = undefined;
      const portao = esperas.get(caminho);
      if (portao) await portao.promise;
      registro.status = falha?.status ?? resposta?.status ?? 404;
      const corpo = falha
        ? criarErroPublicoSemCampos(falha.codigo, id(99, 1))
        : (resposta?.corpo ?? { codigo: 'sem_fixture' });
      try {
        await rota.fulfill({ status: registro.status, json: corpo });
      } catch (erro) {
        if (pedido.failure()?.errorText !== 'net::ERR_ABORTED') throw erro;
      }
    });
    const abrir = () => pagina.goto(origem + rota, { waitUntil: 'commit' });
    const area = pagina.locator('#lista-view');
    const linhas = area.locator('.francescato-casos button[data-paciente-id]');
    const controle = await roteiro({
      pagina,
      area,
      linhas,
      pedidos,
      reter,
      abrir,
      falharProximaLista: (status = 503) => {
        const codigo = {
          401: 'nao_autenticado',
          403: 'sem_permissao',
          503: 'servico_indisponivel',
        }[status];
        assert.ok(codigo);
        falhaDaLista = { status, codigo };
      },
    });
    assert.deepEqual(erros, [], 'Erros de página');
    assert.ok(
      !pedidos.some(({ caminho }) => [rotaListaRica, rotaDistribuicao].includes(caminho)),
      'O modo compatível não consulta endpoints ricos',
    );

    return { perfil, largura, controle, pedidos };
  } finally {
    for (const portao of esperas.values()) portao.resolve();
    await contexto.close();
  }
}

async function profissional({ pagina, area, linhas, pedidos, reter, abrir }, largura) {
  const liberarLista = reter(caminhoLista);
  const liberarAgenda = reter(caminhoAgenda);
  const liberarResumo = reter(caminhoResumo);
  const candidato = linhas.first();
  await abrir();
  await expect.poll(() => pedidos.some(({ caminho }) => caminho === caminhoLista)).toBe(true);
  await expect(candidato).toBeHidden();
  await foto(pagina, 'espera-lista', largura);
  liberarLista();
  await expect(candidato).toBeEnabled();
  await expect.poll(() => pedidos.some(({ caminho }) => caminho === caminhoAgenda)).toBe(true);
  assert.ok(
    pedidos
      .filter(({ caminho }) => [caminhoAgenda, caminhoResumo].includes(caminho))
      .every(({ status }) => status === null),
    'Agenda e resumo ainda aguardam',
  );
  await foto(pagina, 'linha-antes-de-apoio', largura);
  const antes = pedidos.length;
  const busca = area.getByRole('searchbox');
  const larguraDoPlaceholder = await busca.evaluate((no) => {
    const estilo = getComputedStyle(no);
    const texto = getComputedStyle(no, '::placeholder');
    const medida = document.createElement('canvas').getContext('2d');
    medida.font = `${texto.fontSize} ${texto.fontFamily}`;
    return {
      disponivel:
        no.clientWidth -
        Number.parseFloat(estilo.paddingLeft) -
        Number.parseFloat(estilo.paddingRight),
      texto: medida.measureText(no.placeholder).width,
      fonte: texto.fontSize,
    };
  });
  await busca.fill('Gela');
  await expect(linhas).toHaveCount(1);
  await busca.clear();
  await expect(linhas).toHaveCount(5);
  assert.equal(pedidos.length, antes, 'A busca local não envia pedidos');
  assert.equal(pedidos.filter(({ porCaso }) => porCaso).length, 0, 'Antes de escolher uma pessoa');
  const filtros = area.locator('summary').first();
  if (await filtros.isVisible()) await filtros.press('Enter');
  await expect(area.getByLabel('Situação do caso')).toHaveCount(0);
  await expect(area.getByLabel('Responsável', { exact: true })).toHaveCount(0);
  assert.equal(pedidos.filter(({ caminho }) => caminho === catalogo).length, 0);
  const filtroRevisao = area.getByLabel('Revisão do caso', { exact: true });
  await filtroRevisao.selectOption('vencida');
  await expect(linhas).toHaveCount(1);
  const atalhoRevisao = area.getByRole('button', { name: 'Revisão do caso vencida', exact: true });
  await expect(atalhoRevisao).toHaveAttribute('aria-pressed', 'true');
  const pedidosLista = pedidos.filter(({ caminho }) => caminho === caminhoLista);
  assert.deepEqual(
    pedidosLista.map(({ filtros, cursor }) => ({ filtros, cursor })),
    [
      { filtros: {}, cursor: false },
      { filtros: { filtro_revisao: 'vencida' }, cursor: false },
    ],
  );
  assert.equal(
    pedidos.filter(({ porCaso }) => porCaso).length,
    0,
    'Nem busca nem filtro pré-carregam a ficha',
  );
  await candidato.press('Enter');
  await expect(pagina.getByText(objetivo, { exact: false }).first()).toBeVisible();
  assert.ok(
    pedidos
      .filter(({ caminho }) => [caminhoAgenda, caminhoResumo].includes(caminho))
      .every(({ status }) => status === null),
    'Ficha abriu com fontes auxiliares retidas',
  );
  liberarAgenda();
  liberarResumo();
  await pagina.locator('#ficha-voltar').press('Enter');
  await expect(candidato).toBeFocused();
  await expect(candidato.and(pagina.locator(':focus-visible'))).toBeVisible();
  await expect(area.getByLabel('Revisão do caso', { exact: true })).toHaveValue('vencida');
  await foto(pagina, 'foco-apos-ficha', largura);
  await atalhoRevisao.click();
  await expect(filtroRevisao).toHaveValue('');
  await expect(area.getByRole('button', { name: 'Todos', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(linhas).toHaveCount(5);
  const excesso = await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(excesso <= 0, 'A página cabe no viewport');
  return {
    excessoHorizontal: excesso,
    focoRestaurado: true,
    buscaLocalGETs: 0,
    larguraDoPlaceholder,
  };
}

async function administrador({ pagina, area, linhas, pedidos, reter, abrir }, largura) {
  const liberarCatalogo = reter(catalogo);
  await abrir();
  await expect(linhas).toHaveCount(5);
  const filtros = area.locator('summary').first();
  if (await filtros.isVisible()) await filtros.press('Enter');
  await expect.poll(() => pedidos.some(({ caminho }) => caminho === catalogo)).toBe(true);
  assert.equal(pedidos.find(({ caminho }) => caminho === catalogo).status, null);
  await expect(linhas.first()).toBeEnabled();
  liberarCatalogo();
  await expect(
    area
      .locator('tbody')
      .getByText(/Ana Ficticia/)
      .first(),
  ).toBeVisible();
  if (await filtros.isVisible()) await filtros.press('Enter');
  await foto(pagina, 'casos-administrador', largura);
  if (await filtros.isVisible()) await filtros.press('Enter');
  const situacao = area.getByLabel('Situação do caso');
  await situacao.selectOption('ativo');
  await expect(linhas).toHaveCount(1);
  const nome = area.getByLabel('Responsável', { exact: true });
  await nome.selectOption({ label: 'Sem responsável indicado' });
  await expect(linhas).toHaveCount(0);
  const ultimo = pedidos.filter(({ caminho }) => caminho === caminhoLista).at(-1);
  assert.deepEqual(ultimo.filtros, { filtro_situacao: 'ativo', filtro_responsavel: 'nenhum' });
  assert.equal(ultimo.cursor, false);
  assert.equal(pedidos.filter(({ caminho }) => caminho === catalogo).length, 1);
  assert.equal(pedidos.filter(({ porCaso }) => porCaso).length, 0);
  return { linhaAntesDoCatalogo: true, nomeDoCatalogo: true, filtrosCombinados: true };
}

const semPessoas = (area) => area.getByText(/^Nenhum caso nesta página/);
const erroDaLista = (area) => area.locator('.francescato-casos-resultados [role="alert"]');
const tentarLista = (area) => area.locator('[data-acao="tentar-carteira"]');
const atualizando = (area) => area.getByText(/^Atualizando casos/);
const leiturasLista = (pedidos) => pedidos.filter(({ caminho }) => caminho === caminhoLista);

async function voltarPelasRegras(pagina, area) {
  await pagina.evaluate(() => {
    location.hash = '#regras';
  });
  await expect(area).toBeHidden();
  await pagina.evaluate(() => {
    location.hash = '#carteira';
  });
  await expect(area).toBeVisible();
}

async function recuperacao({ pagina, area, linhas, pedidos, reter, abrir, falharProximaLista }) {
  await abrir();
  await expect(linhas).toHaveCount(5);
  await linhas.first().click();
  await expect(pagina.getByText(objetivo, { exact: false }).first()).toBeVisible();
  const inicio = leiturasLista(pedidos).length;
  falharProximaLista();
  const liberar = reter(caminhoLista);
  await pagina.locator('#ficha-voltar').click();
  await expect(atualizando(area)).toBeVisible();
  await expect(linhas).toHaveCount(5);
  await expect(linhas.first()).toBeFocused();
  await expect.poll(() => leiturasLista(pedidos).length).toBe(inicio + 1);
  await foto(pagina, 'retorno-atualizando', 390);
  liberar();
  await expect(erroDaLista(area)).toBeVisible();
  await expect(linhas).toHaveCount(5);
  await foto(pagina, 'retorno-com-503', 390);
  await tentarLista(area).click();
  await expect(erroDaLista(area)).toBeHidden();
  await expect(atualizando(area)).toBeHidden();
  await expect(linhas).toHaveCount(5);
  assert.deepEqual(
    leiturasLista(pedidos)
      .slice(inicio)
      .map(({ status }) => status),
    [503, 200],
  );
  return { linhasEmReleitura: 5, linhasDepoisDo503: 5, recuperou: true };
}

async function recuperacaoVazia({
  pagina,
  area,
  linhas,
  pedidos,
  reter,
  abrir,
  falharProximaLista,
}) {
  await abrir();
  await expect(linhas).toHaveCount(5);
  await area.locator('summary').press('Enter');
  await area.getByLabel('Situação do caso').selectOption('ativo');
  await expect(linhas).toHaveCount(1);
  await area
    .getByLabel('Responsável', { exact: true })
    .selectOption({ label: 'Sem responsável indicado' });
  await expect(semPessoas(area)).toBeVisible();
  const inicio = leiturasLista(pedidos).length;
  falharProximaLista();
  const liberar = reter(caminhoLista);
  await voltarPelasRegras(pagina, area);
  await expect(atualizando(area)).toBeVisible();
  await expect(semPessoas(area)).toBeVisible();
  await expect(linhas).toHaveCount(0);
  liberar();
  await expect(erroDaLista(area)).toBeVisible();
  await expect(semPessoas(area)).toBeVisible();
  await foto(pagina, 'vazio-confirmado-com-503', 390);
  await tentarLista(area).click();
  await expect(erroDaLista(area)).toBeHidden();
  await expect(atualizando(area)).toBeHidden();
  await expect(semPessoas(area)).toBeVisible();
  const esperado = { filtro_situacao: 'ativo', filtro_responsavel: 'nenhum' };
  assert.deepEqual(
    leiturasLista(pedidos)
      .slice(inicio)
      .map(({ filtros, cursor, status }) => ({ filtros, cursor, status })),
    [
      { filtros: esperado, cursor: false, status: 503 },
      { filtros: esperado, cursor: false, status: 200 },
    ],
  );
  return { vazioEmReleitura: true, vazioDepoisDo503: true, recuperou: true };
}

async function negativaCarteira(
  { pagina, area, linhas, pedidos, reter, abrir, falharProximaLista },
  status,
) {
  await abrir();
  await expect(linhas).toHaveCount(5);
  await area.getByRole('searchbox').fill('Gela');
  await expect(linhas).toHaveCount(1);
  const inicio = leiturasLista(pedidos).length;
  falharProximaLista(status);
  const liberar = reter(caminhoLista);
  await voltarPelasRegras(pagina, area);
  await expect(atualizando(area)).toBeVisible();
  await expect(linhas).toHaveCount(1);
  liberar();
  if (status === 401) {
    await expect(pagina.locator('#login-view')).toBeVisible();
    await expect(area).toBeHidden();
  } else {
    await expect(erroDaLista(area)).toBeVisible();
    await expect(area.getByRole('searchbox')).toHaveValue('');
  }
  await expect(linhas).toHaveCount(0);
  await expect(semPessoas(area)).toBeHidden();
  assert.equal(leiturasLista(pedidos)[inicio].status, status);
  if (status === 403) {
    const liberarNova = reter(caminhoLista);
    await tentarLista(area).click();
    await expect(area.getByText('Carregando casos…')).toBeVisible();
    await expect(linhas).toHaveCount(0);
    liberarNova();
    await expect(linhas).toHaveCount(5);
  }
  return { status, paginaRetidaRemovida: true, vazioIndevido: false };
}

async function trocaDeFiltros({ area, linhas, pedidos, reter, abrir }) {
  await abrir();
  await expect(linhas).toHaveCount(5);
  await area.locator('summary').press('Enter');
  const pendencia = area.getByLabel('Pendências', { exact: true });
  const liberarCursor = reter(caminhoLista);
  await area.getByRole('button', { name: 'Próxima', exact: true }).click();
  await expect.poll(() => leiturasLista(pedidos).length).toBe(2);
  const liberarAbertas = reter(caminhoLista);
  await pendencia.selectOption('abertas');
  await expect.poll(() => leiturasLista(pedidos).length).toBe(3);
  const liberarNenhuma = reter(caminhoLista);
  await pendencia.selectOption('nenhuma');
  await expect.poll(() => leiturasLista(pedidos).length).toBe(4);
  await expect
    .poll(() =>
      leiturasLista(pedidos)
        .slice(1, 3)
        .map(({ cancelado }) => cancelado),
    )
    .toEqual([true, true]);
  await expect(linhas).toHaveCount(0);
  await expect(semPessoas(area)).toBeHidden();
  liberarCursor();
  liberarAbertas();
  await expect(linhas).toHaveCount(0);
  liberarNenhuma();
  await expect(linhas).toHaveCount(3);
  await expect(linhas.first()).toContainText('Bruno');
  assert.deepEqual(
    leiturasLista(pedidos)
      .slice(1)
      .map(({ filtros, cursor }) => ({ filtros, cursor })),
    [
      { filtros: {}, cursor: true },
      { filtros: { filtro_pendencia: 'abertas' }, cursor: false },
      { filtros: { filtro_pendencia: 'nenhuma' }, cursor: false },
    ],
  );
  return { cancelamentos: 2, misturaDeLinhas: false, filtroVigente: 'nenhuma' };
}

async function familia({ pagina, pedidos, abrir }) {
  await abrir();
  await expect(pagina.locator('#ficha-view')).toBeHidden();
  await expect
    .poll(() =>
      pedidos.some(
        ({ caminho, status }) => caminho === `${caminhoListaFamiliar}/:id` && status === 403,
      ),
    )
    .toBe(true);
  await expect(pagina.locator('#ficha-view')).toBeHidden();
  assert.equal(pedidos.filter(({ caminho }) => caminho.startsWith(caminhoLista)).length, 0);
  return { acessoAlheio: 403, consultasEquipe: 0 };
}

const navegador = await chromium.launch();
try {
  const resultados = [];
  const jornadas = [
    ...[320, 390, 1440].map((largura) => [
      'profissional',
      largura,
      'profissional',
      (ctx) => profissional(ctx, largura),
    ]),
    ...[390, 1440].map((largura) => [
      'administrador',
      largura,
      'administrador',
      (ctx) => administrador(ctx, largura),
    ]),
    ['profissional', 390, 'recuperação', recuperacao],
    ['administrador', 390, 'recuperação vazia', recuperacaoVazia],
    ...[401, 403].map((status) => [
      'profissional',
      390,
      `descarte ${status}`,
      (ctx) => negativaCarteira(ctx, status),
    ]),
    ['profissional', 390, 'troca de filtros', trocaDeFiltros],
    ['familia', 390, 'família', familia, `#paciente/${casoNegado}/dados`],
  ];
  for (const [perfil, largura, nome, roteiro, rota] of jornadas) {
    if (recorte && largura !== 320) continue;
    try {
      resultados.push({ nome, ...(await executar(navegador, perfil, largura, roteiro, rota)) });
      console.log(`${nome} ${largura}: completo`);
    } catch (erro) {
      const mensagem = erro.message.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ':id');
      console.error(`${nome} ${largura}: ${mensagem}`);
      resultados.push({ nome, perfil, largura, falha: mensagem });
    }
  }
  writeFileSync(
    join(saida, 'smoke.json'),
    `${JSON.stringify(
      {
        sha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
        node: process.version,
        chromium: navegador.version(),
        resultados,
      },
      null,
      2,
    )}\n`,
  );
  assert.ok(
    resultados.every(({ falha }) => !falha),
    'Falha em pelo menos um cenário de Casos',
  );
} finally {
  await navegador.close();
  await servidor.close();
}
