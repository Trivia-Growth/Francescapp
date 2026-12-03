import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaLinhaTempoNativa } from '../../../netlify/functions/_shared/entrada-linha-tempo-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `linha-tempo` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaLinhaTempoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaLinhaTempoNativa(dependencias);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  if (
    !(await decidirServicoAtivo(
      dependencias.pool,
      'ffcm.linha_tempo.ativa',
      fonte,
      'FFCM_LINHA_TEMPO_ATIVA',
    ))
  )
    return respostaDeErroEdge('servico_indisponivel');
  return entrada.atender(request);
}
