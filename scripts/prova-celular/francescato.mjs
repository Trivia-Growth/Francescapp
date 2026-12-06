import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { arch, availableParallelism, loadavg, platform } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import {
  acessoFixture,
  atrasoDaResposta,
  caminhoAgenda,
  caminhoLista,
  caminhoListaFamiliar,
  caminhoResumo,
  caminhoSessao,
  caminhoSessaoFamiliar,
  caminhoVinculo,
  caso,
  casoForaDaPagina,
  casoNegado,
  compromisso,
  cookieFixture,
  exigeTransporteFixture,
  fluxoFixture,
  objetivo,
  recorte,
  transporteFixtureValido,
} from './francescato-fixture.mjs';
import { id } from '../../web/fixtures/comum.ts';
import { iniciarDetalhe, responderDetalhe } from './detalhe-francescato-fixture.mjs';

const [build, saida, modo, cenarioSelecionado] = process.argv.slice(2);
const interacoesDoVinculo = [
  'vinculo-fora-da-pagina',
  'vinculo-revogado',
  'vinculo-sessao-expirada',
];
const interacoes = [
  'agenda-lenta-acao',
  'clique-em-voo',
  'preleitura-abandonada',
  'revogacao-em-voo',
  ...interacoesDoVinculo,
  'retorno-paginado',
  'retorno-atencao',
  'acesso-negado',
  'familia-sem-vinculo',
  'casos-administrador',
  'resumo-lento',
  'resumo-falha',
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
const vinculoForaDaPagina = semId(caminhoVinculo(casoForaDaPagina.id));
const planoDoCaso = `${caminhoLista}/${casoForaDaPagina.id}/plano`;
const rotas = {
  home: {
    hash: '#home',
    estrutura: '#home-saudacao, #home-view h1, #home-view h2',
    acao: fila,
    resumo: '#home-view .francescato-resumo dd strong',
  },
  // Central da Administradora (J3): a primeira ação é abrir os casos.
  central: {
    hash: '#home',
    estrutura: '#home-saudacao',
    acao: '#home-view a[href="#carteira"]',
  },
  casos: {
    hash: '#carteira',
    estrutura: '#lista-view :is(#list-status, #scope-description, [data-titulo-carteira])',
    acao: linha,
    resumo: '#lista-view .francescato-resumo dd strong',
  },
  ficha: {
    hash: `#paciente/${caso.id}/visao`,
    estrutura: '#ficha-view #ficha-painel',
    acao: voltar,
  },
  familia: {
    hash: '#home',
    estrutura: '#ficha-view #ficha-painel',
    acao: '#ficha-painel dl',
  },
  familiaSemVinculo: {
    hash: '#home',
    estrutura: '#scope-description',
    acao: '#casca-orientacao-familiar p',
  },
};

/* Leituras auxiliares que a casca e as telas fazem desde o #181 (Detalhe), o J9 (revisão do
 * plano), o J4a (Meus casos), o J11 (relatório mensal) e o J13 (tour): respostas mínimas e
 * válidas, para que a asserção "Requisições sem fixture" continue pegando leitura nova de
 * verdade. Cada uma tem prova própria (`estados-restantes.mjs`, `*-conectad*.ts`). */
function respostaAuxiliar(caminho, metodo, perfil) {
  if (metodo !== 'GET') return undefined;
  const sucesso = (dados) => ({ status: 200, corpo: { dados, request_id: id(99, 7) } });
  if (caminho === '/api/tour')
    return sucesso({
      ativo: false,
      tour:
        perfil === 'familia'
          ? 'familia'
          : perfil === 'administrador'
            ? 'administrador'
            : 'case_manager',
      estado: null,
    });
  if (perfil === 'familia') return undefined;
  if (/^\/api\/pacientes\/[\da-f-]{36}\/retrato-equipe$/.test(caminho))
    return sucesso({ foto: null });
  if (/^\/api\/pacientes\/[\da-f-]{36}\/previa-relatos$/.test(caminho)) return sucesso([]);
  if (caminho === '/api/revisoes-plano/lembretes') return sucesso([]);
  if (caminho === '/api/relatorios-mensais/lembretes') return sucesso([]);
  if (caminho === '/api/meus-casos')
    return sucesso({ motivos_disponiveis: false, revisao_disponivel: false, casos: [] });
  // Central da Administradora (J3): prova própria em `central-atencao-conectada.ts`.
  if (caminho === '/api/operacao/atencao')
    return sucesso({ dias_sem_registro: 7, total: 0, proximo_cursor: null, casos: [] });
  if (caminho === '/api/operacao/indicadores')
    return sucesso({
      data: '2026-12-05',
      casos: { total: 0, por_situacao: {}, sem_situacao: 0, por_etapa: null },
      turnos: { previstos_hoje: 0, em_andamento: 0, encerrados_hoje: 0, nao_encerrados: 0 },
      familia: { aguardando: 0, mais_antigo: null, respondidos_30d: 0, mediana_dias_30d: null },
    });
  return undefined;
}

/* Blocos da Visão (#181) que a fixture do Detalhe só responde para `caso`. Para outro caso
 * autorizado (a segunda página da carteira), a mesma forma, pelo mesmo caminho do Detalhe. */
const blocosDaVisao =
  /^\/api\/(casos|pacientes)\/([\da-f-]{36})\/(etapa|andamento|documentos|linha-tempo|rede-cuidado)$/;

/** Fixture do roteiro, depois a do Detalhe (#181), que cai na de conteúdo e na do roteiro. */
function responder(url, metodo, cenario) {
  const perfil = cenario.perfil ?? 'profissional';
  const detalhe = { ...iniciarDetalhe(perfil), ...cenario };
  const resposta =
    respostaAuxiliar(url.pathname, metodo, perfil) ?? responderDetalhe(url, metodo, detalhe);
  const bloco = blocosDaVisao.exec(url.pathname);
  if (bloco && bloco[2] !== caso.id && (!resposta || resposta.status === 404)) {
    const doCaso = new URL(url);
    doCaso.pathname = url.pathname.replace(bloco[2], caso.id);
    return responderDetalhe(doCaso, metodo, detalhe);
  }
  return resposta;
}

const arredondar = (valor) => Math.round(valor * 10) / 10;
function semId(caminho) {
  return caminho.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ':id');
}
const assets = (tipo) => tipo !== 'api' && tipo !== 'bloqueado';
const tipoDeRecurso = (pedido, url) => {
  if (url.pathname.startsWith('/api/')) return 'api';
  return pedido.resourceType();
};

// Executado no documento antes do primeiro quadro. Seletores nomeiam regiões observáveis da
// aplicação. Um quadro disponível abaixo da dobra ainda exige rolagem, registrada à parte.
function observar({ seletores, entrada, sessao, modo, chaveFluxo, fluxo }) {
  sessionStorage.setItem('modo-acesso', modo);
  sessionStorage.setItem(chaveFluxo, fluxo);
  sessionStorage.setItem(`sessao-${modo}`, sessao);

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
      const { estrutura, acao, resumo } = seletores[alvo];
      for (const [marco, seletor] of Object.entries({
        espera: '#revalidacao-status',
        casca: '#titulo-casca',
        estrutura,
        acao,
        ...(resumo ? { resumo } : {}),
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
  const resumoRetido = Promise.withResolvers();
  const vinculoRetido = Promise.withResolvers();
  const planoRetido = Promise.withResolvers();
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

      if (exigeTransporteFixture(url.pathname)) {
        const valida = transporteFixtureValido(
          url.pathname,
          await pedido.allHeaders(),
          cenario.perfil,
        );
        pedidos.get(pedido).transporteFixtureValido = valida;
        if (!valida) {
          foraDoContrato.push(url.pathname);
          return rota.fulfill({ status: 401, json: { codigo: 'transporte_fixture_invalido' } });
        }
      }

      const geral = url.pathname === caminhoLista && recorte(url) === 'geral';
      const ordemDoPedido = geral ? ++ordemGeral : 0;
      const resposta = responder(url, pedido.method(), {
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
      if (
        interacoesDoVinculo.includes(cenario.extra) &&
        url.pathname === caminhoVinculo(casoForaDaPagina.id)
      )
        await vinculoRetido.promise;
      if (cenario.extra === 'vinculo-revogado' && url.pathname === planoDoCaso)
        await planoRetido.promise;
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
    resumoRetido,
    vinculoRetido,
    planoRetido,
  };
}

async function medirFase(pagina, rede, nome, alvo, desde, formato) {
  await pagina.waitForFunction(() => !!window.provaFrancescato.fase.marcas.acao);
  if (alvo === 'ficha') {
    // A Visão lê cada bloco quando ele chega perto da vista (carregamento progressivo).
    await pagina.locator('[data-bloco="objetivos"]').scrollIntoViewIfNeeded();
    await pagina.getByText(objetivo, { exact: false }).first().waitFor();
  }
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

async function assentarQuadros(pagina) {
  return pagina.evaluate(async () => {
    await document.fonts.ready;
    const animacoesFinitas = document
      .getAnimations()
      .filter((animacao) => Number.isFinite(animacao.effect?.getComputedTiming().endTime));
    await Promise.allSettled(animacoesFinitas.map((animacao) => animacao.finished));
    await new Promise((resolver) => requestAnimationFrame(() => requestAnimationFrame(resolver)));
    return [
      ...new Set(
        [...document.fonts].filter(({ status }) => status === 'loaded').map(({ family }) => family),
      ),
    ];
  });
}

async function captura(pagina, nome, formato, topo = true) {
  if (topo) await pagina.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const fontes = await assentarQuadros(pagina);
  await pagina.screenshot({
    path: join(saida, `${nome}-${formato.width}.jpg`),
    quality: 85,
    animations: 'disabled',
  });
  return fontes;
}

async function esperarEstado(predicado, descricao) {
  const limite = Date.now() + 5000;
  while (!predicado()) {
    assert.ok(Date.now() < limite, descricao);
    await esperar(25);
  }
}

async function verificarGavetaMovel(pagina, formato, perfil) {
  const menu = pagina
    .getByRole('navigation', { name: 'Área de trabalho' })
    .getByRole('button', { name: 'Mais', exact: true });
  const topo = pagina.getByRole('button', { name: 'Abrir menu', exact: true });
  const gaveta = pagina.getByRole('dialog', { name: 'Mais', exact: true });
  assert.equal(await menu.getAttribute('aria-controls'), await topo.getAttribute('aria-controls'));
  assert.ok((await menu.boundingBox()).height >= 44);
  const marca = await pagina.locator('.casca-identidade-movel').boundingBox();
  assert.ok(Math.abs(marca.x + marca.width / 2 - formato.width / 2) <= 1);
  const controle = {};
  for (const [nome, botao] of [
    ['inferior', menu],
    ['superior', topo],
  ]) {
    assert.equal(await botao.getAttribute('aria-expanded'), 'false');
    await botao.focus();
    await pagina.keyboard.press('Enter');
    await gaveta.waitFor();
    await gaveta.locator('#close-sidebar').and(pagina.locator(':focus')).waitFor();
    assert.equal(await pagina.locator('#patients-sidebar').count(), 1);
    // A gaveta modal retira o acionador de cima da árvore acessível enquanto está aberta.
    assert.equal(await pagina.locator('#toggle-sidebar').getAttribute('aria-expanded'), 'true');
    if (perfil === 'familia') {
      assert.equal(await gaveta.getByRole('link', { name: 'Administração' }).count(), 0);
      await gaveta.getByRole('link', { name: 'Como funciona' }).waitFor();
    }
    if (nome === 'inferior') await captura(pagina, `gaveta-${perfil}`, formato, false);
    await pagina.keyboard.press('Escape');
    await gaveta.waitFor({ state: 'hidden' });
    await botao.and(pagina.locator(':focus-visible')).waitFor();
    controle[nome] = 'abre a mesma gaveta e restaura foco visível';
  }
  return controle;
}

async function medirRetornoDeAtencao(pagina, rede, formato, medir) {
  const apoio = pagina.getByRole('region', { name: 'Casos que exigem atenção' });
  const filtros = pagina.locator('#lista-view .francescato-filtros');
  const gatilho = filtros.locator('summary');
  const filtro = filtros.getByLabel('Pendências', { exact: true });
  const busca = pagina.locator('#busca-carteira');
  const numeroPagina = pagina.locator('.francescato-casos-paginacao > span');
  await pagina.locator(linha).first().waitFor();
  await apoio.getByRole('link').first().waitFor();
  await gatilho.click();
  await filtro.selectOption('abertas');
  await pagina.getByText('2 pessoas nesta página.', { exact: true }).waitFor();
  await gatilho.click();
  const recorteAtivo = filtros.locator('.francescato-filtros-recorte');
  await recorteAtivo.waitFor();
  assert.equal(await recorteAtivo.innerText(), 'Com pendência em aberto');
  assert.equal(await recorteAtivo.evaluate((n) => getComputedStyle(n).clipPath), 'none');
  if (formato.width === 390) await captura(pagina, 'recorte-ativo', formato);
  await pagina.getByRole('button', { name: 'Próxima', exact: true }).click();
  await pagina.getByText('20 pessoas nesta página.', { exact: true }).waitFor();
  await busca.fill('Prova 7');
  const atalho = apoio.getByRole('link', {
    name: /Abrir pendências de Ângela Ficcional de Prova 7/,
  });
  await atalho.waitFor();
  const motivo = pagina.locator('[data-pendencias-paciente-id]:visible');
  assert.equal(await motivo.getAttribute('href'), await atalho.getAttribute('href'));
  await rede.estabilizar();
  await atalho.scrollIntoViewIfNeeded();
  await captura(pagina, 'atencao-antes', formato, false);
  const scroll = () => pagina.evaluate(() => window.scrollY);
  const antes = await scroll();
  const caixaAntes = await atalho.boundingBox();
  if (formato.width === 390) await atalho.tap();
  else await atalho.click();
  await pagina.waitForURL('**/#paciente/**/pendencias');
  await pagina.getByRole('heading', { name: 'Pendências e sinal do acompanhamento' }).waitFor();
  await rede.estabilizar();
  const desde = rede.rede.length;
  await interagir(pagina.locator(voltar), 'casos', formato);
  await pagina.waitForURL('**/#carteira');
  await atalho.and(pagina.locator(':focus')).waitFor();
  const durante = await scroll();
  const consultasDaVolta = () => rede.rede.slice(desde);
  assert.ok(
    !consultasDaVolta().some(
      ({ caminho, status }) => [caminhoAgenda, caminhoResumo].includes(caminho) && status === 200,
    ),
    'Foco volta ao atalho ainda durante a espera auxiliar',
  );
  const retorno = await medir('retorno-ao-painel-atencao', 'casos', desde);
  await pagina.getByText(compromisso, { exact: true }).waitFor();
  const fontes = await captura(pagina, 'atencao-depois', formato, false);
  const depois = await scroll();
  const caixaDepois = await atalho.boundingBox();
  assert.ok(Math.abs(depois - antes) <= 1 && Math.abs(caixaDepois.y - caixaAntes.y) <= 1);
  assert.equal(await atalho.evaluate((n) => n === document.activeElement), true);
  assert.equal(await busca.inputValue(), 'Prova 7');
  assert.equal(await filtro.inputValue(), 'abertas');
  assert.equal(await numeroPagina.textContent(), 'Página 2');
  retorno.fontes = fontes;
  return {
    scroll: [antes, durante, depois],
    posicaoDoAtalho: [caixaAntes, caixaDepois],
    foco: true,
  };
}

function indicador(pagina, alvo, rotulo) {
  return pagina
    .locator(`#${alvo} .francescato-resumo dt`)
    .filter({ hasText: new RegExp(`^${rotulo}$`) })
    .locator('xpath=following-sibling::dd/strong');
}

async function verificarResumo(pagina, entrada, perfil) {
  const alvo = entrada === 'home' ? 'home-view' : 'lista-view';
  const administrador = perfil === 'administrador';
  const total = indicador(
    pagina,
    alvo,
    administrador ? 'Casos ativos' : 'Total de casos na carteira',
  );
  await total.waitFor();
  // Os indicadores contam de zero até o valor em 500 ms na primeira exibição (VIS-039, #240):
  // lê o número depois de ele parar de mudar.
  const lerFinal = async (alvoNumero) => {
    let anterior = Number.NaN;
    for (let tentativa = 0; tentativa < 40; tentativa += 1) {
      const atual = Number(await alvoNumero.textContent());
      if (atual === anterior) return atual;
      anterior = atual;
      await esperar(100);
    }
    return anterior;
  };
  const medir = (rotulo) => lerFinal(indicador(pagina, alvo, rotulo));
  const retornos = indicador(pagina, alvo, 'Casos aguardando retorno de encaminhamento');
  assert.equal(await lerFinal(total), administrador ? 21 : 25);
  assert.equal(await medir('Casos com pendência aberta'), 22);
  assert.equal(await medir('Cadastros na semana'), 2);
  const distribuicao = pagina.getByRole('region', { name: 'Distribuição por situação' });
  if (administrador) {
    assert.equal(await retornos.count(), 0, 'Sessão técnica não exibe o total de encaminhamentos');
    if (entrada === 'casos') {
      const legenda = distribuicao.locator('dd');
      await legenda.first().waitFor();
      const valores = await legenda.allTextContents();
      assert.deepEqual(
        valores.map(Number).sort((a, b) => a - b),
        [1, 1, 1, 1, 1, 21],
      );
      assert.equal(await distribuicao.getByText('26', { exact: true }).count(), 1);
    }
  } else {
    assert.equal(await lerFinal(retornos), 2);
    assert.equal(await distribuicao.count(), 0);
    assert.equal(await indicador(pagina, alvo, 'Casos ativos').count(), 0);
  }
  return lerFinal(total);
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
  const resumos = () => rede.rede.filter(({ caminho }) => caminho === caminhoResumo);
  // Desde o #207, Seu dia só pede os recortes da carteira depois do resumo e dos avisos: o
  // resumo já respondeu quando o GET geral está em voo.
  await esperarEstado(() => resumos().length > 0, 'A Home abriu a leitura agregada');
  if (cenario.extra === 'clique-em-voo') {
    await interagir(atalho, 'casos', formato);
    await pagina.waitForURL('**/#carteira');
    assert.equal(gerais()[0].estado, 'pendente', 'O acionamento adotou a leitura ainda em voo');
    rede.geralRetido.resolve();
    rede.resumoRetido.resolve();
    const abertura = await medir('casos-adota-leitura-em-voo', 'casos', 0);
    abertura.intencao = {
      leiturasGerais: gerais().length,
      leiturasResumo: resumos().length,
      ponteiros: await pagina.evaluate(() => window.provaFrancescato.ponteirosCarteira),
    };
    assert.equal(gerais().length, 1, 'Casos não repete o GET geral');
    assert.equal(gerais()[0].metodo, 'GET');
    assert.equal(gerais()[0].status, 200);
    assert.ok(resumos().length >= 1, 'Casos mostra o resumo já lido pela Home');
    assert.ok(resumos().every(({ status }) => status === 200));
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

  // Mantemos respostas antigas disponíveis no transporte até a confirmação 401.
  // O evento de retorno à aba exercita o mesmo handler que o navegador despacha.
  cenario.sessaoRevogada = true;
  await pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await pagina.locator('#login-view').waitFor();
  rede.geralRetido.resolve();
  rede.resumoRetido.resolve();
  await rede.estabilizar();
  assert.equal(await pagina.locator('#home-view .francescato-home').count(), 0);
  assert.equal(await pagina.locator(`${linha}:visible`).count(), 0);
  assert.equal(await pagina.locator('#patients-view').isVisible(), false);
  assert.equal(await pagina.locator('.francescato-resumo').count(), 0);
  const revalidacao = rede.rede.filter(({ caminho }) => caminho === caminhoSessao);
  assert.deepEqual(
    revalidacao.map(({ status }) => status),
    [200, 401],
  );
  return {
    sessao: [200, 401],
    leituraAnterior: gerais()[0].estado,
    resumoAnterior: resumos()[0].estado,
    conteudoRetirado: true,
  };
}

async function medirRevalidacaoDoVinculo(pagina, rede, cenario, formato) {
  const ficha = pagina.locator('#ficha-view');
  const objetivoDaFicha = ficha.getByText(objetivo, { exact: false }).first();
  // A Visão lê o Plano quando o bloco chega perto da vista (carregamento progressivo).
  const esperarObjetivoDaFicha = async () => {
    await ficha.locator('[data-bloco="objetivos"]').scrollIntoViewIfNeeded();
    await objetivoDaFicha.waitFor();
  };
  const linhaAlvo = pagina.locator(`${linha}[data-paciente-id="${casoForaDaPagina.id}"]`);
  await pagina.locator(linha).first().waitFor();
  assert.equal(await linhaAlvo.count(), 0, 'O caso só aparece na página seguinte');
  await pagina.getByRole('button', { name: 'Próxima', exact: true }).click();
  await interagir(linhaAlvo, 'ficha', formato);
  await ficha.waitFor();
  const revogado = cenario.extra === 'vinculo-revogado';
  const status = revogado ? 403 : cenario.extra === 'vinculo-sessao-expirada' ? 401 : 200;
  const leituraAnterior = () => rede.rede.find(({ caminho }) => caminho === semId(planoDoCaso));
  if (revogado) {
    // O Plano só lê quando o bloco chega perto da vista (carregamento progressivo, #256).
    await ficha.locator('[data-bloco="objetivos"]').scrollIntoViewIfNeeded();
    await esperarEstado(() => Boolean(leituraAnterior()), 'A seção abriu uma leitura em voo');
    assert.equal(leituraAnterior().estado, 'pendente');
    cenario.vinculoRevogado = true;
  } else {
    await esperarObjetivoDaFicha();
    await rede.estabilizar();
  }
  const desde = rede.rede.length;
  const pedidos = () => rede.rede.slice(desde).filter(({ tipo }) => tipo === 'api');
  await pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const eVinculo = ({ caminho }) => caminho === vinculoForaDaPagina;
  await esperarEstado(() => pedidos().some(eVinculo), 'A revalidação chamou a rota de vínculo');
  assert.deepEqual(
    pedidos().map(({ caminho, metodo }) => [caminho, metodo]),
    [
      [caminhoSessao, 'GET'],
      [vinculoForaDaPagina, 'GET'],
    ],
    'A revalidação usa só a sessão e a rota mínima enquanto a ficha está oculta',
  );
  assert.equal(await ficha.isVisible(), false);
  assert.equal(await objetivoDaFicha.isVisible(), false);
  const vinculo = pedidos().find(eVinculo);
  assert.equal(vinculo.status, null);
  rede.vinculoRetido.resolve();

  if (status === 200) {
    await ficha.waitFor();
    await esperarObjetivoDaFicha();
  } else {
    if (status === 401) {
      await pagina.locator('#login-view').waitFor();
    } else {
      await pagina.waitForURL('**/#carteira');
      await pagina.locator(linha).first().waitFor();
      // A resposta de Visão começou com o vínculo válido e só é liberada após a negativa.
      rede.planoRetido.resolve();
    }
    await ficha.waitFor({ state: 'hidden' });
  }
  await rede.estabilizar();
  assert.deepEqual(
    pedidos()
      .filter(eVinculo)
      .map(({ status }) => status),
    [status],
  );
  if (status !== 200) {
    assert.equal(await objetivoDaFicha.count(), 0);
    assert.equal(await linhaAlvo.count(), 0);
    assert.equal(await pagina.getByText(casoForaDaPagina.nome, { exact: true }).count(), 0);
  }
  await captura(pagina, cenario.extra, formato);
  return {
    vinculo: status,
    fichaVisivel: await ficha.isVisible(),
    ...(revogado ? { leituraAnterior: leituraAnterior().estado } : {}),
    revalidacao: pedidos().map(({ caminho, metodo, status, estado }) => ({
      caminho,
      metodo,
      status,
      estado,
    })),
  };
}

async function executar(navegador, origem, formato, cenarioPedido, entrada, jornada) {
  const perfil = cenarioPedido.perfil ?? 'profissional';
  // Desde o J10 (#229) o Profissional sem caso sob responsabilidade abre no Hoje; a fila de
  // "Casos que precisam de atenção" que este roteiro mede é o Seu dia do Case Manager.
  const cenario =
    perfil === 'profissional' ? { funcao: 'case_manager', ...cenarioPedido } : cenarioPedido;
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
      ...acessoFixture(perfil),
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
    if (perfil === 'familia') {
      const fase = await medir('familia-fria', entrada, 0);
      const comVinculo = entrada === 'familia';
      if (comVinculo) {
        await pagina.waitForURL(`**/#paciente/${caso.id}/dados`);
        await pagina.locator('#ficha-painel').getByText(caso.nome, { exact: true }).waitFor();
        await pagina.getByRole('button', { name: 'Ver plano', exact: true }).waitFor();
        assert.equal(
          await pagina.getByRole('button', { name: 'Novo objetivo', exact: true }).count(),
          0,
        );
      } else {
        await pagina
          .locator('#casca-orientacao-familiar')
          .getByText(/procure a equipe/i)
          .waitFor();
        assert.equal(await pagina.locator('#ficha-view').isVisible(), false);
      }
      const rotasPermitidas = [
        caminhoSessaoFamiliar,
        caminhoListaFamiliar,
        ...(comVinculo ? [`${caminhoListaFamiliar}/:id`] : []),
      ];
      // O tour (J13) lê só a marca da própria pessoa e tem prova própria (`tour-conectado.ts`).
      const consultas = fase.requisicoes.filter(
        ({ tipo, caminho }) => tipo === 'api' && caminho !== '/api/tour',
      );
      assert.deepEqual(
        new Set(consultas.map(({ caminho }) => caminho)),
        new Set(rotasPermitidas),
        'Família consome somente as projeções familiares exibidas',
      );
      assert.ok(consultas.every(({ metodo, status }) => metodo === 'GET' && status === 200));
      assert.equal(
        await pagina.locator('.francescato-resumo, .francescato-distribuicao').count(),
        0,
      );
      fase.fontes = await captura(pagina, cenario.extra, formato);
      if (formato.width === 390 && comVinculo)
        controle = await verificarGavetaMovel(pagina, formato, perfil);
    } else if (cenario.extra === 'retorno-atencao') {
      controle = await medirRetornoDeAtencao(pagina, rede, formato, medir);
      if (formato.width === 390)
        controle.gaveta = await verificarGavetaMovel(pagina, formato, perfil);
    } else if (interacoesDoVinculo.includes(cenario.extra)) {
      try {
        controle = await medirRevalidacaoDoVinculo(pagina, rede, cenario, formato);
      } finally {
        rede.vinculoRetido.resolve();
        rede.planoRetido.resolve();
      }
    } else if (negada) {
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
        rede.resumoRetido.resolve();
      }
    } else {
      const fria = await medir(`${entrada}-fria`, entrada, 0);
      if (['home', 'casos'].includes(entrada)) {
        const resumos = fria.requisicoes.filter(({ caminho }) => caminho === caminhoResumo);
        assert.equal(resumos.length, 1, 'Um GET agregado por entrada com painel consumidor');
        assert.equal(resumos[0].metodo, 'GET');
        assert.equal(resumos[0].status, cenario.extra === 'resumo-falha' ? 503 : 200);
        if (cenario.extra !== 'resumo-falha')
          fria.resumo = { totalExibido: await verificarResumo(pagina, entrada, perfil) };
        if (cenario.extra === 'resumo-lento') {
          fria.resumo.resposta = resumos[0].resposta;
          fria.resumo.acaoAntesDaResposta = fria.marcos.acao.ms < resumos[0].resposta;
          // Em Seu dia a fila sai depois do resumo, por requisito (`priorizar-seu-dia-login`).
          if (entrada === 'casos')
            assert.ok(fria.resumo.acaoAntesDaResposta, 'A ação fica disponível antes do resumo');
          else
            assert.ok(!fria.resumo.acaoAntesDaResposta, 'Seu dia libera a fila depois do resumo');
        }
      }
      if (cenario.extra === 'sessao-lenta') {
        const sessao = fria.requisicoes.find(({ caminho }) => caminho === caminhoSessao);
        const carteiras = fria.requisicoes.filter(({ caminho }) => caminho === caminhoLista);
        assert.equal(carteiras.length, 2, 'A Home abre os dois recortes após a confirmação');
        for (const consulta of fria.requisicoes.filter(
          ({ tipo, caminho }) => tipo === 'api' && caminho !== caminhoSessao,
        )) {
          assert.ok(
            consulta.inicio >= sessao.fim,
            'A restauração aguarda o perfil confirmado antes de consultar suas rotas',
          );
        }
        assert.ok(fria.marcos.acao.ms >= sessao.fim, 'A fila espera a sessão confirmada');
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
        assert.ok(fria.agenda.acaoAntesDaResposta, 'A ação fica disponível antes da Agenda');
      }
      if (cenario.extra === 'agenda-falha') {
        await pagina
          .locator(':is(#agenda-individual, .francescato-agenda):visible')
          .getByText(/Não foi possível consultar a agenda\.|A agenda está indisponível\./)
          .waitFor();
        await pagina.locator(linha).first().waitFor();
      }
      if (cenario.extra === 'resumo-falha') {
        const erro = pagina
          .locator('.francescato-resumo:visible')
          .getByRole('button', { name: 'Tentar novamente' });
        await erro.waitFor();
        const inicio = rede.rede.length;
        cenario.extra = 'normal';
        await interagir(erro, entrada, formato);
        const recuperacao = await medir('recuperar-resumo', entrada, inicio);
        assert.deepEqual(
          recuperacao.requisicoes
            .filter(
              ({ tipo, caminho }) =>
                tipo === 'api' && caminho !== '/api/relatorios-mensais/lembretes',
            )
            .map(({ caminho, metodo, status }) => [caminho, metodo, status]),
          [[caminhoResumo, 'GET', 200]],
        );
        recuperacao.resumo = { totalExibido: await verificarResumo(pagina, entrada, perfil) };
        cenario.extra = 'resumo-falha';
      }
      if (cenario.extra === 'casos-administrador') {
        let desde = rede.rede.length;
        await interagir(pagina.locator('a[href="#home"]:visible').first(), 'central', formato);
        await medir('home-administrador', 'central', desde);
        desde = rede.rede.length;
        await interagir(pagina.locator(atalhos).first(), 'casos', formato);
        const chegada = await medir('casos-administrador-por-home', 'casos', desde);
        await verificarResumo(pagina, 'casos', perfil);
        chegada.fontes = await captura(pagina, 'casos-administrador', formato);
      }

      if (jornada) {
        if (cenario.capturar) fria.fontes = await captura(pagina, 'home', formato);
        let inicio = rede.rede.length;
        await interagir(pagina.locator(atalhos).first(), 'casos', formato);
        const casosQuente = await medir('casos-quente', 'casos', inicio);
        const totalIntegral = await verificarResumo(pagina, 'casos', perfil);
        casosQuente.resumo = { totalExibido: totalIntegral };
        if (cenario.capturar) casosQuente.fontes = await captura(pagina, 'casos', formato);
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
          assert.deepEqual(
            filtrada.requisicoes.filter(({ caminho }) => caminho === caminhoResumo),
            [],
            'Troca do filtro não consulta o resumo',
          );
          filtrada.resumo = { totalExibido: await verificarResumo(pagina, 'casos', perfil) };
          assert.equal(filtrada.resumo.totalExibido, totalIntegral);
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
          assert.deepEqual(
            segunda.requisicoes.filter(({ caminho }) => caminho === caminhoResumo),
            [],
            'Paginação não consulta o resumo',
          );
          segunda.resumo = { totalExibido: await verificarResumo(pagina, 'casos', perfil) };
          assert.equal(segunda.resumo.totalExibido, totalIntegral);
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
        retorno.resumo = { totalExibido: await verificarResumo(pagina, 'casos', perfil) };
        assert.equal(retorno.resumo.totalExibido, totalIntegral);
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
          retorno.fontes = await captura(pagina, 'retorno-paginado', formato, false);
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
            'IDs restaurados em Google, técnica e familiar, cookie sintético e cabeçalhos conferidos',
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
    const verificar = async (formato, extra, entrada, jornada = false, perfil = 'profissional') => {
      if (cenarioSelecionado && cenarioSelecionado !== extra) return;
      try {
        await executar(
          navegador,
          origem,
          formato,
          { atraso: 300, extra, perfil },
          entrada,
          jornada,
        );
        console.log(`${formato.width}px, ${extra} (${perfil}, ${entrada}): completo`);
      } catch (erro) {
        falhas.push(`${formato.width}px ${extra} (${perfil}, ${entrada})`);
        console.error(`${formato.width}px, ${extra}: ${semId(erro.message)}`);
        appendFileSync(
          arquivo,
          `${JSON.stringify({ cenario: { extra, perfil }, entrada, viewport: formato, falha: semId(erro.message) })}\n`,
        );
      }
    };
    for (const formato of formatos) {
      if (modo === '--interacoes') {
        await verificar(formato, 'agenda-lenta-acao', 'casos');
        for (const extra of ['clique-em-voo', 'preleitura-abandonada', 'revogacao-em-voo'])
          await verificar(formato, extra, 'home');
        for (const extra of interacoesDoVinculo) await verificar(formato, extra, 'casos');
        await verificar(formato, 'retorno-paginado', 'home', true);
        await verificar(formato, 'retorno-atencao', 'casos');
        await verificar(formato, 'acesso-negado', 'ficha', false, 'administrador');
        await verificar(formato, 'casos-administrador', 'casos', false, 'administrador');
        // A família com vínculo abre no Portal (#182), que tem roteiro e dublê próprios
        // (`portal-familia.pw.ts`, `portal-familia-fixture-ui.mjs`).
        await verificar(formato, 'familia-sem-vinculo', 'familiaSemVinculo', false, 'familia');
        for (const extra of ['resumo-lento', 'resumo-falha']) {
          await verificar(formato, extra, 'home');
          await verificar(formato, extra, 'casos');
        }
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
      for (const [extra, entrada, perfil] of [
        ['resumo-lento', 'home'],
        ['resumo-lento', 'casos'],
        ['agenda-lenta', 'home'],
        ['agenda-lenta', 'casos'],
        ['sondagens-lentas', 'casos', 'administrador'],
        ['sessao-lenta', 'home'],
        ['anamnese-lenta', 'ficha'],
        ['resumo-falha', 'home'],
        ['resumo-falha', 'casos'],
        ['agenda-falha', 'casos'],
      ]) {
        await executar(navegador, origem, formato, { atraso: 300, extra, perfil }, entrada, false);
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
