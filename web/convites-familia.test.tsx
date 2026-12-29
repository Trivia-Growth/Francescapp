// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FalhaApi } from './api.js';
import { TelaConvitesFamilia } from './convites-familia.js';

const caso = '10000000-0000-4000-8000-00000000000a';

afterEach(cleanup);

it('requer nova autorização quando muda a pessoa convidada e mostra o caso', async () => {
  const autorizar = vi.fn();
  const servico = {
    disponivel: async () => ['link'],
    listar: async () => [],
    autorizar,
  } as unknown as Parameters<typeof TelaConvitesFamilia>[0]['servico'];
  render(
    <TelaConvitesFamilia
      pacienteId={caso}
      nomeCaso="Marina Fictícia"
      acessoPerdido={() => false}
      servico={servico}
    />,
  );
  const email = await screen.findByLabelText('E-mail da pessoa da família');
  fireEvent.change(email, { target: { value: 'familia@example.test' } });
  const permissao = screen.getByRole<HTMLInputElement>('checkbox');
  fireEvent.click(permissao);
  expect(permissao.checked).toBe(true);
  fireEvent.change(email, { target: { value: 'segunda@example.test' } });
  expect(permissao.checked).toBe(false);
  expect(screen.getByText('segunda@example.test')).toBeTruthy();
  expect(screen.getByText('Marina Fictícia')).toBeTruthy();
  expect(autorizar).not.toHaveBeenCalled();
});

it.each([
  ['disponivel', 503, /Convites da família indisponíveis/],
  ['listar', 503, /Não foi possível consultar os convites/],
  ['disponivel', 401, null],
  ['listar', 403, null],
] as const)('distingue %s e resposta %i', async (metodo, status, texto) => {
  const falha = new FalhaApi(status === 503 ? 'servico_indisponivel' : 'sem_permissao', status);
  const disponivel = vi.fn(async () => ['link']);
  const listar = vi.fn(async () => []);
  if (metodo === 'disponivel') disponivel.mockRejectedValueOnce(falha);
  else listar.mockRejectedValueOnce(falha);
  const servico = { disponivel, listar } as unknown as Parameters<
    typeof TelaConvitesFamilia
  >[0]['servico'];
  const acessoPerdido = vi.fn();
  render(
    <TelaConvitesFamilia
      pacienteId={caso}
      nomeCaso="Marina Fictícia"
      servico={servico}
      acessoPerdido={acessoPerdido}
    />,
  );
  if (texto) await screen.findByText(texto);
  else await waitFor(() => expect(acessoPerdido).toHaveBeenCalledWith(falha));
  if (metodo === 'disponivel') expect(listar).not.toHaveBeenCalled();
  expect(screen.queryByRole('checkbox')).toBeNull();
});
