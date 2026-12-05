// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NumeroContado } from './numero-contado.js';

function movimento(permitido: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: permitido }),
  });
}
let agora = 0;
let pendentes: FrameRequestCallback[] = [];
beforeEach(() => {
  agora = 0;
  pendentes = [];
  vi.spyOn(performance, 'now').mockImplementation(() => agora);
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => pendentes.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function avancar(ms: number) {
  agora += ms;
  const lote = pendentes;
  pendentes = [];
  act(() => {
    for (const f of lote) f(agora);
  });
}

it('sem matchMedia ou com movimento reduzido, mostra o valor final na hora', () => {
  const { container } = render(<NumeroContado chave="a" valor={25} />);
  expect(container.textContent).toBe('25');
  cleanup();
  movimento(false);
  const outro = render(<NumeroContado chave="b" valor={25} />);
  expect(outro.container.textContent).toBe('25');
});

it('conta até o valor em 500 ms na primeira exibição', () => {
  movimento(true);
  const { container } = render(<NumeroContado chave="c" valor={20} />);
  expect(container.textContent).toBe('0');
  avancar(250);
  const meio = Number(container.textContent);
  expect(meio).toBeGreaterThan(0);
  expect(meio).toBeLessThan(20);
  avancar(300);
  expect(container.textContent).toBe('20');
});

it('não repete ao voltar nem anima uma atualização posterior', () => {
  movimento(true);
  const primeira = render(<NumeroContado chave="d" valor={8} />);
  avancar(600);
  expect(primeira.container.textContent).toBe('8');
  primeira.rerender(<NumeroContado chave="d" valor={9} />);
  expect(primeira.container.textContent).toBe('9');
  cleanup();
  const volta = render(<NumeroContado chave="d" valor={9} />);
  expect(volta.container.textContent).toBe('9');
});

it('zero aparece direto', () => {
  movimento(true);
  const { container } = render(<NumeroContado chave="e" valor={0} />);
  expect(container.textContent).toBe('0');
  expect(pendentes.length).toBe(0);
});
