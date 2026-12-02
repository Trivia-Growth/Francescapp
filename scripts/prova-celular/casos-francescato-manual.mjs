// Usa o servidor HTTP de demonstração e abre diretamente o contexto de Casos.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const modulo = new URL('./francescato-manual.mjs', import.meta.url).href;
const recortes = [
  [
    '  const comando = linha.trim();',
    "  const comando = linha.trim();\n  if (comando === 'falhar-carteira' && perfil !== 'familia') {\n    cenario.falharProximaLista = true;\n    console.log('A próxima leitura fictícia da Carteira responderá 503.');\n  }",
  ],
  [
    "console.log('Digite expirar-sessao",
    "if (perfil !== 'familia') console.log('Digite falhar-carteira para responder 503 à próxima leitura da lista.');\nconsole.log('Digite expirar-sessao",
  ],

  [
    "import { aceitaPedidoDeConteudo, obterRespostaConteudo } from './home-conteudo-fixture.mjs';",
    "import { aceitaPedidoDeConteudo, obterRespostaConteudoCasos as obterRespostaConteudo } from './casos-francescato-fixture.mjs';",
  ],
  [
    "location.replace('/#home');",
    "location.replace(${JSON.stringify(perfil === 'familia' ? '/#home' : '/#carteira')});",
  ],
];
const gancho = registerHooks({
  load(url, contexto, carregar) {
    const resultado = carregar(url, contexto);
    if (url !== modulo) return resultado;
    let fonte = Buffer.from(resultado.source).toString('utf8');
    for (const [original, alteracao] of recortes) {
      assert.equal(fonte.split(original).length, 2, 'O servidor compartilhado mudou.');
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
