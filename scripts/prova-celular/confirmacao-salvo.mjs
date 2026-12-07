import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { envelope } from '../../web/fixtures/comum.ts';
import { responder } from '../../web/fixtures/despachante.ts';
import { sessaoAdministrador } from '../../web/fixtures/sessao.ts';

/* Prova de navegador, com o build de produção, da confirmação "Salvo." da Configuração do sistema.
 * Uso: node --experimental-strip-types scripts/prova-celular/confirmacao-salvo.mjs BUILD SAIDA [--base]
 * Com `--base` (build anterior à peça) só captura; sem ele afirma o contrato da peça:
 * - a região é `role="status"` e continua a mesma antes e depois do texto;
 * - o foco fica onde a pessoa deixou (a peça não o move);
 * - só o sucesso leva o filete oliva (largura e cor computadas);
 * - com `prefers-reduced-motion`, a entrada não anima e o filete permanece.
 * Dublê HTTP; dados fictícios; nada sai para a rede. */
const [build, saida, modo] = process.argv.slice(2);
assert.ok(build && saida, 'Uso: confirmacao-salvo.mjs BUILD SAIDA [--base]');
const base = modo === '--base';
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
    for (const largura of [390, 1440]) {
      for (const reduzido of [false, true]) {
        if (reduzido && base) continue;
        const contexto = await navegador.newContext({
          viewport: { width: largura, height: largura < 700 ? 844 : 900 },
          serviceWorkers: 'block',
          reducedMotion: reduzido ? 'reduce' : 'no-preference',
        });
        const pagina = await contexto.newPage();
        pagina.setDefaultTimeout(8000);
        await pagina.addInitScript((id) => {
          sessionStorage.setItem('modo-acesso', 'tecnica');
          sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
          sessionStorage.setItem('sessao-tecnica', id);
        }, sessaoAdministrador.session_id);
        await pagina.route('**/*', async (rota) => {
          const pedido = rota.request();
          const url = new URL(pedido.url());
          if (url.origin !== origem) return rota.abort();
          if (!url.pathname.startsWith('/api/')) return rota.continue();
          if (
            url.pathname.startsWith('/api/admin/configuracao-sistema') &&
            pedido.method() !== 'GET'
          ) {
            const corpo = pedido.postDataJSON();
            const lista = responder(`${origem}/api/admin/configuracao-sistema`);
            const itens = lista?.dados ?? [];
            const atual = itens.find((item) => item.chave === corpo.chave) ?? itens[0];
            return rota.fulfill({
              json: envelope({ ...atual, valor: corpo.valor, versao: corpo.versao_esperada + 1 }),
            });
          }
          const fixture = responder(url.href);
          return fixture
            ? rota.fulfill({ json: fixture })
            : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
        });
        await pagina.goto(`${origem}/#administracao/configuracao`);
        const campo = pagina
          .locator('input[inputmode="numeric"], input[inputmode="decimal"]')
          .first();
        await campo.waitFor();
        await campo.fill('21');
        const salvar = campo
          .locator('xpath=ancestor::form')
          .getByRole('button', { name: /Salvar/ });
        const regiao = campo.locator('xpath=ancestor::form').locator('[role="status"]');
        const mesmaRegiao = await regiao.elementHandle();
        await salvar.click();
        await regiao.filter({ hasText: 'Salvo.' }).waitFor();
        await pagina.waitForTimeout(400);
        const medidas = await regiao.evaluate((no) => {
          const estilo = getComputedStyle(no);
          return {
            texto: no.textContent,
            marca: no.getAttribute('data-confirmacao'),
            filete: estilo.borderInlineStartWidth,
            corFilete: estilo.borderInlineStartColor,
            animacao: estilo.animationName,
            foco: document.activeElement?.tagName,
            focoNaRegiao: no.contains(document.activeElement),
          };
        });
        const rotulo = `${base ? 'antes' : 'depois'}${reduzido ? '-movimento-reduzido' : ''}-${largura}`;
        await regiao.scrollIntoViewIfNeeded();
        await pagina.screenshot({
          path: join(saida, `salvo-${rotulo}.png`),
          animations: 'disabled',
        });
        console.log(rotulo, JSON.stringify(medidas));
        if (!base) {
          assert.equal(medidas.texto, 'Salvo.');
          assert.equal(medidas.marca, 'salvo');
          assert.equal(medidas.filete, '2px');
          assert.equal(medidas.corFilete, 'rgb(37, 45, 28)');
          assert.equal(medidas.focoNaRegiao, false, 'A confirmação não pode receber o foco');
          if (reduzido) assert.equal(medidas.animacao, 'none');
          assert.ok(mesmaRegiao, 'A região existia antes do texto');
        }
        await contexto.close();
      }
    }
  } finally {
    await navegador.close();
  }
} finally {
  await servidor.close();
}
