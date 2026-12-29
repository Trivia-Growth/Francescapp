import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { createServer as criarHttp } from 'node:http';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import { createServer as criarVite } from 'vite';

const arquivo = 'web/biblioteca-modelos-plano.tsx';
const tema = 'web/estilos/tema.css';
const config = 'scripts/prova-celular-vite.config.mjs';
const revisoes = {
  antes: ['b2fd39d8d029d73056695e8e52ed31d97de7ac3b', '191a3f11a0f0d74561f7ef23838c0de795686d52'],
  depois: ['b8b4c9841e0a3cd6375409dbf7e0bff407f09772', '1ea8853df8775ccf2347ac5646b4c63cc3a0d760'],
};
const host = '127.0.0.1';
const porta = 26003;
const origem = 'http://127.0.0.1:26003';
const rota = '/prova-titulo-modelos';
const titulo = 'Modelos de plano';
const sinal = new AbortController();

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

async function prepararArvore(temporario, lado, [sha, arvore]) {
  assert.equal(git('rev-parse', `${sha}^{tree}`), arvore);
  const raiz = join(temporario, lado);
  const tar = join(temporario, `${lado}.tar`);
  await mkdir(raiz);
  git('archive', `--output=${tar}`, sha);
  execFileSync('tar', ['-xf', tar, '-C', raiz]);
  await rm(tar);
  await symlink(resolve('node_modules'), join(raiz, 'node_modules'), 'dir');
  const blobs = Object.fromEntries(
    [arquivo, tema, config, 'pnpm-lock.yaml'].map((caminho) => {
      const blob = git('hash-object', join(raiz, caminho));
      assert.equal(blob, git('rev-parse', `${sha}:${caminho}`));
      return [caminho, blob];
    }),
  );
  assert.equal(blobs['pnpm-lock.yaml'], git('hash-object', 'pnpm-lock.yaml'));
  return { lado, sha, arvore, raiz: await realpath(raiz), blobs };
}

async function abrirVite(entrada, nonce) {
  const script = '/web/__prova-titulo-modelos.js';
  const modulo = join(entrada.raiz, script);
  return criarVite({
    root: entrada.raiz,
    configFile: join(entrada.raiz, config),
    configLoader: 'runner',
    cacheDir: join(entrada.raiz, '.cache-vite'),
    envDir: false,
    server: {
      middlewareMode: true,
      ws: false,
      fs: { allow: [entrada.raiz, resolve('node_modules')] },
    },
    plugins: [
      {
        name: 'prova-titulo-modelos',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url !== rota) return next();
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('X-FFCM-Prova', nonce);
            res.setHeader('X-FFCM-Arvore', entrada.arvore);
            res.end(
              [
                '<!doctype html><html lang="pt-BR"><meta charset="utf-8">',
                '<meta name="viewport" content="width=device-width, initial-scale=1">',
                '<title>Prova local do título Modelos de plano</title>',
                '<link rel="icon" href="data:,">',
                '<link rel="stylesheet" href="/web/estilos/tema.css">',
                '<main style="margin:24px auto;padding-inline:16px;max-width:1060px;box-sizing:border-box">',
                '<div id="raiz"></div></main>',
                '<script type="module" src="/web/__prova-titulo-modelos.js"></script></html>',
              ].join('\n'),
            );
          });
        },
        resolveId(id) {
          if (id === script) return modulo;
        },
        load(id) {
          if (id !== modulo) return;
          return [
            "import { createElement } from 'react';",
            "import { createRoot } from 'react-dom/client';",
            "import { BibliotecaModelosPlano } from './biblioteca-modelos-plano.tsx';",
            'const api = { listarModelosPlano: async () => [] };',
            'createRoot(document.getElementById("raiz")).render(createElement(BibliotecaModelosPlano, { api }));',
          ].join('\n');
        },
      },
    ],
  });
}

async function validarVaga() {
  assert.equal(process.env.FFCM_TESTES_SLOT, '3');
  assert.equal(process.env.FFCM_TRAVA_DETIDA_TESTES, '1');
  assert.equal(process.env.FFCM_PROVA_CELULAR_PORTA, String(porta));
  const lock = join(process.env.XDG_RUNTIME_DIR || '/tmp', 'ffcm-testes-3.lock');
  assert.equal(await realpath('/proc/self/fd/8'), await realpath(lock));
  const info = await readFile('/proc/self/fdinfo/8', 'utf8');
  assert.match(info, /^lock:\s+\d+:\s+FLOCK\s+ADVISORY\s+WRITE\b/m);
}

function escutar(http) {
  return new Promise((resolve, reject) => {
    http.once('error', reject);
    http.listen({ host, port: porta, exclusive: true }, () => {
      http.off('error', reject);
      resolve();
    });
  });
}

async function fecharHttp(http) {
  if (!http.listening) return;
  await new Promise((resolve, reject) => {
    http.close((erro) => (erro ? reject(erro) : resolve()));
    http.closeAllConnections();
  });
  assert.equal(http.address(), null);
}

async function pidDoNavegador(arquivoPid) {
  const pid = Number(await readFile(arquivoPid, 'utf8'));
  assert.ok(Number.isSafeInteger(pid) && pid > 1);
  return pid;
}

function grupoExiste(pid) {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (erro) {
    if (erro.code === 'ESRCH') return false;
    throw erro;
  }
}

async function confirmarBaixa(arquivoPid, limpeza) {
  const pid = await pidDoNavegador(arquivoPid).catch((erro) => {
    if (erro.code === 'ENOENT') return null;
    throw erro;
  });
  limpeza.pidChromium = pid;
  if (pid === null) return;
  for (let tentativa = 0; tentativa < 20 && grupoExiste(pid); tentativa++) await esperar(100);
  limpeza.grupoChromiumBaixado = !grupoExiste(pid);
  assert.ok(
    limpeza.grupoChromiumBaixado,
    'Grupo próprio ainda existe após o encerramento pelo Playwright.',
  );
}

async function rodar(temporario, pasta, limpeza, entradas) {
  const arquivoPid = join(temporario, 'chromium.pid');
  const wrapper = join(temporario, 'iniciar-chromium.sh');
  await writeFile(
    wrapper,
    [
      '#!/bin/sh',
      'set -eu',
      'printf "%s\\n" "$$" > "$FFCM_VISUAL_PID"',
      'exec "$FFCM_VISUAL_CHROMIUM" "$@"',
      '',
    ].join('\n'),
    { mode: 0o700 },
  );
  const navegadorTmp = join(temporario, 'chromium-tmp');
  await mkdir(navegadorTmp);
  const anterior = process.env.TMPDIR;
  process.env.TMPDIR = navegadorTmp;

  let middleware;
  const http = criarHttp((req, res) => {
    if (middleware) middleware(req, res);
    else res.writeHead(503).end();
  });
  let navegador;
  let ocupouPorta = false;
  const erros = [];
  try {
    await escutar(http);
    ocupouPorta = true;
    const { address, port } = http.address();
    assert.equal(address, host);
    assert.equal(port, porta);
    limpeza.httpProprio = { pid: process.pid, address, port };
    sinal.signal.throwIfAborted();
    navegador = await chromium.launch({
      executablePath: wrapper,
      env: {
        ...process.env,
        FFCM_VISUAL_PID: arquivoPid,
        FFCM_VISUAL_CHROMIUM: chromium.executablePath(),
      },
      handleSIGHUP: false,
      handleSIGINT: false,
      handleSIGTERM: false,
      timeout: 20_000,
    });
    const pid = await pidDoNavegador(arquivoPid);
    const [, pai, grupo] = (await readFile(`/proc/${pid}/stat`, 'utf8'))
      .split(') ')
      .at(-1)
      .split(' ');
    assert.equal(Number(pai), process.pid);
    assert.equal(Number(grupo), pid);

    const medidas = [];
    for (const entrada of entradas) {
      sinal.signal.throwIfAborted();
      const nonce = randomUUID();
      const vite = await abrirVite(entrada, nonce);
      middleware = vite.middlewares;
      try {
        for (const largura of [390, 1440]) {
          sinal.signal.throwIfAborted();
          medidas.push(await medir(navegador, pasta, largura, entrada, nonce));
        }
      } finally {
        middleware = undefined;
        await vite.close();
        limpeza.vitesBaixados.push(entrada.lado);
      }
    }
    await writeFile(
      join(pasta, 'medidas.json'),
      `${JSON.stringify({ roteiro: git('rev-parse', 'HEAD'), entradas, medidas }, null, 2)}\n`,
    );
    for (const medida of medidas) validarMedida(medida);
    sinal.signal.throwIfAborted();
  } catch (erro) {
    erros.push(erro);
  } finally {
    // Os encerramentos são independentes, inclusive quando a inicialização falha ou há sinal.
    const resultado = await Promise.allSettled([
      (async () => {
        try {
          await navegador?.close();
        } finally {
          try {
            await confirmarBaixa(arquivoPid, limpeza);
          } finally {
            if (anterior === undefined) process.env.TMPDIR = undefined;
            else process.env.TMPDIR = anterior;
          }
        }
      })(),
      (async () => {
        if (!ocupouPorta) return;
        await fecharHttp(http);
        const teste = criarHttp();
        await escutar(teste);
        await fecharHttp(teste);
        limpeza.portaLiberada = true;
      })(),
    ]);
    for (const item of resultado) {
      if (item.status === 'rejected') erros.push(item.reason);
    }
  }
  if (erros.length) throw new AggregateError(erros, erros.map((erro) => erro.message).join(' | '));
}

function validarMedida(medida) {
  const {
    largura,
    lado,
    familia,
    fonteCarregada,
    icones,
    tamanho,
    peso,
    cabe,
    mesmaLinha,
    segundaLinha,
    quebraEstreita,
    abriuBiblioteca,
    falhas,
  } = medida;
  const etapa = `${lado} ${largura}`;
  assert.deepEqual(falhas, [], etapa);
  assert.equal(icones, lado === 'antes' ? 1 : 0, etapa);
  assert.match(familia, lado === 'antes' ? /^"?DM Sans\b/ : /^"?Cormorant Garamond\b/, etapa);
  assert.ok(fonteCarregada && cabe && abriuBiblioteca, etapa);
  if (lado === 'depois') {
    assert.equal(tamanho, '22px', etapa);
    assert.equal(peso, '500', etapa);
  }
  if (largura === 390) assert.ok(quebraEstreita && (mesmaLinha || segundaLinha), etapa);
  else assert.ok(mesmaLinha, etapa);
}

const preparar = process.argv.includes('--preparar');
assert.equal(
  process.platform,
  'linux',
  'A prova usa o comprovante de processos e travas do Linux.',
);
if (!preparar) {
  await validarVaga();
  assert.equal(git('status', '--porcelain'), '', 'A worktree do roteiro precisa estar limpa.');
}

for (const evento of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(evento, () => sinal.abort(new Error(`Prova interrompida por ${evento}`)));
}
const temporario = await mkdtemp('/tmp/ffcm-visual-4b-');
const limpeza = {
  roteiro: git('rev-parse', 'HEAD'),
  temporario,
  vitesBaixados: [],
  portaLiberada: null,
  pidChromium: null,
  grupoChromiumBaixado: null,
};
let pasta;
try {
  if (!preparar) {
    await mkdir('test-results', { recursive: true });
    pasta = await mkdtemp('test-results/visual-4b-');
    console.log(`Evidências em ${pasta}`);
  }
  const entradas = [];
  for (const [lado, revisao] of Object.entries(revisoes)) {
    sinal.signal.throwIfAborted();
    entradas.push(await prepararArvore(temporario, lado, revisao));
  }
  limpeza.entradas = entradas;
  if (preparar) {
    for (const entrada of entradas) {
      sinal.signal.throwIfAborted();
      const vite = await abrirVite(entrada, randomUUID());
      try {
        const montagem = await vite.transformRequest('/web/__prova-titulo-modelos.js', {
          ssr: true,
        });
        assert.ok(montagem?.code.includes('biblioteca-modelos-plano.tsx'));
        const componente = await vite.transformRequest(`/${arquivo}`, { ssr: true });
        assert.ok(componente?.code.includes(titulo));
        assert.equal(componente.code.includes('BookOpen'), entrada.lado === 'antes');
        const folha = await vite.transformRequest(`/${tema}?direct`);
        assert.ok(folha?.code.includes('--text-secao'));
      } finally {
        await vite.close();
        limpeza.vitesBaixados.push(entrada.lado);
      }
    }
  } else {
    await rodar(temporario, pasta, limpeza, entradas);
  }
  sinal.signal.throwIfAborted();
} finally {
  try {
    await rm(temporario, { recursive: true });
    limpeza.temporarioRemovido = await stat(temporario).then(
      () => false,
      (erro) => {
        if (erro.code !== 'ENOENT') throw erro;
        return true;
      },
    );
    assert.ok(limpeza.temporarioRemovido);
  } finally {
    if (pasta)
      await writeFile(join(pasta, 'limpeza.json'), `${JSON.stringify(limpeza, null, 2)}\n`);
    console.log(JSON.stringify(limpeza));
  }
}

async function medir(navegador, pasta, largura, { lado, sha, arvore }, nonce) {
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: 320 },
    hasTouch: largura === 390,
    serviceWorkers: 'block',
  });
  try {
    const falhas = [];
    await contexto.route('**/*', (rota) => {
      const url = new URL(rota.request().url());
      if (url.origin === origem && !url.pathname.startsWith('/api/')) return rota.continue();
      falhas.push(`Requisição bloqueada: ${url.origin}${url.pathname}`);
      return rota.abort();
    });
    const pagina = await contexto.newPage();
    pagina.setDefaultTimeout(8_000);
    pagina.on('pageerror', (erro) => falhas.push(erro.message));
    pagina.on('response', (resposta) => {
      if (resposta.status() >= 400) falhas.push(`${resposta.status()} ${resposta.url()}`);
    });
    const resposta = await pagina.goto(origem + rota, { timeout: 20_000 });
    assert.equal(resposta?.url(), origem + rota);
    assert.equal(await resposta.headerValue('x-ffcm-prova'), nonce);
    assert.equal(await resposta.headerValue('x-ffcm-arvore'), arvore);
    assert.deepEqual(await resposta.serverAddr(), { ipAddress: host, port: porta });

    const regiao = pagina.getByRole('region', { name: 'Modelos de plano', exact: true });
    const titulo = regiao.getByRole('heading', { name: 'Modelos de plano', level: 3, exact: true });
    const botao = regiao.getByRole('button', { name: 'Abrir biblioteca', exact: true });
    await expect(titulo).toBeVisible();
    await expect(botao).toBeVisible();

    const metricas = await titulo.evaluate(async (elemento) => {
      await document.fonts.ready;
      const estilo = getComputedStyle(elemento);
      const cabecalho = elemento.closest('header');
      const acao = cabecalho.querySelector('button');
      const dentro = (caixa, limites) =>
        caixa.left >= limites.left - 1 && caixa.right <= limites.right + 1;
      const geometria = () => {
        const titulo = elemento.getBoundingClientRect();
        const botao = acao.getBoundingClientRect();
        const limites = cabecalho.getBoundingClientRect();
        const texto = document.createRange();
        texto.selectNodeContents(elemento.lastChild);
        const linhasTexto = Array.from(texto.getClientRects());
        return {
          linhas: new Set(linhasTexto.map(({ top }) => Math.round(top))).size,
          cabe:
            dentro(titulo, limites) &&
            dentro(botao, limites) &&
            linhasTexto.every((linha) => dentro(linha, limites)) &&
            elemento.scrollWidth <= elemento.clientWidth + 1 &&
            document.documentElement.scrollWidth <= window.innerWidth,
          mesmaLinha:
            titulo.right <= botao.left && titulo.bottom > botao.top && botao.bottom > titulo.top,
          segundaLinha: botao.top >= titulo.bottom - 1,
        };
      };
      const familia = estilo.fontFamily;
      const fonte = familia.split(',')[0].replaceAll('"', '').trim();
      return {
        ...geometria(),
        familia,
        fonteCarregada: [...document.fonts].some(
          ({ family, status }) => family.replaceAll('"', '') === fonte && status === 'loaded',
        ),
        tamanho: estilo.fontSize,
        peso: estilo.fontWeight,
        icones: elemento.querySelectorAll('svg').length,
      };
    });
    await pagina.screenshot({
      path: join(pasta, `${lado}-${largura}.png`),
      animations: 'disabled',
    });

    let quebraEstreita = null;
    if (largura === 390) {
      quebraEstreita = await titulo.evaluate((elemento) => {
        const cabecalho = elemento.closest('header');
        const acao = cabecalho.querySelector('button');
        cabecalho.style.maxInlineSize = '220px';
        const texto = elemento.getBoundingClientRect();
        const botao = acao.getBoundingClientRect();
        const limite = cabecalho.getBoundingClientRect();
        return (
          botao.top >= texto.bottom - 1 &&
          botao.right <= limite.right + 1 &&
          elemento.scrollWidth <= elemento.clientWidth + 1 &&
          document.documentElement.scrollWidth <= window.innerWidth
        );
      });
      await pagina.screenshot({
        path: join(pasta, `${lado}-390-quebra.png`),
        animations: 'disabled',
      });
    }
    await botao.click();
    await expect(regiao.getByRole('button', { name: 'Novo modelo', exact: true })).toBeVisible();
    return {
      lado,
      sha,
      arvore,
      origemConfirmada: origem,
      largura,
      ...metricas,
      quebraEstreita,
      abriuBiblioteca: true,
      falhas,
    };
  } finally {
    await contexto.close();
  }
}
