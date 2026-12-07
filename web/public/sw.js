/**
 * Service worker do FFCMApp (FR-071). Casca fina: toda decisão está em `casca-regras.js`,
 * que é testável fora do worker. Script clássico de propósito — `importScripts` funciona em
 * todos os navegadores alvo, inclusive no Safari do iPhone, sem depender de worker de módulo.
 *
 * Nada aqui guarda resposta autenticada: quando a decisão é `ignorar`, `respondWith` não é
 * chamado e o pedido segue para a rede sem passar pelo worker.
 */
importScripts('./casca-regras.js', './avisos-aparelho-sw.js');

const regras = self.CascaRegras;
const avisos = self.AvisosAparelho;

self.addEventListener('install', (evento) => {
  evento.waitUntil(regras.instalar(self));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(regras.ativar(self));
});

self.addEventListener('fetch', (evento) => {
  regras.tratarFetch(self, evento);
});

self.addEventListener('message', (evento) => {
  if (
    evento.data === 'ATIVAR_NOVA_CASCA' &&
    evento.origin === self.location.origin &&
    evento.source?.type === 'window'
  )
    evento.waitUntil(self.skipWaiting());
});

// Avisos no aparelho (item 36): só mostrar e abrir. Nenhuma decisão de cache passa por aqui.
self.addEventListener('push', (evento) => {
  evento.waitUntil(avisos.mostrar(self, evento.data));
});

self.addEventListener('notificationclick', (evento) => {
  evento.waitUntil(avisos.abrir(self, evento.notification));
});
