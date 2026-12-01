// Confere, sobre o build (vite preview), que as seções que passaram a carregar sob demanda
// mostram a espera com forma enquanto o chunk chega, e depois a tela. Os chunks das telas
// são atrasados 1,5 s de propósito.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
const raiz = process.cwd();
const { responder } = await import(join(raiz, 'web/fixtures/despachante.ts'));
const { PACIENTE_IDS, sessaoAdministrador } = await import(join(raiz, 'web/fixtures/sessao.ts'));
const { envelope } = await import(join(raiz, 'web/fixtures/comum.ts'));
const pasta = process.env.CAPTURAS;
const servidor = await preview({ root: 'web', preview: { host: '127.0.0.1', port: 0 } });
const origem = `http://127.0.0.1:${servidor.httpServer.address().port}`;
const navegador = await chromium.launch();
const LENTOS =
  /(turno-execucao|tarefas-cuidado|integracao-tarefas|editar-paciente|contatos-paciente|ciclo-tarefa|servico-turno|servico-tarefas|servico-ficha-plantao|servico-edicao)/;
const resultados = [];
for (const [perfil, secoes] of [
  ['profissional', ['tarefas', 'meu-turno', 'escala-turnos']],
  ['administrador', ['execucao-cuidado', 'cadastro']],
]) {
  const contexto = await navegador.newContext({
    serviceWorkers: 'block',
    viewport: { width: 390, height: 844 },
  });
  const pagina = await contexto.newPage();
  const erros = [];
  pagina.on('pageerror', (e) => erros.push(e.message));
  await pagina.addInitScript((s) => {
    if (location.protocol === 'about:') return;
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', s);
  }, sessaoAdministrador.session_id);
  await pagina.route('**/*', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname.startsWith('/assets/') && LENTOS.test(url.pathname)) {
      await new Promise((r) => setTimeout(r, 1500));
      return rota.continue();
    }
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    if (url.pathname === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil },
        }),
      });
    const j = responder(url.href);
    return j
      ? rota.fulfill({ json: j })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  for (const secao of secoes) {
    await pagina.goto('about:blank');
    await pagina.goto(`${origem}/#paciente/${PACIENTE_IDS[0]}/${secao}`);
    const painel = pagina.locator('#ficha-painel [data-secao]');
    await painel.first().waitFor({ timeout: 20000 });
    const espera = await painel.first().evaluate((no) => ({
      ocupado: no.getAttribute('aria-busy'),
      altura: Math.round(no.getBoundingClientRect().height),
      forma: getComputedStyle(no, '::before').height,
    }));
    if (pasta) await pagina.screenshot({ path: join(pasta, `${perfil}-${secao}-esperando.png`) });
    await pagina.waitForFunction(
      () => {
        const n = document.querySelector('#ficha-painel [data-secao]');
        return n && n.getAttribute('aria-busy') === null && n.childElementCount > 0;
      },
      null,
      { timeout: 30000 },
    );
    const pronto = await painel
      .first()
      .evaluate((no) => Math.round(no.getBoundingClientRect().height));
    if (pasta) await pagina.screenshot({ path: join(pasta, `${perfil}-${secao}-pronto.png`) });
    resultados.push({ perfil, secao, espera, pronto });
    assert.equal(espera.ocupado, 'true', `${secao}: painel em espera enquanto o chunk chega`);
    assert.ok(
      espera.altura >= 100,
      `${secao}: espera com forma, não tela em branco (${espera.altura} px)`,
    );
    assert.ok(pronto > 0, `${secao}: tela depois da espera`);
  }
  assert.deepEqual(erros, [], `${perfil}: erros de página`);
  await contexto.close();
}
console.log(JSON.stringify(resultados, null, 1));
await navegador.close();
await servidor.close();
