/**
 * Lado da página da casca offline (FR-071).
 *
 * Três responsabilidades, todas testáveis sem `ServiceWorkerGlobalScope`:
 * registrar o worker sem quebrar quem não o suporta, limpar o aparelho no encerramento de
 * sessão (D3) e dizer, sem rodeio, quando o conteúdo não está disponível por falta de rede (D2).
 *
 * As regras do próprio worker estão em `public/casca-regras.js`.
 */

/** Endereço do worker. É também o endereço que a reversão sobrescreve (tarefa 1.6). */
export const ENDERECO_WORKER = '/sw.js';

/** Preferência do navegador, sem identificação nem conteúdo de sessão (FR-071). */
export const PREFERENCIA_AVISO_INSTALACAO = 'ffcm:instalacao:dispensado';
/** "Agora não" no convite dos avisos no aparelho (item 36): não reaparece neste navegador. */
export const PREFERENCIA_CONVITE_AVISOS = 'ffcm:avisos-aparelho:dispensado';

/**
 * Chaves que sobrevivem ao encerramento de sessão em `localStorage`.
 *
 * São marcadores de operação externa sem confirmação: guardam que um envio ao Google Calendar
 * pode ter sido aplicado sem resposta, para avisar a pessoa na entrada seguinte. Apagá-los
 * removeria um aviso de segurança existente. Não contêm conteúdo de caso nem identificador de
 * sessão.
 *
 * O prefixo inclui os dois-pontos de propósito: só sobrevive a chave que identifica o usuário
 * dono do marcador, que é lida apenas por ele. O marcador antigo sem usuário
 * (`ffcm-agenda-operacao-incerta`, sem sufixo) é apagado: ele apareceria para a próxima pessoa
 * no mesmo aparelho, e o cenário "Segunda pessoa no mesmo aparelho" não admite isso.
 */
export const PREFIXOS_PRESERVADOS = [
  'ffcm-agenda-operacao-incerta:',
  'ffcm-agenda-desconexao-incerta:',
];

export type ResultadoRegistro = 'registrada' | 'sem-suporte' | 'falhou';

/**
 * Registra o service worker. Sem suporte, em contexto inseguro ou com falha de registro, a
 * aplicação continua igual: nada é mostrado e nada é bloqueado (cenário "Falha ao instalar não
 * bloqueia o uso").
 */
/* Trusted Types não está nos tipos padrão do DOM. A forma mínima que usamos: */
type FabricaConfiavel = { createScriptURL(entrada: string): string };
type RegistroTrustedTypes = {
  createPolicy(
    nome: string,
    regras: { createScriptURL(entrada: string): string },
  ): FabricaConfiavel;
};

/** Nome da política, declarado na CSP de `web/index.html`. Precisa bater exatamente. */
export const NOME_POLITICA = 'ffcm-casca';

/* Por que esta política existe, e por que ela é estreita.
 *
 * Medido em Chromium em 25/11/2026: com `trusted-types 'none'` na CSP, o navegador
 * recusava `container.register('/sw.js')` com "This document requires 'TrustedScriptURL'
 * assignment". O `catch` abaixo devolvia `'falhou'` sem avisar ninguém, então FR-071
 * estava MORTO em produção e nada na tela dizia isso. Um recurso inteiro desligado em
 * silêncio é pior que um recurso quebrado com erro.
 *
 * A saída não é afrouxar a diretiva. `require-trusted-types-for 'script'` continua
 * valendo; o que muda é que existe UMA política nomeada, que mina exatamente um endereço
 * e recusa qualquer outro — provado em navegador, inclusive a recusa. Como não há
 * `'allow-duplicates'` e a política é criada na primeira chamada, o nome fica tomado logo
 * no começo: uma segunda tentativa de criar `ffcm-casca` lança.
 *
 * Isso é mais apertado, na prática, do que remover a diretiva, e devolve o recurso.
 *
 * A lembrança é POR JANELA, não por módulo: criar a mesma política duas vezes lança, e a
 * janela é quem de fato possui o registro. Guardar num `let` de módulo parecia equivalente
 * e não é — em teste, uma janela sem Trusted Types contaminava a seguinte. */
const politicas = new WeakMap<object, FabricaConfiavel | null>();

function enderecoConfiavel(janela: Window & { trustedTypes?: RegistroTrustedTypes }): string {
  let politica = politicas.get(janela);
  if (politica === undefined) {
    const registro = janela.trustedTypes;
    politica =
      registro === undefined
        ? null
        : registro.createPolicy(NOME_POLITICA, {
            createScriptURL(entrada) {
              // Único endereço aceito. Qualquer outro é recusado, inclusive por quem
              // conseguisse executar script nesta origem.
              if (entrada !== ENDERECO_WORKER) {
                throw new Error('Endereço de worker não autorizado.');
              }
              return entrada;
            },
          });
    politicas.set(janela, politica);
  }
  return politica === null ? ENDERECO_WORKER : politica.createScriptURL(ENDERECO_WORKER);
}

export async function registrarCascaOffline(
  navegador: Navigator = navigator,
  janela: Window & { trustedTypes?: RegistroTrustedTypes } = globalThis as never,
  aoRegistrar?: (registro: ServiceWorkerRegistration) => void,
): Promise<ResultadoRegistro> {
  const container = (navegador as Partial<Navigator>).serviceWorker;
  if (!container || typeof container.register !== 'function') return 'sem-suporte';
  try {
    const registro = await container.register(enderecoConfiavel(janela), {
      scope: '/',
      updateViaCache: 'none',
    });
    if (registro) aoRegistrar?.(registro);
    return 'registrada';
  } catch {
    return 'falhou';
  }
}

/** Cancela o registro do escopo da casca nesta origem. */
export async function desregistrarCascaOffline(navegador: Navigator = navigator): Promise<boolean> {
  const container = (navegador as Partial<Navigator>).serviceWorker;
  if (!container || typeof container.getRegistrations !== 'function') return false;
  try {
    const registros = await container.getRegistrations();
    const escopo = new URL('/', window.location.origin).href;
    for (const registro of registros) if (registro.scope === escopo) await registro.unregister();
    return true;
  } catch {
    return false;
  }
}

/** Interruptor de reversão. Sessão e demais recursos locais seguem disponíveis. */
export async function desativarCascaOffline(): Promise<void> {
  await desregistrarCascaOffline();
  try {
    const nomes = await window.caches?.keys();
    await Promise.all(
      (nomes ?? [])
        .filter((nome) => nome.startsWith('ffcm-casca-'))
        .map((nome) => window.caches.delete(nome)),
    );
  } catch {
    // Há navegadores que não permitem acesso ao CacheStorage.
  }
}

export type RelatorioLimpeza = {
  sessionStorage: boolean;
  localStorage: boolean;
  caches: boolean;
  indexedDB: boolean;
  preservadas: string[];
};

type JanelaLimpavel = {
  sessionStorage?: Storage;
  localStorage?: Storage;
  caches?: CacheStorage;
  indexedDB?: IDBFactory;
};

function chavesDe(armazenamento: Storage): string[] {
  const chaves: string[] = [];
  for (let indice = 0; indice < armazenamento.length; indice += 1) {
    const chave = armazenamento.key(indice);
    if (chave !== null) chaves.push(chave);
  }
  return chaves;
}

/**
 * Apaga o que a aplicação mantém no aparelho: `sessionStorage` inteiro, `localStorage` menos os
 * marcadores de `PREFIXOS_PRESERVADOS` e a preferência de instalação, todos os caches da origem
 * e todos os bancos IndexedDB.
 *
 * Cada parte falha fechada e isolada: um armazenamento indisponível não impede a limpeza dos
 * outros. O relatório diz o que foi efetivamente limpo, e é o que os testes conferem.
 */
export async function limparAparelho(
  janela: JanelaLimpavel = globalThis as JanelaLimpavel,
): Promise<RelatorioLimpeza> {
  const relatorio: RelatorioLimpeza = {
    sessionStorage: false,
    localStorage: false,
    caches: false,
    indexedDB: false,
    preservadas: [],
  };
  try {
    janela.sessionStorage?.clear();
    relatorio.sessionStorage = true;
  } catch {
    /* falha fechada: sem armazenamento não há o que apagar aqui */
  }
  try {
    const local = janela.localStorage;
    if (local) {
      for (const chave of chavesDe(local)) {
        if (
          chave === PREFERENCIA_AVISO_INSTALACAO ||
          chave === PREFERENCIA_CONVITE_AVISOS ||
          PREFIXOS_PRESERVADOS.some((prefixo) => chave.startsWith(prefixo))
        )
          relatorio.preservadas.push(chave);
        else local.removeItem(chave);
      }
      relatorio.localStorage = true;
    }
  } catch {
    /* falha fechada */
  }
  try {
    const armazem = janela.caches;
    if (armazem) {
      for (const nome of await armazem.keys()) await armazem.delete(nome);
      relatorio.caches = true;
    }
  } catch {
    /* falha fechada */
  }
  try {
    const bancos = janela.indexedDB;
    if (bancos && typeof bancos.databases === 'function') {
      for (const banco of await bancos.databases())
        if (banco.name) bancos.deleteDatabase(banco.name);
      relatorio.indexedDB = true;
    }
  } catch {
    /* falha fechada */
  }
  return relatorio;
}
