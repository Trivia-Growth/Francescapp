import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import {
  configurarDependenciasNativas,
  type DependenciasNativas,
} from './configurar-dependencias-nativas.ts';
import { criarEntradaEdicaoPacienteNativa } from './entrada-edicao-paciente-nativa.ts';
import { atenderFotoPerfil, rotaFotoPerfil } from './foto-perfil.ts';

/** Rota de edição de paciente, a mesma nos dois runtimes (migrar-rotas-para-edge-functions,
 * 6.1, D3): a função Netlify a monta com `process.env`, a Edge Function com o isolate. */
export function criarRotaEdicaoPaciente(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas = configurarDependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaEdicaoPacienteNativa> | undefined;
  let dependencias: DependenciasNativas | undefined;
  return async function edicaoPaciente(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const disponibilidade = url.pathname === '/api/pacientes/edicao/disponibilidade';
    if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
      return falha('servico_indisponivel');
    // Configuração ilegível continua fechando a disponibilidade em vez de estourar: a tela
    // esconde a edição em vez de oferecer um botão que falharia.
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntradaEdicaoPacienteNativa(dependencias);
    } catch {
      if (disponibilidade) return respostaDisponibilidade(false);
      return falha('configuracao_indisponivel');
    }
    // Interruptor administrado pela tela (`ffcm.cadastro.edicao_ativa`), com a variável de
    // ambiente como padrão quando o banco não responde ou não tem a chave. Não é autorização: a
    // rota segue validando sessão, concessão e atestado no banco.
    const disponivel = await servicoAtivo(
      dependencias.pool,
      'ffcm.cadastro.edicao_ativa',
      ambiente.FFCM_EDICAO_PACIENTE_ATIVADA === 'true',
    );
    if (disponibilidade) return respostaDisponibilidade(disponivel);
    if (!disponivel) return falha('servico_indisponivel');
    if (rotaFotoPerfil(url.pathname)) return atenderFotoPerfil(request, dependencias);
    return entrada.atender(request);
  };
}

const cabecalhos = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function respostaDisponibilidade(disponivel: boolean): Response {
  return Response.json(
    { dados: { disponivel }, request_id: crypto.randomUUID() },
    { headers: cabecalhos },
  );
}

function falha(codigo: 'servico_indisponivel' | 'configuracao_indisponivel'): Response {
  return Response.json(criarErroPublicoSemCampos(codigo, crypto.randomUUID()), {
    status: 503,
    headers: cabecalhos,
  });
}
