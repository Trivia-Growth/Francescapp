import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaPendenciaNativa } from '../../../netlify/functions/_shared/entrada-pendencia-nativa.ts';
import { decidirServicoAtivo, interruptorDeAmbiente } from '../_shared/edge/ambiente-isolate.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `pendencias` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaPendenciaNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  const url = new URL(request.url);
  const disponibilidade = url.pathname === '/api/pendencias/disponibilidade';
  if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
    return respostaDeErroEdge('servico_indisponivel');
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaPendenciaNativa(dependencias);
  } catch {
    // Sem acesso ao banco, o ambiente é o padrão de última instância (como na Netlify).
    if (disponibilidade)
      return respostaDisponibilidade(interruptorDeAmbiente(fonte, 'FFCM_PENDENCIAS_ATIVADAS'));
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Interruptor da tela, com o ambiente como padrão. Não é autorização.
  const disponivel = await decidirServicoAtivo(
    dependencias.pool,
    'ffcm.pendencias.ativas',
    fonte,
    'FFCM_PENDENCIAS_ATIVADAS',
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
