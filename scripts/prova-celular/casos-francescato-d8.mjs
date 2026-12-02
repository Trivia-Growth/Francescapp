import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const [build, matriz] = process.argv.slice(2);
assert.ok(build && matriz, 'Uso: casos-francescato-d8.mjs BUILD MATRIZ_JSONL');
const ler = (arquivo) => readFileSync(join(build, arquivo));
const html = ler('index.html').toString('utf8');
const inicial = new Set(
  [...html.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.js)"/g)].map(([, arquivo]) => arquivo),
);
assert.ok(inicial.size > 0, 'Index sem scripts');
const medir = (arquivos) => {
  const lista = [...arquivos].sort().map((arquivo) => ({
    arquivo,
    bytesGzip9: gzipSync(ler(arquivo), { level: 9 }).length,
  }));
  const bytesGzip9 = lista.reduce((total, item) => total + item.bytesGzip9, 0);
  return { bytesGzip9, kib: bytesGzip9 / 1024, arquivos: lista };
};
const amostras = readFileSync(matriz, 'utf8')
  .trim()
  .split('\n')
  .map((linha) => JSON.parse(linha));
const resultado = medir(inicial);
const porViewport = {};
for (const largura of [390, 1440]) {
  const fases = amostras
    .filter(({ viewport }) => viewport.width === largura)
    .flatMap(({ fases }) => fases.filter(({ etapa }) => etapa === 'casos-fria'));
  assert.ok(fases.length, `Sem amostra a ${largura} px`);
  const scripts = new Set(
    fases
      .flatMap(({ requisicoes }) => requisicoes)
      .filter(
        ({ tipo, caminho, status }) =>
          tipo === 'script' &&
          status === 200 &&
          caminho.startsWith('/assets/') &&
          caminho.endsWith('.js'),
      )
      .map(({ caminho }) => caminho.slice(1))
      .filter((arquivo) => !inicial.has(arquivo)),
  );
  porViewport[largura] = medir(scripts);
}
console.log(
  JSON.stringify(
    {
      referenciaKib: 179.1,
      inicial: resultado,
      saldoKib: resultado.kib - 179.1,
      jsAdicionalObservadoEmCasosFrias: porViewport,
    },
    null,
    2,
  ),
);
