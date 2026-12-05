/** Bancada do carregamento progressivo (Orca 29): mede, por tela principal e perfil, no build
 * de produção com a API toda em dublê (dados fictícios, nenhum serviço remoto), o que a
 * pessoa vê e quando.
 *
 * Uso: node --experimental-transform-types --no-warnings \
 *        scripts/prova-celular/carregamento-progressivo.mjs BUILD SAIDA [tela…]
 *
 * Ambiente: `LAT` (latência de cada GET, ms; padrão 250), `LAT_SESSAO` (da sessão; 230,
 * mediana medida em produção no retorno do login de 04/12), `CPU` (fator de lentidão do
 * Chromium; 4, celular médio) e `RODADAS` (3; o relatório usa a mediana).
 *
 * Métricas por tela:
 * - `fcp` e `lcp`: Paint Timing e Largest Contentful Paint do navegador;
 * - `util`: primeira pintura útil — a vista da rota visível, sem "Verificando seu acesso…",
 *   com título e sem região ocupada (`aria-busy`) nem frase de espera DENTRO da primeira dobra;
 * - `completa`: nenhuma região ocupada em toda a vista;
 * - `cls`: soma dos deslocamentos de layout sem entrada recente;
 * - `inp`: maior duração de evento (Event Timing) no gesto de abrir a próxima tela;
 * - `niveis` e `gets`: leituras em série (uma leitura que só começa depois de outra terminar
 *   sobe um nível) e total de leituras da abertura. */
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { criarErroPublicoSemCampos } from '../../packages/contracts/src/erros.ts';
import { envelope, id } from '../../web/fixtures/comum.ts';
import { dados } from '../../web/fixtures/despachante.ts';
import { criarFixtureRica } from './casos-francescato-rico-fixture.mjs';
import { erroDetalhe, iniciarDetalhe, responderDetalhe } from './detalhe-francescato-fixture.mjs';
import { acessoFixture, caso, cookieFixture, fluxoFixture } from './francescato-fixture.mjs';
import { instalarPortal } from './portal-familia-fixture-ui.mjs';

const [build, saida, ...filtro] = process.argv.slice(2);
if (!build || !saida)
  throw new Error('Uso: carregamento-progressivo.mjs BUILD[,BUILD2] SAIDA [tela…]');
// Com dois builds (antes,depois), as rodadas se alternam: a carga da VM pesa igual nos dois.
const builds = build.split(',');
await mkdir(saida, { recursive: true });
const LAT = Number(process.env.LAT ?? 250);
const LAT_SESSAO = Number(process.env.LAT_SESSAO ?? 230);
const CPU = Number(process.env.CPU ?? 4);
const RODADAS = Number(process.env.RODADAS ?? 3);

const sessaoFinanceiro = {
  session_id: id(63, 1),
  usuario: { id: id(61, 3), perfil: 'financeiro', ativo: true, versao: 1 },
  capacidades: ['consultar_pacientes_vinculados'],
};
const ok = (dado) => ({ status: 200, corpo: envelope(dado) });
const negada = { status: 403, corpo: criarErroPublicoSemCampos('sem_permissao', id(99, 1)) };
const financeiroDublê = new Map([
  ['/api/financeiro/disponibilidade', { disponivel: true }],
  ['/api/financeiro/audiencia', { permitida: true }],
  ['/api/financeiro/catalogo', { equipe: [], casos: [] }],
]);

/** Telas principais: perfil, endereço e o gesto da próxima tela provável (INP). */
const telas = [
  // Sem sessão na aba: a tela de entrada não pode piorar com a abertura antecipada.
  { nome: 'entrada', papel: 'anonimo', hash: '', gesto: '#acesso-interno > summary' },
  { nome: 'central', papel: 'administrador', hash: '#home', gesto: 'a[href="#carteira"]' },
  { nome: 'seu-dia', papel: 'case_manager', hash: '#home', gesto: 'a[href="#carteira"]' },
  // Hoje (J10): a primeira tela do Profissional que não é case manager.
  { nome: 'hoje', papel: 'profissional', hash: '#home', gesto: 'a[href="#carteira"]' },
  {
    nome: 'carteira',
    papel: 'profissional',
    hash: '#carteira',
    gesto: '#lista-view [data-paciente-id], #lista-view a[href^="#paciente/"]',
  },
  {
    nome: 'ficha-visao',
    papel: 'case_manager',
    hash: `#paciente/${caso.id}/visao`,
    gesto: '#ficha-view [role="tab"]:not([aria-selected="true"]), #ficha-view a[href*="/diario"]',
  },
  { nome: 'agenda', papel: 'administrador', hash: '#agenda', gesto: 'a[href="#home"]' },
  {
    nome: 'portal-familia',
    papel: 'familia',
    hash: '',
    gesto: '#ficha-view a[href^="#paciente/"]',
  },
  // O mesmo Portal com o acompanhamento publicado (J8), como a família o vê com o recurso ligado.
  {
    nome: 'portal-acompanhamento',
    papel: 'familia',
    hash: '',
    gesto: '#ficha-view a[href^="#paciente/"]',
    acompanhamento: true,
  },
  {
    nome: 'financeiro',
    papel: 'financeiro',
    hash: '#administracao/financeiro',
    gesto: '#administracao-conteudo [role="tab"]:not([aria-selected="true"])',
  },
].filter(({ nome }) => !filtro.length || filtro.includes(nome));

const servidores = await Promise.all(
  builds.map((pasta) =>
    preview({
      configFile: false,
      build: { outDir: resolve(pasta) },
      preview: { host: '127.0.0.1', port: 0 },
    }),
  ),
);
const origens = servidores.map((s) => s.resolvedUrls.local[0].replace(/\/$/, ''));
let origem = origens[0];
const navegador = await chromium.launch();
const carteiraRica = await criarFixtureRica();

/** Dublê da equipe e do Financeiro: rica → detalhe/conteúdo → administração → 404. */
async function instalarEquipe(contexto, papel) {
  const financeiro = papel === 'financeiro';
  const cenario = iniciarDetalhe(financeiro ? 'administrador' : papel);
  const acesso = financeiro
    ? { modo: 'google', chaveFluxo: 'fluxo-google', sessao: sessaoFinanceiro.session_id }
    : acessoFixture(cenario.perfil);
  await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true }]);
  await contexto.addInitScript(
    ({ modo, chaveFluxo, sessao, fluxo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(chaveFluxo, fluxo);
      sessionStorage.setItem(`sessao-${modo}`, sessao);
    },
    { ...acesso, fluxo: fluxoFixture },
  );
  await contexto.route('**/*', async (rota) => {
    const pedido = rota.request();
    const url = new URL(pedido.url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    const caminho = url.pathname;
    const metodo = pedido.method();
    let resposta;
    if (financeiro) {
      resposta =
        caminho === '/api/sessao'
          ? ok(sessaoFinanceiro)
          : financeiroDublê.has(caminho)
            ? ok(financeiroDublê.get(caminho))
            : caminho.startsWith('/api/financeiro/')
              ? ok(dados(caminho, url.searchParams) ?? [])
              : negada;
    } else if (caminho === '/api/agenda' && metodo === 'GET')
      resposta = ok(
        [1, 2, 3].map((n) => ({
          id: id(90, n),
          paciente_id: caso.id,
          profissional_id: id(91, n),
          paciente_nome: `Caso fictício ${n}`,
          profissional_nome: `Profissional fictícia ${n}`,
          inicio: `2026-12-0${n + 1}T12:00:00Z`,
          fim: `2026-12-0${n + 1}T15:00:00Z`,
          tipo: 'previsto',
          observado_em: '2026-12-05T12:00:00Z',
        })),
      );
    else if (carteiraRica.atende(caminho))
      resposta = carteiraRica.responder(url, metodo, cenario, pedido.postDataJSON());
    else {
      const dadoAdmin =
        papel === 'administrador' && metodo === 'GET'
          ? dados(caminho, url.searchParams)
          : undefined;
      resposta =
        dadoAdmin === undefined || caminho === '/api/pacientes'
          ? (responderDetalhe(url, metodo, cenario) ?? erroDetalhe('nao_encontrado'))
          : ok(dadoAdmin);
    }
    await esperar(caminho.endsWith('/sessao') ? LAT_SESSAO : LAT);
    await rota.fulfill({ status: resposta.status, json: resposta.corpo });
  });
}

/** Observadores instalados antes do primeiro byte do documento. */
function observar() {
  const m = { cls: 0, lcp: 0, fcp: 0, fp: 0, util: 0, completa: 0, eventos: [], deslocamentos: [] };
  const descrever = (no) =>
    no?.nodeType === 1
      ? `${no.tagName.toLowerCase()}${no.id ? `#${no.id}` : ''}${[...no.classList]
          .slice(0, 2)
          .map((c) => `.${c}`)
          .join('')}`
      : String(no?.nodeName);
  globalThis.__medidas = m;
  new PerformanceObserver((l) => {
    for (const e of l.getEntries())
      if (!e.hadRecentInput) {
        m.cls += e.value;
        m.deslocamentos.push({
          em: Math.round(e.startTime),
          valor: Number(e.value.toFixed(4)),
          origens: (e.sources ?? []).map(
            (o) =>
              `${descrever(o.node)} ${Math.round(o.previousRect.y)}→${Math.round(o.currentRect.y)}`,
          ),
        });
      }
  }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) {
      m.lcp = e.startTime;
      m.lcpElemento = `${descrever(e.element)} ${(e.element?.textContent ?? '').trim().slice(0, 40)}`;
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) {
      if (e.name === 'first-contentful-paint') m.fcp = e.startTime;
      if (e.name === 'first-paint') m.fp = e.startTime;
    }
  }).observe({ type: 'paint', buffered: true });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries())
      m.eventos.push({ tipo: e.name, duracao: e.duration, inicio: e.startTime });
  }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  const ESPERA = /Carregando|Consultando|Preparando|Verificando seu acesso|Confirmando acesso/;
  const visivel = (no) => {
    if (!no || !no.getClientRects().length) return false;
    const r = no.getBoundingClientRect();
    // Texto só para leitor de tela (1 px recortado) não conta como espera visível.
    return r.bottom > 0 && r.top < innerHeight && r.width > 2 && r.height > 2;
  };
  const vistaDaRota = () =>
    ['#ficha-view', '#home-view', '#lista-view', '#administracao-view', '#agenda-operacao-view']
      .map((s) => document.querySelector(s))
      .find((no) => no && !no.closest('[hidden]') && no.getClientRects().length) ??
    document.querySelector('#patients-view:not([hidden]) > :not([hidden]):not(#casca-lateral)');
  const conferir = () => {
    const agora = performance.now();
    const status = document.getElementById('revalidacao-status');
    const vista = document.querySelector('#patients-view:not([hidden])') && vistaDaRota();
    if (vista && (!status || status.hidden)) {
      const ocupadas = [...vista.querySelectorAll('[aria-busy="true"]')].filter(
        (no) => !no.matches('button, a, input, select, textarea'),
      );
      const esperando = [...vista.querySelectorAll('[role="status"], output, p, span')].some(
        (no) => visivel(no) && ESPERA.test(no.textContent ?? ''),
      );
      // Título só para leitor de tela também marca a vista montada (Administração, Portal).
      const titulo = [...vista.querySelectorAll('h1, h2')].some((no) => no.getClientRects().length);
      const naDobra = ocupadas.some(visivel);
      if (!m.util && titulo && !naDobra && !esperando) m.util = agora;
      if (!m.completa && titulo && !ocupadas.length && !esperando) m.completa = agora;
    }
    if (!m.completa) requestAnimationFrame(conferir);
  };
  requestAnimationFrame(conferir);
}

function niveis(leituras) {
  const ordenadas = [...leituras].sort((a, b) => a.inicio - b.inicio);
  const prof = [];
  ordenadas.forEach((r, i) => {
    let d = 1;
    for (let j = 0; j < i; j++) if (ordenadas[j].fim <= r.inicio + 5) d = Math.max(d, prof[j] + 1);
    prof.push(d);
  });
  return ordenadas.map((r, i) => ({ ...r, nivel: prof[i] }));
}

async function medir(tela, rodada) {
  const contexto = await navegador.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'block',
  });
  try {
    if (tela.papel === 'anonimo') {
      await contexto.route('**/*', async (rota) => {
        const url = new URL(rota.request().url());
        if (url.origin !== origem) return rota.abort();
        if (!url.pathname.startsWith('/api/')) return rota.continue();
        await esperar(LAT);
        return rota.fulfill({ status: 401, json: {} });
      });
    } else if (tela.papel === 'familia') {
      await instalarPortal(
        contexto,
        origem,
        tela.acompanhamento
          ? {
              acompanhamento: {
                identidade: { foto: null, idade: 8, condicao: 'TEA', modalidade: 'Domiciliar' },
                compromissos: [
                  {
                    id: id(88, 1),
                    titulo: 'Terapia ocupacional',
                    inicio: '2026-12-08T17:30:00Z',
                    fim: '2026-12-08T18:20:00Z',
                    profissional: 'Ana Fictícia',
                  },
                ],
                recados: [
                  { id: id(89, 1), instante: '2026-12-04T13:00:00Z', texto: 'Leitura tranquila.' },
                ],
                retorno: null,
              },
              ultimoTurno: {
                profissional: 'Ana Fictícia',
                instante: '2026-12-04T13:00:00Z',
                descricao: 'Leitura acompanhada com pausas.',
              },
            }
          : {},
      );
      await contexto.route(`${origem}/api/**`, async (rota) => {
        await esperar(
          new URL(rota.request().url()).pathname.endsWith('/sessao') ? LAT_SESSAO : LAT,
        );
        await rota.fallback();
      });
    } else await instalarEquipe(contexto, tela.papel);
    const pagina = await contexto.newPage();
    const cdp = await contexto.newCDPSession(pagina);
    if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    await pagina.addInitScript(observar);
    const erros = [];
    pagina.on('pageerror', (e) => erros.push(e.message));
    await pagina.goto(`${origem}/${tela.hash}`, { waitUntil: 'commit' });
    await pagina
      .waitForFunction(() => globalThis.__medidas?.completa > 0, null, { timeout: 15_000 })
      .catch(() => undefined);
    await pagina.waitForLoadState('networkidle');
    await esperar(LAT * 2);
    const abertura = await pagina.evaluate(() => {
      const m = globalThis.__medidas;
      const leituras = performance
        .getEntriesByType('resource')
        .filter((r) => new URL(r.name).pathname.startsWith('/api/'))
        .map((r) => ({
          p: new URL(r.name).pathname.replace(/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/gi, ':id'),
          inicio: Math.round(r.startTime),
          fim: Math.round(r.responseEnd),
        }));
      const rodape = document.getElementById('rodape');
      return {
        ...m,
        eventos: undefined,
        leituras,
        rodape: `${Math.round(rodape?.getBoundingClientRect().top ?? -1)} min=${getComputedStyle(document.getElementById('conteudo')).minHeight}`,
      };
    });
    if (rodada === 0)
      await pagina.screenshot({
        path: join(saida, `${tela.nome}-${origens.indexOf(origem)}.png`),
        animations: 'disabled',
      });
    // INP do gesto da próxima tela provável.
    let inp = null;
    const alvo = pagina.locator(tela.gesto).filter({ visible: true }).first();
    if (await alvo.count()) {
      await pagina.evaluate(() => {
        globalThis.__medidas.eventos = [];
      });
      await alvo.click({ timeout: 3000 }).catch(() => undefined);
      await esperar(600);
      inp = await pagina.evaluate(() =>
        Math.round(Math.max(0, ...globalThis.__medidas.eventos.map((e) => e.duracao))),
      );
    }
    const leituras = niveis(abertura.leituras);
    return {
      fp: Math.round(abertura.fp),
      fcp: Math.round(abertura.fcp),
      lcp: Math.round(abertura.lcp),
      util: Math.round(abertura.util) || null,
      completa: Math.round(abertura.completa) || null,
      cls: Number(abertura.cls.toFixed(4)),
      inp,
      gets: leituras.length,
      niveis: Math.max(0, ...leituras.map((l) => l.nivel)),
      leituras,
      erros,
      deslocamentos: abertura.deslocamentos,
      lcpElemento: abertura.lcpElemento,
      rodape: abertura.rodape,
    };
  } finally {
    await contexto.close();
  }
}

const mediana = (v) => {
  const n = v.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  return n.length ? n[Math.floor(n.length / 2)] : null;
};
const resultados = builds.map((pasta) => ({
  build: pasta,
  lat: LAT,
  latSessao: LAT_SESSAO,
  cpu: CPU,
  rodadas: RODADAS,
  telas: {},
}));
try {
  for (const tela of telas) {
    const rodadas = builds.map(() => []);
    for (let i = 0; i < RODADAS; i++)
      for (const [b, endereco] of origens.entries()) {
        origem = endereco;
        rodadas[b].push(await medir(tela, i));
      }
    for (const [b, resultado] of resultados.entries()) {
      const resumo = {};
      for (const k of ['fp', 'fcp', 'lcp', 'util', 'completa', 'cls', 'inp', 'gets', 'niveis'])
        resumo[k] = mediana(rodadas[b].map((r) => r[k]));
      resultado.telas[tela.nome] = { papel: tela.papel, ...resumo, amostra: rodadas[b][0] };
      console.log(
        `${String(b)} ${tela.nome.padEnd(15)} util ${String(resumo.util).padStart(5)} · completa ${String(resumo.completa).padStart(5)} · fp ${String(resumo.fp).padStart(4)} · fcp ${String(resumo.fcp).padStart(5)} · lcp ${String(resumo.lcp).padStart(5)} · cls ${resumo.cls} · inp ${resumo.inp} · ${resumo.gets} GETs em ${resumo.niveis} nível(is)`,
      );
    }
  }
} finally {
  for (const [b, resultado] of resultados.entries())
    await writeFile(join(saida, `medidas-${b}.json`), `${JSON.stringify(resultado, null, 1)}\n`);
  await navegador.close();
  for (const s of servidores) await new Promise((ok) => s.httpServer.close(ok));
}
