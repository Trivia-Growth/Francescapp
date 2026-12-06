import type { ConexaoCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { ReferenciasCifraCofre } from '../../../supabase/functions/_shared/cofre-vault.ts';
import { causaDaFalha, registrarFalhaOperacional } from './falha-operacional.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import {
  operarSolicitacaoTitularNativa,
  type ComandoSolicitacaoTitular,
} from './solicitacao-titular-nativa.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { umaAutenticacaoPorLeitura } from './auth-nativo/pedido.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { metadadosAtestadoNativo } from './compor-pacientes-nativo.ts';
import { autenticarSessaoPedido } from './auth-nativo/autenticacao-pedido.ts';

type Resultado = Awaited<ReturnType<typeof operarSolicitacaoTitularNativa>>;

/** Composição server-only, sem rota pública ou concessão de privilégio à RPC.
 * Administrador-only: espelha a autorização da própria SQL (defesa em profundidade,
 * não substitui a checagem no banco). */
export async function comporSolicitacaoTitularNativa(
  request: Request,
  comando: ComandoSolicitacaoTitular,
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
  // Um identificador por requisição: a linha do log e a resposta carregam o mesmo, senão
  // não há como ligar o que a pessoa viu ao que o servidor registrou.
  const requestIdFalha = crypto.randomUUID();
  let etapa: 'autorizacao' | 'cofre' | 'operacao' = 'autorizacao';
  let mutacaoIniciada = false;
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
    if (comando.operacao !== 'listar' && request.headers.get('origin') !== contexto.origem)
      return {
        ok: false,
        erro: { codigo: 'entrada_invalida' as const },
        request_id: crypto.randomUUID(),
      };
    const autorizar = umaAutenticacaoPorLeitura(request, async () => {
      const alvo = request.headers.get('x-sessao');
      if (!alvo) return { estado: 'nao_autenticado' as const };
      const autenticacao = await autenticarSessaoPedido(request, contexto, {
        alvo,
        verificarCancelamento,
      });
      if (autenticacao.estado === 'servico_indisponivel')
        registrarFalhaOperacional({
          rota: 'solicitacoes-titular',
          etapa: 'autorizacao',
          request_id: requestIdFalha,
          causa: causaDaFalha(autenticacao.erro),
        });
      if (autenticacao.estado !== 'autorizado') return { estado: autenticacao.estado };
      const sessao = autenticacao.sessao;
      if (sessao.usuario.perfil !== 'administrador') return { estado: 'sem_permissao' as const };
      return {
        estado: 'autorizado' as const,
        identidade: { usuario_id: sessao.usuario.id, session_id: sessao.session_id },
      };
    });
    const inicial = await noPrazo(autorizar);
    if (inicial.estado !== 'autorizado')
      return { ok: false, erro: { codigo: inicial.estado }, request_id: requestIdFalha };
    etapa = 'cofre';
    const cofre = await noPrazo(() =>
      carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        controle.signal,
      ),
    );
    etapa = 'operacao';
    return await noPrazo(() =>
      operarSolicitacaoTitularNativa(pedido, comando, {
        autorizar: async () => inicial,
        revalidar: autorizar,
        metadados: (requestId) =>
          metadadosAtestadoNativo(dependencias.keyIdAtestado, requestId, Date.now()),
        idempotencia: criarIdempotenciaNativa(cofre.cifra),
        cifra: cofre.cifra,
        atestador: cofre.atestador,
        executar: async (_request, transporte) => {
          verificarCancelamento();
          mutacaoIniciada = comando.operacao !== 'listar';
          try {
            const saida = await contexto.cliente
              .schema('api')
              .rpc('solicitacao_titular_privado', transporte);
            if (saida.error) throw new Error();
            return saida.data;
          } catch {
            throw new Error('Não foi possível operar a solicitação do titular.');
          }
        },
      }),
    );
  } catch (erro) {
    registrarFalhaOperacional({
      rota: 'solicitacoes-titular',
      etapa,
      request_id: requestIdFalha,
      causa: causaDaFalha(erro),
    });
    return {
      ok: false,
      erro: { codigo: mutacaoIniciada ? 'pendencia_externa' : 'servico_indisponivel' },
      request_id: requestIdFalha,
    };
  } finally {
    clearTimeout(temporizador);
    request.signal.removeEventListener('abort', cancelar);
  }
}
