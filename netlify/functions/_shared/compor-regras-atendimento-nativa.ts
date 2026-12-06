import type { ConexaoCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { ReferenciasCifraCofre } from '../../../supabase/functions/_shared/cofre-vault.ts';
import { consultarRegrasAtendimentoNativa } from './regras-atendimento-nativa.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { umaAutenticacaoPorLeitura } from './auth-nativo/pedido.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { metadadosAtestadoNativo } from './compor-pacientes-nativo.ts';
import { autenticarSessaoPedido } from './auth-nativo/autenticacao-pedido.ts';

type Resultado = Awaited<ReturnType<typeof consultarRegrasAtendimentoNativa>>;

/** Composição server-only, sem rota pública ou concessão de privilégio à RPC.
 *
 * Diferente das demais composições admin-only, aqui NÃO há checagem de perfil: FR-041 existe
 * para que paciente e família encontrem as regras. A barreira é sessão autenticada e ativa, e
 * ela é verificada de novo no banco. */
export async function comporRegrasAtendimentoNativa(
  request: Request,
  dependencias: {
    fonte: FonteDeConfiguracao;
    pool: ConexaoCofrePostgres;
    referencias: ReferenciasCifraCofre;
    keyIdAtestado: string;
  },
): Promise<Resultado> {
  const controle = new AbortController();
  const cancelar = () => controle.abort();
  if (request.signal.aborted) cancelar();
  else request.signal.addEventListener('abort', cancelar, { once: true });
  const temporizador = setTimeout(cancelar, 15_000);
  const verificarCancelamento = () => {
    if (controle.signal.aborted) throw new Error('Pedido cancelado.');
  };
  const noPrazo = async <T>(operacao: () => Promise<T>): Promise<T> => {
    verificarCancelamento();
    let abortar!: () => void;
    const cancelamento = new Promise<never>((_, rejeitar) => {
      abortar = () => rejeitar(new Error('Pedido cancelado.'));
      controle.signal.addEventListener('abort', abortar, { once: true });
    });
    try {
      const resultado = await Promise.race([operacao(), cancelamento]);
      verificarCancelamento();
      return resultado;
    } finally {
      controle.signal.removeEventListener('abort', abortar);
    }
  };
  try {
    verificarCancelamento();
    const pedido = new Request(request, { signal: controle.signal });
    const contexto = criarContextoAuthNativo(pedido, dependencias.fonte);
    const autorizar = umaAutenticacaoPorLeitura(request, async () => {
      const alvo = request.headers.get('x-sessao');
      if (!alvo) return { estado: 'nao_autenticado' as const };
      const autenticacao = await autenticarSessaoPedido(request, contexto, {
        alvo,
        aceitarFamiliar: true,
        verificarCancelamento,
      });
      if (autenticacao.estado !== 'autorizado') return { estado: autenticacao.estado };
      const sessao = autenticacao.sessao;
      return {
        estado: 'autorizado' as const,
        identidade: { usuario_id: sessao.usuario.id, session_id: sessao.session_id },
      };
    });
    const inicial = await noPrazo(autorizar);
    if (inicial.estado !== 'autorizado')
      return { ok: false, erro: { codigo: inicial.estado }, request_id: crypto.randomUUID() };
    const cofre = await noPrazo(() =>
      carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        controle.signal,
      ),
    );
    return await noPrazo(() =>
      consultarRegrasAtendimentoNativa(pedido, {
        autorizar: async () => inicial,
        revalidar: autorizar,
        metadados: (requestId) =>
          metadadosAtestadoNativo(dependencias.keyIdAtestado, requestId, Date.now()),
        atestador: cofre.atestador,
        executar: async (_request, transporte) => {
          verificarCancelamento();
          try {
            const saida = await contexto.cliente
              .schema('api')
              .rpc('consultar_regras_atendimento', transporte);
            if (saida.error) throw new Error();
            return saida.data;
          } catch {
            throw new Error('Não foi possível consultar as regras de atendimento.');
          }
        },
      }),
    );
  } catch {
    return {
      ok: false,
      erro: { codigo: 'servico_indisponivel' },
      request_id: crypto.randomUUID(),
    };
  } finally {
    clearTimeout(temporizador);
    request.signal.removeEventListener('abort', cancelar);
  }
}
