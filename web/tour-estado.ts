import { useSyncExternalStore } from 'react';
import type { Tour } from '../packages/contracts/src/tour.js';

/** Estado compartilhado do tour entre a montagem (que consulta o servidor) e quem oferece
 * "Rever o tour" em "Como funciona". Só guarda qual tour é da pessoa e se o interruptor está
 * ligado; a marca de conclusão mora no servidor. */
export type EstadoTourLocal = { disponivel: Tour | null };

let atual: EstadoTourLocal = { disponivel: null };
const ouvintes = new Set<() => void>();

export const eventoReabrirTour = 'ffcm:tour-reabrir';

export function definirTourDisponivel(tour: Tour | null): void {
  if (atual.disponivel === tour) return;
  atual = { disponivel: tour };
  for (const ouvinte of ouvintes) ouvinte();
}

export function useTourDisponivel(): Tour | null {
  return useSyncExternalStore(
    (aoMudar) => {
      ouvintes.add(aoMudar);
      return () => ouvintes.delete(aoMudar);
    },
    () => atual.disponivel,
    () => null,
  );
}

export function pedirReaberturaDoTour(): void {
  window.dispatchEvent(new Event(eventoReabrirTour));
}
