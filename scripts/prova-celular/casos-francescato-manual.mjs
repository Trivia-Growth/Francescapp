// Usa o servidor HTTP de demonstração e abre diretamente o contexto de Casos.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const indiceRico = process.argv.indexOf('--rico', 2);
const modoRico = indiceRico >= 0;
if (modoRico) process.argv.splice(indiceRico, 1);
const indiceLista = process.argv.indexOf('--so-lista', 2);
const somenteLista = indiceLista >= 0;
assert.ok(!somenteLista || modoRico, '--so-lista exige --rico');
if (somenteLista) process.argv.splice(indiceLista, 1);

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
const recortesRicos = [
  [
    "import assert from 'node:assert/strict';",
    "import assert from 'node:assert/strict';\nimport { criarFixtureRica, lerConsultaRica, rotaDistribuicao } from './casos-francescato-rico-fixture.mjs';",
  ],
  [
    'const cenario = { perfil, extra, atraso: 0 };',
    `const cenario = { perfil, extra, atraso: 0 };\nconst fixtureRica = await criarFixtureRica({ somenteLista: ${somenteLista} });`,
  ],
  [
    'servidor.middlewares.use((pedido, resposta, proximo) => {',
    'servidor.middlewares.use(async (pedido, resposta, proximo) => {',
  ],
  [
    '            if (!aceitaPedidoDeConteudo',
    `            if (fixtureRica.atende(url.pathname)) {
              if (!transporteFixtureValido(url.pathname, pedido.headers, perfil))
                return responderApi(resposta, erro('nao_autenticado'));
              if (pedido.method === 'POST' && pedido.headers.origin !== origem)
                return responderApi(resposta, erro('entrada_invalida'));
              const corpo = pedido.method === 'POST' ? await lerConsultaRica(pedido) : undefined;
              const rico = fixtureRica.responder(url, pedido.method, cenario, corpo);
              if (url.pathname === rotaDistribuicao && cenario.atrasarDistribuicao) {
                cenario.atrasarDistribuicao = false;
                const espera = setTimeout(() => responderApi(resposta, rico), 2500);
                resposta.on('close', () => clearTimeout(espera));
                return;
              }
              return responderApi(resposta, rico);
            }
            if (!aceitaPedidoDeConteudo`,
  ],
  [
    "console.log('Digite expirar-sessao",
    `console.log('Modo rico fictício: lista-404, lista-503, distribuicao-lenta e distribuicao-503 afetam a próxima leitura.');
console.log('Digite expirar-sessao`,
  ],
  [
    "  if (comando === 'revogar-vinculo'",
    `  if (comando === 'lista-404' || comando === 'lista-503')
    cenario.falharListaRica = comando === 'lista-404' ? 'nao_encontrado' : 'servico_indisponivel';
  if (comando === 'distribuicao-lenta') cenario.atrasarDistribuicao = true;
  if (comando === 'distribuicao-503') {
    cenario.atrasarDistribuicao = true;
    cenario.falharDistribuicao = true;
  }
  if (comando === 'revogar-vinculo'`,
  ],
];
const gancho = registerHooks({
  load(url, contexto, carregar) {
    const resultado = carregar(url, contexto);
    if (url !== modulo) return resultado;
    let fonte = Buffer.from(resultado.source).toString('utf8');
    for (const [original, alteracao] of modoRico ? [...recortesRicos, ...recortes] : recortes) {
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
