import { createContext } from 'react';

/** A decisão solicitada pela tela de recuperação continua acessível durante a espera. */
export const DialogoDaRecuperacao = createContext(false);

let bloqueados = false;
const ouvintes = new Set<() => void>();

export function bloquearDialogosDaSessao(bloquear: boolean): void {
  if (bloqueados === bloquear) return;
  bloqueados = bloquear;
  for (const ouvir of ouvintes) ouvir();
}

export function dialogosDaSessaoBloqueados(): boolean {
  return bloqueados;
}

export function assinarBloqueioDosDialogos(ouvir: () => void): () => void {
  ouvintes.add(ouvir);
  return () => {
    ouvintes.delete(ouvir);
  };
}
