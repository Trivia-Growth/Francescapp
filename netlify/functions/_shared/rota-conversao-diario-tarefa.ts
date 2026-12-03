import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import { criarEntradaConversaoDiarioNativa } from './conversao-diario-entrada-nativa.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

export function criarRotaConversaoDiarioTarefa(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas,
): (request: Request) => Promise<Response> {
  let dependencias: DependenciasNativas | undefined;
  /** Cinco interruptores administrados; desativados não conferem autorização. */
  return async function conversaoDiarioTarefa(request: Request): Promise<Response> {
    const falha = (codigo: 'servico_indisponivel' | 'configuracao_indisponivel') =>
      Response.json(criarErroPublicoSemCampos(codigo, crypto.randomUUID()), {
        status: 503,
        headers: {
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        },
      });
    try {
      dependencias ??= configurar(ambiente);
    } catch {
      return falha('configuracao_indisponivel');
    }
    const dependenciasAtuais = dependencias;
    try {
      const chaves = [
        'ffcm.diario.ativo',
        'ffcm.tarefas.ativas',
        'ffcm.tarefas.escrita_ativa',
        'ffcm.tarefas.barreira_ativa',
        'ffcm.diario.conversao_tarefa_ativa',
      ];
      const estados = await Promise.all(
        chaves.map((chave) => servicoAtivo(dependenciasAtuais.pool, chave, false)),
      );
      if (!estados.every(Boolean)) return falha('servico_indisponivel');
    } catch {
      return falha('servico_indisponivel');
    }
    return criarEntradaConversaoDiarioNativa(dependenciasAtuais).atender(request);
  };
}
