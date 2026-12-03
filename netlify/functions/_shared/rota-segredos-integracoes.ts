import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { criarEntradaSegredosIntegracoesNativa } from './entrada-segredos-integracoes-nativa.ts';

import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

export function criarRotaSegredosIntegracoes(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaSegredosIntegracoesNativa> | undefined;

  return async function segredosIntegracoes(request: Request): Promise<Response> {
    // Esta rota NÃO lê a própria chave no banco, de propósito: é a tela que edita a
    // configuração. Se ela dependesse do banco, um valor errado gravado pela tela trancaria a
    // própria tela por fora. Continua em variável de ambiente, como interruptor de última
    // instância. Administrador-only; autorização real fica no banco. Não "corrija" isto migrando
    // para `servicoAtivo` (13/11/2026).
    if (ambiente.FFCM_CONFIGURACAO_SISTEMA_ATIVO !== 'true') return falha('servico_indisponivel');
    try {
      entrada ??= criarEntradaSegredosIntegracoesNativa(configurar(ambiente));
    } catch {
      return falha('configuracao_indisponivel');
    }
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
