// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FalhaApi } from './api.js';
import { CirculoFamiliar } from './circulo-familiar.js';

afterEach(cleanup);
const caso = crypto.randomUUID();
const item = { id: crypto.randomUUID(), nome: 'Escola Ipê', tipo: 'escola' } as const;
const autor = crypto.randomUUID();
function servicos() {
  return {
    consultarCirculo: vi.fn(async () => [item]),
    consultarCirculoEquipe: vi.fn(async () => [{ ...item, autor_id: autor }]),
    registrarRelacao: vi.fn(async () => [item]),
  };
}
it('envia somente nome e tipo e remove a lista quando a gravação perde o acesso', async () => {
  const servico = servicos();
  const perda = vi.fn();
  render(<CirculoFamiliar pacienteId={caso} servico={servico} aoPerderAcesso={perda} />);
  const nome = await screen.findByRole('textbox');
  function enviar() {
    fireEvent.change(nome, { target: { value: ' Escola Ipê ' } });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'escola' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar relação' }));
  }
  enviar();
  await screen.findByText('Relação registrada.');
  expect(servico.registrarRelacao).toHaveBeenCalledWith(
    caso,
    { nome: item.nome, tipo: item.tipo },
    expect.any(AbortSignal),
  );
  servico.registrarRelacao.mockRejectedValueOnce(new FalhaApi('sem_permissao', 403));
  enviar();
  await waitFor(() => expect(perda).toHaveBeenCalledOnce());
  expect(screen.queryByText(/Escola Ipê/)).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
});
it('a Rede identifica a autora e não oferece edição', async () => {
  const servico = servicos();
  render(<CirculoFamiliar pacienteId={caso} servico={servico} equipe aoPerderAcesso={vi.fn()} />);
  await screen.findByText(new RegExp(autor));
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(servico.consultarCirculo).not.toHaveBeenCalled();
});
