import type {
  ApuracaoRepasse,
  CatalogoFinanceiro,
  ConcessaoFinanceira,
  ContaConvertida,
  ConsultarApuracao,
  Despesa,
  DespesaVersao,
  EnvioComprovante,
  GravarConcessaoFinanceira,
  RegistrarDespesa,
  RegistrarValorAcordado,
  ValorAcordado,
} from '../packages/contracts/src/financeiro.ts';
import { cabecalhoHistoricoProfissional } from '../packages/contracts/src/financeiro.ts';
import {
  caminhoNotasFiscais,
  consultaNotasFiscaisSchema,
  notaRegistradaSchema,
  notasFiscaisSchema,
  registrarNotaFiscalSchema,
  type ConsultaNotasFiscais,
  type NotaFiscal,
  type RegistrarNotaFiscal,
} from '../packages/contracts/src/financeiro-notas-fiscais.ts';
import { financeiroHttp } from '../packages/contracts/src/financeiro-http.ts';
import type {
  AvulsoSugerido,
  CobrancaVersao,
  ContratoFamiliaVersao,
  ExtratoReceita,
  ReceitaCaso,
  RecebimentoVersao,
  RegistrarCobranca,
  RegistrarContratoFamilia,
  RegistrarRecebimento,
  RetificarCobranca,
  RetificarContratoFamilia,
  RetificarRecebimento,
} from '../packages/contracts/src/financeiro-receita.ts';
import {
  chaveIdempotenciaSchema,
  erroRespostaSchema,
  sucessoRespostaSchema,
  uuidSchema,
} from '../packages/contracts/src/comum.ts';
import { statusErroHttp } from '../packages/contracts/src/erros.ts';
import { buscarProtegido, FalhaApi } from './api.ts';

type Identidade = { usuario_id: string; session_id: string };

export type ServicoFinanceiro = {
  /** Identidade do serviço: chave da retomada de filtros da tela (redesign 3.4). */
  identidade?: Identidade;
  consultarAudiencia(): Promise<boolean>;
  listarConcessoes(): Promise<ConcessaoFinanceira[]>;
  gravarConcessao(entrada: GravarConcessaoFinanceira, chave: string): Promise<ConcessaoFinanceira>;
  /** Fatia 7: conta profissional marcada passa a ser conta do Financeiro (Administrador). */
  converterConta(
    concessaoId: string,
    versaoEsperada: number,
    chave: string,
  ): Promise<ContaConvertida>;
  /** Fatia 7: equipe e casos por nome, para as listas de escolha. */
  consultarCatalogo(): Promise<CatalogoFinanceiro>;
  listarValores(profissionalId: string): Promise<ValorAcordado[]>;
  registrarValor(entrada: RegistrarValorAcordado, chave: string): Promise<ValorAcordado>;
  listarDespesas(pacienteId: string): Promise<DespesaVersao[]>;
  registrarDespesa(entrada: RegistrarDespesa, chave: string): Promise<Despesa>;
  enviarComprovante(
    pacienteId: string,
    despesaId: string,
    envio: EnvioComprovante,
    chave: string,
  ): Promise<void>;
  baixarComprovante(pacienteId: string, despesaId: string): Promise<Blob>;
  consultarApuracao(entrada: ConsultarApuracao): Promise<ApuracaoRepasse>;
  /** J12a: contrato, cobranças e recebimentos da família. Ausente, a tela não mostra as abas. */
  receita?: ServicoReceita;
  notasFiscais?: ServicoNotasFiscais;
};

export type ServicoNotasFiscais = {
  listar(consulta: ConsultaNotasFiscais): Promise<NotaFiscal[]>;
  registrar(entrada: RegistrarNotaFiscal, chave: string): Promise<{ id: string }>;
  baixar(notaId: string): Promise<Blob>;
};

export type ServicoReceita = {
  consultarExtrato(competencia: string): Promise<ExtratoReceita>;
  consultarCaso(pacienteId: string): Promise<ReceitaCaso>;
  sugerirAvulsos(pacienteId: string, competencia: string): Promise<AvulsoSugerido[]>;
  registrarContrato(
    entrada: RegistrarContratoFamilia,
    chave: string,
  ): Promise<ContratoFamiliaVersao>;
  retificarContrato(
    entrada: RetificarContratoFamilia,
    chave: string,
  ): Promise<ContratoFamiliaVersao>;
  registrarCobranca(entrada: RegistrarCobranca, chave: string): Promise<CobrancaVersao>;
  retificarCobranca(entrada: RetificarCobranca, chave: string): Promise<CobrancaVersao>;
  registrarRecebimento(entrada: RegistrarRecebimento, chave: string): Promise<RecebimentoVersao>;
  retificarRecebimento(entrada: RetificarRecebimento, chave: string): Promise<RecebimentoVersao>;
};

/** Nome do objeto do comprovante. Precisa coincidir com o que o servidor exige; o servidor
 * recusa qualquer outro, então isto é conveniência da tela, não autorização. */
export function nomeComprovante(despesaId: string): string {
  return `${despesaId.toLowerCase()}/comprovante`;
}

/** Serviço isolado do financeiro do cuidado (FR-068, FR-069, FR-070). Sessão, audiência
 * financeira e atestado continuam sendo verificados no servidor e no banco: esconder botão
 * não autoriza nada, e toda chamada daqui pode voltar `sem_permissao`. */
export function criarServicoFinanceiroHttp(
  identidadeAtual: () => Identidade | null,
  opcoes: { receita?: boolean } = {},
): ServicoFinanceiro {
  const identidade = identidadeAtual();
  if (!identidade) throw new FalhaApi('nao_autenticado', 401);

  const cabecalhos = (metodo: string, chave?: string) => {
    const atual = identidadeAtual();
    if (
      !atual ||
      atual.usuario_id !== identidade.usuario_id ||
      atual.session_id !== identidade.session_id
    )
      throw new FalhaApi('nao_autenticado', 401);
    const headers = new Headers({ 'x-sessao': atual.session_id });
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
    if (chave) headers.set('x-chave-idempotencia', chaveIdempotenciaSchema.parse(chave));
    if (metodo !== 'GET') headers.set('Content-Type', 'application/json');
    return headers;
  };

  const conferirIdentidade = (metodo: string) => {
    const depois = identidadeAtual();
    if (
      !depois ||
      depois.usuario_id !== identidade.usuario_id ||
      depois.session_id !== identidade.session_id
    )
      throw new FalhaApi('nao_autenticado', metodo === 'GET' ? 401 : 0, true);
  };

  const pedir = async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
    chave?: string,
    aceitar = 'application/json',
  ) => {
    const headers = cabecalhos(metodo, chave);
    headers.set('Accept', aceitar);
    if (caminho === financeiroHttp.consultarCatalogo.caminho) {
      headers.set(cabecalhoHistoricoProfissional, '1');
    }
    // `URL` absoluta na mesma origem, como em `api.ts`: o alvo fica explícito e não depende
    // de resolução relativa.
    const resposta = await buscarProtegido(new URL(caminho, window.location.origin), {
      method: metodo,
      headers,
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(30_000),
    });
    if (metodo !== 'GET' && resposta.status === 202) throw new Error();
    return resposta;
  };

  const enviar = async <T>(
    rota: { metodo: string; caminho: string; saida: { parse(valor: unknown): T } },
    caminho: string,
    corpo?: unknown,
    chave?: string,
  ): Promise<T> => {
    try {
      const resposta = await pedir(rota.metodo, caminho, corpo, chave);
      if (!resposta.headers.get('content-type')?.includes('application/json')) throw new Error();
      const envelope: unknown = await resposta.json();
      conferirIdentidade(rota.metodo);
      if (!resposta.ok) {
        const erro = erroRespostaSchema.safeParse(envelope);
        if (
          !erro.success ||
          (rota.metodo !== 'GET' && statusErroHttp[erro.data.erro.codigo] !== resposta.status)
        )
          throw new Error();
        throw new FalhaApi(erro.data.erro.codigo, resposta.status);
      }
      return sucessoRespostaSchema(rota.saida as never).parse(envelope).dados as T;
    } catch (erro) {
      if (erro instanceof FalhaApi) throw erro;
      throw new FalhaApi('servico_indisponivel');
    }
  };

  const baixarArquivo = async (caminho: string) => {
    // Bytes a cada leitura, sem URL guardada em lugar nenhum: a resposta é consumida como
    // Blob e descartada pela tela assim que o download termina.
    try {
      const resposta = await pedir(
        'GET',
        caminho,
        undefined,
        undefined,
        'application/octet-stream',
      );
      conferirIdentidade('GET');
      if (!resposta.ok) {
        const envelope: unknown = await resposta.json().catch(() => null);
        const erro = erroRespostaSchema.safeParse(envelope);
        throw new FalhaApi(
          erro.success ? erro.data.erro.codigo : 'servico_indisponivel',
          resposta.status,
        );
      }
      const arquivo = await resposta.blob();
      conferirIdentidade('GET');
      return arquivo;
    } catch (erro) {
      if (erro instanceof FalhaApi) throw erro;
      throw new FalhaApi('servico_indisponivel');
    }
  };

  const caminhoDespesas = (pacienteId: string) =>
    `/api/financeiro/casos/${encodeURIComponent(uuidSchema.parse(pacienteId))}/despesas`;
  const caminhoComprovante = (pacienteId: string, despesaId: string) =>
    `${caminhoDespesas(pacienteId)}/${encodeURIComponent(uuidSchema.parse(despesaId))}/comprovante`;

  const receita: ServicoReceita = {
    consultarExtrato: async (competencia) => {
      const consulta = financeiroHttp.consultarExtratoReceita.entrada.parse({ competencia });
      return enviar(
        financeiroHttp.consultarExtratoReceita,
        `${financeiroHttp.consultarExtratoReceita.caminho}?${new URLSearchParams(consulta).toString()}`,
      );
    },
    consultarCaso: async (pacienteId) =>
      enviar(
        financeiroHttp.consultarReceitaCaso,
        `/api/financeiro/casos/${encodeURIComponent(uuidSchema.parse(pacienteId))}/receita`,
      ),
    sugerirAvulsos: async (pacienteId, competencia) => {
      const consulta = financeiroHttp.sugerirAvulsos.entrada.parse({ competencia });
      return enviar(
        financeiroHttp.sugerirAvulsos,
        `/api/financeiro/casos/${encodeURIComponent(uuidSchema.parse(pacienteId))}/avulsos-sugeridos?${new URLSearchParams(consulta).toString()}`,
      );
    },
    registrarContrato: async (entrada, chave) =>
      enviar(
        financeiroHttp.registrarContratoFamilia,
        financeiroHttp.registrarContratoFamilia.caminho,
        financeiroHttp.registrarContratoFamilia.entrada.parse(entrada),
        chave,
      ),
    retificarContrato: async (entrada, chave) => {
      const corpo = financeiroHttp.retificarContratoFamilia.entrada.parse(entrada);
      return enviar(
        financeiroHttp.retificarContratoFamilia,
        `/api/financeiro/contratos/${encodeURIComponent(corpo.contrato_id)}/retificacoes`,
        corpo,
        chave,
      );
    },
    registrarCobranca: async (entrada, chave) =>
      enviar(
        financeiroHttp.registrarCobranca,
        financeiroHttp.registrarCobranca.caminho,
        financeiroHttp.registrarCobranca.entrada.parse(entrada),
        chave,
      ),
    retificarCobranca: async (entrada, chave) => {
      const corpo = financeiroHttp.retificarCobranca.entrada.parse(entrada);
      return enviar(
        financeiroHttp.retificarCobranca,
        `/api/financeiro/cobrancas/${encodeURIComponent(corpo.cobranca_id)}/retificacoes`,
        corpo,
        chave,
      );
    },
    registrarRecebimento: async (entrada, chave) =>
      enviar(
        financeiroHttp.registrarRecebimento,
        financeiroHttp.registrarRecebimento.caminho,
        financeiroHttp.registrarRecebimento.entrada.parse(entrada),
        chave,
      ),
    retificarRecebimento: async (entrada, chave) => {
      const corpo = financeiroHttp.retificarRecebimento.entrada.parse(entrada);
      return enviar(
        financeiroHttp.retificarRecebimento,
        `/api/financeiro/recebimentos/${encodeURIComponent(corpo.recebimento_id)}/retificacoes`,
        corpo,
        chave,
      );
    },
  };

  return {
    identidade,
    consultarAudiencia: async () => {
      const dados = await enviar(
        financeiroHttp.consultarAudiencia,
        financeiroHttp.consultarAudiencia.caminho,
      );
      return dados.permitida;
    },
    // Administração da audiência financeira (FR-068). Esconder a área não autoriza nada: as
    // duas chamadas abaixo podem voltar `sem_permissao` do banco a quem não é Administrador.
    listarConcessoes: async () =>
      // M1b: pede o nome cadastrado junto com o e-mail.
      enviar(
        financeiroHttp.listarConcessoes,
        `${financeiroHttp.listarConcessoes.caminho}?com_nome=1`,
      ),
    gravarConcessao: async (entrada, chave) =>
      enviar(
        financeiroHttp.gravarConcessao,
        financeiroHttp.gravarConcessao.caminho,
        financeiroHttp.gravarConcessao.entrada.parse(entrada),
        chave,
      ),
    converterConta: async (concessaoId, versaoEsperada, chave) =>
      enviar(
        financeiroHttp.converterConta,
        `/api/financeiro/concessoes/${encodeURIComponent(uuidSchema.parse(concessaoId))}/conversao`,
        financeiroHttp.converterConta.entrada.parse({ versao_esperada: versaoEsperada }),
        chave,
      ),
    consultarCatalogo: async () =>
      enviar(financeiroHttp.consultarCatalogo, financeiroHttp.consultarCatalogo.caminho),
    listarValores: async (profissionalId) =>
      enviar(
        financeiroHttp.consultarValoresAcordados,
        `/api/financeiro/profissionais/${encodeURIComponent(uuidSchema.parse(profissionalId))}/valores-acordados`,
      ),
    registrarValor: async (entrada, chave) =>
      enviar(
        financeiroHttp.registrarValorAcordado,
        financeiroHttp.registrarValorAcordado.caminho,
        financeiroHttp.registrarValorAcordado.entrada.parse(entrada),
        chave,
      ),
    listarDespesas: async (pacienteId) =>
      enviar(financeiroHttp.consultarDespesas, caminhoDespesas(pacienteId)),
    registrarDespesa: async (entrada, chave) =>
      enviar(
        financeiroHttp.registrarDespesa,
        financeiroHttp.registrarDespesa.caminho,
        financeiroHttp.registrarDespesa.entrada.parse(entrada),
        chave,
      ),
    enviarComprovante: async (pacienteId, despesaId, envio, chave) => {
      await enviar(
        financeiroHttp.enviarComprovante,
        caminhoComprovante(pacienteId, despesaId),
        financeiroHttp.enviarComprovante.entrada.parse(envio),
        chave,
      );
    },
    baixarComprovante: (pacienteId, despesaId) =>
      baixarArquivo(caminhoComprovante(pacienteId, despesaId)),
    ...(opcoes.receita
      ? {
          receita,
          notasFiscais: {
            listar: (consulta: ConsultaNotasFiscais) => {
              const parametros = new URLSearchParams(consultaNotasFiscaisSchema.parse(consulta));
              return enviar(
                { metodo: 'GET', caminho: caminhoNotasFiscais, saida: notasFiscaisSchema },
                `${caminhoNotasFiscais}?${parametros}`,
              );
            },
            registrar: (entrada: RegistrarNotaFiscal, chave: string) =>
              enviar(
                { metodo: 'POST', caminho: caminhoNotasFiscais, saida: notaRegistradaSchema },
                caminhoNotasFiscais,
                registrarNotaFiscalSchema.parse(entrada),
                chave,
              ),
            baixar: (notaId: string) =>
              baixarArquivo(
                `${caminhoNotasFiscais}/${encodeURIComponent(uuidSchema.parse(notaId))}/anexo`,
              ),
          },
        }
      : {}),
    consultarApuracao: async (entrada) => {
      const consulta = financeiroHttp.consultarApuracao.entrada.parse(entrada);
      const parametros = new URLSearchParams({
        profissional_usuario_id: consulta.profissional_usuario_id,
        periodo_inicio: consulta.periodo_inicio,
        periodo_fim: consulta.periodo_fim,
      });
      return enviar(
        financeiroHttp.consultarApuracao,
        `${financeiroHttp.consultarApuracao.caminho}?${parametros.toString()}`,
      );
    },
  };
}
