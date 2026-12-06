import { z } from 'zod';
import {
  projetarPacienteBasicoExperimental,
  projetarPacienteEdicaoExperimental,
} from '../../../packages/cadastro/src/projetar-paciente-experimental.ts';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  type CodigoErro,
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import { etapaCasoAtualSchema } from '../../../packages/contracts/src/etapas-caso.ts';
import { linhaTempoSchema } from '../../../packages/contracts/src/linha-tempo.ts';
import { respostaAnamnesePrivadaSchema } from '../../../packages/contracts/src/anamnese.ts';
import { respostaDocumentoPrivadaSchema } from '../../../packages/contracts/src/documento-caso.ts';
import { respostaDocumentoPacientePrivadaSchema } from '../../../packages/contracts/src/documento-paciente.ts';
import { sinalOperacionalSchema } from '../../../packages/contracts/src/pendencia.ts';
import { respostaPlanoPrivadaSchema } from '../../../packages/contracts/src/plano-cuidado.ts';
import { respostaTarefaPrivadaSchema } from '../../../packages/contracts/src/tarefa-cuidado.ts';
import type { AdaptadorCifra } from '../../../packages/contracts/src/rpc.ts';
import {
  blocosFichaSchema,
  blocosTelaFichaSchemas,
  consultaBlocosFichaSchema,
  type NomeBlocoSobDemanda,
  telaFichaSchema,
} from '../../../packages/contracts/src/tela-ficha.ts';
import { abrirAnamnese } from './anamnese-nativa.ts';
import { credencialAuthRejeitada, type criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import type { carregarCofreNativo } from './cofre-nativo.ts';
import { DOCUMENTO_REDE_CUIDADO } from './compor-documento-paciente-nativo.ts';
import { abrirDocumento } from './documento-caso-nativo.ts';
import { abrirDocumentoPaciente } from './documento-paciente-nativo.ts';
import { projetarRelatos, projetarRetrato } from './ficha-equipe-leitura.ts';
import type { PortaDrive } from './google-drive.ts';
import { abrirObjetivo } from './plano-cuidado-nativo.ts';
import { abrirTarefas } from './tarefa-cuidado-nativo.ts';

/** bff-ficha, fatia 1: a ficha do caso em um pedido por tela (`GET /api/telas/ficha/:id`) e os
 * blocos de baixo sob demanda (`.../blocos?nomes=`). A RPC `api.tela_ficha*` admite a sessão uma
 * vez, verifica o atestado, autoriza o caso e cada bloco e audita, numa transação; aqui só se
 * valida a entrada, decide os interruptores de serviço que as rotas por bloco decidem na Edge,
 * decifra cada bloco com a mesma projeção da rota dele e responde. Um bloco que não decifra vira
 * `erro` só nele. O compartilhamento dos documentos no Drive não atrasa a primeira dobra
 * (`carregando`): vem do pedido de blocos com `documentos`. */

type Contexto = ReturnType<typeof criarContextoAuthNativo>;
type Cofre = Awaited<ReturnType<typeof carregarCofreNativo>>;
type Decifrador = Pick<AdaptadorCifra, 'decifrar'>;
type ConsultarCompartilhamento = NonNullable<PortaDrive['consultarCompartilhamento']>;

/** Blocos cujo interruptor de serviço as rotas por bloco decidem na Edge. */
export const interruptoresDaTela = {
  retrato: ['retrato', 'relatos'],
  pendencias: ['pendencias'],
  linha_tempo: ['linha_tempo'],
  documentos: ['documentos'],
  situacao: ['situacao'],
  // O andamento lê o plano: com o plano desligado, ele também fica de fora.
  plano: ['plano', 'andamento'],
  rede: ['rede'],
  tarefas: ['tarefas'],
  anamnese: ['anamnese'],
} as const;
export type ServicoDaTela = keyof typeof interruptoresDaTela;

export type PortasTelaFicha = {
  contexto: Contexto;
  carregarCofre: () => Promise<Cofre>;
  keyIdAtestado: string;
  /** Mesma decisão da rota do bloco (catálogo, com o ambiente como padrão). */
  servicoAtivo: (servico: ServicoDaTela) => Promise<boolean>;
  /** Porta do Drive só para a conferência sob demanda; ausente, o compartilhamento fica
   * `indisponivel`, como na rota de documentos sem Drive. */
  drive?: () => Promise<ConsultarCompartilhamento | undefined>;
};

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const caminho = /^\/api\/telas\/ficha\/([0-9a-fA-F-]{36})(\/blocos)?$/;
const erroRpc = z
  .object({
    erro: z
      .object({
        codigo: z.enum(['nao_autenticado', 'sem_permissao', 'entrada_invalida', 'indisponivel']),
      })
      .strict(),
  })
  .strict();
const estadoSemDados = z
  .object({ estado: z.enum(['sem_permissao', 'indisponivel', 'erro']) })
  .strict();
const blocoRpc = z.union([
  estadoSemDados,
  z
    .object({
      estado: z.literal('ok'),
      dados: z.unknown(),
      pode_editar: z.literal(false).optional(),
    })
    .strict(),
]);
const respostaRpc = z
  .object({
    paciente_id: uuidSchema,
    perfil: z.enum(['administrador', 'profissional']),
    gere_caso: z.boolean(),
    cabecalho: z.unknown(),
    blocos: z.record(z.string(), blocoRpc),
  })
  .strict();

const objetivoAndamento = z
  .object({
    registro_id: uuidSchema,
    objetivo_id: uuidSchema,
    versao: z.number().int().positive(),
    conteudo: z.unknown(),
  })
  .strict();

type Projecao = (dados: unknown, id: string, cifra: Decifrador) => Promise<unknown>;

/** Os blocos chegam com a mesma projeção da RPC da rota de cada bloco; validá-los pelo mesmo
 * esquema privado da rota (que também normaliza nulos) mantém uma fonte só para o formato. */
const pedidoFicticio = '00000000-0000-4000-8000-000000000000';
function dadosDaRota<S extends z.ZodType>(
  esquema: S,
  dados: unknown,
  extra: Record<string, unknown> = {},
) {
  const resposta = esquema.parse({ ok: true, dados, request_id: pedidoFicticio, ...extra }) as {
    ok: boolean;
    dados?: unknown;
  };
  if (resposta.ok !== true) throw new Error();
  return resposta.dados as Extract<z.output<S>, { ok: true }> extends { dados: infer D }
    ? D
    : never;
}

function projecoes(
  consultar: ConsultarCompartilhamento | undefined,
  sobDemanda: boolean,
): Record<string, Projecao> {
  return {
    retrato: (dados, id, cifra) => projetarRetrato(dados, id, cifra),
    relatos: (dados, id, cifra) => projetarRelatos(dados, id, cifra),
    etapa: async (dados) => etapaCasoAtualSchema.parse(dados),
    pendencias: async (dados, id) => {
      const sinal = sinalOperacionalSchema.parse(dados);
      if (sinal.paciente_id.toLowerCase() !== id) throw new Error();
      return sinal;
    },
    linha_tempo: async (dados, id) => {
      const pagina = linhaTempoSchema.parse(dados);
      if (pagina.paciente_id.toLowerCase() !== id) throw new Error();
      return pagina;
    },
    andamento: async (dados, id, cifra) => {
      // Só o estado de cada objetivo importa aqui; a visibilidade não é projetada.
      const { itens } = z
        .object({ itens: z.array(objetivoAndamento) })
        .strict()
        .parse(dados);
      const abertos = await Promise.all(
        itens.map((item) =>
          abrirObjetivo(
            id,
            { ...item, paciente_id: id, visibilidade: 'interna', aprovacoes: [] } as Parameters<
              typeof abrirObjetivo
            >[1],
            cifra,
          ),
        ),
      );
      const total = abertos.length;
      const concluidos = abertos.filter((item) => item.objetivo.estado === 'atingido').length;
      return { andamento: total ? { concluidos, total } : null };
    },
    documentos: async (dados, id, cifra) => {
      const { documentos } = dadosDaRota(respostaDocumentoPrivadaSchema, dados, {
        repeticao: false,
      });
      // Com o Drive, um documento por vez, como a rota (sem rajada contra o Google).
      const abertos = [];
      for (const item of documentos) abertos.push(await abrirDocumento(id, item, cifra, consultar));
      return sobDemanda
        ? abertos
        : abertos.map((documento) => ({ ...documento, compartilhamento: 'carregando' }));
    },
    situacao: (dados, _id, cifra) => projetarPacienteEdicaoExperimental(dados, cifra),
    plano: async (dados, id, cifra) => {
      const pagina = dadosDaRota(respostaPlanoPrivadaSchema, dados);
      if (!('itens' in pagina)) throw new Error();
      const itens = await Promise.all(pagina.itens.map((item) => abrirObjetivo(id, item, cifra)));
      return { itens, mais: pagina.proximo_cursor !== null };
    },
    rede: async (dados, id, cifra) => {
      const registro = dadosDaRota(respostaDocumentoPacientePrivadaSchema, dados, {
        repeticao: false,
      });
      return registro ? abrirDocumentoPaciente(DOCUMENTO_REDE_CUIDADO, id, registro, cifra) : null;
    },
    tarefas: async (dados, id, cifra) => {
      const registros = dadosDaRota(respostaTarefaPrivadaSchema, dados);
      if (!Array.isArray(registros)) throw new Error();
      return abrirTarefas(id, registros, cifra);
    },
    anamnese: async (dados, id, cifra) => {
      const registro = dadosDaRota(respostaAnamnesePrivadaSchema, dados, { repeticao: false });
      return registro ? abrirAnamnese(id, registro, cifra) : null;
    },
  };
}

export async function atenderTelaFicha(
  request: Request,
  portas: PortasTelaFicha,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const tempos: [string, number][] = [];
  const medir = async <T>(etapa: string, fazer: () => Promise<T>) => {
    const inicio = performance.now();
    try {
      return await fazer();
    } finally {
      tempos.push([etapa, performance.now() - inicio]);
    }
  };
  const comTempos = () => ({
    ...headers,
    'Server-Timing': tempos.map(([etapa, ms]) => `${etapa};dur=${ms.toFixed(1)}`).join(', '),
  });
  const erro = (codigo: CodigoErro) =>
    Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status: statusErroHttp[codigo],
      headers: comTempos(),
    });

  const url = new URL(request.url);
  const casado = caminho.exec(url.pathname);
  if (!casado || request.method !== 'GET') return erro('nao_encontrado');
  const paciente = uuidSchema.safeParse(casado[1]);
  if (!paciente.success) return erro('entrada_invalida');
  const pacienteId = paciente.data.toLowerCase();
  const sobDemanda = casado[2] !== undefined;
  const parametros = [...url.searchParams];
  let nomes: NomeBlocoSobDemanda[] | undefined;
  if (sobDemanda) {
    const consulta = consultaBlocosFichaSchema.safeParse(Object.fromEntries(parametros));
    if (!consulta.success || parametros.length !== 1) return erro('entrada_invalida');
    nomes = consulta.data.nomes;
  } else if (parametros.length) return erro('entrada_invalida');
  const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (!sessao.success) return erro('nao_autenticado');
  const sessaoId = sessao.data.toLowerCase();
  const { contexto } = portas;
  const { signal } = request;

  try {
    const usuario = await medir('auth', () => contexto.cliente.auth.getUser());
    signal.throwIfAborted();
    if (contexto.cookiesAlterados) return erro('nao_autenticado');
    if (usuario.error)
      return erro(
        credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
      );
    if (!usuario.data.user) return erro('nao_autenticado');

    const servicos = Object.keys(interruptoresDaTela) as ServicoDaTela[];
    const precisaDrive = nomes?.includes('documentos') && portas.drive;
    const [cofre, ativos, consultar] = await medir('cofre', () =>
      Promise.all([
        portas.carregarCofre(),
        Promise.all(servicos.map((servico) => portas.servicoAtivo(servico))),
        precisaDrive ? portas.drive?.().catch(() => undefined) : Promise.resolve(undefined),
      ]),
    );
    signal.throwIfAborted();
    // Com `ffcm.pacientes.ativo` desligado a ficha não abre pela lista; a primeira dobra (que
    // traz o nome) também não abre. Nos blocos, retrato e relatos ficam de fora.
    if (!sobDemanda && !ativos[servicos.indexOf('retrato')]) return erro('nao_encontrado');
    const listaDesligados = servicos
      .filter((_, indice) => !ativos[indice])
      .flatMap((servico) => interruptoresDaTela[servico]);
    const entrada = {
      paciente_id: pacienteId,
      request_id: requestId,
      ...(nomes ? { nomes } : {}),
      ...(listaDesligados.length ? { desligados: listaDesligados } : {}),
    };
    const operacao = sobDemanda ? 'api.tela_ficha_blocos' : 'api.tela_ficha';
    const agora = Date.now();
    const prova = await cofre.atestador.atestarEntrada(
      {
        key_id: portas.keyIdAtestado,
        emitido_em: new Date(agora).toISOString(),
        expira_em: new Date(agora + 30_000).toISOString(),
        request_id: requestId,
        usuario_id: usuario.data.user.id,
        session_id: sessaoId,
        operacao,
      },
      entrada,
    );
    signal.throwIfAborted();
    const resultado = await medir('banco', async () =>
      contexto.cliente
        .schema('api')
        .rpc(sobDemanda ? 'tela_ficha_blocos' : 'tela_ficha', {
          p_sessao_id: sessaoId,
          p_request_id: requestId,
          p_comando: {
            entrada: { ...entrada, atestado: prova.atestado },
            entrada_canonica: prova.entradaCanonica,
            dados_canonicos: prova.dadosCanonicos,
          },
        })
        .abortSignal(signal),
    );
    if (contexto.cookiesAlterados || resultado.status === 401) return erro('nao_autenticado');
    signal.throwIfAborted();
    if (resultado.error) return erro('servico_indisponivel');
    const negativa = erroRpc.safeParse(resultado.data);
    if (negativa.success)
      return erro(
        negativa.data.erro.codigo === 'indisponivel' ? 'nao_encontrado' : negativa.data.erro.codigo,
      );
    const rpc = respostaRpc.parse(resultado.data);
    if (rpc.paciente_id.toLowerCase() !== pacienteId) return erro('servico_indisponivel');

    const projetar = projecoes(consultar, sobDemanda);
    const blocos = await medir('decifra', async () =>
      Object.fromEntries(
        await Promise.all(
          Object.entries(rpc.blocos).map(async ([nome, bloco]) => {
            if (bloco.estado !== 'ok') return [nome, bloco] as const;
            try {
              const projecao = projetar[nome];
              if (!projecao) throw new Error();
              const dados = await projecao(bloco.dados, pacienteId, cofre.cifra);
              const esquema = blocosTelaFichaSchemas[nome as keyof typeof blocosTelaFichaSchemas];
              // O esquema público de cada bloco também é conferido aqui: falhar nele é `erro`
              // só neste bloco, não 503 na tela inteira.
              const publico = esquema.parse({
                estado: 'ok',
                dados,
                ...(bloco.pode_editar === false ? { pode_editar: false } : {}),
              });
              return [nome, publico] as const;
            } catch {
              return [nome, { estado: 'erro' }] as const;
            }
          }),
        ),
      ),
    );
    signal.throwIfAborted();
    if (sobDemanda) {
      const corpo = blocosFichaSchema.parse({ versao: 1, paciente_id: pacienteId, blocos });
      return Response.json({ dados: corpo, request_id: requestId }, { headers: comTempos() });
    }
    const cabecalhoRpc = z
      .object({
        nome: z.unknown(),
        nome_preferencia: z.unknown(),
        versao: z.unknown(),
        situacao: z.unknown(),
      })
      .strict()
      .parse(rpc.cabecalho);
    const { nome, nome_preferencia } = await projetarPacienteBasicoExperimental(
      {
        paciente_id: pacienteId,
        nome: cabecalhoRpc.nome,
        nome_preferencia: cabecalhoRpc.nome_preferencia,
        versao: cabecalhoRpc.versao,
      },
      cofre.cifra,
    );
    const corpo = telaFichaSchema.parse({
      versao: 1,
      paciente_id: pacienteId,
      perfil: rpc.perfil,
      gere_caso: rpc.gere_caso,
      cabecalho: {
        nome,
        nome_preferencia,
        ...(rpc.perfil === 'administrador' ? { situacao: cabecalhoRpc.situacao ?? null } : {}),
      },
      blocos,
      sob_demanda: [
        'plano',
        'rede',
        'anamnese',
        'relatos',
        'documentos',
        ...(rpc.perfil === 'profissional' ? ['tarefas'] : []),
      ],
    });
    return Response.json({ dados: corpo, request_id: requestId }, { headers: comTempos() });
  } catch {
    return erro('servico_indisponivel');
  }
}
