import { useLayoutEffect, useSyncExternalStore } from 'react';

function observarRede(notificar: () => void) {
  window.addEventListener('online', notificar);
  window.addEventListener('offline', notificar);
  return () => {
    window.removeEventListener('online', notificar);
    window.removeEventListener('offline', notificar);
  };
}

function lerRede() {
  return window.navigator.onLine === false;
}

/** Aviso da casca (FR-071). A UI mantém apenas o estado da conexão. */
/** Estado do aparelho, não de um pedido: régua lateral para não se confundir com aviso de
 *  serviço nem com erro de requisição. */
const classeAviso =
  'mb-4 border-l-[3px] border-(--muted) bg-(--soft) px-[14px] py-3 text-(length:--texto-2) text-(--ink)';

export function EstadoDeRede() {
  const semRede = useSyncExternalStore(observarRede, lerRede);
  useLayoutEffect(() => {
    document.body.dataset.semRede = String(semRede);
    return () => {
      delete document.body.dataset.semRede;
    };
  }, [semRede]);

  return (
    // biome-ignore lint/a11y/useSemanticElements: a região anuncia a perda da conexão.
    <p id="estado-rede" className={classeAviso} role="status" aria-live="polite" hidden={!semRede}>
      {semRede
        ? 'Sem conexão. O conteúdo das áreas do aplicativo não é guardado no aparelho e volta a aparecer quando a rede voltar.'
        : ''}
    </p>
  );
}
