import { criarErroPublicoSemCampos } from '../../packages/contracts/src/erros.ts';
import { id } from '../../web/fixtures/comum.ts';
import { caminhoLista, caso, obterResposta } from './francescato-fixture.mjs';
import { obterRespostaConteudo } from './home-conteudo-fixture.mjs';

export { aceitaPedidoDeConteudo } from './home-conteudo-fixture.mjs';

// A fixture compartilhada não atribui calendário de revisão às pessoas.
// Nesta prova, apenas a primeira pessoa tem revisão vencida.
function comCalendarioDeRevisao(url, resposta) {
  if (
    resposta?.status === 200 &&
    url.pathname === caminhoLista &&
    url.searchParams.get('filtro_revisao') === 'vencida'
  ) {
    const { dados } = resposta.corpo;
    return {
      ...resposta,
      corpo: {
        ...resposta.corpo,
        dados: {
          itens: dados.itens.filter(({ id }) => id === caso.id),
          proximo_cursor: null,
        },
      },
    };
  }
  return resposta;
}

export function obterRespostaCasos(url, metodo, cenario) {
  return comCalendarioDeRevisao(url, obterResposta(url, metodo, cenario));
}

export function obterRespostaConteudoCasos(url, metodo, cenario) {
  if (cenario.falharProximaLista && metodo === 'GET' && url.pathname === caminhoLista) {
    cenario.falharProximaLista = false;
    return {
      status: 503,
      corpo: criarErroPublicoSemCampos('servico_indisponivel', id(99, 1)),
    };
  }
  return comCalendarioDeRevisao(url, obterRespostaConteudo(url, metodo, cenario));
}
