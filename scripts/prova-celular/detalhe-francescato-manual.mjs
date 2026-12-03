import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const manual = new URL('./francescato-manual.mjs', import.meta.url).href;
const modDetalhe = new URL('./detalhe-francescato-fixture.mjs', import.meta.url).href;
const [build, papel = 'administrador', cenario = 'normal'] = process.argv.slice(2);
assert.ok(
  build &&
    ['administrador', 'case_manager', 'profissional', 'familia'].includes(papel) &&
    ['normal', 'etapas-fechadas', 'etapa-incerta', 'agenda-lenta'].includes(cenario),
  'Uso: detalhe-francescato-manual.mjs BUILD [administrador|case_manager|profissional|familia] [normal|etapas-fechadas|etapa-incerta|agenda-lenta]',
);
process.argv.splice(2, 3, build, papel === 'case_manager' ? 'profissional' : papel, cenario);

async function lerEtapa(pedido) {
  const partes = [];
  let tamanho = 0;
  for await (const parte of pedido) {
    tamanho += parte.length;
    if (tamanho > 8192) return undefined;
    partes.push(parte);
  }
  try {
    return JSON.parse(Buffer.concat(partes).toString('utf8'));
  } catch {
    return undefined;
  }
}

const adaptacoes = [
  [
    "import assert from 'node:assert/strict';",
    `import assert from 'node:assert/strict';\nimport { iniciarDetalhe, responderDetalhe, rotaEtapaDetalhe } from ${JSON.stringify(modDetalhe)};\n${lerEtapa.toString()}`,
  ],
  ["  'normal',", "  'normal',\n  'etapas-fechadas',\n  'etapa-incerta',"],
  [
    'const cenario = { perfil, extra, atraso: 0 };',
    `const cenario = { ...iniciarDetalhe(${JSON.stringify(papel)}, extra), atraso: 0 };`,
  ],
  [
    'middlewares.use((pedido, resposta, proximo) => {',
    'middlewares.use(async (pedido, resposta, proximo) => {',
  ],
  [
    '            if (!aceitaPedidoDeConteudo(url.pathname, pedido.method))',
    `            if (rotaEtapaDetalhe(url.pathname)) {
              if (!transporteFixtureValido(url.pathname, pedido.headers, perfil))
                return responderApi(resposta, erro('nao_autenticado'));
              const post = pedido.method === 'POST';
              if (post && (pedido.headers.origin !== origem || !pedido.headers['content-type']?.startsWith('application/json')))
                return responderApi(resposta, erro('entrada_invalida'));
              const corpo = post ? await lerEtapa(pedido) : undefined;
              return responderApi(resposta, responderDetalhe(url, pedido.method, cenario, corpo, pedido.headers['x-chave-idempotencia']));
            }
            if (!aceitaPedidoDeConteudo(url.pathname, pedido.method))`,
  ],
  [
    "console.log('Esta demonstração usa dados fictícios e permite abrir os editores, sem salvar.');",
    `console.log('Ficha fictícia · perfil ${papel}. Somente a etapa é gravada em memória durante esta demonstração.');`,
  ],
  [
    "  if (comando === 'expirar-sessao') {",
    `  if (comando === 'perder-resposta') cenario.perderResposta = true;
  if (comando === 'fechar-etapas') cenario.fecharEtapas = true;
  if (comando === 'abrir-etapas') cenario.fecharEtapas = false;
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
