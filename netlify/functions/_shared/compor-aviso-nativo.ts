import type { ConexaoCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { ReferenciasCifraCofre } from '../../../supabase/functions/_shared/cofre-vault.ts';
import { operarAvisoNativo } from './aviso-nativo.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { umaAutenticacaoPorLeitura } from './auth-nativo/pedido.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { metadadosAtestadoNativo } from './compor-pacientes-nativo.ts';
import { executarAvisoNativo } from './executor-aviso-nativo.ts';
import { causaDaFalha, registrarFalhaOperacional } from './falha-operacional.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import { autenticarSessaoPedido } from './auth-nativo/autenticacao-pedido.ts';
import { decidirServicoAtivo } from '../../../supabase/functions/_shared/edge/ambiente-isolate.ts';

type Comando = Parameters<typeof operarAvisoNativo>[1];
type Resultado = Awaited<ReturnType<typeof operarAvisoNativo>>;

/** Composição server-only dos avisos no aplicativo (FR-072); sem rota pública própria.
 *
 * O cofre continua sendo carregado porque o atestado é assinado aqui, no servidor, e o
 * digest de idempotência usa a mesma chave. Nenhum campo desta fatia é cifrado, e nada
 * aqui envia mensagem para fora do produto. */
export async function comporAvisoNativo(
  request: Request,
  comando: Comando,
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
  // Um identificador por requisição: a linha do log e a resposta carregam o mesmo, senão não
  // há como ligar o que a pessoa viu ao que o servidor registrou.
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
    const autorizar = umaAutenticacaoPorLeitura(request, async () => {
      const alvo = request.headers.get('x-sessao');
      if (!alvo) return { estado: 'nao_autenticado' as const };
      // Origem divergente numa escrita é pedido malformado, não falta de credencial —
      // mesmo código de erro usado em `concessoes-equipe.ts`.
      if (comando.operacao !== 'listar' && request.headers.get('origin') !== contexto.origem)
        return { estado: 'entrada_invalida' as const };
      const autenticacao = await autenticarSessaoPedido(request, contexto, {
        alvo,
        verificarCancelamento,
      });
      if (autenticacao.estado === 'servico_indisponivel')
        registrarFalhaOperacional({
          rota: 'avisos',
          etapa: 'autorizacao',
          request_id: requestIdFalha,
          causa: causaDaFalha(autenticacao.erro),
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
      operarAvisoNativo(pedido, comando, {
        autorizar: async () => inicial,
        revalidar: autorizar,
        tarefasDisponiveis: () =>
          decidirServicoAtivo(
            dependencias.pool,
            'ffcm.tarefas.ativas',
            dependencias.fonte,
            'FFCM_TAREFAS_ATIVADAS',
          ),
        metadados: (requestId) =>
          metadadosAtestadoNativo(dependencias.keyIdAtestado, requestId, Date.now()),
        idempotencia: criarIdempotenciaNativa(cofre.cifra),
        atestador: cofre.atestador,
        executar: (_request, transporte) => {
          verificarCancelamento();
          mutacaoIniciada = comando.operacao !== 'listar';
          return executarAvisoNativo(contexto.cliente, transporte);
        },
      }),
    );
  } catch (erro) {
    registrarFalhaOperacional({
      rota: 'avisos',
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
