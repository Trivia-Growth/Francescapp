/** Sessão fictícia da pilha LOCAL: JWT da pessoa N da fixture, assinado com o segredo JWT da
 * pilha local, e o cookie no formato que o próprio `@supabase/ssr` grava. Usado pela prova de
 * paridade e pelo Playwright `e2e-conectado`. Nunca recebe segredo de projeto remoto: quem chama
 * confere que FFCM_SUPABASE_URL é local. */

import { createHmac, createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServerClient } from '@supabase/ssr';

import { pessoa, sessao } from './tipos.ts';

const b64 = (valor: Buffer | string) => Buffer.from(valor).toString('base64url');

export function jws(carga: Record<string, unknown>, segredo: string): string {
  const corpo = `${b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64(JSON.stringify(carga))}`;
  return `${corpo}.${b64(createHmac('sha256', segredo).update(corpo).digest())}`;
}

/** Pilha com ES256 (`FFCM_PILHA_ES256=1`): assina como o Auth dela, com a chave fictícia gerada
 * na subida (`FFCM_PROVA_CHAVE_ES256`), para que a verificação local (item 32) aceite. */
function jwsEs256(carga: Record<string, unknown>, caminhoChave: string): string {
  const [jwk] = JSON.parse(readFileSync(caminhoChave, 'utf8')) as Array<Record<string, string>>;
  if (!jwk?.kid || !jwk.d) throw new Error('Chave ES256 da pilha ilegível.');
  const chave = createPrivateKey({
    key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d },
    format: 'jwk',
  });
  const corpo = `${b64(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: jwk.kid }))}.${b64(JSON.stringify(carga))}`;
  return `${corpo}.${b64(sign('sha256', Buffer.from(corpo), { key: chave, dsaEncoding: 'ieee-p1363' }))}`;
}

export function jwtDaPessoa(
  supabaseUrl: string,
  segredoJwt: string,
  n: number,
  opcoes: { segredo?: string; exp?: number; metodoAuth?: string } = {},
): string {
  const agora = Math.floor(Date.now() / 1000);
  const carga = {
    aud: 'authenticated',
    role: 'authenticated',
    iss: `${supabaseUrl}/auth/v1`,
    sub: pessoa(n),
    session_id: sessao(n),
    email: `pessoa-ficticia-${n}@example.test`,
    aal: 'aal1',
    amr: [{ method: opcoes.metodoAuth ?? 'oauth', timestamp: agora - 60 }],
    iat: agora - 60,
    exp: opcoes.exp ?? agora + 600,
  };
  // `segredo` explícito é o caso forjado de propósito: continua HS256.
  const chaveEs256 = opcoes.segredo ? undefined : process.env.FFCM_PROVA_CHAVE_ES256;
  return chaveEs256 ? jwsEs256(carga, chaveEs256) : jws(carga, opcoes.segredo ?? segredoJwt);
}

export const nomeCookieSessao = (supabaseUrl: string) =>
  `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;

/** Cookies `nome → valor` como o `@supabase/ssr` grava: o SDK escreve, ninguém imita. Para JWT
 * que o Auth recusa (forjado, expirado), grava a sessão crua no mesmo nome de cookie. */
export async function cookiesDaSessao(
  supabaseUrl: string,
  anon: string,
  token: string,
  opcoes: { fluxo?: string } = {},
): Promise<Map<string, string>> {
  const gravados = new Map<string, string>();
  const cliente = createServerClient(supabaseUrl, anon, {
    // Com `x-fluxo`, o servidor lê o cookie `ffcm-auth-<fluxo>` (auth-nativo/cliente.ts), que é o
    // que o navegador tem depois de entrar pelo Google.
    ...(opcoes.fluxo ? { cookieOptions: { name: `ffcm-auth-${opcoes.fluxo}` } } : {}),
    cookies: {
      getAll: () => [],
      setAll: (cookies) => {
        for (const { name, value } of cookies) gravados.set(name, value);
      },
    },
  });
  const { error } = await cliente.auth.setSession({ access_token: token, refresh_token: 'x' });
  if (error || gravados.size === 0) {
    const sessaoCrua = {
      access_token: token,
      refresh_token: 'x',
      token_type: 'bearer',
      expires_in: 600,
      expires_at: Math.floor(Date.now() / 1000) + 600,
      user: { id: pessoa(1) },
    };
    gravados.set(
      opcoes.fluxo ? `ffcm-auth-${opcoes.fluxo}` : nomeCookieSessao(supabaseUrl),
      `base64-${b64(JSON.stringify(sessaoCrua))}`,
    );
  }
  return gravados;
}

/** Atalho para quem prepara dados como uma pessoa da fixture (lotes de paridade, Playwright):
 * token, cookies e o cabeçalho `cookie` pronto. Mesmas regras de `jwtDaPessoa` e
 * `cookiesDaSessao`, que seguem disponíveis com a mesma assinatura. */
export async function criarSessaoFicticia(
  ambiente: Readonly<{ supabaseUrl: string; anon: string; segredoJwt: string }>,
  n: number,
  opcoes: { segredo?: string; exp?: number; metodoAuth?: string; fluxo?: string } = {},
): Promise<{ token: string; cookies: Map<string, string>; cabecalhoCookie: string }> {
  const token = jwtDaPessoa(ambiente.supabaseUrl, ambiente.segredoJwt, n, opcoes);
  const cookies = await cookiesDaSessao(ambiente.supabaseUrl, ambiente.anon, token, {
    fluxo: opcoes.fluxo,
  });
  const cabecalhoCookie = [...cookies].map(([nome, valor]) => `${nome}=${valor}`).join('; ');
  return { token, cookies, cabecalhoCookie };
}
