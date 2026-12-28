import type { FonteDeConfiguracao } from '../configuracao.ts';
import {
  cabecalhoServerTiming,
  comMedidor,
  medirEtapa,
  modoServerTiming,
  novoMedidor,
  registroServerTiming,
} from '../cronometro-pedido.ts';
import { lerAmbienteDoIsolate } from './ambiente-isolate.ts';
import { cabecalhoAssinaturaProxy, conferirAssinaturaProxy } from './assinatura-proxy.ts';
import { casarCaminho, extrairCaminhoApi, reconstruirRequisicao } from './caminho-edge.ts';
import { respostaDeErroEdge } from './erro-edge.ts';
import { CABECALHO_VERSAO_MINIMA_FRONT, VERSAO_MINIMA_FRONT } from './versao-minima-front.ts';

/** Borda comum de uma Edge Function: a de cada domínio (D7) e a agregadora `api` (E11).
 *
 * Casa o caminho `/api/*` do sufixo, confere a assinatura da regra da Netlify e reconstrói
 * a requisição na origem pública. Caminhos desconhecidos e assinaturas inválidas recebem
 * o mesmo erro público. A composição
 * continua inteira em `netlify/functions/_shared` e `packages/`; nenhuma regra de negócio
 * entra aqui (D3). */

export type DefinicaoDeFuncaoEdge<Ingresso = undefined> = Readonly<{
  /** Nome publicado da função; é o prefixo que o sufixo de caminho remove. */
  nome: string;
  /** Os mesmos padrões hoje declarados em `export const config = { path: [...] }`. */
  caminhos: readonly string[];
  prepararIngresso?(original: Request): Promise<Ingresso>;
  atender(request: Request, contexto: ContextoDeAtendimentoEdge<Ingresso>): Promise<Response>;
}>;

/** O que a borda entrega ao atendimento depois de casar o caminho e conferir a assinatura.
 * `padrao` é o padrão que casou: a agregadora `api` (design E11) escolhe o domínio por ele. */
export type ContextoDeAtendimentoEdge<Ingresso = undefined> = Readonly<{
  fonte: FonteDeConfiguracao;
  caminho: string;
  padrao: string;
  parametros: Readonly<Record<string, string>>;
  ingresso?: Ingresso;
}>;

export function criarFuncaoEdge<Ingresso = undefined>(
  definicao: DefinicaoDeFuncaoEdge<Ingresso>,
  fonte: FonteDeConfiguracao = lerAmbienteDoIsolate(),
): (request: Request) => Promise<Response> {
  const modo = modoServerTiming(fonte.FFCM_SERVER_TIMING);
  const publicaMinimo = definicao.nome === 'api' || definicao.nome === 'auth';
  if (!modo.cabecalho && !modo.registro && !publicaMinimo) return atenderNaBorda;
  // Cronômetro por etapa (FFCM_SERVER_TIMING): desligado por padrão; não muda o atendimento.
  return async function atenderCronometrado(request: Request): Promise<Response> {
    const medidor = modo.cabecalho || modo.registro ? novoMedidor() : null;
    const contexto = { padrao: '', assinado: false };
    const resposta = medidor
      ? await comMedidor(medidor, () => atenderNaBorda(request, contexto))
      : await atenderNaBorda(request);
    if (modo.registro && medidor)
      console.log(
        registroServerTiming(medidor, contexto.padrao || '-', request.method, resposta.status),
      );
    if (!modo.cabecalho && !publicaMinimo) return resposta;
    const cabecalhos = new Headers(resposta.headers);
    if (modo.cabecalho && medidor)
      cabecalhos.set('Server-Timing', cabecalhoServerTiming(medidor, undefined, contexto.assinado));
    if (publicaMinimo) cabecalhos.set(CABECALHO_VERSAO_MINIMA_FRONT, String(VERSAO_MINIMA_FRONT));
    return new Response(resposta.body, {
      status: resposta.status,
      statusText: resposta.statusText,
      headers: cabecalhos,
    });
  };

  async function atenderNaBorda(
    request: Request,
    medido: { padrao: string; assinado: boolean } = { padrao: '', assinado: false },
  ): Promise<Response> {
    const url = new URL(request.url);
    const caminho = extrairCaminhoApi(url, definicao.nome);
    // Caminho desconhecido responde o mesmo envelope `nao_encontrado` que a composição já
    // responde hoje a um `pathname` que não é o seu — sem revelar que a função existe.
    if (caminho === null) return respostaDeErroEdge('nao_encontrado');
    const casado = casarCaminho(definicao.caminhos, caminho);
    if (casado === null) return respostaDeErroEdge('nao_encontrado');
    medido.padrao = casado.padrao;
    // O pedido chega com a origem do projeto Supabase, mas a composição enxerga o que a Netlify
    // enxergava: a origem pública do site. Rotas de identidade conferem `request.url` contra
    // `FFCM_APP_ORIGIN` e recusariam a origem `supabase.co` (achado da paridade de 01/12/2026).
    // A origem vem da configuração, nunca de cabeçalho do cliente; ausente ou torta, falha fechada.
    // Mesmo código que a rota Netlify devolve quando a configuração falta (`servico_indisponivel`).
    const origem = origemPublica(fonte);
    if (origem === null) return respostaDeErroEdge('servico_indisponivel');
    // O casamento do padrão seleciona a chave da regra. Composição só após a verificação.
    const assinatura = await medirEtapa('borda', () =>
      conferirAssinaturaProxy(request, fonte, {
        funcao: definicao.nome,
        padrao: casado.padrao,
        origem,
      }),
    );
    if (assinatura === 'sem_segredo') return respostaDeErroEdge('servico_indisponivel');
    if (assinatura === 'invalida') return respostaDeErroEdge('nao_encontrado');
    medido.assinado = true;
    try {
      const ingresso = definicao.prepararIngresso && (await definicao.prepararIngresso(request));
      const pedido = reconstruirRequisicao(request, definicao.nome, origem);
      if (pedido === null) return respostaDeErroEdge('nao_encontrado');
      pedido.headers.delete(cabecalhoAssinaturaProxy);
      return await definicao.atender(pedido, {
        fonte,
        caminho,
        padrao: casado.padrao,
        parametros: casado.parametros,
        ...(ingresso === undefined ? {} : { ingresso }),
      });
    } catch {
      // A composição já traduz os seus próprios erros. Isto é a última rede: nenhuma causa,
      // stack ou nome de variável atravessa a borda.
      return respostaDeErroEdge('servico_indisponivel');
    }
  }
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
