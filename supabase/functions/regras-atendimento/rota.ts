import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaRegrasAtendimentoNativa } from '../../../netlify/functions/_shared/entrada-regras-atendimento-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `regras-atendimento` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaRegrasAtendimentoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  // Desligada por padrão: ativação exige a prova integrada de que só sessão válida lê e de que
  // nenhuma chave de 'servidor' ou 'administracao' escapa por este caminho (FR-041).
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaRegrasAtendimentoNativa(dependencias);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Interruptor administrado pela tela (`ffcm.regras.ativa`), com a variável de ambiente
  // como padrão quando o banco não responde ou não tem a chave. Não é autorização: a rota
  // segue validando sessão, concessão e atestado no banco.
  if (
    !(await decidirServicoAtivo(dependencias.pool, 'ffcm.regras.ativa', fonte, 'FFCM_REGRAS_ATIVA'))
  )
    return respostaDeErroEdge('servico_indisponivel');
  return entrada.atender(request);
}
