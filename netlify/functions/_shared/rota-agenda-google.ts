import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { comporAgendaGoogle } from './compor-agenda-google.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { criarFuncaoEdge } from '../../../supabase/functions/_shared/edge/funcao-edge.ts';
import {
  prepararImportacaoHospedada,
  type ContextoImportacaoHospedada,
  type SelecaoImportacaoHospedada,
} from './agenda-google-importacao-hospedada.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

function criarRotaComIngresso(
  ambiente: FonteDeConfiguracao,
  configurar?: (fonte: FonteDeConfiguracao) => DependenciasNativas,
) {
  return async function agendaGoogle(
    request: Request,
    hospedada?: ContextoImportacaoHospedada,
  ): Promise<Response> {
    try {
      return await comporAgendaGoogle(request, ambiente, undefined, configurar, hospedada);
    } catch {
      /* Flag desligada, configuração incompleta ou dependência indisponível: falha fechada. */
    }
    return Response.json(criarErroPublicoSemCampos('servico_indisponivel', crypto.randomUUID()), {
      status: 503,
      headers: {
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      },
    });
  };
}

export function criarRotaAgendaGoogle(
  ambiente: FonteDeConfiguracao,
  configurar?: (fonte: FonteDeConfiguracao) => DependenciasNativas,
) {
  const rota = criarRotaComIngresso(ambiente, configurar);
  return (request: Request) => rota(request);
}

/** A composição dedicada é a única que recebe o ingresso da requisição original. */
export function criarRotaAgendaGoogleNaEdge(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas,
  caminhos: readonly string[],
  selecao?: SelecaoImportacaoHospedada,
) {
  const rota = criarRotaComIngresso(ambiente, configurar);
  return criarFuncaoEdge<ContextoImportacaoHospedada>(
    {
      nome: 'agenda-google',
      caminhos,
      ...(selecao
        ? {
            prepararIngresso: (original: Request) =>
              prepararImportacaoHospedada(ambiente, original, selecao),
          }
        : {}),
      atender: (request, contexto) => rota(request, contexto.ingresso),
    },
    ambiente,
  );
}
