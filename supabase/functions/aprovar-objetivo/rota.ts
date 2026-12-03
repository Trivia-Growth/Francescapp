import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaAprovarObjetivoPlanoNativa } from '../../../netlify/functions/_shared/entrada-aprovar-objetivo-plano-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `aprovar-objetivo` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaAprovarObjetivoPlanoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  // Administrador sempre, ou colaborador ativo na lista de aprovadores — checagem real no banco.
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaAprovarObjetivoPlanoNativa(dependencias);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Interruptor administrado pela tela (`ffcm.plano.aprovacao_objetivo_ativa`), com a variável de ambiente como padrão quando
  // o banco não responde ou não tem a chave. Não é autorização.
  if (
    !(await decidirServicoAtivo(
      dependencias.pool,
      'ffcm.plano.aprovacao_objetivo_ativa',
      fonte,
      'FFCM_APROVAR_OBJETIVO_PLANO_ATIVO',
    ))
  )
    return respostaDeErroEdge('servico_indisponivel');
  return entrada.atender(request);
}
