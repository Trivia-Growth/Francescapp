const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const palavraDeRota = /^[a-z][a-z-]{0,79}$/;

/** Método e caminho do pedido, gravados no evento de auditoria do pedido pela
 * `api.consultar_sessao_pedido_nativa`. Nunca leva query string. Só ficam segmentos
 * fixos de rota (minúsculas e hífen) e UUIDs; qualquer outro segmento vira `~`, para que
 * nada digitado na URL (documento, nome) chegue à auditoria. Fora de `/api` ou com
 * profundidade demais, a rota inteira vira `/api/~`. */
export function rotaDoPedido(request: Request): string {
  const segmentos = new URL(request.url).pathname.split('/').slice(1);
  if (segmentos[0] !== 'api' || segmentos.length > 13) return `${request.method} /api/~`;
  const normalizados = segmentos
    .slice(1)
    .map((segmento) => (uuid.test(segmento) || palavraDeRota.test(segmento) ? segmento : '~'));
  return `${request.method} /${['api', ...normalizados].join('/')}`;
}

/**
 * Uma autenticação por leitura. Em GET/HEAD a segunda chamada (o `revalidar` pós-RPC)
 * devolve a primeira resposta, sem nova ida ao Auth nem ao banco. Não abre acesso: a RPC
 * de negócio reconfere sessão, concessão e revogação na própria transação, e o que ela leu
 * era visível à sessão vigente naquele instante. Escrita mantém a revalidação.
 */
export function umaAutenticacaoPorLeitura<T>(
  request: Request,
  autorizar: () => Promise<T>,
): () => Promise<T> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return autorizar;
  let primeira: Promise<T> | undefined;
  return () => {
    primeira ??= autorizar();
    return primeira;
  };
}
