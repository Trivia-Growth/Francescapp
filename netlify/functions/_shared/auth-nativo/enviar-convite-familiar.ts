import { createClient } from '@supabase/supabase-js';
import type { DadosProvaConviteFamiliar } from '../../../../packages/contracts/src/identidade.ts';
import { dadosProvaConviteFamiliarSchema } from '../../../../packages/contracts/src/identidade.ts';
import type { FonteDeConfiguracao } from '../../../../supabase/functions/_shared/configuracao.ts';
import { fetchMedido } from '../../../../supabase/functions/_shared/cronometro-pedido.ts';
import {
  caixaConviteFamiliarLocal,
  entregarConviteFamiliarNaCaixa,
  emailDaCaixaDeConvites,
} from './caixa-convite-familiar-local.ts';
import { carregarConfiguracaoAuthNativo } from './cliente.ts';
import { selarProvaConviteFamiliar } from './prova-convite-familiar.ts';

type Identificacao = {
  conviteId: string;
  tentativaId: string;
  modo: DadosProvaConviteFamiliar['modo'];
  usuarioEsperado?: string;
};

/** Gera a credencial no Auth e só entrega depois de vincular a tentativa reservada no banco. */
export async function enviarConviteFamiliarNativo(
  fonte: FonteDeConfiguracao,
  email: string,
  identificacao: Identificacao,
  cifra: Parameters<typeof selarProvaConviteFamiliar>[0],
  vincular: (dados: DadosProvaConviteFamiliar) => Promise<void>,
  signal: AbortSignal,
): Promise<'enviado' | 'falha' | 'resultado_incerto'> {
  const ambiente = caixaConviteFamiliarLocal(fonte);
  if (!ambiente || signal.aborted || !emailDaCaixaDeConvites(email)) return 'falha';
  const segredo = fonte.FFCM_SUPABASE_AUTH_SECRET_KEY;
  if (!segredo || segredo !== segredo.trim()) return 'falha';
  const config = carregarConfiguracaoAuthNativo(fonte);
  const cliente = createClient(config.supabaseUrl.href, segredo, {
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
  let link: URL;
  try {
    const { data, error } = await cliente.auth.admin.generateLink({
      type: identificacao.modo === 'nova' ? 'invite' : 'magiclink',
      email,
      ...(identificacao.modo === 'nova'
        ? { options: { data: { convite_familiar_id: identificacao.conviteId } } }
        : {}),
    });
    const id = data?.user?.id;
    const confirmado = Boolean(data?.user?.email_confirmed_at);
    if (
      error ||
      !id ||
      data.user.email?.trim().toLowerCase() !== email ||
      (identificacao.usuarioEsperado && identificacao.usuarioEsperado !== id) ||
      confirmado !== (identificacao.modo === 'existente') ||
      (identificacao.modo === 'nova' &&
        data.user.user_metadata?.convite_familiar_id !== identificacao.conviteId) ||
      signal.aborted
    )
      return 'falha';

    const prova = dadosProvaConviteFamiliarSchema.parse({
      convite_id: identificacao.conviteId,
      tentativa_id: identificacao.tentativaId,
      usuario_id: id,
      modo: identificacao.modo,
      expira_em: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      token_hash: data.properties.hashed_token,
    });
    await vincular(prova);
    const assinada = await selarProvaConviteFamiliar(cifra, prova);
    link = new URL('/convite-familiar/', ambiente.app);
    link.hash = new URLSearchParams({ prova: JSON.stringify(assinada) }).toString();
  } catch {
    // O Auth pode ter registrado a conta, mas a caixa ainda não recebeu a mensagem.
    return 'falha';
  }
  return entregarConviteFamiliarNaCaixa(fonte, email, link, signal);
}
