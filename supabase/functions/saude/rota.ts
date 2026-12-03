import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaSaudeNativa } from '../../../netlify/functions/_shared/entrada-saude-nativa.ts';
import { decidirServicoAtivo, interruptorDeAmbiente } from '../_shared/edge/ambiente-isolate.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `saude` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaSaudeNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  const url = new URL(request.url);
  const disponibilidade = url.pathname === '/api/saude/disponibilidade';
  if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
    return respostaDeErroEdge('servico_indisponivel');
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaSaudeNativa(dependencias);
  } catch {
    // Sem acesso ao banco, o ambiente é o padrão de última instância (como na Netlify).
    if (disponibilidade)
      return respostaDisponibilidade(interruptorDeAmbiente(fonte, 'FFCM_SAUDE_ATIVADA'));
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Interruptor da tela, com o ambiente como padrão. Não é autorização.
  const disponivel = await decidirServicoAtivo(
    dependencias.pool,
    'ffcm.saude.ativa',
    fonte,
    'FFCM_SAUDE_ATIVADA',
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
