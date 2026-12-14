import type { operarDiarioNativo } from './diario-nativo.ts';
import type { criarContextoAuthNativo } from './auth-nativo/cliente.ts';

type TransporteDiario = Parameters<Parameters<typeof operarDiarioNativo>[2]['executar']>[1];

/** Usa o cliente autenticado da mesma requisição; autorização, audiência e auditoria ficam
 * no banco.
 *
 * O que o papel não pode gravar (família publicando evolução, ampliando audiência,
 * convertendo em tarefa ou respondendo; equipe gravando relato) a RPC recusa com exceção
 * `22023 ENTRADA_INVALIDA`, e não com `{ok:false}`. A exceção desfaz a transação inteira, então
 * a recusa é definitiva e nada foi gravado: vira `sem_permissao` (403), sem o "reenvie" de
 * `pendencia_externa`. A entrada fora do contrato já para antes, na Edge (422).
 *
 * `42501` fica de fora de propósito: além de identidade divergente, ele sai quando a chave do
 * atestado está desconfigurada, e como 403 a tela trataria uma pane como perda de acesso.
 * Qualquer falha que não seja `22023` (rede, tempo, expiração interna, atestado) continua
 * incerta, como antes. Só o Diário usa este executor. */
export async function executarDiarioNativo(
  cliente: ReturnType<typeof criarContextoAuthNativo>['cliente'],
  transporte: TransporteDiario,
): Promise<unknown> {
  try {
    const resultado = await cliente.schema('api').rpc('diario_privado', transporte);
    if (resultado.error) {
      if (resultado.error.code === '22023')
        return {
          ok: false,
          erro: { codigo: 'sem_permissao' },
          request_id: transporte.p_transporte.entrada.request_id,
        };
      throw new Error();
    }
    return resultado.data;
  } catch {
    throw new Error('Não foi possível executar a operação do diário.');
  }
}
