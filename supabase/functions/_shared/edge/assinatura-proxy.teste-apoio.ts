import { cabecalhoAssinaturaProxy, variavelAssinaturaProxy } from './assinatura-proxy.ts';

/** Apoio de teste: assina como a Netlify assina o rewrite (`signed`), com segredo fictício. */

export const segredoProxyFicticio = 'segredo-ficticio-de-teste-com-mais-de-32-caracteres';
export const origemFicticia = 'https://site-ficticio.netlify.app';
export const fonteComSegredoProxy = Object.freeze({
  [variavelAssinaturaProxy]: segredoProxyFicticio,
  FFCM_APP_ORIGIN: origemFicticia,
});

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

const texto = (valor: unknown) => base64Url(new TextEncoder().encode(JSON.stringify(valor)));

export async function assinarComoNetlify(
  carga: Record<string, unknown> = {},
  opcoes: Readonly<{ segredo?: string; cabecalho?: Record<string, unknown> }> = {},
): Promise<string> {
  const cabecalho = texto(opcoes.cabecalho ?? { alg: 'HS256', typ: 'JWT' });
  const corpo = texto({
    deploy_context: 'production',
    iss: 'netlify',
    exp: Math.floor(Date.now() / 1000) + 300,
    site_url: 'https://site-ficticio.netlify.app',
    ...carga,
  });
  const chave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(opcoes.segredo ?? segredoProxyFicticio),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const assinatura = new Uint8Array(
    await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(`${cabecalho}.${corpo}`)),
  );
  return `${cabecalho}.${corpo}.${base64Url(assinatura)}`;
}

export async function pedidoAssinado(url: string, init: RequestInit = {}): Promise<Request> {
  const headers = new Headers(init.headers);
  headers.set(cabecalhoAssinaturaProxy, await assinarComoNetlify());
  return new Request(url, { ...init, headers });
}
