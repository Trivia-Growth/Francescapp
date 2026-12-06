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

type CofreNativo = Omit<Awaited<ReturnType<typeof lerCofreNativo>>, 'lidoEm'>;

/** Janela do material de chave por isolate (diagnóstico de 05/12/2026, Nano em swap): cada
 * `/api/*` abria uma transação de 4 + N idas e voltas ao Supavisor só para reler as mesmas
 * chaves. Guarda SOMENTE material derivado das referências do ambiente, por destino do banco —
 * nada de sessão, usuário, pedido ou dado de caso; autorização continua no banco a cada pedido.
 *
 * Limite conservador e conferido no USO (revisões do #258):
 * - a janela de 60 s conta do início da primeira leitura de chave no Vault, não do fim da
 *   carga; carga que conclui com o material já vencido falha fechada;
 * - cada operação com chave (cifra, atestado, cursor e o acesso às chaves de idempotência)
 *   confere a vigência imediatamente antes de usar e relê se vencida ou descartada, com o
 *   sinal do pedido;
 * - falha de verificação local (decifrar, abrir cursor) descarta a entrada;
 * - entrada pronta e vencida é desvinculada por temporizador que só guarda a chave e o número
 *   da entrada (nunca o material) e é cancelado quando a entrada sai antes; cargas em voo
 *   nunca são expulsas, e o teto de 8 vale para entradas prontas. */
const JANELA_COFRE_MS = 60_000;
const MAXIMO_PRONTAS = 8;
type EntradaCofre = {
  numero: number;
  carga: Promise<CofreNativo>;
  valor?: CofreNativo;
  /** Início da leitura + janela; `Infinity` enquanto a carga está em voo. */
  expiraEm: number;
  /** Pedidos ainda à espera da carga; quando todos cancelam, a carga também para. */
  interessados: number;
  cancelar: AbortController;
  temporizador?: ReturnType<typeof setTimeout>;
};
const cacheCofre = new Map<string, EntradaCofre>();
const destinosSemIdentidade = new WeakMap<object, string>();
let proximaEntrada = 0;

/** Só para testes: descarta o material guardado entre casos. */
export function esquecerCofreNativo(): void {
  for (const [chave, entrada] of [...cacheCofre]) remover(chave, entrada);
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

function remover(chave: string, entrada: EntradaCofre) {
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
      if (atual?.numero === numero) remover(chave, atual);
    },
    Math.max(0, entrada.expiraEm - Date.now()),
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
    remover(chave, entrada);
}

function vigente(chave: string, entrada: EntradaCofre | undefined): boolean {
  return (
    entrada?.valor !== undefined &&
    cacheCofre.get(chave) === entrada &&
    entrada.expiraEm > Date.now()
  );
}

type LeituraCofre = Awaited<ReturnType<typeof lerCofreNativo>>;

/** Devolve uma entrada vigente, entrando na carga em voo ou iniciando uma. */
async function obterVigente(
  chave: string,
  ler: (sinal: AbortSignal) => Promise<LeituraCofre>,
  signal: AbortSignal | undefined,
): Promise<EntradaCofre> {
  for (;;) {
    if (signal?.aborted) throw new ErroCofreIndisponivel();
    let entrada = cacheCofre.get(chave);
    if (entrada && vigente(chave, entrada)) return entrada;
    if (!entrada || entrada.valor !== undefined) {
      if (entrada) remover(chave, entrada);
      // Uma carga em voo por chave: a rajada de uma tela vira uma transação ao cofre, não 20.
      const cancelar = new AbortController();
      const nova: EntradaCofre = {
        numero: ++proximaEntrada,
        carga: ler(cancelar.signal).then(({ lidoEm, ...cofre }) => {
          // Conta do início da leitura; material que chega vencido não é entregue.
          nova.expiraEm = lidoEm + JANELA_COFRE_MS;
          if (nova.expiraEm <= Date.now()) throw new ErroCofreIndisponivel();
          return cofre;
        }),
        expiraEm: Number.POSITIVE_INFINITY,
        interessados: 0,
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
        () => remover(chave, nova),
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
            // Último interessado cancelou com a carga ainda em voo: a conexão que chegar
            // atrasada não lê o Vault, como antes da janela.
            if (atual.interessados === 0 && atual.valor === undefined) {
              remover(chave, atual);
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
    // Volta ao topo: confere a vigência depois da espera.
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
    lerCofreNativo(pool, referencias, keyIdAtestado, signal, referenciasIdempotencia),
  );
}

async function lerCofreNativo(
  pool: ConexaoCofrePostgres,
  referencias: ReferenciasCifraCofre,
  keyIdAtestado: string,
  signal?: AbortSignal,
  referenciasIdempotencia?: Readonly<Record<string, string>>,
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
  const ler = (sinal: AbortSignal) =>
    lerCofreNativo(pool, referencias, keyIdAtestado, sinal, referenciasIdempotencia);
  let ultima = await obterVigente(chave, ler, signal);
  const inicial = ultima.valor as CofreNativo;

  /** Executa `usar` com material vigente, conferido de forma síncrona logo antes do uso. */
  async function comVigente<R>(usar: (entrada: EntradaCofre, cofre: CofreNativo) => R): Promise<R> {
    for (;;) {
      if (!vigente(chave, ultima)) ultima = await obterVigente(chave, ler, signal);
      if (signal?.aborted) throw new ErroCofreIndisponivel();
      if (vigente(chave, ultima)) return usar(ultima, ultima.valor as CofreNativo);
    }
  }

  /** Métodos assíncronos que usam chave passam pela conferência de vigência; os demais
   * (`canonicalizar`, síncrono e sem chave) seguem diretos. */
  function envolver<P extends 'cifra' | 'atestador' | 'cursor'>(
    parte: P,
    comChave: readonly string[],
    descartarAoFalhar: readonly string[],
  ): CofreNativo[P] {
    const original = inicial[parte] as Readonly<Record<string, unknown>>;
    const desconhecido = Object.keys(original).find(
      (nome) =>
        typeof original[nome] === 'function' &&
        !comChave.includes(nome) &&
        nome !== 'canonicalizar',
    );
    // Método novo com chave não pode escapar da janela por esquecimento: falha fechada.
    if (desconhecido !== undefined) throw new ErroCofreIndisponivel();
    return Object.freeze({
      ...original,
      ...Object.fromEntries(
        comChave.map((nome) => [
          nome,
          async (...argumentos: unknown[]) => {
            const { entrada, operacao } = await comVigente((entrada, cofre) => ({
              entrada,
              // Invocado aqui, na mesma volta síncrona da conferência de vigência.
              operacao: (
                (cofre[parte] as Readonly<Record<string, unknown>>)[nome] as (
                  ...a: unknown[]
                ) => Promise<unknown>
              )(...argumentos),
            }));
            try {
              return await operacao;
            } catch (erro) {
              if (descartarAoFalhar.includes(nome)) remover(chave, entrada);
              throw erro;
            }
          },
        ]),
      ),
    }) as CofreNativo[P];
  }

  // Chaves de idempotência: cada acesso confere a vigência e entrega cópia (quem recebe pode
  // zerar a chave). Fora da janela o acesso falha fechado, sem reler: o consumidor lê as chaves
  // de forma síncrona (`Object.entries`) e não tem como esperar uma releitura.
  const chavesIdempotencia = Object.create(null) as Record<string, Uint8Array>;
  for (const id of Object.keys(inicial.chavesIdempotencia))
    Object.defineProperty(chavesIdempotencia, id, {
      enumerable: true,
      get() {
        if (!vigente(chave, ultima)) throw new ErroCofreIndisponivel();
        const valor = (ultima.valor as CofreNativo).chavesIdempotencia[id];
        if (!valor) throw new ErroCofreIndisponivel();
        return valor.slice();
      },
    });

  return Object.freeze({
    cifra: envolver('cifra', ['cifrar', 'decifrar', 'calcularHmac'], ['decifrar']),
    atestador: envolver('atestador', ['atestarEntrada', 'atestar'], []),
    cursor: envolver('cursor', ['emitir', 'abrir'], ['abrir']),
    chavesIdempotencia: Object.freeze(chavesIdempotencia),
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
    // A janela do cache conta daqui: início da primeira leitura de chave no Vault.
    const lidoEm = Date.now();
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
