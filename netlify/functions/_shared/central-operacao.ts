import { z } from 'zod';
import { projetarPacienteBasicoExperimental } from '../../../packages/cadastro/src/projetar-paciente-experimental.ts';
import {
  atencaoOperacaoSchema,
  caminhosCentralOperacao,
  casoAtencaoRpcSchema,
  consultaAtencaoSchema,
  indicadoresOperacaoProjetadosSchema,
  indicadoresOperacaoRpcSchema,
} from '../../../packages/contracts/src/central-operacao.ts';
import { campoCifradoSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  type CodigoErro,
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import { pacienteBasicoRpcSaidaSchema } from '../../../packages/contracts/src/rpc.ts';
import { credencialAuthRejeitada, criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

/** J3 (FR-100, FR-101): domínio `operacao` da agregadora `api` (exceção E12, sem função
 * legada). A RPC prova sessão, atestado e alcance; aqui só se valida a entrada e se projeta o
 * nome do caso, que sai cifrado do banco. */

const erroRpc = z.object({
  erro: z.object({
    codigo: z.enum(['nao_autenticado', 'sem_permissao', 'entrada_invalida', 'limite_excedido']),
  }),
});

const atencaoRpc = atencaoOperacaoSchema
  .omit({ casos: true })
  .extend({
    casos: z.array(casoAtencaoRpcSchema).max(50),
    pacientes: z.array(pacienteBasicoRpcSaidaSchema).max(50),
  })
  .strict();

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

type Contexto = ReturnType<typeof criarContextoAuthNativo>;
type Cofre = Awaited<ReturnType<typeof carregarCofreNativo>>;

async function projetarAtencao(resposta: unknown, cifra: Cofre['cifra']) {
  const { pacientes, casos, ...resto } = atencaoRpc.parse(resposta);
  const nomes = new Map(
    await Promise.all(
      // Um nome que não decifra vira rótulo de reserva: não derruba o bloco inteiro.
      pacientes.map(async (paciente) => {
        try {
          const p = await projetarPacienteBasicoExperimental(paciente, cifra);
          return [p.id, p.nome_preferencia || p.nome] as const;
        } catch {
          return [paciente.paciente_id, 'Nome indisponível'] as const;
        }
      }),
    ),
  );
  return atencaoOperacaoSchema.parse({
    ...resto,
    casos: casos.map((caso) => ({ ...caso, paciente_nome: nomes.get(caso.paciente_id) })),
  });
}

/** Nome do responsável: nome do acesso gerenciado ou, para conta Google, o e-mail apresentado
 * como nome (mesma regra da Agenda da operação). Falha de um nome não derruba o bloco. */
async function nomeDoResponsavel(
  nome: { id: string; campo: 'nome' | 'email'; conteudo: unknown } | null,
  cifra: Cofre['cifra'],
): Promise<string | null> {
  const envelope = campoCifradoSchema.safeParse(nome?.conteudo);
  if (!nome || !envelope.success) return null;
  const registro = { registro_id: nome.id, formato: 1 } as const;
  try {
    const valor = await cifra.decifrar(
      envelope.data,
      nome.campo === 'nome'
        ? { ...registro, tabela: 'identidade.acesso_gerenciado', campo: 'nome' }
        : { ...registro, tabela: 'identidade.concessao_equipe', campo: 'email' },
    );
    const apresentacao =
      nome.campo === 'nome'
        ? valor
        : valor
            .split('@')[0]
            ?.split(/[._+-]+/)
            .filter(Boolean)
            .map((parte) => parte.charAt(0).toLocaleUpperCase('pt-BR') + parte.slice(1))
            .join(' ');
    return apresentacao?.trim().slice(0, 300) || null;
  } catch {
    return null;
  }
}

async function projetarIndicadores(resposta: unknown, cifra: Cofre['cifra']) {
  const { carteira, ...resto } = indicadoresOperacaoRpcSchema.parse(resposta);
  const responsaveis = await Promise.all(
    carteira.responsaveis.map(async ({ nome, ...carga }) => ({
      ...carga,
      nome: await nomeDoResponsavel(nome, cifra),
    })),
  );
  return indicadoresOperacaoProjetadosSchema.parse({
    ...resto,
    carteira: { ...carteira, responsaveis },
  });
}

const leituras = {
  [caminhosCentralOperacao.atencao]: {
    operacao: 'api.operacao_atencao',
    rpc: 'operacao_atencao',
    entrada: consultaAtencaoSchema,
    projetar: projetarAtencao,
  },
  [caminhosCentralOperacao.indicadores]: {
    operacao: 'api.operacao_indicadores',
    rpc: 'operacao_indicadores',
    entrada: z.object({}).strict(),
    projetar: projetarIndicadores,
  },
} as const;

export async function atenderCentralOperacaoCom(
  request: Request,
  contexto: Contexto,
  carregarCofre: () => Promise<Cofre>,
  keyIdAtestado: string,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const erro = (codigo: CodigoErro) =>
    Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status: statusErroHttp[codigo],
      headers,
    });
  const url = new URL(request.url);
  const leitura = Object.hasOwn(leituras, url.pathname)
    ? leituras[url.pathname as keyof typeof leituras]
    : undefined;
  if (!leitura || request.method !== 'GET') return erro('nao_encontrado');
  const parametros = [...url.searchParams];
  const consulta = leitura.entrada.safeParse(Object.fromEntries(parametros));
  if (!consulta.success || parametros.length !== new Set(url.searchParams.keys()).size)
    return erro('entrada_invalida');
  const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (!sessao.success) return erro('nao_autenticado');
  const sessaoId = sessao.data.toLowerCase();
  const { signal } = request;

  try {
    const usuario = await contexto.cliente.auth.getUser();
    signal.throwIfAborted();
    if (contexto.cookiesAlterados) return erro('nao_autenticado');
    if (usuario.error)
      return erro(
        credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
      );
    if (!usuario.data.user) return erro('nao_autenticado');

    const cofre = await carregarCofre();
    const entrada = { ...consulta.data, request_id: requestId };
    const agora = Date.now();
    const prova = await cofre.atestador.atestarEntrada(
      {
        key_id: keyIdAtestado,
        emitido_em: new Date(agora).toISOString(),
        expira_em: new Date(agora + 30_000).toISOString(),
        request_id: requestId,
        usuario_id: usuario.data.user.id,
        session_id: sessaoId,
        operacao: leitura.operacao,
      },
      entrada,
    );
    signal.throwIfAborted();
    const resultado = await contexto.cliente
      .schema('api')
      .rpc(leitura.rpc, {
        p_sessao_id: sessaoId,
        p_request_id: requestId,
        p_comando: {
          entrada: { ...entrada, atestado: prova.atestado },
          entrada_canonica: prova.entradaCanonica,
          dados_canonicos: prova.dadosCanonicos,
        },
      })
      .abortSignal(signal);
    if (contexto.cookiesAlterados || resultado.status === 401) return erro('nao_autenticado');
    signal.throwIfAborted();
    if (resultado.error) return erro('servico_indisponivel');
    const negativa = erroRpc.safeParse(resultado.data);
    if (negativa.success) return erro(negativa.data.erro.codigo);
    const dados = await leitura.projetar(resultado.data, cofre.cifra);
    signal.throwIfAborted();
    return Response.json({ dados, request_id: requestId }, { headers });
  } catch {
    return erro('servico_indisponivel');
  }
}

export function atenderCentralOperacao(
  request: Request,
  obterDependencias: () => DependenciasNativas,
): Promise<Response> {
  let dependencias: DependenciasNativas;
  let contexto: Contexto;
  try {
    dependencias = obterDependencias();
    contexto = criarContextoAuthNativo(request, dependencias.fonte);
  } catch {
    return Promise.resolve(
      Response.json(criarErroPublicoSemCampos('servico_indisponivel', crypto.randomUUID()), {
        status: statusErroHttp.servico_indisponivel,
        headers,
      }),
    );
  }
  return atenderCentralOperacaoCom(
    request,
    contexto,
    () =>
      carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        request.signal,
      ),
    dependencias.keyIdAtestado,
  );
}
