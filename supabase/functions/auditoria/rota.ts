import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaConsultaAuditoriaNativa } from '../../../netlify/functions/_shared/entrada-consulta-auditoria-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `auditoria` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaConsultaAuditoriaNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  // Desligada por padrão: ativação exige a prova integrada de autorização administrador-only e de
  // que nenhuma coluna de conteúdo sai na resposta (FR-039). Variável ausente = serviço indisponível.
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaConsultaAuditoriaNativa(dependencias);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Interruptor administrado pela tela (`ffcm.auditoria.consulta_ativa`), com a variável de
  // ambiente como padrão quando o banco não responde ou não tem a chave. Não é autorização: a
  // rota segue validando sessão, concessão e atestado no banco.
  if (
    !(await decidirServicoAtivo(
      dependencias.pool,
      'ffcm.auditoria.consulta_ativa',
      fonte,
      'FFCM_AUDITORIA_CONSULTA_ATIVA',
    ))
  )
    return respostaDeErroEdge('servico_indisponivel');
  return entrada.atender(request);
}
