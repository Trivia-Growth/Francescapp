import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaPlanoNativa } from '../../../netlify/functions/_shared/entrada-plano-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `plano` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaPlanoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  // Autorização real fica no banco (sessão, concessão e atestado).
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaPlanoNativa(dependencias);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Interruptor administrado pela tela (`ffcm.plano.ativo`), com a variável de ambiente como padrão quando
  // o banco não responde ou não tem a chave. Não é autorização.
  if (
    !(await decidirServicoAtivo(dependencias.pool, 'ffcm.plano.ativo', fonte, 'FFCM_PLANO_ATIVADO'))
  )
    return respostaDeErroEdge('servico_indisponivel');
  return entrada.atender(request);
}
