import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import {
  configurarDependenciasNativas,
  type DependenciasNativas,
} from './configurar-dependencias-nativas.ts';
import { criarEntradaContatoNativo } from './entrada-contato-nativo.ts';

/** Rota de contatos do paciente, a mesma nos dois runtimes (migrar-rotas-para-edge-functions,
 * 6.1, D3): a função Netlify a monta com `process.env`, a Edge Function com o isolate. */
export function criarRotaContato(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas = configurarDependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaContatoNativo> | undefined;
  let dependencias: DependenciasNativas | undefined;
  return async function contato(request: Request): Promise<Response> {
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntradaContatoNativo(dependencias);
    } catch {
      return falha('configuracao_indisponivel');
    }
    // Interruptor administrado pela tela (`ffcm.contato.ativo`), com a variável de ambiente como
    // padrão: se o banco não responde ou não tem a chave, vale o que o ambiente já dizia. Não é
    // autorização — a rota segue validando sessão, concessão e atestado no banco.
    if (
      !(await servicoAtivo(
        dependencias.pool,
        'ffcm.contato.ativo',
        ambiente.FFCM_CONTATO_ATIVADO === 'true',
      ))
    )
      return falha('servico_indisponivel');
    return entrada.atender(request);
  };
}

function falha(codigo: 'servico_indisponivel' | 'configuracao_indisponivel'): Response {
  return Response.json(criarErroPublicoSemCampos(codigo, crypto.randomUUID()), {
    status: 503,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
