import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { criarErroPublicoSemCampos } from '../../packages/contracts/src/erros.ts';
import { id } from '../../web/fixtures/comum.ts';
import {
  acessoFixture,
  caminhoAgenda,
  caminhoLista,
  caminhoListaFamiliar,
  caminhoResumo,
  caso,
  casoNegado,
  cookieFixture,
  exigeTransporteFixture,
  fluxoFixture,
  objetivo,
  obterResposta,
  transporteFixtureValido,
} from './francescato-fixture.mjs';

const [build, saida] = process.argv.slice(2);
assert.ok(build && saida, 'Uso: casos-francescato-smoke.mjs BUILD SAIDA');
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
  let falharLista = false;
  const reter = (caminho) => {
    const portao = Promise.withResolvers();
    esperas.set(caminho, portao);
    return () => {
      esperas.delete(caminho);
      portao.resolve();
    };
  };
  const removerIds = (valor) =>
    valor.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ':id');
  try {
    await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true }]);
    const pagina = await contexto.newPage();
    pagina.on('pageerror', ({ name }) => erros.push(name));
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
      const transporteValido =
        !exigeTransporteFixture(caminho) ||
        transporteFixtureValido(caminho, await pedido.allHeaders(), perfil);
      const resposta = transporteValido ? obterResposta(url, metodo, cenario) : undefined;
      // A fixture compartilhada não atribui calendário de revisão às pessoas.
      // Neste roteiro, apenas a primeira pessoa tem revisão vencida.
      if (
        resposta?.status === 200 &&
        caminho === caminhoLista &&
        url.searchParams.get('filtro_revisao') === 'vencida'
      ) {
        resposta.corpo.dados.itens = resposta.corpo.dados.itens.filter(({ id }) => id === caso.id);
        resposta.corpo.dados.proximo_cursor = null;
      }
      const falhar = falharLista && caminho === caminhoLista;
      if (falhar) falharLista = false;
      const portao = esperas.get(caminho);
      if (portao) await portao.promise;
      registro.status = falhar ? 503 : (resposta?.status ?? 404);
      const corpo = falhar
        ? criarErroPublicoSemCampos('servico_indisponivel', id(99, 1))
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
      falharProximaLista: () => {
        falharLista = true;
      },
    });
    assert.deepEqual(erros, [], 'Erros de página');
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
  const filtroRevisao = area.getByLabel('Revisão', { exact: true });
  await filtroRevisao.selectOption('vencida');
  await expect(linhas).toHaveCount(1);
  const pedidosLista = pedidos.filter(({ caminho }) => caminho === caminhoLista);
  assert.deepEqual(
    pedidosLista.map(({ filtros, cursor }) => ({ filtros, cursor })),
    [
      { filtros: {}, cursor: false },
      { filtros: { filtro_revisao: 'vencida' }, cursor: false },
    ],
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
  await expect(area.getByLabel('Revisão', { exact: true })).toHaveValue('vencida');
  await foto(pagina, 'foco-apos-ficha', largura);
  const excesso = await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(excesso <= 0, 'A página cabe no viewport');
  return { excessoHorizontal: excesso, focoRestaurado: true, buscaLocalGETs: 0 };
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

async function recuperacao({ pagina, area, linhas, pedidos, reter, abrir, falharProximaLista }) {
  await abrir();
  await expect(linhas.first()).toBeVisible();
  await linhas.first().click();
  await expect(pagina.getByText(objetivo, { exact: false }).first()).toBeVisible();
  const inicio = pedidos.length;
  falharProximaLista();
  const liberar = reter(caminhoLista);
  await pagina.locator('#ficha-voltar').click();
  await expect(linhas.first()).toBeVisible();
  const leuDuranteRetorno = pedidos.slice(inicio).some(({ caminho }) => caminho === caminhoLista);
  liberar();
  if (!leuDuranteRetorno) return { leuDuranteRetorno, linhasRetidas: true };
  const novaTentativa = area.getByRole('button', { name: 'Tentar novamente' }).first();
  await expect(novaTentativa).toBeVisible();
  const linhasRetidasNoErro = await linhas.count();
  await novaTentativa.click();
  await expect(linhas.first()).toBeVisible();
  await expect(novaTentativa).toBeHidden();
  return { leuDuranteRetorno, linhasRetidas: true, linhasRetidasNoErro, recuperou: true };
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
  for (const [perfil, largura, nome, roteiro, rota] of [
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
    ['familia', 390, 'família', familia, `#paciente/${casoNegado}/dados`],
  ]) {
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
