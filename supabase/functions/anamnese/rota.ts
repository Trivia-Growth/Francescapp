import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { listaConfigurada } from '../../../netlify/functions/_shared/configuracao-servidor.ts';
import { anamneseAtiva } from '../../../netlify/functions/_shared/disponibilidade-anamnese.ts';
import { criarEntradaAnamneseNativa } from '../../../netlify/functions/_shared/entrada-anamnese-nativa.ts';
import { decidirServicoAtivo, interruptorDeAmbiente } from '../_shared/edge/ambiente-isolate.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `anamnese` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaAnamneseNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  const url = new URL(request.url);
  const disponibilidade = url.pathname === '/api/anamnese/historico/disponibilidade';
  if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
    return respostaDeErroEdge('servico_indisponivel');
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaAnamneseNativa(dependencias);
  } catch {
    // Sem acesso ao banco, o ambiente é o padrão de última instância (como na Netlify).
    if (disponibilidade)
      return respostaDisponibilidade(
        interruptorDeAmbiente(fonte, 'FFCM_ANAMNESE_ATIVADA') &&
          interruptorDeAmbiente(fonte, 'FFCM_HISTORICO_ANAMNESE_ATIVADO'),
        [],
      );
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Interruptores da tela, com o ambiente como padrão. Não são autorização.
  const [ativa, historico] = await Promise.all([
    anamneseAtiva(dependencias.pool, fonte),
    decidirServicoAtivo(
      dependencias.pool,
      'ffcm.anamnese.historico_ativo',
      fonte,
      'FFCM_HISTORICO_ANAMNESE_ATIVADO',
    ),
  ]);
  if (disponibilidade) {
    // Roteiro (FR-003): metadado organizacional, sem dado pessoal.
    const roteiro = ativa
      ? await listaConfigurada(dependencias.pool, 'ffcm.anamnese.roteiro', [])
      : [];
    return respostaDisponibilidade(ativa && historico, roteiro);
  }
  if (!ativa) return respostaDeErroEdge('servico_indisponivel');
  if (url.pathname.endsWith('/historico') && !historico)
    return respostaDeErroEdge('servico_indisponivel');
  return entrada.atender(request);
}

function respostaDisponibilidade(disponivel: boolean, roteiro: readonly string[]): Response {
  return Response.json(
    { dados: { disponivel, roteiro }, request_id: crypto.randomUUID() },
    { headers: cabecalhosErroEdge },
  );
}
