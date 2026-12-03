import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import { criarEntradaFinanceiraNativa } from './entrada-financeiro-nativa.ts';

import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

export function criarRotaFinanceiro(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaFinanceiraNativa> | undefined;
  let dependencias: DependenciasNativas | undefined;

  return async function financeiro(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const disponibilidade = url.pathname === '/api/financeiro/disponibilidade';
    if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
      return falha('servico_indisponivel');
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntradaFinanceiraNativa(dependencias);
    } catch {
      // Sem acesso ao banco não há configuração a ler; o ambiente é o padrão de última
      // instância, e o padrão do financeiro é desligado.
      if (disponibilidade)
        return respostaDisponibilidade(ambiente.FFCM_FINANCEIRO_ATIVO === 'true');
      return falha('configuracao_indisponivel');
    }
    // Interruptor próprio do financeiro (`ffcm.financeiro.ativo`), separado do interruptor do
    // plano de crise e de qualquer trilha de cuidado. Falha fechado: desligado é o padrão, e
    // qualquer erro de leitura devolve o padrão de ambiente, que também é desligado quando a
    // variável não está presente. Não é autorização: mesmo ligado, cada rota continua
    // exigindo sessão, atestado e concessão financeira no banco.
    const disponivel = await servicoAtivo(
      dependencias.pool,
      'ffcm.financeiro.ativo',
      ambiente.FFCM_FINANCEIRO_ATIVO === 'true',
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
