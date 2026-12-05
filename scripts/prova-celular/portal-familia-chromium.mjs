import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import {
  casoA,
  cookieFixture,
  erroPortal,
  estadoPortal,
  fluxoFixture,
  nomeObjetivo,
  responderPortal,
  rotaDiario,
  rotaPlano,
  rotaPortal,
  rotaVinculos,
} from './portal-familia-fixture.mjs';

const [build, saida, sha, modo = 'base'] = process.argv.slice(2);
assert.ok(
  build && saida && /^[a-f\d]{40}$/.test(sha) && ['base', 'candidato', 'smoke'].includes(modo),
);
mkdirSync(saida, { recursive: true });
const servidor = await preview({
  configFile: false,
  envDir: false,
  root: resolve('web'),
  build: { outDir: resolve(build) },
  preview: { host: '127.0.0.1', port: 0, cors: false },
});
const origem = `http://127.0.0.1:${servidor.httpServer.address().port}`;
const navegador = await chromium.launch();
const nome = casoA.nome;
const arquivo = (caminho) => readFileSync(join(build, caminho));
const iniciais = new Set(
  [
    ...arquivo('index.html')
      .toString()
      .matchAll(/(?:src|href)="\/?(assets\/[^"]+\.js)"/g),
  ].map(([, caminho]) => caminho),
);
const semId = (caminho) => caminho.replace(/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}/gi, ':id');
const equipe =
  /^\/api\/(?:admin\/|avisos$|carteira\/|casos\/|financeiro\/|agenda\/|pacientes(?:\/casos)?$)/;
const portalAtivo = modo !== 'base';

function gzip(arquivos) {
  const scripts = [...new Set(arquivos)].sort().map((caminho) => ({
    caminho,
    bytes: gzipSync(arquivo(caminho), { level: 9 }).length,
  }));
  return { scripts, kib: scripts.reduce((total, script) => total + script.bytes, 0) / 1024 };
}

async function executar(largura, perfil, atraso, roteiro, extra) {
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: largura === 390 ? 844 : 900 },
    isMobile: largura === 390,
    hasTouch: largura === 390,
    serviceWorkers: 'block',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  const estado = estadoPortal(perfil, extra);
  const pagina = await contexto.newPage();
  const pedidos = [];
  const requisicoes = new Map();
  const scripts = new Set();
  const falhas = [];
  const fonteRetida = Promise.withResolvers();
  try {
    await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true }]);
    await pagina.addInitScript(
      ({ modo, chaveFluxo, sessao, fluxo }) => {
        sessionStorage.setItem('modo-acesso', modo);
        sessionStorage.setItem(chaveFluxo, fluxo);
        sessionStorage.setItem(`sessao-${modo}`, sessao);
        globalThis.portalMarcas = {};
        globalThis.portalViolacoes = [];
        document.addEventListener('securitypolicyviolation', ({ effectiveDirective }) =>
          globalThis.portalViolacoes.push(effectiveDirective),
        );
        function observar() {
          const ficha = document.getElementById('ficha-view');
          if (ficha && !ficha.hidden && ficha.getClientRects().length) {
            const marcas = globalThis.portalMarcas;
            const agora = performance.timeOrigin + performance.now();
            if (ficha.querySelector('#ficha-title')?.getClientRects().length)
              marcas.titulo ??= agora;
            const plano = ficha.querySelector('#ficha-aba-plano');
            if (plano?.getClientRects().length && !plano.disabled) marcas.plano ??= agora;
            const atalho = ficha.querySelector('.portal-familia-atalhos a');
            if (atalho?.getClientRects().length) marcas.atalhoPortal ??= agora;
            const publicacao = ficha.querySelector(
              'section[aria-labelledby="portal-atualizacoes"] a',
            );
            if (publicacao?.getClientRects().length) marcas.publicacao ??= agora;
          }
          requestAnimationFrame(observar);
        }
        requestAnimationFrame(observar);
      },
      { ...estado, fluxo: fluxoFixture },
    );
    pagina.on('pageerror', (erro) => falhas.push(erro.name));
    pagina.on('response', (resposta) => {
      const pedido = resposta.request();
      const dado = requisicoes.get(pedido);
      if (dado) dado.status = resposta.status();
      const url = new URL(resposta.url());
      if (url.origin === origem && resposta.ok() && pedido.resourceType() === 'script')
        scripts.add(url.pathname.slice(1));
    });
    for (const evento of ['requestfinished', 'requestfailed']) {
      pagina.on(evento, (req) => {
        const registro = requisicoes.get(req);
        if (!registro) return;
        registro.estado = evento === 'requestfinished' ? 'completo' : 'cancelado';
        registro.tempos = req.timing();
      });
    }
    await pagina.route('**/*', async (rota) => {
      const pedido = rota.request();
      const url = new URL(pedido.url());
      if (url.origin !== origem) return rota.abort();
      if (!url.pathname.startsWith('/api/')) return rota.continue();
      const registro = {
        caminho: url.pathname,
        metodo: pedido.method(),
        cursor: url.searchParams.has('cursor'),
        corte: url.searchParams.has('corte'),
        status: null,
        estado: 'aberto',
      };
      pedidos.push(registro);
      requisicoes.set(pedido, registro);
      const resposta =
        responderPortal(url, pedido.method(), estado) ?? erroPortal('nao_encontrado');
      if (
        (extra === 'portal-lento' && url.pathname === rotaPortal()) ||
        (extra === 'plano-lento' && url.pathname === rotaPlano())
      )
        await fonteRetida.promise;
      else await esperar(atraso);
      try {
        await rota.fulfill({ status: resposta.status, json: resposta.corpo });
      } catch (erro) {
        if (registro.estado !== 'cancelado' && !pagina.isClosed()) throw erro;
      }
    });

    const ficha = pagina.locator('#ficha-view');
    await pagina.goto(`${origem}/#home`, { waitUntil: 'commit' });
    const marco = await roteiro({
      pagina,
      ficha,
      pedidos,
      scripts,
      estado,
      liberarFonte: fonteRetida.resolve,
    });
    assert.ok(
      !pedidos.some(({ caminho }) => equipe.test(caminho)),
      'Família consultou rota de equipe.',
    );
    assert.ok(!pedidos.some(({ caminho }) => caminho === rotaDiario()));
    assert.deepEqual(await pagina.evaluate(() => globalThis.portalViolacoes), []);
    assert.deepEqual(falhas, []);
    if (modo === 'smoke') {
      const bloqueouHtml = await pagina.evaluate(() => {
        try {
          document.createElement('div').innerHTML = '<b>sonda de Portal</b>';
          return false;
        } catch (erro) {
          return erro instanceof TypeError;
        }
      });
      assert.ok(bloqueouHtml, 'Trusted Types precisa recusar atribuição de HTML.');
    }
    return marco;
  } finally {
    fonteRetida.resolve();
    await contexto.close();
  }
}

const tem = (pedidos, caminho, metodo = 'GET') =>
  pedidos.filter((p) => p.caminho === caminho && p.metodo === metodo).length;

function trilha(pedidos, base) {
  return pedidos.map(({ caminho, tempos, ...p }) => ({
    ...p,
    caminho: semId(caminho),
    inicio:
      Number.isFinite(base) && tempos?.startTime > 0 ? Math.round(tempos.startTime - base) : null,
    fim:
      Number.isFinite(base) && tempos?.responseEnd >= 0
        ? Math.round(tempos.startTime + tempos.responseEnd - base)
        : null,
  }));
}

async function medir({ pagina, ficha, pedidos, scripts }) {
  const titulo = ficha.locator('#ficha-title');
  const tabPlano = ficha.locator('#ficha-aba-plano');
  await expect(titulo).toHaveText(nome);
  await expect(tabPlano).toBeEnabled();
  await pagina.waitForFunction(() => globalThis.portalMarcas.plano);
  if (portalAtivo) await pagina.waitForFunction(() => globalThis.portalMarcas.publicacao);
  const origemFria = await pagina.evaluate(() => performance.timeOrigin);
  const marcasFrias = await pagina.evaluate(() => ({ ...globalThis.portalMarcas }));
  if (portalAtivo)
    await expect
      .poll(() => pedidos.find(({ caminho }) => caminho === rotaPortal())?.status)
      .toBe(200);
  await pagina.waitForLoadState('networkidle');
  const frios = pedidos.slice();
  const geometria = await pagina.evaluate(() => {
    const item = document.querySelector('section[aria-labelledby="portal-atualizacoes"] a');
    if (!(item instanceof HTMLElement)) return null;
    const { top, bottom } = item.getBoundingClientRect();
    return { topo: Math.round(top), naDobra: top >= 0 && bottom <= innerHeight };
  });
  const scriptsFrios = [...scripts];
  assert.equal(tem(frios, rotaPortal()), portalAtivo ? 1 : 0);
  assert.equal(tem(frios, rotaPortal(), 'POST'), 0);
  const entrada = new URL(pagina.url()).hash;
  await tabPlano.click();
  await pagina.waitForURL('**/plano');
  await expect(ficha.getByText(nomeObjetivo, { exact: false }).first()).toBeVisible();
  await pagina.waitForLoadState('networkidle');
  assert.ok(tem(pedidos, rotaPlano()) >= 1);
  const fimIda = pedidos.length;
  const origemVolta = await pagina.evaluate(() => {
    globalThis.portalMarcas = {};
    return performance.timeOrigin + performance.now();
  });
  await ficha.locator(`#ficha-aba-${entrada.split('/').at(-1)}`).click();
  await pagina.waitForURL((url) => url.hash === entrada);
  await expect(titulo).toHaveText(nome);
  await expect(tabPlano).toBeEnabled();
  await pagina.waitForFunction(() => globalThis.portalMarcas.plano);
  if (portalAtivo) await pagina.waitForFunction(() => globalThis.portalMarcas.publicacao);
  const marcasVolta = await pagina.evaluate(() => ({ ...globalThis.portalMarcas }));
  await pagina.waitForLoadState('networkidle');
  const relativas = (marcas, base) =>
    Object.fromEntries(
      Object.entries(marcas).map(([chave, instante]) => [chave, Math.round(instante - base)]),
    );
  return {
    frio: {
      marcos: relativas(marcasFrias, origemFria),
      ...(geometria ? { primeiraPublicacao: geometria } : {}),
      pedidos: trilha(frios, origemFria),
    },
    ida: trilha(pedidos.slice(frios.length, fimIda)),
    volta: {
      marcos: relativas(marcasVolta, origemVolta),
      pedidos: trilha(pedidos.slice(fimIda), origemVolta),
    },
    scriptsFrios,
    scriptsAposVolta: [...scripts],
  };
}

async function escolha({ pagina, ficha, pedidos }, perfil) {
  const lista = pagina.locator('#lista-view');
  await expect(lista).toBeVisible();
  if (perfil === 'sem-vinculo') {
    await expect(lista.getByText(/Nenhum paciente foi disponibilizado/i)).toBeVisible();
    await expect(ficha).toBeHidden();
  } else {
    await expect(lista.getByText(/Escolha quem você acompanha/i)).toBeVisible();
    await expect(ficha).toBeHidden();
    assert.equal(tem(pedidos, rotaPortal()), 0);
    assert.equal(tem(pedidos, rotaPlano()), 0);
    await lista.locator(`[data-paciente-id="${casoA.id}"]`).first().click();
    await expect(ficha.locator('#ficha-title')).toHaveText(nome);
  }
  await pagina.waitForLoadState('networkidle');
  assert.equal(tem(pedidos, rotaPortal(), 'POST'), 0);
  return trilha(pedidos);
}

async function independente({ ficha, pedidos, liberarFonte }, extra) {
  const atualizacoes = ficha.getByRole('region', { name: 'Atualizações do caso' });
  if (extra === 'portal-lento') {
    await expect(ficha.getByText(nomeObjetivo, { exact: true }).first()).toBeVisible();
    assert.equal(pedidos.find((p) => p.caminho === rotaPortal())?.status, null);
  } else {
    await expect(atualizacoes.getByRole('link').first()).toBeVisible();
    assert.equal(pedidos.find((p) => p.caminho === rotaPlano())?.status, null);
  }
  assert.equal(tem(pedidos, rotaPortal(), 'POST'), 0);
  liberarFonte();
  await expect(atualizacoes.getByRole('link').first()).toBeVisible();
  await expect(ficha.getByText(nomeObjetivo, { exact: true }).first()).toBeVisible();
  return trilha(pedidos);
}

async function estadoExibido({ ficha, pedidos }, extra) {
  if (extra === 'plano-401') {
    await expect(
      ficha.getByText('Os objetivos não estão disponíveis para o seu acesso.'),
    ).toBeVisible();
    await expect(
      ficha.getByRole('region', { name: 'Atualizações do caso' }).getByRole('link').first(),
    ).toBeVisible();
    assert.ok(tem(pedidos, '/api/familiar/sessao') >= 2);
    assert.ok(tem(pedidos, `${rotaVinculos}/${casoA.id}`) >= 1);
    assert.equal(tem(pedidos, rotaPortal(), 'POST'), 0);
    return trilha(pedidos);
  }
  const titulo =
    extra === 'portal-fechado'
      ? ficha.getByRole('heading', { name: 'Dados do paciente' })
      : extra === 'portal-vazio'
        ? ficha.getByText('Quando a equipe compartilhar uma novidade, ela aparece aqui.')
        : ficha.getByText(
            'Não conseguimos abrir as atualizações agora. Tente de novo em instantes.',
          );
  await expect(titulo).toBeVisible();
  assert.equal(tem(pedidos, rotaPortal(), 'POST'), 0);
  return trilha(pedidos);
}

try {
  const amostras = [];
  const escolhas = [];
  const estados = [];
  for (const largura of [390, 1440]) {
    if (modo === 'smoke') {
      for (const extra of ['portal-lento', 'plano-lento'])
        estados.push({
          largura,
          extra,
          pedidos: await executar(largura, 'dedicado', 0, (ctx) => independente(ctx, extra), extra),
        });
      for (const extra of ['portal-fechado', 'portal-vazio', 'portal-erro', 'plano-401'])
        estados.push({
          largura,
          extra,
          pedidos: await executar(
            largura,
            'dedicado',
            0,
            (ctx) => estadoExibido(ctx, extra),
            extra,
          ),
        });
      console.log('Fontes independentes, vazio, erro e compatibilidade', largura);
      continue;
    }
    for (let i = 0; i < 3; i++) {
      amostras.push({ largura, ...(await executar(largura, 'dedicado', 300, medir)) });
      console.log('Medição', largura, i + 1);
    }
    for (const perfil of ['sem-vinculo', 'gerenciado']) {
      escolhas.push({
        largura,
        perfil,
        pedidos: await executar(largura, perfil, 0, (ctx) => escolha(ctx, perfil)),
      });
      console.log('Escolha', largura, perfil);
    }
  }
  const adicionais = (chave) =>
    gzip(amostras.flatMap((a) => a[chave]).filter((js) => !iniciais.has(js)));
  const d8 = {
    inicial: gzip(iniciais),
    entrada: adicionais('scriptsFrios'),
    aposVolta: adicionais('scriptsAposVolta'),
  };
  const dados = {
    sha,
    modo,
    chromium: navegador.version(),
    node: process.version,
    amostras,
    escolhas,
    ...(modo === 'smoke' ? { estados } : {}),
    d8,
  };
  writeFileSync(join(saida, 'medidas.json'), `${JSON.stringify(dados, null, 2)}\n`);
} finally {
  await navegador.close();
  await new Promise((ok, falha) =>
    servidor.httpServer.close((erro) => (erro ? falha(erro) : ok())),
  );
}
