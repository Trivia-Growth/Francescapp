import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import {
  acessoFixture,
  caminhoAgenda,
  caminhoLista,
  caminhoResumo,
  caso,
  cookieFixture,
  exigeTransporteFixture,
  fluxoFixture,
  transporteFixtureValido,
} from './francescato-fixture.mjs';
import {
  aceitaPedidoDeConteudo,
  obterRespostaConteudo,
  reconciliarTurno,
} from './home-conteudo-fixture.mjs';

const [build, saida, modo, acaoSelecionada] = process.argv.slice(2);
assert.ok(
  build && saida && ['--base', '--integrado', '--http'].includes(modo),
  'Uso: home-conteudo-francescato.mjs BUILD SAIDA --base|--integrado|--http [ACAO]',
);

const base = modo === '--base';
const http = modo === '--http';
const formatos = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];
const menor = { width: 320, height: 740 };
const atraso = http ? 0 : 300;
const fila = '#home-view .francescato-home-fila a[href^="#paciente/"]';
const porCaso = /^\/api\/(?:familiar\/)?pacientes\/[\da-f-]{36}(?:\/|$)/i;
const semId = (caminho) => caminho.replace(/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/gi, ':id');

async function criarSessao(navegador, origem, viewport, perfil, opcoes) {
  const touch = viewport.width < 700;
  const contexto = await navegador.newContext({
    viewport,
    isMobile: touch,
    hasTouch: touch,
    serviceWorkers: 'block',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(6000);
  if (!http) {
    await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true, sameSite: 'Lax' }]);
    await pagina.addInitScript(
      ({ modo, chaveFluxo, sessao, fluxo }) => {
        sessionStorage.setItem('modo-acesso', modo);
        sessionStorage.setItem(chaveFluxo, fluxo);
        sessionStorage.setItem(`sessao-${modo}`, sessao);
      },
      { ...acessoFixture(perfil), fluxo: fluxoFixture },
    );
  }

  const rede = [];
  const erros = [];
  const pedidos = new Map();
  let ultimaMudanca = Date.now();
  const liberar = Promise.withResolvers();
  pagina.on('pageerror', (erro) => erros.push(erro.name));
  pagina.on('request', (pedido) => {
    const url = new URL(pedido.url());
    if (url.origin === origem && !url.pathname.startsWith('/api/')) return;
    const registro = {
      metodo: pedido.method(),
      caminho: url.origin === origem ? semId(url.pathname) : '<externo>',
      porCaso: porCaso.test(url.pathname),
      recorte: url.searchParams.get('filtro_pendencia'),
      status: null,
      estado: 'pendente',
    };
    pedidos.set(pedido, registro);
    rede.push(registro);
    ultimaMudanca = Date.now();
  });
  pagina.on('response', (resposta) => {
    const registro = pedidos.get(resposta.request());
    if (!registro) return;
    registro.status = resposta.status();
    ultimaMudanca = Date.now();
  });
  for (const evento of ['requestfinished', 'requestfailed']) {
    pagina.on(evento, (pedido) => {
      const registro = pedidos.get(pedido);
      if (!registro) return;
      registro.estado = evento === 'requestfinished' ? 'concluida' : 'cancelada';
      ultimaMudanca = Date.now();
    });
  }

  await pagina.route('**/*', async (rota) => {
    const pedido = rota.request();
    const url = new URL(pedido.url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();

    const metodo = pedido.method();
    if (
      !aceitaPedidoDeConteudo(url.pathname, metodo) ||
      (url.pathname === reconciliarTurno && !opcoes.turno)
    ) {
      erros.push(`Mutação bloqueada: ${metodo} ${semId(url.pathname)}`);
      return rota.abort();
    }
    if (http) return rota.continue();
    if (
      exigeTransporteFixture(url.pathname) &&
      !transporteFixtureValido(url.pathname, await pedido.allHeaders(), perfil)
    ) {
      erros.push(`Transporte de fixture inválido: ${semId(url.pathname)}`);
      return rota.fulfill({ status: 401 });
    }
    const resposta = obterRespostaConteudo(url, metodo, {
      ...opcoes,
      perfil,
      atraso,
      extra: 'normal',
    });
    if (!resposta) erros.push(`Fixture ausente: ${metodo} ${semId(url.pathname)}`);
    await esperar(atraso);
    if (
      (opcoes.lenta && [caminhoAgenda, caminhoResumo].includes(url.pathname)) ||
      (opcoes.diarioLento && url.pathname === '/api/diario/disponibilidade')
    )
      await liberar.promise;
    try {
      await rota.fulfill({ status: resposta?.status ?? 404, json: resposta?.corpo ?? {} });
    } catch (erro) {
      if (!pedido.failure()) throw erro;
    }
  });

  async function estabilizar() {
    const limite = Date.now() + 8000;
    while (
      rede.some((r) => r.estado === 'pendente' && !(r.status >= 400)) ||
      Date.now() - ultimaMudanca < 180
    ) {
      assert.ok(Date.now() < limite, 'A rede da etapa não estabilizou');
      await esperar(50);
    }
  }
  return { contexto, pagina, rede, erros, liberar, estabilizar };
}

async function caixa(locator) {
  return locator.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const foco = document.activeElement;
    return {
      x: r.x,
      y: r.y,
      largura: r.width,
      altura: r.height,
      naDobra: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
      centroLivre: e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
      foco: foco?.id || foco?.getAttribute('aria-label') || foco?.tagName || null,
      emFoco: e === foco,
      contorno: getComputedStyle(e).outlineWidth,
      cor: getComputedStyle(e).color,
      fundo: getComputedStyle(e).backgroundColor,
    };
  });
}

async function contrasteDaFila(pagina) {
  return pagina
    .locator(fila)
    .first()
    .evaluate((link) => {
      const texto = link.querySelector('strong') ?? link;
      const cor = getComputedStyle(texto).color;
      let superficie = link;
      while (superficie && getComputedStyle(superficie).backgroundColor === 'rgba(0, 0, 0, 0)')
        superficie = superficie.parentElement;
      const fundo = getComputedStyle(superficie ?? document.body).backgroundColor;
      const luminancia = (rgb) =>
        [...rgb.matchAll(/\d+/g)]
          .slice(0, 3)
          .map(([canal]) => Number(canal) / 255)
          .map((valor) => (valor <= 0.04045 ? valor / 12.92 : ((valor + 0.055) / 1.055) ** 2.4))
          .reduce((soma, canal, i) => soma + canal * [0.2126, 0.7152, 0.0722][i], 0);
      const tons = [luminancia(cor), luminancia(fundo)];
      const razao = (Math.max(...tons) + 0.05) / (Math.min(...tons) + 0.05);
      return { cor, fundo, razao };
    });
}

async function semOverflow(pagina) {
  const excesso = await pagina.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  assert.equal(excesso, 0, 'A tela deve caber sem rolagem horizontal');
  return excesso;
}

async function foto(pagina, nome, inteira = false) {
  await pagina.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((pronto) => requestAnimationFrame(() => requestAnimationFrame(pronto)));
  });
  await pagina.screenshot({
    path: join(saida, `${nome}.png`),
    animations: 'disabled',
    fullPage: inteira,
  });
}

async function irPara(pagina, origem, hash) {
  const caminho = http && hash === '#home' ? '_francescato' : hash;
  await pagina.goto(`${origem}/${caminho}`);
}

function acaoHome(pagina, rotulo) {
  return pagina.locator('#home-view :is(button, a)').filter({ hasText: rotulo });
}

async function selecionarCaso(pagina) {
  await expect(pagina.locator('#lista-view')).toBeVisible();
  const pessoa = pagina
    .locator(`#lista-view :is(a, button)[data-paciente-id="${caso.id}"]`)
    .filter({ visible: true })
    .first();
  await expect(pessoa).toBeVisible();
  await pessoa.click();
}

async function observarDestino(pagina, definicao) {
  const titulo = (
    definicao.estadoVazio
      ? pagina.getByText(definicao.estadoVazio, { exact: true })
      : pagina.getByRole('heading', { name: definicao.titulo })
  )
    .filter({ visible: true })
    .last();
  await expect(titulo).toBeVisible();
  for (const seletor of definicao.campos ?? []) await expect(pagina.locator(seletor)).toBeVisible();
  if (definicao.botao)
    await expect(pagina.getByRole('button', { name: definicao.botao, exact: true })).toBeEnabled();
  await semOverflow(pagina);
  if (!base && definicao.foco) await expect(pagina.locator(definicao.foco).first()).toBeFocused();
  const medida = await caixa(titulo);
  await titulo.scrollIntoViewIfNeeded();
  return { titulo: await titulo.innerText(), medida, hash: semId(new URL(pagina.url()).hash) };
}

const agenda = {
  chave: 'ver-agenda',
  base: /^Abrir agenda/,
  cta: /^Abrir agenda/,
  titulo: /^Minha agenda$/,
  observar: async (pagina) => {
    await expect(
      pagina.getByRole('heading', { name: 'Novo compromisso', exact: true }),
    ).toBeHidden();
  },
};
const documentos = {
  chave: 'consultar-documentos',
  base: /^Consultar documentos/,
  cta: /^Consultar documentos/,
  contexto: true,
  secao: 'documentos',
  estadoVazio: 'Nenhum documento anexado a este caso ainda.',
};
const roteiros = [
  agenda,
  {
    chave: 'agendar-compromisso',
    base: agenda.base,
    cta: /^(Agendar compromisso|Verificar disponibilidade para agendar)/,
    titulo: /^Novo compromisso$/,
    campos: ['#agenda-inicio', '#agenda-fim'],
    foco: '#agenda-inicio',
    botao: 'Salvar compromisso',
    completarBase: async (pagina) => {
      await pagina.getByRole('button', { name: 'Novo compromisso', exact: true }).click();
    },
  },
  {
    chave: 'agenda-sem-escrita',
    cta: /^Verificar disponibilidade para agendar/,
    titulo: /^Minha agenda$/,
    somenteIntegrado: true,
    agendaNegada: true,
    observar: async (pagina) => {
      await expect(
        pagina.locator('#agenda-individual').getByRole('heading', {
          name: 'Consulta fictícia',
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        pagina.getByText('O acesso para alterar a agenda não está disponível.'),
      ).toBeVisible();
      await expect(
        pagina.getByRole('heading', { name: 'Novo compromisso', exact: true }),
      ).toBeHidden();
      await expect(
        pagina.getByRole('button', { name: 'Novo compromisso', exact: true }),
      ).toBeHidden();
    },
  },
  {
    chave: 'consultar-diario',
    cta: /^Abrir Diário/,
    contexto: true,
    secao: 'diario',
    titulo: /^Diário e evolução$/,
  },
  {
    chave: 'registrar-evolucao',
    cta: /^Registrar evolução/,
    contexto: true,
    secao: 'diario',
    titulo: /^Registrar evolução profissional$/,
    botao: 'Publicar',
    foco: '#ficha-painel :is(input,textarea):visible',
  },
  documentos,
  {
    chave: 'anexar-documento',
    base: documentos.base,
    cta: /^Anexar documento/,
    contexto: true,
    secao: 'documentos',
    titulo: /^Anexar documento$/,
    campos: ['#documento-arquivo', '#documento-categoria', '#documento-audiencia'],
    botao: 'Anexar',
    foco: '#documento-arquivo',
    observar: async (pagina) => {
      await expect(
        pagina.locator('#documento-categoria option').filter({ hasText: 'Laudo' }),
      ).toHaveCount(1);
      await expect(
        pagina.locator('#documento-audiencia option[value="equipe_e_familia"]'),
      ).toHaveCount(1);
    },
  },
  {
    chave: 'meu-turno',
    cta: /^Abrir meu turno/,
    contexto: true,
    secao: 'meu-turno',
    titulo: /^Meu turno$/,
    observar: async (pagina) => {
      await expect(pagina.getByText('Você não tem turno aberto neste caso.')).toBeVisible();
      await expect(pagina.getByRole('button', { name: 'Abrir meu turno' })).toBeDisabled();
    },
  },
  {
    chave: 'pendencia-do-caso',
    titulo: /^Pendências e sinal do acompanhamento$/,
    linha: true,
  },
  {
    chave: 'pendencias',
    cta: /^Ver pendências/,
    titulo: /^Casos$/,
    somenteIntegrado: true,
    observar: async (pagina) => {
      await pagina.waitForURL('**/#carteira/pendencias');
      await expect(
        pagina.locator('#lista-view [data-paciente-id]').filter({ visible: true }).first(),
      ).toBeVisible();
    },
  },
  {
    chave: 'metodo',
    cta: /^(Como funciona|Ver metodologia)/,
    baseHash: '#regras',
    titulo: /^Como funciona e onde pedir ajuda$/,
  },
  {
    chave: 'novo-caso',
    base: /^Novo caso/,
    cta: /^Novo caso/,
    titulo: /^Novo paciente$/,
    perfil: 'administrador',
    campos: ['#patient-name'],
    foco: '#create-title',
  },
  {
    chave: 'rede-de-cuidado',
    cta: /^Ver rede de um caso/,
    contexto: true,
    secao: 'rede',
    titulo: /^Rede de cuidado$/,
  },
  {
    chave: 'equipe',
    menu: true,
    titulo: /^Equipe$/,
    perfil: 'administrador',
  },
];

async function provarAcao(pagina, origem, sessao, viewport, roteiro) {
  const fimDaEntrada = sessao.rede.length;
  let cta;
  let seletor;
  let inicioEscolha;
  if (roteiro.linha) cta = pagina.locator(fila).first();
  else if (roteiro.menu) {
    if (viewport.width < 700)
      await pagina.getByRole('button', { name: 'Mais', exact: true }).click();
    cta = pagina.getByRole('link', { name: 'Equipe', exact: true });
  } else if (!base || roteiro.base) cta = acaoHome(pagina, base ? roteiro.base : roteiro.cta);
  if (cta) {
    await expect(cta).toBeVisible();
    await expect(cta).toBeEnabled();
    const rotulo = await cta.innerText();
    await cta.press('Enter');
    await sessao.estabilizar();
    if (roteiro.contexto) {
      const etapa = pagina
        .locator('#lista-view h1, #lista-view h2')
        .filter({ visible: true })
        .first();
      await expect(etapa).toBeVisible();
      seletor = {
        hash: new URL(pagina.url()).hash,
        titulo: await etapa.innerText(),
        pedidos: redeDoSeletor(sessao, fimDaEntrada),
      };
      if (['registrar-evolucao', 'anexar-documento'].includes(roteiro.chave))
        await foto(pagina, `seletor-${roteiro.chave}-${viewport.width}`);
      inicioEscolha = sessao.rede.length;
      await selecionarCaso(pagina);
    }
    cta = rotulo.replace(/\s+/g, ' ').trim();
  } else {
    await irPara(pagina, origem, roteiro.baseHash ?? `#paciente/${caso.id}/${roteiro.secao}`);
    cta = 'Entrada direta na base';
  }
  if (base) await roteiro.completarBase?.(pagina);
  await roteiro.observar?.(pagina);
  const destino = await observarDestino(pagina, roteiro);
  await sessao.estabilizar();
  const hashEsperado = roteiro.secao && `#paciente/:id/${roteiro.secao}`;
  if (hashEsperado) assert.equal(destino.hash, hashEsperado);
  if (roteiro.chave === 'consultar-documentos')
    await expect(pagina.locator('#documento-arquivo')).not.toBeFocused();
  if (roteiro.chave === 'consultar-diario')
    await expect(
      pagina.locator('#ficha-painel :is(input,textarea):visible').first(),
    ).not.toBeFocused();
  if (roteiro.chave === 'pendencias') {
    assert.ok(
      sessao.rede
        .slice(fimDaEntrada)
        .some(({ caminho, recorte }) => caminho === caminhoLista && recorte === 'abertas'),
    );
  }
  const posEscolha = inicioEscolha === undefined ? undefined : sessao.rede.slice(inicioEscolha);
  if (!base && roteiro.secao === 'diario') {
    const prova = posEscolha.findIndex(
      ({ caminho, status }) => caminho === '/api/pacientes/:id/vinculo' && status === 200,
    );
    const leitura = posEscolha.findIndex(({ caminho }) => caminho === '/api/pacientes/:id/diario');
    assert.ok(
      prova >= 0 && leitura > prova,
      'Escolher o caso confirma o vínculo antes de ler Diário',
    );
    assert.ok(
      posEscolha.every(({ metodo }) => metodo === 'GET'),
      'A intenção Diário não faz escrita',
    );
  }
  if (roteiro.agendaNegada)
    assert.ok(
      sessao.rede
        .slice(fimDaEntrada)
        .some(
          ({ caminho, status }) => caminho === '/api/agenda/google/pendencia' && status === 403,
        ),
    );
  await foto(pagina, `${roteiro.chave}-${viewport.width}`);
  return {
    cta,
    seletor,
    posEscolha,
    destino,
    pedidos: sessao.rede.slice(fimDaEntrada),
  };
}

async function voltarDaTabela(pagina, origem, sessao, viewport) {
  await chegar(pagina, origem, sessao, 'profissional');
  const linha = pagina
    .locator(`.francescato-home-casos a[data-paciente-id="${caso.id}"]`)
    .filter({ visible: true });
  await expect(linha).toBeVisible();
  await linha.scrollIntoViewIfNeeded();
  await linha.focus();
  const antes = await caixa(linha);
  const inicio = sessao.rede.length;
  await pagina.keyboard.press('Enter');
  await pagina.waitForURL(`**/#paciente/${caso.id}/visao`);
  await expect(pagina.locator('#ficha-voltar')).toBeVisible();
  await sessao.estabilizar();
  await pagina.goBack();
  await pagina.waitForURL((url) => !url.hash || url.hash === '#home');
  await expect(linha).toBeFocused();
  await sessao.estabilizar();
  const depois = await caixa(linha);
  await foto(pagina, `retorno-tabela-${viewport.width}`);
  return { antes, depois, pedidos: sessao.rede.slice(inicio) };
}

function redeDoSeletor(sessao, fimDaEntrada) {
  const pedidos = sessao.rede.slice(fimDaEntrada);
  assert.ok(
    pedidos.every(({ porCaso }) => !porCaso),
    'O seletor não pode ler casos antes da escolha',
  );
  return pedidos;
}

async function chegar(pagina, origem, sessao, perfil) {
  await irPara(pagina, origem, '#home');
  if (perfil === 'familia') {
    await pagina.waitForURL(`**/#paciente/${caso.id}/dados`);
    await expect(pagina.getByRole('button', { name: 'Ver plano', exact: true })).toBeVisible();
  } else {
    await expect(pagina.locator(fila).first()).toBeVisible();
  }
  await semOverflow(pagina);
  await sessao.estabilizar();
  if (perfil === 'familia') {
    assert.ok(sessao.rede.every(({ caminho }) => caminho.startsWith('/api/familiar/')));
  } else {
    assert.ok(
      sessao.rede.every(({ porCaso }) => !porCaso),
      'A Home não pode antecipar GET auditado por caso',
    );
  }
}

async function provarEspera(pagina, origem, sessao, viewport) {
  await irPara(pagina, origem, '#home');
  const acao = pagina.locator(fila).first();
  await expect(acao).toBeVisible();
  const medida = await caixa(acao);
  assert.ok(
    medida.naDobra && medida.centroLivre,
    'A fila precisa ficar disponível antes dos auxiliares',
  );
  for (const caminho of [caminhoAgenda, caminhoResumo]) {
    await expect.poll(() => sessao.rede.some((r) => r.caminho === caminho)).toBe(true);
    assert.ok(sessao.rede.some((r) => r.caminho === caminho && r.estado === 'pendente'));
  }
  const cadeia = sessao.rede.slice();
  await foto(pagina, `fila-com-auxiliares-lentos-${viewport.width}`);
  await acao.click();
  await pagina.waitForURL(`**/#paciente/${caso.id}/pendencias`);
  sessao.liberar.resolve();
  await expect(
    pagina.getByRole('heading', { name: 'Pendências e sinal do acompanhamento' }),
  ).toBeVisible();
  await sessao.estabilizar();
  return { medida, pedidos: cadeia };
}

async function diarioComCatalogoLento(pagina, origem, sessao, viewport, evolucao) {
  await chegar(pagina, origem, sessao, 'profissional');
  const inicio = sessao.rede.length;
  await acaoHome(pagina, evolucao ? /^Registrar evolução/ : /^Abrir Diário/).press('Enter');
  await expect(pagina.getByRole('heading', { name: /^Escolher caso para/ })).toBeVisible();
  await sessao.estabilizar();
  const seletor = redeDoSeletor(sessao, inicio);
  const escolha = sessao.rede.length;
  await selecionarCaso(pagina);
  const catalogo = () => sessao.rede.find((r) => r.caminho === '/api/diario/disponibilidade');
  await expect.poll(() => catalogo()?.estado).toBe('pendente');
  await expect(
    pagina.getByRole('heading', { name: 'Diário e evolução', exact: true }),
  ).toBeVisible();
  const publicar = pagina.getByRole('button', { name: 'Publicar', exact: true });
  const campo = pagina.locator('#ficha-painel :is(input,textarea):visible').first();
  if (evolucao) await expect(publicar).toBeHidden();
  else await expect(publicar).toBeEnabled();
  assert.equal(catalogo().estado, 'pendente');
  const antes = { catalogo: catalogo().estado, editorVisivel: await publicar.isVisible() };
  await foto(
    pagina,
    `diario-${evolucao ? 'evolucao' : 'comum'}-catalogo-pendente-${viewport.width}`,
  );
  sessao.liberar.resolve();
  await expect(publicar).toBeEnabled();
  if (evolucao) await expect(campo).toBeFocused();
  else await expect(campo).not.toBeFocused();
  await sessao.estabilizar();
  assert.equal(catalogo().status, 200);
  const depois = { catalogo: catalogo().estado, campo: await caixa(campo) };
  await foto(pagina, `diario-${evolucao ? 'evolucao' : 'comum'}-catalogo-pronto-${viewport.width}`);
  return { antes, depois, seletor, posEscolha: sessao.rede.slice(escolha) };
}

async function provar(navegador, origem, viewport, perfil, executar, opcoes = {}) {
  const manual = http ? await iniciarServidorManual(perfil, opcoes) : undefined;
  const origemDaProva = manual?.origem ?? origem;
  let sessao;
  try {
    sessao = await criarSessao(navegador, origemDaProva, viewport, perfil, opcoes);
    const resultado = await executar(sessao.pagina, sessao, origemDaProva);
    assert.deepEqual(sessao.erros, [], 'Falha de fixture, página ou tentativa de escrita');
    assert.ok(
      sessao.rede.every(({ caminho }) => caminho !== '<externo>'),
      'Rede externa bloqueada',
    );
    return {
      perfil,
      viewport,
      ...resultado,
      rede: sessao.rede,
      ...(manual ? { enderecoSessao: `${origemDaProva}/_francescato` } : {}),
    };
  } finally {
    sessao?.liberar.resolve();
    try {
      await sessao?.contexto.close();
    } finally {
      await manual?.fechar();
    }
  }
}

async function iniciarServidorManual(perfil, { agendaNegada, escritaCadastro }) {
  const extra = agendaNegada
    ? 'agenda-sem-escrita'
    : perfil === 'administrador' && escritaCadastro === false
      ? 'administrador-sem-cadastro'
      : 'normal';
  const filho = spawn(
    process.execPath,
    [
      '--experimental-strip-types',
      'scripts/prova-celular/francescato-manual.mjs',
      build,
      perfil,
      extra,
    ],
    { stdio: ['pipe', 'pipe', 'inherit'] },
  );
  const linhas = createInterface({ input: filho.stdout });
  const terminou = once(filho, 'exit');
  const fechar = async () => {
    filho.kill();
    await terminou;
    linhas.close();
  };
  try {
    const [linha] = await Promise.race([
      once(linhas, 'line', { signal: AbortSignal.timeout(8000) }),
      terminou.then(([codigo]) => assert.fail(`Servidor manual saiu com ${codigo}`)),
    ]);
    const url = new URL(linha.slice(linha.indexOf('http://')));
    assert.equal(url.hostname, '127.0.0.1');
    assert.equal(url.pathname, '/_francescato');
    const bloqueio = await fetch(`${url.origin}/api/sessao`);
    assert.equal(bloqueio.status, 401, 'O servidor manual deve recusar a API sem cookie fictício');
    await bloqueio.body.cancel();
    return { origem: url.origin, fechar };
  } catch (erro) {
    await fechar();
    throw erro;
  }
}

async function chegadaEComposicao(pagina, origem, sessao, viewport) {
  await chegar(pagina, origem, sessao, 'profissional');
  const acao = await caixa(pagina.locator(fila).first());
  const contraste = await contrasteDaFila(pagina);
  assert.ok(contraste.razao >= 4.5, 'O texto da primeira pessoa precisa de contraste de 4,5:1');
  if (viewport.width >= 390) assert.ok(acao.naDobra && acao.centroLivre, 'Primeira ação visível');
  const home = pagina.locator('#home-view');
  await expect(acaoHome(pagina, /^Novo caso/)).toHaveCount(0);
  const composicao = await home.evaluate((no) =>
    [...no.querySelectorAll('h1,h2,h3')].map((e) => ({
      texto: e.textContent.trim(),
      id: e.id,
      y: Math.round(e.getBoundingClientRect().top + window.scrollY),
    })),
  );
  await foto(pagina, `home-${viewport.width}`);
  await foto(pagina, `home-inteira-${viewport.width}`, true);
  return { acao, contraste, composicao };
}

async function negativa(pagina, origem, sessao, perfil) {
  await chegar(pagina, origem, sessao, perfil);
  await expect(acaoHome(pagina, /^Novo caso/)).toHaveCount(0);
  if (perfil === 'familia') {
    await expect(pagina.locator('#home-view')).toBeHidden();
    await expect(
      pagina.getByRole('heading', { name: 'Registrar evolução profissional' }),
    ).toHaveCount(0);
    await expect(pagina.getByRole('heading', { name: 'Anexar documento' })).toHaveCount(0);
    if (!base) {
      await irPara(pagina, origem, '#carteira/registrar-evolucao');
      await pagina.waitForURL('**/#carteira');
      await sessao.estabilizar();
      await expect(
        pagina.getByRole('heading', { name: /Escolher caso para registrar/ }),
      ).toHaveCount(0);
      assert.ok(sessao.rede.every(({ caminho }) => caminho.startsWith('/api/familiar/')));
    }
  }
  await expect(pagina.locator('#cadastro-dialogo')).toBeHidden();
  return { cadastroOculto: true, homeForaDaFamilia: perfil === 'familia' };
}

mkdirSync(saida, { recursive: true });
const servidor = http
  ? undefined
  : await preview({
      configFile: false,
      envDir: false,
      root: resolve('web'),
      preview: { host: '127.0.0.1', port: 0, cors: false },
      build: { outDir: resolve(build) },
    });
try {
  const endereco = servidor?.httpServer.address();
  assert.ok(http || (endereco && typeof endereco !== 'string'));
  const origem =
    typeof endereco === 'object' && endereco ? `http://127.0.0.1:${endereco.port}` : undefined;
  const navegador = await chromium.launch();
  try {
    const resultado = {
      sha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      modo,
      atraso,
      chromium: navegador.version(),
      node: process.version,
      amostras: [],
      falhas: [],
    };
    const acoesHttp = new Set([
      'negativa',
      'ver-agenda',
      'agendar-compromisso',
      'agenda-sem-escrita',
      'consultar-diario',
      'registrar-evolucao',
      'consultar-documentos',
      'anexar-documento',
      'meu-turno',
      'novo-caso',
    ]);
    const salvar = async (chave, viewport, perfil, executar, opcoes) => {
      if (acaoSelecionada && chave !== acaoSelecionada) return;
      if (http && !acoesHttp.has(chave)) return;
      try {
        const linha = await provar(navegador, origem, viewport, perfil, executar, opcoes);
        resultado.amostras.push({ chave, ...linha });
        console.log(`${chave} · ${perfil} · ${viewport.width}: concluído`);
      } catch (erro) {
        resultado.falhas.push({ chave, perfil, viewport, erro: semId(erro.message) });
        console.error(`${chave} · ${perfil} · ${viewport.width}: ${semId(erro.message)}`);
      }
      writeFileSync(join(saida, 'prova.json'), `${JSON.stringify(resultado, null, 2)}\n`);
    };
    for (const viewport of http ? formatos : [...formatos, menor]) {
      await salvar('home', viewport, 'profissional', (pagina, sessao, enderecoDaProva) =>
        chegadaEComposicao(pagina, enderecoDaProva, sessao, viewport),
      );
      for (const perfil of ['familia', 'administrador'])
        await salvar(
          'negativa',
          viewport,
          perfil,
          async (pagina, sessao, enderecoDaProva) => {
            const resultado = await negativa(pagina, enderecoDaProva, sessao, perfil);
            if (http) await foto(pagina, `negativa-${perfil}-${viewport.width}`);
            return resultado;
          },
          { escritaCadastro: false },
        );
      if (viewport.width === menor.width) continue;
      await salvar(
        'auxiliares-lentos',
        viewport,
        'profissional',
        (pagina, sessao, enderecoDaProva) =>
          provarEspera(pagina, enderecoDaProva, sessao, viewport),
        { lenta: true },
      );
      if (!base)
        await salvar(
          'retorno-tabela',
          viewport,
          'profissional',
          (pagina, sessao, enderecoDaProva) =>
            voltarDaTabela(pagina, enderecoDaProva, sessao, viewport),
        );
      if (!base && !http)
        for (const evolucao of [false, true])
          await salvar(
            evolucao ? 'diario-evolucao-lento' : 'diario-comum-lento',
            viewport,
            'profissional',
            (pagina, sessao, enderecoDaProva) =>
              diarioComCatalogoLento(pagina, enderecoDaProva, sessao, viewport, evolucao),
            { diarioLento: true },
          );
      for (const roteiro of roteiros) {
        if (base && roteiro.somenteIntegrado) continue;
        const perfil = roteiro.perfil ?? 'profissional';
        await salvar(
          roteiro.chave,
          viewport,
          perfil,
          async (pagina, sessao, enderecoDaProva) => {
            await chegar(pagina, enderecoDaProva, sessao, perfil);
            return provarAcao(pagina, enderecoDaProva, sessao, viewport, roteiro);
          },
          { turno: roteiro.chave === 'meu-turno', agendaNegada: roteiro.agendaNegada },
        );
      }
    }
    assert.ok(resultado.amostras.length > 0, 'Nenhuma ação foi exercitada');
    assert.equal(resultado.falhas.length, 0, 'Confira as falhas em prova.json');
  } finally {
    await navegador.close();
  }
} finally {
  await servidor?.close();
}
