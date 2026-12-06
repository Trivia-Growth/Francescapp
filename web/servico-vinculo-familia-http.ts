import {
  erroRespostaSchema,
  sucessoRespostaSchema,
  uuidSchema,
} from '../packages/contracts/src/comum.ts';
import { statusErroHttp } from '../packages/contracts/src/erros.ts';
import {
  caminhosVinculoFamilia,
  listaVinculosFamiliaSchema,
  resultadoVinculoFamiliaSchema,
  type RevogarVinculoFamilia,
  type VincularFamilia,
  type VinculoFamilia,
} from '../packages/contracts/src/vinculo-familia.ts';
import { buscarProtegido, FalhaApi } from './api.ts';

type Identidade = { usuario_id: string; session_id: string };

export type ServicoVinculoFamilia = {
  listar(pacienteId: string): Promise<VinculoFamilia[]>;
  vincular(entrada: VincularFamilia): Promise<void>;
  revogar(entrada: RevogarVinculoFamilia): Promise<void>;
};

/** Serviço do Acesso da família (Orca 27). A autorização é do servidor; aqui só conferimos
 * que a identidade não trocou entre o começo e o fim da chamada (mesmo desenho do serviço das
 * pré-autorizações). */
export function criarServicoVinculoFamiliaHttp(
  identidadeAtual: () => Identidade | null,
): ServicoVinculoFamilia {
  const identidade = identidadeAtual();
  if (!identidade) throw new FalhaApi('nao_autenticado', 401);
  const mesma = (atual: Identidade | null) =>
    !!atual &&
    atual.usuario_id === identidade.usuario_id &&
    atual.session_id === identidade.session_id;
  const enviar = async (metodo: 'GET' | 'POST', caminho: string, corpo?: unknown) => {
    const atual = identidadeAtual();
    if (!mesma(atual) || !atual) throw new FalhaApi('nao_autenticado', 401);
    const headers = new Headers({ Accept: 'application/json', 'x-sessao': atual.session_id });
    let modo: string | null;
    let fluxo: string | null;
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
    headers.set('x-fluxo', fluxo);
    if (metodo === 'POST') headers.set('Content-Type', 'application/json');
    let resposta: Response;
    try {
      resposta = await buscarProtegido(caminho, {
        method: metodo,
        headers,
        ...(metodo === 'GET' ? {} : { body: JSON.stringify(corpo) }),
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(20_000),
      });
      if (!resposta.headers.get('content-type')?.includes('application/json')) throw new Error();
      const envelope: unknown = await resposta.json();
      if (!mesma(identidadeAtual()))
        throw new FalhaApi('nao_autenticado', metodo === 'GET' ? 401 : 0, true);
      if (!resposta.ok) {
        const erro = erroRespostaSchema.safeParse(envelope);
        if (!erro.success || statusErroHttp[erro.data.erro.codigo] !== resposta.status)
          throw new Error();
        throw new FalhaApi(erro.data.erro.codigo, resposta.status);
      }
      return envelope;
    } catch (erro) {
      if (erro instanceof FalhaApi) throw erro;
      throw new FalhaApi('falha_conexao');
    }
  };
  return {
    listar: async (pacienteId) => {
      const envelope = await enviar(
        'GET',
        `${caminhosVinculoFamilia.vinculos}?paciente_id=${encodeURIComponent(uuidSchema.parse(pacienteId))}`,
      );
      return sucessoRespostaSchema(listaVinculosFamiliaSchema).parse(envelope).dados.itens;
    },
    vincular: async (entrada) => {
      sucessoRespostaSchema(resultadoVinculoFamiliaSchema).parse(
        await enviar('POST', caminhosVinculoFamilia.vinculos, entrada),
      );
    },
    revogar: async (entrada) => {
      sucessoRespostaSchema(resultadoVinculoFamiliaSchema).parse(
        await enviar('POST', caminhosVinculoFamilia.revogacao, entrada),
      );
    },
  };
}
