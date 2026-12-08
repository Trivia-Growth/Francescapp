import {
  combineChunks,
  createChunks,
  isChunkLike,
  stringFromBase64URL,
  stringToBase64URL,
} from '@supabase/ssr';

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
  const sessao = await lerSessaoDoCookie(cookies, nome);
  if (!sessao) return null;
  const { access_token: accessToken, refresh_token: refreshToken } = sessao;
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

/** Margem, em segundos, em que a sessão do cookie é escondida do SDK (item 32). Maior que
 * os 90 s em que o `auth-js` gira o refresh sozinho ao carregar a sessão. */
export const MARGEM_SESSAO_VENCENDO_SEGUNDOS = 120;

/**
 * Verdadeiro quando o cookie guarda uma sessão que vence em menos de
 * `MARGEM_SESSAO_VENCENDO_SEGUNDOS` (ou ilegível). O `@supabase/ssr` registra
 * `onAuthStateChange` ao criar o cliente, e a sessão inicial carregada gira um refresh
 * vencendo em segundo plano, sem ninguém gravar o par novo: o refresh antigo se perde.
 */
export async function sessaoVencendoNoCookie(
  cookies: ReadonlyMap<string, string>,
  nome: string,
  agoraSegundos = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  const sessao = await lerSessaoDoCookie(cookies, nome);
  if (!sessao) return false;
  const expira = sessao.expires_at;
  return typeof expira !== 'number' || expira - agoraSegundos < MARGEM_SESSAO_VENCENDO_SEGUNDOS;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type CredencialDoCookie = Readonly<{
  accessToken: string;
  accessTokenExpiraEm: number | null;
  sessionId: string;
  usuarioId: string;
}>;

/** Metadados usados para ordenar e limpar cookies. Só o gateway verifica o JWT e a RPC
 * de saída exige a própria sessão do token, inclusive na limpeza de cookies descartados. */
export async function resumoDaSessaoNoCookie(
  cookies: ReadonlyMap<string, string>,
  nome: string,
): Promise<{ expiraEm: number | null; credencial: CredencialDoCookie | null }> {
  const sessao = await lerSessaoDoCookie(cookies, nome);
  const expira = sessao?.expires_at;
  const expiraEm = typeof expira === 'number' && Number.isFinite(expira) ? expira : null;
  const accessToken = sessao?.access_token;
  if (typeof accessToken === 'string' && accessToken.length <= 16_384) {
    try {
      const carga: unknown = JSON.parse(stringFromBase64URL(accessToken.split('.')[1] ?? ''));
      if (typeof carga === 'object' && carga !== null) {
        const { session_id: sessionId, sub: usuarioId, exp } = carga as Record<string, unknown>;
        if (
          typeof sessionId === 'string' &&
          UUID.test(sessionId) &&
          typeof usuarioId === 'string' &&
          UUID.test(usuarioId)
        )
          return {
            expiraEm,
            credencial: {
              accessToken,
              accessTokenExpiraEm: typeof exp === 'number' && Number.isFinite(exp) ? exp : null,
              sessionId: sessionId.toLowerCase(),
              usuarioId: usuarioId.toLowerCase(),
            },
          };
      }
    } catch {
      // Cookie ilegível: ainda pode ser descartado, sem chamar a saída.
    }
  }
  return { expiraEm, credencial: null };
}

async function lerSessaoDoCookie(
  cookies: ReadonlyMap<string, string>,
  nome: string,
): Promise<Record<string, unknown> | null> {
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
  return typeof sessao === 'object' && sessao !== null && !Array.isArray(sessao)
    ? (sessao as Record<string, unknown>)
    : null;
}

/**
 * Cookies que gravam `sessao` no mesmo formato do `@supabase/ssr` (`base64-` + pedaços de até
 * 3180 caracteres), e os pedaços antigos que sobram, com valor vazio, para expirar. Serve à
 * renovação, que gira o refresh num cliente sem estado e só então grava o par novo: assim o
 * cliente do pedido nunca vê o par antigo e não gira o refresh por conta própria.
 */
export function cookiesDaSessao(
  nome: string,
  sessao: unknown,
  existentes: Iterable<string>,
): { name: string; value: string }[] {
  const novos = createChunks(nome, `base64-${stringToBase64URL(JSON.stringify(sessao))}`);
  const gravados = new Set(novos.map(({ name }) => name));
  const sobras = Array.from(existentes)
    .filter((n) => isChunkLike(n, nome) && !gravados.has(n))
    .map((name) => ({ name, value: '' }));
  return [...novos, ...sobras];
}
