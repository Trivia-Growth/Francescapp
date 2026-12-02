import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  criarErroPublicoSemCampos,
  statusErroHttp,
  type CodigoErro,
} from '../../../packages/contracts/src/erros.ts';
import { contratosRotas } from '../../../packages/contracts/src/rotas.ts';
import { assinaturasLeiturasCarteiraRpc } from '../../../packages/contracts/src/rpc.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import { credencialAuthRejeitada, type criarContextoAuthNativo } from './auth-nativo/cliente.ts';

const resumo = contratosRotas.consultarResumoCarteira;
const vinculo = contratosRotas.confirmarVinculoPaciente;
export const caminhosLeiturasCarteira = [resumo.caminho, vinculo.caminho] as const;

/** Usa a mesma sessão Supabase da Carteira. O RPC valida a sessão, aplica RLS e
 * audita em uma transação. Nenhuma cifra ou seção da ficha é lida por este handler. */
export async function consultarLeiturasCarteira(
  request: Request,
  contexto: ReturnType<typeof criarContextoAuthNativo>,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
  const erro = (codigo: CodigoErro) =>
    Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status: statusErroHttp[codigo],
      headers,
    });
  const url = new URL(request.url);
  const caminho = casarCaminho(caminhosLeiturasCarteira, url.pathname);
  if (!caminho || request.method !== 'GET') return erro('nao_encontrado');
  if (url.search || url.hash) return erro('entrada_invalida');
  const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (!sessao.success) return erro('nao_autenticado');
  const caso =
    caminho.padrao === vinculo.caminho
      ? uuidSchema.safeParse(caminho.parametros.paciente_id)
      : undefined;
  if (caso && !caso.success) return erro('entrada_invalida');
  const pacienteId = caso?.data?.toLowerCase();

  const usuario = await contexto.cliente.auth.getUser();
  if (request.signal.aborted) return erro('servico_indisponivel');
  if (contexto.cookiesAlterados) return erro('nao_autenticado');
  if (usuario.error)
    return erro(
      credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
    );
  if (!usuario.data.user) return erro('nao_autenticado');

  const args = { p_sessao_id: sessao.data.toLowerCase(), p_request_id: requestId };
  const api = contexto.cliente.schema('api');
  const rpcResumo = assinaturasLeiturasCarteiraRpc.consultarResumoCarteira;
  const rpcVinculo = assinaturasLeiturasCarteiraRpc.confirmarVinculoPaciente;
  const resultado = pacienteId
    ? await api.rpc(
        rpcVinculo.nome,
        rpcVinculo.entrada.parse({ ...args, p_paciente_id: pacienteId }),
      )
    : await api.rpc(rpcResumo.nome, rpcResumo.entrada.parse(args));
  if (request.signal.aborted) return erro('servico_indisponivel');
  if (contexto.cookiesAlterados) return erro('nao_autenticado');
  if (resultado.error) {
    const { code, message } = resultado.error;
    if (resultado.status === 401 || (code === '28000' && message === 'NAO_AUTENTICADO'))
      return erro('nao_autenticado');
    if (code === '42501' && message === 'SEM_PERMISSAO') return erro('sem_permissao');
    return erro('servico_indisponivel');
  }
  const dados = pacienteId
    ? rpcVinculo.saida.safeParse(resultado.data)
    : rpcResumo.saida.safeParse(resultado.data);
  if (!dados.success) return erro('servico_indisponivel');
  if (dados.data === null) return erro('sem_permissao');
  if ('paciente_id' in dados.data && dados.data.paciente_id !== pacienteId)
    return erro('servico_indisponivel');
  return Response.json({ dados: dados.data, request_id: requestId }, { headers });
}
