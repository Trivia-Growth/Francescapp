import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { arch, availableParallelism, loadavg, platform } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { sessaoAdministrador } from '../../web/fixtures/sessao.ts';
import {
  atrasoDaResposta,
  caminhoLista,
  caso,
  compromisso,
  objetivo,
  obterResposta,
  recorte,
  sondagens,
} from './francescato-fixture.mjs';

const fluxoFixture = 'AAAAAAAAAAAAAAAAAAAAAA';
const cookieFixture = { name: `ffcm-auth-${fluxoFixture}`, value: 'sessao-ficticia' };
const caminhoSessao = '/api/sessao';
const entradasComSessao = [caminhoSessao, caminhoLista, sondagens[0]];

const [build, saida, modo] = process.argv.slice(2);
assert.ok(
  build && saida && (!modo || ['--rapida', '--agenda-falha'].includes(modo)),
  'Uso: francescato.mjs BUILD SAIDA [--rapida|--agenda-falha]',
);
mkdirSync(saida, { recursive: true });
const arquivo = join(saida, 'medicoes.jsonl');
writeFileSync(arquivo, '');

const linha = '#patients-body :is(button, a)[data-paciente-id]';
const fila = '#home-view [aria-label="Casos que precisam de atenção"] a';
const voltar = '#ficha-voltar';
const atalhos = '#home-view a[href="#carteira"]';
const plano = '[data-bloco="objetivos"] li';
const rotas = {
  home: {
    hash: '#home',
    estrutura: '#home-saudacao, #home-view h1, #home-view h2',
    acao: fila,
  },
  casos: {
    hash: '#carteira',
    estrutura: '#lista-view #list-status, #lista-view #scope-description',
    acao: linha,
  },
  ficha: {
    hash: `#paciente/${caso.id}/visao`,
    estrutura: '#ficha-view #ficha-painel',
    acao: voltar,
  },
};

const arredondar = (valor) => Math.round(valor * 10) / 10;
const semId = (caminho) => caminho.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ':id');
const assets = (tipo) => tipo !== 'api' && tipo !== 'bloqueado';
const tipoDeRecurso = (pedido, url) => {
  if (url.pathname.startsWith('/api/')) return 'api';
  return pedido.resourceType();
};

// Executado no documento antes do primeiro quadro. Seletores nomeiam regiões observáveis da
// aplicação. Um quadro disponível abaixo da dobra ainda exige rolagem, registrada à parte.
function observar({ seletores, entrada, sessao, google, fluxo }) {
  sessionStorage.setItem('modo-acesso', google ? 'google' : 'tecnica');
  sessionStorage.setItem(google ? 'fluxo-google' : 'fluxo-tecnico', fluxo);
  sessionStorage.setItem(google ? 'sessao-google' : 'sessao-tecnica', sessao);

  const deslocamentos = [];
  new PerformanceObserver((lista) => {
    for (const item of lista.getEntries()) {
      deslocamentos.push({
        instante: item.startTime,
        valor: item.value,
        entradaRecente: item.hadRecentInput,
      });
    }
  }).observe({ type: 'layout-shift', buffered: true });

  const iniciar = (alvo, inicio = performance.now()) => {
    const fase = { inicio, alvo, marcas: {} };
    window.provaFrancescato.fase = fase;
    const conferir = (agora) => {
      if (window.provaFrancescato.fase !== fase) return;
      const { estrutura, acao } = seletores[alvo];
      for (const [marco, seletor] of Object.entries({
        espera: '#revalidacao-status',
        casca: '#titulo-casca',
        estrutura,
        acao,
        ...(alvo === 'ficha' ? { objetivo: seletores.objetivo } : {}),
      })) {
        if (marco in fase.marcas) continue;
        const no = Array.from(document.querySelectorAll(seletor)).find((item) => {
          if (!item.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
            return false;
          const caixa = item.getBoundingClientRect();
          return (
            caixa.width > 1 &&
            caixa.height > 1 &&
            (marco !== 'acao' || !item.matches(':disabled, [aria-disabled="true"]'))
          );
        });
        if (!no) continue;
        const { x, y, width, height, bottom, right } = no.getBoundingClientRect();
        const noCentro = document.elementFromPoint(x + width / 2, y + height / 2);
        const naDobra = y >= 0 && x >= 0 && bottom <= innerHeight && right <= innerWidth;
        fase.marcas[marco] = {
          ms: agora - inicio,
          y: y + scrollY,
          largura: width,
          altura: height,
          naDobra,
          centroLivre: naDobra && no.contains(noCentro),
        };
      }
      requestAnimationFrame(conferir);
    };
    requestAnimationFrame(conferir);
  };
  window.provaFrancescato = { iniciar, deslocamentos };
  iniciar(entrada, 0);
}

function registrarRede(pagina, origem, cenario) {
  const rede = [];
  const pedidos = new Map();
  const semFixture = [];
  const foraDoContrato = [];
  const externos = new Set();
  let ultimaMudanca = Date.now();
  pagina.on('request', (pedido) => {
    const url = new URL(pedido.url());
    const tipo = url.origin === origem ? tipoDeRecurso(pedido, url) : 'bloqueado';
    if (tipo === 'bloqueado') externos.add(url.origin);
    const registro = {
      tipo,
      metodo: pedido.method(),
      caminho: tipo === 'bloqueado' ? '<externo>' : semId(url.pathname),
      ...(url.pathname === caminhoLista ? { recorte: recorte(url) } : {}),
      inicio: pedido.timing().startTime,
      status: null,
      estado: 'pendente',
    };
    if (registro.inicio <= 0) registro.inicio = Date.now();
    ultimaMudanca = Date.now();
    pedidos.set(pedido, registro);
    rede.push(registro);
  });
  pagina.on('response', (resposta) => {
    const registro = pedidos.get(resposta.request());
    registro.status = resposta.status();
    const { startTime, responseStart } = resposta.request().timing();
    if (startTime > 0) registro.inicio = startTime;
    registro.resposta = responseStart < 0 ? Date.now() : registro.inicio + responseStart;
    ultimaMudanca = Date.now();
  });
  pagina.on('requestfinished', async (pedido) => {
    const registro = pedidos.get(pedido);
    const { startTime, responseEnd } = pedido.timing();
    if (startTime > 0) registro.inicio = startTime;
    registro.fim = responseEnd < 0 ? Date.now() : registro.inicio + responseEnd;
    registro.estado = registro.status >= 400 ? 'erro-http' : 'concluido';
    ultimaMudanca = Date.now();
    const tamanhos = await pedido.sizes().catch(() => null);
    if (tamanhos) registro.bytes = tamanhos.responseHeadersSize + tamanhos.responseBodySize;
  });
  pagina.on('requestfailed', (pedido) => {
    const registro = pedidos.get(pedido);
    registro.fim = Date.now();
    registro.estado = pedido.failure()?.errorText === 'net::ERR_ABORTED' ? 'cancelado' : 'falhou';
    ultimaMudanca = Date.now();
  });

  const interceptar = () =>
    pagina.route('**/*', async (rota) => {
      const pedido = rota.request();
      const url = new URL(pedido.url());
      if (url.origin !== origem) return rota.abort();
      if (!url.pathname.startsWith('/api/')) return rota.continue();

      if (entradasComSessao.includes(url.pathname)) {
        const cabecalhos = await pedido.allHeaders();
        const cookies = cabecalhos.cookie?.split(';').map((item) => item.trim()) ?? [];
        const fluxoValido = cabecalhos['x-fluxo'] === fluxoFixture;
        const sessaoValida =
          url.pathname === caminhoSessao
            ? cabecalhos['x-sessao'] === undefined
            : cabecalhos['x-sessao'] === sessaoAdministrador.session_id;
        const valida =
          fluxoValido &&
          sessaoValida &&
          cookies.includes(`${cookieFixture.name}=${cookieFixture.value}`);
        pedidos.get(pedido).transporteFixtureValido = valida;
        if (!valida) {
          foraDoContrato.push(url.pathname);
          return rota.fulfill({ status: 401, json: { codigo: 'transporte_fixture_invalido' } });
        }
      }

      const resposta = obterResposta(url, pedido.method(), cenario);
      if (!resposta) semFixture.push(`${pedido.method()} ${semId(url.pathname)}`);
      const atraso = atrasoDaResposta(url, cenario);
      if (atraso) await esperar(atraso);
      try {
        await rota.fulfill({
          status: resposta?.status ?? 404,
          headers: { 'cache-control': 'no-store' },
          json: resposta?.corpo ?? { codigo: 'sem_fixture' },
        });
      } catch (erro) {
        // A resposta simulada pode vencer o cancelamento do transporte. O evento do
        // navegador continua sendo a fonte para contabilizar a chamada que falhou.
        const estado = pedidos.get(pedido).estado;
        if (estado !== 'cancelado' && estado !== 'falhou') throw erro;
      }
    });
  const estabilizar = async () => {
    const limite = Date.now() + 12000;
    // Alguns consumidores abandonam o corpo do erro assim que leem os cabeçalhos.
    // A chamada já conta e conserva status, mesmo se não houver fim de download.
    const pendentes = () =>
      rede.filter(({ estado, status }) => estado === 'pendente' && !(status >= 400));
    while (pendentes().length || Date.now() - ultimaMudanca < 250) {
      assert.ok(
        Date.now() < limite,
        `Rede da etapa não estabilizou: ${pendentes()
          .map((r) => r.caminho)
          .join(', ')}`,
      );
      await esperar(25);
    }
  };
  return { rede, externos, semFixture, foraDoContrato, interceptar, estabilizar };
}

async function medirFase(pagina, rede, nome, alvo, desde, formato) {
  await pagina.waitForFunction(() => !!window.provaFrancescato.fase.marcas.acao);
  if (alvo === 'ficha') await pagina.getByText(objetivo, { exact: false }).first().waitFor();
  await rede.estabilizar();
  const resultado = await pagina.evaluate(() => {
    const { fase, deslocamentos } = window.provaFrancescato;
    return {
      inicio: performance.timeOrigin + fase.inicio,
      marcas: fase.marcas,
      fcp:
        fase.inicio === 0
          ? performance.getEntriesByName('first-contentful-paint')[0]?.startTime
          : null,
      somaDeslocamentos: deslocamentos
        .filter((item) => item.instante >= fase.inicio && !item.entradaRecente)
        .reduce((total, item) => total + item.valor, 0),
      somaDeslocamentosComEntrada: deslocamentos
        .filter((item) => item.instante >= fase.inicio)
        .reduce((total, item) => total + item.valor, 0),
      scroll: window.scrollY,
      excessoHorizontal:
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  const { inicio, marcas, fcp, ...geometria } = resultado;
  const requisicoes = rede.rede
    .slice(desde)
    .sort((a, b) => a.inicio - b.inicio)
    .map(({ inicio: a, fim: b, resposta, estado, ...item }) => ({
      ...item,
      estado: estado === 'pendente' && item.status >= 400 ? 'erro-http-sem-fim' : estado,
      inicio: arredondar(a - inicio),
      fim: b === undefined ? null : arredondar(b - inicio),
      resposta: resposta === undefined ? null : arredondar(resposta - inicio),
    }));
  const api = requisicoes.filter(({ tipo }) => tipo === 'api');
  const recursos = requisicoes.filter(({ tipo }) => assets(tipo));
  const totais = (itens) => ({
    chamadas: itens.length,
    bytes: itens.reduce((total, item) => total + (item.bytes ?? 0), 0),
  });
  const marcos = Object.fromEntries(
    Object.entries(marcas).map(([marco, medida]) => [
      marco,
      { ...medida, ms: arredondar(medida.ms), y: arredondar(medida.y) },
    ]),
  );
  const fase = {
    etapa: nome,
    viewport: formato,
    ...geometria,
    fcp: fcp == null ? null : arredondar(fcp),
    marcos,
    api: totais(api),
    assets: totais(recursos),
    requisicoes,
  };
  return fase;
}

async function interagir(acao, alvo, formato, teclado = false) {
  await acao.evaluate((no, destino) => {
    no.addEventListener(
      'click',
      (evento) => window.provaFrancescato.iniciar(destino, evento.timeStamp),
      {
        capture: true,
        once: true,
      },
    );
  }, alvo);
  if (teclado) return acao.press('Enter');
  if (formato.width === 390) return acao.tap();
  return acao.click();
}

async function captura(pagina, nome, formato, topo = true) {
  await pagina.evaluate(() => document.fonts.ready);
  if (topo) await pagina.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await pagina.screenshot({
    path: join(saida, `${nome}-${formato.width}.jpg`),
    quality: 85,
    animations: 'disabled',
  });
}

async function executar(navegador, origem, formato, cenario, entrada, jornada) {
  const dispositivo = formato.width === 390;
  const contexto = await navegador.newContext({
    viewport: formato,
    hasTouch: dispositivo,
    isMobile: dispositivo,
    serviceWorkers: 'block',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  try {
    await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true, sameSite: 'Lax' }]);
    const pagina = await contexto.newPage();
    pagina.setDefaultTimeout(10000);
    const erros = [];
    pagina.on('pageerror', (erro) => erros.push(erro.name));
    await pagina.addInitScript(observar, {
      seletores: { ...rotas, objetivo: plano },
      entrada,
      sessao: sessaoAdministrador.session_id,
      google: !cenario.administrador,
      fluxo: fluxoFixture,
    });
    const rede = registrarRede(pagina, origem, cenario);
    await rede.interceptar();
    const fases = [];

    async function medir(nome, alvo, desde) {
      const fase = await medirFase(pagina, rede, nome, alvo, desde, formato);
      fases.push(fase);
      return fase;
    }

    await pagina.goto(origem + rotas[entrada].hash, { waitUntil: 'commit' });
    const fria = await medir(`${entrada}-fria`, entrada, 0);
    if (cenario.extra === 'sessao-lenta') {
      const sessao = fria.requisicoes.find(({ caminho }) => caminho === caminhoSessao);
      const carteiras = fria.requisicoes.filter(({ caminho }) => caminho === caminhoLista);
      assert.equal(carteiras.length, 2, 'Home adota os dois recortes sem repetir GET');
      for (const consulta of carteiras) {
        assert.ok(
          consulta.fim < sessao.resposta,
          'O GET de Carteira termina antes da sessão lenta',
        );
      }
      assert.ok(fria.marcos.acao.ms >= sessao.resposta, 'A fila espera a sessão confirmada');
    }
    if (entrada === 'home') {
      assert.equal(
        await pagina.locator(fila).count(),
        2,
        'A fila deve refletir apenas o recorte de abertas',
      );
    }
    if (cenario.extra === 'agenda-lenta' && entrada === 'casos') {
      await pagina.getByText(compromisso, { exact: true }).waitFor();
    }
    if (cenario.extra === 'agenda-falha') {
      await pagina
        .locator('#agenda-individual')
        .getByText('Não foi possível consultar a agenda.', {
          exact: false,
        })
        .waitFor();
      await pagina.locator(linha).first().waitFor();
    }
    if (cenario.extra === 'resumo-falha') {
      const erro = pagina.getByRole('button', { name: 'Tentar novamente' });
      await erro.waitFor();
      const inicio = rede.rede.length;
      cenario.extra = 'normal';
      await interagir(erro, 'home', formato);
      await pagina.locator(atalhos).waitFor();
      await medir('recuperar-resumo', 'home', inicio);
      cenario.extra = 'resumo-falha';
    }

    if (jornada) {
      if (cenario.capturar) await captura(pagina, 'home', formato);
      let inicio = rede.rede.length;
      await interagir(pagina.locator(atalhos).first(), 'casos', formato);
      await medir('casos-quente', 'casos', inicio);
      if (cenario.capturar) await captura(pagina, 'casos', formato);
      const filtro = pagina.locator('#filtro-carteira-pendencia');
      if (cenario.extra === 'retorno-com-filtro') {
        const alternarFiltros = pagina.locator('#filtros-carteira summary');
        await alternarFiltros.click();
        inicio = rede.rede.length;
        await filtro.evaluate((campo) => {
          campo.addEventListener(
            'change',
            (evento) => {
              window.provaFrancescato.iniciar('casos', evento.timeStamp);
            },
            { capture: true, once: true },
          );
        });
        await filtro.selectOption('abertas');
        await pagina.locator(linha).nth(2).waitFor({ state: 'detached' });
        const filtrada = await medir('filtrar-casos', 'casos', inicio);
        assert.equal(await pagina.locator(linha).count(), 2, 'Lista aplica o filtro de abertas');
        assert.equal(
          filtrada.requisicoes.filter(
            ({ caminho, recorte }) => caminho === caminhoLista && recorte === 'abertas',
          ).length,
          1,
          'Filtro de servidor pede exatamente um GET de abertas',
        );
        await alternarFiltros.click();
      }
      const busca = pagina.locator(':is(#busca-pacientes, .casca-busca):visible');
      const linhaAlvo = pagina.locator(`${linha}[data-paciente-id="${caso.id}"]`);
      await busca.fill('Ângela');
      await linhaAlvo.waitFor();
      assert.equal(
        await pagina.locator(linha).count(),
        1,
        'Busca local deve encontrar a pessoa fictícia',
      );
      const paginaAntes = await pagina.locator('#page-number').textContent();
      await linhaAlvo.scrollIntoViewIfNeeded();
      const scrollAntes = await pagina.evaluate(() => window.scrollY);
      const teclado = !dispositivo && cenario.amostra === 2;
      inicio = rede.rede.length;
      await interagir(linhaAlvo, 'ficha', formato, teclado);
      await medir('ficha-quente', 'ficha', inicio);
      if (cenario.capturar) await captura(pagina, 'ficha', formato);
      inicio = rede.rede.length;
      await interagir(pagina.locator(voltar), 'casos', formato, teclado);
      const retorno = await medir('retorno-quente', 'casos', inicio);
      retorno.retorno = {
        buscaPreservada: (await busca.inputValue()) === 'Ângela',
        paginaPreservada: (await pagina.locator('#page-number').textContent()) === paginaAntes,
        focoNaLinha: await linhaAlvo
          .evaluate((no) => no === document.activeElement)
          .catch(() => false),
        scrollAntes,
        diferencaScroll: retorno.scroll - scrollAntes,
        interacao: dispositivo ? 'toque' : teclado ? 'teclado' : 'mouse',
      };
      if (cenario.extra === 'retorno-com-filtro') {
        retorno.retorno.filtroPreservado = (await filtro.inputValue()) === 'abertas';
        retorno.retorno.linhasComBusca = await pagina.locator(linha).count();
      }
      if (cenario.capturar) await captura(pagina, 'retorno', formato, false);
      if (cenario.extra === 'volta-expirada') {
        if (dispositivo) await pagina.locator('#toggle-sidebar').tap();
        inicio = rede.rede.length;
        await interagir(pagina.locator('#nav-home'), 'home', formato);
        await medir('home-reaberta', 'home', inicio);
        await esperar(61000);
        inicio = rede.rede.length;
        await interagir(pagina.locator(atalhos).first(), 'casos', formato);
        await medir('casos-apos-61s', 'casos', inicio);
      }
    }

    const resultado = {
      cenario,
      fases,
      semFixture: rede.semFixture,
      foraDoContrato: rede.foraDoContrato,
      externosBloqueados: [...rede.externos],
      erros,
    };
    appendFileSync(arquivo, `${JSON.stringify(resultado)}\n`);
    assert.deepEqual(erros, [], 'Erros de execução no navegador');
    assert.deepEqual(rede.semFixture, [], 'Requisições sem fixture');
    assert.deepEqual(rede.foraDoContrato, [], 'Requisições sem o transporte esperado');
  } finally {
    await contexto.close();
  }
}

const servidor = await preview({
  root: resolve('web'),
  preview: { host: '127.0.0.1', port: 0 },
  build: { outDir: resolve(build) },
});
try {
  const endereco = servidor.httpServer.address();
  assert.ok(endereco && typeof endereco !== 'string', 'Servidor sem porta localhost');
  const origem = `http://127.0.0.1:${endereco.port}`;
  const navegador = await chromium.launch();
  try {
    writeFileSync(
      join(saida, 'ambiente.json'),
      `${JSON.stringify(
        {
          sha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
          node: process.version,
          plataforma: `${platform()} ${arch()}`,
          cpuDisponiveis: availableParallelism(),
          cargaInicial1m: arredondar(loadavg()[0]),
          chromium: navegador.version(),
          transporte: 'Vite preview em 127.0.0.1, API same-origin interceptada (fixture)',
          sessaoFixture:
            'ID restaurado em Google e técnica, cookie sintético e cabeçalhos conferidos',
          cacheHttp: 'desativado pela interceptação Playwright, sem Service Worker',
          coleta:
            'primeiro requestAnimationFrame com marco visível e conclusão de requisições pelo Chromium',
          modo: modo ?? 'matriz',
        },
        null,
        2,
      )}\n`,
    );
    const formatos = [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ];
    for (const formato of formatos) {
      if (modo === '--agenda-falha') {
        await executar(
          navegador,
          origem,
          formato,
          { atraso: 300, extra: 'agenda-falha' },
          'casos',
          false,
        );
        continue;
      }
      for (const atraso of modo ? [0] : [0, 300, 1200]) {
        for (let amostra = 1; amostra <= (modo ? 1 : 3); amostra += 1) {
          const cenario = {
            atraso,
            amostra,
            extra: 'normal',
            capturar: atraso === 0 && amostra === 1,
          };
          await executar(navegador, origem, formato, cenario, 'home', true);
          if (modo) continue;
          await executar(navegador, origem, formato, cenario, 'casos', false);
          await executar(navegador, origem, formato, cenario, 'ficha', false);
        }
        console.log(`${formato.width}px, ${atraso} ms: amostras completas`);
      }
      if (modo) continue;
      for (const [extra, entrada, administrador] of [
        ['resumo-lento', 'home', false],
        ['agenda-lenta', 'home', false],
        ['agenda-lenta', 'casos', false],
        ['sondagens-lentas', 'casos', true],
        ['sessao-lenta', 'home', false],
        ['anamnese-lenta', 'ficha', false],
        ['resumo-falha', 'home', false],
        ['agenda-falha', 'casos', false],
      ]) {
        await executar(
          navegador,
          origem,
          formato,
          { atraso: 300, extra, administrador },
          entrada,
          false,
        );
        console.log(`${formato.width}px, ${extra} em ${entrada}: completo`);
      }
      await executar(
        navegador,
        origem,
        formato,
        { atraso: 300, extra: 'retorno-com-filtro', amostra: 2 },
        'home',
        true,
      );
      console.log(`${formato.width}px, retorno com filtro de servidor: completo`);
    }
    if (!modo)
      await Promise.all(
        formatos.map((formato) =>
          executar(
            navegador,
            origem,
            formato,
            { atraso: 300, extra: 'volta-expirada' },
            'home',
            true,
          ),
        ),
      );
  } finally {
    await navegador.close();
  }
} finally {
  await servidor.close();
}
