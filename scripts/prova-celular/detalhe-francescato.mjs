import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import {
  andamento,
  diario,
  erroDetalhe,
  etapa,
  historico,
  iniciarDetalhe,
  linhaTempo,
  responderDetalhe,
} from './detalhe-francescato-fixture.mjs';
import {
  acessoFixture,
  caso,
  cookieFixture,
  fluxoFixture,
  objetivo,
  sondagens,
} from './francescato-fixture.mjs';

const [build, saida, sha, recorte = 'medir'] = process.argv.slice(2);
assert.ok(
  build && saida && /^[a-f\d]{40}$/.test(sha) && ['medir', 'medir-main', 'smoke'].includes(recorte),
);
mkdirSync(saida, { recursive: true });
const arquivo = (caminho) => readFileSync(join(build, caminho));
const iniciais = new Set(
  [
    ...arquivo('index.html')
      .toString()
      .matchAll(/(?:src|href)="\/?(assets\/[^"]+\.js)"/g),
  ].map(([, caminho]) => caminho),
);
const servidor = await preview({
  configFile: false,
  envDir: false,
  root: resolve('web'),
  build: { outDir: resolve(build) },
  preview: { host: '127.0.0.1', port: 0, cors: false },
});
const origem = `http://127.0.0.1:${servidor.httpServer.address().port}`;
const navegador = await chromium.launch();
const larguras = [390, 1440];
const medirMain = recorte === 'medir-main';
const demoraApi = recorte === 'smoke' ? 0 : 300;
const rotaVisao = `#paciente/${caso.id}/visao`;
const normalizar = (caminho) => caminho.replace(/[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}/gi, ':id');

function gzip(arquivos) {
  const scripts = [...new Set(arquivos)].sort().map((caminho) => ({
    caminho,
    bytes: gzipSync(arquivo(caminho), { level: 9 }).length,
  }));
  return { scripts, kib: scripts.reduce((total, script) => total + script.bytes, 0) / 1024 };
}

async function executar(largura, roteiro, perfil = 'administrador') {
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: largura === 390 ? 844 : 900 },
    isMobile: largura === 390,
    hasTouch: largura === 390,
    serviceWorkers: 'block',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  const pagina = await contexto.newPage();
  const cenario = iniciarDetalhe(perfil);
  const pedidos = [];
  const scripts = new Set();
  const falhas = [];
  const controles = new Map();
  const porPedido = new Map();
  await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true }]);
  await contexto.addInitScript(
    ({ modo, chaveFluxo, sessao, fluxo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(chaveFluxo, fluxo);
      sessionStorage.setItem(`sessao-${modo}`, sessao);
      globalThis.marcasDetalhe = {};
      globalThis.violacoesDetalhe = [];
      document.addEventListener('securitypolicyviolation', ({ effectiveDirective }) =>
        globalThis.violacoesDetalhe.push(effectiveDirective),
      );
      function observar() {
        const marcas = globalThis.marcasDetalhe;
        const ficha = document.getElementById('ficha-view');
        if (ficha && !ficha.hidden && ficha.getClientRects().length) {
          const agora = performance.timeOrigin + performance.now();
          marcas.casca ??= agora;
          if (ficha.querySelector('#ficha-title')?.getClientRects().length) marcas.titulo ??= agora;
          if (
            ficha.querySelector('[data-bloco="objetivos"] a[href$="/plano"]')?.getClientRects()
              .length
          )
            marcas.plano ??= agora;
          if (ficha.querySelector('[data-bloco="pendencias"]')) marcas.estrutura ??= agora;
          const botao = [...ficha.querySelectorAll('button')].find(
            (b) => b.textContent.trim() === 'Alterar etapa' && !b.disabled,
          );
          if (botao?.getClientRects().length) marcas.acao ??= agora;
        }
        requestAnimationFrame(observar);
      }
      requestAnimationFrame(observar);
    },
    { ...acessoFixture(cenario.perfil), fluxo: fluxoFixture },
  );
  pagina.on('pageerror', (erro) => falhas.push(erro.name));
  pagina.on('response', (r) => {
    const req = r.request();
    const entrada = porPedido.get(req);
    if (entrada) entrada.status = r.status();
    const caminho = new URL(r.url()).pathname;
    if (r.ok() && req.resourceType() === 'script' && caminho.startsWith('/assets/'))
      scripts.add(caminho.slice(1));
  });
  for (const evento of ['requestfinished', 'requestfailed']) {
    pagina.on(evento, (req) => {
      const entrada = porPedido.get(req);
      if (!entrada) return;
      entrada.estado = evento === 'requestfailed' ? 'cancelada' : 'concluida';
      entrada.tempos = req.timing();
    });
  }
  await contexto.route('**/*', async (rota) => {
    const req = rota.request();
    const url = new URL(req.url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    const pedido = { caminho: url.pathname, metodo: req.method(), status: null, estado: 'aberta' };
    porPedido.set(req, pedido);
    pedidos.push(pedido);
    const resposta = responderDetalhe(url, pedido.metodo, cenario) ?? erroDetalhe('nao_encontrado');
    const controle = controles.get(url.pathname);
    if (controle) await controle.promise;
    else await esperar(demoraApi);
    try {
      await rota.fulfill({ status: resposta.status, json: resposta.corpo });
    } catch (erro) {
      if (pedido.estado !== 'cancelada' && !pagina.isClosed()) throw erro;
    }
  });
  const segurar = (caminho) => {
    const controle = Promise.withResolvers();
    controles.set(caminho, controle);
    return () => {
      controles.delete(caminho);
      controle.resolve();
    };
  };
  const ficha = pagina.locator('#ficha-view');
  const acao = ficha.getByRole('button', { name: 'Alterar etapa', exact: true });
  try {
    const dados = await roteiro({ pagina, contexto, ficha, acao, pedidos, scripts, segurar });
    assert.deepEqual(await pagina.evaluate(() => globalThis.violacoesDetalhe), []);
    assert.deepEqual(falhas, []);
    return dados;
  } finally {
    for (const controle of controles.values()) controle.resolve();
    await contexto.close();
  }
}

function contar(pedidos, rota) {
  return pedidos.filter(({ caminho, metodo }) => caminho === rota && metodo === 'GET').length;
}

function trilha(pedidos, referencia) {
  return pedidos.map(({ caminho, metodo, status, estado, tempos }) => ({
    caminho: normalizar(caminho),
    metodo,
    status,
    estado,
    inicio: tempos?.startTime >= 0 ? Math.round(tempos.startTime - referencia) : null,
    fim:
      tempos?.responseEnd >= 0
        ? Math.round(tempos.startTime + tempos.responseEnd - referencia)
        : null,
  }));
}

async function medir({ pagina, ficha, acao, pedidos, scripts }) {
  await pagina.goto(origem + rotaVisao, { waitUntil: 'commit' });
  const plano = ficha.locator('[data-bloco="objetivos"] a[href$="/plano"]');
  const esperarAcao = () =>
    pagina.waitForFunction(
      (marca) => globalThis.marcasDetalhe[marca] !== undefined,
      medirMain ? 'plano' : 'acao',
    );
  if (!medirMain) await expect(acao).toBeEnabled();
  // A Visão lê cada bloco quando ele chega perto da vista (carregamento progressivo).
  await ficha.locator('[data-bloco="objetivos"]').scrollIntoViewIfNeeded();
  await expect(ficha.getByText(objetivo, { exact: !medirMain }).first()).toBeVisible();
  await esperarAcao();
  const fria = await pagina.evaluate(() => ({
    ...globalThis.marcasDetalhe,
    origem: performance.timeOrigin,
    fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
  }));
  const scriptsFrios = [...scripts];
  await pagina.waitForLoadState('networkidle');
  const pedidosFrios = pedidos.slice();
  assert.equal(contar(pedidosFrios, diario), 0);
  assert.equal(contar(pedidosFrios, historico), 0);
  assert.equal(contar(pedidosFrios, etapa), medirMain ? 0 : 1);
  assert.equal(contar(pedidosFrios, andamento), medirMain ? 0 : 1);

  const origemIda = await pagina.evaluate(() => performance.timeOrigin + performance.now());
  const inicioIda = pedidos.length;
  await plano.click();
  await pagina.waitForURL('**/plano');
  await expect(plano).toHaveCount(0);
  const abriuPlano = await pagina.evaluate(() => performance.timeOrigin + performance.now());
  const inicioVolta = pedidos.length;
  const origemVolta = await pagina.evaluate(() => {
    globalThis.marcasDetalhe = {};
    return performance.timeOrigin + performance.now();
  });
  await pagina.evaluate(() => history.back());
  await pagina.waitForURL('**/visao');
  if (!medirMain) await expect(acao).toBeEnabled();
  await esperarAcao();
  const volta = await pagina.evaluate(() => globalThis.marcasDetalhe);
  await pagina.waitForLoadState('networkidle');
  const pedidosVolta = pedidos.slice(inicioVolta);
  assert.equal(contar(pedidosVolta, diario), 0);
  assert.equal(contar(pedidosVolta, historico), 0);
  const relativas = ({ casca, estrutura, titulo, plano, acao: acionavel }, origem) => {
    const desde = (instante) => (Number.isFinite(instante) ? Math.round(instante - origem) : null);
    return {
      casca: desde(casca),
      estrutura: desde(estrutura),
      titulo: desde(titulo),
      plano: desde(plano),
      acao: desde(acionavel),
    };
  };
  return {
    frio: {
      ...relativas(fria, fria.origem),
      fcp: fria.fcp,
      pedidos: trilha(pedidosFrios, fria.origem),
    },
    ida: {
      painel: Math.round(abriuPlano - origemIda),
      pedidos: trilha(pedidos.slice(inicioIda, inicioVolta), origemIda),
    },
    volta: { ...relativas(volta, origemVolta), pedidos: trilha(pedidosVolta, origemVolta) },
    scriptsFrios,
    scriptsAposVolta: [...scripts],
  };
}

async function smoke({ pagina, contexto, ficha, acao, pedidos, segurar }) {
  const inicio = Date.now();
  const liberarLinhaTempo = segurar(linhaTempo);
  const liberarSondagem = segurar(sondagens[0]);
  await pagina.goto(origem + rotaVisao, { waitUntil: 'commit' });
  await expect(acao).toBeEnabled();
  // A Visão lê cada bloco quando ele chega perto da vista (carregamento progressivo).
  await ficha.locator('[data-bloco="objetivos"]').scrollIntoViewIfNeeded();
  await expect(ficha.getByText(objetivo, { exact: true }).first()).toBeVisible();
  const pendente = pedidos.find(({ caminho }) => caminho === sondagens[0]);
  assert.ok(pendente && pendente.status === null);
  assert.equal(contar(pedidos, diario), 0);
  assert.equal(contar(pedidos, historico), 0);
  liberarSondagem();
  const segurarHistorico = segurar(historico);
  await ficha.getByRole('button', { name: 'Ver histórico de etapas' }).click();
  await expect.poll(() => contar(pedidos, historico)).toBe(1);
  await ficha.getByRole('button', { name: 'Fechar histórico' }).click();
  await expect
    .poll(() => pedidos.find(({ caminho }) => caminho === historico).estado)
    .toBe('cancelada');
  segurarHistorico();
  await ficha.getByRole('button', { name: 'Ver histórico de etapas' }).click();
  await expect(ficha.getByText('Nenhuma mudança de etapa registrada.')).toBeVisible();
  assert.equal(contar(pedidos, historico), 2);
  assert.equal(contar(pedidos, diario), 0);
  await ficha.getByRole('link', { name: 'Consultar Diário' }).click();
  await pagina.waitForURL('**/diario');
  await expect.poll(() => contar(pedidos, diario)).toBe(1);
  await expect.poll(() => pedidos.find(({ caminho }) => caminho === diario)?.status).toBe(200);
  await expect
    .poll(() => pedidos.find(({ caminho }) => caminho === linhaTempo)?.estado)
    .toBe('cancelada');
  liberarLinhaTempo();

  await pagina.goto(`${origem}/#carteira`);
  const linha = pagina.locator(`#lista-view [data-paciente-id="${caso.id}"]`).first();
  await linha.press('Enter');
  await pagina.waitForURL('**/visao');
  await expect(acao).toBeEnabled();
  await pagina.locator('#ficha-voltar').press('Enter');
  await expect(linha).toBeFocused();
  assert.ok(!pedidos.some(({ caminho, metodo }) => caminho === etapa && metodo === 'POST'));
  await linha.press('Enter');
  const link = ficha.getByRole('link', { name: 'Ver histórico completo' });
  await expect(link).toBeVisible();
  const novaGuia = contexto.waitForEvent('page');
  await link.click({ modifiers: ['Control'] });
  const historicoExterno = await novaGuia;
  try {
    await historicoExterno.waitForURL('**/linha-tempo');
    await expect(
      historicoExterno.getByRole('heading', { name: 'Linha do tempo', exact: true }),
    ).toBeVisible();
    await historicoExterno.waitForLoadState('networkidle');
    assert.deepEqual(await historicoExterno.evaluate(() => globalThis.violacoesDetalhe), []);
    assert.ok(pagina.url().endsWith('/visao'));
  } finally {
    await historicoExterno.close();
  }
  await link.press('Enter');
  await pagina.waitForURL('**/linha-tempo');
  await expect(ficha.locator('#ficha-title')).toBeFocused();
  return {
    sondagemRetidaComVisaoAcionavel: true,
    retornoComFoco: true,
    historicoNativoComFocoNoTitulo: true,
    historicoAbriuNovaGuia: true,
    pedidos: trilha(pedidos, inicio),
  };
}

try {
  const amostras = [];
  for (const largura of larguras) {
    const total = recorte === 'smoke' ? 1 : 3;
    for (let i = 0; i < total; i++) {
      amostras.push({ largura, ...(await executar(largura, recorte === 'smoke' ? smoke : medir)) });
      console.log(largura, i + 1, 'completo');
    }
  }
  const dados = { sha, recorte, chromium: navegador.version(), node: process.version, amostras };
  if (recorte !== 'smoke') {
    dados.d8 = {
      inicial: gzip(iniciais),
      adicionalVisao: gzip(
        amostras.flatMap(({ scriptsFrios }) => scriptsFrios).filter((js) => !iniciais.has(js)),
      ),
      adicionalAposVolta: gzip(
        amostras
          .flatMap(({ scriptsAposVolta }) => scriptsAposVolta)
          .filter((js) => !iniciais.has(js)),
      ),
    };
  }
  writeFileSync(join(saida, `${recorte}.json`), `${JSON.stringify(dados, null, 2)}\n`);
} finally {
  await navegador.close();
  await new Promise((ok, falha) =>
    servidor.httpServer.close((erro) => (erro ? falha(erro) : ok())),
  );
}
