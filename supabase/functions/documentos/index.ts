import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import {
  listaConfigurada,
  servicoAtivo,
} from '../../../netlify/functions/_shared/configuracao-servidor.ts';
import { criarEntradaDocumentoCasoNativa } from '../../../netlify/functions/_shared/entrada-documento-caso-nativa.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3); a ordem dos gates é
 * literal em relação a `netlify/functions/documentos.ts` (FR-029 a FR-031). O padrão de
 * ambiente é fixo em desligado, como lá: só o banco liga `ffcm.documentos.ativo`. */

export const nome = 'documentos';
export const caminhos = [
  '/api/pacientes/:paciente_id/documentos',
  '/api/pacientes/:paciente_id/documentos/:documento_id/arquivo',
  '/api/documentos/disponibilidade',
] as const;

let entrada: ReturnType<typeof criarEntradaDocumentoCasoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasNativas> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { fonte }) {
    const url = new URL(request.url);
    const disponibilidade = url.pathname === '/api/documentos/disponibilidade';
    if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
      return respostaDeErroEdge('servico_indisponivel');
    let ligado = false;
    // Categorias (FR-029): metadado organizacional, sem dado pessoal.
    let categorias: readonly string[] = [];
    try {
      dependencias ??= configurarDependenciasNativas(fonte);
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
  },
});

Deno.serve(atender);
