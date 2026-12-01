import type { FonteDeConfiguracao } from '../configuracao.ts';

/** Prova de que a requisição atravessou o rewrite da Netlify (design E8, tarefa 2.1).
 *
 * O encaminhamento de `/api/*` é uma regra `[[redirects]]` com `signed`, na camada de CDN —
 * nenhuma função no meio. A Netlify acrescenta a cada requisição proxiada o cabeçalho
 * `x-nf-sign`, um JWS HS256 assinado com o segredo nomeado na regra. A Edge Function confere
 * esse JWS antes de qualquer outra coisa: quem chama `https://<ref>.supabase.co/functions/v1/*`
 * direto, mesmo com a chave anônima pública, não alcança a composição.
 *
 * Isto não é autorização. A barreira continua sendo sessão, concessão e atestado no banco; a
 * assinatura só devolve aos controles de origem (CSRF, `Origin`) a garantia de que a
 * requisição veio pela mesma origem do site. */

export const variavelAssinaturaProxy = 'FFCM_PROXY_ASSINATURA';
/** Contextos de publicação da Netlify aceitos, separados por vírgula. Padrão: só `production`.
 * O mesmo segredo assina em todo contexto da Netlify; sem esta checagem, um deploy preview ou
 * uma branch com regra própria alcançaria a função de produção (revisão independente de
 * 01/12/2026). Ampliar é decisão de prova, temporária e registrada. */
export const variavelContextosProxy = 'FFCM_PROXY_CONTEXTOS';
export const cabecalhoAssinaturaProxy = 'x-nf-sign';

/** Tolerância de relógio entre a borda da Netlify e o isolate. */
const toleranciaSegundos = 30;
/** Segredo curto demais não protege nada; recusar evita configuração fraca silenciosa. */
const tamanhoMinimoSegredo = 32;
const limiteCabecalho = 4_096;

export type ResultadoAssinatura = 'valida' | 'invalida' | 'sem_segredo';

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
  agora: number = Date.now(),
): Promise<ResultadoAssinatura> {
  const segredo = fonte[variavelAssinaturaProxy];
  if (!segredo || segredo.length < tamanhoMinimoSegredo) return 'sem_segredo';
  const token = request.headers.get(cabecalhoAssinaturaProxy);
  if (!token || token.length > limiteCabecalho) return 'invalida';
  const partes = token.split('.');
  if (partes.length !== 3) return 'invalida';
  const [cabecalhoJws = '', cargaJws = '', assinaturaJws = ''] = partes;

  // Algoritmo fixado aqui, não lido do token: `alg: none` ou troca de algoritmo não passam.
  const cabecalho = lerJson(cabecalhoJws);
  if (cabecalho?.alg !== 'HS256') return 'invalida';
  const carga = lerJson(cargaJws);
  if (carga === null || carga.iss !== 'netlify') return 'invalida';
  if (typeof carga.exp !== 'number' || carga.exp + toleranciaSegundos < agora / 1000)
    return 'invalida';
  const contextos = (fonte[variavelContextosProxy] ?? 'production')
    .split(',')
    .map((contexto) => contexto.trim())
    .filter(Boolean);
  if (typeof carga.deploy_context !== 'string' || !contextos.includes(carga.deploy_context))
    return 'invalida';

  const assinatura = decodificarBase64Url(assinaturaJws);
  if (assinatura === null) return 'invalida';
  try {
    const chave = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(segredo),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    // `verify` compara em tempo constante; não comparar os bytes à mão.
    const confere = await crypto.subtle.verify(
      'HMAC',
      chave,
      assinatura,
      new TextEncoder().encode(`${cabecalhoJws}.${cargaJws}`),
    );
    return confere ? 'valida' : 'invalida';
  } catch {
    return 'invalida';
  }
}
