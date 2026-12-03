const segmentoDeRota = /^[A-Za-z0-9_.~-]{1,80}$/;

/** Método e caminho do pedido, gravados no evento de auditoria do pedido pela
 * `api.consultar_sessao_pedido_nativa`. Nunca leva query string; um caminho fora do
 * padrão (segmento estranho, profundidade demais) vira `/api/~` em vez de falhar. */
export function rotaDoPedido(request: Request): string {
  const segmentos = new URL(request.url).pathname.split('/').slice(1);
  const valido =
    segmentos[0] === 'api' &&
    segmentos.length <= 13 &&
    segmentos.slice(1).every((segmento) => segmentoDeRota.test(segmento));
  return `${request.method} ${valido ? `/${segmentos.join('/')}` : '/api/~'}`;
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
