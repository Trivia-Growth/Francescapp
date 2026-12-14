import { lerJsonLimitado } from './ler-json-ate-8-kib.ts';
import {
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import { cancelarPreautorizacaoFamiliarSchema } from '../../../packages/contracts/src/identidade.ts';
import { comporPreautorizacaoFamiliarNativo } from './compor-preautorizacao-familiar-nativo.ts';
import { caixaConviteFamiliarLocal } from './auth-nativo/caixa-convite-familiar-local.ts';
import {
  configurarDependenciasNativas,
  type DependenciasNativas,
} from './configurar-dependencias-nativas.ts';

import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';

const caminho = '/api/admin/convites-familiares/cancelamento';

/** Rota de cancelamento do convite familiar, a mesma nos dois runtimes (migrar-rotas-para-edge-functions, 6.1, D3): a
 * função Netlify a monta com `process.env`, a Edge Function com a fotografia do isolate. */
export function criarRotaCancelarConviteFamiliar(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas = configurarDependenciasNativas,
): (request: Request) => Promise<Response> {
  let dependencias: DependenciasNativas | undefined;
  return async function cancelarConvite(request: Request): Promise<Response> {
    const requestId = crypto.randomUUID();
    const headers = {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    };
    const erro = (
      codigo: 'entrada_invalida' | 'sem_permissao' | 'servico_indisponivel',
      status: number,
    ) => Response.json(criarErroPublicoSemCampos(codigo, requestId), { status, headers });
    const integracaoComprovada = false;
    if (
      (!integracaoComprovada && !caixaConviteFamiliarLocal(ambiente)) ||
      ambiente.FFCM_CONVITE_FAMILIAR_ATIVO !== 'true'
    )
      return erro('servico_indisponivel', 503);
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== caminho || url.search || url.hash)
      return erro('entrada_invalida', 422);
    if (
      request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
      'application/json'
    )
      return erro('entrada_invalida', 422);
    let corpo: unknown;
    try {
      corpo = await lerJsonLimitado(request, 4096);
    } catch {
      return erro('entrada_invalida', 422);
    }
    const entrada = cancelarPreautorizacaoFamiliarSchema.safeParse(corpo);
    if (!entrada.success) return erro('entrada_invalida', 422);
    try {
      dependencias ??= configurar(ambiente);
      const resultado = await comporPreautorizacaoFamiliarNativo(
        request,
        { operacao: 'cancelar', ...entrada.data },
        { ...dependencias, fonte: ambiente },
      );
      if (!resultado.ok)
        return Response.json(
          criarErroPublicoSemCampos(resultado.erro.codigo, resultado.request_id),
          {
            status: statusErroHttp[resultado.erro.codigo],
            headers,
          },
        );
      return Response.json(
        { dados: resultado.dados, request_id: resultado.request_id },
        { headers },
      );
    } catch {
      return erro('servico_indisponivel', 503);
    }
  };
}
