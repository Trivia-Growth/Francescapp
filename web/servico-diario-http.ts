import { disponibilidadeDiarioSchema } from '../packages/contracts/src/diario.ts';
import { diarioHttp } from '../packages/contracts/src/diario-http.ts';
import type { RegistroDiario, SalvarRegistroDiario } from '../packages/contracts/src/diario.ts';
import {
  erroRespostaSchema,
  sucessoRespostaSchema,
  uuidSchema,
} from '../packages/contracts/src/comum.ts';
import { statusErroHttp } from '../packages/contracts/src/erros.ts';
import { buscarProtegido, FalhaApi } from './api.ts';

type Identidade = { usuario_id: string; session_id: string };
type Nome = keyof typeof diarioHttp;

export type ServicoDiario = {
  consultar(paciente: string, sinal?: AbortSignal): Promise<RegistroDiario[]>;
  salvar(
    paciente: string,
    entrada: SalvarRegistroDiario,
    chaveIdempotencia?: string,
  ): Promise<RegistroDiario>;
};

/** Serviço isolado da ficha; sessão, audiência e autorização continuam sendo verificadas no
 * servidor e no banco. */
export function criarServicoDiarioHttp(identidadeAtual: () => Identidade | null): ServicoDiario {
  const identidade = identidadeAtual();
  if (!identidade) throw new FalhaApi('nao_autenticado', 401);
  const enviar = async (
    nome: Nome,
    entrada: unknown,
    paciente: string,
    chave?: string,
    sinal?: AbortSignal,
  ) => {
    const rota = diarioHttp[nome];
    const corpo = rota.entrada.parse(entrada);
    const atual = identidadeAtual();
    if (
      !atual ||
      atual.usuario_id !== identidade.usuario_id ||
      atual.session_id !== identidade.session_id
    )
      throw new FalhaApi('nao_autenticado', 401);
    const caminho: string = rota.caminho.replace(
      ':paciente_id',
      encodeURIComponent(uuidSchema.parse(paciente)),
    );
    const headers = new Headers({ Accept: 'application/json', 'x-sessao': atual.session_id });
    let modo: string | null;
    let fluxo: string | null;
    try {
      modo = sessionStorage.getItem('modo-acesso');
      // O diário já tem as duas trilhas de autorização (colaborador e familiar) no banco
      // (`api.diario_operacao_privada`); família também lê e grava o próprio relato.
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
    const prazo = AbortSignal.timeout(20_000);
    try {
      resposta = await buscarProtegido(caminho, {
        method: rota.metodo,
        headers,
        ...(rota.metodo === 'GET' ? {} : { body: JSON.stringify(corpo) }),
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: sinal ? AbortSignal.any([sinal, prazo]) : prazo,
      });
      if (rota.metodo !== 'GET' && resposta.status === 202) throw new Error();
      if (!resposta.headers.get('content-type')?.includes('application/json')) throw new Error();
      const envelope: unknown = await resposta.json();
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
  return {
    consultar: async (paciente, sinal) =>
      (await enviar('consultar', {}, paciente, undefined, sinal)) as RegistroDiario[],
    salvar: async (paciente, entrada, chaveIdempotencia = crypto.randomUUID()) =>
      (await enviar('salvar', entrada, paciente, chaveIdempotencia)) as RegistroDiario,
  };
}

/** Disponibilidade e áreas configuradas (FR-009). Devolve lista vazia quando a rota está
 * desligada ou a leitura falha: a tela mostra o campo livre, nunca uma lista inventada. */
export async function consultarDisponibilidadeDiario(sinal?: AbortSignal) {
  const indisponivel = { disponivel: false, areas: [], modelos: [] };
  try {
    const resposta = await buscarProtegido('/api/diario/disponibilidade', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: sinal
        ? AbortSignal.any([sinal, AbortSignal.timeout(10_000)])
        : AbortSignal.timeout(10_000),
    });
    if (!resposta.ok) return indisponivel;
    const respostaValidada = sucessoRespostaSchema(disponibilidadeDiarioSchema).safeParse(
      await resposta.json(),
    );
    return respostaValidada.success ? respostaValidada.data.dados : indisponivel;
  } catch {
    return indisponivel;
  }
}
