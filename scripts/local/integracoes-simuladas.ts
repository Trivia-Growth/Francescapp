/* Integrações externas simuladas para o servidor local da N3. Carregado só com
 * FFCM_INTEGRACOES_SIMULADAS=1 e só neste processo local, nunca em código publicado.
 *
 * Troca o `fetch` global do processo: endereço local (127.0.0.1/localhost) segue para a rede;
 * host simulado abaixo recebe resposta fictícia; qualquer outro host FALHA. É também uma trava
 * contra chamada real a Google ou OpenRouter a partir de um teste.
 *
 * Os handlers Netlify chamam URLs fixas (googleapis.com, accounts.google.com, openrouter.ai);
 * a Edge Function roda em outro processo (Deno) e não passa por aqui. Lá, rota que fala com o
 * Google ainda não está coberta. As chamadas ficam em `chamadasSimuladas` para as provas
 * conferirem o que saiu, sem segredos: só método, host e caminho. */

export type ChamadaSimulada = Readonly<{ metodo: string; host: string; caminho: string }>;
export const chamadasSimuladas: ChamadaSimulada[] = [];

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

type Simulacao = (url: URL, init: RequestInit | undefined) => Response | undefined;

const simulacoes: Readonly<Record<string, Simulacao>> = {
  'oauth2.googleapis.com': (url) => {
    if (url.pathname === '/token') {
      return json({
        access_token: 'token-de-acesso-ficticio',
        refresh_token: 'token-de-renovacao-ficticio',
        expires_in: 3600,
        scope: 'https://www.googleapis.com/auth/calendar.events',
        token_type: 'Bearer',
      });
    }
    if (url.pathname === '/revoke') return new Response(null, { status: 200 });
    return undefined;
  },
  'www.googleapis.com': (url, init) => {
    if (url.pathname.startsWith('/calendar/v3/calendars/primary/events')) {
      if ((init?.method ?? 'GET') === 'GET') return json({ items: [] });
      return json({ id: 'evento-ficticio', status: 'confirmed' });
    }
    if (
      url.pathname.startsWith('/drive/v3/files') ||
      url.pathname.startsWith('/upload/drive/v3/files')
    ) {
      return json({ id: 'arquivo-ficticio', files: [] });
    }
    return undefined;
  },
  'openrouter.ai': (url) =>
    url.pathname === '/api/v1/audio/transcriptions'
      ? json({ text: 'transcrição fictícia' })
      : undefined,
};

const fetchOriginal = globalThis.fetch;

globalThis.fetch = async (entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  if (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
    return fetchOriginal(entrada, init);
  const metodo = init?.method ?? (entrada instanceof Request ? entrada.method : 'GET');
  const resposta = simulacoes[url.hostname]?.(url, init);
  if (!resposta) {
    throw new Error(`integração não simulada bloqueada: ${metodo} ${url.hostname}${url.pathname}`);
  }
  chamadasSimuladas.push({ metodo, host: url.hostname, caminho: url.pathname });
  return resposta;
};
