import { z } from 'zod';
import { projetarPacienteBasicoExperimental } from '../../../packages/cadastro/src/projetar-paciente-experimental.ts';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  type CodigoErro,
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import {
  caminhoMeusCasos,
  consultaMeusCasosSchema,
  meuCasoRpcSchema,
  meusCasosSchema,
} from '../../../packages/contracts/src/meus-casos.ts';
import { pacienteBasicoRpcSaidaSchema } from '../../../packages/contracts/src/rpc.ts';
import { decifrarNomesEquipe, profissionalRpcSchema } from './agenda-operacao.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';
import { verificarTokenAcesso } from './auth-nativo/autenticacao-pedido.ts';

/** J4a (FR-102): domínio `meus-casos` da agregadora `api` (exceção E12, sem função legada). A
 * RPC prova sessão, atestado, alcance e papel do ator em cada caso; aqui só se valida a entrada
 * e se projetam os nomes, que saem cifrados do banco. */

const erroRpc = z.object({
  erro: z.object({
    codigo: z.enum(['nao_autenticado', 'sem_permissao', 'entrada_invalida', 'limite_excedido']),
  }),
});

const respostaRpc = z
  .object({
    motivos_disponiveis: z.boolean(),
    revisao_disponivel: z.boolean(),
    casos: z.array(meuCasoRpcSchema).max(200),
    pacientes: z.array(pacienteBasicoRpcSaidaSchema).max(200),
    profissionais: z.array(profissionalRpcSchema).max(400),
  })
  .strict();

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

type Cifra = Awaited<ReturnType<typeof carregarCofreNativo>>['cifra'];

async function projetarMeusCasos(resposta: unknown, cifra: Cifra) {
  const { casos, pacientes, profissionais, ...resto } = respostaRpc.parse(resposta);
  const [pessoas, equipe] = await Promise.all([
    Promise.all(
      // Um nome que não decifra vira rótulo de reserva: não derruba a lista inteira.
      pacientes.map(async (paciente) => {
        try {
          const p = await projetarPacienteBasicoExperimental(paciente, cifra);
          // A fila precisa distinguir homônimos. Mantenha a preferência sem abreviar o
          // nome cadastrado, inclusive para os consumidores da versão anterior.
          const preferencia = p.nome_preferencia?.trim();
          const juntos =
            preferencia && preferencia !== p.nome ? `${preferencia} · ${p.nome}` : p.nome;
          return [p.id, juntos.length <= 300 ? juntos : p.nome] as const;
        } catch {
          return [paciente.paciente_id, 'Nome indisponível'] as const;
        }
      }),
    ),
    decifrarNomesEquipe(profissionais, cifra),
  ]);
  const nomes = new Map(pessoas);
  const nomeDe = (id: string) => equipe.get(id) ?? null;
  return meusCasosSchema.parse({
    ...resto,
    casos: casos.map(({ proximo_turno, turno_aberto, ...caso }) => ({
      ...caso,
      paciente_nome: nomes.get(caso.paciente_id) ?? 'Nome indisponível',
      ...(proximo_turno && {
        proximo_turno: {
          ...proximo_turno,
          profissional_nome: nomeDe(proximo_turno.profissional_id),
        },
      }),
      ...(turno_aberto && {
        turno_aberto: { ...turno_aberto, profissional_nome: nomeDe(turno_aberto.profissional_id) },
      }),
    })),
  });
}

type Contexto = ReturnType<typeof criarContextoAuthNativo>;
type CarregarCofre = (sinal: AbortSignal) => ReturnType<typeof carregarCofreNativo>;

function responderErro(codigo: CodigoErro, requestId: string): Response {
  return Response.json(criarErroPublicoSemCampos(codigo, requestId), {
    status: statusErroHttp[codigo],
    headers,
  });
}

/** Núcleo da rota com o contexto Auth e o cofre injetados (testável sem rede). */
export async function atenderMeusCasosCom(
  request: Request,
  contexto: Contexto,
  carregarCofre: CarregarCofre,
  keyIdAtestado: string,
  requestId: string = crypto.randomUUID(),
): Promise<Response> {
  const erro = (codigo: CodigoErro) => responderErro(codigo, requestId);
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.pathname !== caminhoMeusCasos) return erro('nao_encontrado');
  const parametros = [...url.searchParams];
  const consulta = consultaMeusCasosSchema.safeParse(Object.fromEntries(parametros));
  if (!consulta.success || parametros.length !== new Set(url.searchParams.keys()).size)
    return erro('entrada_invalida');
  const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (!sessao.success) return erro('nao_autenticado');
  const sessaoId = sessao.data.toLowerCase();
  const { signal } = request;

  try {
    const token = await verificarTokenAcesso(contexto, {
      verificarCancelamento: () => signal.throwIfAborted(),
    });
    if (token.estado !== 'autenticado') return erro(token.estado);

    const cofre = await carregarCofre(signal);
    const entrada = { ...consulta.data, request_id: requestId };
    const agora = Date.now();
    const prova = await cofre.atestador.atestarEntrada(
      {
        key_id: keyIdAtestado,
        emitido_em: new Date(agora).toISOString(),
        expira_em: new Date(agora + 30_000).toISOString(),
        request_id: requestId,
        usuario_id: token.usuarioId,
        session_id: sessaoId,
        operacao: 'api.meus_casos',
      },
      entrada,
    );
    signal.throwIfAborted();
    const resultado = await contexto.cliente
      .schema('api')
      .rpc('meus_casos', {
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
    const dados = await projetarMeusCasos(resultado.data, cofre.cifra);
    signal.throwIfAborted();
    return Response.json({ dados, request_id: requestId }, { headers });
  } catch {
    return erro('servico_indisponivel');
  }
}

export async function atenderMeusCasos(
  request: Request,
  obterDependencias: () => DependenciasNativas,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  let dependencias: DependenciasNativas;
  let contexto: Contexto;
  try {
    dependencias = obterDependencias();
    contexto = criarContextoAuthNativo(request, dependencias.fonte);
  } catch {
    return responderErro('servico_indisponivel', requestId);
  }
  return atenderMeusCasosCom(
    request,
    contexto,
    (sinal) =>
      carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        sinal,
      ),
    dependencias.keyIdAtestado,
    requestId,
  );
}
