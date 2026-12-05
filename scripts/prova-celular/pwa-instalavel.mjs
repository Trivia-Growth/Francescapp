import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { responder } from '../../web/fixtures/despachante.ts';
import { sessaoAdministrador } from '../../web/fixtures/sessao.ts';

/* J15 / FR-071: prova em Chromium real, sobre o build de produção (`build:web`) com a CSP e o
 * Trusted Types do arquivo, de que o aplicativo é instalável e de que o aparelho não guarda
 * conteúdo de caso.
 *
 * 1. Instalável: o manifesto declara nome, `display: standalone`, cores da marca e ícones 192 e
 *    512 que de fato carregam como PNG nas dimensões declaradas; o documento aponta para ele e
 *    tem o `apple-touch-icon` e as metas de abertura em tela cheia do iPhone.
 * 2. O service worker se registra sob `require-trusted-types-for 'script'` e `worker-src 'self'`,
 *    ativa e passa a controlar a página, sem nenhuma `securitypolicyviolation` e sem erro de página.
 * 3. Depois de uma sessão que consultou dados de caso (resposta autenticada de fixture), o que há
 *    nos caches do aparelho é a lista estática da casca: nenhum endereço `/api/`, nenhum dado.
 * 4. Sem rede, a casca abre do aparelho e mostra a indisponibilidade; a consulta de caso falha em
 *    vez de ser servida do aparelho.
 *
 * Limite: Chromium de mesa. Não prova iOS nem instalação em aparelho (tarefas 4.1 e 4.2). Dados
 * fictícios; nenhum serviço remoto é chamado. Capturas: FFCM_PWA_CAPTURAS=<pasta>. */

const pastaCapturas = process.env.FFCM_PWA_CAPTURAS;
if (pastaCapturas) mkdirSync(pastaCapturas, { recursive: true });

const servidor = await preview({ root: 'web', preview: { host: '127.0.0.1', port: 0 } });
const navegador = await chromium.launch();
try {
  const endereco = servidor.httpServer.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const origem = `http://127.0.0.1:${endereco.port}`;
  const violacoes = [];
  const erros = [];
  let semRedeAgora = false;

  const contexto = await navegador.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'allow',
  });
  const pagina = await contexto.newPage();
  pagina.on('pageerror', (erro) => erros.push(erro.message));
  await pagina.exposeFunction('registrarViolacao', (v) => violacoes.push(v));
  await pagina.addInitScript(
    ({ sessao }) => {
      if (location.protocol === 'about:') return;
      sessionStorage.setItem('modo-acesso', 'interna');
      sessionStorage.setItem('fluxo-interna', 'AAAAAAAAAAAAAAAAAAAAAA');
      sessionStorage.setItem('sessao-interna', sessao);
      document.addEventListener('securitypolicyviolation', (e) =>
        window.registrarViolacao({ diretiva: e.effectiveDirective, amostra: e.sample }),
      );
    },
    { sessao: sessaoAdministrador.session_id },
  );
  await pagina.route('**/*', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    // O dublê da API faz o papel do servidor: sem rede, o servidor não responde.
    if (semRedeAgora) return rota.abort('internetdisconnected');
    const fixture = responder(url.href);
    if (!fixture) return rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
    return rota.fulfill({ json: fixture });
  });

  // 2. Registro, ativação e controle da página.
  await pagina.goto(`${origem}/`);
  await pagina.waitForLoadState('networkidle');
  const worker = await pagina.evaluate(async () => {
    const registro = await navigator.serviceWorker.ready;
    return { escopo: registro.scope, ativo: registro.active?.state };
  });
  assert.equal(worker.escopo, `${origem}/`);
  assert.equal(worker.ativo, 'activated');
  await pagina.reload();
  await pagina.waitForLoadState('networkidle');
  assert.equal(
    await pagina.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    true,
    'a página deve ser controlada pelo worker depois de recarregar',
  );

  // 1. Instalável.
  const instalacao = await pagina.evaluate(async () => {
    const link = document.querySelector('link[rel="manifest"]');
    const manifesto = await (await fetch(link.href)).json();
    const icones = [];
    for (const icone of manifesto.icons) {
      const resposta = await fetch(icone.src);
      const bitmap = await createImageBitmap(await resposta.blob());
      icones.push({
        sizes: icone.sizes,
        tipo: resposta.headers.get('content-type'),
        largura: bitmap.width,
        altura: bitmap.height,
      });
    }
    const meta = (nome) => document.querySelector(`meta[name="${nome}"]`)?.content;
    return {
      manifesto,
      icones,
      tema: meta('theme-color'),
      iosTelaCheia: meta('apple-mobile-web-app-capable'),
      iosTitulo: meta('apple-mobile-web-app-title'),
      toque: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'),
    };
  });
  const { manifesto } = instalacao;
  assert.equal(manifesto.name, 'FFCMApp');
  assert.equal(manifesto.display, 'standalone');
  assert.equal(manifesto.start_url, '/');
  assert.equal(
    manifesto.theme_color,
    instalacao.tema,
    'cor do manifesto = cor da barra do documento',
  );
  assert.equal(manifesto.lang, 'pt-BR');
  for (const icone of instalacao.icones) {
    assert.equal(icone.tipo, 'image/png');
    assert.equal(`${icone.largura}x${icone.altura}`, icone.sizes);
  }
  assert.deepEqual(instalacao.icones.map((i) => i.sizes).sort(), ['192x192', '512x512']);
  assert.equal(instalacao.iosTelaCheia, 'yes');
  assert.equal(instalacao.iosTitulo, 'FFCMApp');
  assert.equal(instalacao.toque, '/icones/ffcm-180.png');

  // 3. Sessão com consulta de caso: o aparelho não guarda resposta autenticada.
  const consulta = await pagina.evaluate(async () => (await fetch('/api/pacientes')).status);
  assert.equal(
    consulta,
    200,
    'a fixture autenticada deve responder, para a prova ser significativa',
  );
  const guardados = await pagina.evaluate(async () => {
    const urls = [];
    for (const nome of await caches.keys()) {
      for (const pedido of await (await caches.open(nome)).keys()) urls.push(pedido.url);
    }
    return urls;
  });
  assert.ok(guardados.length > 0, 'a casca deve estar guardada');
  assert.deepEqual(
    guardados.filter((u) => new URL(u).pathname.startsWith('/api/')),
    [],
    'nenhum endereço de API em cache',
  );

  // 4. Sem rede: casca do aparelho, indisponibilidade honesta, nada de caso.
  await contexto.setOffline(true);
  semRedeAgora = true;
  await pagina.reload();
  await pagina.waitForSelector('#estado-rede:not([hidden])', { timeout: 15_000 });
  assert.match((await pagina.locator('#estado-rede').innerText()).toLowerCase(), /conex|rede/);
  assert.equal(
    await pagina.evaluate(() => document.querySelector('.acesso-assinatura')?.naturalWidth > 0),
    true,
    'a assinatura da marca deve carregar do aparelho, sem rede',
  );
  const semRede = await pagina.evaluate(() =>
    fetch('/api/pacientes').then(
      () => 'respondeu',
      () => 'falhou',
    ),
  );
  assert.equal(semRede, 'falhou', 'consulta de caso sem rede não pode ser servida do aparelho');
  for (const largura of [390, 1440]) {
    await pagina.setViewportSize({ width: largura, height: largura === 390 ? 844 : 900 });
    assert.equal(
      await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      `sem rolagem horizontal a ${largura}px`,
    );
    if (pastaCapturas) {
      await pagina.screenshot({ path: `${pastaCapturas}/pwa-sem-rede-${largura}.png` });
    }
  }
  await contexto.setOffline(false);
  semRedeAgora = false;

  assert.deepEqual(violacoes, [], `violações de CSP: ${JSON.stringify(violacoes)}`);
  assert.deepEqual(erros, [], `erros de página: ${erros.join(' | ')}`);
  console.log(
    `pwa instalável: manifesto, ícones, worker sob CSP/Trusted Types, ${guardados.length} itens estáticos em cache, sem /api/, casca sem rede — ok`,
  );
} finally {
  await navegador.close();
  await servidor.close();
}
