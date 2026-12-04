import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { perfisPortal } from './portal-familia-fixture.mjs';

const manual = new URL('./francescato-manual.mjs', import.meta.url).href;
const fixture = new URL('./portal-familia-fixture.mjs', import.meta.url).href;
const [build, papel = 'dedicado', cenario = 'normal'] = process.argv.slice(2);
assert.ok(
  build &&
    perfisPortal.includes(papel) &&
    ['normal', 'portal-fechado', 'portal-vazio', 'portal-erro'].includes(cenario),
  'Uso: portal-familia-manual.mjs BUILD [dedicado|gerenciado|sem-vinculo|alheio] [normal|portal-fechado|portal-vazio|portal-erro]',
);
process.argv.splice(2, 3, build, 'familia', cenario);

const adaptacoes = [
  [
    "import assert from 'node:assert/strict';",
    `import assert from 'node:assert/strict';\nimport { casoA, estadoPortal, responderPortal, transportePortal } from ${JSON.stringify(fixture)};`,
  ],
  ["  'normal',", "  'normal',\n  'portal-fechado',\n  'portal-vazio',\n  'portal-erro',"],
  [
    'const cenario = { perfil, extra, atraso: 0 };\nconst { modo, chaveFluxo, sessao } = acessoFixture(perfil);',
    `const cenario = { ...estadoPortal(${JSON.stringify(papel)}, extra), atraso: 0 };\nconst { modo, chaveFluxo, sessao } = cenario;`,
  ],
  [
    '(exigeTransporteFixture(url.pathname) &&\n                !transporteFixtureValido(url.pathname, pedido.headers, perfil))',
    '!transportePortal(url.pathname, pedido.headers, cenario)',
  ],
  [
    'if (!aceitaPedidoDeConteudo(url.pathname, pedido.method))',
    `if (pedido.method === 'POST' && pedido.headers.origin !== origem)
              return responderApi(resposta, erro('entrada_invalida'));
            if (!['GET', 'POST'].includes(pedido.method))`,
  ],
  [
    "obterRespostaConteudo(url, pedido.method, cenario) ?? erro('nao_encontrado');",
    "responderPortal(url, pedido.method, cenario) ?? erro('nao_encontrado');",
  ],
  [
    "console.log('Esta demonstração usa dados fictícios e permite abrir os editores, sem salvar.');",
    `console.log('Portal fictício · perfil ${papel}. A marca de visto é atualizada apenas em memória.');\nconsole.log('Digite revogar-vinculo para retirar a primeira pessoa, ou fechar-portal para simular a flag fechada.');`,
  ],
  [
    "  if (comando === 'expirar-sessao') {",
    `  if (comando === 'revogar-vinculo') {
    cenario.pessoas = cenario.pessoas.filter(({ id }) => id !== casoA.id);
    console.log('Vínculo fictício retirado. Volte à aba para revalidar.');
  }
  if (comando === 'fechar-portal') cenario.extra = 'portal-fechado';
  if (comando === 'abrir-portal') cenario.extra = 'normal';
  if (comando === 'expirar-sessao') {`,
  ],
];

const gancho = registerHooks({
  load(url, contexto, carregar) {
    const resultado = carregar(url, contexto);
    if (url !== manual) return resultado;
    let fonte = Buffer.from(resultado.source).toString('utf8');
    for (const [original, alteracao] of adaptacoes) {
      assert.equal(fonte.split(original).length, 2, 'O servidor da demonstração mudou.');
      fonte = fonte.replace(original, alteracao);
    }
    return { ...resultado, source: fonte };
  },
});
try {
  await import(manual);
} finally {
  gancho.deregister();
}
