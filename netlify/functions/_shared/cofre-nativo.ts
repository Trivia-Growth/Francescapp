import type { Pool, PoolClient } from 'pg';
import { criarCursorCarteira } from '../../../packages/cadastro/src/cursor-carteira.ts';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import {
  carregarMaterialCriptograficoDoCofre,
  ErroCofreIndisponivel,
  type ExecutorCofreInterno,
  lerChaveCofre,
  type ReferenciasCifraCofre,
} from '../../../supabase/functions/_shared/cofre-vault.ts';

const referenciaCifraValida = /^ffcmapp\.cifra\.[a-z0-9][a-z0-9_-]{0,63}$/;
const referenciaAtestadoValida = /^ffcmapp\.atestado\.[a-z0-9][a-z0-9_-]{0,63}$/;

/** O pool pertence ao chamador e exige identidade restrita, TLS verificado e prazos configurados. */
export async function carregarCofreNativo(
  pool: Pool,
  referencias: ReferenciasCifraCofre,
  keyIdAtestado: string,
  signal?: AbortSignal,
  referenciasIdempotencia?: Readonly<Record<string, string>>,
) {
  let cliente: PoolClient | undefined;
  let destruir = true;
  try {
    const verificarCancelamento = () => {
      if (signal?.aborted) throw new Error();
    };
    // Mesma exigência de `criarExecutorCofrePostgres` (cofre-vault-postgres.ts), que este
    // caminho não usa mais: sem prazo de conexão e de consulta, uma conexão presa seguraria a
    // request até o limite da Function em vez de falhar fechada.
    const prazoConexao = pool?.options?.connectionTimeoutMillis;
    const prazoConsulta = pool?.options?.query_timeout;
    if (
      !pool ||
      typeof prazoConexao !== 'number' ||
      !Number.isSafeInteger(prazoConexao) ||
      prazoConexao <= 0 ||
      typeof prazoConsulta !== 'number' ||
      !Number.isSafeInteger(prazoConsulta) ||
      prazoConsulta <= 0 ||
      typeof keyIdAtestado !== 'string' ||
      !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(keyIdAtestado)
    )
      throw new Error();
    verificarCancelamento();
    const entradas = Object.entries(referenciasIdempotencia ?? {});
    if (entradas.length > 16 || entradas.some(([id]) => !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)))
      throw new Error();
    const poolCancelavel = new Proxy(pool, {
      get(alvo, propriedade, receptor) {
        if (propriedade !== 'connect') return Reflect.get(alvo, propriedade, receptor);
        return async () => {
          verificarCancelamento();
          const conexao = await alvo.connect();
          if (signal?.aborted) {
            conexao.release(true);
            throw new Error();
          }
          return new Proxy(conexao, {
            get(clienteAlvo, chave, clienteReceptor) {
              if (chave === 'query')
                return (...args: unknown[]) => {
                  verificarCancelamento();
                  return Reflect.apply(clienteAlvo.query, clienteAlvo, args);
                };
              const valor = Reflect.get(clienteAlvo, chave, clienteReceptor);
              return typeof valor === 'function' ? valor.bind(clienteAlvo) : valor;
            },
          });
        };
      },
    });
    // Menos idas e voltas, mesma transação e mesmos papéis. Antes eram 3 transações de 5
    // comandos em série — 15 idas e voltas, ~750 ms entre Ohio e Oregon, para ~5 ms de banco
    // (diagnóstico de 01/12/2026). Agora: os comandos FIXOS (BEGIN, prazo e papel) seguem
    // juntos numa mensagem do protocolo simples, e cada leitura de chave continua sendo uma
    // consulta parametrizada própria — nenhuma referência entra no texto do SQL. São
    // 4 + (uma por chave) idas e voltas: 6 no caso comum (cifra e HMAC).
    const referenciasCifra = [
      ...new Set([
        ...Object.values(referencias.referenciasCifra),
        referencias.referenciaHmac,
        ...entradas.map(([, referencia]) => referencia),
      ]),
    ];
    const referenciaAtestado = `ffcmapp.atestado.${keyIdAtestado}`;
    if (
      referenciasCifra.length === 0 ||
      referenciasCifra.length > 34 ||
      !referenciasCifra.every((referencia) => referenciaCifraValida.test(referencia)) ||
      !referenciaAtestadoValida.test(referenciaAtestado)
    )
      throw new Error();
    verificarCancelamento();
    cliente = await poolCancelavel.connect();
    // Três comandos numa mensagem só exigem o protocolo SIMPLES: é o que o `pg` usa para uma
    // consulta sem parâmetros e sem `queryMode: 'extended'`. Não acrescente parâmetros nem
    // `queryMode` aqui — no protocolo estendido o PostgreSQL recusa mais de um comando.
    // Provado contra o Supavisor em modo transação em 01/12/2026 (PR #111): papel e prazo
    // valem até o COMMIT, no mesmo backend, e voltam ao padrão depois dele.
    await cliente.query(
      "BEGIN; SET LOCAL statement_timeout = '10s'; SET LOCAL ROLE ffcmapp_vault_executor",
    );
    const lidas = new Map<string, unknown>();
    for (const referencia of referenciasCifra) {
      const leitura = await cliente.query(
        'select identidade.ler_chave_cifra_vault($1::text) as chave',
        [referencia],
      );
      if (leitura.rows.length !== 1) throw new Error();
      lidas.set(referencia, leitura.rows[0]?.chave);
    }
    await cliente.query('SET LOCAL ROLE ffcmapp_atestado_vault_executor');
    const resultado = await cliente.query(
      'select identidade.ler_chave_atestado_vault($1::text) as chave',
      [referenciaAtestado],
    );
    await cliente.query('COMMIT');
    // Executor em memória sobre o que já foi lido: decodificação, tamanho e recusa de
    // referência fora da lista continuam nas mesmas funções de antes.
    const executor: ExecutorCofreInterno = {
      async executar(_nome, { p_referencia }) {
        if (!lidas.has(p_referencia)) throw new Error();
        return lidas.get(p_referencia);
      },
    };
    const material = await carregarMaterialCriptograficoDoCofre(executor, referencias);
    verificarCancelamento();
    const chavesIdempotencia: Record<string, Uint8Array> = Object.create(null);
    const usados = [material.chaveHmac, ...Object.values(material.chavesDeCifra)];
    for (const [id, referencia] of entradas) {
      const anterior = await lerChaveCofre(executor, referencia);
      if (usados.some((existente) => existente.every((byte, indice) => byte === anterior[indice])))
        throw new Error();
      usados.push(anterior);
      chavesIdempotencia[id] = anterior;
    }
    verificarCancelamento();
    const chave = resultado.rows[0]?.chave;
    if (resultado.rows.length !== 1 || !(chave instanceof Uint8Array) || chave.length !== 32)
      throw new Error();
    if (
      entradas.length > 0 &&
      usados.some((existente) => existente.every((byte, indice) => byte === chave[indice]))
    )
      throw new Error();
    const cifra = criarCifraAutenticada(material);
    const atestador = criarAtestadorOperacao({ keyId: keyIdAtestado, chave });
    // HKDF separa o domínio da carteira da chave HMAC já mantida no Vault.
    // Rotacionar essa chave invalida cursores anteriormente emitidos.
    const cursor = await criarCursorCarteira(material.chaveHmac);
    destruir = false;
    return Object.freeze({
      cifra,
      atestador,
      cursor,
      chavesIdempotencia: Object.freeze(chavesIdempotencia),
    });
  } catch {
    throw new ErroCofreIndisponivel();
  } finally {
    cliente?.release(destruir);
  }
}
