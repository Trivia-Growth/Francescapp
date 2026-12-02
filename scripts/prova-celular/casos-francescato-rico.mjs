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
  build &&
    saida &&
    (!recorte ||
      [
        '--so-lista',
        '--modulo-404',
        '--painel',
        '--r4',
        '--acao-indisponivel',
        '--foco-on',
        '--foco-off',
        '--catalogo',
        '--catalogo-historico',
        '--catalogo-off',
      ].includes(recorte)),
  'Uso: casos-francescato-rico.mjs BUILD_ON SAIDA [--so-lista|--modulo-404|--painel|--r4|--acao-indisponivel|--foco-on|--foco-off|--catalogo|--catalogo-historico|--catalogo-off]',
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
  const alturas = { 320: 740, 390: 844, 1440: 900, 1586: 992 };
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: alturas[largura] },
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
  const releitura = cenario.focoNaReleitura ? Promise.withResolvers() : undefined;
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
      if (
        cenario.falharModulo &&
        url.pathname.startsWith('/assets/lista-pacientes-') &&
        url.pathname.endsWith('.js')
      ) {
        cenario.falharModulo = false;
        pedidos.push({ caminho: url.pathname, metodo: 'GET', status: 404 });
        return rota.fulfill({ status: 404 });
      }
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
      if (
        releitura &&
        cenario.aguardarReleitura &&
        [caminhoLista, rotaListaRica].includes(caminho)
      ) {
        await releitura.promise;
        for (const item of resposta.corpo.dados.itens) {
          if (item.id === caso.id) item.sinal = { estado: 'em_dia', motivos: ['Revisão em dia.'] };
        }
      }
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
    const foto = (nome, alvo = pagina) =>
      alvo.screenshot({
        path: join(saida, `${nome}-${largura}.jpg`),
        quality: 85,
      });
    const marcos = await roteiro({
      cenario,
      pagina,
      area,
      linhas,
      ir,
      foto,
      pedidos,
      consultas,
      distribuicao,
      releitura,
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
    return { pedidos, trustedTypes, marcos, ...(scriptsFrios ? { scriptsFrios } : {}) };
  } finally {
    distribuicao?.resolve();
    releitura?.resolve();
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
  assert.ok(
    await pagina.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  );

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
  await pagina.locator('#ficha-voltar').press('Enter');
  await expect(linhas.first()).toBeFocused();
  await expect(campo).toHaveValue(termoForaDaPrimeiraPagina);
  await campo.fill('Pessoa fictícia ausente');
  await campo.press('Enter');
  await expect(area.getByText('Nenhuma pessoa nesta página para a busca aplicada.')).toBeVisible();
  await expect(linhas).toHaveCount(0);
}

async function acaoIndisponivel({ pagina, area, linhas, foto, marcarScriptsFrios }) {
  await expect(linhas).toHaveCount(20);
  const tabela = area.getByRole('table', { name: 'Pessoas em acompanhamento' });
  const celulas = tabela.locator('tbody td').filter({
    has: pagina.locator('.francescato-coluna-movel').filter({ hasText: /^Próxima ação$/ }),
  });
  await expect(celulas).toHaveCount(20);
  await expect(celulas.nth(0).locator('.francescato-caso-datado time')).toHaveCount(1);
  await expect(celulas.nth(1)).toContainText('Sem ação prevista');
  await expect(celulas.nth(2)).toContainText('Indisponível');
  await expect(celulas.nth(3)).toContainText('Não foi possível confirmar');
  await expect(celulas.nth(3)).not.toContainText('Sem ação prevista');
  await expect(celulas.nth(3).locator('.francescato-caso-datado time')).toHaveCount(0);
  marcarScriptsFrios();
  await foto('acao-indisponivel', tabela.locator('tbody tr').nth(3));
}

async function focoSemAtalho({ cenario, pagina, area, linhas, pedidos, foto, releitura }) {
  const rota = cenario.modoRico ? rotaListaRica : caminhoLista;
  await expect(linhas.first()).toBeVisible();
  const linha = linhas.and(area.locator(`[data-paciente-id="${caso.id}"]`));
  const atalho = area.locator(
    `.francescato-casos tbody [data-pendencias-paciente-id="${caso.id}"]`,
  );
  await expect(atalho).toBeVisible();
  const primeiroY = (await linha.boundingBox()).y;
  await atalho.press('Enter');
  await expect(pagina.locator('#ficha-view')).toBeVisible();
  const anteriores = pedidos.filter(({ caminho }) => caminho === rota).length;
  cenario.aguardarReleitura = true;
  await pagina.locator('#ficha-voltar').press('Enter');
  await expect(atalho).toBeFocused();
  await expect
    .poll(() => pedidos.filter(({ caminho }) => caminho === rota).length)
    .toBe(anteriores + 1);
  const rolouAntes = await pagina.evaluate(() => scrollY);
  releitura.resolve();
  await expect(atalho).toHaveCount(0);
  await expect(linha).toBeFocused();
  const rolouDepois = await pagina.evaluate(() => scrollY);
  assert.equal(rolouDepois, rolouAntes);
  await foto('foco-sem-atalho');
  return { primeiroY, rolouAntes, rolouDepois, focoFinal: 'Abrir ficha' };
}

async function resumoEtapas({
  area,
  pagina,
  linhas,
  distribuicao,
  pedidos,
  foto,
  marcarScriptsFrios,
}) {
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
  await foto('distribuicao-espera', painel);
  distribuicao.resolve();
  const repetir = painel.getByRole('button', { name: 'Tentar novamente' });
  await expect(repetir).toBeVisible();
  await expect(linhas).toHaveCount(20);
  await foto('distribuicao-erro', painel);
  const inicio = pedidos.length;
  await repetir.click();
  await expect(repetir).toBeHidden();
  await expect(painel.getByText('26', { exact: true })).toBeVisible();
  assert.deepEqual(
    rotasRicas(pedidos.slice(inicio)).map(({ caminho, status }) => [caminho, status]),
    [[rotaDistribuicao, 200]],
  );
  marcarScriptsFrios();
  let layout;
  if (recorte === '--r4') {
    await pagina.evaluate(() => window.scrollTo(0, 0));
    const principal = await area.locator('.francescato-casos-principal').boundingBox();
    const apoio = await area.locator('.francescato-casos-apoio').boundingBox();
    const distrib = await painel.boundingBox();
    assert.ok(principal && apoio && distrib);
    assert.ok(apoio.x >= principal.x + principal.width - 1, 'Apoio precisa ficar à direita.');
    const viewport = pagina.viewportSize();
    const fracaoPrincipal = principal.width / (principal.width + apoio.width);
    assert.ok(
      Math.abs(fracaoPrincipal - 0.71) < 0.015,
      'A grade deve acompanhar a proporção de R4.',
    );
    assert.ok(
      distrib.y >= 0 && distrib.y + distrib.height <= viewport.height,
      'O painel deve aparecer inteiro na primeira dobra.',
    );
    const primeira = await linhas.first().boundingBox();
    assert.ok(primeira && primeira.y < viewport.height);
    layout = { viewport, principal, apoio, distribuicao: distrib, fracaoPrincipal, primeira };
    await foto('administrador-r4');
  }
  await foto('distribuicao-pronta', painel);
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
  return layout;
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

async function distribuicaoOculta({ area, linhas, pedidos }, status) {
  await expect(linhas).toHaveCount(20);
  await expect
    .poll(() => pedidos.find(({ caminho }) => caminho === rotaDistribuicao)?.status)
    .toBe(status);
  await expect(area.getByRole('region', { name: /Distribuição por etapa/i })).toHaveCount(0);
  await expect(buscaRica(area)).toBeVisible();
  await expect(linhas.first()).toBeEnabled();
  assert.equal(pedidos.filter(({ caminho }) => caminho === caminhoLista).length, 0);
}

async function recusaLista({ area, pagina, linhas, pedidos, cenario, ir }, status) {
  await expect(linhas).toHaveCount(20);
  await ir('#regras');
  await expect(area).toBeHidden();
  cenario.falharListaRica = status === 401 ? 'nao_autenticado' : 'sem_permissao';
  await ir('#carteira');
  await expect.poll(() => rotasRicas(pedidos).at(-1)?.status).toBe(status);
  if (status === 401) {
    await expect(pagina.locator('#login-view')).toBeVisible();
    await expect(area).toBeHidden();
  } else {
    await expect(erroLista(area)).toBeVisible();
    await expect(linhas).toHaveCount(0);
    await expect(area.getByText(/^Nenhuma pessoa nesta página/)).toBeHidden();
    await area.locator('[data-acao="tentar-carteira"]').click();
    await expect(linhas).toHaveCount(20);
    assert.equal(rotasRicas(pedidos).at(-1).status, 200);
  }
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

async function medirCatalogo({ area, pagina, linhas, pedidos }, { inicial, modoRico }) {
  await expect(linhas).toHaveCount(modoRico ? 20 : 5);
  await pagina.waitForLoadState('networkidle');
  const catalogo = (pedido) => pedido.caminho === '/api/admin/concessoes-equipe';
  const resumo = (pedidos) => ({
    get: pedidos.filter(({ metodo }) => metodo === 'GET').length,
    post: pedidos.filter(({ metodo }) => metodo === 'POST').length,
    catalogo: pedidos.filter(catalogo).length,
  });
  const entrada = resumo(pedidos);
  assert.equal(entrada.catalogo, inicial);
  assert.equal(entrada.post, modoRico ? 1 : 0);
  const inicio = pedidos.length;
  await area.locator('summary:visible').click();
  const responsavel = area.getByLabel('Responsável', { exact: true });
  await expect(responsavel.locator('option').filter({ hasText: /Ana Ficticia/ })).toHaveCount(1);
  await pagina.waitForLoadState('networkidle');
  const abrirFiltro = resumo(pedidos.slice(inicio));
  assert.deepEqual(abrirFiltro, { get: 1 - inicial, post: 0, catalogo: 1 - inicial });
  return { entrada, abrirFiltro };
}

async function modulo404({ area, linhas, pedidos, foto }) {
  await expect(area.getByRole('alert')).toHaveText('Não foi possível abrir Casos.');
  await expect(linhas).toHaveCount(0);
  assert.equal(
    pedidos.filter(
      ({ caminho, status }) => caminho.startsWith('/assets/lista-pacientes-') && status === 404,
    ).length,
    1,
  );
  await foto('modulo-404');
  await area.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(linhas).toHaveCount(20);
  await expect(buscaRica(area)).toBeVisible();
}

async function familia({ pagina, pedidos, foto }) {
  await expect(pagina.locator('#ficha-view')).toBeVisible();
  await expect
    .poll(() => pedidos.some(({ caminho }) => caminho === caminhoListaFamiliar))
    .toBe(true);
  await foto('familia-sem-painel');
  assert.deepEqual(rotasRicas(pedidos), []);
}

const navegador = await chromium.launch();
try {
  const resultados = [];
  const jornadas = [
    ...[320, 390, 1440].map((largura) => [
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
    [
      'foco sem atalho',
      { perfil: 'profissional', focoNaReleitura: true, modoRico: true },
      390,
      focoSemAtalho,
    ],
    ['404', { perfil: 'profissional', falharListaRica: 'nao_encontrado' }, 390, fallback404],
    ['503', { perfil: 'profissional', falharListaRica: 'servico_indisponivel' }, 390, falha503],
    ['rotas sem consumidor', { perfil: 'administrador' }, 1440, outrasRotas, '#home'],
    ['família', { perfil: 'familia' }, 390, familia, '#home'],
  ];
  if (!somenteLista) {
    jornadas.push(['módulo 404', { perfil: 'profissional', falharModulo: true }, 390, modulo404]);
    for (const [status, codigo] of [
      [403, 'sem_permissao'],
      [404, 'nao_encontrado'],
    ])
      jornadas.push([
        `distribuição ${status}`,
        { perfil: 'administrador', falharDistribuicao: codigo },
        1440,
        (ctx) => distribuicaoOculta(ctx, status),
      ]);
    for (const status of [401, 403])
      jornadas.push([
        `lista ${status}`,
        { perfil: 'profissional' },
        390,
        (ctx) => recusaLista(ctx, status),
      ]);
  }
  const casosCatalogo = [
    [
      'catálogo com projeção completa',
      { perfil: 'administrador', catalogoCompleto: true },
      1440,
      (ctx) =>
        medirCatalogo(ctx, { inicial: recorte === '--catalogo-historico' ? 1 : 0, modoRico: true }),
    ],
    [
      'catálogo com nome ausente',
      { perfil: 'administrador' },
      1440,
      (ctx) => medirCatalogo(ctx, { inicial: 1, modoRico: true }),
    ],
  ];
  const distribuicoesR4 = [1440, 1586].map((largura) => [
    'distribuição',
    { perfil: 'administrador', falharDistribuicao: true, reterDistribuicao: true },
    largura,
    resumoEtapas,
  ]);
  const acoesIndisponiveis = [390, 1440].map((largura) => [
    'próxima ação indisponível',
    { perfil: 'profissional', acaoIndisponivel: true },
    largura,
    acaoIndisponivel,
  ]);
  const selecionadas =
    recorte === '--catalogo-off'
      ? [
          [
            'catálogo OFF',
            { perfil: 'administrador' },
            1440,
            (ctx) => medirCatalogo(ctx, { inicial: 1, modoRico: false }),
          ],
        ]
      : recorte === '--catalogo-historico'
        ? casosCatalogo.slice(0, 1)
        : recorte === '--catalogo'
          ? casosCatalogo
          : recorte === '--r4'
            ? distribuicoesR4
            : ['--foco-on', '--foco-off'].includes(recorte)
              ? [
                  [
                    'foco sem atalho',
                    {
                      perfil: 'profissional',
                      focoNaReleitura: true,
                      modoRico: recorte === '--foco-on',
                    },
                    390,
                    focoSemAtalho,
                  ],
                ]
              : recorte === '--acao-indisponivel'
                ? [...acoesIndisponiveis, jornadas.find(([nome]) => nome === 'distribuição')]
                : jornadas;
  for (const [nome, cenario, largura, roteiro, entrada] of selecionadas) {
    if (somenteLista && nome === 'distribuição') continue;
    if (recorte === '--modulo-404' && nome !== 'módulo 404') continue;
    if (['--painel', '--r4'].includes(recorte) && nome !== 'distribuição') continue;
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
