import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import {
  listaConfigurada,
  servicoAtivo,
} from '../../../netlify/functions/_shared/configuracao-servidor.ts';
import { criarEntradaDocumentoCasoNativa } from '../../../netlify/functions/_shared/entrada-documento-caso-nativa.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `documentos` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaDocumentoCasoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  const url = new URL(request.url);
  const disponibilidade = url.pathname === '/api/documentos/disponibilidade';
  if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
    return respostaDeErroEdge('servico_indisponivel');
  let ligado = false;
  // Categorias (FR-029): metadado organizacional, sem dado pessoal.
  let categorias: readonly string[] = [];
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    ligado = await servicoAtivo(dependencias.pool, 'ffcm.documentos.ativo', false);
    if (ligado && disponibilidade)
      categorias = await listaConfigurada(dependencias.pool, 'ffcm.documentos.categorias', []);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  if (disponibilidade)
    return Response.json(
      { dados: { disponivel: ligado, categorias }, request_id: crypto.randomUUID() },
      { headers: cabecalhosErroEdge },
    );
  if (!ligado || !dependencias) return respostaDeErroEdge('servico_indisponivel');
  try {
    entrada ??= criarEntradaDocumentoCasoNativa(dependencias);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  return entrada.atender(request);
}
