import {
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import {
  configurarDependenciasNativas,
  type DependenciasNativas,
} from './configurar-dependencias-nativas.ts';
import { configurarIdempotenciaConcessao } from './configurar-idempotencia-concessao.ts';
import {
  cabecalhosConcessoesEquipe,
  criarEntradaConcessoesEquipeNativa,
} from './entrada-concessoes-equipe-nativa.ts';
import { causaDaFalha, registrarFalhaOperacional } from './falha-operacional.ts';
import { atenderFotoPerfil, rotaFotoPerfil } from './foto-perfil.ts';
import { caminhosFotoPerfil } from '../../../packages/contracts/src/foto-perfil.ts';

/** Rota de concessões da equipe, a mesma nos dois runtimes (migrar-rotas-para-edge-functions,
 * 6.1, D3): a função Netlify a monta com `process.env`, a Edge Function com o isolate. */
export function criarRotaConcessoesEquipe(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas = configurarDependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaConcessoesEquipeNativa> | undefined;
  let dependencias: DependenciasNativas | undefined;
  return async function concessoesEquipe(request: Request): Promise<Response> {
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntradaConcessoesEquipeNativa(dependencias);
    } catch (falha) {
      // Último `catch` cego desta rota. Em 25/11/2026 a listagem devolvia
      // `servico_indisponivel` em produção com o log inteiramente mudo, e as duas camadas de
      // baixo já instrumentadas não registravam nada — logo a falha era aqui, na montagem.
      // Quatro áreas da Administração caíam juntas por causa disso.
      registrarFalhaOperacional({
        rota: 'concessoes-equipe',
        etapa: 'autorizacao',
        request_id: crypto.randomUUID(),
        causa: causaDaFalha(falha),
      });
      return Response.json(criarErroPublicoSemCampos('servico_indisponivel', crypto.randomUUID()), {
        status: statusErroHttp.servico_indisponivel,
        headers: cabecalhosConcessoesEquipe,
      });
    }
    // O ambiente é o padrão de última instância dos interruptores e a origem das referências de
    // idempotência; a disponibilidade vem do banco e a autorização continua no banco.
    if (rotaFotoPerfil(new URL(request.url).pathname)?.padrao === caminhosFotoPerfil.propria)
      return atenderFotoPerfil(request, dependencias);
    return entrada.atender(request, {
      criacaoAtiva: ambiente.FFCM_CRIACAO_EQUIPE_ATIVA === 'true',
      consultaAtiva: ambiente.FFCM_CONSULTA_EQUIPE_ATIVA === 'true',
      barreiraAtiva: ambiente.FFCM_BARREIRA_EQUIPE_ATIVADA === 'true',
      idempotencia: () => configurarIdempotenciaConcessao(ambiente),
    });
  };
}
