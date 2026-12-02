import {
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import {
  configurarDependenciasNativas,
  type DependenciasNativas,
} from './configurar-dependencias-nativas.ts';
import {
  cabecalhosAcessoPaciente,
  criarEntradaAcessoPacienteNativa,
} from './entrada-acesso-paciente-nativa.ts';

/** Rota de acessos do paciente (concessão e revogação), a mesma nos dois runtimes
 * (migrar-rotas-para-edge-functions, 6.1, D3). */
export function criarRotaAcessoPaciente(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas = configurarDependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaAcessoPacienteNativa> | undefined;
  let dependencias: DependenciasNativas | undefined;
  return async function acessoPaciente(request: Request): Promise<Response> {
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntradaAcessoPacienteNativa(dependencias);
    } catch {
      return Response.json(
        criarErroPublicoSemCampos('configuracao_indisponivel', crypto.randomUUID()),
        {
          status: statusErroHttp.configuracao_indisponivel,
          headers: cabecalhosAcessoPaciente,
        },
      );
    }
    // O ambiente é o padrão de última instância dos dois interruptores; a decisão de
    // disponibilidade continua sendo do banco, e a autorização segue sendo do banco.
    return entrada.atender(request, {
      acessoAtivo: ambiente.FFCM_ACESSO_PACIENTE_ATIVADO === 'true',
      barreiraAtiva: ambiente.FFCM_BARREIRA_ACESSO_ATIVADA === 'true',
    });
  };
}
