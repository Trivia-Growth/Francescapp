import type { FonteDeConfiguracao } from '../configuracao.ts';
import { lerAmbienteDoIsolate } from './ambiente-isolate.ts';
import { conferirAssinaturaProxy } from './assinatura-proxy.ts';
import { casarCaminho, extrairCaminhoApi, reconstruirRequisicao } from './caminho-edge.ts';
import { respostaDeErroEdge } from './erro-edge.ts';

/** Borda comum de uma Edge Function de domínio (D7: uma função por domínio).
 *
 * Faz só o que a plataforma deixou de fazer por configuração: conferir que a requisição veio
 * pelo rewrite assinado da Netlify, reconstruir o caminho
 * `/api/*` a partir do sufixo, recusar caminho desconhecido e traduzir falha. A composição
 * continua inteira em `netlify/functions/_shared` e `packages/`; nenhuma regra de negócio
 * entra aqui (D3). */

export type DefinicaoDeFuncaoEdge = Readonly<{
  /** Nome publicado da função; é o prefixo que o sufixo de caminho remove. */
  nome: string;
  /** Os mesmos padrões hoje declarados em `export const config = { path: [...] }`. */
  caminhos: readonly string[];
  atender(
    request: Request,
    contexto: Readonly<{
      fonte: FonteDeConfiguracao;
      caminho: string;
      parametros: Readonly<Record<string, string>>;
    }>,
  ): Promise<Response>;
}>;

export function criarFuncaoEdge(
  definicao: DefinicaoDeFuncaoEdge,
  fonte: FonteDeConfiguracao = lerAmbienteDoIsolate(),
): (request: Request) => Promise<Response> {
  return async function atenderNaBorda(request: Request): Promise<Response> {
    // Antes de tudo: só atende o que atravessou o rewrite assinado da Netlify, publicado em
    // produção (design E8/E9). Sem assinatura válida a resposta é o envelope de caminho
    // desconhecido — nada da composição é alcançado. Sem segredo configurado, a função não
    // atende ninguém: falha fechada, nunca aberta.
    const assinatura = await conferirAssinaturaProxy(request, fonte);
    if (assinatura === 'sem_segredo') return respostaDeErroEdge('servico_indisponivel');
    if (assinatura === 'invalida') return respostaDeErroEdge('nao_encontrado');
    const url = new URL(request.url);
    const caminho = extrairCaminhoApi(url, definicao.nome);
    // Caminho desconhecido responde o mesmo envelope `nao_encontrado` que a composição já
    // responde hoje a um `pathname` que não é o seu — sem revelar que a função existe.
    if (caminho === null) return respostaDeErroEdge('nao_encontrado');
    const casado = casarCaminho(definicao.caminhos, caminho);
    if (casado === null) return respostaDeErroEdge('nao_encontrado');
    // O pedido chega com a origem do projeto Supabase, mas a composição enxerga o que a Netlify
    // enxergava: a origem pública do site. Rotas de identidade conferem `request.url` contra
    // `FFCM_APP_ORIGIN` e recusariam a origem `supabase.co` (achado da paridade de 01/12/2026).
    // A origem vem da configuração, nunca de cabeçalho do cliente; ausente ou torta, falha fechada.
    // Mesmo código que a rota Netlify devolve quando a configuração falta (`servico_indisponivel`).
    const origem = origemPublica(fonte);
    if (origem === null) return respostaDeErroEdge('servico_indisponivel');
    const pedido = reconstruirRequisicao(request, definicao.nome, origem);
    if (pedido === null) return respostaDeErroEdge('nao_encontrado');
    try {
      return await definicao.atender(pedido, {
        fonte,
        caminho,
        parametros: casado.parametros,
      });
    } catch {
      // A composição já traduz os seus próprios erros. Isto é a última rede: nenhuma causa,
      // stack ou nome de variável atravessa a borda.
      return respostaDeErroEdge('servico_indisponivel');
    }
  };
}

/** `FFCM_APP_ORIGIN` como origem (https, ou http só em localhost), ou `null`. Aceita o mesmo
 * que `carregarConfiguracaoAuthNativo`: barra final sim; caminho, consulta e credencial não. */
function origemPublica(fonte: FonteDeConfiguracao): string | null {
  try {
    const url = new URL(fonte.FFCM_APP_ORIGIN ?? '');
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null;
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}
