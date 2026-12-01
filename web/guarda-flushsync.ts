import { afterEach, expect } from 'vitest';

/* Guarda de todos os testes da Web: `flushSync` chamado de dentro de um efeito do React não
 * aplica o lote e só avisa no console ("flushSync was called from inside a lifecycle
 * method"). O aviso passava calado em Solicitações, Linha do tempo, Acesso da família e
 * Substituição de CM (limpeza final, fatia 10). Aqui ele vira falha do teste que o emitiu. */
const avisos: string[] = [];
const original = console.error.bind(console);
console.error = (...argumentos: unknown[]) => {
  const texto = argumentos.map(String).join(' ');
  if (texto.includes('flushSync was called from inside a lifecycle method')) avisos.push(texto);
  original(...argumentos);
};

afterEach(() => {
  const emitidos = avisos.splice(0);
  expect(emitidos, 'flushSync chamado dentro de efeito do React').toEqual([]);
});
