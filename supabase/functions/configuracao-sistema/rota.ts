import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaConfiguracaoSistemaNativa } from '../../../netlify/functions/_shared/entrada-configuracao-sistema-nativa.ts';
import { interruptorDeAmbiente } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';

/** Atendimento de `configuracao-sistema` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaConfiguracaoSistemaNativa> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  // Esta rota NÃO lê a própria chave no banco, de propósito: é a tela que edita a
  // configuração. Se ela dependesse do banco, um valor errado gravado pela tela trancaria a
  // própria tela por fora. Continua em variável de ambiente, como interruptor de última
  // instância. Administrador-only; autorização real fica no banco. Não "corrija" isto migrando
  // para `servicoAtivo` (13/11/2026).
  if (!interruptorDeAmbiente(fonte, 'FFCM_CONFIGURACAO_SISTEMA_ATIVO'))
    return respostaDeErroEdge('servico_indisponivel');
  try {
    entrada ??= criarEntradaConfiguracaoSistemaNativa(configurarDependenciasEdge(fonte));
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  return entrada.atender(request);
}
