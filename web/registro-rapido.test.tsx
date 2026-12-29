// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { PacienteLista } from '../packages/contracts/src/cadastro.js';
import type { PaginaCarteira } from './home-profissional.js';
import { RegistroRapido } from './registro-rapido.js';

vi.mock('./servico-diario-http.js', () => ({
  consultarDisponibilidadeDiario: async () => ({
    disponivel: true,
    modelos: [],
    areas: ['Psicologia'],
  }),
}));
vi.mock('./servico-transcricao-http.js', () => ({
  consultarDisponibilidadeTranscricao: async () => false,
}));

afterEach(cleanup);

const ana: PacienteLista = {
  id: '11111111-1111-4111-8111-111111111111',
  nome: '[TESTE] Ana Fictícia',
  nome_preferencia: null,
  versao: 1,
};
const bruno: PacienteLista = {
  id: '22222222-2222-4222-8222-222222222222',
  nome: '[TESTE] Bruno Fictício',
  nome_preferencia: null,
  versao: 1,
};

function montar(primeira: PaginaCarteira, seguinte: PaginaCarteira = primeira) {
  const aoCompleto = vi.fn(async () => {});
  const aoFechar = vi.fn();
  render(
    <RegistroRapido
      abertura={{}}
      aoAbrir={vi.fn()}
      aoFechar={aoFechar}
      listarCasos={async (cursor) => (cursor ? seguinte : primeira)}
      gravar={vi.fn()}
      criarTranscricao={vi.fn()}
      aoCompleto={aoCompleto}
      acessoPerdido={vi.fn()}
      aoRecusarCaso={vi.fn()}
    />,
  );
  const dialogo = within(screen.getByRole('dialog', { name: 'Registro rápido' }));
  const seletor = dialogo.getByRole('combobox', { name: 'Pessoa acompanhada' });
  return { aoCompleto, aoFechar, dialogo, seletor };
}

it('escolhe uma pessoa por clique e usa o caso escolhido no formulário completo', async () => {
  const usuario = userEvent.setup();
  const { aoCompleto, dialogo, seletor } = montar({
    itens: [ana, bruno],
    proximo_cursor: null,
  });
  await vi.waitFor(() => expect(seletor).toHaveProperty('disabled', false));
  await usuario.click(seletor);
  await usuario.click(await dialogo.findByRole('option', { name: bruno.nome }));
  expect(seletor.textContent).toContain(bruno.nome);
  expect(document.activeElement).toBe(seletor);
  expect(dialogo.queryByRole('listbox')).toBeNull();

  await usuario.click(dialogo.getByRole('button', { name: 'Abrir formulário completo' }));
  expect(aoCompleto).toHaveBeenCalledExactlyOnceWith(bruno);
});

it('usa setas e Enter, reserva o primeiro Escape à lista e deixa Tab avançar', async () => {
  const usuario = userEvent.setup();
  const { aoFechar, dialogo, seletor } = montar({
    itens: [ana, bruno],
    proximo_cursor: null,
  });
  await vi.waitFor(() => expect(seletor).toHaveProperty('disabled', false));
  seletor.focus();

  await usuario.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowUp}{Enter}');
  expect(seletor.textContent).toContain(ana.nome);
  expect(document.activeElement).toBe(seletor);

  await usuario.keyboard('{Enter}{ArrowDown}');
  expect(dialogo.getByRole('listbox')).toBeTruthy();
  await usuario.keyboard('{Escape}');
  expect(dialogo.queryByRole('listbox')).toBeNull();
  expect(seletor.textContent).toContain(ana.nome);
  expect(document.activeElement).toBe(seletor);
  expect(aoFechar).not.toHaveBeenCalled();

  await usuario.keyboard('{Enter}{ArrowDown}');
  await usuario.tab();
  expect(dialogo.queryByRole('listbox')).toBeNull();
  expect(seletor.textContent).toContain(ana.nome);
  expect(document.activeElement).toBe(dialogo.getByRole('combobox', { name: 'Área' }));

  await usuario.keyboard('{Escape}');
  expect(aoFechar).toHaveBeenCalledTimes(1);
});

it('explica quando não há pessoas e deixa o seletor desabilitado', async () => {
  const usuario = userEvent.setup();
  const { dialogo, seletor } = montar({ itens: [], proximo_cursor: null });
  await dialogo.findByText('Nenhuma pessoa acompanhada disponível.');
  expect(seletor).toHaveProperty('disabled', true);
  await usuario.click(seletor);
  expect(dialogo.queryByRole('listbox')).toBeNull();
});

it('permite carregar outra página quando a primeira está vazia', async () => {
  const usuario = userEvent.setup();
  const { dialogo, seletor } = montar(
    { itens: [], proximo_cursor: 'segunda-pagina' },
    { itens: [ana], proximo_cursor: null },
  );
  await dialogo.findByText('Nenhuma pessoa nesta página. Carregue mais pessoas.');
  expect(seletor).toHaveProperty('disabled', true);

  await usuario.click(dialogo.getByRole('button', { name: 'Carregar mais pessoas' }));
  await vi.waitFor(() => expect(seletor).toHaveProperty('disabled', false));
  await usuario.click(seletor);
  expect(await dialogo.findByRole('option', { name: ana.nome })).toBeTruthy();
});
