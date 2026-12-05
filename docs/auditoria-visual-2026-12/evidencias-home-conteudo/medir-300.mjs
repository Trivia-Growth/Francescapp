// Executa os cenários normais de 300 ms com os mesmos marcos, fixtures e
// asserções de francescato.mjs. A seleção é aplicada em memória, sem tocar no
// checkout do produto nem reproduzir a lógica de medição.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const modulo = pathToFileURL(resolve('scripts/prova-celular/francescato.mjs')).href;
const recortes = [
  ['for (const atraso of modo ? [0] : [0, 300, 1200])', 'for (const atraso of [300])'],
  ['if (modo) continue;\n      for (const [extra', 'if (true) continue;\n      for (const [extra'],
  ['if (!modo)\n      await Promise.all(', 'if (false)\n      await Promise.all('],
];
const gancho = registerHooks({
  load(url, contexto, carregar) {
    const result = carregar(url, contexto);
    if (url !== modulo) return result;
    let fonte = Buffer.from(result.source).toString('utf8');
    for (const [alvo, alteracao] of recortes) {
      assert.equal(
        fonte.split(alvo).length,
        2,
        'O roteiro original mudou. Revise a seleção de 300 ms.',
      );
      fonte = fonte.replace(alvo, alteracao);
    }
    return { ...result, source: fonte };
  },
});
try {
  await import(modulo);
} finally {
  gancho.deregister();
}
