import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaHabilitacaoCriseNativa } from '../../../netlify/functions/_shared/entrada-habilitacao-crise-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `habilitacao-plano-crise` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaHabilitacaoCriseNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  // Administrador-only; autorização real fica no banco. Desativado por padrão.
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaHabilitacaoCriseNativa(dependencias);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Interruptor administrado pela tela (`ffcm.plano_crise.ativo`), com a variável de ambiente como padrão quando
  // o banco não responde ou não tem a chave. Não é autorização.
  if (
    !(await decidirServicoAtivo(
      dependencias.pool,
      'ffcm.plano_crise.ativo',
      fonte,
      'FFCM_PLANO_CRISE_ATIVO',
    ))
  )
    return respostaDeErroEdge('servico_indisponivel');
  return entrada.atender(request);
}
