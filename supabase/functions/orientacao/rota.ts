import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaOrientacaoNativa } from '../../../netlify/functions/_shared/entrada-orientacao-nativa.ts';
import { decidirServicoAtivo, interruptorDeAmbiente } from '../_shared/edge/ambiente-isolate.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `orientacao` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaOrientacaoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  const url = new URL(request.url);
  const disponibilidade = url.pathname === '/api/orientacoes/disponibilidade';
  if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
    return respostaDeErroEdge('servico_indisponivel');
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaOrientacaoNativa(dependencias);
  } catch {
    // Sem acesso ao banco não há configuração a ler: o ambiente é o padrão de última instância.
    if (disponibilidade)
      return respostaDisponibilidade(interruptorDeAmbiente(fonte, 'FFCM_ORIENTACOES_ATIVADO'));
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Interruptor administrado pela tela (`ffcm.orientacoes.ativo`), com a variável de ambiente como padrão. Não é
  // autorização: a rota segue validando sessão, concessão e atestado no banco.
  const disponivel = await decidirServicoAtivo(
    dependencias.pool,
    'ffcm.orientacoes.ativo',
    fonte,
    'FFCM_ORIENTACOES_ATIVADO',
  );
  if (disponibilidade) return respostaDisponibilidade(disponivel);
  if (!disponivel) return respostaDeErroEdge('servico_indisponivel');
  return entrada.atender(request);
}

function respostaDisponibilidade(disponivel: boolean): Response {
  return Response.json(
    { dados: { disponivel }, request_id: crypto.randomUUID() },
    { headers: cabecalhosErroEdge },
  );
}
