import { tabelaEncaminhamentoApi } from '../encaminhamento-api.ts';

const padroesDeRota = [
  ...tabelaEncaminhamentoApi.map(({ padrao }) => padrao),
  // A consulta individual familiar é declarada só na Function Netlify.
  '/api/familiar/pacientes/:paciente_id',
]
  .map((padrao) => ({
    segmentos: padrao.split('/'),
    parametros: padrao.split('/:').length - 1,
  }))
  .sort((a, b) => a.parametros - b.parametros);

/** Usa apenas literais da tabela de rotas. Todo parâmetro vira ~ e a URL sem
 * correspondência vira /api/~, sem manter segmentos livres nem query string. */
export function rotaDoPedido(request: Request): string {
  const segmentos = new URL(request.url).pathname.split('/');
  const padrao = padroesDeRota.find(
    ({ segmentos: rota }) =>
      rota.length === segmentos.length &&
      rota.every((segmento, indice) =>
        segmento.startsWith(':') ? Boolean(segmentos[indice]) : segmento === segmentos[indice],
      ),
  );
  const caminho = padrao?.segmentos
    .map((segmento) => (segmento.startsWith(':') ? '~' : segmento))
    .join('/');
  return `${request.method} ${caminho ?? '/api/~'}`;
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
