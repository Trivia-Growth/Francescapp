import type { FonteDeConfiguracao } from '../../../../supabase/functions/_shared/configuracao.ts';
import { interruptorDeAmbiente } from '../../../../supabase/functions/_shared/edge/ambiente-isolate.ts';
import {
  type VerificadorTokenAcesso,
  verificadorTokenAcessoDoIsolate,
} from '../../../../supabase/functions/_shared/sessao/verificador-token-acesso.ts';
import type { criarContextoAuthNativo } from './cliente.ts';

/** Interruptor do item 32. Só o literal `'true'` liga; ausente ou ilegível mantém o
 * `auth.getUser()` de sempre. Desligar é a reversão: nenhum dado ou cookie muda de forma. */
export const INTERRUPTOR_TOKEN_LOCAL = 'FFCM_TOKEN_LOCAL';

export function tokenLocalLigado(fonte: FonteDeConfiguracao): boolean {
  return interruptorDeAmbiente(fonte, INTERRUPTOR_TOKEN_LOCAL);
}

/** Mesmo formato do `ResultadoToken` do ponto único (`autenticacao-pedido.ts`). */
export type ResultadoTokenLocal =
  | Readonly<{ estado: 'autenticado'; usuarioId: string; sessionId: string }>
  | Readonly<{ estado: 'nao_autenticado' }>
  | Readonly<{ estado: 'servico_indisponivel'; erro: unknown }>;

type ContextoComTokens = Pick<
  ReturnType<typeof criarContextoAuthNativo>,
  'lerTokensDoPedido' | 'supabaseUrl'
>;

/**
 * Corpo local de `verificarTokenAcesso`: lê o token do cookie sem o SDK (não renova, não
 * regrava cookie) e confere assinatura, `exp`, `iss`, `aud`, `role` e formato do
 * `session_id`. Vencido vira `nao_autenticado`; a aba renova por `/api/auth/renovar`.
 * Não autoriza: a RPC confere sessão, conta, concessão e perfil na transação do dado.
 */
export async function verificarTokenAcessoLocal(
  contexto: ContextoComTokens,
  verificador: VerificadorTokenAcesso = verificadorTokenAcessoDoIsolate(contexto.supabaseUrl),
): Promise<ResultadoTokenLocal> {
  const tokens = await contexto.lerTokensDoPedido();
  if (!tokens) return { estado: 'nao_autenticado' };
  const resultado = await verificador(tokens.accessToken);
  switch (resultado.estado) {
    case 'valido':
      return {
        estado: 'autenticado',
        usuarioId: resultado.usuarioId,
        sessionId: resultado.sessionId,
      };
    case 'indisponivel':
      return { estado: 'servico_indisponivel', erro: new Error('JWKS indisponível') };
    default:
      return { estado: 'nao_autenticado' };
  }
}
