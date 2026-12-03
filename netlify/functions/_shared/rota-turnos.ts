import { contratosBarreiraTurnoHttp } from '../../../packages/contracts/src/turno-barreira-servidor.ts';
import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import { comporBarreiraTurnoNativa } from './turno-compor-barreira-nativa.ts';
import { criarEntradaTurnoNativa } from './turno-entrada-nativa.ts';
import { criarEntradaTurnoGrupo3, rotaGrupo3 } from './turno-grupo3-entrada-nativa.ts';

import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

export function criarRotaTurnos(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas,
): (request: Request) => Promise<Response> {
  let dependencias: DependenciasNativas | undefined;

  /** Preparado localmente. Interruptor fechado por padrão; ativação exige gates reais da fatia. */
  return async function turnos(request: Request): Promise<Response> {
    const falha = (codigo: 'servico_indisponivel' | 'configuracao_indisponivel') =>
      Response.json(criarErroPublicoSemCampos(codigo, crypto.randomUUID()), {
        status: 503,
        headers: {
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        },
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
    if (rotaGrupo3(request)) return criarEntradaTurnoGrupo3(dependencias).atender(request);
    const rota = Object.entries(contratosBarreiraTurnoHttp).find(
      ([, contrato]) =>
        contrato.metodo === request.method && contrato.caminho === new URL(request.url).pathname,
    )?.[0] as keyof typeof contratosBarreiraTurnoHttp | undefined;
    if (rota) return comporBarreiraTurnoNativa(request, rota, dependencias);
    return criarEntradaTurnoNativa(dependencias).atender(request);
  };
}
