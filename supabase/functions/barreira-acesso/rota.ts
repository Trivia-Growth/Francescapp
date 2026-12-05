import { contratosBarreiraAcessoHttp } from '../../../packages/contracts/src/barreira-acesso-servidor.ts';
import { comporBarreiraAcessoNativa } from '../../../netlify/functions/_shared/compor-barreira-acesso-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `barreira-acesso` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { caminho, fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  const rota = Object.entries(contratosBarreiraAcessoHttp).find(
    ([, contrato]) => contrato.metodo === request.method && contrato.caminho === caminho,
  )?.[0] as keyof typeof contratosBarreiraAcessoHttp | undefined;
  if (!rota) return respostaDeErroEdge('nao_encontrado');
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Dois interruptores administrados pela tela, com as variáveis de ambiente como padrão quando
  // o banco não responde. Não são autorização.
  const [acesso, barreira] = await Promise.all([
    decidirServicoAtivo(
      dependencias.pool,
      'ffcm.acesso_paciente.ativo',
      fonte,
      'FFCM_ACESSO_PACIENTE_ATIVADO',
    ),
    decidirServicoAtivo(
      dependencias.pool,
      'ffcm.acesso_paciente.barreira_ativa',
      fonte,
      'FFCM_BARREIRA_ACESSO_ATIVADA',
    ),
  ]);
  if (!acesso || !barreira) return respostaDeErroEdge('servico_indisponivel');
  return comporBarreiraAcessoNativa(request, rota, dependencias);
}
