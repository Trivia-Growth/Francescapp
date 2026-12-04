import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaSolicitacaoTitularNativa } from '../../../netlify/functions/_shared/entrada-solicitacao-titular-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `solicitacoes-titular` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaSolicitacaoTitularNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  // Desligada por padrão: ativação exige a prova integrada de autorização administrador-only, de
  // que o texto só trafega cifrado e de que `responder` não altera nada além da própria
  // solicitação (FR-040). Variável ausente = serviço indisponível.
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaSolicitacaoTitularNativa(dependencias);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Interruptor administrado pela tela (`ffcm.lgpd.ativa`), com a variável de ambiente
  // como padrão quando o banco não responde ou não tem a chave. Não é autorização: a rota
  // segue validando sessão, concessão e atestado no banco.
  if (!(await decidirServicoAtivo(dependencias.pool, 'ffcm.lgpd.ativa', fonte, 'FFCM_LGPD_ATIVA')))
    return respostaDeErroEdge('servico_indisponivel');
  return entrada.atender(request);
}
