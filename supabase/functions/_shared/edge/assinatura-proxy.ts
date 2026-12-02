import type { FonteDeConfiguracao } from '../configuracao.ts';

/** Prova de que a requisição atravessou o rewrite da Netlify (design E8, tarefa 2.1).
 *
 * O encaminhamento de `/api/*` é uma regra `[[redirects]]` com `signed`, na camada de CDN —
 * nenhuma função no meio. A Netlify acrescenta a cada requisição proxiada o cabeçalho
 * `x-nf-sign`, um JWS HS256 assinado com o segredo nomeado na regra. A Edge Function confere
 * esse JWS antes de chamar a composição: uma requisição direta ao Supabase precisa da
 * assinatura da regra, mesmo com a chave anônima pública.
 *
 * Isto não é autorização. A barreira continua sendo sessão, concessão e atestado no banco; a
 * assinatura só devolve aos controles de origem (CSRF, `Origin`) a garantia de que a
 * requisição veio pela mesma origem do site. */

export const variavelAssinaturaProxy = 'FFCM_PROXY_ASSINATURA_MESTRA';
export const cabecalhoAssinaturaProxy = 'x-nf-sign';

/** Tolerância de relógio entre a borda da Netlify e o isolate. */
const toleranciaSegundos = 30;
const vidaMaximaSegundos = 600;
/** Segredo curto demais não protege nada; recusar evita configuração fraca silenciosa. */
const tamanhoMinimoSegredo = 32;
const limiteCabecalho = 4_096;

export type ResultadoAssinatura = 'valida' | 'invalida' | 'sem_segredo';

const codificador = new TextEncoder();
const hmac = { name: 'HMAC', hash: 'SHA-256' } as const;

/** O `signed` da Netlify não inclui caminho no JWS. Cada regra usa uma chave própria,
 * derivada do segredo mestre que fica exclusivamente no projeto Supabase. */
export async function derivarSegredoDaRegra(
  mestre: string,
  funcao: string,
  padrao: string,
): Promise<string> {
  const chave = await crypto.subtle.importKey('raw', codificador.encode(mestre), hmac, false, [
    'sign',
  ]);
  const bytes = new Uint8Array(
    await crypto.subtle.sign(
      'HMAC',
      chave,
      codificador.encode(`ffcm-proxy:v1:${funcao}:${padrao}`),
    ),
  );
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function decodificarBase64Url(texto: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(texto)) return null;
  try {
    const base64 = texto.replace(/-/g, '+').replace(/_/g, '/');
    const binario = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    return Uint8Array.from(binario, (caractere) => caractere.charCodeAt(0));
  } catch {
    return null;
  }
}

function lerJson(parte: string): Record<string, unknown> | null {
  const bytes = decodificarBase64Url(parte);
  if (bytes === null) return null;
  try {
    const valor: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
      ? (valor as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Confere o `x-nf-sign`. Nunca lança e nunca registra o segredo nem o token. */
export async function conferirAssinaturaProxy(
  request: Request,
  fonte: FonteDeConfiguracao,
  regra: Readonly<{ funcao: string; padrao: string; origem: string }>,
  agora: number = Date.now(),
): Promise<ResultadoAssinatura> {
  const mestre = fonte[variavelAssinaturaProxy];
  if (!mestre || mestre.length < tamanhoMinimoSegredo) return 'sem_segredo';
  const token = request.headers.get(cabecalhoAssinaturaProxy);
  if (!token || token.length > limiteCabecalho) return 'invalida';
  const partes = token.split('.');
  if (partes.length !== 3) return 'invalida';
  const [cabecalhoJws = '', cargaJws = '', assinaturaJws = ''] = partes;

  // Algoritmo fixado aqui, não lido do token: `alg: none` ou troca de algoritmo não passam.
  const cabecalho = lerJson(cabecalhoJws);
  if (cabecalho?.alg !== 'HS256') return 'invalida';
  const carga = lerJson(cargaJws);
  if (carga?.iss !== 'netlify' || carga.deploy_context !== 'production') return 'invalida';
  if (carga.site_url !== regra.origem && carga.site_url !== `${regra.origem}/`) return 'invalida';
  const agoraSegundos = agora / 1000;
  if (
    typeof carga.exp !== 'number' ||
    !Number.isSafeInteger(carga.exp) ||
    carga.exp < agoraSegundos - toleranciaSegundos ||
    carga.exp > agoraSegundos + vidaMaximaSegundos + toleranciaSegundos
  )
    return 'invalida';

  const assinatura = decodificarBase64Url(assinaturaJws);
  if (assinatura === null) return 'invalida';
  try {
    const segredo = await derivarSegredoDaRegra(mestre, regra.funcao, regra.padrao);
    const chave = await crypto.subtle.importKey('raw', codificador.encode(segredo), hmac, false, [
      'verify',
    ]);
    // `verify` compara em tempo constante; não comparar os bytes à mão.
    const confere = await crypto.subtle.verify(
      'HMAC',
      chave,
      assinatura,
      codificador.encode(`${cabecalhoJws}.${cargaJws}`),
    );
    return confere ? 'valida' : 'invalida';
  } catch {
    return 'invalida';
  }
}
