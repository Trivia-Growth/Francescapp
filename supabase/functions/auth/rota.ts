import { consultarSessaoNativa } from '../../../netlify/functions/_shared/auth-nativo/sessao.ts';
import { interruptorDeAmbiente } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `auth` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

export function atender(request: Request, { fonte }: ContextoDeAtendimentoEdge): Promise<Response> {
  // Literal em relação a `auth.ts`: o interruptor desta rota vem SÓ do ambiente, nunca do
  // banco — um valor errado no banco trancaria todo mundo para fora sem saída pela tela
  // (13/11/2026). Não migrar para `decidirServicoAtivo`.
  if (!interruptorDeAmbiente(fonte, 'FFCM_AUTH_ATIVADO'))
    return Promise.resolve(respostaDeErroEdge('servico_indisponivel'));
  return consultarSessaoNativa(request, fonte);
}
