import { servicoAtivo } from './configuracao-servidor.ts';
import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import {
  criarEntradaExecucaoTurno,
  headersExecucaoTurno,
} from './turno-execucao-entrada-nativa.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

export function criarRotaTurnoExecucao(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas,
): (request: Request) => Promise<Response> {
  let dependencias: DependenciasNativas | undefined;
  return async function turnoExecucao(request: Request): Promise<Response> {
    const falha = (codigo: 'configuracao_indisponivel' | 'servico_indisponivel') =>
      Response.json(criarErroPublicoSemCampos(codigo, crypto.randomUUID()), {
        status: 503,
        headers: headersExecucaoTurno,
      });
    try {
      dependencias ??= configurar(ambiente);
    } catch {
      return falha('configuracao_indisponivel');
    }
    try {
      if (!(await servicoAtivo(dependencias.pool, 'ffcm.turno.ativo', false)))
        return falha('servico_indisponivel');
    } catch {
      return falha('servico_indisponivel');
    }
    return criarEntradaExecucaoTurno(dependencias).atender(request);
  };
}
