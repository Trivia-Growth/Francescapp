import { criarErroPublicoSemCampos } from '../../packages/contracts/src/erros.ts';
import { envelope, id } from '../../web/fixtures/comum.ts';
import { sessaoAdministrador } from '../../web/fixtures/sessao.ts';
import { caminhoLista, caminhoSessao, caso, obterResposta } from './francescato-fixture.mjs';

const detalhe = `${caminhoLista}/${caso.id}`;
export const reconciliarTurno = `${detalhe}/execucao-turno/reconciliar`;
const pedidosSemGravacao = new Set([
  '/api/agenda/google/vinculos/consulta',
  '/api/agenda/realizacao/consulta',
  reconciliarTurno,
]);
const leituras = new Map([
  ['/api/diario/disponibilidade', { disponivel: true, areas: [] }],
  ['/api/documentos/disponibilidade', { disponivel: true, categorias: ['Laudo'] }],
  [`${detalhe}/diario`, []],
  [`${detalhe}/documentos`, { documentos: [] }],
  [`${detalhe}/turnos/atual`, null],
  [`${detalhe}/turnos/ultimo`, null],
  [`${detalhe}/rede-cuidado`, null],
  [`${detalhe}/execucao-turno/catalogo`, []],
  [`${detalhe}/execucao-turno/consentimento`, null],
]);

// O POST de reconciliação do turno só devolve a barreira fictícia em repouso.
export function aceitaPedidoDeConteudo(caminho, metodo) {
  return metodo === 'GET' || (metodo === 'POST' && pedidosSemGravacao.has(caminho));
}

export function obterRespostaConteudo(url, metodo, cenario) {
  const { perfil, sessaoRevogada, extra, escritaCadastro, agendaNegada } = cenario;
  const caminho = url.pathname;
  if (!sessaoRevogada && perfil !== 'familia') {
    if (metodo === 'POST' && caminho === reconciliarTurno && perfil === 'profissional') {
      return { status: 200, corpo: envelope({ epoca: 1, resultado_pendente: null }) };
    }
    if (metodo === 'GET') {
      if (
        (agendaNegada || extra === 'agenda-sem-escrita') &&
        caminho === '/api/agenda/google/pendencia'
      ) {
        return { status: 403, corpo: criarErroPublicoSemCampos('sem_permissao', id(99, 1)) };
      }
      if (leituras.has(caminho)) return { status: 200, corpo: envelope(leituras.get(caminho)) };
      if (
        caminho === caminhoSessao &&
        perfil === 'administrador' &&
        (escritaCadastro === false || extra === 'administrador-sem-cadastro')
      ) {
        return {
          status: 200,
          corpo: envelope({
            ...sessaoAdministrador,
            capacidades: sessaoAdministrador.capacidades.filter(
              (c) => c !== 'administrar_cadastro',
            ),
          }),
        };
      }
    }
  }
  return obterResposta(url, metodo, cenario);
}
