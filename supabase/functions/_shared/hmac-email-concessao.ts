import type { ClienteCofrePostgres, ConexaoCofrePostgres } from './cofre-vault-postgres.ts';
import { ErroCofreIndisponivel } from './cofre-vault.ts';

/** HMAC do e-mail de concessão com a chave que o banco usa para conferir (referência de
 * `identidade.configuracao_auth_nativo`). O banco devolve só o HMAC, nunca a chave.
 *
 * `email_hmac` de acesso gerenciado e de concessão de equipe é comparado no banco com
 * `identidade.email_auth_hmac_nativo` e `identidade.email_google_hmac_nativo`; calcular com a
 * chave HMAC geral do cofre fazia a confirmação e a admissão nunca casarem. */
export async function calcularHmacEmailConcessao(
  pool: ConexaoCofrePostgres,
  email: string,
): Promise<string> {
  let cliente: ClienteCofrePostgres | undefined;
  let destruir = true;
  try {
    cliente = await pool.connect();
    await cliente.query('BEGIN');
    await cliente.query("SET LOCAL statement_timeout = '10s'");
    await cliente.query('SET LOCAL ROLE ffcmapp_vault_executor');
    const resultado = await cliente.query(
      'select identidade.hmac_email_concessao_vault($1::text) as hmac',
      [email],
    );
    const valor: unknown = resultado.rows.length === 1 ? resultado.rows[0].hmac : undefined;
    if (typeof valor !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(valor)) throw new Error();
    await cliente.query('COMMIT');
    destruir = false;
    return valor;
  } catch {
    throw new ErroCofreIndisponivel();
  } finally {
    await cliente?.release(destruir);
  }
}
