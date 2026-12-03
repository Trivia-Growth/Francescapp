import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import { criarEntradaSubstituicaoCmNativa } from './entrada-substituicao-cm-nativa.ts';

import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

export function criarRotaSubstituicaoCaseManager(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaSubstituicaoCmNativa> | undefined;
  let dependencias: DependenciasNativas | undefined;

  return async function substituicaoCaseManager(request: Request): Promise<Response> {
    // Administrador-only; autorização real fica no banco. Desativado por padrão.
    const url = new URL(request.url);
    const disponibilidade =
      url.pathname === '/api/pacientes/substituicao-case-manager/disponibilidade';
    if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
      return falha('servico_indisponivel');
    // Configuração ilegível fecha a disponibilidade em vez de estourar: a tela mostra a fatia
    // desligada em vez de oferecer um formulário que falharia.
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntradaSubstituicaoCmNativa(dependencias);
    } catch {
      if (disponibilidade) return respostaDisponibilidade(false);
      return falha('configuracao_indisponivel');
    }
    // Interruptor administrado (`ffcm.substituicao_cm.ativo`), com a variável de ambiente como
    // padrão quando o banco não responde ou não tem a chave. Não é autorização: a rota segue
    // validando sessão, perfil e atestado no banco.
    const disponivel = await servicoAtivo(
      dependencias.pool,
      'ffcm.substituicao_cm.ativo',
      ambiente.FFCM_SUBSTITUICAO_CM_ATIVO === 'true',
    );
    // A sondagem não concede nada: diz apenas se a fatia está ligada, para a tela distinguir
    // "ainda não disponível" de "fora do ar". Toda operação continua autorizada no banco.
    if (disponibilidade) return respostaDisponibilidade(disponivel);
    if (!disponivel) return falha('servico_indisponivel');
    return entrada.atender(request);
  };
}

function respostaDisponibilidade(disponivel: boolean): Response {
  return Response.json(
    { dados: { disponivel }, request_id: crypto.randomUUID() },
    {
      headers: {
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      },
    },
  );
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
