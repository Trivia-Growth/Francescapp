import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { envelope } from '../../web/fixtures/comum.ts';
import { responder } from '../../web/fixtures/despachante.ts';
import { sessaoAdministrador } from '../../web/fixtures/sessao.ts';

/* Prova de navegador, com o build de produção, do impacto visual reaberto em 05/12/2026:
 * contagem dos indicadores da Central na primeira exibição, cartão que sobe no hover e no foco,
 * entrada em sequência da Central e sequência de quadros. Usa a Central da Administradora com
 * dublê HTTP e dados fictícios; nada sai para a rede.
 * Uso: node --experimental-strip-types scripts/prova-celular/impacto-visual.mjs BUILD SAIDA [--base]
 * Com `--base` (build anterior) só fotografa. Sem ele afirma:
 * - sem movimento reduzido: a contagem passa por um valor intermediário e termina no valor final;
 * - com movimento reduzido: o valor final aparece no primeiro quadro, o cartão não sobe e as
 *   animações de entrada ficam desligadas. */
const [build, saida, modo] = process.argv.slice(2);
assert.ok(build && saida, 'Uso: impacto-visual.mjs BUILD SAIDA [--base]');
const base = modo === '--base';
mkdirSync(saida, { recursive: true });
const indicadores = {
  data: '2026-12-05',
  casos: { total: 25, por_situacao: { ativo: 22, pausado: 3 }, sem_situacao: 0, por_etapa: null },
  turnos: { previstos_hoje: 12, em_andamento: 4, encerrados_hoje: 6, nao_encerrados: 2 },
  familia: { aguardando: 7, mais_antigo: '2026-12-01', respondidos_30d: 9, mediana_dias_30d: 2 },
  carteira: { casos_sem_responsavel: 1, sem_responsavel_em_atencao: 0, responsaveis: [] },
};
const finais = ['25', '12', '2', '7'];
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
      for (const reduzido of base ? [false] : [false, true]) {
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
        await pagina.addInitScript(() => {
          // Registra cada texto que os indicadores mostram, com o instante, desde a primeira pintura.
          window.__textos = [];
          const ler = () =>
            [...document.querySelectorAll('.central-indicadores strong')].map((e) => e.textContent);
          const registrar = () => {
            const t = ler();
            if (t.length) window.__textos.push({ t: performance.now(), v: t });
            requestAnimationFrame(registrar);
          };
          requestAnimationFrame(registrar);
        });
        await pagina.route('**/*', async (rota) => {
          const url = new URL(rota.request().url());
          if (url.origin !== origem) return rota.abort();
          if (!url.pathname.startsWith('/api/')) return rota.continue();
          if (url.pathname === '/api/operacao/indicadores')
            return rota.fulfill({ json: envelope(indicadores) });
          if (url.pathname === '/api/operacao/atencao')
            return rota.fulfill({
              json: envelope({ dias_sem_registro: 7, total: 0, proximo_cursor: null, casos: [] }),
            });
          const fixture = responder(url.href);
          return fixture
            ? rota.fulfill({ json: fixture })
            : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
        });
        const rotulo = `${base ? 'antes' : 'depois'}${reduzido ? '-reduzido' : ''}-${largura}`;
        const quadrosFeitos = [];
        await pagina.goto(`${origem}/#home`);
        for (let i = 0; i < 8; i++) {
          quadrosFeitos.push(
            pagina
              .screenshot({ path: join(saida, `central-${rotulo}-q${i}.png`), animations: 'allow' })
              .catch(() => {}),
          );
          await pagina.waitForTimeout(70);
        }
        await Promise.all(quadrosFeitos);
        await pagina.locator('.central-indicadores strong').first().waitFor();
        await pagina.waitForTimeout(900);
        const textos = await pagina.evaluate(() => window.__textos);
        const ultimo = textos.at(-1)?.v ?? [];
        const intermediarios = textos.filter(({ v }) => v.some((x, i) => x !== ultimo[i])).length;
        const primeiro = textos[0]?.v ?? [];
        const atalho = pagina.locator('.francescato-atalho').first();
        await atalho.scrollIntoViewIfNeeded();
        const repouso = await atalho.evaluate((e) => getComputedStyle(e).transform);
        await atalho.hover();
        await pagina.waitForTimeout(350);
        const elevado = await atalho.evaluate((e) => ({
          transform: getComputedStyle(e).transform,
          sombra: getComputedStyle(e).boxShadow,
        }));
        const entrada = await pagina.evaluate(() =>
          [...document.querySelectorAll('.central-indicadores > div')].map(
            (e) => getComputedStyle(e).animationName,
          ),
        );
        await pagina.screenshot({
          path: join(saida, `central-${rotulo}-final.png`),
          animations: 'disabled',
        });
        const medidas = { rotulo, primeiro, ultimo, intermediarios, repouso, elevado, entrada };
        console.log(JSON.stringify(medidas));
        resultado.push(medidas);
        if (!base) {
          assert.deepEqual(ultimo, finais, 'valor final dos indicadores');
          if (reduzido) {
            assert.deepEqual(
              primeiro,
              finais,
              'movimento reduzido: o valor final já no primeiro quadro',
            );
            assert.equal(elevado.transform, 'none', 'movimento reduzido: o cartão não sobe');
            assert.ok(
              entrada.every((n) => n === 'none'),
              'movimento reduzido: sem entrada animada',
            );
          } else {
            assert.ok(intermediarios > 0, 'a contagem passa por valores intermediários');
            assert.notEqual(elevado.transform, 'none', 'o cartão sobe no hover');
            assert.match(elevado.sombra, /0px 6px 16px/, 'sombra suave no hover');
            assert.ok(
              entrada.every((n) => n === 'mov-entrada-sequencia'),
              'entrada em sequência',
            );
          }
        }
        await contexto.close();
      }
    }
    writeFileSync(
      join(saida, `impacto-${base ? 'antes' : 'depois'}.json`),
      `${JSON.stringify(resultado, null, 2)}\n`,
    );
  } finally {
    await navegador.close();
  }
} finally {
  await servidor.close();
}
