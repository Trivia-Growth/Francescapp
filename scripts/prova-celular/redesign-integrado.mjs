import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import AxeBuilder from '@axe-core/playwright';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { envelope, id, USUARIO_ID } from '../../web/fixtures/comum.ts';
import { dados } from '../../web/fixtures/despachante.ts';
import { criarFixtureRica, rotaListaRica } from './casos-francescato-rico-fixture.mjs';
import { erroDetalhe, iniciarDetalhe, responderDetalhe } from './detalhe-francescato-fixture.mjs';
import {
  acessoFixture,
  caso,
  cookieFixture,
  fluxoFixture,
  objetivo,
} from './francescato-fixture.mjs';
import { instalarPortal, pessoas } from './portal-familia-fixture-ui.mjs';

const [build, saida, recorte] = process.argv.slice(2);
if (!build || !saida || (recorte && !['complemento', 'dobra'].includes(recorte)))
  throw new Error('Uso: redesign-integrado.mjs BUILD SAÍDA [complemento|dobra]');
await mkdir(saida);

const larguras = [320, 390, 768, 1024, 1440];
const ficha = `#paciente/${caso.id}`;
const api = `/api/pacientes/${caso.id}`;
const retrato = (
  await readFile(new URL('./fixtures/retrato-familia-ficticio.webp', import.meta.url))
).toString('base64');
const nomeLongo =
  'Mariana da Conceição Figueiredo dos Santos e Albuquerque — representante fictícia de acompanhamento';
const turno = {
  paciente_id: caso.id,
  turno_id: id(76, 1),
  profissional_usuario_id: USUARIO_ID,
  situacao: 'aberto',
  aberto_em: '2026-12-04T12:00:00Z',
  encerrado_em: null,
  versao: 1,
  parametros: {
    duracao_padrao_minutos: 180,
    tolerancia_atraso_minutos: 10,
    tratamento_nao_encerrado: 'sinalizar_pendencia',
  },
};
const profissional = 'Ana Fictícia';
const encontro = 'Terapia ocupacional';
const relato = 'Leitura acompanhada com pausas e escolha do livro em família.';
const carteiraRica = await criarFixtureRica();
const registro = { profissional, instante: '2026-12-04T13:00:00Z', descricao: relato };
const acompanhamento = {
  identidade: { foto: retrato, idade: 8, condicao: 'TEA', modalidade: 'Domiciliar' },
  compromissos: [
    {
      id: id(88, 1),
      titulo: encontro,
      inicio: '2026-12-04T17:30:00Z',
      fim: '2026-12-04T18:20:00Z',
      profissional,
    },
  ],
  recados: [{ id: id(89, 1), instante: registro.instante, texto: relato }],
  retorno: null,
};

const superficies = [
  {
    nome: 'central',
    papel: 'case_manager',
    hash: '#home',
    moldura: '#home-view',
    acao: (p) => p.locator('.francescato-home-fila a[href^="#paciente/"]').first(),
  },
  {
    nome: 'carteira',
    papel: 'profissional',
    hash: '#carteira',
    moldura: '#lista-view',
    acao: (p) => p.locator('#lista-view .francescato-casos button[data-paciente-id]').first(),
  },
  {
    nome: 'ficha',
    papel: 'case_manager',
    hash: `${ficha}/visao`,
    moldura: '#ficha-title',
    acao: (p) => p.getByRole('button', { name: 'Alterar etapa', exact: true }),
  },
  {
    nome: 'familia',
    papel: 'familia',
    hash: '',
    moldura: '#ficha-title',
    acao: (p) => p.getByRole('link', { name: 'Contar como foi o dia', exact: true }),
  },
  {
    nome: 'turno',
    papel: 'profissional',
    hash: `${ficha}/meu-turno`,
    moldura: '#ficha-title',
    acao: (p) => p.getByRole('button', { name: 'Passagem e encerramento', exact: true }),
  },
  {
    nome: 'configuracao',
    papel: 'administrador',
    hash: '#administracao/configuracao',
    moldura: '#administracao-conteudo h2',
    acao: (p) => p.getByLabel('Pasta raiz dos documentos', { exact: true }),
  },
  {
    nome: 'equipe',
    papel: 'administrador',
    hash: '#administracao/equipe',
    moldura: '#administracao-conteudo h2',
    acao: (p) => p.getByRole('link', { name: /Convidar alguém/ }),
  },
];

const servidor = await preview({
  configFile: false,
  build: { outDir: resolve(build) },
  preview: { host: '127.0.0.1', port: 0, cors: false },
});
const origem = `http://127.0.0.1:${servidor.httpServer.address().port}`;
const navegador = await chromium.launch();
const medidas = [];
const acessibilidade = [];
const latencia = [];

function recursosMedidos() {
  return performance.getEntriesByType('resource').map((item) => {
    const caminho = new URL(item.name).pathname.replace(
      /[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/gi,
      ':id',
    );
    return {
      caminho,
      inicio: item.startTime,
      fim: item.responseEnd,
      bytesTransferidos: item.transferSize,
    };
  });
}

async function instalarEquipe(contexto, papel, opcoes) {
  const cenario = iniciarDetalhe(papel);
  const acesso = acessoFixture(cenario.perfil);
  await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true }]);
  await contexto.addInitScript(
    ({ modo, chaveFluxo, sessao, fluxo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(chaveFluxo, fluxo);
      sessionStorage.setItem(`sessao-${modo}`, sessao);
    },
    { ...acesso, fluxo: fluxoFixture },
  );
  const sucesso = (dado) => ({ status: 200, corpo: envelope(dado) });
  const respostas = new Map([
    [`${api}/retrato-equipe`, { foto: opcoes.semRetrato ? null : retrato }],
    [
      `${api}/previa-relatos`,
      [
        {
          diario_registro_id: id(67, 8),
          instante: registro.instante,
          autor: { id: id(19, 1), nome: profissional },
          trecho: relato,
        },
      ],
    ],
    [`${api}/turnos/atual`, turno],
    [`${api}/turnos/ultimo`, turno],
    [
      `${api}/turnos/${turno.turno_id}/passagem`,
      {
        propria: null,
        area_passagem: 'Acompanhamento',
        recebimento: null,
        identidades: [],
        anterior: null,
      },
    ],
    ['/api/turnos/barreira', { epoca: 1, reserva: null, resultado_pendente: null }],
  ]);
  await contexto.route('**/*', async (rota) => {
    const pedido = rota.request();
    const url = new URL(pedido.url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    const caminho = url.pathname;
    const metodo = pedido.method();
    if (opcoes.atraso) await esperar(opcoes.atraso);
    let resposta;
    if (carteiraRica.atende(caminho))
      resposta = carteiraRica.responder(url, metodo, cenario, pedido.postDataJSON());
    else if (metodo === 'GET' && respostas.has(caminho)) resposta = sucesso(respostas.get(caminho));
    else {
      const dadoAdmin =
        papel === 'administrador' && metodo === 'GET'
          ? dados(caminho, url.searchParams)
          : undefined;
      resposta =
        dadoAdmin === undefined || caminho === '/api/pacientes'
          ? (responderDetalhe(url, metodo, cenario) ?? erroDetalhe('nao_encontrado'))
          : sucesso(dadoAdmin);
    }
    if (opcoes.nomeLongo && resposta.status === 200) {
      const alongar = (pessoa) =>
        pessoa.id === caso.id
          ? { ...pessoa, nome: nomeLongo, nome_preferencia: nomeLongo }
          : pessoa;
      if (caminho === api) resposta = sucesso(alongar(resposta.corpo.dados));
      if (caminho === '/api/pacientes' || caminho === rotaListaRica) {
        const { itens, ...pagina } = resposta.corpo.dados;
        resposta = sucesso({ ...pagina, itens: itens.map(alongar) });
      }
    }
    await rota.fulfill({ status: resposta.status, json: resposta.corpo });
  });
}

async function abrir(superficie, largura, executar, opcoes = {}) {
  const movel = largura < 600;
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: opcoes.altura ?? (movel ? 844 : 900) },
    isMobile: movel,
    hasTouch: movel,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'block',
    reducedMotion: opcoes.reducedMotion ?? 'reduce',
  });
  try {
    if (superficie.papel === 'familia') {
      const vinculos = opcoes.nomeLongo
        ? [{ ...pessoas[0], nome: nomeLongo, nome_preferencia: nomeLongo }]
        : undefined;
      await instalarPortal(contexto, origem, {
        pessoas: vinculos,
        acompanhamento: opcoes.semRetrato
          ? { ...acompanhamento, identidade: { ...acompanhamento.identidade, foto: null } }
          : acompanhamento,
        ultimoTurno: registro,
      });
    } else await instalarEquipe(contexto, superficie.papel, opcoes);
    if (superficie.papel === 'familia' && opcoes.atraso) {
      await contexto.route(`${origem}/api/**`, async (rota) => {
        await esperar(opcoes.atraso);
        await rota.fallback();
      });
    }
    const pagina = await contexto.newPage();
    if (opcoes.areaSegura) {
      const cdp = await contexto.newCDPSession(pagina);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: opcoes.areaSegura });
    }
    if (!opcoes.medir) await pagina.clock.setFixedTime(new Date('2026-12-04T15:00:00Z'));
    await pagina.addInitScript(() => {
      globalThis.deslocamento = 0;
      new PerformanceObserver((lista) => {
        for (const item of lista.getEntries())
          if (!item.hadRecentInput) globalThis.deslocamento += item.value;
      }).observe({ type: 'layout-shift', buffered: true });
    });
    const pedidos = [];
    const erros = [];
    pagina.on('response', (r) => {
      const caminho = new URL(r.url()).pathname;
      if (caminho.startsWith('/api/'))
        pedidos.push({
          caminho: caminho.replace(/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/gi, ':id'),
          metodo: r.request().method(),
          status: r.status(),
        });
    });
    pagina.on('pageerror', (erro) => erros.push(erro.name));
    await pagina.goto(`${origem}/${superficie.hash}`, { waitUntil: 'commit' });
    const moldura = pagina.locator(superficie.moldura).first();
    await expect(moldura).toBeVisible();
    const molduraMs = await pagina.evaluate(() => performance.now());
    const acao = superficie.acao(pagina);
    await expect(acao).toBeVisible();
    await expect(acao).toBeEnabled();
    const acaoMs = await pagina.evaluate(() => performance.now());
    await executar({ pagina, acao, molduraMs, acaoMs, pedidos });
    expect(erros).toEqual([]);
  } finally {
    await contexto.close();
  }
}

async function estadoVisual(pagina, acao) {
  await pagina.evaluate(() => document.fonts.ready);
  const layout = await pagina.evaluate(() => {
    const raiz = document.documentElement;
    const segura = document.createElement('span');
    segura.style.paddingBottom = 'env(safe-area-inset-bottom)';
    document.body.append(segura);
    const areaSeguraPx = Number.parseFloat(getComputedStyle(segura).paddingBottom);
    segura.remove();
    const barra = document.querySelector('.casca-barra-movel');
    const limite = barra?.getBoundingClientRect().top;
    return {
      viewport: raiz.clientWidth,
      larguraDocumento: raiz.scrollWidth,
      areaSeguraPx,
      dobra: limite && barra.getClientRects().length ? limite : innerHeight,
      fontes: [
        ...new Set(
          [...document.fonts]
            .filter((fonte) => fonte.status === 'loaded')
            .map(({ family }) => family.replaceAll('"', '')),
        ),
      ],
      selecoes: [...document.querySelectorAll('[aria-current], [aria-selected="true"]')]
        .filter((no) => no.getClientRects().length)
        .map((no) => no.textContent.trim()),
      imagens: [...document.images]
        .filter((img) => img.getClientRects().length)
        .map((img) => ({
          fonte: /^(data|blob):/.test(img.currentSrc)
            ? 'imagem publicada fictícia'
            : new URL(img.currentSrc || img.src, location.href).pathname,
          decodificada: img.complete && img.naturalWidth > 0,
        })),
    };
  });
  return { ...layout, acao: await acao.boundingBox() };
}

async function medirTeclado(pagina) {
  const passos = [];
  for (let i = 0; i < 18; i++) {
    await pagina.keyboard.press('Tab');
    const foco = await pagina.evaluate(() => {
      const no = document.activeElement;
      if (no === document.body) return null;
      const temIndicador = (elemento) => {
        if (!elemento) return false;
        const estilo = getComputedStyle(elemento);
        return estilo.outlineStyle !== 'none' || estilo.boxShadow !== 'none';
      };
      const { x, y, width, height, bottom } = no.getBoundingClientRect();
      const topoVisivel = Math.max(y, 0);
      const baseVisivel = Math.min(bottom, innerHeight);
      const pontos = [topoVisivel + 2, (topoVisivel + baseVisivel) / 2, baseVisivel - 2];
      return {
        tipo: no.tagName.toLowerCase(),
        rotulo: no.getAttribute('aria-label') ?? no.textContent.trim().slice(0, 100),
        indicador: temIndicador(no) || temIndicador(no.closest('.casca-busca-campo:focus-within')),
        altura: height,
        coberto: !pontos.some((posicao) =>
          no.contains(document.elementFromPoint(x + width / 2, posicao)),
        ),
      };
    });
    if (foco) passos.push(foco);
  }
  return passos;
}

try {
  if (recorte === 'dobra') {
    const dobras = [];
    for (const superficie of superficies.filter(
      ({ nome }) => nome === 'ficha' || nome === 'turno',
    )) {
      await abrir(superficie, 390, async ({ pagina, acao }) => {
        await pagina.waitForLoadState('networkidle');
        await expect(pagina.locator('.casca-barra-movel')).toBeVisible();
        const { dobra, acao: caixa } = await estadoVisual(pagina, acao);
        if (!caixa) throw new Error(`Ação de ${superficie.nome} sem caixa de layout.`);
        const rolagem = await pagina.evaluate(() => scrollY);
        const inicio = caixa.y;
        const fim = inicio + caixa.height;
        dobras.push({ tela: superficie.nome, inicio, fim, altura: caixa.height, dobra, rolagem });
        await pagina.screenshot({
          path: join(saida, `${superficie.nome}-390.png`),
          animations: 'disabled',
        });
      });
    }
    await writeFile(join(saida, 'dobra.json'), `${JSON.stringify(dobras, null, 2)}\n`);
    for (const { tela, inicio, fim, altura, dobra, rolagem } of dobras) {
      expect(rolagem, tela).toBe(0);
      expect(inicio, tela).toBeGreaterThanOrEqual(0);
      expect(altura, tela).toBeGreaterThanOrEqual(44);
      expect(fim, tela).toBeLessThanOrEqual(dobra);
    }
  } else if (recorte === 'complemento') {
    const plano = {
      nome: 'plano',
      papel: 'case_manager',
      hash: `${ficha}/plano`,
      moldura: '#ficha-title',
      acao: (p) => p.getByText(objetivo, { exact: true }),
    };
    await abrir(plano, 390, async ({ pagina, acao }) => {
      const estado = pagina
        .getByText('Em andamento', { exact: false })
        .filter({ visible: true })
        .first();
      await expect(estado).toBeVisible();
      const visual = await estadoVisual(pagina, acao);
      acessibilidade.push({
        tela: 'plano',
        largura: 390,
        ...visual,
        estado: await estado.boundingBox(),
      });
      await pagina.screenshot({ path: join(saida, 'plano-390.png') });
    });
    for (const superficie of superficies) {
      await abrir(
        superficie,
        844,
        async ({ pagina, acao }) => {
          const visual = await estadoVisual(pagina, acao);
          expect(visual.larguraDocumento).toBe(844);
          await pagina.evaluate(() => {
            document.body.style.zoom = '200%';
          });
          await acao.scrollIntoViewIfNeeded({ timeout: 3000 });
          const zoom = await estadoVisual(pagina, acao);
          const operavel = await acao.click({ trial: true, timeout: 1500 }).then(
            () => true,
            () => false,
          );
          acessibilidade.push({
            tela: superficie.nome,
            variante: 'paisagem',
            largura: 844,
            altura: 390,
            ...visual,
            zoom: { larguraDocumento: zoom.larguraDocumento, acao: zoom.acao, operavel },
          });
        },
        { altura: 390 },
      );
    }
    for (const largura of [390, 768, 1023, 1024]) {
      await abrir(superficies[0], largura, async ({ pagina }) => {
        const recuos = await pagina.locator('#rodape').evaluate((rodape) => ({
          lateral: Number.parseFloat(getComputedStyle(rodape).paddingInlineStart),
          oposto: Number.parseFloat(getComputedStyle(rodape).paddingInlineEnd),
          casca: Number.parseFloat(
            getComputedStyle(document.querySelector('#patients-view')).paddingInlineStart,
          ),
        }));
        if (largura < 1024)
          expect(recuos).toEqual({
            lateral: recuos.casca,
            oposto: recuos.casca,
            casca: recuos.casca,
          });
        acessibilidade.push({ tela: 'rodape', largura, ...recuos });
      });
    }
    for (const nome of ['central', 'familia']) {
      const superficie = superficies.find((item) => item.nome === nome);
      await abrir(
        superficie,
        390,
        async ({ pagina, acao }) => {
          await pagina.waitForLoadState('networkidle');
          const visual = await estadoVisual(pagina, acao);
          expect(visual.areaSeguraPx).toBe(34);
          expect(visual.larguraDocumento).toBe(390);
          acessibilidade.push({ tela: nome, largura: 390, variante: 'área segura', ...visual });
        },
        { areaSegura: { top: 24, right: 0, bottom: 34, left: 0 } },
      );
    }
  } else {
    for (const superficie of superficies) {
      for (const largura of larguras) {
        await abrir(superficie, largura, async ({ pagina, acao, pedidos }) => {
          if (superficie.nome === 'carteira')
            expect(
              pedidos.some(({ caminho, status }) => caminho === rotaListaRica && status === 200),
            ).toBe(true);
          if (superficie.nome === 'familia')
            await expect(pagina.getByText(encontro, { exact: true })).toBeVisible();
          if (superficie.nome === 'equipe')
            await expect(
              pagina.getByText('bruno.ficticio@exemplo.test').filter({ visible: true }).first(),
            ).toBeVisible();
          if (superficie.nome === 'ficha')
            await expect(pagina.locator('.ficha-equipe-retrato img')).toBeVisible();
          await pagina.waitForLoadState('networkidle');
          const visual = await estadoVisual(pagina, acao);
          expect(visual.fontes).toEqual(expect.arrayContaining(['Cormorant Garamond', 'DM Sans']));
          await pagina.screenshot({
            path: join(saida, `${superficie.nome}-${largura}.png`),
            fullPage: true,
            animations: 'disabled',
          });
          medidas.push({
            tela: superficie.nome,
            papel: superficie.papel,
            largura,
            ...visual,
            pedidos,
          });
          if (largura === 390 || largura === 1440) {
            const axe = await new AxeBuilder({ page: pagina })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
              .analyze();
            const teclado = await medirTeclado(pagina);
            const zoom = await pagina.evaluate(() => {
              document.body.style.zoom = '200%';
              return {
                larguraDocumento: document.documentElement.scrollWidth,
                viewport: document.documentElement.clientWidth,
                movimentoReduzido: matchMedia('(prefers-reduced-motion: reduce)').matches,
                animacoesAtivas: document
                  .getAnimations()
                  .filter(({ playState }) => playState === 'running').length,
              };
            });
            acessibilidade.push({
              tela: superficie.nome,
              largura,
              teclado,
              zoom,
              violacoes: axe.violations.map(({ id, impact, nodes }) => ({
                id,
                impact,
                alvos: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
              })),
              contrasteInconclusivo: axe.incomplete
                .filter(({ id }) => id === 'color-contrast')
                .flatMap(({ nodes }) => nodes.map(({ target }) => target)),
            });
          }
        });
        console.log(`${superficie.nome} · ${largura}`);
      }
    }

    for (const nome of ['ficha', 'familia']) {
      const superficie = superficies.find((item) => item.nome === nome);
      for (const largura of [320, 390, 1440]) {
        await abrir(
          superficie,
          largura,
          async ({ pagina, acao }) => {
            await expect(pagina.locator('#ficha-title')).toHaveText(nomeLongo);
            acessibilidade.push({
              tela: nome,
              largura,
              variante: 'nome longo',
              ...(await estadoVisual(pagina, acao)),
            });
            if (largura === 390)
              await pagina.screenshot({
                path: join(saida, `${nome}-texto-longo-390.png`),
                fullPage: true,
              });
          },
          { nomeLongo: true },
        );
      }
      await abrir(
        superficie,
        390,
        async ({ pagina }) => {
          const foto = nome === 'ficha' ? '.ficha-equipe-retrato img' : '[data-portal-foto] img';
          await pagina.waitForLoadState('networkidle');
          await expect(pagina.locator(foto)).toHaveCount(0);
          await pagina.screenshot({ path: join(saida, `${nome}-fallback-390.png`) });
        },
        { semRetrato: true },
      );
    }

    for (const superficie of superficies.filter(({ nome }) =>
      ['central', 'carteira', 'familia', 'turno', 'equipe'].includes(nome),
    )) {
      for (const largura of [390, 1440]) {
        for (const atraso of [0, 300, 1200]) {
          await abrir(
            superficie,
            largura,
            async ({ pagina, acao, molduraMs, acaoMs, pedidos }) => {
              await pagina.waitForLoadState('networkidle');
              const abertura = await pagina.evaluate(() => {
                const resposta = (caminho) =>
                  performance
                    .getEntriesByType('resource')
                    .find((r) => new URL(r.name).pathname === caminho)?.responseEnd;
                return {
                  primeiraPinturaMs: performance.getEntriesByName('first-paint')[0]?.startTime,
                  sessaoMs: resposta('/api/sessao') ?? resposta('/api/familiar/sessao'),
                  listaMs: resposta('/api/pacientes/casos'),
                  deslocamento: globalThis.deslocamento,
                };
              });
              const rede = pedidos.slice();
              const recursos = await pagina.evaluate(recursosMedidos);
              let transicaoFichaMs;
              if (superficie.nome === 'carteira') {
                const antes = await pagina.evaluate(() => performance.now());
                await acao.click();
                await expect(pagina.locator('#ficha-view')).toBeVisible();
                transicaoFichaMs = await pagina.evaluate(
                  (inicio) => performance.now() - inicio,
                  antes,
                );
              }
              latencia.push({
                tela: superficie.nome,
                largura,
                atraso,
                abertura,
                molduraMs,
                acaoMs,
                transicaoFichaMs,
                rede,
                recursos,
              });
            },
            { atraso, medir: true },
          );
        }
      }
    }
  }
} finally {
  await navegador.close();
  await servidor.close();
}
for (const [arquivo, dados] of Object.entries({ medidas, acessibilidade, latencia }))
  await writeFile(join(saida, `${arquivo}.json`), `${JSON.stringify(dados, null, 2)}\n`);
