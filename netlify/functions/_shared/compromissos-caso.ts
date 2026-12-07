import { z } from 'zod';
import { campoCifradoSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  alterarCompromissoCasoSchema,
  caminhosCompromissosCaso,
  compromissoFamiliaSchema,
  compromissosCasoSchema,
  confirmacaoCompromissoSchema,
  confirmacaoDecisaoSchema,
  confirmacaoPedidoSchema,
  criarCompromissoCasoSchema,
  decidirRemarcacaoSchema,
  filtrosCompromissosCasoSchema,
  itemCompromissoRpcSchema,
  modalidadeCompromissoSchema,
  nomeEquipeRpcSchema,
  pedirRemarcacaoSchema,
  remarcacoesCasoSchema,
  situacaoCompromissoSchema,
  tipoCompromissoSchema,
  type CompromissoFamilia,
} from '../../../packages/contracts/src/compromisso-caso.ts';
import {
  type CodigoErro,
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import { pacienteBasicoRpcSaidaSchema } from '../../../packages/contracts/src/rpc.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import { type Cifra, decifrarNomesEquipe, decifrarNomesPacientes } from './agenda-operacao.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';
import { lerJsonLimitado } from './ler-json-ate-8-kib.ts';
import { verificarTokenAcesso } from './auth-nativo/autenticacao-pedido.ts';

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const codigosRpc = z.enum([
  'nao_autenticado',
  'sem_permissao',
  'entrada_invalida',
  'nao_encontrado',
  'conflito',
  'conflito_versao',
  'conflito_idempotencia',
  'responsavel_invalido',
  'limite_excedido',
]);
const erroRpc = z
  .object({
    erro: z
      .object({ codigo: codigosRpc, versao_atual: z.number().int().positive().optional() })
      .strict(),
  })
  .strict();

const listaRpc = z
  .object({
    itens: z.array(itemCompromissoRpcSchema).max(500),
    casos: z
      .array(
        z
          .object({
            paciente_id: uuidSchema,
            gere: z.boolean(),
            equipe: z.array(uuidSchema).max(200),
          })
          .strict(),
      )
      .max(500),
    pacientes: z.array(pacienteBasicoRpcSaidaSchema).max(500),
    profissionais: z.array(nomeEquipeRpcSchema).max(1000),
  })
  .strict();

const remarcacoesRpc = z
  .object({
    itens: z
      .array(
        z
          .object({
            id: uuidSchema,
            compromisso_id: uuidSchema,
            paciente_id: uuidSchema,
            versao_compromisso: z.number().int().positive(),
            inicio: z.string(),
            fim: z.string(),
            tipo: tipoCompromissoSchema,
            sugestao_inicio: z.string().nullable(),
            motivo: campoCifradoSchema,
            criado_em: z.string(),
          })
          .strict(),
      )
      .max(100),
    expirados: z
      .array(
        z
          .object({
            id: uuidSchema,
            compromisso_id: uuidSchema,
            paciente_id: uuidSchema,
            inicio: z.string(),
            tipo: tipoCompromissoSchema,
            criado_em: z.string(),
            expirado_em: z.string(),
          })
          .strict(),
      )
      .max(50)
      // Banco anterior à migration 20261215450000: a Netlify nova pode sair antes dela.
      .default([]),
    pacientes: z.array(pacienteBasicoRpcSaidaSchema).max(150),
  })
  .strict();

const familiaRpc = z
  .object({
    itens: z
      .array(
        z
          .object({
            id: uuidSchema,
            versao: z.number().int().positive(),
            versao_id: uuidSchema,
            inicio: z.string(),
            fim: z.string(),
            tipo: tipoCompromissoSchema,
            modalidade: modalidadeCompromissoSchema,
            local: campoCifradoSchema.nullable(),
            situacao: situacaoCompromissoSchema,
            pode_pedir: z.boolean(),
            pedido: z
              .object({
                id: uuidSchema,
                estado: z.enum(['aberto', 'aceito', 'recusado', 'expirado', 'sem_resposta']),
                sugestao_inicio: z.string().nullable(),
                criado_em: z.string(),
                motivo_decisao: campoCifradoSchema.nullable(),
              })
              .strict()
              .nullable(),
          })
          .strict(),
      )
      .max(60),
  })
  .strict();

// O local fica ligado ao compromisso, não à versão: o aceite de remarcação copia o envelope.
const aadLocal = (compromissoId: string) =>
  ({
    tabela: 'cadastro.compromisso_caso_versao',
    registro_id: compromissoId,
    campo: 'local',
    formato: 1,
  }) as const;
const aadPedido = (pedidoId: string, campo: 'motivo' | 'motivo_decisao') =>
  ({ tabela: 'cadastro.pedido_remarcacao', registro_id: pedidoId, campo, formato: 1 }) as const;

/** Envelope que não abre (chave retirada, AAD alheio) vira ausência, nunca texto parcial. */
async function abrir(
  cifra: Cifra,
  envelope: z.infer<typeof campoCifradoSchema> | null,
  aad: Parameters<Cifra['decifrar']>[1],
): Promise<string | null> {
  if (!envelope) return null;
  const valor = await cifra.decifrar(envelope, aad).catch(() => null);
  return valor?.trim() ? valor.trim().slice(0, 500) : null;
}

type ContextoRpc = {
  cliente: ReturnType<typeof criarContextoAuthNativo>['cliente'];
  cofre: Awaited<ReturnType<typeof carregarCofreNativo>>;
  keyIdAtestado: string;
  usuarioId: string;
  sessaoId: string;
  requestId: string;
  signal: AbortSignal;
};

async function chamar(
  contexto: ContextoRpc,
  operacao: 'api.compromissos_caso' | 'api.compromissos_familia',
  entrada: Record<string, unknown>,
  pacienteId?: string,
) {
  const agora = Date.now();
  const completa = { ...entrada, request_id: contexto.requestId };
  const prova = await contexto.cofre.atestador.atestarEntrada(
    {
      key_id: contexto.keyIdAtestado,
      emitido_em: new Date(agora).toISOString(),
      expira_em: new Date(agora + 30_000).toISOString(),
      request_id: contexto.requestId,
      usuario_id: contexto.usuarioId,
      session_id: contexto.sessaoId,
      operacao,
    },
    completa,
  );
  contexto.signal.throwIfAborted();
  const comando = {
    entrada: { ...completa, atestado: prova.atestado },
    entrada_canonica: prova.entradaCanonica,
    dados_canonicos: prova.dadosCanonicos,
  };
  return operacao === 'api.compromissos_caso'
    ? contexto.cliente.schema('api').rpc('compromissos_caso', {
        p_sessao_id: contexto.sessaoId,
        p_request_id: contexto.requestId,
        p_comando: comando,
      })
    : contexto.cliente.schema('api').rpc('compromissos_familia', {
        p_sessao_id: contexto.sessaoId,
        p_request_id: contexto.requestId,
        p_paciente_id: pacienteId,
        p_comando: comando,
      });
}

async function projetarLista(dados: unknown, cifra: Cifra) {
  const { itens, casos, pacientes, profissionais } = listaRpc.parse(dados);
  const [nomes, equipe] = await Promise.all([
    decifrarNomesPacientes(pacientes, cifra),
    decifrarNomesEquipe(profissionais, cifra),
  ]);
  const projetados = await Promise.all(
    itens.map(async (item) => {
      const paciente_nome = nomes.get(item.paciente_id) ?? 'Pessoa acompanhada';
      if (!item.completo) return { ...item, paciente_nome };
      const { versao_id: _versao, local, ...resto } = item;
      return {
        ...resto,
        paciente_nome,
        profissional_nome: equipe.get(item.profissional_id) ?? null,
        local: (await abrir(cifra, local, aadLocal(item.id)))?.slice(0, 160) ?? null,
      };
    }),
  );
  return compromissosCasoSchema.parse({
    itens: projetados,
    casos: casos.map(({ paciente_id, gere, equipe: ids }) => ({
      paciente_id,
      gere,
      nome: nomes.get(paciente_id) ?? 'Pessoa acompanhada',
      equipe: ids.map((id) => ({ id, nome: equipe.get(id) ?? null })),
    })),
  });
}

async function projetarRemarcacoes(dados: unknown, cifra: Cifra) {
  const { itens, expirados, pacientes } = remarcacoesRpc.parse(dados);
  const nomes = await decifrarNomesPacientes(pacientes, cifra);
  return remarcacoesCasoSchema.parse({
    expirados: expirados.map((item) => ({
      ...item,
      paciente_nome: nomes.get(item.paciente_id) ?? 'Pessoa acompanhada',
    })),
    itens: await Promise.all(
      itens.map(async ({ motivo, ...item }) => ({
        ...item,
        paciente_nome: nomes.get(item.paciente_id) ?? 'Pessoa acompanhada',
        motivo: await abrir(cifra, motivo, aadPedido(item.id, 'motivo')),
      })),
    ),
  });
}

/** Compromissos visíveis à família. Usado pelo Portal (leitura consolidada do acompanhamento):
 * qualquer falha devolve `null` e o Portal continua com as demais regiões. */
export async function lerCompromissosFamilia(
  contexto: Omit<ContextoRpc, 'requestId'>,
  pacienteId: string,
): Promise<CompromissoFamilia[] | null> {
  try {
    const resposta = await chamar(
      { ...contexto, requestId: crypto.randomUUID() },
      'api.compromissos_familia',
      { acao: 'listar', paciente_id: pacienteId },
      pacienteId,
    );
    if (resposta.error || erroRpc.safeParse(resposta.data).success) return null;
    const { itens } = familiaRpc.parse(resposta.data);
    return await Promise.all(
      itens.map(async ({ versao_id: _versao, local, pedido, ...item }) =>
        compromissoFamiliaSchema.parse({
          ...item,
          local:
            (await abrir(contexto.cofre.cifra, local, aadLocal(item.id)))?.slice(0, 160) ?? null,
          pedido: pedido && {
            estado: pedido.estado,
            motivo_decisao: await abrir(
              contexto.cofre.cifra,
              pedido.motivo_decisao,
              aadPedido(pedido.id, 'motivo_decisao'),
            ),
          },
        }),
      ),
    );
  } catch {
    return null;
  }
}

type Rota =
  | { tipo: 'listar' }
  | { tipo: 'criar' }
  | { tipo: 'alterar'; id: string }
  | { tipo: 'remarcacoes' }
  | { tipo: 'decidir'; id: string }
  | { tipo: 'pedir'; pacienteId: string; id: string };

function identificarRota(metodo: string, caminho: string): Rota | null {
  const c = caminhosCompromissosCaso;
  const casado = casarCaminho(
    [c.lista, c.item, c.remarcacoes, c.decisao, c.pedidoFamilia],
    caminho,
  );
  if (!casado) return null;
  const { compromisso_id, pedido_id, paciente_id } = casado.parametros;
  const uuid = (valor: string | undefined) => {
    const r = uuidSchema.safeParse(valor);
    return r.success ? r.data.toLowerCase() : null;
  };
  if (paciente_id !== undefined) {
    const p = uuid(paciente_id);
    const id = uuid(compromisso_id);
    return metodo === 'POST' && p && id ? { tipo: 'pedir', pacienteId: p, id } : null;
  }
  if (pedido_id !== undefined) {
    const id = uuid(pedido_id);
    return metodo === 'POST' && id ? { tipo: 'decidir', id } : null;
  }
  if (compromisso_id !== undefined) {
    const id = uuid(compromisso_id);
    return metodo === 'POST' && id ? { tipo: 'alterar', id } : null;
  }
  if (caminho === c.remarcacoes) return metodo === 'GET' ? { tipo: 'remarcacoes' } : null;
  return metodo === 'GET' ? { tipo: 'listar' } : metodo === 'POST' ? { tipo: 'criar' } : null;
}

export async function atenderCompromissosCaso(
  request: Request,
  obterDependencias: () => DependenciasNativas,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  // O 409 de versão fica sem a versão vigente: a tela relê a Agenda antes de tentar de novo.
  const erro = (codigo: CodigoErro) =>
    Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status: statusErroHttp[codigo],
      headers,
    });
  const url = new URL(request.url);
  const rota = identificarRota(request.method, url.pathname);
  if (!rota) return erro('nao_encontrado');
  const gravar = request.method === 'POST';
  const parametros = [...url.searchParams];
  let filtros: z.infer<typeof filtrosCompromissosCasoSchema> | undefined;
  if (rota.tipo === 'listar') {
    const lidos = filtrosCompromissosCasoSchema.safeParse(Object.fromEntries(parametros));
    if (!lidos.success || parametros.length !== new Set(url.searchParams.keys()).size)
      return erro('entrada_invalida');
    filtros = lidos.data;
  } else if (parametros.length) return erro('entrada_invalida');
  const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (!sessao.success) return erro('nao_autenticado');
  const { signal } = request;
  let escritaEnviada = false;

  try {
    const dependencias = obterDependencias();
    const contexto = criarContextoAuthNativo(request, dependencias.fonte);
    if (gravar && request.headers.get('origin') !== contexto.origem) return erro('sem_permissao');
    const token = await verificarTokenAcesso(contexto, {
      verificarCancelamento: () => signal.throwIfAborted(),
    });
    if (token.estado !== 'autenticado') return erro(token.estado);

    const corpo = gravar ? await lerJsonLimitado(request, 4096).catch(() => null) : null;
    const cofre = await carregarCofreNativo(
      dependencias.pool,
      dependencias.referencias,
      dependencias.keyIdAtestado,
      signal,
    );
    const ctx: ContextoRpc = {
      cliente: contexto.cliente,
      cofre,
      keyIdAtestado: dependencias.keyIdAtestado,
      usuarioId: token.usuarioId,
      sessaoId: sessao.data.toLowerCase(),
      requestId,
      signal,
    };
    const cifrarLocal = async (local: string | null, compromissoId: string) =>
      local === null ? null : await cofre.cifra.cifrar(local, aadLocal(compromissoId));

    let entrada: Record<string, unknown>;
    let pacienteFamilia: string | undefined;
    switch (rota.tipo) {
      case 'listar':
        entrada = { acao: 'listar', ...filtros };
        break;
      case 'remarcacoes':
        entrada = { acao: 'remarcacoes' };
        break;
      case 'criar': {
        const dados = criarCompromissoCasoSchema.safeParse(corpo);
        if (!dados.success) return erro('entrada_invalida');
        const versaoId = dados.data.versao_id.toLowerCase();
        entrada = {
          ...dados.data,
          acao: 'criar',
          id: dados.data.id.toLowerCase(),
          versao_id: versaoId,
          paciente_id: dados.data.paciente_id.toLowerCase(),
          profissional_id: dados.data.profissional_id.toLowerCase(),
          local: await cifrarLocal(dados.data.local, dados.data.id.toLowerCase()),
        };
        break;
      }
      case 'alterar': {
        const dados = alterarCompromissoCasoSchema.safeParse(corpo);
        if (!dados.success) return erro('entrada_invalida');
        const versaoId = dados.data.versao_id.toLowerCase();
        entrada = {
          ...dados.data,
          acao: 'alterar',
          id: rota.id,
          versao_id: versaoId,
          profissional_id: dados.data.profissional_id.toLowerCase(),
          local: await cifrarLocal(dados.data.local, rota.id),
        };
        break;
      }
      case 'decidir': {
        const dados = decidirRemarcacaoSchema.safeParse(corpo);
        if (!dados.success) return erro('entrada_invalida');
        entrada =
          dados.data.decisao === 'aceitar'
            ? {
                ...dados.data,
                acao: 'decidir',
                pedido_id: rota.id,
                versao_id: dados.data.versao_id.toLowerCase(),
              }
            : {
                acao: 'decidir',
                decisao: 'recusar',
                pedido_id: rota.id,
                motivo: await cofre.cifra.cifrar(
                  dados.data.motivo,
                  aadPedido(rota.id, 'motivo_decisao'),
                ),
              };
        break;
      }
      case 'pedir': {
        const dados = pedirRemarcacaoSchema.safeParse(corpo);
        if (!dados.success) return erro('entrada_invalida');
        const pedidoId = dados.data.pedido_id.toLowerCase();
        pacienteFamilia = rota.pacienteId;
        entrada = {
          acao: 'pedir',
          paciente_id: rota.pacienteId,
          compromisso_id: rota.id,
          versao: dados.data.versao,
          pedido_id: pedidoId,
          motivo: await cofre.cifra.cifrar(dados.data.motivo, aadPedido(pedidoId, 'motivo')),
          ...(dados.data.sugestao_inicio && { sugestao_inicio: dados.data.sugestao_inicio }),
        };
        break;
      }
    }
    signal.throwIfAborted();
    escritaEnviada = gravar;
    const resultado = await chamar(
      ctx,
      pacienteFamilia ? 'api.compromissos_familia' : 'api.compromissos_caso',
      entrada,
      pacienteFamilia,
    );
    if (contexto.cookiesAlterados || resultado.status === 401) return erro('nao_autenticado');
    signal.throwIfAborted();
    if (resultado.error) return erro(gravar ? 'resultado_incerto' : 'servico_indisponivel');
    const negativa = erroRpc.safeParse(resultado.data);
    if (negativa.success) return erro(negativa.data.erro.codigo);
    escritaEnviada = false;
    const dados =
      rota.tipo === 'listar'
        ? await projetarLista(resultado.data, cofre.cifra)
        : rota.tipo === 'remarcacoes'
          ? await projetarRemarcacoes(resultado.data, cofre.cifra)
          : rota.tipo === 'decidir'
            ? confirmacaoDecisaoSchema.parse(resultado.data)
            : rota.tipo === 'pedir'
              ? confirmacaoPedidoSchema.parse(resultado.data)
              : confirmacaoCompromissoSchema.parse(resultado.data);
    signal.throwIfAborted();
    return Response.json({ dados, request_id: requestId }, { headers });
  } catch {
    return erro(escritaEnviada ? 'resultado_incerto' : 'servico_indisponivel');
  }
}
