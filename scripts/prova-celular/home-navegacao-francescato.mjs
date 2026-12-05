import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import {
  acessoFixture,
  atrasoDaResposta,
  caminhoLista,
  caminhoResumo,
  caso,
  cookieFixture,
  exigeTransporteFixture,
  fluxoFixture,
  obterResposta,
  transporteFixtureValido,
} from './francescato-fixture.mjs';

const [build, saida, modo] = process.argv.slice(2);
assert.ok(
  build && saida && ['--base', '--integrado'].includes(modo),
  'Uso: home-navegacao-francescato.mjs BUILD SAIDA --base|--integrado',
);

const fila = '#home-view .francescato-home-fila a[href^="#paciente/"]';
const primeiraLinha = '#lista-view .francescato-casos :is(button, a)[data-paciente-id]';
const formatos = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 320, height: 740 },
];
const atraso = 300;
const mascaraId = (caminho) => caminho.replace(/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/gi, ':id');

async function fotografar(pagina, nome) {
  await pagina.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((pronto) => requestAnimationFrame(() => requestAnimationFrame(pronto)));
  });
  await pagina.screenshot({ path: join(saida, `${nome}.png`), animations: 'disabled' });
}

async function medidasDaTela(pagina, seletorAcao) {
  return pagina.evaluate((seletor) => {
    const medir = (item) => {
      if (!item?.checkVisibility({ visibilityProperty: true })) return null;
      const { x, y, width, height, right, bottom } = item.getBoundingClientRect();
      if (!width || !height) return null;
      const estilo = getComputedStyle(item);
      return {
        x,
        y,
        width,
        height,
        cor: estilo.color,
        fundo: estilo.backgroundColor,
        imagemDeFundo: estilo.backgroundImage !== 'none',
        borda: estilo.borderColor,
        contorno: estilo.outlineColor,
        fonte: estilo.fontFamily,
        tamanhoFonte: estilo.fontSize,
        centroLivre: item.contains(document.elementFromPoint(x + width / 2, y + height / 2)),
        naDobra: x >= 0 && y >= 0 && right <= innerWidth && bottom <= innerHeight,
      };
    };
    const medirSeletor = (alvo) => medir(document.querySelector(alvo));
    const links = [
      ...document.querySelectorAll('.casca-lateral .casca-destino, .casca-barra-movel a'),
    ]
      .filter((link) => link.getClientRects().length)
      .map((link) => ({
        rotulo: link.getAttribute('aria-label') || link.textContent.trim(),
        hash: link.getAttribute('href'),
        ativo: link.getAttribute('aria-current') === 'page',
        estilo: medir(link),
      }));
    return {
      viewport: [innerWidth, innerHeight],
      excessoHorizontal:
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      pagina: medirSeletor('body'),
      header: medirSeletor('.casca-topbar'),
      busca: medirSeletor('.casca-busca-abrir, .casca-busca-forma'),
      identidadeDesktop: medirSeletor('.casca-identidade-desktop'),
      menuMobile: medirSeletor('#toggle-sidebar'),
      marcaMobile: medirSeletor('.casca-identidade-movel'),
      avisos: medirSeletor('#avisos-sino'),
      conta: medirSeletor('.casca-conta summary'),
      lateral: medirSeletor('.casca-lateral'),
      barraMobile: medirSeletor('.casca-barra-movel'),
      hero: medirSeletor('.francescato-hero'),
      titulo: medirSeletor('#home-saudacao'),
      painel: medirSeletor('.francescato-home-fila'),
      primeiroAtalho: medirSeletor('#home-view a[href="#carteira"]'),
      acao: [...document.querySelectorAll(seletor)].map(medir).find(Boolean) ?? null,
      fontes: [
        ...new Set(
          [...document.fonts]
            .filter(({ status }) => status === 'loaded')
            .map(({ family }) => family),
        ),
      ].sort(),
      links,
    };
  }, seletorAcao);
}

function semOverflow(medidas) {
  assert.equal(medidas.excessoHorizontal, 0, 'A página ultrapassou a largura do viewport');
}

async function focoVisivel(locator) {
  return locator.evaluate((elemento) => {
    const estilo = getComputedStyle(elemento.closest('.casca-busca-campo') ?? elemento);
    return (
      elemento.matches(':focus-visible') &&
      ((estilo.outlineStyle !== 'none' && Number.parseFloat(estilo.outlineWidth) > 0) ||
        estilo.boxShadow !== 'none')
    );
  });
}

async function chegarComTab(pagina, alvo) {
  for (let passo = 0; passo < 60; passo++) {
    if (await alvo.evaluate((no) => no === document.activeElement)) return passo;
    await pagina.keyboard.press('Tab');
  }
  assert.fail('O acionador ficou fora do percurso por Tab');
}

async function verificarBusca(pagina, rede, formato, perfil, destino) {
  const busca = pagina.locator('.casca-topbar').getByRole('search', { name: 'Destinos' });
  if (modo === '--base' || perfil === 'familia') {
    await expect(busca).toHaveCount(0);
    return { disponivel: false };
  }
  const touch = formato.width < 700;
  const campo = busca.getByRole('searchbox', { name: 'Buscar no Francescato' });
  const abrir = touch ? busca.getByRole('button', { name: 'Buscar no Francescato' }) : campo;
  const resultados = busca.locator('.casca-busca-resultados');
  const escopo = resultados.getByText('Digite pelo menos dois caracteres.');
  const estadoVazio = resultados.getByText('Nada encontrado.');
  const resultado = (nome) => resultados.getByRole('link', { name: nome, exact: true });
  const agir = touch ? (alvo) => alvo.tap() : (alvo) => alvo.click();
  const etapas = [];
  const capturar = (estado) => fotografar(pagina, `${perfil}-busca-${estado}-${formato.width}`);

  const intervalo = async (etapa, interacao) => {
    const inicio = rede.length;
    await interacao();
    // Inclui pedidos iniciados após debounce ou no próximo quadro.
    await esperar(600);
    const pedidos = rede.slice(inicio);
    const buscaDigitada = [
      'digitar-com-resultado',
      'buscar-area-administrativa',
      'digitar-sem-resultado',
    ].includes(etapa);
    if (buscaDigitada) assert.ok(pedidos.length > 0, `Busca ausente na etapa ${etapa}`);
    assert.ok(
      pedidos.every(
        ({ caminho, metodo }) => buscaDigitada && caminho === '/api/busca' && metodo === 'POST',
      ),
      `Rede inesperada na etapa ${etapa}`,
    );
    etapas.push({ etapa, pedidos });
  };

  let tab;
  // A partir do menu no celular, Tab alcança a lupa sem atravessar os links
  // da fila, que já antecipam chunks locais ao receber foco.
  if (touch) await pagina.locator('#toggle-sidebar').focus();
  await intervalo('abrir-teclado', async () => {
    tab = await chegarComTab(pagina, abrir);
    assert.ok(await focoVisivel(abrir), 'Acionador da busca com foco visível');
    if (touch) await pagina.keyboard.press('Enter');
    await expect(campo).toBeFocused();
    await expect(campo).toHaveAccessibleDescription('Digite pelo menos dois caracteres.');
    await expect(escopo).toBeVisible();
    semOverflow(await medidasDaTela(pagina, fila));
  });
  await capturar('aberta');

  await intervalo('digitar-com-resultado', async () => {
    await campo.pressSequentially(destino);
    await expect(resultado(destino)).toBeVisible();
  });
  await intervalo('buscar-area-administrativa', async () => {
    await campo.fill('Configuração');
    await expect(estadoVazio).toBeVisible();
    await expect(resultado('Configuração')).toHaveCount(0);
  });
  await intervalo('digitar-sem-resultado', async () => {
    await campo.fill('zzz-destino-inexistente');
    await expect(estadoVazio).toBeVisible();
  });
  await capturar('vazia');
  await intervalo('fechar-escape', async () => {
    await pagina.keyboard.press('Escape');
    await expect(resultados).toBeHidden();
    await expect(abrir).toBeFocused();
    assert.ok(await focoVisivel(abrir), 'Escape restaura a indicação de foco');
  });
  await capturar('foco-restaurado');

  if (touch) {
    await intervalo('abrir-toque', async () => {
      await abrir.tap();
      await expect(campo).toHaveValue('');
      await expect(escopo).toBeVisible();
    });
    await intervalo('fechar-toque', async () => {
      await busca.getByRole('button', { name: 'Fechar busca' }).tap();
      await expect(campo).toBeHidden();
    });
  }

  const candidato = resultado(destino);
  await intervalo('reabrir-e-filtrar', async () => {
    await agir(abrir);
    await expect(campo).toHaveValue('');
    await campo.fill(destino);
    await expect(candidato).toBeVisible();
    if (!touch) {
      await pagina.keyboard.press('Enter');
      await expect(candidato).toBeFocused();
    }
  });

  const inicio = rede.length;
  if (touch) await candidato.tap();
  else await pagina.keyboard.press('Enter');
  await pagina.waitForURL('**/#carteira');
  await expect(resultados).toBeHidden();
  await expect(pagina.locator(primeiraLinha).first()).toBeVisible();
  await esperar(atraso * 2);
  const navegacao = rede.slice(inicio);
  const api = navegacao.filter(({ caminho }) => caminho.startsWith('/api/'));
  assert.ok(
    api.some(({ caminho }) => caminho === caminhoLista),
    'Casos consulta a página',
  );
  assert.ok(
    api.every(
      ({ metodo, caminho, status }) =>
        metodo === 'GET' && [caminhoLista, caminhoResumo].includes(caminho) && status === 200,
    ),
    'Casos consulta somente a página e o resumo já autorizados desta fixture',
  );
  return { disponivel: true, tab, etapas, navegacao };
}

async function verificarMais(pagina, formato, perfil) {
  if (formato.width > 700) return null;
  const mais = pagina
    .locator('.casca-barra-movel')
    .getByRole('button', { name: 'Mais', exact: true });
  await expect(mais).toBeVisible();
  const { width, height } = await mais.boundingBox();
  assert.ok(width >= 44 && height >= 44, 'Mais deve ter área útil de 44 × 44 px');
  await mais.tap();
  const gaveta = pagina.getByRole('dialog');
  await expect(gaveta).toBeVisible();
  const destinos = await gaveta.locator('.casca-destino').allTextContents();
  // O realce nativo do toque ainda pode estar visível sobre a folha recém-aberta.
  await esperar(350);
  await fotografar(pagina, `${perfil}-mais-${formato.width}`);
  semOverflow(await medidasDaTela(pagina, fila));
  await pagina.keyboard.press('Escape');
  await expect(gaveta).toBeHidden();
  await expect(mais).toBeFocused();
  return { width, height, destinos };
}

async function provar(navegador, origem, formato, perfil) {
  const touch = formato.width < 700;
  const profissional = perfil === 'profissional';
  const contexto = await navegador.newContext({
    viewport: formato,
    isMobile: touch,
    hasTouch: touch,
    serviceWorkers: 'block',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  try {
    await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true, sameSite: 'Lax' }]);
    const pagina = await contexto.newPage();
    pagina.setDefaultTimeout(6000);
    const rede = [];
    const registros = new Map();
    const falhas = [];
    pagina.on('pageerror', (erro) => falhas.push(erro.name));
    pagina.on('request', (pedido) => {
      const url = new URL(pedido.url());
      const registro = {
        metodo: pedido.method(),
        caminho: url.origin === origem ? mascaraId(url.pathname) : '<externo>',
      };
      rede.push(registro);
      registros.set(pedido, registro);
    });
    pagina.on('response', (resposta) => {
      registros.get(resposta.request()).status = resposta.status();
    });
    await pagina.route('**/*', async (rota) => {
      const pedido = rota.request();
      const url = new URL(pedido.url());
      if (url.origin !== origem) return rota.abort();
      if (!url.pathname.startsWith('/api/')) return rota.continue();
      if (
        exigeTransporteFixture(url.pathname) &&
        !transporteFixtureValido(url.pathname, await pedido.allHeaders(), perfil)
      ) {
        falhas.push(`Transporte divergente para ${mascaraId(url.pathname)}`);
        return rota.fulfill({ status: 401 });
      }
      const cenario = { perfil, atraso, extra: 'normal' };
      const fixture = obterResposta(url, pedido.method(), cenario);
      if (!fixture) falhas.push(`Sem fixture para ${mascaraId(url.pathname)}`);
      await esperar(atrasoDaResposta(url, cenario));
      if (pedido.failure()) return;
      await rota.fulfill({ status: fixture?.status ?? 404, json: fixture?.corpo ?? {} });
    });
    await pagina.addInitScript(
      ({ modo, chaveFluxo, sessao, fluxo }) => {
        sessionStorage.setItem('modo-acesso', modo);
        sessionStorage.setItem(chaveFluxo, fluxo);
        sessionStorage.setItem(`sessao-${modo}`, sessao);
      },
      { ...acessoFixture(perfil), fluxo: fluxoFixture },
    );

    await pagina.goto(`${origem}/#home`);
    const acao = profissional ? fila : '#ficha-painel :is(button, a)';
    if (profissional) await expect(pagina.locator(acao).first()).toBeVisible();
    else {
      await pagina.waitForURL(`**/#paciente/${caso.id}/dados`);
      await expect(pagina.getByRole('button', { name: 'Ver plano', exact: true })).toBeVisible();
    }
    await pagina.waitForLoadState('networkidle');
    await fotografar(pagina, `${perfil}-chegada-${formato.width}`);
    const tela = await medidasDaTela(pagina, acao);
    semOverflow(tela);
    if (profissional) {
      const acaoNaDobra = formato.width === 320 ? tela.primeiroAtalho : tela.acao;
      assert.ok(acaoNaDobra?.naDobra && acaoNaDobra?.centroLivre, 'Primeira ação visível e livre');
    }
    assert.equal(tela.links.filter(({ ativo }) => ativo).length, 1, 'Um destino ativo na chegada');

    const chegadaApi = rede.filter(({ caminho }) => caminho.startsWith('/api/'));
    const mais = await verificarMais(pagina, formato, perfil);
    const destinoDaBusca = profissional
      ? tela.links.find(({ hash }) => hash === '#carteira').rotulo
      : 'Meu acompanhamento';
    const busca = await verificarBusca(pagina, rede, formato, perfil, destinoDaBusca);
    let destinoAtivo;
    if (profissional) {
      if (modo === '--base') {
        const casos = pagina
          .locator(':is(.casca-lateral, .casca-barra-movel)')
          .locator('a[href="#carteira"]');
        await (touch ? casos.tap() : casos.click());
        await pagina.waitForURL('**/#carteira');
        await expect(pagina.locator(primeiraLinha).first()).toBeVisible();
      }
      await pagina.waitForLoadState('networkidle');
      await fotografar(pagina, `${perfil}-casos-ativo-${formato.width}`);
      const destino = await medidasDaTela(pagina, primeiraLinha);
      semOverflow(destino);
      destinoAtivo = destino.links
        .filter(({ ativo }) => ativo)
        .map(({ rotulo, hash }) => ({ rotulo, hash }));
      assert.deepEqual(
        destinoAtivo.map(({ hash }) => hash),
        ['#carteira'],
      );
    }

    const antesDaNegativa = rede.length;
    await pagina.evaluate(() => {
      location.hash = '#administracao/configuracao';
    });
    const abaAdministrativa = pagina.locator('#administracao-abas a[aria-current="page"]');
    const carteiraOuHome = pagina.locator('#lista-view, #home-view').filter({ visible: true });
    // A fixture profissional concede Financeiro. O roteador pode substituir
    // Configuração pela primeira área permitida mesmo mantendo o fragmento pedido.
    await expect(
      profissional ? abaAdministrativa.or(carteiraOuHome).first() : carteiraOuHome.first(),
    ).toBeVisible();
    await esperar(atraso * 2);
    const negativa = {
      hash: mascaraId(new URL(pagina.url()).hash),
      areaAberta: await abaAdministrativa.getAttribute('href', { timeout: 200 }).catch(() => null),
      rede: rede.slice(antesDaNegativa),
    };
    assert.ok(
      !negativa.areaAberta || (profissional && negativa.areaAberta === '#administracao/financeiro'),
    );
    await expect(
      pagina.locator('#administracao-abas a[href="#administracao/configuracao"]'),
    ).toBeHidden();
    assert.ok(
      negativa.rede.every(({ caminho }) => !caminho.startsWith('/api/admin')),
      'O perfil sem capacidade não pode consultar a API administrativa',
    );
    if (!profissional) {
      assert.ok(
        rede.every(
          ({ caminho }) => !caminho.startsWith('/api/') || caminho.startsWith('/api/familiar/'),
        ),
        'A família usa somente as rotas familiares',
      );
    }
    assert.deepEqual(falhas, [], 'Falhas do navegador, fixture ou transporte');
    assert.ok(
      rede.every(({ caminho }) => caminho !== '<externo>'),
      'Nenhuma rede externa',
    );
    return { perfil, width: formato.width, tela, chegadaApi, busca, mais, destinoAtivo, negativa };
  } finally {
    await contexto.close();
  }
}

mkdirSync(saida, { recursive: true });
const servidor = await preview({
  configFile: false,
  envDir: false,
  root: resolve('web'),
  preview: { host: '127.0.0.1', port: 0, cors: false },
  build: { outDir: resolve(build) },
});
try {
  const endereco = servidor.httpServer.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const navegador = await chromium.launch();
  try {
    const resultado = {
      sha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      chromium: navegador.version(),
      node: process.version,
      fixture: 'francescato-fixture.mjs',
      atraso,
      modo,
      amostras: [],
    };
    for (const formato of formatos) {
      for (const perfil of ['profissional', 'familia']) {
        resultado.amostras.push(
          await provar(navegador, `http://127.0.0.1:${endereco.port}`, formato, perfil),
        );
        console.log(`${perfil} ${formato.width}px: concluído`);
        writeFileSync(join(saida, 'interacoes.json'), `${JSON.stringify(resultado, null, 2)}\n`);
      }
    }
  } finally {
    await navegador.close();
  }
} finally {
  await servidor.close();
}
