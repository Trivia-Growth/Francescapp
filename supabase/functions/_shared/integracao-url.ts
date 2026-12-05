/** Ponto único da URL das integrações externas (Google e OpenRouter), no Node (funções Netlify)
 * e no Deno (Edge Functions). Shift-left: com a pilha local, nenhuma chamada sai da máquina.
 *
 * Regra, avaliada a cada chamada:
 * - **Produção ou fora da pilha local** (FFCM_SUPABASE_URL ausente ou não-loopback): devolve a
 *   URL real, byte a byte a mesma de antes. FFCM_INTEGRACOES_STUB_URL é ignorada.
 * - **Pilha local** (FFCM_SUPABASE_URL em 127.0.0.1, localhost ou [::1]):
 *   - com FFCM_INTEGRACOES_STUB_URL em loopback: `<stub>/<integração><caminho e consulta reais>`;
 *   - sem stub: lança `IntegracaoExternaBloqueada` ANTES do `fetch`; dado fictício não sai por
 *     omissão. FFCM_INTEGRACOES_REAIS_LOCAL=1 libera conscientemente (conta de teste).
 *
 * O stub só é aceito em http(s) de loopback, sem usuário, senha, caminho, consulta ou fragmento.
 * Falha de leitura do ambiente equivale a "fora da pilha local": nunca desvia a chamada. */

const integracoes: Readonly<Record<string, string>> = Object.freeze({
  'oauth2.googleapis.com': 'google-oauth',
  'www.googleapis.com': 'google-apis',
  'accounts.google.com': 'google-contas',
  'openrouter.ai': 'openrouter',
});

export class IntegracaoExternaBloqueada extends Error {
  constructor(integracao: string) {
    super(`Integração ${integracao} bloqueada na pilha local: sem FFCM_INTEGRACOES_STUB_URL.`);
    this.name = 'IntegracaoExternaBloqueada';
  }
}

type Leitor = (nome: string) => string | undefined;

function leitorPadrao(): Leitor {
  const global = globalThis as {
    Deno?: { env?: { get(nome: string): string | undefined } };
    process?: { env?: Record<string, string | undefined> };
  };
  return (nome) => {
    try {
      return global.Deno?.env?.get(nome) ?? global.process?.env?.[nome];
    } catch {
      return undefined;
    }
  };
}

const loopback = new Set(['127.0.0.1', 'localhost', '[::1]']);

function urlLoopback(valor: string | undefined): URL | undefined {
  if (!valor) return undefined;
  try {
    const url = new URL(valor);
    return (url.protocol === 'http:' || url.protocol === 'https:') && loopback.has(url.hostname)
      ? url
      : undefined;
  } catch {
    return undefined;
  }
}

/** Base do stub, ou `undefined` se a variável não for um http(s) de loopback "nu". */
function baseDoStub(valor: string | undefined): URL | undefined {
  const url = urlLoopback(valor);
  if (!url || url.username || url.password || url.search || url.hash) return undefined;
  if (url.pathname !== '/' && url.pathname !== '') return undefined;
  return url;
}

/** URL a chamar para a URL real informada. Lança para host fora da lista (erro de programação)
 * e, na pilha local sem stub, `IntegracaoExternaBloqueada`. */
export function resolverUrlIntegracao(urlReal: string | URL, ler: Leitor = leitorPadrao()): URL {
  const real = new URL(urlReal);
  const integracao = integracoes[real.hostname];
  if (real.protocol !== 'https:' || !integracao) {
    throw new TypeError(`Integração desconhecida: ${real.hostname}`);
  }
  if (!urlLoopback(ler('FFCM_SUPABASE_URL'))) return real;
  const stub = baseDoStub(ler('FFCM_INTEGRACOES_STUB_URL'));
  if (stub) return new URL(`${stub.origin}/${integracao}${real.pathname}${real.search}`);
  if (ler('FFCM_INTEGRACOES_REAIS_LOCAL') === '1') return real;
  throw new IntegracaoExternaBloqueada(integracao);
}
