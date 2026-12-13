import type { FonteDeConfiguracao } from '../../../../supabase/functions/_shared/configuracao.ts';

function origemLoopback(valor: string | undefined): URL | undefined {
  if (!valor) return;
  try {
    const url = new URL(valor);
    if (
      url.protocol === 'http:' &&
      (url.hostname === '127.0.0.1' || url.hostname === 'localhost') &&
      url.pathname === '/' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
      return url;
  } catch {
    return;
  }
}

/** Usa apenas a caixa sem relay da pilha descartável. A flag pública isolada não a habilita. */
export function caixaConviteFamiliarLocal(fonte: FonteDeConfiguracao) {
  if (fonte.FFCM_CONVITE_FAMILIAR_ATIVO !== 'true' || fonte.FFCM_INTEGRACOES_REAIS_LOCAL === '1')
    return;
  const app = origemLoopback(fonte.FFCM_APP_ORIGIN);
  const auth = origemLoopback(fonte.FFCM_SUPABASE_URL);
  if (app && auth?.port === '55421') return { app, caixa: new URL('http://127.0.0.1:55424') };
}

export function emailDaCaixaDeConvites(email: string): boolean {
  return email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+\.test$/.test(email);
}

export async function entregarConviteFamiliarNaCaixa(
  fonte: FonteDeConfiguracao,
  email: string,
  link: URL,
  signal: AbortSignal,
): Promise<'enviado' | 'falha' | 'resultado_incerto'> {
  const configuracao = caixaConviteFamiliarLocal(fonte);
  if (
    !configuracao ||
    signal.aborted ||
    !emailDaCaixaDeConvites(email) ||
    link.origin !== configuracao.app.origin ||
    link.pathname !== '/convite-familiar/' ||
    link.search ||
    !link.hash ||
    link.username ||
    link.password
  )
    return 'falha';
  try {
    const resposta = await fetch(new URL('/api/v1/send', configuracao.caixa), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
      body: JSON.stringify({
        From: { Email: 'convites@ffcm.test' },
        To: [{ Email: email }],
        Subject: 'Seu convite para o FFCMApp',
        Text: `Abra o link para confirmar seu convite de acesso ao FFCMApp.\n\n${link.href}\n\nSe não esperava este convite, ignore a mensagem.`,
      }),
    });
    if (resposta.status !== 200 || signal.aborted) return 'resultado_incerto';
    const recibo: unknown = await resposta.json();
    return recibo &&
      typeof recibo === 'object' &&
      'ID' in recibo &&
      typeof recibo.ID === 'string' &&
      recibo.ID.length > 0 &&
      !signal.aborted
      ? 'enviado'
      : 'resultado_incerto';
  } catch {
    return 'resultado_incerto';
  }
}
