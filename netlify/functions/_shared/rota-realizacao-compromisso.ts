import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import { criarEntradaRealizacaoCompromissoNativa } from './entrada-realizacao-compromisso-nativa.ts';

import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

export function criarRotaRealizacaoCompromisso(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaRealizacaoCompromissoNativa> | undefined;
  let dependencias: DependenciasNativas | undefined;

  /** FR-024. Interruptor PRÓPRIO: registrar o que aconteceu com um compromisso não pode
   * depender de a integração Google estar ligada. Não é autorização — a rota segue validando
   * sessão, concessão, atestado e audiência no banco. */
  return async function realizacaoCompromisso(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const disponibilidade = url.pathname === '/api/agenda/realizacao/disponibilidade';
    if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
      return falha('servico_indisponivel');
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntradaRealizacaoCompromissoNativa(dependencias);
    } catch {
      if (disponibilidade)
        return respostaDisponibilidade(ambiente.FFCM_REALIZACAO_COMPROMISSO_ATIVO === 'true');
      return falha('configuracao_indisponivel');
    }
    const disponivel = await servicoAtivo(
      dependencias.pool,
      'ffcm.realizacao_compromisso.ativo',
      ambiente.FFCM_REALIZACAO_COMPROMISSO_ATIVO === 'true',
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
