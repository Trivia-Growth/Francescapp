import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import { criarEntradaAvisoNativa } from './entrada-aviso-nativa.ts';

import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

export function criarRotaAvisos(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaAvisoNativa> | undefined;
  let dependencias: DependenciasNativas | undefined;

  return async function avisos(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const disponibilidade = url.pathname === '/api/avisos/disponibilidade';
    if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
      return falha('servico_indisponivel');
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntradaAvisoNativa(dependencias);
    } catch {
      // Sem conseguir montar o acesso ao banco não há configuração a ler, e aí vale a regra de
      // sempre: o ambiente é o padrão de última instância.
      if (disponibilidade) return respostaDisponibilidade(ambiente.FFCM_AVISOS_ATIVOS === 'true');
      return falha('configuracao_indisponivel');
    }
    // Interruptor administrado pela tela (`ffcm.avisos.ativos`), com a variável de ambiente
    // como padrão quando o banco não responde ou não tem a chave. Não é autorização: a rota
    // segue validando sessão, concessão, audiência e atestado no banco.
    const disponivel = await servicoAtivo(
      dependencias.pool,
      'ffcm.avisos.ativos',
      ambiente.FFCM_AVISOS_ATIVOS === 'true',
    );
    if (disponibilidade) return respostaDisponibilidade(disponivel);
    if (!disponivel) return falha('servico_indisponivel');
    return entrada.atender(request);
  };
}

function respostaDisponibilidade(disponivel: boolean): Response {
  return Response.json(
    { dados: { disponivel }, request_id: crypto.randomUUID() },
    { headers: cabecalhos },
  );
}

const cabecalhos = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function falha(codigo: 'servico_indisponivel' | 'configuracao_indisponivel'): Response {
  return Response.json(criarErroPublicoSemCampos(codigo, crypto.randomUUID()), {
    status: 503,
    headers: cabecalhos,
  });
}
