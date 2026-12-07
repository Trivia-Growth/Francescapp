import { z } from 'zod';
import { processarCarteiraExperimental } from '../../../packages/cadastro/src/carteira-experimental.ts';
import { prepararCarteiraExperimental } from '../../../packages/cadastro/src/preparar-carteira-experimental.ts';
import { codigoErroSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  criarErroPublicoSemCampos,
  statusErroHttp,
  type CodigoErro,
} from '../../../packages/contracts/src/erros.ts';
import {
  consultaListaCasosSchema,
  itemListaCasosSchema,
  paginaListaCasosSchema,
  type ItemListaCasos,
} from '../../../packages/contracts/src/lista-casos.ts';
import { resumoCarteiraSchema } from '../../../packages/contracts/src/cadastro.ts';
import { distribuicaoEtapasCasoSchema } from '../../../packages/contracts/src/etapas-caso.ts';
import {
  consultaTelaListaSchema,
  telaListaSchema,
  type TelaLista,
} from '../../../packages/contracts/src/tela-lista.ts';
import { conteudoPlanoSchema } from '../../../packages/contracts/src/plano-cuidado.ts';
import {
  campoCifradoSchema,
  resultadoAtestacaoSchema,
} from '../../../packages/contracts/src/rpc.ts';
import { conteudoTarefaSchema } from '../../../packages/contracts/src/tarefa-cuidado.ts';
import type { carregarCofreNativo } from './cofre-nativo.ts';

type Cofre = Awaited<ReturnType<typeof carregarCofreNativo>>;
type Identidade = { usuario_id: string; session_id: string; perfil: string };
type Consulta = z.output<typeof consultaListaCasosSchema>;
const operacao = 'api.enriquecer_lista_casos';
const loteBusca = 50;
const maximoLotes = 10;
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
const registroCifrado = z.strictObject({
  id: uuidSchema,
  raiz: uuidSchema,
  versao: z.number().int().positive(),
  conteudo: campoCifradoSchema,
});
const metadadosCasoSchema = z.strictObject({
  id: uuidSchema,
  codigo: itemListaCasosSchema.shape.codigo.unwrap().nullable(),
  responsavel: z
    .strictObject({
      id: uuidSchema,
      campo: z.enum(['nome', 'email']),
      conteudo: campoCifradoSchema,
    })
    .nullable(),
  ultimo_contato: itemListaCasosSchema.shape.ultimo_contato.unwrap(),
  agenda_eventos: z.array(z.string().min(1).max(1024)).max(50),
  agenda_requer_consulta: z.boolean(),
  agenda_indisponivel: z.boolean(),
  objetivos: z.array(registroCifrado).max(400),
  tarefas: z.array(registroCifrado).max(400),
});
const metadadosSchema = z.union([
  z.strictObject({ dados: z.array(metadadosCasoSchema).max(loteBusca), request_id: uuidSchema }),
  z.strictObject({ erro: z.strictObject({ codigo: codigoErroSchema }) }),
]);
const etapasSchema = z.strictObject({
  itens: z
    .array(
      z.strictObject({
        paciente_id: uuidSchema,
        etapa: itemListaCasosSchema.shape.etapa.unwrap(),
      }),
    )
    .max(20),
});
const agendaSchema = z.object({
  dados: z
    .array(
      z.object({
        id: z
          .string()
          .max(1024)
          .regex(/^[A-Za-z0-9_-]+$/),
        inicio: z.string(),
      }),
    )
    .max(1000),
});
const diaCivil = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
type MetadadosCaso = z.output<typeof metadadosCasoSchema>;

class FalhaLista extends Error {
  constructor(readonly codigo: CodigoErro) {
    super(codigo);
  }
}

function normalizar(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}

/** Corpo JSON de até 4 KB, sem consulta na URL (rota rica e tela). */
async function lerCorpoJson(request: Request): Promise<unknown> {
  const url = new URL(request.url);
  if (
    url.search ||
    url.hash ||
    request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json' ||
    !request.body
  )
    throw new FalhaLista('entrada_invalida');
  // O teto também vale para envios sem Content-Length.
  const leitor = request.body.getReader();
  const bytes = new Uint8Array(4096);
  let tamanho = 0;
  const cancelar = () => {
    void leitor.cancel().catch(() => {});
  };
  request.signal.addEventListener('abort', cancelar, { once: true });
  try {
    while (true) {
      const { done, value } = await leitor.read();
      if (request.signal.aborted) throw new FalhaLista('servico_indisponivel');
      if (done) break;
      if (tamanho + value.length > bytes.length) throw new FalhaLista('entrada_invalida');
      bytes.set(value, tamanho);
      tamanho += value.length;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, tamanho)));
  } catch (erro) {
    cancelar();
    throw erro instanceof FalhaLista ? erro : new FalhaLista('entrada_invalida');
  } finally {
    request.signal.removeEventListener('abort', cancelar);
  }
}

async function lerConsulta(request: Request): Promise<Consulta> {
  const corpo = await lerCorpoJson(request);
  const consulta = consultaListaCasosSchema.safeParse(corpo);
  if (!consulta.success) throw new FalhaLista('entrada_invalida');
  return consulta.data;
}

async function nomeResponsavel(responsavel: MetadadosCaso['responsavel'], cifra: Cofre['cifra']) {
  if (responsavel === null) return null;
  const { id, campo, conteudo } = responsavel;
  if (campo === 'nome')
    return cifra.decifrar(conteudo, {
      tabela: 'identidade.acesso_gerenciado',
      registro_id: id,
      campo,
      formato: 1,
    });
  const email = await cifra.decifrar(conteudo, {
    tabela: 'identidade.concessao_equipe',
    registro_id: id,
    campo,
    formato: 1,
  });
  const local = email.split('@')[0] ?? '';
  return (
    local
      .split(/[._+-]+/)
      .filter(Boolean)
      .map((parte) => parte.charAt(0).toLocaleUpperCase('pt-BR') + parte.slice(1))
      .join(' ') || null
  );
}

async function lerAgendaSemBloquear(
  ler: NonNullable<Parameters<typeof consultarListaCasos>[1]['lerAgenda']>,
  agora: Date,
  signal: AbortSignal,
): Promise<Map<string, string> | null> {
  const sinal = AbortSignal.any([signal, AbortSignal.timeout(2000)]);
  const fim = new Date(agora.getTime() + 30 * 24 * 60 * 60 * 1000);
  if (sinal.aborted) return null;
  let cancelar!: () => void;
  try {
    const resultado = await Promise.race([
      ler(agora.toISOString(), fim.toISOString(), sinal).catch(() => null),
      new Promise<null>((resolver) => {
        cancelar = () => resolver(null);
        sinal.addEventListener('abort', cancelar, { once: true });
      }),
    ]);
    const agenda = agendaSchema.safeParse(resultado);
    if (!agenda.success || sinal.aborted) return null;
    const compromissos = new Map<string, string>();
    for (const evento of agenda.data.dados) {
      // Datas de dia inteiro são datas civis, enquanto instantes têm fuso explícito.
      const diaInteiro = z.iso.date().safeParse(evento.inicio);
      if (diaInteiro.success) {
        if (diaInteiro.data >= diaCivil.format(agora) && diaInteiro.data <= diaCivil.format(fim))
          compromissos.set(evento.id, diaInteiro.data);
        continue;
      }
      const instante = z.iso.datetime({ offset: true }).safeParse(evento.inicio);
      if (
        instante.success &&
        Date.parse(instante.data) >= agora.getTime() &&
        Date.parse(instante.data) <= fim.getTime()
      )
        compromissos.set(evento.id, diaCivil.format(new Date(instante.data)));
    }
    return compromissos;
  } finally {
    if (cancelar) sinal.removeEventListener('abort', cancelar);
  }
}

async function projetarAcao(
  caso: MetadadosCaso,
  hoje: string,
  cifra: Cofre['cifra'],
  sinal: AbortSignal,
): Promise<Pick<ItemListaCasos, 'prazo' | 'proxima_acao'>> {
  let prazo: string | null = null;
  for (const registro of caso.objetivos) {
    if (sinal.aborted) throw new Error();
    const { objetivo } = conteudoPlanoSchema.parse(
      JSON.parse(
        await cifra.decifrar(registro.conteudo, {
          tabela: 'cadastro.objetivo_cuidado_versao',
          paciente_id: caso.id,
          objetivo_id: registro.raiz,
          registro_id: registro.id,
          versao: registro.versao,
          campo: 'conteudo',
          formato: 1,
        }),
      ),
    );
    if (
      objetivo.estado !== 'atingido' &&
      objetivo.estado !== 'encerrado' &&
      objetivo.dataRevisao >= hoje &&
      (prazo === null || objetivo.dataRevisao < prazo)
    )
      prazo = objetivo.dataRevisao;
  }
  let proxima: string | null = null;
  for (const registro of caso.tarefas) {
    if (sinal.aborted) throw new Error();
    const { tarefa } = conteudoTarefaSchema.parse(
      JSON.parse(
        await cifra.decifrar(registro.conteudo, {
          tabela: 'cadastro.tarefa_cuidado_versao',
          paciente_id: caso.id,
          tarefa_id: registro.raiz,
          registro_id: registro.id,
          versao: registro.versao,
          campo: 'conteudo',
          formato: 1,
        }),
      ),
    );
    if (
      (tarefa.estado === 'pendente' || tarefa.estado === 'em_andamento') &&
      tarefa.prazo >= hoje &&
      (proxima === null || tarefa.prazo < proxima)
    )
      proxima = tarefa.prazo;
  }
  return {
    prazo,
    proxima_acao:
      proxima !== null && (prazo === null || proxima <= prazo)
        ? { tipo: 'tarefa', data: proxima }
        : prazo === null
          ? null
          : { tipo: 'revisao_objetivo', data: prazo },
  };
}

/** Item da Lista a partir da página decifrada e dos metadados do enriquecimento (rota rica e
 * tela). `agenda` nula com consulta exigida deixa a próxima ação indisponível. */
async function projetarItens(
  selecionados: readonly ItemListaCasos[],
  detalhes: ReadonlyMap<string, MetadadosCaso>,
  agenda: ReadonlyMap<string, string> | null,
  opcoes: { administrador: boolean; cifra: Cofre['cifra']; sinal: AbortSignal; hoje: string },
): Promise<ItemListaCasos[]> {
  const { administrador, cifra, sinal, hoje } = opcoes;
  const itens: ItemListaCasos[] = [];
  for (const item of selecionados) {
    if (sinal.aborted) throw new FalhaLista('servico_indisponivel');
    const caso = detalhes.get(item.id);
    if (caso?.codigo == null) {
      itens.push(item);
      continue;
    }
    const acao = await projetarAcao(caso, hoje, cifra, sinal);
    const compromisso = caso.agenda_eventos
      .flatMap((id) => {
        const data = agenda?.get(id);
        return data === undefined ? [] : [data];
      })
      .sort()[0];
    if (compromisso !== undefined && (!acao.proxima_acao || compromisso < acao.proxima_acao.data))
      acao.proxima_acao = { tipo: 'compromisso', data: compromisso };
    const agendaIndisponivel =
      caso.agenda_indisponivel || (caso.agenda_requer_consulta && agenda === null);
    itens.push({
      ...item,
      codigo: caso.codigo,
      ...(administrador
        ? { responsavel_nome: await nomeResponsavel(caso.responsavel, cifra) }
        : {}),
      ultimo_contato: caso.ultimo_contato,
      ...acao,
      ...(agendaIndisponivel
        ? ({ proxima_acao: null, proxima_acao_estado: 'indisponivel' } as const)
        : {}),
    });
  }
  return itens;
}

/** Traduz a resposta do cliente RPC de Etapas para a lista. Falha técnica (prazo do banco,
 * 5xx do PostgREST) não pode virar "sem etapa": vira `servico_indisponivel`. O interruptor
 * desligado chega como `{ erro: { codigo: 'nao_encontrado' } }` em `data` e passa adiante. */
export function leituraEtapasDoRpc(
  resultado: Readonly<{ status: number; error: unknown; data: unknown }>,
  cookiesAlterados: boolean,
): unknown {
  if (resultado.status === 401 || cookiesAlterados) return { erro: { codigo: 'nao_autenticado' } };
  return resultado.error ? { erro: { codigo: 'servico_indisponivel' } } : resultado.data;
}

export async function consultarListaCasos(
  request: Request,
  portas: {
    identidade: Identidade;
    revalidar(): Promise<Identidade | null>;
    cofre: Cofre;
    metadados(requestId: string): {
      key_id: string;
      request_id: string;
      emitido_em: string;
      expira_em: string;
    };
    executarPagina(
      entrada: Awaited<ReturnType<typeof prepararCarteiraExperimental>>,
    ): Promise<unknown>;
    enriquecer(entrada: {
      p_transporte: {
        entrada: Record<string, unknown>;
        entrada_canonica: string;
        dados_canonicos: string;
      };
    }): Promise<unknown>;
    lerEtapas?(pacientes: string[], requestId: string): Promise<unknown>;
    lerAgenda?(inicio: string, fim: string, sinal: AbortSignal): Promise<unknown>;
  },
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const erro = (codigo: CodigoErro) => {
    const envelope = criarErroPublicoSemCampos(codigo, requestId);
    return Response.json(
      codigo === 'limite_excedido'
        ? { ...envelope, erro: { codigo, mensagem: 'Refine a busca para consultar menos casos.' } }
        : envelope,
      { status: statusErroHttp[codigo], headers },
    );
  };
  const { identidade, cofre, metadados } = portas;
  const vinculo = { usuarioId: identidade.usuario_id, sessaoId: identidade.session_id };
  const administrador = identidade.perfil === 'administrador';
  const pararSeCancelado = () => {
    if (request.signal.aborted) throw new FalhaLista('servico_indisponivel');
  };
  const enriquecer = async (pacientes: string[], detalhar: boolean, eventosFuturos?: string[]) => {
    pararSeCancelado();
    if (pacientes.length === 0) return new Map<string, MetadadosCaso>();
    const req = crypto.randomUUID();
    const entrada = {
      pacientes,
      detalhar,
      ...(eventosFuturos === undefined ? {} : { eventos_futuros: eventosFuturos }),
      request_id: req,
    };
    const prova = resultadoAtestacaoSchema.parse(
      await cofre.atestador.atestarEntrada(
        {
          ...metadados(req),
          usuario_id: vinculo.usuarioId,
          session_id: vinculo.sessaoId,
          operacao,
        },
        entrada,
      ),
    );
    pararSeCancelado();
    const resposta = metadadosSchema.parse(
      await portas.enriquecer({
        p_transporte: {
          entrada: { ...entrada, atestado: prova.atestado },
          entrada_canonica: prova.entradaCanonica,
          dados_canonicos: prova.dadosCanonicos,
        },
      }),
    );
    pararSeCancelado();
    if ('erro' in resposta) throw new FalhaLista(resposta.erro.codigo);
    if (
      resposta.request_id !== req ||
      resposta.dados.length !== pacientes.length ||
      resposta.dados.some(
        (item, indice) =>
          item.id !== pacientes[indice] || (!administrador && item.responsavel !== null),
      )
    )
      throw new Error();
    return new Map(resposta.dados.map((item) => [item.id, item]));
  };
  try {
    const consulta = await lerConsulta(request);
    const { motivo, ...filtros } = consulta.filtros ?? {};
    if (!administrador && (filtros.responsavel !== undefined || filtros.situacao !== undefined))
      return erro('sem_permissao');
    let cursor: string | undefined;
    if (consulta.cursor !== undefined) {
      try {
        cursor = await cofre.cursor.abrir(consulta.cursor, vinculo);
      } catch {
        return erro('entrada_invalida');
      }
    }
    const busca = consulta.busca === undefined ? undefined : normalizar(consulta.busca);
    if (busca === '') return erro('entrada_invalida');
    const varrer = busca !== undefined || motivo !== undefined;
    const limite = varrer ? loteBusca : consulta.limite;
    const selecionados: ItemListaCasos[] = [];
    let proximo: string | null = null;
    for (let lote = 0; lote < maximoLotes; lote += 1) {
      pararSeCancelado();
      const req = crypto.randomUUID();
      const entrada = await prepararCarteiraExperimental(
        {
          contexto: {
            ...metadados(req),
            usuario_id: vinculo.usuarioId,
            session_id: vinculo.sessaoId,
          },
          consulta: {
            limite,
            ...(cursor === undefined ? {} : { cursor }),
            ...(Object.keys(filtros).length ? { filtros } : {}),
          },
        },
        cofre.atestador,
      );
      pararSeCancelado();
      const pagina = await processarCarteiraExperimental(
        await portas.executarPagina(entrada),
        { requestId: req, limite, signal: request.signal, situacaoPermitida: administrador },
        cofre.cifra,
      );
      if (!pagina.ok) return erro(pagina.erro.codigo);
      const itens = pagina.dados.itens.filter(
        (item) => motivo === undefined || item.sinal?.estado === motivo,
      );
      const metadadosBusca =
        busca === undefined
          ? undefined
          : await enriquecer(
              itens.map(({ id }) => id),
              false,
            );
      for (const item of itens) {
        pararSeCancelado();
        const metadado = metadadosBusca?.get(item.id);
        if (busca !== undefined) {
          const nome = metadado?.responsavel
            ? await nomeResponsavel(metadado.responsavel, cofre.cifra)
            : null;
          if (
            ![item.nome, item.nome_preferencia, metadado?.codigo, nome].some(
              (texto) => texto && normalizar(texto).includes(busca),
            )
          )
            continue;
        }
        selecionados.push(item);
        if (selecionados.length > consulta.limite) break;
      }
      if (!varrer) {
        proximo = pagina.dados.proximo_cursor;
        break;
      }
      if (selecionados.length > consulta.limite) {
        selecionados.pop();
        proximo = selecionados.at(-1)?.id ?? null;
        break;
      }
      const seguinte = pagina.dados.proximo_cursor;
      if (seguinte === null) break;
      if (seguinte === cursor) throw new Error();
      cursor = seguinte;
      if (lote === maximoLotes - 1) throw new FalhaLista('limite_excedido');
    }
    const ids = selecionados.map(({ id }) => id);
    let detalhes = await enriquecer(ids, true);
    const agora = new Date();
    const hoje = diaCivil.format(agora);
    const agenda =
      portas.lerAgenda &&
      [...detalhes.values()].some(({ agenda_requer_consulta }) => agenda_requer_consulta)
        ? await lerAgendaSemBloquear(portas.lerAgenda, agora, request.signal)
        : null;
    // Intersecta só eventos futuros e revalida os vínculos após a janela de rede.
    if (agenda?.size) detalhes = await enriquecer(ids, true, [...agenda.keys()]);
    const itens = await projetarItens(selecionados, detalhes, agenda, {
      administrador,
      cifra: cofre.cifra,
      sinal: request.signal,
      hoje,
    });
    // A revalidação da sessão corre junto com Etapas, a última conferência de vínculo, em vez
    // de depois dela (diagnóstico de 05/12/2026: cada RPC em série custava segundos com a Nano
    // em swap). Etapas continua depois da projeção, na mesma fronteira de antes, e confere
    // sessão e vínculo no banco por conta própria. 5 → 4 RPCs em série.
    pararSeCancelado();
    const revalidacao = portas.revalidar().then(
      (valor) => ({ ok: true as const, valor }),
      (falha: unknown) => ({ ok: false as const, falha }),
    );
    if (portas.lerEtapas && itens.some((item) => item.codigo !== undefined)) {
      const leitura = await portas.lerEtapas(ids, crypto.randomUUID());
      const recusa = z.object({ erro: z.object({ codigo: codigoErroSchema }) }).safeParse(leitura);
      // Só `nao_encontrado` é o interruptor de Etapas desligado: a lista segue sem a coluna.
      // Qualquer outra recusa ou resposta ilegível (falha técnica, prazo do banco) vira erro em
      // vez de 200 com "Sem etapa definida" no lugar da etapa real.
      if (!(recusa.success && recusa.data.erro.codigo === 'nao_encontrado')) {
        if (recusa.success)
          return erro(
            recusa.data.erro.codigo === 'sem_permissao' ||
              recusa.data.erro.codigo === 'nao_autenticado'
              ? recusa.data.erro.codigo
              : 'servico_indisponivel',
          );
        const etapas = etapasSchema.safeParse(leitura);
        if (!etapas.success) return erro('servico_indisponivel');
        const porId = new Map(
          etapas.data.itens.map(({ paciente_id, etapa }) => [paciente_id, etapa]),
        );
        if (porId.size !== ids.length || ids.some((id) => !porId.has(id)))
          return erro('sem_permissao');
        for (const item of itens) item.etapa = porId.get(item.id);
      }
    }
    pararSeCancelado();
    const dados = paginaListaCasosSchema.parse({
      itens,
      proximo_cursor: proximo === null ? null : await cofre.cursor.emitir(proximo, vinculo),
    });
    const revalidada = await revalidacao;
    if (!revalidada.ok) throw revalidada.falha;
    const atual = revalidada.valor;
    pararSeCancelado();
    if (
      !atual ||
      atual.usuario_id !== vinculo.usuarioId ||
      atual.session_id !== vinculo.sessaoId ||
      atual.perfil !== identidade.perfil
    )
      return erro('nao_autenticado');
    return Response.json({ dados, request_id: requestId }, { headers });
  } catch (falha) {
    return erro(falha instanceof FalhaLista ? falha.codigo : 'servico_indisponivel');
  }
}

const blocoBanco = z.union([
  z.strictObject({ estado: z.literal('ok'), dados: z.unknown() }),
  z.strictObject({ estado: z.enum(['sem_permissao', 'indisponivel', 'erro']) }),
]);
const respostaTelaSchema = z.union([
  z.strictObject({
    versao: z.literal(1),
    perfil: z.enum(['administrador', 'profissional']),
    request_id: uuidSchema,
    pagina: blocoBanco,
    enriquecimento: blocoBanco,
    etapas: blocoBanco,
    resumo: blocoBanco,
    distribuicao_etapas: blocoBanco,
  }),
  z.strictObject({
    erro: z.strictObject({
      codigo: z.enum(['nao_autenticado', 'sem_permissao', 'entrada_invalida', 'indisponivel']),
    }),
  }),
]);
type BlocoSemDados = { estado: 'sem_permissao' | 'indisponivel' | 'erro' };

/** Lista de casos em um pedido (bff-lista): uma RPC (`api.tela_lista`) com página, enriquecimento,
 * etapas, resumo e distribuição na mesma transação; a projeção e a decifra são as da rota rica.
 * Busca, motivo, cursor e a interseção com a agenda Google ficam na rota rica. */
export async function consultarTelaLista(
  request: Request,
  portas: {
    /** Só o token foi conferido na Edge: o perfil vem da RPC, que admite a sessão. */
    identidade: { usuario_id: string; session_id: string };
    cofre: Cofre;
    metadados(requestId: string): {
      key_id: string;
      request_id: string;
      emitido_em: string;
      expira_em: string;
    };
    executarTela(argumentos: {
      p_sessao_id: string;
      p_request_id: string;
      p_comando: Record<string, unknown>;
    }): Promise<unknown>;
  },
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const erro = (codigo: CodigoErro) =>
    Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status: statusErroHttp[codigo],
      headers,
    });
  const { identidade, cofre, metadados } = portas;
  const vinculo = { usuarioId: identidade.usuario_id, sessaoId: identidade.session_id };
  try {
    const consulta = consultaTelaListaSchema.safeParse(await lerCorpoJson(request));
    if (!consulta.success) return erro('entrada_invalida');
    const { limite, filtros } = consulta.data;
    // Filtros da Administradora: o perfil só é conhecido na resposta; o banco recusa a página
    // para o Profissional (entrada inválida) e aqui a recusa vira 403, como na rota rica.
    const filtroDeAdministradora =
      filtros?.responsavel !== undefined || filtros?.situacao !== undefined;
    const entrada = { limite, ...(filtros ? { filtros } : {}), request_id: requestId };
    const prova = resultadoAtestacaoSchema.parse(
      await cofre.atestador.atestarEntrada(
        {
          ...metadados(requestId),
          usuario_id: vinculo.usuarioId,
          session_id: vinculo.sessaoId,
          operacao: 'api.tela_lista',
        },
        entrada,
      ),
    );
    const carteira = await prepararCarteiraExperimental(
      {
        contexto: {
          ...metadados(requestId),
          usuario_id: vinculo.usuarioId,
          session_id: vinculo.sessaoId,
        },
        consulta: { limite, ...(filtros && Object.keys(filtros).length ? { filtros } : {}) },
      },
      cofre.atestador,
    );
    if (request.signal.aborted) return erro('servico_indisponivel');
    const resposta = respostaTelaSchema.parse(
      await portas.executarTela({
        p_sessao_id: vinculo.sessaoId,
        p_request_id: requestId,
        p_comando: {
          entrada: { ...entrada, atestado: prova.atestado },
          entrada_canonica: prova.entradaCanonica,
          dados_canonicos: prova.dadosCanonicos,
          carteira: carteira.p_entrada,
        },
      }),
    );
    if ('erro' in resposta)
      return erro(
        resposta.erro.codigo === 'indisponivel'
          ? 'nao_encontrado'
          : resposta.erro.codigo === 'entrada_invalida' && filtroDeAdministradora
            ? 'sem_permissao'
            : resposta.erro.codigo,
      );
    if (resposta.request_id !== requestId) throw new Error();
    const administrador = resposta.perfil === 'administrador';

    let pagina: TelaLista['pagina'];
    let agenda: TelaLista['agenda'] = 'nao_requer';
    if (resposta.pagina.estado !== 'ok') pagina = resposta.pagina as BlocoSemDados;
    else {
      const decifrada = await processarCarteiraExperimental(
        { ok: true, dados: resposta.pagina.dados, request_id: requestId },
        { requestId, limite, signal: request.signal, situacaoPermitida: administrador },
        cofre.cifra,
      );
      if (!decifrada.ok) throw new Error();
      let itens: ItemListaCasos[] = decifrada.dados.itens as ItemListaCasos[];
      const ids = itens.map(({ id }) => id);
      // Recusa ou falha do enriquecimento e de Etapas tratadas como na rota rica: a recusa vira a
      // recusa do pedido; a falha, `servico_indisponivel`. Só Etapas desligado (ou não pedido,
      // sem caso clínico) segue sem a coluna.
      if (resposta.enriquecimento.estado === 'sem_permissao') return erro('sem_permissao');
      if (resposta.enriquecimento.estado === 'erro') throw new Error();
      if (resposta.etapas.estado === 'sem_permissao') return erro('sem_permissao');
      if (resposta.etapas.estado === 'erro') throw new Error();
      if (resposta.enriquecimento.estado === 'ok') {
        const metadadosLidos = z
          .array(metadadosCasoSchema)
          .max(loteBusca)
          .parse(resposta.enriquecimento.dados);
        if (
          metadadosLidos.length !== ids.length ||
          metadadosLidos.some(
            (item, i) => item.id !== ids[i] || (!administrador && item.responsavel !== null),
          )
        )
          throw new Error();
        const detalhes = new Map(metadadosLidos.map((item) => [item.id, item]));
        if (metadadosLidos.some(({ agenda_requer_consulta }) => agenda_requer_consulta))
          agenda = 'consultar';
        itens = await projetarItens(itens, detalhes, null, {
          administrador,
          cifra: cofre.cifra,
          sinal: request.signal,
          hoje: diaCivil.format(new Date()),
        });
      }
      if (resposta.etapas.estado === 'ok') {
        const etapas = etapasSchema.parse(resposta.etapas.dados);
        const porId = new Map(etapas.itens.map(({ paciente_id, etapa }) => [paciente_id, etapa]));
        if (porId.size !== ids.length || ids.some((id) => !porId.has(id))) throw new Error();
        for (const item of itens) item.etapa = porId.get(item.id);
      }
      const proximo = decifrada.dados.proximo_cursor;
      pagina = {
        estado: 'ok',
        dados: paginaListaCasosSchema.parse({
          itens,
          proximo_cursor: proximo === null ? null : await cofre.cursor.emitir(proximo, vinculo),
        }),
      };
    }
    const dados = telaListaSchema.parse({
      versao: 1,
      perfil: resposta.perfil,
      pagina,
      resumo:
        resposta.resumo.estado === 'ok'
          ? { estado: 'ok', dados: resumoCarteiraSchema.parse(resposta.resumo.dados) }
          : resposta.resumo,
      distribuicao_etapas:
        resposta.distribuicao_etapas.estado === 'ok'
          ? {
              estado: 'ok',
              dados: distribuicaoEtapasCasoSchema.parse(resposta.distribuicao_etapas.dados),
            }
          : resposta.distribuicao_etapas,
      agenda,
    });
    return Response.json({ dados, request_id: requestId }, { headers });
  } catch (falha) {
    return erro(falha instanceof FalhaLista ? falha.codigo : 'servico_indisponivel');
  }
}
