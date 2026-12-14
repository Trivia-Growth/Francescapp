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

export type IdentificacaoConviteFamiliar = { conviteId: string; tentativaId: string } & (
  | { modo: 'nova'; usuarioEsperado?: string; retomar?: boolean }
  | { modo: 'existente'; usuarioEsperado: string; entrada: 'familiar' | 'interno' }
);

/**
 * Monta a prova da tentativa. Para conta nova, o Auth emite a credencial nativa (sem enviar
 * e-mail: `generateLink` só devolve o token), que fica dentro do ticket selado.
 */
export async function emitirProvaConviteFamiliar(
  fonte: FonteDeConfiguracao,
  email: string,
  identificacao: IdentificacaoConviteFamiliar,
  expiraEm: Date,
  signal: AbortSignal,
): Promise<DadosProvaConviteFamiliar | null> {
  const tentativa = {
    convite_id: identificacao.conviteId,
    tentativa_id: identificacao.tentativaId,
    expira_em: expiraEm.toISOString(),
  };
  if (identificacao.modo === 'existente')
    return dadosProvaConviteFamiliarSchema.parse({
      ...tentativa,
      usuario_id: identificacao.usuarioEsperado,
      modo: 'existente',
      entrada: identificacao.entrada,
    });
  const segredo = fonte.FFCM_SUPABASE_AUTH_SECRET_KEY;
  if (!segredo || segredo !== segredo.trim()) return null;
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
  const tipo = identificacao.retomar ? 'recovery' : 'invite';
  const { data, error } = await cliente.auth.admin.generateLink(
    tipo === 'invite'
      ? {
          type: 'invite',
          email,
          options: { data: { convite_familiar_id: identificacao.conviteId } },
        }
      : { type: 'recovery', email },
  );
  const id = data?.user?.id;
  if (
    error ||
    !id ||
    data.user.email?.trim().toLowerCase() !== email ||
    (identificacao.usuarioEsperado && identificacao.usuarioEsperado !== id) ||
    Boolean(data.user.email_confirmed_at) !== Boolean(identificacao.retomar) ||
    data.user.user_metadata?.convite_familiar_id !== identificacao.conviteId ||
    signal.aborted
  )
    return null;
  return dadosProvaConviteFamiliarSchema.parse({
    ...tentativa,
    usuario_id: id,
    modo: 'nova',
    token_tipo: tipo,
    token_hash: data.properties.hashed_token,
  });
}

/** Entrega apenas depois de vincular o destinatário e a tentativa reservada. */
export async function enviarConviteFamiliarNativo(
  fonte: FonteDeConfiguracao,
  email: string,
  identificacao: IdentificacaoConviteFamiliar,
  cifra: Parameters<typeof selarProvaConviteFamiliar>[0],
  vincular: (dados: DadosProvaConviteFamiliar) => Promise<void>,
  signal: AbortSignal,
): Promise<'enviado' | 'falha' | 'resultado_incerto'> {
  const ambiente = caixaConviteFamiliarLocal(fonte);
  if (!ambiente || signal.aborted || !emailDaCaixaDeConvites(email)) return 'falha';
  let link: URL;
  try {
    const prova = await emitirProvaConviteFamiliar(
      fonte,
      email,
      identificacao,
      new Date(Date.now() + 60 * 60 * 1000),
      signal,
    );
    if (!prova) return 'falha';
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
