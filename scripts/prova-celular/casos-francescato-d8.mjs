import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const [build, matriz] = process.argv.slice(2);
assert.ok(build && matriz, 'Uso: casos-francescato-d8.mjs BUILD MATRIZ_JSONL|RICO_JSON');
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
const trilha = readFileSync(matriz, 'utf8');
const rica = matriz.endsWith('.json') ? JSON.parse(trilha).resultados : null;
const amostras = rica
  ? []
  : trilha
      .trim()
      .split('\n')
      .map((linha) => JSON.parse(linha));
function scriptsDaMatriz(largura) {
  const fases = amostras
    .filter(({ viewport }) => viewport.width === largura)
    .flatMap(({ fases }) => fases.filter(({ etapa }) => etapa === 'casos-fria'));
  assert.ok(fases.length, `Sem amostra a ${largura} px`);
  return fases
    .flatMap(({ requisicoes }) => requisicoes)
    .filter(
      ({ tipo, caminho, status }) =>
        tipo === 'script' &&
        status === 200 &&
        caminho.startsWith('/assets/') &&
        caminho.endsWith('.js'),
    )
    .map(({ caminho }) => caminho.slice(1));
}
function adicionais(arquivos) {
  assert.ok(
    Array.isArray(arquivos) && arquivos.every((caminho) => /^assets\/[\w.-]+\.js$/.test(caminho)),
    'A trilha deve conter somente caminhos JS do build.',
  );
  return medir(new Set(arquivos.filter((arquivo) => !inicial.has(arquivo))));
}
const resultado = medir(inicial);
const porViewport = {};
for (const largura of [390, 1440]) {
  const scripts = rica
    ? rica.find(
        (jornada) =>
          ['busca e filtros', 'próxima ação indisponível'].includes(jornada.nome) &&
          jornada.largura === largura,
      )?.scriptsFrios
    : scriptsDaMatriz(largura);
  porViewport[largura] = adicionais(scripts);
}
const administracaoRica = rica?.find(({ nome }) => nome === 'distribuição')?.scriptsFrios;
console.log(
  JSON.stringify(
    {
      referenciaKib: 179.1,
      inicial: resultado,
      saldoKib: resultado.kib - 179.1,
      jsAdicionalObservadoEmCasosFrias: porViewport,
      ...(administracaoRica
        ? { jsAdicionalComDistribuicaoAdministrativa: adicionais(administracaoRica) }
        : {}),
    },
    null,
    2,
  ),
);
