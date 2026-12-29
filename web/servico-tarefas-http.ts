import {
  chaveIdempotenciaSchema,
  erroRespostaSchema,
  sucessoRespostaSchema,
  uuidSchema,
} from '../packages/contracts/src/comum.ts';
import {
  atualizacaoTarefaCuidadoSchema,
  criacaoTarefaCuidadoSchema,
  registroTarefaCuidadoSchema,
  type TarefaCuidado,
} from '../packages/contracts/src/tarefa-cuidado.ts';
import { buscarProtegido, FalhaApi } from './api.ts';
import { disponibilidadeTarefaCuidadoHttp } from '../packages/contracts/src/tarefa-cuidado-http.ts';

type Identidade = { usuario_id: string; session_id: string };

/** Operações isoladas, sem persistência local. */
export function criarServicoTarefasHttp(identidadeAtual: () => Identidade | null) {
  async function solicitar(
    pacienteId: string,
    criacao?: {
      tarefa_id: string;
      tarefa: TarefaCuidado;
      chave: string;
      reserva_id: string;
      geracao_reserva: number;
      versao_esperada?: number;
    },
    consulta: 'lista' | 'disponibilidade' | { historico: string } = 'lista',
    sinalExterno?: AbortSignal,
  ) {
    const paciente = uuidSchema.safeParse(pacienteId);
    if (!paciente.success) throw new FalhaApi('entrada_invalida', 422);
    const corpo =
      criacao &&
      (criacao.versao_esperada === undefined
        ? criacaoTarefaCuidadoSchema
        : atualizacaoTarefaCuidadoSchema
      ).safeParse({
        tarefa_id: criacao.tarefa_id,
        tarefa: criacao.tarefa,
        reserva_id: criacao.reserva_id,
        geracao_reserva: criacao.geracao_reserva,
        ...(criacao.versao_esperada === undefined
          ? {}
          : { versao_esperada: criacao.versao_esperada }),
      });
    if (
      criacao &&
      (!corpo || !corpo.success || !chaveIdempotenciaSchema.safeParse(criacao.chave).success)
    )
      throw new FalhaApi('entrada_invalida', 422);
    const sessao = identidadeAtual();
    if (!sessao || !uuidSchema.safeParse(sessao.session_id).success)
      throw new FalhaApi('nao_autenticado', 401);
    const identidade = { ...sessao };
    let fluxo: string | null;
    let modo: string | null;
    try {
      modo = sessionStorage.getItem('modo-acesso');
      fluxo = sessionStorage.getItem(
        modo === 'interno'
          ? 'fluxo-interno'
          : modo === 'tecnica'
            ? 'fluxo-tecnico'
            : 'fluxo-google',
      );
    } catch {
      throw new FalhaApi('nao_autenticado', 401);
    }
    if (
      (modo !== 'google' && modo !== 'interno' && modo !== 'tecnica') ||
      !fluxo ||
      !/^[A-Za-z0-9_-]{22}$/.test(fluxo)
    )
      throw new FalhaApi('nao_autenticado', 401);
    try {
      const prazo = AbortSignal.timeout(20_000);
      const sinal = sinalExterno ? AbortSignal.any([sinalExterno, prazo]) : prazo;
      const parametros =
        typeof consulta === 'object' ? `?historico=${encodeURIComponent(consulta.historico)}` : '';
      const caminho =
        consulta === 'disponibilidade'
          ? disponibilidadeTarefaCuidadoHttp.caminho.replace(
              ':paciente_id',
              encodeURIComponent(paciente.data),
            )
          : `/api/pacientes/${encodeURIComponent(paciente.data)}/tarefas${parametros}`;
      const resposta = await buscarProtegido(caminho, {
        method: criacao ? 'POST' : 'GET',
        headers: {
          Accept: 'application/json',
          'x-sessao': identidade.session_id,
          'x-fluxo': fluxo,
          ...(criacao
            ? { 'Content-Type': 'application/json', 'x-chave-idempotencia': criacao.chave }
            : {}),
        },
        ...(corpo?.success ? { body: JSON.stringify(corpo.data) } : {}),
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: sinal,
      });
      if (!resposta.headers.get('content-type')?.includes('application/json') || !resposta.body)
        throw new Error();
      const leitor = resposta.body.getReader();
      const partes: Uint8Array[] = [];
      let tamanho = 0;
      let abortar!: () => void;
      const expiracao = new Promise<never>((_, rejeitar) => {
        abortar = () => rejeitar(new Error());
        sinal.addEventListener('abort', abortar, { once: true });
      });
      try {
        if (sinal.aborted) throw new Error();
        while (true) {
          const parte = await Promise.race([leitor.read(), expiracao]);
          if (sinal.aborted) throw new Error();
          if (parte.done) break;
          tamanho += parte.value.byteLength;
          if (tamanho > 1_048_576) throw new Error();
          partes.push(parte.value);
        }
      } catch (erro) {
        void leitor.cancel().catch(() => {});
        throw erro;
      } finally {
        sinal.removeEventListener('abort', abortar);
        leitor.releaseLock();
      }
      const bytes = new Uint8Array(tamanho);
      let posicao = 0;
      for (const parte of partes) {
        bytes.set(parte, posicao);
        posicao += parte.length;
      }
      const envelope: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      const atual = identidadeAtual();
      if (
        !atual ||
        atual.usuario_id !== identidade.usuario_id ||
        atual.session_id !== identidade.session_id
      )
        throw criacao
          ? new FalhaApi('servico_indisponivel', 0, true)
          : new FalhaApi('nao_autenticado', 401);
      if (!resposta.ok) {
        const falha = erroRespostaSchema.safeParse(envelope);
        if (!falha.success) throw new Error();
        throw new FalhaApi(falha.data.erro.codigo, resposta.status);
      }
      if (criacao) {
        const registro = sucessoRespostaSchema(registroTarefaCuidadoSchema).parse(envelope).dados;
        if (
          registro.tarefa_id !== criacao.tarefa_id ||
          registro.versao !== (criacao.versao_esperada ?? 0) + 1
        )
          throw new Error();
        return registro;
      }
      if (consulta === 'disponibilidade')
        return sucessoRespostaSchema(disponibilidadeTarefaCuidadoHttp.saida).parse(envelope).dados;
      const itens = sucessoRespostaSchema(registroTarefaCuidadoSchema.array()).parse(
        envelope,
      ).dados;
      if (
        typeof consulta === 'object' &&
        (itens.length > 20 ||
          itens.some((item, indice) => {
            const anterior = itens[indice - 1];
            return (
              item.tarefa_id !== consulta.historico || (anterior && item.versao >= anterior.versao)
            );
          }))
      )
        throw new Error('Histórico inválido');
      return itens;
    } catch (erro) {
      if (erro instanceof FalhaApi) throw erro;
      throw new FalhaApi('servico_indisponivel');
    }
  }
  return {
    async consultarDisponibilidade(pacienteId: string) {
      const resultado = await solicitar(pacienteId, undefined, 'disponibilidade');
      if (Array.isArray(resultado) || !('escrita_disponivel' in resultado))
        throw new FalhaApi('servico_indisponivel');
      return resultado;
    },
    async consultarTarefas(pacienteId: string, sinal?: AbortSignal) {
      const resultado = await solicitar(pacienteId, undefined, 'lista', sinal);
      if (!Array.isArray(resultado)) throw new FalhaApi('servico_indisponivel');
      return resultado;
    },
    async consultarHistorico(pacienteId: string, tarefaId: string, sinal: AbortSignal) {
      const id = uuidSchema.safeParse(tarefaId);
      if (!id.success) throw new FalhaApi('entrada_invalida', 422);
      const resultado = await solicitar(pacienteId, undefined, { historico: id.data }, sinal);
      if (!Array.isArray(resultado)) throw new FalhaApi('servico_indisponivel');
      return resultado;
    },
    async atualizarTarefa(
      pacienteId: string,
      tarefaId: string,
      versao: number,
      chave: string,
      tarefa: TarefaCuidado,
      reserva: { reserva_id: string; geracao_reserva: number },
    ) {
      await solicitar(pacienteId, {
        tarefa_id: tarefaId,
        versao_esperada: versao,
        tarefa,
        chave,
        ...reserva,
      });
    },
    async criarTarefa(
      pacienteId: string,
      tarefaId: string,
      chave: string,
      tarefa: TarefaCuidado,
      reserva: { reserva_id: string; geracao_reserva: number },
    ) {
      await solicitar(pacienteId, { tarefa_id: tarefaId, tarefa, chave, ...reserva });
    },
  };
}
