import { combineChunks, stringFromBase64URL } from '@supabase/ssr';

/** Tokens guardados pelo `@supabase/ssr` no cookie HttpOnly da sessão. Ficam só no
 * servidor: nunca entram em resposta, log ou erro. */
export type TokensDoCookie = Readonly<{ accessToken: string; refreshToken: string }>;

/** Nome do cookie de sessão, o mesmo que `createServerClient` deriva em `cliente.ts`. */
export function nomeCookieSessao(supabaseUrl: URL, fluxo: string | null): string {
  return fluxo ? `ffcm-auth-${fluxo}` : `sb-${supabaseUrl.hostname.split('.')[0]}-auth-token`;
}

/**
 * Lê a sessão do cookie sem passar pelo SDK. `getSession()` renovaria um token vencido por
 * conta própria (gira o refresh e regrava o cookie); aqui a leitura é inerte, e só a rota
 * `/api/auth/renovar` gira o refresh. Cookie ausente, partido de gerações diferentes ou
 * ilegível vira `null`.
 */
export async function lerTokensDoCookie(
  cookies: ReadonlyMap<string, string>,
  nome: string,
): Promise<TokensDoCookie | null> {
  let bruto: string | null;
  try {
    bruto = await combineChunks(nome, (parte) => cookies.get(parte) ?? null);
  } catch {
    return null;
  }
  if (!bruto) return null;
  let texto = bruto;
  if (bruto.startsWith('base64-')) {
    try {
      texto = stringFromBase64URL(bruto.slice('base64-'.length));
    } catch {
      return null;
    }
  }
  let sessao: unknown;
  try {
    sessao = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof sessao !== 'object' || sessao === null) return null;
  const { access_token: accessToken, refresh_token: refreshToken } = sessao as Record<
    string,
    unknown
  >;
  if (
    typeof accessToken !== 'string' ||
    accessToken.length === 0 ||
    accessToken.length > 16_384 ||
    typeof refreshToken !== 'string' ||
    refreshToken.length === 0 ||
    refreshToken.length > 1_024
  )
    return null;
  return Object.freeze({ accessToken, refreshToken });
}
