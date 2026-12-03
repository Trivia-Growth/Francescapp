import type { FonteDeConfiguracao } from '../configuracao.ts';
import {
  type ContextoDeAtendimentoEdge,
  criarFuncaoEdge,
  type DefinicaoDeFuncaoEdge,
} from './funcao-edge.ts';

/** Edge Function agregadora (design E11): vários domínios numa função só, para que a leitura da
 * sessão aqueça o mesmo isolate que atende os dados da tela.
 *
 * A borda é a mesma das funções de domínio (`criarFuncaoEdge`): casa o caminho e confere a
 * assinatura da regra com a chave derivada do nome da agregadora + padrão. Só depois disso o
 * domínio do padrão é importado — um `import()` por domínio e por isolate —, de modo que o
 * isolate não avalia o código dos domínios que não atendeu. Nenhuma regra de negócio entra aqui. */

export type AtenderDominio = DefinicaoDeFuncaoEdge['atender'];
export type CatalogoDeDominios = Readonly<
  Record<string, (fonte: FonteDeConfiguracao) => Promise<AtenderDominio>>
>;

export function criarAgregadora(
  configuracao: Readonly<{
    nome: string;
    /** Padrão → domínio, na ordem de precedência das regras da Netlify. */
    tabela: readonly Readonly<{ padrao: string; funcao: string }>[];
    dominios: CatalogoDeDominios;
    fonte: FonteDeConfiguracao;
  }>,
): Readonly<{ caminhos: readonly string[]; atender: (request: Request) => Promise<Response> }> {
  const { nome, tabela, dominios, fonte } = configuracao;
  const dominioDoPadrao: ReadonlyMap<string, string> = new Map(
    tabela.filter((rota) => Object.hasOwn(dominios, rota.funcao)).map((r) => [r.padrao, r.funcao]),
  );
  const caminhos = Object.freeze([...dominioDoPadrao.keys()]);
  const carregados = new Map<string, Promise<AtenderDominio>>();

  /** Pedidos simultâneos esperam o mesmo `import()`. Falha não fica guardada: o próximo tenta. */
  function atendimentoDo(funcao: string): Promise<AtenderDominio> {
    let carregando = carregados.get(funcao);
    if (carregando === undefined) {
      const carregar = dominios[funcao];
      if (carregar === undefined) return Promise.reject(new Error('domínio fora da agregadora'));
      carregando = carregar(fonte);
      carregados.set(funcao, carregando);
      const esta = carregando;
      esta.catch(() => {
        if (carregados.get(funcao) === esta) carregados.delete(funcao);
      });
    }
    return carregando;
  }

  const atender = criarFuncaoEdge(
    {
      nome,
      caminhos,
      async atender(request: Request, contexto: ContextoDeAtendimentoEdge) {
        // A borda só chega aqui com um padrão de `caminhos`; ainda assim, falha fechada.
        const funcao = dominioDoPadrao.get(contexto.padrao);
        if (funcao === undefined) throw new Error('padrão sem domínio');
        return (await atendimentoDo(funcao))(request, contexto);
      },
    },
    fonte,
  );
  return Object.freeze({ caminhos, atender });
}
