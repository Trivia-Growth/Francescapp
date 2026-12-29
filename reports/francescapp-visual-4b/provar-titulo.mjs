import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';

const arquivo = 'web/biblioteca-modelos-plano.tsx';
const revisoes = {
  antes: 'b2fd39d8d029d73056695e8e52ed31d97de7ac3b',
  depois: 'b8b4c9841e0a3cd6375409dbf7e0bff407f09772',
};

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

assert.equal(
  git('diff', '--name-only', revisoes.antes, revisoes.depois, '--', 'web', 'packages'),
  arquivo,
  'O componente precisa ser a única diferença de produto entre as duas revisões.',
);
assert.equal(
  git(
    'diff',
    '--name-only',
    revisoes.depois,
    '--',
    'web',
    'packages',
    'pnpm-lock.yaml',
    'scripts/prova-celular-vite.config.mjs',
  ),
  '',
  'A bancada precisa usar as dependências e o tema da revisão testada.',
);
assert.equal(
  git(
    'diff',
    '--name-only',
    revisoes.antes,
    revisoes.depois,
    '--',
    'pnpm-lock.yaml',
    'scripts/prova-celular-vite.config.mjs',
  ),
  '',
  'Lockfile e configuração Vite precisam ser comuns aos dois lados.',
);

const fontes = Object.fromEntries(
  Object.entries(revisoes).map(([lado, sha]) => [lado, git('show', `${sha}:${arquivo}`)]),
);
assert.notEqual(fontes.antes, fontes.depois);
const bancada = resolve('web/__prova-titulo-modelos.js');
const componente = resolve(arquivo);

const prova = {
  name: 'prova-titulo-modelos',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      const lado = url.searchParams.get('lado');
      if (url.pathname !== '/prova-titulo-modelos' || !(lado === 'antes' || lado === 'depois')) {
        next();
        return;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(
        [
          '<!doctype html><html lang="pt-BR"><meta charset="utf-8">',
          '<meta name="viewport" content="width=device-width, initial-scale=1">',
          '<title>Prova local do título Modelos de plano</title>',
          '<link rel="icon" href="data:,">',
          '<link rel="stylesheet" href="/web/estilos/tema.css">',
          '<main style="margin:24px auto;padding-inline:16px;max-width:1060px;box-sizing:border-box">',
          '<div id="raiz"></div></main>',
          `<script type="module" src="/web/__prova-titulo-modelos.js?lado=${lado}"></script></html>`,
        ].join('\n'),
      );
    });
  },
  resolveId(id) {
    const prefixo = '/web/__prova-titulo-modelos.js?lado=';
    if (id.startsWith(prefixo)) return `${bancada}?lado=${id.slice(prefixo.length)}`;
  },
  load(id) {
    const [caminho, consulta] = id.split('?');
    const lado = new URLSearchParams(consulta).get('lado');
    if (lado !== 'antes' && lado !== 'depois') return;
    if (caminho === componente) return fontes[lado];
    if (caminho !== bancada) return;
    return [
      "import { createElement } from 'react';",
      "import { createRoot } from 'react-dom/client';",
      `import { BibliotecaModelosPlano } from '/${arquivo}?lado=${lado}';`,
      'const api = { listarModelosPlano: async () => [] };',
      'createRoot(document.getElementById("raiz")).render(createElement(BibliotecaModelosPlano, { api }));',
    ].join('\n');
  },
};

if (process.argv.includes('--preparar')) {
  const server = await createServer({
    configFile: 'scripts/prova-celular-vite.config.mjs',
    server: { middlewareMode: true, ws: false },
    plugins: [prova],
  });
  try {
    for (const lado of Object.keys(revisoes)) {
      const entrada = await server.transformRequest(`/web/__prova-titulo-modelos.js?lado=${lado}`, {
        ssr: true,
      });
      assert.ok(entrada?.code.includes(`lado=${lado}`), lado);
      const modulo = await server.transformRequest(`/${arquivo}?lado=${lado}`, { ssr: true });
      assert.ok(modulo?.code.includes('Modelos de plano'), lado);
      assert.equal(modulo.code.includes('BookOpen'), lado === 'antes', lado);
    }
  } finally {
    await server.close();
  }
  console.log('Fontes dos dois SHAs e transformação TSX conferidas sem abrir navegador.');
} else {
  await rodar();
}

async function rodar() {
  assert.equal(git('status', '--porcelain'), '', 'A worktree da prova precisa estar limpa.');
  assert.equal(process.env.FFCM_TRAVA_DETIDA_TESTES, '1', 'Use scripts/local/com-trava.sh testes.');
  const porta = Number(process.env.FFCM_PROVA_CELULAR_PORTA);
  assert.ok(porta >= 26001 && porta <= 26099, 'Porta esperada da vaga de testes.');
  const origem = `http://127.0.0.1:${porta}`;
  await mkdir('test-results', { recursive: true });
  const pasta = await mkdtemp('test-results/visual-4b-');
  console.log(`Evidências em ${pasta}`);
  const vite = await createServer({
    configFile: 'scripts/prova-celular-vite.config.mjs',
    plugins: [prova],
    server: { ws: false },
  });
  try {
    await vite.listen();
    const navegador = await chromium.launch({ timeout: 20_000 });
    try {
      const medidas = [];
      for (const largura of [390, 1440]) {
        for (const [lado, sha] of Object.entries(revisoes)) {
          medidas.push(await medir(navegador, origem, pasta, largura, lado, sha));
        }
      }
      await writeFile(
        join(pasta, 'medidas.json'),
        `${JSON.stringify({ roteiro: git('rev-parse', 'HEAD'), medidas }, null, 2)}\n`,
      );
      for (const medida of medidas) {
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
    } finally {
      await navegador.close();
    }
  } finally {
    await vite.close();
  }
}

async function medir(navegador, origem, pasta, largura, lado, sha) {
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
    await pagina.goto(`${origem}/prova-titulo-modelos?lado=${lado}`, { timeout: 20_000 });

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
    return { lado, sha, largura, ...metricas, quebraEstreita, abriuBiblioteca: true, falhas };
  } finally {
    await contexto.close();
  }
}
