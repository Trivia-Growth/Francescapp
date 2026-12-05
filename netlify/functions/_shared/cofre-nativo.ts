import type {
  ClienteCofrePostgres,
  ConexaoCofrePostgres,
} from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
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

type CofreNativo = Awaited<ReturnType<typeof lerCofreNativo>>;

/** Janela do material de chave por isolate (diagnóstico de 05/12/2026, Nano em swap): cada
 * `/api/*` abria uma transação de 4 + N idas e voltas ao Supavisor só para reler as mesmas
 * chaves. Guarda SOMENTE material derivado das referências do ambiente — nada de sessão,
 * usuário, pedido ou dado de caso; autorização continua no banco a cada pedido. A rotação por
 * nova `key_id` muda a chave do cache e não espera a janela; a troca no lugar (HMAC, atestado)
 * vale em até 60 s, e uma falha de verificação (decifrar, abrir cursor) descarta a entrada. */
const JANELA_COFRE_MS = 60_000;
type EntradaCofre = {
  expiraEm: number;
  carga: Promise<CofreNativo>;
  /** Pedidos ainda à espera da carga; quando todos cancelam, a carga também para. */
  interessados: number;
  cancelar: AbortController;
  concluida: boolean;
};
const cacheCofre = new Map<string, EntradaCofre>();

/** Só para testes: descarta o material guardado entre casos. */
export function esquecerCofreNativo(): void {
  cacheCofre.clear();
}

/** O pool pertence ao chamador e exige identidade restrita, TLS verificado e prazos configurados. */
export async function carregarCofreNativo(
  pool: ConexaoCofrePostgres,
  referencias: ReferenciasCifraCofre,
  keyIdAtestado: string,
  signal?: AbortSignal,
  referenciasIdempotencia?: Readonly<Record<string, string>>,
) {
  if (signal?.aborted) throw new ErroCofreIndisponivel();
  let chaveCache: string;
  try {
    chaveCache = JSON.stringify([
      referencias.keyIdAtiva,
      Object.entries(referencias.referenciasCifra).sort(([a], [b]) => (a < b ? -1 : 1)),
      referencias.referenciaHmac,
      keyIdAtestado,
      Object.entries(referenciasIdempotencia ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)),
    ]);
  } catch {
    throw new ErroCofreIndisponivel();
  }
  const agora = Date.now();
  let entrada = cacheCofre.get(chaveCache);
  if (!entrada || entrada.expiraEm <= agora) {
    // Uma carga em voo por chave: a rajada de uma tela vira uma transação ao cofre, não 20.
    const cancelar = new AbortController();
    const nova: EntradaCofre = {
      expiraEm: agora + JANELA_COFRE_MS,
      carga: lerCofreNativo(
        pool,
        referencias,
        keyIdAtestado,
        cancelar.signal,
        referenciasIdempotencia,
      ),
      interessados: 0,
      cancelar,
      concluida: false,
    };
    entrada = nova;
    cacheCofre.set(chaveCache, nova);
    nova.carga.then(
      () => {
        nova.concluida = true;
      },
      () => {
        nova.concluida = true;
        if (cacheCofre.get(chaveCache) === nova) cacheCofre.delete(chaveCache);
      },
    );
  }
  const atual = entrada;
  atual.interessados += 1;
  let desistir: (() => void) | undefined;
  let cofre: CofreNativo;
  try {
    cofre = await Promise.race([
      atual.carga,
      new Promise<never>((_resolver, rejeitar) => {
        if (!signal) return;
        desistir = () => {
          // Último interessado cancelou com a carga ainda em voo: a conexão que chegar
          // atrasada é descartada sem consulta, como antes da janela.
          atual.interessados -= 1;
          if (atual.interessados === 0 && !atual.concluida) {
            if (cacheCofre.get(chaveCache) === atual) cacheCofre.delete(chaveCache);
            atual.cancelar.abort();
          }
          rejeitar(new ErroCofreIndisponivel());
        };
        signal.addEventListener('abort', desistir, { once: true });
      }),
    ]);
  } finally {
    if (desistir) signal?.removeEventListener('abort', desistir);
  }
  if (signal?.aborted) throw new ErroCofreIndisponivel();
  const descartar = () => {
    if (cacheCofre.get(chaveCache) === atual) cacheCofre.delete(chaveCache);
  };
  const aoFalhar =
    <A extends unknown[], R>(operacao: (...argumentos: A) => Promise<R>) =>
    async (...argumentos: A): Promise<R> => {
      try {
        return await operacao(...argumentos);
      } catch (erro) {
        descartar();
        throw erro;
      }
    };
  return Object.freeze({
    cifra: Object.freeze({ ...cofre.cifra, decifrar: aoFalhar(cofre.cifra.decifrar) }),
    atestador: cofre.atestador,
    cursor: Object.freeze({ ...cofre.cursor, abrir: aoFalhar(cofre.cursor.abrir) }),
    // Cópias: quem recebe pode zerar a chave depois de usar sem corromper o cache.
    chavesIdempotencia: Object.freeze(
      Object.fromEntries(
        Object.entries(cofre.chavesIdempotencia).map(([id, chave]) => [id, chave.slice()]),
      ) as Record<string, Uint8Array>,
    ),
  });
}

async function lerCofreNativo(
  pool: ConexaoCofrePostgres,
  referencias: ReferenciasCifraCofre,
  keyIdAtestado: string,
  signal: AbortSignal,
  referenciasIdempotencia?: Readonly<Record<string, string>>,
) {
  let cliente: ClienteCofrePostgres | undefined;
  let destruir = true;
  try {
    const verificarCancelamento = () => {
      if (signal.aborted) throw new Error();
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
    const conexao = await pool.connect();
    cliente = conexao;
    const consultar = (sql: string, parametros?: string[]) => {
      verificarCancelamento();
      return parametros === undefined ? conexao.query(sql) : conexao.query(sql, parametros);
    };
    // Três comandos numa mensagem só exigem o protocolo SIMPLES: é o que o `pg` usa para uma
    // consulta sem parâmetros e sem `queryMode: 'extended'`. Não acrescente parâmetros nem
    // `queryMode` aqui — no protocolo estendido o PostgreSQL recusa mais de um comando.
    // Provado contra o Supavisor em modo transação em 01/12/2026 (PR #111): papel e prazo
    // valem até o COMMIT, no mesmo backend, e voltam ao padrão depois dele.
    await consultar(
      "BEGIN; SET LOCAL statement_timeout = '10s'; SET LOCAL ROLE ffcmapp_vault_executor",
    );
    const lidas = new Map<string, unknown>();
    for (const referencia of referenciasCifra) {
      const leitura = await consultar(
        'select identidade.ler_chave_cifra_vault($1::text) as chave',
        [referencia],
      );
      if (leitura.rows.length !== 1) throw new Error();
      lidas.set(referencia, leitura.rows[0]?.chave);
    }
    await consultar('SET LOCAL ROLE ffcmapp_atestado_vault_executor');
    const resultado = await consultar(
      'select identidade.ler_chave_atestado_vault($1::text) as chave',
      [referenciaAtestado],
    );
    await consultar('COMMIT');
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
    await cliente?.release(destruir);
  }
}
