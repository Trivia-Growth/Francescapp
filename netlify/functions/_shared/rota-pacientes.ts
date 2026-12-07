import { caminhoListaCasos } from '../../../packages/contracts/src/lista-casos.ts';
import { caminhoTelaLista } from '../../../packages/contracts/src/tela-lista-caminhos.ts';
import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import {
  caminhoAcompanhamentoFamilia,
  caminhoPortalFamilia,
  caminhoPublicacoesFamilia,
} from '../../../packages/contracts/src/portal-familia.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import {
  configurarDependenciasNativas,
  type DependenciasNativas,
} from './configurar-dependencias-nativas.ts';
import { criarEntradaPacientesNativa } from './entrada-pacientes-nativa.ts';
import { atenderEtapasCaso, caminhosDaRotaEtapasCaso, falhaEtapasCaso } from './etapas-caso.ts';

/** Rota de pacientes, a mesma nos dois runtimes: a função Netlify a monta com `process.env`
 * e a Edge Function com a fotografia do isolate (migrar-rotas-para-edge-functions, 6.1, D3). */
export function criarRotaPacientes(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas = configurarDependenciasNativas,
): (request: Request) => Promise<Response> {
  let dependencias: DependenciasNativas | undefined;
  // A entrada usa o mesmo pool do interruptor de serviço: um só pool por instância.
  const entrada = criarEntradaPacientesNativa(ambiente, () => {
    dependencias ??= configurar(ambiente);
    return dependencias;
  });
  return async function pacientes(request: Request): Promise<Response> {
    const caminho = new URL(request.url).pathname;
    if (casarCaminho(caminhosDaRotaEtapasCaso, caminho)) {
      try {
        dependencias ??= configurar(ambiente);
      } catch {
        return falhaEtapasCaso('configuracao_indisponivel');
      }
      if (!(await servicoAtivo(dependencias.pool, 'ffcm.etapas_caso.ativo', false)))
        return falhaEtapasCaso('nao_encontrado');
      return atenderEtapasCaso(request, dependencias);
    }
    const familiar = caminho === '/api/familiar/pacientes';
    const pacienteFamiliar = /^\/api\/familiar\/pacientes\/[^/]+$/.test(caminho);
    // Os dois caminhos da família continuam governados pela variável de ambiente, e não pela
    // tela: fazem parte de uma jornada cuja entrada (`auth.ts`) também ficou de fora, pelo mesmo
    // motivo. Dar à administração um interruptor que não liga nada seria pior que não ter.
    if (
      pacienteFamiliar
        ? ambiente.FFCM_CONSULTA_PACIENTE_FAMILIAR !== 'true'
        : familiar && ambiente.FFCM_FAMILIAR_PACIENTES_ATIVO !== 'true'
    )
      return indisponivel();
    if (
      (caminho === caminhoListaCasos || caminho === caminhoTelaLista) &&
      ambiente.FFCM_LISTA_CASOS_RICA !== 'true'
    )
      return entrada.atender(request);
    if (
      casarCaminho(
        [caminhoPortalFamilia, caminhoAcompanhamentoFamilia, caminhoPublicacoesFamilia],
        caminho,
      )
    ) {
      // A própria RPC consulta a flag e as fontes na mesma transação.
      return entrada.atender(request);
    }
    if (!familiar && !pacienteFamiliar) {
      try {
        dependencias ??= configurar(ambiente);
      } catch {
        return indisponivel();
      }
      // Interruptor administrado pela tela (`ffcm.pacientes.ativo`), com a variável de ambiente
      // como padrão quando o banco não responde. Não é autorização: quem vê quem continua sendo
      // decidido por concessão e RLS.
      if (
        !(await servicoAtivo(
          dependencias.pool,
          'ffcm.pacientes.ativo',
          ambiente.FFCM_PACIENTES_ATIVADO === 'true',
        ))
      )
        return indisponivel();
    }
    return entrada.atender(request);
  };
}

function indisponivel(): Response {
  return Response.json(criarErroPublicoSemCampos('servico_indisponivel', crypto.randomUUID()), {
    status: 503,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
