import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaPreautorizacaoFamiliarNativa } from '../../../netlify/functions/_shared/entrada-preautorizacao-familiar-nativa.ts';
import { interruptorDeAmbiente } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `preautorizacoes-familiares` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaPreautorizacaoFamiliarNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  // Administrador-only; a autorização que vale é a do banco. Mesma capacidade exigida
  // para convidar: quem convida é quem cancela.
  // Gate fixo: o convite familiar ainda não foi comprovado com caixa de entrada real,
  // e cancelar faz parte do mesmo fluxo. Sai junto com ele.
  const integracaoComprovada = false;
  if (!integracaoComprovada || !interruptorDeAmbiente(fonte, 'FFCM_CANCELAR_PREAUTORIZACAO_ATIVO'))
    return respostaDeErroEdge('servico_indisponivel');
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaPreautorizacaoFamiliarNativa(dependencias);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  return entrada.atender(request);
}
