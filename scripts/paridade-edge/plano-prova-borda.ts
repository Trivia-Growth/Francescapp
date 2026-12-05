import assert from 'node:assert/strict';
import toml from '@iarna/toml';
import {
  gerarBlocoNetlifyToml,
  tabelaEncaminhamentoApi,
} from '../../netlify/functions/_shared/encaminhamento-api.ts';
import { casarCaminho } from '../../supabase/functions/_shared/edge/caminho-edge.ts';
import { funcaoPublicada } from './assinatura-local.ts';
import type { Lote } from './tipos.ts';

const funcoes = [
  'plano',
  'aprovador-plano',
  'aprovar-objetivo',
  'campo-extra-plano',
  'habilitacao-plano-crise',
  'plano-crise',
  'orientacao',
  'encaminhamento',
  'tarefas-cuidado',
];

const funcao = process.argv[2];
if (!funcao) {
  const tabela = tabelaEncaminhamentoApi.map((rota) =>
    funcoes.includes(rota.funcao) ? { ...rota, destino: 'edge' as const } : rota,
  );
  const caminhos = tabela.filter((rota) => funcoes.includes(rota.funcao));
  assert.equal(caminhos.length, 20);
  const redirects = (rotas: typeof tabela) =>
    toml.parse(gerarBlocoNetlifyToml(rotas)).redirects as { from: string }[];
  const corte = redirects(tabela);
  for (const caminho of caminhos) {
    const { lote }: { lote: Lote } = await import(`./plano-${caminho.funcao}.ts`);
    assert.ok(
      lote.casos.vigente?.some((caso) => {
        const url = new URL(caso.caminho, 'http://localhost:5173');
        return casarCaminho([caminho.padrao], url.pathname) !== null;
      }),
      `Falta caso HTTP para ${caminho.padrao}.`,
    );
    const modulo = await import(`../../netlify/functions/${caminho.funcao}.ts`);
    const configurados = [modulo.config?.path ?? []].flat() as string[];
    // Antes do corte, o caminho restaurado tem dono na Netlify; depois, sai do `config.path`.
    const real = tabelaEncaminhamentoApi.find((rota) => rota.padrao === caminho.padrao);
    assert.equal(
      configurados.includes(caminho.padrao),
      real?.destino === 'netlify',
      'O config.path da Netlify acompanha o destino real do caminho.',
    );
    assert.equal(corte.filter((regra) => regra.from === caminho.padrao).length, 1);
    const revertido = tabela.map((rota) =>
      rota === caminho ? { ...rota, destino: 'netlify' as const } : rota,
    );
    assert.deepEqual(
      redirects(revertido),
      corte.filter((regra) => regra.from !== caminho.padrao),
      `A reversão de ${caminho.padrao} só remove seu próprio rewrite.`,
    );
  }
  const padroes = caminhos.map((caminho) => caminho.padrao);
  for (const segmento of ['nao%2fuuid', '%2e%2e']) {
    const url = new URL(`http://localhost:5173/api/pacientes/${segmento}/plano`);
    assert.equal(casarCaminho(padroes, url.pathname), null, 'Segmento malformado na borda.');
  }
  console.log(`ok     ${caminhos.length} reversões individuais no gerador de rewrites`);
} else {
  assert.ok(funcoes.includes(funcao), 'Função fora do lote 3.');
  const base = process.env.FFCM_PROVA_EDGE_BASE;
  assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base));
  const { lote }: { lote: Lote } = await import(`./plano-${funcao}.ts`);
  const caso = lote.casos.vigente?.[0];
  assert.ok(caso, 'O controle de acesso direto precisa de caminho válido.');
  const resposta = await fetch(`${base}/${funcaoPublicada(lote.funcao)}${caso.caminho}`, {
    method: caso.metodo ?? 'GET',
  });
  assert.equal(resposta.status, 404, 'Acesso direto sem assinatura.');
  const corpo = (await resposta.json()) as { erro?: { codigo?: string } };
  assert.equal(corpo.erro?.codigo, 'nao_encontrado');
}
