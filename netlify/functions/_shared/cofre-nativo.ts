import type {
  ClienteCofrePostgres,
  ConexaoCofrePostgres,
} from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import { medirEtapa } from '../../../supabase/functions/_shared/cronometro-pedido.ts';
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

type CofreNativo = Omit<Awaited<ReturnType<typeof lerDoVault>>, 'lidoEm'>;

/** Janela do material de chave por isolate (diagnóstico de 05/12/2026; plano de arquitetura de
 * 06/12/2026, etapa a). Cada `/api/*` abria uma transação de 4 + N idas e voltas ao pooler só
 * para reler as mesmas chaves. Guarda SOMENTE material derivado das referências do ambiente,
 * por destino do banco — nada de sessão, usuário, pedido ou dado de caso; a autorização continua
 * no banco a cada pedido.
 *
 * Deliberadamente simples (coordenação, 06/12/2026): se a entrada tem menos de 60 s desde o
 * início da leitura no Vault (relógio monotônico), usa; senão lê de novo e grava. Erro de
 * leitura nunca grava nem serve material antigo (falha fechada). Sem coalescência: pedidos
 * simultâneos com a entrada vencida podem ler o Vault cada um — aceitável. A janela limita a
 * aquisição; o pedido usa o que recebeu até terminar (até ~210 s na Edge Free: 60 s + 150 s de
 * vida do worker), dentro dos 15 min aceitos pelo dono. Falha local de verificação (decifrar,
 * abrir cursor) descarta a entrada. No máximo 8 combinações; a vencida fica até ser relida,
 * expulsa pelo teto ou o isolate acabar. */
const JANELA_COFRE_MS = 60_000;
const MAXIMO_ENTRADAS = 8;
const cacheCofre = new Map<string, Readonly<{ cofre: CofreNativo; lidoEm: number }>>();
/** Relógio monotônico: ajuste do relógio civil não faz material vencido parecer recente. */
const agora = () => performance.now();
const destinosSemIdentidade = new WeakMap<object, string>();

/** Só para testes: descarta o material guardado entre casos. */
export function esquecerCofreNativo(): void {
  cacheCofre.clear();
}

/** Só para testes: quantas combinações estão retidas agora. */
export function entradasCofreNativo(): number {
  return cacheCofre.size;
}

/** Destino estável do banco, sem senha: conexões equivalentes compartilham a entrada; destinos
 * diferentes com os mesmos nomes de referência nunca. Conexão sem destino declarado fica com
 * entrada própria. */
function destinoDaConexao(pool: ConexaoCofrePostgres): string {
  const opcoes = (pool?.options ?? {}) as Readonly<Record<string, unknown>>;
  const { host, port, database, user } = opcoes;
  if (typeof host === 'string' && typeof user === 'string')
    return `${user}@${host}:${String(port)}/${String(database)}`;
  let unico = destinosSemIdentidade.get(pool);
  if (!unico) {
    unico = `conexao:${crypto.randomUUID()}`;
    destinosSemIdentidade.set(pool, unico);
  }
  return unico;
}

/** O pool pertence ao chamador e exige identidade restrita, TLS verificado e prazos configurados. */
export function carregarCofreNativo(
  pool: ConexaoCofrePostgres,
  referencias: ReferenciasCifraCofre,
  keyIdAtestado: string,
  signal?: AbortSignal,
  referenciasIdempotencia?: Readonly<Record<string, string>>,
) {
  return medirEtapa('cofre', () =>
    cofreDaJanela(pool, referencias, keyIdAtestado, signal, referenciasIdempotencia),
  );
}

async function cofreDaJanela(
  pool: ConexaoCofrePostgres,
  referencias: ReferenciasCifraCofre,
  keyIdAtestado: string,
  signal: AbortSignal | undefined,
  referenciasIdempotencia: Readonly<Record<string, string>> | undefined,
) {
  if (signal?.aborted) throw new ErroCofreIndisponivel();
  let chave: string;
  try {
    chave = JSON.stringify([
      destinoDaConexao(pool),
      referencias.keyIdAtiva,
      Object.entries(referencias.referenciasCifra).sort(([a], [b]) => (a < b ? -1 : 1)),
      referencias.referenciaHmac,
      keyIdAtestado,
      Object.entries(referenciasIdempotencia ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)),
    ]);
  } catch {
    throw new ErroCofreIndisponivel();
  }
  let guardada = cacheCofre.get(chave);
  if (!guardada || agora() - guardada.lidoEm >= JANELA_COFRE_MS) {
    cacheCofre.delete(chave);
    // Erro de leitura sobe daqui sem gravar nada.
    const { lidoEm, ...cofre } = await lerDoVault(
      pool,
      referencias,
      keyIdAtestado,
      signal,
      referenciasIdempotencia,
    );
    // Conta do início da leitura: material que chega vencido não é entregue nem guardado.
    if (agora() - lidoEm >= JANELA_COFRE_MS) throw new ErroCofreIndisponivel();
    guardada = Object.freeze({ cofre, lidoEm });
    cacheCofre.delete(chave);
    cacheCofre.set(chave, guardada);
    while (cacheCofre.size > MAXIMO_ENTRADAS) {
      const maisAntiga = cacheCofre.keys().next().value;
      if (maisAntiga === undefined) break;
      cacheCofre.delete(maisAntiga);
    }
  }
  const usada = guardada;
  const { cofre } = usada;
  const descartarAoFalhar =
    <A extends unknown[], R>(operacao: (...argumentos: A) => Promise<R>) =>
    async (...argumentos: A): Promise<R> => {
      try {
        return await operacao(...argumentos);
      } catch (erro) {
        if (cacheCofre.get(chave) === usada) cacheCofre.delete(chave);
        throw erro;
      }
    };
  return Object.freeze({
    cifra: Object.freeze({ ...cofre.cifra, decifrar: descartarAoFalhar(cofre.cifra.decifrar) }),
    atestador: cofre.atestador,
    cursor: Object.freeze({ ...cofre.cursor, abrir: descartarAoFalhar(cofre.cursor.abrir) }),
    // Cópias: quem recebe pode zerar a chave depois de usar sem corromper o cache.
    chavesIdempotencia: Object.freeze(
      Object.fromEntries(
        Object.entries(cofre.chavesIdempotencia).map(([id, valor]) => [id, valor.slice()]),
      ) as Record<string, Uint8Array>,
    ),
  });
}

async function lerDoVault(
  pool: ConexaoCofrePostgres,
  referencias: ReferenciasCifraCofre,
  keyIdAtestado: string,
  signal: AbortSignal | undefined,
  referenciasIdempotencia?: Readonly<Record<string, string>>,
) {
  let cliente: ClienteCofrePostgres | undefined;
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
    // A janela do cache conta daqui: início da primeira leitura de chave no Vault.
    const lidoEm = agora();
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
      lidoEm,
    });
  } catch {
    throw new ErroCofreIndisponivel();
  } finally {
    await cliente?.release(destruir);
  }
}
