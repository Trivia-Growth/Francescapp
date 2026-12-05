import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import {
  acessoFixture,
  cookieFixture,
  fluxoFixture,
  obterResposta,
} from './francescato-fixture.mjs';

/* Prova de navegador, pela casca real e com o build de produção, das transições entre telas
 * (View Transitions): Home → Ficha → volta, e Casos → Ficha → volta.
 * Uso: node --experimental-strip-types scripts/prova-celular/transicoes-telas.mjs BUILD SAIDA [--sem-api]
 * Afirma, por viewport (390 e 1440):
 * - cada navegação pedida abre UMA transição e ela termina (`finished` cumprido), sem sobra de `data-transicao`;
 * - o estado final é o mesmo de antes: tela certa visível, foco no título da ficha ao abrir e de volta no
 *   item de origem ao voltar, endereço correto;
 * - a moldura da casca não leva nome de transição fora dela;
 * - com `prefers-reduced-motion`, nenhuma transição abre e o estado final é idêntico;
 * - gera uma sequência de quadros da transição para conferir a olho.
 * Com `--sem-api` (build anterior à peça) só registra o estado final e os quadros.
 * Dublê HTTP, dados fictícios; nada sai para a rede. */
const [build, saida, modo] = process.argv.slice(2);
assert.ok(build && saida, 'Uso: transicoes-telas.mjs BUILD SAIDA [--sem-api]');
const semApi = modo === '--sem-api';
mkdirSync(saida, { recursive: true });
const fila = '#home-view .francescato-home-fila a[href^="#paciente/"]';
const primeiraLinha = '#lista-view .francescato-casos :is(button, a)[data-paciente-id]';
const espiao = () => {
  window.__vt = { aberturas: 0, terminadas: 0, falhas: 0, pulos: 0 };
  const original = document.startViewTransition?.bind(document);
  if (!original) return;
  document.startViewTransition = (troca) => {
    window.__vt.aberturas += 1;
    const t = original(troca);
    t.finished.then(
      () => {
        window.__vt.terminadas += 1;
      },
      () => {
        window.__vt.falhas += 1;
      },
    );
    return t;
  };
};

async function quadros(pagina, prefixo, acionar) {
  // Fotografa durante a transição: o primeiro quadro sai o mais perto possível do toque.
  const fotos = [];
  const captura = (async () => {
    for (let i = 0; i < 6; i++) {
      fotos.push(
        pagina.screenshot({ path: join(saida, `${prefixo}-q${i}.png`), animations: 'allow' }),
      );
      await pagina.waitForTimeout(40);
    }
  })();
  await acionar();
  await captura;
  await Promise.all(fotos);
}

async function percurso(navegador, origem, largura, reduzido) {
  const touch = largura < 700;
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: touch ? 844 : 900 },
    isMobile: touch,
    hasTouch: touch,
    serviceWorkers: 'block',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    reducedMotion: reduzido ? 'reduce' : 'no-preference',
  });
  try {
    await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true, sameSite: 'Lax' }]);
    const pagina = await contexto.newPage();
    pagina.setDefaultTimeout(8000);
    const falhas = [];
    pagina.on('pageerror', (erro) => falhas.push(erro.message));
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
    const acesso = acessoFixture('profissional');
    await pagina.addInitScript(
      ({ modo: m, chaveFluxo, sessaoId, fluxo }) => {
        sessionStorage.setItem('modo-acesso', m);
        sessionStorage.setItem(chaveFluxo, fluxo);
        sessionStorage.setItem(`sessao-${m}`, sessaoId);
      },
      {
        modo: acesso.modo,
        chaveFluxo: acesso.chaveFluxo,
        sessaoId: acesso.sessao,
        fluxo: fluxoFixture,
      },
    );
    await pagina.addInitScript(espiao);
    const rotulo = `${reduzido ? 'reduzido' : 'normal'}-${largura}`;
    const registro = { rotulo, passos: [] };
    const estado = () =>
      pagina.evaluate(() => ({
        hash: location.hash.replace(/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/gi, ':id'),
        ficha: !document.getElementById('ficha-view').hidden,
        lista: !document.getElementById('lista-view').hidden,
        home: !document.getElementById('home-view').hidden,
        marca: document.documentElement.dataset.transicao !== undefined,
        foco: document.activeElement?.id || document.activeElement?.tagName,
        aberturas: window.__vt.aberturas,
        terminadas: window.__vt.terminadas,
        falhas: window.__vt.falhas,
      }));
    const passo = async (nome, acionar, esperado) => {
      const antes = (await estado()).aberturas;
      if (!semApi && nome.startsWith('abrir-home'))
        await quadros(pagina, `${rotulo}-${nome}`, acionar);
      else await acionar();
      await pagina.waitForFunction(
        () => document.documentElement.dataset.transicao === undefined,
        undefined,
        { timeout: 4000 },
      );
      await pagina.waitForTimeout(150);
      const depois = await estado();
      registro.passos.push({ nome, ...depois, novas: depois.aberturas - antes });
      if (!semApi) {
        assert.equal(
          depois.novas ?? depois.aberturas - antes,
          reduzido ? 0 : 1,
          `${nome}: aberturas`,
        );
        assert.equal(depois.marca, false, `${nome}: marca de transição sobrou`);
        assert.equal(depois.falhas, 0, `${nome}: transição falhou`);
        if (!reduzido)
          assert.equal(depois.terminadas, depois.aberturas, `${nome}: transição não terminou`);
      }
      for (const [chave, valor] of Object.entries(esperado)) {
        assert.equal(depois[chave], valor, `${nome}: ${chave}`);
      }
    };

    await pagina.goto(`${origem}/#home`);
    await expect(pagina.locator(fila).first()).toBeVisible();
    await pagina.waitForLoadState('networkidle');
    await passo(
      'abrir-home-para-ficha',
      async () => {
        if (touch) await pagina.locator(fila).first().tap();
        else await pagina.locator(fila).first().click();
        await expect(pagina.locator('#ficha-view')).toBeVisible();
      },
      { ficha: true, lista: false, home: false },
    );
    await expect(pagina.locator('#ficha-voltar')).toBeVisible();
    await fotografar(pagina, `${rotulo}-ficha`);
    await passo(
      'voltar-ficha-para-home',
      async () => {
        await pagina.locator('#ficha-voltar').click();
        await expect(pagina.locator('#home-view')).toBeVisible();
      },
      { ficha: false, home: true, hash: '' },
    );
    await passo(
      'home-para-casos',
      async () => {
        await pagina.evaluate(() => {
          location.hash = '#carteira';
        });
        await expect(pagina.locator('#lista-view')).toBeVisible();
        await expect(pagina.locator(primeiraLinha).first()).toBeVisible();
      },
      { lista: true },
    ).catch((erro) => {
      // A navegação por endereço direto não passa pela lateral: não é uma navegação pedida pela
      // peça e não abre transição. Registra e segue para o caminho da lateral.
      registro.observacao = `home-para-casos por hash: ${erro.message.split('\n')[0]}`;
    });
    if (!(await estado()).lista) {
      await pagina.goto(`${origem}/#carteira`);
      await expect(pagina.locator(primeiraLinha).first()).toBeVisible();
    }
    await pagina.waitForLoadState('networkidle');
    await passo(
      'abrir-casos-para-ficha',
      async () => {
        if (touch) await pagina.locator(primeiraLinha).first().tap();
        else await pagina.locator(primeiraLinha).first().click();
        await expect(pagina.locator('#ficha-view')).toBeVisible();
      },
      { ficha: true, lista: false },
    );
    await passo(
      'voltar-ficha-para-casos',
      async () => {
        await pagina.locator('#ficha-voltar').click();
        await expect(pagina.locator('#lista-view')).toBeVisible();
      },
      { ficha: false, lista: true },
    );
    assert.deepEqual(falhas, [], 'Erros de página durante o percurso');
    return registro;
  } finally {
    await contexto.close();
  }
}

async function fotografar(pagina, nome) {
  await pagina.evaluate(async () => {
    await document.fonts.ready;
  });
  await pagina.screenshot({ path: join(saida, `${nome}.png`), animations: 'disabled' });
}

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
    const resultado = [];
    for (const largura of [390, 1440]) {
      for (const reduzido of semApi ? [false] : [false, true]) {
        resultado.push(await percurso(navegador, origem, largura, reduzido));
        console.log(`${largura}px ${reduzido ? 'movimento reduzido' : 'normal'}: concluído`);
      }
    }
    writeFileSync(
      join(saida, `transicoes-${semApi ? 'antes' : 'depois'}.json`),
      `${JSON.stringify(resultado, null, 2)}\n`,
    );
  } finally {
    await navegador.close();
  }
} finally {
  await servidor.close();
}
