/* Cerca de rede do servidor local da N3, carregada só com FFCM_INTEGRACOES_SIMULADAS=1 e só
 * neste processo local, nunca em código publicado.
 *
 * O desvio das integrações para o stub é de supabase/functions/_shared/integracao-url.ts, que
 * vale também no Deno da Edge. Aqui fica a segunda linha: o `fetch` do processo só alcança
 * 127.0.0.1/localhost; qualquer outro host FALHA antes de sair, mesmo que algum código chame
 * uma URL externa sem passar pelo ponto único. */

const fetchOriginal = globalThis.fetch;

globalThis.fetch = async (entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  if (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
    return fetchOriginal(entrada, init);
  const metodo = init?.method ?? (entrada instanceof Request ? entrada.method : 'GET');
  throw new Error(
    `host externo bloqueado no servidor local: ${metodo} ${url.hostname}${url.pathname}`,
  );
};
