import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import { criarEntradaFichaPlantaoNativa } from './entrada-ficha-plantao-nativa.ts';

import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

export function criarRotaFichaPlantao(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaFichaPlantaoNativa> | undefined;
  let dependencias: DependenciasNativas | undefined;

  /** FR-073 a FR-077 e FR-081. Superfície única de registro do plantão. A submissão é atômica
   * no banco: ou toda a ficha grava, ou nada grava. Autorização, auditoria e exigência de
   * turno aberto são do banco; aqui só há o interruptor próprio, que nasce desligado. */
  return async function fichaPlantao(request: Request): Promise<Response> {
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntradaFichaPlantaoNativa(dependencias);
    } catch {
      return falha('configuracao_indisponivel');
    }
    // Interruptor administrado, com a variável de ambiente como padrão quando o banco não
    // responde ou não tem a chave. Falha fechada: sem decisão explícita, a rota não existe.
    if (
      !(await servicoAtivo(
        dependencias.pool,
        'ffcm.ficha_plantao.ativo',
        ambiente.FFCM_FICHA_PLANTAO_ATIVO === 'true',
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
