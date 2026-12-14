import { RecusaEntradaDiario, type operarDiarioNativo } from './diario-nativo.ts';
import type { criarContextoAuthNativo } from './auth-nativo/cliente.ts';

type TransporteDiario = Parameters<Parameters<typeof operarDiarioNativo>[2]['executar']>[1];

/** Usa o cliente autenticado da mesma requisição; autorização, audiência e auditoria ficam
 * no banco.
 *
 * A RPC recusa com a exceção `22023 ENTRADA_INVALIDA`, e não com `{ok:false}`, o que o papel
 * não pode gravar (família publicando evolução, convertendo em tarefa ou respondendo; equipe
 * gravando relato) e também entradas que a Edge monta e o banco rejeita (defeito de
 * integração, envelope acima do limite). A exceção desfaz a transação inteira: a recusa é
 * definitiva e nada foi gravado. Vira `entrada_invalida` (422), não `pendencia_externa` (503,
 * "reenvie") nem `sem_permissao` (403), porque 401/403 fazem a tela tratar como perda de
 * acesso e apagar a seção com o texto digitado; com 422 o formulário fica e mostra o aviso.
 *
 * `42501` fica de fora de propósito: ele também sai quando a chave do atestado está
 * desconfigurada. Qualquer falha que não seja `22023` (rede, tempo, expiração interna,
 * atestado) continua incerta, como antes. Só o Diário usa este executor. */
export async function executarDiarioNativo(
  cliente: ReturnType<typeof criarContextoAuthNativo>['cliente'],
  transporte: TransporteDiario,
): Promise<unknown> {
  const chamar = () => cliente.schema('api').rpc('diario_privado', transporte);
  let resultado: Awaited<ReturnType<typeof chamar>>;
  try {
    resultado = await chamar();
  } catch {
    throw new Error('Não foi possível executar a operação do diário.');
  }
  if (resultado.error?.code === '22023') throw new RecusaEntradaDiario();
  if (resultado.error) throw new Error('Não foi possível executar a operação do diário.');
  return resultado.data;
}
