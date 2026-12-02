import { contratosBarreiraAcessoHttp } from '../../../packages/contracts/src/barreira-acesso-servidor.ts';
import { comporBarreiraAcessoNativa } from '../../../netlify/functions/_shared/compor-barreira-acesso-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

export const nome = 'barreira-acesso';
export const caminhos = [
  '/api/acessos/barreira',
  '/api/acessos/barreira/reservar',
  '/api/acessos/barreira/encerrar',
  '/api/acessos/barreira/reconhecer',
] as const;

let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { caminho, fonte }) {
    const rota = Object.entries(contratosBarreiraAcessoHttp).find(
      ([, contrato]) => contrato.metodo === request.method && contrato.caminho === caminho,
    )?.[0] as keyof typeof contratosBarreiraAcessoHttp | undefined;
    if (!rota) return respostaDeErroEdge('nao_encontrado');
    try {
      dependencias ??= configurarDependenciasEdge(fonte);
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Dois interruptores administrados pela tela, com as variáveis de ambiente como padrão quando
    // o banco não responde. Não são autorização.
    const [acesso, barreira] = await Promise.all([
      decidirServicoAtivo(
        dependencias.pool,
        'ffcm.acesso_paciente.ativo',
        fonte,
        'FFCM_ACESSO_PACIENTE_ATIVADO',
      ),
      decidirServicoAtivo(
        dependencias.pool,
        'ffcm.acesso_paciente.barreira_ativa',
        fonte,
        'FFCM_BARREIRA_ACESSO_ATIVADA',
      ),
    ]);
    if (!acesso || !barreira) return respostaDeErroEdge('servico_indisponivel');
    return comporBarreiraAcessoNativa(request, rota, dependencias);
  },
});

// A pilha de paridade pode usar uma porta própria no loopback.
const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
