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

type LeituraCofre = Awaited<ReturnType<typeof lerDoVault>>;
type CofreNativo = Omit<LeituraCofre, 'lidoEm'>;

/** Janela do material de chave por isolate (diagnóstico de 05/12/2026; plano de arquitetura de
 * 06/12/2026, etapa a). Cada `/api/*` abria uma transação de 4 + N idas e voltas ao Supavisor
 * só para reler as mesmas chaves. Guarda SOMENTE material derivado das referências do ambiente,
 * por destino do banco — nada de sessão, usuário, pedido ou dado de caso; a autorização continua
 * no banco a cada pedido.
 *
 * Regras (decisão do dono de 06/12/2026: revogação pode levar até 15 min):
 * - a janela de 60 s conta do início da primeira leitura de chave no Vault; carga que conclui
 *   com o material já vencido falha fechada, e erro de leitura nunca fica guardado;
 * - a janela limita a AQUISIÇÃO: o pedido usa o material que recebeu até terminar. O pior caso é
 *   60 s mais a duração do pedido, limitada pelo prazo da composição e pelo teto de parede da
 *   Edge Free (150 s), ou seja, até ~210 s, bem abaixo dos 15 min aceitos — sem guarda a cada uso;
 * - falha local de verificação (decifrar, abrir cursor) descarta a entrada para os próximos;
 * - uma carga em voo por chave; ela só é abortada quando todos os interessados cancelam, e a
 *   entrada abortada fica até devolver a conexão (nada de duas leituras simultâneas);
 * - relógio monotônico (`performance.now`) para a janela e o temporizador;
 * - entrada pronta vencida sai por temporizador que guarda só a chave e o número da entrada;
 *   cargas em voo nunca são expulsas, e o teto de 8 vale para entradas prontas. */
const JANELA_COFRE_MS = 60_000;
const MAXIMO_PRONTAS = 8;
type EntradaCofre = {
  numero: number;
  carga: Promise<CofreNativo>;
  valor?: CofreNativo;
  /** Início da leitura + janela; `Infinity` enquanto a carga está em voo. */
  expiraEm: number;
  /** Pedidos à espera da carga; quando todos cancelam, a carga também para. */
  interessados: number;
  /** Todos cancelaram: a carga foi abortada e a entrada fica até a conexão ser devolvida, para
   * que um pedido novo não abra uma segunda leitura da mesma combinação ao mesmo tempo. */
  encerrando: boolean;
  /** Saiu do cache por falha, vencimento ou descarte: não serve nem a quem já esperava. */
  invalidada: boolean;
  cancelar: AbortController;
  temporizador?: ReturnType<typeof setTimeout>;
};
const cacheCofre = new Map<string, EntradaCofre>();
/** Relógio monotônico: ajuste do relógio civil não pode fazer material vencido parecer recente. */
const agora = () => performance.now();
const destinosSemIdentidade = new WeakMap<object, string>();
let proximaEntrada = 0;

/** Só para testes: descarta o material guardado entre casos. */
export function esquecerCofreNativo(): void {
  for (const [chave, entrada] of [...cacheCofre]) remover(chave, entrada, true);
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

/** `invalidar` = falha, vencimento ou descarte; sem ele é só a expulsão pelo teto, e quem já
 * esperava a carga ainda recebe o material fresco. */
function remover(chave: string, entrada: EntradaCofre, invalidar: boolean) {
  if (invalidar) entrada.invalidada = true;
  if (cacheCofre.get(chave) === entrada) cacheCofre.delete(chave);
  if (entrada.temporizador !== undefined) clearTimeout(entrada.temporizador);
  entrada.temporizador = undefined;
}

function agendarDesvinculo(chave: string, entrada: EntradaCofre) {
  const numero = entrada.numero;
  // O callback só conhece a chave e o número: não mantém o material alcançável.
  const temporizador = setTimeout(
    () => {
      const atual = cacheCofre.get(chave);
      if (atual?.numero === numero) remover(chave, atual, true);
    },
    Math.max(0, entrada.expiraEm - agora()),
  );
  entrada.temporizador = temporizador;
  // Não segura o processo/isolate vivo só para limpar o cache.
  if (typeof temporizador === 'object' && temporizador && 'unref' in temporizador)
    (temporizador as { unref(): void }).unref();
  else if (typeof temporizador === 'number')
    (globalThis as { Deno?: { unrefTimer?(id: number): void } }).Deno?.unrefTimer?.(temporizador);
}

function limitarProntas() {
  const prontas = [...cacheCofre].filter(([, entrada]) => entrada.valor !== undefined);
  for (const [chave, entrada] of prontas.slice(0, Math.max(0, prontas.length - MAXIMO_PRONTAS)))
    remover(chave, entrada, false);
}

function vigente(chave: string, entrada: EntradaCofre): boolean {
  return (
    entrada.valor !== undefined && cacheCofre.get(chave) === entrada && entrada.expiraEm > agora()
  );
}

/** Entrada vigente: a guardada, a carga em voo da mesma chave ou uma carga nova. */
async function obterVigente(
  chave: string,
  ler: (sinal: AbortSignal) => Promise<LeituraCofre>,
  signal: AbortSignal | undefined,
): Promise<EntradaCofre> {
  for (;;) {
    if (signal?.aborted) throw new ErroCofreIndisponivel();
    let entrada = cacheCofre.get(chave);
    if (entrada && vigente(chave, entrada)) return entrada;
    if (entrada?.encerrando) {
      // Carga abortada ainda devolvendo a conexão: espera ela terminar e tenta de novo.
      await esperar(entrada.carga.then(nada, nada), signal);
      continue;
    }
    if (!entrada || entrada.valor !== undefined) {
      if (entrada) remover(chave, entrada, true);
      const cancelar = new AbortController();
      const nova: EntradaCofre = {
        numero: ++proximaEntrada,
        carga: ler(cancelar.signal).then(({ lidoEm, ...cofre }) => {
          // Conta do início da leitura; material que chega vencido não é entregue.
          nova.expiraEm = lidoEm + JANELA_COFRE_MS;
          if (nova.expiraEm <= agora()) throw new ErroCofreIndisponivel();
          return cofre;
        }),
        expiraEm: Number.POSITIVE_INFINITY,
        interessados: 0,
        encerrando: false,
        invalidada: false,
        cancelar,
      };
      entrada = nova;
      cacheCofre.set(chave, nova);
      nova.carga.then(
        (valor) => {
          if (cacheCofre.get(chave) !== nova) return;
          nova.valor = valor;
          agendarDesvinculo(chave, nova);
          limitarProntas();
        },
        () => remover(chave, nova, true),
      );
    }
    const atual = entrada;
    atual.interessados += 1;
    let desistir: (() => void) | undefined;
    let saiu = false;
    try {
      await Promise.race([
        atual.carga,
        new Promise<never>((_resolver, rejeitar) => {
          if (!signal) return;
          desistir = () => {
            saiu = true;
            atual.interessados -= 1;
            // Último interessado cancelou com a carga em voo: a conexão que chegar atrasada
            // não lê o Vault.
            if (atual.interessados === 0 && atual.valor === undefined) {
              atual.encerrando = true;
              atual.cancelar.abort();
            }
            rejeitar(new ErroCofreIndisponivel());
          };
          signal.addEventListener('abort', desistir, { once: true });
        }),
      ]);
    } finally {
      if (!saiu) atual.interessados -= 1;
      if (desistir) signal?.removeEventListener('abort', desistir);
    }
    // Quem já esperava recebe o resultado fresco, mesmo se o teto o tirou do cache; falha,
    // vencimento e descarte continuam recusando.
    if (atual.valor !== undefined && !atual.invalidada && atual.expiraEm > agora()) return atual;
  }
}

const nada = () => undefined;

/** Espera `promessa` ou o cancelamento do pedido, o que vier primeiro. */
async function esperar(promessa: Promise<unknown>, signal: AbortSignal | undefined) {
  if (!signal) return void (await promessa);
  let desistir: (() => void) | undefined;
  try {
    await Promise.race([
      promessa,
      new Promise<never>((_resolver, rejeitar) => {
        desistir = () => rejeitar(new ErroCofreIndisponivel());
        signal.addEventListener('abort', desistir, { once: true });
      }),
    ]);
  } finally {
    if (desistir) signal.removeEventListener('abort', desistir);
  }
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
  const entrada = await obterVigente(
    chave,
    (sinal) => lerDoVault(pool, referencias, keyIdAtestado, sinal, referenciasIdempotencia),
    signal,
  );
  const cofre = entrada.valor as CofreNativo;
  const descartarAoFalhar =
    <A extends unknown[], R>(operacao: (...argumentos: A) => Promise<R>) =>
    async (...argumentos: A): Promise<R> => {
      try {
        return await operacao(...argumentos);
      } catch (erro) {
        remover(chave, entrada, true);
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
