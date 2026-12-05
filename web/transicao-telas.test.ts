// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cancelarTransicao, comTransicao } from './transicao-telas.js';

type Falsa = {
  finished: Promise<void>;
  skipTransition: ReturnType<typeof vi.fn>;
  terminar: () => void;
};

function instalar(reduzido = false) {
  const criadas: Falsa[] = [];
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: reduzido }),
  });
  Object.defineProperty(document, 'startViewTransition', {
    configurable: true,
    value: vi.fn((troca: () => void) => {
      let terminar = () => {};
      const finished = new Promise<void>((resolver) => {
        terminar = resolver;
      });
      const falsa: Falsa = { finished, skipTransition: vi.fn(() => terminar()), terminar };
      criadas.push(falsa);
      troca();
      return falsa;
    }),
  });
  return criadas;
}

beforeEach(() => {
  delete document.documentElement.dataset.transicao;
});
afterEach(() => {
  cancelarTransicao();
  // biome-ignore lint/performance/noDelete: restaura o ambiente sem a API.
  delete (document as { startViewTransition?: unknown }).startViewTransition;
});

it('sem suporte, a troca roda na hora e nada é marcado', () => {
  const troca = vi.fn();
  comTransicao(troca);
  expect(troca).toHaveBeenCalledOnce();
  expect(document.documentElement.dataset.transicao).toBeUndefined();
});

it('com movimento reduzido, não abre transição e troca na hora', () => {
  instalar(true);
  const troca = vi.fn();
  comTransicao(troca);
  expect(troca).toHaveBeenCalledOnce();
  expect(document.startViewTransition).not.toHaveBeenCalled();
});

it('com suporte, a troca vai dentro da transição e a marca sai ao terminar', async () => {
  const criadas = instalar();
  const troca = vi.fn();
  comTransicao(troca);
  expect(troca).toHaveBeenCalledOnce();
  expect(document.documentElement.dataset.transicao).toBe('');
  criadas[0]?.terminar();
  await criadas[0]?.finished;
  await Promise.resolve();
  expect(document.documentElement.dataset.transicao).toBeUndefined();
});

it('cancelar descarta a imagem da tela anterior no ato (fim da sessão)', async () => {
  const criadas = instalar();
  comTransicao(() => {});
  cancelarTransicao();
  expect(criadas[0]?.skipTransition).toHaveBeenCalledOnce();
  await criadas[0]?.finished;
  await Promise.resolve();
  expect(document.documentElement.dataset.transicao).toBeUndefined();
});

it('uma segunda navegação encerra a primeira e a marca vale para a nova', async () => {
  const criadas = instalar();
  comTransicao(() => {});
  comTransicao(() => {});
  expect(criadas[0]?.skipTransition).toHaveBeenCalledOnce();
  await criadas[0]?.finished;
  await Promise.resolve();
  // A primeira terminar não pode apagar a marca da segunda.
  expect(document.documentElement.dataset.transicao).toBe('');
});

it('uma troca ainda não executada não roda depois de cancelar (fim da sessão)', () => {
  const chamadas: Array<() => void> = [];
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false }),
  });
  Object.defineProperty(document, 'startViewTransition', {
    configurable: true,
    value: vi.fn((troca: () => void) => {
      chamadas.push(troca);
      return { finished: Promise.resolve(), skipTransition: vi.fn() };
    }),
  });
  const troca = vi.fn();
  comTransicao(troca);
  cancelarTransicao();
  for (const chamada of chamadas) chamada();
  expect(troca).not.toHaveBeenCalled();
});
