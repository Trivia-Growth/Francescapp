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
  caminhoAgenda,
  caminhoLista,
  caso,
  casoNegado,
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

const [build, saida, modo, cenarioSelecionado] = process.argv.slice(2);
const interacoes = [
  'agenda-lenta-acao',
  'clique-em-voo',
  'preleitura-abandonada',
  'revogacao-em-voo',
  'retorno-paginado',
  'acesso-negado',
  'zoom-200',
];
assert.ok(
  build &&
    saida &&
    (!modo || ['--rapida', '--agenda-falha', '--interacoes'].includes(modo)) &&
    (!cenarioSelecionado || (modo === '--interacoes' && interacoes.includes(cenarioSelecionado))),
  'Uso: francescato.mjs BUILD SAIDA [--rapida|--agenda-falha|--interacoes [CENARIO]]',
);
mkdirSync(saida, { recursive: true });
const arquivo = join(saida, 'medicoes.jsonl');
writeFileSync(arquivo, '');

const linha =
  '#lista-view :is(#patients-body, .francescato-casos) :is(button, a)[data-paciente-id]';
const fila =
  '#home-view :is([aria-label="Casos que precisam de atenção"], .francescato-home-fila) a[href^="#paciente/"]';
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
    estrutura: '#lista-view :is(#list-status, #scope-description, [data-titulo-carteira])',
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
  const ponteirosCarteira = [];
  for (const tipo of [
    'pointerover',
    'pointerdown',
    'pointerout',
    'pointercancel',
    'touchstart',
    'focusin',
    'focusout',
    'click',
  ]) {
    document.addEventListener(
      tipo,
      (evento) => {
        if (evento.target.closest?.('a[href="#carteira"]')?.closest('#home-view'))
          ponteirosCarteira.push({ tipo, ponteiro: evento.pointerType ?? null });
      },
      true,
    );
  }
  window.provaFrancescato = { iniciar, deslocamentos, ponteirosCarteira };
  iniciar(entrada, 0);
}

function registrarRede(pagina, origem, cenario) {
  const rede = [];
  const pedidos = new Map();
  const semFixture = [];
  const foraDoContrato = [];
  const externos = new Set();
  let ultimaMudanca = Date.now();
  let ordemGeral = 0;
  const geralRetido = Promise.withResolvers();
  const agendaRetida = Promise.withResolvers();
  pagina.on('request', (pedido) => {
    const url = new URL(pedido.url());
    const tipo = url.origin === origem ? tipoDeRecurso(pedido, url) : 'bloqueado';
    if (tipo === 'bloqueado') externos.add(url.origin);
    const registro = {
      tipo,
      metodo: pedido.method(),
      caminho: tipo === 'bloqueado' ? '<externo>' : semId(url.pathname),
      ...(url.pathname === caminhoLista
        ? { recorte: recorte(url), comCursor: url.searchParams.has('cursor') }
        : {}),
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

      const geral = url.pathname === caminhoLista && recorte(url) === 'geral';
      const ordemDoPedido = geral ? ++ordemGeral : 0;
      const resposta = obterResposta(url, pedido.method(), {
        ...cenario,
        ordemGeral: ordemDoPedido,
      });
      if (!resposta) semFixture.push(`${pedido.method()} ${semId(url.pathname)}`);
      const atraso = atrasoDaResposta(url, cenario);
      if (atraso) await esperar(atraso);
      if (
        geral &&
        ((['clique-em-voo', 'revogacao-em-voo'].includes(cenario.extra) && ordemDoPedido === 1) ||
          (cenario.extra === 'preleitura-abandonada' && ordemDoPedido === 2))
      )
        await geralRetido.promise;
      if (cenario.extra === 'agenda-lenta-acao' && url.pathname === caminhoAgenda)
        await agendaRetida.promise;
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
  return {
    rede,
    externos,
    semFixture,
    foraDoContrato,
    interceptar,
    estabilizar,
    geralRetido,
    agendaRetida,
  };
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

async function esperarEstado(predicado, descricao) {
  const limite = Date.now() + 5000;
  while (!predicado()) {
    assert.ok(Date.now() < limite, descricao);
    await esperar(25);
  }
}

async function medirInteracao(pagina, rede, cenario, formato, medir) {
  const gerais = () =>
    rede.rede.filter((item) => item.caminho === caminhoLista && item.recorte === 'geral');
  const atalho = pagina.locator(atalhos).first();
  await pagina.locator(fila).first().waitFor();
  if (cenario.extra === 'preleitura-abandonada') {
    await pagina.getByRole('button', { name: 'Tentar novamente' }).waitFor();
    const pedido = pagina.waitForRequest(
      (pedido) => new URL(pedido.url()).pathname === caminhoLista,
    );
    await atalho.focus();
    await pedido;
    const abandonado = gerais()[1];
    assert.equal(abandonado?.estado, 'pendente', 'A intenção abriu uma leitura em voo');
    await pagina.locator('#home-saudacao').focus();
    await esperarEstado(
      () => abandonado.estado === 'cancelado',
      'Transporte da intenção abandonada',
    );
    rede.geralRetido.resolve();
    const desde = rede.rede.length;
    await interagir(atalho, 'casos', formato);
    const abertura = await medir('após-intenção-abandonada', 'casos', desde);
    abertura.intencao = { estado: abandonado.estado, leiturasGerais: gerais().length };
    return {
      chamadosGerais: gerais().map(({ estado, status }) => ({ estado, status })),
      ponteiros: await pagina.evaluate(() => window.provaFrancescato.ponteirosCarteira),
    };
  }

  assert.equal(gerais().length, 1, 'A Home abriu uma leitura geral');
  assert.equal(gerais()[0].estado, 'pendente', 'O GET geral ainda está em voo');
  if (cenario.extra === 'clique-em-voo') {
    await interagir(atalho, 'casos', formato);
    await pagina.waitForURL('**/#carteira');
    assert.equal(gerais()[0].estado, 'pendente', 'O acionamento adotou a leitura ainda em voo');
    rede.geralRetido.resolve();
    const abertura = await medir('casos-adota-leitura-em-voo', 'casos', 0);
    abertura.intencao = {
      leiturasGerais: gerais().length,
      ponteiros: await pagina.evaluate(() => window.provaFrancescato.ponteirosCarteira),
    };
    assert.equal(gerais().length, 1, 'Casos não repete o GET geral');
    if (formato.width === 390) {
      const { ponteiros } = abertura.intencao;
      assert.ok(
        ponteiros.some(({ tipo, ponteiro }) => tipo === 'pointerdown' && ponteiro === 'touch'),
      );
      assert.ok(
        ponteiros.every(({ ponteiro }) => ponteiro === null || ponteiro === 'touch'),
        'Toque sem hover de mouse',
      );
    }
    return abertura.intencao;
  }

  // Mantemos uma resposta antiga disponível no transporte até a confirmação 401.
  // O evento de retorno à aba exercita o mesmo handler que o navegador despacha.
  cenario.sessaoRevogada = true;
  await pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await pagina.locator('#login-view').waitFor();
  rede.geralRetido.resolve();
  await rede.estabilizar();
  assert.equal(await pagina.locator('#home-view .francescato-home').count(), 0);
  assert.equal(await pagina.locator(`${linha}:visible`).count(), 0);
  assert.equal(await pagina.locator('#patients-view').isVisible(), false);
  const revalidacao = rede.rede.filter(({ caminho }) => caminho === caminhoSessao);
  assert.deepEqual(
    revalidacao.map(({ status }) => status),
    [200, 401],
  );
  return { sessao: [200, 401], leituraAnterior: gerais()[0].estado, conteudoRetirado: true };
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

    const negada = cenario.extra === 'acesso-negado';
    const hash = negada ? `#paciente/${casoNegado}/visao` : rotas[entrada].hash;
    await pagina.goto(origem + hash, { waitUntil: 'commit' });
    let controle;
    if (negada) {
      await pagina.waitForURL('**/#carteira');
      await pagina.locator(linha).first().waitFor();
      await rede.estabilizar();
      assert.equal(await pagina.locator('#ficha-view').isVisible(), false);
      assert.equal(await pagina.getByText(objetivo, { exact: false }).count(), 0);
      assert.equal(rede.rede.filter(({ status }) => status === 403).length, 1);
      await pagina
        .locator('#workspace-feedback')
        .getByText(/Operação não permitida/)
        .waitFor();
      controle = { leituraDireta: 403, fichaOculta: true };
      await captura(pagina, 'acesso-negado', formato);
    } else if (cenario.extra === 'agenda-lenta-acao') {
      const consulta = () => rede.rede.find(({ caminho }) => caminho === caminhoAgenda);
      try {
        await esperarEstado(() => consulta() !== undefined, 'A agenda elegível iniciou leitura');
        const agendaAntesDoClique = consulta().estado;
        assert.equal(agendaAntesDoClique, 'pendente');
        await interagir(pagina.locator(linha).first(), 'ficha', formato);
        await pagina.locator(voltar).waitFor();
        controle = { fichaAberta: true, agendaAntesDoClique, agendaAoAbrir: consulta().estado };
        assert.equal(consulta().status, null, 'A ficha abre antes da resposta de agenda');
      } finally {
        rede.agendaRetida.resolve();
      }
      await medir('ficha-com-agenda-pendente', 'ficha', 0);
    } else if (
      ['clique-em-voo', 'preleitura-abandonada', 'revogacao-em-voo'].includes(cenario.extra)
    ) {
      try {
        controle = await medirInteracao(pagina, rede, cenario, formato, medir);
        if (cenario.extra === 'revogacao-em-voo') await captura(pagina, 'revogacao', formato);
      } finally {
        rede.geralRetido.resolve();
      }
    } else {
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
          cenario.extra === 'retorno-paginado' ? 1 : 2,
          'A fila deve refletir apenas o recorte de abertas',
        );
      }
      if (cenario.extra === 'agenda-lenta' && entrada === 'casos') {
        await pagina.getByText(compromisso, { exact: true }).waitFor();
      }
      if (cenario.extra === 'agenda-lenta') {
        const agenda = fria.requisicoes.find(({ caminho }) => caminho === caminhoAgenda);
        fria.agenda = {
          resposta: agenda?.resposta ?? null,
          acaoAntesDaResposta: agenda?.resposta != null && fria.marcos.acao.ms < agenda.resposta,
          acaoNaDobra: fria.marcos.acao.centroLivre,
        };
      }
      if (cenario.extra === 'agenda-falha') {
        await pagina
          .locator(':is(#agenda-individual, .francescato-agenda):visible')
          .getByText(/Não foi possível consultar a agenda\.|A agenda está indisponível\./)
          .waitFor();
        await pagina.locator(linha).first().waitFor();
      }
      if (cenario.extra === 'resumo-falha') {
        const erro = pagina.getByRole('button', { name: 'Tentar novamente' });
        await erro.waitFor();
        const inicio = rede.rede.length;
        cenario.extra = 'normal';
        await interagir(erro, 'home', formato);
        await pagina.locator(atalhos).first().waitFor();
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
        const paginado = cenario.extra === 'retorno-paginado';
        if (cenario.extra === 'retorno-com-filtro' || paginado) {
          const alternarFiltros = pagina.locator('#lista-view summary:visible');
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
          assert.equal(
            await pagina.locator(linha).count(),
            paginado ? 1 : 2,
            'Lista aplica o filtro de abertas',
          );
          assert.equal(
            filtrada.requisicoes.filter(
              ({ caminho, recorte }) => caminho === caminhoLista && recorte === 'abertas',
            ).length,
            1,
            'Filtro de servidor pede exatamente um GET de abertas',
          );
          await alternarFiltros.click();
        }
        const editorial = await pagina.locator('[data-titulo-carteira]').isVisible();
        const busca = pagina.locator(
          editorial ? '#busca-carteira' : ':is(#busca-pacientes, .casca-busca):visible',
        );
        const numeroPagina = pagina.locator(
          editorial ? '.francescato-casos-paginacao > span' : '#page-number',
        );
        const linhaAlvo = pagina.locator(`${linha}[data-paciente-id="${caso.id}"]`);
        if (paginado) {
          inicio = rede.rede.length;
          await interagir(
            pagina.getByRole('button', { name: 'Próxima', exact: true }),
            'casos',
            formato,
          );
          await linhaAlvo.waitFor();
          const segunda = await medir('segunda-pagina', 'casos', inicio);
          assert.equal(
            segunda.requisicoes.filter(
              ({ caminho, comCursor, recorte }) =>
                caminho === caminhoLista && comCursor && recorte === 'abertas',
            ).length,
            1,
          );
        }
        await busca.fill('Ângela');
        await linhaAlvo.waitFor();
        assert.equal(
          await pagina.locator(linha).count(),
          paginado ? 21 : 1,
          'Busca local deve encontrar a pessoa fictícia',
        );
        const lerNumeroPagina = async () =>
          (await numeroPagina.count()) ? numeroPagina.textContent() : null;
        const paginaAntes = await lerNumeroPagina();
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
          paginaPreservada: (await lerNumeroPagina()) === paginaAntes,
          focoNaLinha: await linhaAlvo
            .evaluate((no) => no === document.activeElement)
            .catch(() => false),
          scrollAntes,
          diferencaScroll: retorno.scroll - scrollAntes,
          interacao: dispositivo ? 'toque' : teclado ? 'teclado' : 'mouse',
        };
        if (cenario.extra === 'retorno-com-filtro' || paginado) {
          retorno.retorno.filtroPreservado = (await filtro.inputValue()) === 'abertas';
          retorno.retorno.linhasComBusca = await pagina.locator(linha).count();
        }
        if (paginado) {
          await captura(pagina, 'retorno-paginado', formato, false);
          controle = { paginaAntes, ...retorno.retorno };
        }
        if (cenario.capturar) await captura(pagina, 'retorno', formato, false);
        if (cenario.extra === 'volta-expirada') {
          if (dispositivo && !editorial) await pagina.locator('#toggle-sidebar').tap();
          inicio = rede.rede.length;
          await interagir(pagina.locator('a[href="#home"]:visible').first(), 'home', formato);
          await medir('home-reaberta', 'home', inicio);
          await esperar(61000);
          inicio = rede.rede.length;
          await interagir(pagina.locator(atalhos).first(), 'casos', formato);
          await medir('casos-apos-61s', 'casos', inicio);
        }
      }
      if (cenario.extra === 'zoom-200') {
        await pagina.evaluate(() => document.fonts.ready);
        controle = await pagina.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          larguraDocumento: document.documentElement.scrollWidth,
          zoomEquivalente: 200,
        }));
        await captura(pagina, 'casos-zoom-equivalente', formato);
      }
    }

    const resultado = {
      cenario,
      viewport: formato,
      fases,
      ...(controle ? { controle } : {}),
      ...(fases.length === 0
        ? {
            api: rede.rede
              .filter(({ tipo }) => tipo === 'api')
              .map(({ caminho, metodo, status, estado }) => ({ caminho, metodo, status, estado })),
          }
        : {}),
      semFixture: rede.semFixture,
      foraDoContrato: rede.foraDoContrato,
      externosBloqueados: [...rede.externos],
      erros,
    };
    appendFileSync(arquivo, `${JSON.stringify(resultado)}\n`);
    assert.deepEqual(erros, [], 'Erros de execução no navegador');
    assert.deepEqual(rede.semFixture, [], 'Requisições sem fixture');
    assert.deepEqual(rede.foraDoContrato, [], 'Requisições sem o transporte esperado');
    if (cenario.extra === 'preleitura-abandonada')
      assert.equal(controle.chamadosGerais.length, 3, 'A rota usa uma nova leitura após abandono');
    if (cenario.extra === 'retorno-paginado') {
      assert.equal(controle.paginaAntes, 'Página 2');
      assert.ok(controle.buscaPreservada && controle.paginaPreservada && controle.filtroPreservado);
      assert.ok(
        controle.focoNaLinha && controle.scrollAntes > 0 && Math.abs(controle.diferencaScroll) <= 1,
      );
    }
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
    const falhas = [];
    const verificar = async (formato, extra, entrada, jornada = false) => {
      if (cenarioSelecionado && cenarioSelecionado !== extra) return;
      try {
        await executar(
          navegador,
          origem,
          formato,
          { atraso: 300, extra, administrador: extra === 'acesso-negado' },
          entrada,
          jornada,
        );
        console.log(`${formato.width}px, ${extra}: completo`);
      } catch (erro) {
        falhas.push(`${formato.width}px ${extra}`);
        console.error(`${formato.width}px, ${extra}: ${semId(erro.message)}`);
        appendFileSync(
          arquivo,
          `${JSON.stringify({ cenario: { extra }, viewport: formato, falha: semId(erro.message) })}\n`,
        );
      }
    };
    for (const formato of formatos) {
      if (modo === '--interacoes') {
        await verificar(formato, 'agenda-lenta-acao', 'casos');
        for (const extra of ['clique-em-voo', 'preleitura-abandonada', 'revogacao-em-voo'])
          await verificar(formato, extra, 'home');
        await verificar(formato, 'retorno-paginado', 'home', true);
        await verificar(formato, 'acesso-negado', 'ficha');
        continue;
      }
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
    if (modo === '--interacoes') {
      // Equivalência geométrica de zoom do desktop (1440 × 900 a 200%).
      await verificar({ width: 720, height: 450 }, 'zoom-200', 'casos');
      assert.deepEqual(falhas, [], 'Cenários de interação com falha');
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
