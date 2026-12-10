import type { ClienteCofrePostgres, ConexaoCofrePostgres } from '../cofre-vault-postgres.ts';

type Papel =
  | 'ffcmapp_agenda_espelho_executor'
  | 'ffcmapp_agenda_espelho_oauth_executor'
  | 'ffcmapp_agenda_importacao_executor';

export async function transacaoEspelho<T>(
  pool: ConexaoCofrePostgres,
  papel: Papel,
  executar: (cliente: ClienteCofrePostgres) => Promise<T>,
): Promise<T> {
  const cliente = await pool.connect();
  let descartar = true;
  try {
    await cliente.query('BEGIN');
    await cliente.query("SET LOCAL statement_timeout = '4s'");
    await cliente.query("SET LOCAL idle_in_transaction_session_timeout = '25s'");
    await cliente.query(`SET LOCAL ROLE ${papel}`);
    const resultado = await executar(cliente);
    await cliente.query('COMMIT');
    descartar = false;
    return resultado;
  } catch {
    throw new Error('Integração da Agenda indisponível.');
  } finally {
    await cliente.release(descartar);
  }
}
