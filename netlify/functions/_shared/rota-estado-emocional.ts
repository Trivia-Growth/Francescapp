import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import { criarEntradaEstadoEmocionalNativa } from './entrada-estado-emocional-nativa.ts';

import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

export function criarRotaEstadoEmocional(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaEstadoEmocionalNativa> | undefined;
  let dependencias: DependenciasNativas | undefined;

  return async function estadoEmocional(request: Request): Promise<Response> {
    // Administrador para gravar; autorização real fica no banco. O termo de estado emocional
    // é vocabulário de observação, sem nota ou escala, e não participa de nenhuma decisão de
    // acesso (FR-076/FR-081).
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntradaEstadoEmocionalNativa(dependencias);
    } catch {
      return falha('configuracao_indisponivel');
    }
    // Interruptor administrado, com a variável de ambiente como padrão quando o banco não
    // responde ou não tem a chave. Nasce desligado.
    if (
      !(await servicoAtivo(
        dependencias.pool,
        'ffcm.estado_emocional.ativo',
        ambiente.FFCM_ESTADO_EMOCIONAL_ATIVO === 'true',
      ))
    )
      return falha('servico_indisponivel');
    return entrada.atender(request);
  };
}

function falha(codigo: 'servico_indisponivel' | 'configuracao_indisponivel'): Response {
  return Response.json(criarErroPublicoSemCampos(codigo, crypto.randomUUID()), {
    status: 503,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
