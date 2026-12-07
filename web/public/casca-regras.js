/**
 * Regras da casca offline (FR-071, design D1/D2/D4).
 *
 * Arquivo carregado de dois jeitos: pelo `importScripts` de `sw.js`, dentro do service worker,
 * e por `import` nos testes, onde `self` é a janela do jsdom. Por isso nada aqui toca em
 * `ServiceWorkerGlobalScope`: o escopo entra como argumento em todas as funções, e o worker é
 * só uma casca fina que amarra os eventos.
 *
 * A lista do que pode ser guardado é fechada (D1): documento da casca, scripts, estilos, fontes
 * e ícones da mesma origem. Qualquer outra coisa — e explicitamente tudo sob `/api/` — não é
 * interceptada: o worker não chama `respondWith`, e o pedido segue para a rede como se o worker
 * não existisse. Rota nova nasce fora do cache.
 */
((escopo) => {
  /** Trocar esta versão descarta os caches anteriores na ativação (D4). */
  const PREFIXO_CACHE = 'ffcm-casca-';
  const VERSAO = `${PREFIXO_CACHE}${escopo.FFCM_BUILD || 'dev-v3'}`;

  /** Documentos que a casca pode servir. Nenhum outro documento é interceptado. */
  const DOCUMENTOS_DA_CASCA = ['/', '/index.html'];

  /** Prefixo das rotas de API. Nunca interceptado, nunca guardado, sem resposta de reserva. */
  const PREFIXO_API = '/api/';

  /** Só os nomes com hash gerados pelo Vite admitem leitura do cache antes da rede. */
  const ASSET_COM_HASH =
    /^\/assets\/[\w-]+-[\w-]{8,}\.(?:m?js|css|woff2|ttf|png|jpe?g|webp|svg|ico)$/i;
  const ESTATICOS_SEM_HASH = [
    '/manifest.webmanifest',
    '/icones/ffcm-180.png',
    '/icones/ffcm-192.png',
    '/icones/ffcm-512.png',
  ];

  /**
   * Recursos buscados já na instalação. Só nomes estáveis: os scripts e estilos construídos
   * recebem nome com resumo, desconhecido aqui, e entram no cache na primeira visita com rede.
   */
  const RECURSOS_INICIAIS = [
    '/index.html',
    ...ESTATICOS_SEM_HASH,
    ...(escopo.FFCM_RECURSOS_BUILD || []),
  ];

  /**
   * Decide o que fazer com um pedido.
   *
   * @param {{ method?: string, url: string, mode?: string, destination?: string }} pedido
   * @param {string} origem origem da aplicação (`self.location.origin`)
   * @returns {'ignorar' | 'casca' | 'imutavel' | 'estatico'} `ignorar` significa não chamar `respondWith`.
   */
  function decidir(pedido, origem) {
    if ((pedido.method || 'GET').toUpperCase() !== 'GET') return 'ignorar';
    let endereco;
    try {
      endereco = new URL(pedido.url, origem);
    } catch {
      return 'ignorar';
    }
    if (endereco.origin !== origem) return 'ignorar';
    if (endereco.pathname.startsWith(PREFIXO_API)) return 'ignorar';
    // Variação por consulta não é recurso estático: some do cache por não ser identificável.
    if (endereco.search !== '') return 'ignorar';
    if (pedido.mode === 'navigate' || pedido.destination === 'document')
      return DOCUMENTOS_DA_CASCA.includes(endereco.pathname) ? 'casca' : 'ignorar';
    if (ASSET_COM_HASH.test(endereco.pathname)) return 'imutavel';
    return ESTATICOS_SEM_HASH.includes(endereco.pathname) ? 'estatico' : 'ignorar';
  }

  /** Uma resposta só é guardada se for da própria origem, completa e bem-sucedida. */
  function podeGuardar(resposta) {
    return Boolean(
      resposta?.ok && resposta.status === 200 && resposta.type !== 'opaque' && !resposta.redirected,
    );
  }

  /**
   * O primeiro worker ativa naturalmente. Uma atualização espera o comando da página.
   */
  async function instalar(escopoWorker) {
    const cache = await escopoWorker.caches.open(VERSAO);
    await cache.addAll(
      RECURSOS_INICIAIS.map(
        (url) =>
          new Request(new URL(url, escopoWorker.location.origin), {
            cache: 'reload',
            redirect: 'error',
          }),
      ),
    );
  }

  /**
   * Ativação: descarta caches de versões anteriores e assume as páginas já abertas (D4).
   * @param {{ caches: CacheStorage, clients: { claim: () => unknown } }} escopoWorker
   */
  async function ativar(escopoWorker) {
    const nomes = await escopoWorker.caches.keys();
    await Promise.all(
      nomes
        .filter((nome) => nome.startsWith(PREFIXO_CACHE) && nome !== VERSAO)
        .map((nome) => escopoWorker.caches.delete(nome)),
    );
    await escopoWorker.clients.claim();
  }

  /**
   * Resposta para um pedido já classificado como `casca` ou `estatico`.
   * @param {{ caches: CacheStorage, fetch: typeof fetch }} escopoWorker
   */
  async function responder(escopoWorker, pedido, decisao) {
    const cache = await escopoWorker.caches.open(VERSAO).catch(() => null);
    const chave = decisao === 'casca' ? '/index.html' : pedido;
    if (decisao === 'imutavel') {
      const guardado = await cache?.match(chave);
      if (guardado) return guardado;
    }
    let daRede;
    try {
      daRede = await escopoWorker.fetch(
        pedido,
        decisao === 'imutavel' ? undefined : { cache: 'no-store' },
      );
    } catch (erro) {
      const guardado = await cache?.match(chave);
      if (guardado) return guardado;
      throw erro;
    }
    // O servidor pode devolver o HTML de fallback para uma URL de asset que já foi removida.
    if (
      podeGuardar(daRede) &&
      (decisao === 'casca' || !daRede.headers.get('content-type')?.includes('text/html'))
    )
      await cache?.put(chave, daRede.clone()).catch(() => undefined);
    return daRede;
  }

  /**
   * Trata um `fetch` do worker. Devolve a decisão para que ela seja observável em teste.
   *
   * Quando a decisão é `ignorar` — todo `/api/`, todo pedido de outra origem, tudo que não é
   * recurso estático da lista — nada acontece: `respondWith` não é chamado, o cache não é aberto
   * e o pedido segue para a rede como se o worker não existisse.
   */
  function tratarFetch(escopoWorker, evento) {
    const decisao = decidir(evento.request, escopoWorker.location.origin);
    if (decisao === 'ignorar') return 'ignorar';
    evento.respondWith(responder(escopoWorker, evento.request, decisao));
    return decisao;
  }

  escopo.CascaRegras = {
    VERSAO,
    RECURSOS_INICIAIS,
    DOCUMENTOS_DA_CASCA,
    PREFIXO_API,
    decidir,
    podeGuardar,
    tratarFetch,
    instalar,
    ativar,
    responder,
  };
})(typeof self === 'undefined' ? globalThis : self);
