import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import {
  acessoFixture,
  cookieFixture,
  fluxoFixture,
  obterResposta,
} from './francescato-fixture.mjs';

/* Medição de LCP, CLS, INP aproximado e peso, com o build de produção servido pela casca real.
 * Uso: node --experimental-strip-types scripts/prova-celular/medir-lcp-inp.mjs BUILD SAIDA [rotulo]
 *
 * Método (o mesmo antes e depois de uma mudança, para os números serem comparáveis):
 * - Chromium com perfil de celular (390 × 844, toque) e CPU 4× mais lenta (CDP); sem
 *   estrangulamento de rede: a rede é o dublê local de `francescato-fixture.mjs`, sem atraso.
 *   Os valores, portanto, valem para comparar versões entre si, não como número de campo.
 * - Perfil profissional, dados fictícios, nenhuma rede externa.
 * - Carga a frio de `#home` e de `#carteira`: LCP (PerformanceObserver) e CLS, mediana de 5.
 * - Peso da primeira visita: JS e CSS da carga a frio de `#home`, em gzip -9 (corpo recebido).
 * - Interações: home → abrir a ficha pelo primeiro atalho; Casos → abrir a ficha pela
 *   primeira linha. INP aproximado = a maior duração de Event Timing (interação) do passo, mediana de 5.
 *   `troca_ms` é o tempo do toque até a ficha visível no quadro seguinte.
 * Não mede campo real: o INP de um passo scriptado é uma aproximação, e a VM compartilhada
 * é ruidosa. Repetir a medição depois da mudança na mesma VM, e com a trava de playwright. */
const [build, saida, rotulo = 'medicao'] = process.argv.slice(2);
assert.ok(build && saida, 'Uso: medir-lcp-inp.mjs BUILD SAIDA [rotulo]');
const RODADAS = 5;
const mediana = (valores) => {
  const ordenados = valores.filter(Number.isFinite).sort((a, b) => a - b);
  if (!ordenados.length) return null;
  const meio = ordenados.length >> 1;
  return ordenados.length % 2 ? ordenados[meio] : (ordenados[meio - 1] + ordenados[meio]) / 2;
};
const arredondar = (valor) => (valor === null ? null : Math.round(valor * 100) / 100);

const observadores = () => {
  const m = { lcp: 0, cls: 0, interacoes: [] };
  window.__medidas = m;
  new PerformanceObserver((lista) => {
    for (const entrada of lista.getEntries()) m.lcp = entrada.startTime;
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((lista) => {
    for (const entrada of lista.getEntries()) if (!entrada.hadRecentInput) m.cls += entrada.value;
  }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((lista) => {
    for (const entrada of lista.getEntries()) {
      if (entrada.interactionId) m.interacoes.push(entrada.duration);
    }
  }).observe({ type: 'event', durationThreshold: 16, buffered: true });
};

async function novaPagina(navegador, origem, pesos) {
  const contexto = await navegador.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true, sameSite: 'Lax' }]);
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(10000);
  const sessao = await contexto.newCDPSession(pagina);
  await sessao.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await pagina.route('**/*', async (rota) => {
    const pedido = rota.request();
    const url = new URL(pedido.url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    const resposta = obterResposta(url, pedido.method(), {
      perfil: 'profissional',
      extra: 'normal',
    });
    return rota.fulfill({ status: resposta?.status ?? 404, json: resposta?.corpo ?? {} });
  });
  if (pesos) {
    pagina.on('response', async (resposta) => {
      const url = new URL(resposta.url());
      if (url.origin !== origem || !/\.(js|css)$/.test(url.pathname)) return;
      const corpo = await resposta.body().catch(() => null);
      if (corpo) pesos.set(url.pathname, gzipSync(corpo, { level: 9 }).length);
    });
  }
  const acesso = acessoFixture('profissional');
  await pagina.addInitScript(
    ({ modo, chaveFluxo, sessaoId, fluxo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(chaveFluxo, fluxo);
      sessionStorage.setItem(`sessao-${modo}`, sessaoId);
    },
    {
      modo: acesso.modo,
      chaveFluxo: acesso.chaveFluxo,
      sessaoId: acesso.sessao,
      fluxo: fluxoFixture,
    },
  );
  await pagina.addInitScript(observadores);
  return { contexto, pagina };
}

const lerMedidas = (pagina) =>
  pagina.evaluate(async () => {
    await new Promise((pronto) => setTimeout(pronto, 600));
    const m = window.__medidas;
    return { lcp: m.lcp, cls: m.cls, interacoes: [...m.interacoes] };
  });

async function cargaAFrio(navegador, origem, hash, seletor, pesos) {
  const { contexto, pagina } = await novaPagina(navegador, origem, pesos);
  try {
    await pagina.goto(`${origem}/${hash}`);
    await pagina.locator(seletor).first().waitFor();
    await pagina.waitForLoadState('networkidle');
    return await lerMedidas(pagina);
  } finally {
    await contexto.close();
  }
}

async function interacao(navegador, origem, hash, seletorAlvo, seletorDestino) {
  const { contexto, pagina } = await novaPagina(navegador, origem, null);
  try {
    await pagina.goto(`${origem}/${hash}`);
    await pagina.locator(seletorAlvo).first().waitFor();
    await pagina.waitForLoadState('networkidle');
    await pagina.evaluate(() => {
      window.__medidas.interacoes.length = 0;
    });
    const alvo = pagina.locator(seletorAlvo).first();
    await pagina.evaluate(() => {
      window.__inicio = performance.now();
      document.addEventListener(
        'pointerdown',
        () => {
          window.__inicio = performance.now();
        },
        { once: true, capture: true },
      );
    });
    await alvo.tap();
    await pagina.locator(seletorDestino).first().waitFor();
    const troca = await pagina.evaluate(
      () =>
        new Promise((pronto) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => pronto(performance.now() - window.__inicio)),
          ),
        ),
    );
    const { interacoes } = await lerMedidas(pagina);
    return { inp: interacoes.length ? Math.max(...interacoes) : 0, troca };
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
  const origem = `http://127.0.0.1:${endereco.port}`;
  const navegador = await chromium.launch();
  try {
    const fila = '#home-view .francescato-home-fila a[href^="#paciente/"]';
    const linhaCaso = '#lista-view .francescato-casos :is(button, a)[data-paciente-id]';
    const ficha = '#ficha-view:not([hidden])';
    const cenarios = {
      carga_home: { hash: '#home', seletor: fila },
      carga_casos: { hash: '#carteira', seletor: linhaCaso },
    };
    const resultado = {
      rotulo,
      sha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      chromium: navegador.version(),
      node: process.version,
      perfil: '390x844, toque, CPU 4x, sem estrangulamento de rede, dublê local',
      rodadas: RODADAS,
    };
    for (const [nome, { hash, seletor }] of Object.entries(cenarios)) {
      const amostras = [];
      const pesos = new Map();
      for (let i = 0; i < RODADAS; i++) {
        amostras.push(
          await cargaAFrio(
            navegador,
            origem,
            hash,
            seletor,
            nome === 'carga_home' && i === 0 ? pesos : null,
          ),
        );
      }
      resultado[nome] = {
        lcp_ms: arredondar(mediana(amostras.map((a) => a.lcp))),
        cls: Number(mediana(amostras.map((a) => a.cls)).toFixed(3)),
        lcp_amostras_ms: amostras.map((a) => arredondar(a.lcp)),
      };
      if (nome === 'carga_home') {
        const soma = (ext) =>
          [...pesos].filter(([c]) => c.endsWith(ext)).reduce((total, [, b]) => total + b, 0);
        resultado.peso_primeira_visita = {
          js_gzip_kib: arredondar(soma('.js') / 1024),
          css_gzip_kib: arredondar(soma('.css') / 1024),
          arquivos: pesos.size,
        };
      }
    }
    const passos = {
      interacao_home_para_ficha: { hash: '#home', alvo: fila },
      interacao_casos_para_ficha: { hash: '#carteira', alvo: linhaCaso },
    };
    for (const [nome, { hash, alvo }] of Object.entries(passos)) {
      const amostras = [];
      for (let i = 0; i < RODADAS; i++)
        amostras.push(await interacao(navegador, origem, hash, alvo, ficha));
      resultado[nome] = {
        inp_ms: arredondar(mediana(amostras.map((a) => a.inp))),
        troca_ms: arredondar(mediana(amostras.map((a) => a.troca))),
        inp_amostras_ms: amostras.map((a) => arredondar(a.inp)),
      };
    }
    writeFileSync(join(saida, `${rotulo}.json`), `${JSON.stringify(resultado, null, 2)}\n`);
    console.log(JSON.stringify(resultado, null, 2));
  } finally {
    await navegador.close();
  }
} finally {
  await servidor.close();
}
