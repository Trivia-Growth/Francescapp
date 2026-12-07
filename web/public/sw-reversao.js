/**
 * Worker de reversão (FR-071, design — Migration Plan).
 *
 * Retirar o código do service worker não remove o worker já instalado no aparelho: o que estava
 * instalado continua respondendo até ser substituído. Reverter é publicar **este** conteúdo no
 * mesmo endereço do worker anterior (`/sw.js`). O navegador busca o endereço registrado, encontra
 * este script, ativa-o, ele apaga os caches da casca e cancela o próprio registro.
 * As páginas abertas continuam no lugar para preservar edições em andamento.
 *
 * O procedimento para uma pessoa executar está em
 * `openspec/changes/pwa-e-avisos-no-app/tasks.md`, tarefa 1.6.
 */
((escopo) => {
  /**
   * @param {{ caches: CacheStorage, registration: { unregister: () => unknown } }} escopoWorker
   */
  async function reverter(escopoWorker) {
    try {
      const nomes = await escopoWorker.caches.keys();
      await Promise.all(
        nomes
          .filter((nome) => nome.startsWith('ffcm-casca-'))
          .map((nome) => escopoWorker.caches.delete(nome)),
      );
    } finally {
      await escopoWorker.registration.unregister();
    }
  }

  escopo.CascaReversao = { reverter };

  if (typeof escopo.skipWaiting === 'function') {
    escopo.addEventListener('install', (evento) => evento.waitUntil(escopo.skipWaiting()));
    escopo.addEventListener('activate', (evento) => evento.waitUntil(reverter(escopo)));
  }
})(typeof self === 'undefined' ? globalThis : self);
