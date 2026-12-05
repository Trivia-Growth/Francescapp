import { contratosBarreiraContatoHttp } from '../../../packages/contracts/src/barreira-contato-servidor.ts';
import { comporBarreiraContatoNativa } from '../../../netlify/functions/_shared/compor-barreira-contato-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `barreira-contato` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { caminho, fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  const rota = Object.entries(contratosBarreiraContatoHttp).find(
    ([, contrato]) => contrato.metodo === request.method && contrato.caminho === caminho,
  )?.[0] as keyof typeof contratosBarreiraContatoHttp | undefined;
  if (!rota) return respostaDeErroEdge('nao_encontrado');
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Mesmo interruptor do serviço de contatos (`ffcm.contato.ativo`): a conferência prévia faz
  // parte do mesmo fluxo e não tem interruptor separado. Variável de ambiente como padrão
  // quando o banco não responde. Não é autorização.
  if (
    !(await decidirServicoAtivo(
      dependencias.pool,
      'ffcm.contato.ativo',
      fonte,
      'FFCM_CONTATO_ATIVADO',
    ))
  )
    return respostaDeErroEdge('servico_indisponivel');
  return comporBarreiraContatoNativa(request, rota, dependencias);
}
