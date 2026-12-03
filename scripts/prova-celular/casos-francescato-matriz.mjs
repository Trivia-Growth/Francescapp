// Usa as amostras, marcos e fixture da fatia 1, selecionando só a Carteira.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

function consumirOpcao(opcao) {
  const indice = process.argv.indexOf(opcao, 2);
  if (indice < 0) return false;
  process.argv.splice(indice, 1);
  return true;
}

const modoRico = consumirOpcao('--rico');
const rodada300 = consumirOpcao('--300');
const administrador = consumirOpcao('--administrador');
assert.ok(!administrador || rodada300, '--administrador exige --300');
assert.ok(
  !(modoRico || rodada300) || !process.argv.includes('--interacoes'),
  '--rico e --300 medem somente a matriz normal',
);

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
const leiturasRicas = [
  [
    "import assert from 'node:assert/strict';",
    "import assert from 'node:assert/strict';\nimport { criarFixtureRica, rotaListaRica } from './casos-francescato-rico-fixture.mjs';\nconst fixtureRica = await criarFixtureRica();",
  ],
  [
    'if (exigeTransporteFixture(url.pathname)) {',
    'if (fixtureRica.atende(url.pathname) || exigeTransporteFixture(url.pathname)) {',
  ],
  [
    'const resposta = obterResposta(url, pedido.method(), {\n        ...cenario,\n        ordemGeral: ordemDoPedido,\n      });',
    'const resposta = fixtureRica.atende(url.pathname)\n' +
      '        ? fixtureRica.responder(url, pedido.method(), cenario,\n' +
      '            url.pathname === rotaListaRica ? pedido.postDataJSON() : undefined)\n' +
      '        : obterResposta(url, pedido.method(), { ...cenario, ordemGeral: ordemDoPedido });',
  ],
  [
    'const fria = await medir(`${entrada}-fria`, entrada, 0);',
    'const fria = await medir(`${entrada}-fria`, entrada, 0);\n' +
      '      const primeira = fria.requisicoes.filter(({ caminho }) => caminho === rotaListaRica);\n' +
      "      assert.deepEqual(primeira.map(({ metodo, status }) => [metodo, status]), [['POST', 200]]);\n" +
      '      assert.ok(!fria.requisicoes.some(({ caminho }) => caminho === caminhoLista));',
  ],
  [
    "await busca.fill('Ângela');\n        await linhaAlvo.waitFor();",
    "await busca.fill('Ângela Souza Ficcional');\n        await busca.press('Enter');\n" +
      "        await pagina.locator(linha).nth(1).waitFor({ state: 'detached' });\n" +
      '        await linhaAlvo.waitFor();',
  ],
  [
    "buscaPreservada: (await busca.inputValue()) === 'Ângela',",
    "buscaPreservada: (await busca.inputValue()) === 'Ângela Souza Ficcional',",
  ],
  ["modo: modo ?? 'matriz',", "modo: 'matriz-rica',"],
];
const serie300 = [
  ['for (const atraso of modo ? [0] : [0, 300, 1200])', 'for (const atraso of [300])'],
  [
    'capturar: atraso === 0 && amostra === 1,',
    `capturar: amostra === 1, perfil: ${JSON.stringify(administrador ? 'administrador' : 'profissional')},`,
  ],
  [
    "        if (cenario.extra === 'volta-expirada') {",
    '        inicio = rede.rede.length;\n' +
      "        await interagir(linhaAlvo, 'ficha', formato, teclado);\n" +
      "        await medir('ficha-antes-de-expirar', 'ficha', inicio);\n" +
      '        await pagina.evaluate(() => {\n' +
      '          const agora = Date.now.bind(Date);\n' +
      '          Date.now = () => agora() + 61000;\n' +
      '        });\n' +
      '        inicio = rede.rede.length;\n' +
      "        await interagir(pagina.locator(voltar), 'casos', formato, teclado);\n" +
      "        const expirado = await medir('retorno-expirado', 'casos', inicio);\n" +
      "        const paginaNova = expirado.requisicoes.find((r) => ['/api/pacientes', '/api/pacientes/casos'].includes(r.caminho));\n" +
      "        assert.ok(paginaNova?.fim > 0 && expirado.marcos.acao.ms >= paginaNova.fim, 'A volta após 61 s aguarda a nova página.');\n" +
      "        if (cenario.extra === 'volta-expirada') {",
  ],
];
const gancho = registerHooks({
  load(url, contexto, carregar) {
    const resultado = carregar(url, contexto);
    if (url !== modulo) return resultado;
    const modoInteracoes = process.argv.includes('--interacoes');
    if (modoInteracoes && !process.argv.includes('retorno-paginado')) return resultado;
    const alteracoes = modoInteracoes
      ? geometriaDoRetorno
      : [...recortes, ...(modoRico ? leiturasRicas : []), ...(rodada300 ? serie300 : [])];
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
