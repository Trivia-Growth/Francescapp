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
 * chaves. Guarda SOMENTE material derivado das referências do ambiente, por destino do banco —
 * nada de sessão, usuário, pedido ou dado de caso; autorização continua no banco a cada pedido.
 *
 * O limite vale para o USO, não só para a aquisição: cada operação de cifra, atestado e cursor
 * confere se o material lido do Vault tem menos de 60 s e continua vigente; senão relê (ou
 * entra na releitura em voo) antes de operar. Falha de verificação local (decifrar, abrir
 * cursor) descarta a entrada. Entrada vencida é desvinculada por temporizador, sem depender
 * de nova requisição. */
const JANELA_COFRE_MS = 60_000;
const MAXIMO_ENTRADAS = 8;
type EntradaCofre = {
  /** Instante de leitura do Vault + janela; `Infinity` enquanto a carga está em voo. */
  expiraEm: number;
  carga: Promise<CofreNativo>;
  valor?: CofreNativo;
  /** Pedidos ainda à espera da carga; quando todos cancelam, a carga também para. */
  interessados: number;
  cancelar: AbortController;
};
const cacheCofre = new Map<string, EntradaCofre>();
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

function desvincularAoVencer(chave: string, entrada: EntradaCofre) {
  const temporizador: unknown = setTimeout(
    () => {
      if (cacheCofre.get(chave) === entrada) cacheCofre.delete(chave);
    },
    Math.max(0, entrada.expiraEm - Date.now()),
  );
  // Não segura o processo/isolate vivo só para limpar o cache.
  if (typeof temporizador === 'object' && temporizador && 'unref' in temporizador)
    (temporizador as { unref(): void }).unref();
  else if (typeof temporizador === 'number')
    (globalThis as { Deno?: { unrefTimer?(id: number): void } }).Deno?.unrefTimer?.(temporizador);
}

function vigente(chave: string, entrada: EntradaCofre | undefined): entrada is EntradaCofre {
  return (
    entrada !== undefined && cacheCofre.get(chave) === entrada && entrada.expiraEm > Date.now()
  );
}

/** Devolve material com menos de 60 s desde a leitura do Vault, relendo quando preciso. */
async function obterMaterial(
  chave: string,
  ler: (sinal: AbortSignal) => Promise<CofreNativo>,
  signal: AbortSignal | undefined,
): Promise<{ entrada: EntradaCofre; cofre: CofreNativo }> {
  for (;;) {
    if (signal?.aborted) throw new ErroCofreIndisponivel();
    let entrada = cacheCofre.get(chave);
    if (vigente(chave, entrada) && entrada.valor) return { entrada, cofre: entrada.valor };
    if (!vigente(chave, entrada)) {
      // Uma carga em voo por chave: a rajada de uma tela vira uma transação ao cofre, não 20.
      const cancelar = new AbortController();
      const nova: EntradaCofre = {
        expiraEm: Number.POSITIVE_INFINITY,
        carga: ler(cancelar.signal),
        interessados: 0,
        cancelar,
      };
      entrada = nova;
      cacheCofre.set(chave, nova);
      while (cacheCofre.size > MAXIMO_ENTRADAS) {
        const maisAntiga = cacheCofre.keys().next().value;
        if (maisAntiga === undefined) break;
        cacheCofre.delete(maisAntiga);
      }
      nova.carga.then(
        (valor) => {
          nova.valor = valor;
          nova.expiraEm = Date.now() + JANELA_COFRE_MS;
          desvincularAoVencer(chave, nova);
        },
        () => {
          if (cacheCofre.get(chave) === nova) cacheCofre.delete(chave);
        },
      );
    }
    const atual = entrada as EntradaCofre;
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
            if (atual.interessados === 0 && !atual.valor) {
              if (cacheCofre.get(chave) === atual) cacheCofre.delete(chave);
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
    // Volta ao topo: confere vigência depois da espera (a carga pode ter sido descartada).
  }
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
  const inicial = await obterMaterial(chave, ler, signal);
  let ultimo = inicial;

  /** Material vigente no momento do USO; a releitura não herda o sinal do pedido original. */
  const material = async () => {
    if (!vigente(chave, ultimo.entrada)) ultimo = await obterMaterial(chave, ler, undefined);
    return ultimo;
  };
  const descartar = (entrada: EntradaCofre) => {
    if (cacheCofre.get(chave) === entrada) cacheCofre.delete(chave);
  };
  /** Métodos assíncronos que usam chave passam pela conferência de vigência; os demais
   * (ex.: `canonicalizar`, síncrono e sem chave) seguem diretos. */
  function envolver<P extends 'cifra' | 'atestador' | 'cursor'>(
    parte: P,
    comChave: readonly string[],
    descartarAoFalhar: readonly string[],
  ): CofreNativo[P] {
    const original = inicial.cofre[parte] as Readonly<Record<string, unknown>>;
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
            const { entrada, cofre } = await material();
            const metodo = (cofre[parte] as Readonly<Record<string, unknown>>)[nome] as (
              ...a: unknown[]
            ) => Promise<unknown>;
            try {
              return await metodo(...argumentos);
            } catch (erro) {
              if (descartarAoFalhar.includes(nome)) descartar(entrada);
              throw erro;
            }
          },
        ]),
      ),
    }) as CofreNativo[P];
  }
  return Object.freeze({
    cifra: envolver('cifra', ['cifrar', 'decifrar', 'calcularHmac'], ['decifrar']),
    atestador: envolver('atestador', ['atestarEntrada', 'atestar'], []),
    cursor: envolver('cursor', ['emitir', 'abrir'], ['abrir']),
    // Cópias: quem recebe pode zerar a chave depois de usar sem corromper o cache. São valores
    // brutos lidos por quem consome logo em seguida (mesmo pedido), dentro da janela.
    chavesIdempotencia: Object.freeze(
      Object.fromEntries(
        Object.entries(inicial.cofre.chavesIdempotencia).map(([id, valor]) => [id, valor.slice()]),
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
