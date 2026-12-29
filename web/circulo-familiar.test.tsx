// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FalhaApi } from './api.js';
import { CirculoFamiliar } from './circulo-familiar.js';

afterEach(cleanup);
const caso = crypto.randomUUID();
const item = { id: crypto.randomUUID(), nome: 'Escola Ipê', tipo: 'escola' as const };
const autor = crypto.randomUUID();
function servicos() {
  return {
    consultarCirculo: vi.fn(async () => ({ itens: [item], proximo_cursor: null as string | null })),
    consultarCirculoEquipe: vi.fn(async () => ({
      itens: [{ ...item, autor_id: autor }],
      proximo_cursor: null as string | null,
    })),
    registrarRelacao: vi.fn(async () => ({ itens: [item], proximo_cursor: null as string | null })),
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
  const conta = await screen.findByText('Identificar conta autora');
  expect(conta.closest('details')?.open).toBe(false);
  fireEvent.click(conta);
  expect(conta.closest('details')?.open).toBe(true);
  await screen.findByText(new RegExp(autor));
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(servico.consultarCirculo).not.toHaveBeenCalled();
});

it.each([false, true])(
  'conserva a página anterior e encerra a continuação (equipe=%s)',
  async (equipe) => {
    const servico = servicos();
    const ler = equipe ? servico.consultarCirculoEquipe : servico.consultarCirculo;
    ler.mockResolvedValueOnce({
      itens: [{ ...item, id: crypto.randomUUID(), nome: 'Relação recente', autor_id: autor }],
      proximo_cursor: item.id,
    });
    render(
      <CirculoFamiliar
        pacienteId={caso}
        servico={servico}
        equipe={equipe}
        aoPerderAcesso={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Ver relações anteriores' }));
    await screen.findByText(/Escola Ipê/);
    expect(screen.getByText(/Relação recente/)).toBeTruthy();
    expect(ler).toHaveBeenLastCalledWith(caso, expect.any(AbortSignal), item.id);
    expect(screen.queryByRole('button', { name: 'Ver relações anteriores' })).toBeNull();
  },
);

it('após perder a resposta da escrita, recupera a primeira página sem repetir a inclusão', async () => {
  const servico = servicos();
  servico.registrarRelacao.mockRejectedValueOnce(new FalhaApi('servico_indisponivel', 0));
  render(<CirculoFamiliar pacienteId={caso} servico={servico} aoPerderAcesso={vi.fn()} />);
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: item.nome } });
  fireEvent.change(screen.getByRole('combobox'), { target: { value: item.tipo } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar relação' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Consultar novamente' }));
  await screen.findByText(/Escola Ipê/);
  expect(servico.consultarCirculo).toHaveBeenCalledTimes(2);
  expect(servico.registrarRelacao).toHaveBeenCalledOnce();
});
