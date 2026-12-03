import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { comporAgendaGoogle } from './compor-agenda-google.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

export function criarRotaAgendaGoogle(
  ambiente: FonteDeConfiguracao,
  configurar?: (fonte: FonteDeConfiguracao) => DependenciasNativas,
): (request: Request) => Promise<Response> {
  return async function agendaGoogle(request: Request): Promise<Response> {
    try {
      return await comporAgendaGoogle(request, ambiente, configurar?.(ambiente));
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
