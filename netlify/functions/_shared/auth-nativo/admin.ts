import { createClient } from '@supabase/supabase-js';
import { fetchMedido } from '../../../../supabase/functions/_shared/cronometro-pedido.ts';
import type { FonteDeConfiguracao } from '../../../../supabase/functions/_shared/configuracao.ts';
import { carregarConfiguracaoAuthNativo } from './cliente.ts';

/** Cliente privilegiado isolado: sem cookies, sessão de usuário ou RPC clínica. */
function clienteServidor(fonte: FonteDeConfiguracao, signal: AbortSignal) {
  const config = carregarConfiguracaoAuthNativo(fonte);
  const chave = fonte.FFCM_SUPABASE_AUTH_SECRET_KEY;
  if (!chave || chave !== chave.trim()) throw new Error('Auth indisponível.');
  const cliente = createClient(config.supabaseUrl.href, chave, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) =>
        fetchMedido(fetch)(input, {
          ...init,
          signal: AbortSignal.any([
            signal,
            AbortSignal.timeout(10_000),
            ...(init?.signal ? [init.signal] : []),
          ]),
        }),
    },
  });
  return cliente;
}

export function criarAdministradorAuthNativo(fonte: FonteDeConfiguracao, signal: AbortSignal) {
  return clienteServidor(fonte, signal).auth.admin;
}

/** Somente a Edge verifica o resultado da troca. Não transmite credenciais ao banco. */
export async function primeiroAcessoInterno(
  fonte: FonteDeConfiguracao,
  sinal: AbortSignal,
  usuario: string,
  operacao: string,
  requestId: string,
  ativar: boolean,
) {
  const { data, error } = await clienteServidor(fonte, sinal)
    .schema('api')
    .rpc('primeiro_acesso_interno', {
      p_usuario: usuario,
      p_operacao: operacao,
      p_request_id: requestId,
      p_ativar: ativar,
    });
  if (error || typeof data !== 'boolean') throw new Error('Primeiro acesso indisponível.');
  return data;
}
