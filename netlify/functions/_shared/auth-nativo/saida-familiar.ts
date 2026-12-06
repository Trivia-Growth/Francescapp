import { criarErroPublicoSemCampos } from '../../../../packages/contracts/src/erros.ts';
import type { FonteDeConfiguracao } from '../../../../supabase/functions/_shared/configuracao.ts';
import { criarContextoAuthNativo } from './cliente.ts';
import { verificarTokenAcesso } from './autenticacao-pedido.ts';

/** Preparação privada: não registrar rota antes da validação integrada. */
export async function encerrarSessaoFamiliarPrivada(request: Request, fonte: FonteDeConfiguracao) {
  const requestId = crypto.randomUUID();
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
  const erro = (
    codigo: 'entrada_invalida' | 'nao_autenticado' | 'servico_indisponivel',
    status: number,
  ) => Response.json(criarErroPublicoSemCampos(codigo, requestId), { status, headers });
  const url = new URL(request.url);
  const alvo = request.headers.get('x-sessao');
  if (
    request.method !== 'POST' ||
    url.pathname !== '/api/familiar/sessao/sair' ||
    url.search ||
    url.hash ||
    !alvo ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(alvo) ||
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    return erro('entrada_invalida', 422);
  try {
    const contexto = criarContextoAuthNativo(request, fonte);
    if (request.headers.get('origin') !== contexto.origem) return erro('entrada_invalida', 422);
    const leitor = request.body?.getReader();
    let texto = '';
    let bytes = 0;
    if (leitor) {
      const decodificador = new TextDecoder();
      try {
        while (true) {
          const parte = await leitor.read();
          if (parte.done) break;
          bytes += parte.value.byteLength;
          if (bytes > 64) {
            void leitor.cancel().catch(() => {});
            return erro('entrada_invalida', 422);
          }
          texto += decodificador.decode(parte.value, { stream: true });
        }
        texto += decodificador.decode();
      } finally {
        leitor.releaseLock();
      }
    }
    if (texto.trim() !== '{}') return erro('entrada_invalida', 422);
    const token = await verificarTokenAcesso(contexto, { cookiesAlterados: 'ignorar' });
    if (token.estado !== 'autenticado')
      return token.estado === 'nao_autenticado'
        ? erro('nao_autenticado', 401)
        : erro('servico_indisponivel', 503);
    // Encerrar é a saída comum: `api.encerrar_sessao_nativa` já exige que a sessão
    // seja a do próprio token e audita o evento, e é a única liberada à aplicação.
    // O wrapper familiar permanece privado por checar apenas o método da sessão,
    // o que não acrescenta autorização para quem está encerrando a própria sessão.
    const resultado = await contexto.cliente
      .schema('api')
      .rpc('encerrar_sessao_nativa', { p_session_id: alvo, p_request_id: requestId });
    if (resultado.error || (resultado.data !== true && resultado.data !== false))
      return erro('servico_indisponivel', 503);
    if (!resultado.data) return erro('nao_autenticado', 401);
    let pendencia = false;
    try {
      pendencia = !!(await contexto.cliente.auth.signOut({ scope: 'local' })).error;
    } catch {
      pendencia = true;
    }
    // Não publicar cookies: resposta tardia pode apagar novo login no mesmo fluxo,
    // inclusive em aba duplicada. Revogação local já impede reutilizar a sessão.
    return Response.json(
      {
        dados: { encerrada_localmente: true, pendencia_externa: pendencia },
        request_id: requestId,
      },
      { headers },
    );
  } catch {
    return erro('servico_indisponivel', 503);
  }
}
