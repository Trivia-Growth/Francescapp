// Usa as amostras, marcos e fixture da fatia 1, selecionando só a Carteira.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const modulo = new URL('./francescato.mjs', import.meta.url).href;
const recortes = [
  [
    "await executar(navegador, origem, formato, cenario, 'home', true);",
    "await executar(navegador, origem, formato, cenario, 'casos', true);",
  ],
  [
    "          if (modo) continue;\n          await executar(navegador, origem, formato, cenario, 'casos', false);\n          await executar(navegador, origem, formato, cenario, 'ficha', false);",
    '',
  ],
  ['if (modo) continue;\n      for (const [extra', 'if (true) continue;\n      for (const [extra'],
  ['if (!modo)\n      await Promise.all(', 'if (false)\n      await Promise.all('],
  [
    "        await interagir(pagina.locator(atalhos).first(), 'casos', formato);\n        const casosQuente = await medir('casos-quente', 'casos', inicio);",
    '        const casosQuente = fria;',
  ],
  ["if (cenario.capturar) fria.fontes = await captura(pagina, 'home', formato);", ''],
  ['const formatos = [', 'const formatos = ['],
];
// Na jornada focal, mede a própria linha, além do scroll global guardado pelo roteiro.
const geometriaDoRetorno = [
  [
    'const scrollAntes = await pagina.evaluate(() => window.scrollY);',
    [
      'const scrollAntes = await pagina.evaluate(() => window.scrollY);',
      'const topoDaLinhaAntes = await linhaAlvo.evaluate((no) => no.getBoundingClientRect().top);',
    ].join('\n'),
  ],
  [
    'scrollAntes,\n          diferencaScroll:',
    [
      'scrollAntes,',
      'topoDaLinhaAntes,',
      'topoDaLinhaDepois: await linhaAlvo.evaluate((no) => no.getBoundingClientRect().top),',
      'diferencaScroll:',
    ].join('\n          '),
  ],
];
const gancho = registerHooks({
  load(url, contexto, carregar) {
    const resultado = carregar(url, contexto);
    if (url !== modulo) return resultado;
    const modoInteracoes = process.argv.includes('--interacoes');
    if (modoInteracoes && !process.argv.includes('retorno-paginado')) return resultado;
    const alteracoes = modoInteracoes ? geometriaDoRetorno : recortes;
    let fonte = Buffer.from(resultado.source).toString('utf8');
    for (const [original, alteracao] of alteracoes) {
      assert.equal(fonte.split(original).length, 2, 'O roteiro compartilhado mudou.');
      fonte = fonte.replace(original, alteracao);
    }
    return { ...resultado, source: fonte };
  },
});
try {
  await import(modulo);
} finally {
  gancho.deregister();
}
