import { contratosBarreiraContatoHttp } from '../../../packages/contracts/src/barreira-contato-servidor.ts';
import { comporBarreiraContatoNativa } from '../../../netlify/functions/_shared/compor-barreira-contato-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

export const nome = 'barreira-contato';
export const caminhos = [
  '/api/contatos/barreira',
  '/api/contatos/barreira/reservar',
  '/api/contatos/barreira/encerrar',
  '/api/contatos/barreira/reconhecer',
] as const;

let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { caminho, fonte }) {
    const rota = Object.entries(contratosBarreiraContatoHttp).find(
      ([, contrato]) => contrato.metodo === request.method && contrato.caminho === caminho,
    )?.[0] as keyof typeof contratosBarreiraContatoHttp | undefined;
    if (!rota) return respostaDeErroEdge('nao_encontrado');
    try {
      dependencias ??= configurarDependenciasEdge(fonte);
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Mesmo interruptor do serviço de contatos (`ffcm.contato.ativo`): a conferência prévia faz
    // parte do mesmo fluxo e não tem interruptor separado. Variável de ambiente como padrão
    // quando o banco não responde. Não é autorização.
    if (
      !(await decidirServicoAtivo(
        dependencias.pool,
        'ffcm.contato.ativo',
        fonte,
        'FFCM_CONTATO_ATIVADO',
      ))
    )
      return respostaDeErroEdge('servico_indisponivel');
    return comporBarreiraContatoNativa(request, rota, dependencias);
  },
});

// A pilha de paridade pode usar uma porta própria no loopback.
const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
