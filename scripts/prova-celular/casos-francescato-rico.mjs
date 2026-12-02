import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { obterRespostaConteudoCasos } from './casos-francescato-fixture.mjs';
import {
  criarFixtureRica,
  rotaDistribuicao,
  rotaListaRica,
  termoForaDaPrimeiraPagina,
} from './casos-francescato-rico-fixture.mjs';
import {
  acessoFixture,
  caminhoLista,
  caminhoListaFamiliar,
  caso,
  cookieFixture,
  exigeTransporteFixture,
  fluxoFixture,
  objetivo,
  transporteFixtureValido,
} from './francescato-fixture.mjs';

const [build, saida, recorte] = process.argv.slice(2);
assert.ok(
  build && saida && (!recorte || recorte === '--so-lista'),
  'Uso: casos-francescato-rico.mjs BUILD_ON SAIDA [--so-lista]',
);
const somenteLista = recorte === '--so-lista';
mkdirSync(saida, { recursive: true });

const fixture = await criarFixtureRica({ somenteLista });
const servidor = await preview({
  configFile: false,
  envDir: false,
  root: resolve('web'),
  preview: { host: '127.0.0.1', port: 0, cors: false },
  build: { outDir: resolve(build) },
});
const endereco = servidor.httpServer.address();
assert.ok(endereco && typeof endereco !== 'string');
const origem = `http://127.0.0.1:${endereco.port}`;

const semId = (caminho) => caminho.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ':id');
const porCaso = (caminho) => /\/(?:pacientes|casos)\/:id(?:\/|$)/.test(caminho);
const rotasRicas = (pedidos) => pedidos.filter(({ caminho }) => fixture.atende(caminho));

async function executar(navegador, cenario, largura, roteiro, entrada = '#carteira') {
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: largura === 1440 ? 900 : 844 },
    hasTouch: largura < 768,
    isMobile: largura < 768,
    serviceWorkers: 'block',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  const pedidos = [];
  const consultas = [];
  const scriptsDaSessao = new Set();
  let scriptsFrios;
  const erros = [];
  const transporteInvalido = [];
  const distribuicao = cenario.reterDistribuicao ? Promise.withResolvers() : undefined;
  try {
    await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true }]);
    const pagina = await contexto.newPage();
    pagina.on('pageerror', ({ name }) => erros.push(name));
    pagina.on('response', (resposta) => {
      const url = new URL(resposta.url());
      if (
        url.origin === origem &&
        resposta.ok() &&
        resposta.request().resourceType() === 'script' &&
        url.pathname.startsWith('/assets/') &&
        url.pathname.endsWith('.js')
      )
        scriptsDaSessao.add(url.pathname.slice(1));
    });
    await pagina.addInitScript(
      ({ modo, chaveFluxo, sessao, fluxo }) => {
        sessionStorage.setItem('modo-acesso', modo);
        sessionStorage.setItem(chaveFluxo, fluxo);
        sessionStorage.setItem(`sessao-${modo}`, sessao);
        globalThis.violacoesProvaCasos = [];
        document.addEventListener('securitypolicyviolation', ({ effectiveDirective }) => {
          globalThis.violacoesProvaCasos.push(effectiveDirective);
        });
      },
      { ...acessoFixture(cenario.perfil), fluxo: fluxoFixture },
    );
    await pagina.route('**/*', async (rota) => {
      const pedido = rota.request();
      const url = new URL(pedido.url());
      if (url.origin !== origem) return rota.abort();
      if (!url.pathname.startsWith('/api/')) return rota.continue();
      const caminho = url.pathname;
      const metodo = pedido.method();
      const rica = fixture.atende(caminho);
      const registro = { caminho: semId(caminho), metodo, status: null };
      pedidos.push(registro);
      const headers = await pedido.allHeaders();
      if (
        ((rica || exigeTransporteFixture(caminho)) &&
          !transporteFixtureValido(caminho, headers, cenario.perfil)) ||
        (caminho === rotaListaRica &&
          (metodo !== 'POST' ||
            headers.origin !== origem ||
            headers['x-chave-idempotencia'] ||
            !headers['content-type']?.startsWith('application/json')))
      ) {
        transporteInvalido.push(registro.caminho);
        return rota.fulfill({ status: 401, json: {} });
      }
      const corpo = caminho === rotaListaRica ? pedido.postDataJSON() : undefined;
      if (caminho === rotaListaRica) {
        consultas.push(corpo);
        registro.buscaAplicada = typeof corpo?.busca === 'string';
        registro.filtros = Object.keys(corpo?.filtros ?? {}).sort();
        registro.cursor = Boolean(corpo?.cursor);
        registro.temParametrosNaUrl = Boolean(url.search);
      }
      const resposta = rica
        ? fixture.responder(url, metodo, cenario, corpo)
        : obterRespostaConteudoCasos(url, metodo, cenario);
      if (caminho === rotaDistribuicao) await distribuicao?.promise;
      registro.status = resposta?.status ?? 404;
      try {
        await rota.fulfill({ status: registro.status, json: resposta?.corpo ?? {} });
      } catch (erro) {
        if (pedido.failure()?.errorText !== 'net::ERR_ABORTED') throw erro;
      }
    });

    const area = pagina.locator('#lista-view');
    const linhas = area.locator('.francescato-casos button[data-paciente-id]');
    const ir = (hash) =>
      pagina.evaluate((destino) => {
        location.hash = destino;
      }, hash);
    await pagina.goto(origem + entrada, { waitUntil: 'commit' });
    const foto = (nome) =>
      pagina.screenshot({
        path: join(saida, `${nome}-${largura}.jpg`),
        quality: 85,
      });
    await roteiro({
      pagina,
      area,
      linhas,
      ir,
      foto,
      pedidos,
      consultas,
      distribuicao,
      marcarScriptsFrios: () => {
        scriptsFrios = [...scriptsDaSessao].sort();
      },
    });
    assert.deepEqual(erros, []);
    assert.deepEqual(transporteInvalido, []);
    assert.deepEqual(await pagina.evaluate(() => globalThis.violacoesProvaCasos), []);
    const trustedTypes = await pagina.evaluate(() => {
      try {
        document.createElement('div').innerHTML = '<span></span>';
        return false;
      } catch (erro) {
        return erro instanceof TypeError;
      }
    });
    assert.ok(trustedTypes, 'Trusted Types precisa bloquear atribuição direta no build.');
    return { pedidos, trustedTypes, ...(scriptsFrios ? { scriptsFrios } : {}) };
  } finally {
    distribuicao?.resolve();
    await contexto.close();
  }
}

const avisoLocal = (area) => area.getByText('Busca restrita à página.', { exact: true });
const buscaRica = (area) => area.getByRole('form', { name: 'Busca na carteira' });
const erroLista = (area) => area.locator('.francescato-casos-resultados [role="alert"]');

async function pesquisa({ pagina, area, linhas, pedidos, consultas, foto, marcarScriptsFrios }) {
  await expect(linhas).toHaveCount(20);
  await expect(linhas.first()).toContainText('CASO-0001');
  const tabela = area.getByRole('table', { name: 'Pessoas em acompanhamento' });
  const elementos = tabela.locator('tbody tr');
  await expect(elementos.nth(0).locator('time')).toHaveCount(3);
  await expect(elementos.nth(1)).toContainText('Sem ação prevista');
  await expect(elementos.nth(1)).toContainText('Sem etapa definida');
  await expect(elementos.nth(2)).toContainText('Indisponível');
  await expect(tabela.getByRole('columnheader', { name: 'Responsável', exact: true })).toHaveCount(
    0,
  );
  await expect(area.getByLabel('Situação do caso')).toHaveCount(0);
  await expect(area.getByLabel('Responsável', { exact: true })).toHaveCount(0);
  marcarScriptsFrios();
  await foto('lista-rica-profissional');

  const form = buscaRica(area);
  const campo = form.getByRole('searchbox');
  await expect(form.getByText('Busca em toda a carteira autorizada.')).toBeVisible();
  await expect(linhas.filter({ hasText: /Ângela Ficcional de Prova 20/ })).toHaveCount(0);
  const antes = pedidos.length;
  await campo.fill('Ficcional');
  // Tempo limitado para observar se o produto dispara um pedido por debounce.
  await esperar(500);
  assert.equal(pedidos.length, antes, 'Preencher a busca não deve gerar pedidos.');
  await form.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect.poll(() => consultas.length).toBe(2);
  assert.equal(consultas[1].busca, 'Ficcional');
  assert.equal(consultas[1].cursor, undefined);
  await expect(linhas).toHaveCount(20);
  await area.getByRole('button', { name: 'Próxima', exact: true }).click();
  await expect(linhas).toHaveCount(5);
  assert.equal(consultas.length, 3);
  assert.ok(consultas[2].cursor);
  assert.equal(consultas[2].busca, 'Ficcional');

  await area.locator('summary').press('Enter');
  await area.getByLabel('Pendências', { exact: true }).selectOption('abertas');
  await expect.poll(() => consultas.length).toBe(4);
  assert.equal(consultas[3].cursor, undefined);
  assert.equal(consultas[3].filtros.pendencia, 'abertas');
  await area.getByLabel('Motivo de atenção', { exact: true }).selectOption('atencao_operacional');
  await expect.poll(() => consultas.length).toBe(5);
  assert.deepEqual(consultas[4].filtros, {
    motivo: 'atencao_operacional',
    pendencia: 'abertas',
  });
  await campo.fill(termoForaDaPrimeiraPagina);
  await campo.press('Enter');
  await expect(linhas).toHaveCount(1);
  await expect(linhas.first()).toContainText('Ângela Ficcional de Prova 20');
  assert.equal(consultas.length, 6);
  assert.equal(consultas[5].busca, termoForaDaPrimeiraPagina);
  assert.equal(consultas[5].cursor, undefined);
  assert.deepEqual(consultas[5].filtros, consultas[4].filtros);
  await expect(area.getByRole('button', { name: 'Próxima', exact: true })).toHaveCount(0);
  assert.ok(
    !pedidos.some(({ caminho, temParametrosNaUrl }) => porCaso(caminho) || temParametrosNaUrl),
  );
  assert.ok(!pedidos.some(({ caminho }) => caminho === rotaDistribuicao));
  const antesDaFicha = pedidos.length;
  await linhas.first().click();
  await expect(pagina.locator('#ficha-view')).toBeVisible();
  await expect(pagina.getByText(objetivo, { exact: false }).first()).toBeVisible();
  assert.deepEqual(rotasRicas(pedidos.slice(antesDaFicha)), []);
}

async function resumoEtapas({ area, linhas, distribuicao, pedidos, foto, marcarScriptsFrios }) {
  const painel = area.getByRole('region', { name: /Distribuição por etapa/i });
  await expect(linhas).toHaveCount(20);
  await expect(
    area
      .locator('tbody')
      .getByText(/Ana Ficticia/)
      .first(),
  ).toBeVisible();
  await expect
    .poll(() => pedidos.filter(({ caminho }) => caminho === rotaDistribuicao).length)
    .toBe(1);
  assert.equal(pedidos.find(({ caminho }) => caminho === rotaDistribuicao).status, null);
  await expect(painel).toBeVisible();
  await expect(linhas.first()).toBeEnabled();
  await foto('distribuicao-espera');
  distribuicao.resolve();
  const repetir = painel.getByRole('button', { name: 'Tentar novamente' });
  await expect(repetir).toBeVisible();
  await expect(linhas).toHaveCount(20);
  await foto('distribuicao-erro');
  const inicio = pedidos.length;
  await repetir.click();
  await expect(repetir).toBeHidden();
  await expect(painel.getByText('26', { exact: true })).toBeVisible();
  assert.deepEqual(
    rotasRicas(pedidos.slice(inicio)).map(({ caminho, status }) => [caminho, status]),
    [[rotaDistribuicao, 200]],
  );
  marcarScriptsFrios();
  const quantidade = rotasRicas(pedidos).filter(
    ({ caminho }) => caminho === rotaDistribuicao,
  ).length;
  await area.getByRole('button', { name: 'Próxima', exact: true }).click();
  await expect(linhas).toHaveCount(6);
  await expect(painel.getByText('26', { exact: true })).toBeVisible();
  assert.equal(
    rotasRicas(pedidos).filter(({ caminho }) => caminho === rotaDistribuicao).length,
    quantidade,
  );
  assert.ok(!pedidos.some(({ caminho }) => porCaso(caminho)));
}

async function fallback404({ area, linhas, pedidos }) {
  await expect(avisoLocal(area)).toBeVisible();
  await expect(linhas).toHaveCount(5);
  const busca = area.getByRole('searchbox');
  await busca.fill('Gela');
  await expect(linhas).toHaveCount(1);
  assert.deepEqual(
    rotasRicas(pedidos).map(({ caminho, status }) => [caminho, status]),
    [[rotaListaRica, 404]],
  );
  assert.equal(pedidos.filter(({ caminho }) => caminho === caminhoLista).length, 1);
}

async function falha503({ area, linhas, pedidos }) {
  await expect(erroLista(area)).toBeVisible();
  await expect(avisoLocal(area)).toBeHidden();
  await expect(linhas).toHaveCount(0);
  await area.locator('[data-acao="tentar-carteira"]').click();
  await expect(linhas).toHaveCount(20);
  assert.deepEqual(
    rotasRicas(pedidos).map(({ caminho, status }) => [caminho, status]),
    [
      [rotaListaRica, 503],
      [rotaListaRica, 200],
    ],
  );
  assert.equal(pedidos.filter(({ caminho }) => caminho === caminhoLista).length, 0);
}

async function outrasRotas({ pagina, area, linhas, ir, pedidos }) {
  const home = pagina.locator('#home-view');
  await expect(home.locator('a[href="#carteira"]').first()).toBeVisible();
  const link = home.locator('a[href="#carteira"]').first();
  await link.focus();
  await link.hover();
  await esperar(500);
  assert.deepEqual(rotasRicas(pedidos), []);
  await ir('#carteira/documentos');
  await expect(linhas.first()).toBeVisible();
  await expect(area.getByRole('heading', { name: /Escolher caso/ })).toBeVisible();
  await expect(buscaRica(area)).toHaveCount(0);
  await ir(`#paciente/${caso.id}/visao`);
  await expect(pagina.locator('#ficha-view')).toBeVisible();
  await expect(pagina.getByText(objetivo, { exact: false }).first()).toBeVisible();
  assert.deepEqual(rotasRicas(pedidos), []);
}

async function familia({ pagina, pedidos }) {
  await expect(pagina.locator('#ficha-view')).toBeVisible();
  await expect
    .poll(() => pedidos.some(({ caminho }) => caminho === caminhoListaFamiliar))
    .toBe(true);
  assert.deepEqual(rotasRicas(pedidos), []);
}

const navegador = await chromium.launch();
try {
  const resultados = [];
  const jornadas = [
    ...[390, 1440].map((largura) => [
      'busca e filtros',
      { perfil: 'profissional' },
      largura,
      pesquisa,
    ]),
    [
      'distribuição',
      { perfil: 'administrador', falharDistribuicao: true, reterDistribuicao: true },
      1440,
      resumoEtapas,
    ],
    ['404', { perfil: 'profissional', falharListaRica: 'nao_encontrado' }, 390, fallback404],
    ['503', { perfil: 'profissional', falharListaRica: 'servico_indisponivel' }, 390, falha503],
    ['rotas sem consumidor', { perfil: 'administrador' }, 1440, outrasRotas, '#home'],
    ['família', { perfil: 'familia' }, 390, familia, '#home'],
  ];
  for (const [nome, cenario, largura, roteiro, entrada] of jornadas) {
    if (somenteLista && nome === 'distribuição') continue;
    try {
      resultados.push({
        nome,
        largura,
        ...(await executar(navegador, cenario, largura, roteiro, entrada)),
      });
      console.log(nome, largura, 'completo');
    } catch (erro) {
      resultados.push({ nome, largura, falha: semId(erro.message) });
      console.error(nome, largura, semId(erro.message));
    }
  }
  writeFileSync(
    join(saida, 'rico.json'),
    `${JSON.stringify(
      {
        sha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
        node: process.version,
        chromium: navegador.version(),
        transporte: 'Vite em loopback, API interceptada com dados fictícios',
        somenteLista,
        resultados,
      },
      null,
      2,
    )}\n`,
  );
  assert.ok(
    resultados.every(({ falha }) => !falha),
    'Falha no roteiro rico.',
  );
} finally {
  await navegador.close();
  await servidor.close();
}
