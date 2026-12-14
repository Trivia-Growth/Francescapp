import type { z } from 'zod';
import type {
  CampoExtraCatalogo,
  AprovadorPlano,
  aprovacaoObjetivoPlanoSchema,
} from '../packages/contracts/src/plano-cuidado.ts';
import { contratosRotas } from '../packages/contracts/src/rotas.ts';
import {
  planoHttp,
  type PrimeiroCompartilhamentoPlano,
} from '../packages/contracts/src/plano-http.ts';
import {
  sucessoRespostaSchema,
  erroRespostaSchema,
  uuidSchema,
} from '../packages/contracts/src/comum.ts';
import { criarCicloPlano } from './ciclo-plano.ts';
import { buscarProtegido, FalhaApi } from './api.ts';
import { statusErroHttp } from '../packages/contracts/src/erros.ts';
import type { ServicoPlanoCuidado } from './plano-cuidado.js';

type Identidade = { usuario_id: string; session_id: string };
const rotasPlano = {
  ...planoHttp,
  listarCampoExtraPlano: contratosRotas.listarCampoExtraPlano,
  gravarCampoExtraPlano: contratosRotas.gravarCampoExtraPlano,
  listarAprovadorPlano: contratosRotas.listarAprovadorPlano,
  gravarAprovadorPlano: contratosRotas.gravarAprovadorPlano,
  aprovarObjetivoPlano: contratosRotas.aprovarObjetivoPlano,
};
type Nome = keyof typeof rotasPlano;
/** Serviço isolado para montagem futura. A sessão e autorização são verificadas no servidor. */
export function criarServicoPlanoHttp(
  identidadeAtual: () => Identidade | null,
): ServicoPlanoCuidado & { identidade: Identidade } {
  const identidade = identidadeAtual();
  if (!identidade) throw new FalhaApi('nao_autenticado', 401);
  const enviar = async (
    nome: Nome,
    entrada: unknown,
    paciente?: string,
    objetivo?: string,
    chave?: string,
    sinal?: AbortSignal,
  ) => {
    const rota = rotasPlano[nome];
    const corpo = rota.entrada.parse(entrada);
    const atual = identidadeAtual();
    if (
      !atual ||
      atual.usuario_id !== identidade.usuario_id ||
      atual.session_id !== identidade.session_id
    )
      throw new FalhaApi('nao_autenticado', 401);
    let caminho: string = rota.caminho;
    if (caminho.includes(':paciente_id'))
      caminho = caminho.replace(':paciente_id', encodeURIComponent(uuidSchema.parse(paciente)));
    if (caminho.includes(':objetivo_id'))
      caminho = caminho.replace(':objetivo_id', encodeURIComponent(uuidSchema.parse(objetivo)));
    if (rota.metodo === 'GET') {
      const parametros = new URLSearchParams();
      for (const [nomeParametro, valor] of Object.entries(corpo))
        if (valor !== undefined && valor !== null) parametros.set(nomeParametro, String(valor));
      const query = parametros.toString();
      if (query) caminho += `?${query}`;
    }
    const headers = new Headers({ Accept: 'application/json', 'x-sessao': atual.session_id });
    let modo: string | null;
    let fluxo: string | null;
    try {
      modo = sessionStorage.getItem('modo-acesso');
      // Leitura (`ler_plano_cuidado`) já tem a trilha familiar no banco (`visibilidade`, ver
      // migration `20261124110000`); família também passa por aqui para consultar objetivos.
      fluxo = sessionStorage.getItem(
        modo === 'interno'
          ? 'fluxo-interno'
          : modo === 'tecnica'
            ? 'fluxo-tecnico'
            : modo === 'familiar'
              ? 'fluxo-familiar'
              : 'fluxo-google',
      );
    } catch {
      throw new FalhaApi('nao_autenticado', 401);
    }
    if (
      (modo !== 'google' && modo !== 'interno' && modo !== 'tecnica' && modo !== 'familiar') ||
      !fluxo ||
      !/^[A-Za-z0-9_-]{22}$/.test(fluxo)
    )
      throw new FalhaApi('nao_autenticado', 401);
    headers.set('x-fluxo', fluxo);
    if (chave) headers.set('x-chave-idempotencia', uuidSchema.parse(chave));
    if (rota.metodo !== 'GET') headers.set('Content-Type', 'application/json');
    let resposta: Response;
    try {
      resposta = await buscarProtegido(caminho, {
        method: rota.metodo,
        headers,
        ...(rota.metodo === 'GET' ? {} : { body: JSON.stringify(corpo) }),
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: sinal
          ? AbortSignal.any([sinal, AbortSignal.timeout(20_000)])
          : AbortSignal.timeout(20_000),
      });
      if (rota.metodo !== 'GET' && resposta.status === 202) throw new Error();
      if (!resposta.headers.get('content-type')?.includes('application/json')) throw new Error();
      if (!resposta.body) throw new Error();
      const leitor = resposta.body.getReader();
      const partes: Uint8Array[] = [];
      let tamanho = 0;
      try {
        while (true) {
          const parte = await leitor.read();
          if (parte.done) break;
          tamanho += parte.value.byteLength;
          if (tamanho > 1_048_576) throw new Error();
          partes.push(parte.value);
        }
      } catch (erro) {
        void leitor.cancel().catch(() => {});
        throw erro;
      } finally {
        leitor.releaseLock();
      }
      const bytes = new Uint8Array(tamanho);
      let posicao = 0;
      for (const parte of partes) {
        bytes.set(parte, posicao);
        posicao += parte.length;
      }
      const envelope: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      const depois = identidadeAtual();
      if (
        !depois ||
        depois.usuario_id !== identidade.usuario_id ||
        depois.session_id !== identidade.session_id
      )
        throw new FalhaApi('nao_autenticado', rota.metodo === 'GET' ? 401 : 0, true);
      if (!resposta.ok) {
        const erro = erroRespostaSchema.safeParse(envelope);
        if (
          !erro.success ||
          (rota.metodo !== 'GET' && statusErroHttp[erro.data.erro.codigo] !== resposta.status)
        )
          throw new Error();
        throw new FalhaApi(erro.data.erro.codigo, resposta.status);
      }
      return sucessoRespostaSchema(rota.saida).parse(envelope).dados;
    } catch (erro) {
      if (erro instanceof FalhaApi) throw erro;
      throw new FalhaApi('servico_indisponivel');
    }
  };
  const ciclo = criarCicloPlano({
    identidadeAtual,
    consultar: () => enviar('consultarReserva', {}),
    reservar: async (entrada) => ((await enviar('reservar', entrada)) as { estado: string }).estado,
    criar: async ({ entrada, visibilidade, paciente_id, chave, reserva_id, geracao_reserva }) =>
      enviar(
        'criar',
        {
          objetivo_id: crypto.randomUUID(),
          objetivo: entrada,
          visibilidade,
          reserva_id,
          geracao_reserva,
        },
        paciente_id,
        undefined,
        chave,
      ),
    encerrar: async (entrada) => ((await enviar('encerrar', entrada)) as { estado: string }).estado,
    reconhecer: async (entrada) =>
      ((await enviar('reconhecer', entrada)) as { estado: string }).estado,
  });
  return {
    // A identidade que criou o serviço; é dela a chave do cache de leitura do catálogo.
    identidade,
    ciclo,
    consultarCatalogo: async () =>
      (await enviar('listarCampoExtraPlano', {})) as CampoExtraCatalogo[],
    gravarCampoExtra: async (entrada, chave) => {
      await enviar('gravarCampoExtraPlano', entrada, undefined, undefined, chave);
    },
    consultarAprovadores: async () =>
      (await enviar('listarAprovadorPlano', {})) as AprovadorPlano[],
    gravarAprovador: async (entrada, chave) => {
      await enviar('gravarAprovadorPlano', entrada, undefined, undefined, chave);
    },
    aprovarObjetivo: async (registro_id) =>
      (await enviar(
        'aprovarObjetivoPlano',
        { registro_id },
        undefined,
        undefined,
        crypto.randomUUID(),
      )) as z.output<typeof aprovacaoObjetivoPlanoSchema>,
    consultarObjetivos: async (paciente, cursor, sinal) =>
      (await enviar(
        'consultar',
        { limite: 20, ...(cursor ? { cursor } : {}) },
        paciente,
        undefined,
        undefined,
        sinal,
      )) as Awaited<ReturnType<ServicoPlanoCuidado['consultarObjetivos']>>,
    consultarHistorico: async (paciente, objetivo, cursor) =>
      (await enviar(
        'historico',
        { limite: 20, ...(cursor ? { cursor } : {}) },
        paciente,
        objetivo,
      )) as Awaited<ReturnType<ServicoPlanoCuidado['consultarHistorico']>>,
    revisarObjetivo: async (paciente, objetivo, versao, revisao) => {
      await enviar(
        'revisar',
        { versao_esperada: versao, ...revisao },
        paciente,
        objetivo,
        crypto.randomUUID(),
      );
    },
    consultarPrimeiroCompartilhamento: async (paciente, sinal) =>
      (await enviar(
        'consultarPrimeiroCompartilhamento',
        {},
        paciente,
        undefined,
        undefined,
        sinal,
      )) as PrimeiroCompartilhamentoPlano,
    prepararPrimeiroCompartilhamento: async (paciente, sinal) =>
      (await enviar(
        'prepararPrimeiroCompartilhamento',
        {},
        paciente,
        undefined,
        crypto.randomUUID(),
        sinal,
      )) as PrimeiroCompartilhamentoPlano,
    compartilharObjetivo: async (paciente, objetivo, versao, registroAprovadoId, sinal) => {
      await enviar(
        'revisar',
        { versao_esperada: versao, registro_aprovado_id: registroAprovadoId },
        paciente,
        objetivo,
        crypto.randomUUID(),
        sinal,
      );
    },
  };
}
