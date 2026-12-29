// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TourPrimeiroAcesso } from './tour-primeiro-acesso.js';
import { tours } from './tour-passos.js';
import type { Tour } from '../packages/contracts/src/tour.js';

beforeEach(() => {
  Object.defineProperties(HTMLElement.prototype, {
    checkVisibility: { configurable: true, value: () => true },
    scrollIntoView: { configurable: true, value: vi.fn() },
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// FR-111: 5 a 8 passos por perfil; operável por teclado; pular e concluir distintos.
it('define de 5 a 8 passos para cada um dos cinco perfis, com a primeira ação', () => {
  const perfis: Tour[] = ['administrador', 'case_manager', 'profissional', 'financeiro', 'familia'];
  expect(Object.keys(tours).sort()).toEqual([...perfis].sort());
  for (const perfil of perfis) {
    const { passos, primeiraAcao } = tours[perfil];
    expect(passos.length).toBeGreaterThanOrEqual(5);
    expect(passos.length).toBeLessThanOrEqual(8);
    expect(primeiraAcao.rotulo.trim()).not.toBe('');
    for (const passo of passos) expect(passo.titulo.trim() && passo.texto.trim()).toBeTruthy();
  }
});

function abrir(tour: Tour, revisao = false) {
  const aoEncerrar = vi.fn();
  const definicao = {
    ...tours[tour],
    passos: tours[tour].passos.map((passo) => ({ ...passo, alvo: '#alvo-teste' })),
  };
  render(
    <>
      <button type="button" id="alvo-teste">
        Alvo real
      </button>
      <TourPrimeiroAcesso
        definicao={definicao}
        inicial={undefined}
        aoMudarPasso={vi.fn()}
        aoEncerrar={aoEncerrar}
        revisao={revisao}
      />
    </>,
  );
  return aoEncerrar;
}

it('é um diálogo nomeado que anuncia o passo e avança e volta pelo teclado', async () => {
  const usuario = userEvent.setup();
  abrir('administrador');
  const dialogo = screen.getByRole('dialog', { name: tours.administrador.titulo });
  expect(dialogo).toBeTruthy();
  const total = tours.administrador.passos.length;
  expect(screen.getByText(`Passo 1 de ${total}`)).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Próximo' }));
  await usuario.keyboard('{ArrowRight}');
  expect(screen.getByText(`Passo 2 de ${total}`)).toBeTruthy();
  expect(screen.getByRole('heading', { name: tours.administrador.passos[1]?.titulo })).toBeTruthy();
  // O foco continua no botão principal: Enter segue avançando sem procurar o botão.
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Próximo' }));
  await usuario.keyboard('{Enter}');
  expect(screen.getByText(`Passo 3 de ${total}`)).toBeTruthy();
  await usuario.keyboard('{ArrowLeft}');
  await usuario.click(screen.getByRole('button', { name: 'Voltar' }));
  expect(screen.getByText(`Passo 1 de ${total}`)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Voltar' })).toHaveProperty('disabled', true);
});

it('conclui no último passo levando à primeira ação', async () => {
  const usuario = userEvent.setup();
  const aoEncerrar = abrir('case_manager');
  for (let i = 1; i < tours.case_manager.passos.length; i++)
    await usuario.click(screen.getByRole('button', { name: 'Próximo' }));
  expect(screen.queryByRole('button', { name: 'Próximo' })).toBeNull();
  const acao = screen.getByRole('button', { name: tours.case_manager.primeiraAcao.rotulo });
  await usuario.click(acao);
  expect(aoEncerrar).toHaveBeenCalledTimes(1);
  expect(aoEncerrar).toHaveBeenCalledWith('concluir', '#carteira');
});

it('pula pelo botão e pelo Esc, sem navegar', async () => {
  const usuario = userEvent.setup();
  const pelo = abrir('familia');
  await usuario.click(screen.getByRole('button', { name: 'Pular o tour' }));
  expect(pelo).toHaveBeenCalledWith('pular');
  cleanup();
  const esc = abrir('familia');
  await usuario.keyboard('{Escape}');
  expect(esc).toHaveBeenCalledWith('pular');
});

it('devolve a tarefa à vista depois de rolar até outro destaque do tour', async () => {
  const usuario = userEvent.setup();
  const rolar = vi.fn();
  vi.stubGlobal('scrollTo', rolar);
  vi.stubGlobal('scrollY', 20);
  abrir('case_manager');
  vi.stubGlobal('scrollY', 510);
  await usuario.click(screen.getByRole('button', { name: 'Pular o tour' }));
  expect(rolar).toHaveBeenCalledWith({ top: 20, left: 0, behavior: 'instant' });
});

it('na revisão o botão de saída diz Fechar', () => {
  abrir('profissional', true);
  expect(screen.getByRole('button', { name: 'Fechar' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Pular o tour' })).toBeNull();
});
