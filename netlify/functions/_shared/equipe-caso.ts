import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  type CodigoErro,
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import {
  caminhoEquipeCatalogo,
  equipeCatalogoSchema,
} from '../../../packages/contracts/src/equipe-caso.ts';
import { sessaoNativaSchema } from '../../../packages/contracts/src/identidade.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import { decifrarNomesEquipe, profissionalRpcSchema } from './agenda-operacao.ts';
import { credencialAuthRejeitada, criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { rotaDoPedido, umaAutenticacaoPorLeitura } from './auth-nativo/pedido.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

/** J4b (FR-103): domínio `equipe-caso` da agregadora `api` (exceção E12, sem função legada).
 * Catálogo de profissionais para o CM responsável escolher a quem conceder acesso. A RPC prova
 * sessão e alçada (`cadastro.gere_caso`) e audita a recusa; aqui só se valida a entrada, se
 * confere a sessão do pedido e se decifram os nomes (o cofre só abre depois da RPC aceitar). */

const respostaRpc = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      dados: z
        .object({
          profissionais: z
            .array(profissionalRpcSchema.extend({ elegivel: z.boolean(), gestor: z.boolean() }))
            .max(500),
        })
        .strict(),
      request_id: uuidSchema,
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      erro: z.object({ codigo: z.enum(['sem_permissao', 'limite_excedido']) }).strict(),
      request_id: uuidSchema,
    })
    .strict(),
]);

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

type Contexto = ReturnType<typeof criarContextoAuthNativo>;
type CarregarCofre = (sinal: AbortSignal) => ReturnType<typeof carregarCofreNativo>;

function responderErro(codigo: CodigoErro, requestId: string): Response {
  return Response.json(criarErroPublicoSemCampos(codigo, requestId), {
    status: statusErroHttp[codigo],
    headers,
  });
}

/** Núcleo da rota com o contexto Auth e o cofre injetados (testável sem rede). */
export async function atenderEquipeCasoCom(
  request: Request,
  contexto: Contexto,
  carregarCofre: CarregarCofre,
  requestId: string = crypto.randomUUID(),
): Promise<Response> {
  const erro = (codigo: CodigoErro) => responderErro(codigo, requestId);
  const url = new URL(request.url);
  const casado = casarCaminho([caminhoEquipeCatalogo], url.pathname);
  if (request.method !== 'GET' || !casado) return erro('nao_encontrado');
  const pacienteId = uuidSchema.safeParse(casado.parametros.paciente_id);
  if (!pacienteId.success || url.search || url.hash) return erro('entrada_invalida');
  const alvo = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (!alvo.success) return erro('nao_autenticado');
  const { signal } = request;

  // Uma autenticação por leitura (padrão das rotas GET): a sessão do pedido é a do cabeçalho.
  const autorizar = umaAutenticacaoPorLeitura(request, async () => {
    const usuario = await contexto.cliente.auth.getUser();
    signal.throwIfAborted();
    if (contexto.cookiesAlterados) return 'nao_autenticado' as const;
    if (usuario.error)
      return credencialAuthRejeitada(usuario.error)
        ? ('nao_autenticado' as const)
        : ('servico_indisponivel' as const);
    if (!usuario.data.user) return 'nao_autenticado' as const;
    const atual = await contexto.cliente.schema('api').rpc('consultar_sessao_pedido_nativa', {
      p_request_id: crypto.randomUUID(),
      p_rota: rotaDoPedido(request),
    });
    signal.throwIfAborted();
    if (atual.error) return 'servico_indisponivel' as const;
    const sessao = sessaoNativaSchema.safeParse(atual.data);
    return !contexto.cookiesAlterados &&
      sessao.success &&
      sessao.data.usuario.ativo &&
      sessao.data.usuario.id === usuario.data.user.id &&
      sessao.data.session_id.toLowerCase() === alvo.data.toLowerCase()
      ? ('autorizado' as const)
      : ('nao_autenticado' as const);
  });

  try {
    const inicial = await autorizar();
    if (inicial !== 'autorizado') return erro(inicial);
    const resultado = await contexto.cliente
      .schema('api')
      .rpc('equipe_caso_catalogo', { p_request_id: requestId, p_paciente_id: pacienteId.data })
      .abortSignal(signal);
    if (contexto.cookiesAlterados || resultado.status === 401) return erro('nao_autenticado');
    signal.throwIfAborted();
    if (resultado.error) return erro('servico_indisponivel');
    const validada = respostaRpc.parse(resultado.data);
    if (validada.request_id !== requestId) return erro('servico_indisponivel');
    if (!validada.ok) return erro(validada.erro.codigo);
    const cofre = await carregarCofre(signal);
    const nomes = await decifrarNomesEquipe(validada.dados.profissionais, cofre.cifra);
    const dados = equipeCatalogoSchema.parse({
      profissionais: validada.dados.profissionais.map(({ id, elegivel, gestor }) => ({
        id,
        nome: nomes.get(id)?.slice(0, 300) || null,
        elegivel,
        gestor,
      })),
    });
    signal.throwIfAborted();
    return Response.json({ dados, request_id: requestId }, { headers });
  } catch {
    return erro('servico_indisponivel');
  }
}

export async function atenderEquipeCaso(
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
  return atenderEquipeCasoCom(
    request,
    contexto,
    (sinal) =>
      carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        sinal,
      ),
    requestId,
  );
}
