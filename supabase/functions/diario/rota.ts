import {
  chaveModelosRegistro,
  modelosDoCatalogo,
} from '../../../packages/contracts/src/registro-rapido.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { listaConfigurada } from '../../../netlify/functions/_shared/configuracao-servidor.ts';
import { criarEntradaDiarioNativa } from '../../../netlify/functions/_shared/entrada-diario-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `diario` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaDiarioNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  const url = new URL(request.url);
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaDiarioNativa(dependencias);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  // Interruptor da tela, com o ambiente como padrão. Não é autorização.
  const disponivel = await decidirServicoAtivo(
    dependencias.pool,
    'ffcm.diario.ativo',
    fonte,
    'FFCM_DIARIO_ATIVADO',
  );
  if (url.pathname === '/api/diario/disponibilidade') {
    if (request.method !== 'GET' || url.search || url.hash)
      return respostaDeErroEdge('servico_indisponivel');
    // Áreas da síntese (FR-009): metadado organizacional, sem dado pessoal.
    const [areas, catalogo] = disponivel
      ? await Promise.all([
          listaConfigurada(dependencias.pool, 'ffcm.diario.areas_sintese', []),
          listaConfigurada(dependencias.pool, chaveModelosRegistro, []),
        ])
      : [[], []];
    const modelos = modelosDoCatalogo(catalogo, areas);
    return Response.json(
      { dados: { disponivel, areas, modelos }, request_id: crypto.randomUUID() },
      { headers: cabecalhosErroEdge },
    );
  }
  if (!disponivel) return respostaDeErroEdge('servico_indisponivel');
  return entrada.atender(request);
}
