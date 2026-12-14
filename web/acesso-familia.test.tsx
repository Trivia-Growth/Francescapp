// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VinculoFamilia } from '../packages/contracts/src/vinculo-familia.ts';
import { TelaAcessoFamilia } from './acesso-familia.tsx';
import { FalhaApi } from './api.ts';
import type { ServicoVinculoFamilia } from './servico-vinculo-familia-http.ts';

// Orca 27: o que a tela garante além do servidor — reenvio incerto com o MESMO acesso_id (não
// duplica), recusa definitiva gera pedido novo, e perda de sessão retira a seção antes de
// avisar. Dados fictícios.
const caso = '10000000-0000-4000-8000-00000000000a';
const vinculo: VinculoFamilia = {
  acesso_id: '50000000-0000-4000-8000-000000000001',
  nome: 'Helena Fictícia',
  email: 'helena@example.test',
  concedido_em: '2026-12-05T13:00:00.000Z',
  revogada_em: null,
};

function montar(servico: Partial<ServicoVinculoFamilia>, acessoPerdido = vi.fn()) {
  const completo: ServicoVinculoFamilia = {
    listar: vi.fn(async () => []),
    vincular: vi.fn(async () => {}),
    revogar: vi.fn(async () => {}),
    ...servico,
  };
  const raiz = document.createElement('div');
  document.body.append(raiz);
  render(createElement(TelaAcessoFamilia, { pacienteId: caso, servico: completo, acessoPerdido }), {
    container: raiz,
  });
  return { raiz, servico: completo, acessoPerdido };
}

async function conceder(email: string, motivo: string) {
  fireEvent.change(screen.getByLabelText('E-mail da conta da família'), {
    target: { value: email },
  });
  fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: motivo } });
  await act(async () => {
    screen.getByRole('button', { name: 'Dar acesso ao caso' }).closest('form')?.requestSubmit();
  });
}

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

describe('Acesso da família', () => {
  it('dá acesso pelo e-mail; reenvio incerto repete o id e recusa definitiva troca', async () => {
    const vincular = vi
      .fn<ServicoVinculoFamilia['vincular']>()
      .mockRejectedValueOnce(new FalhaApi('resultado_incerto', 503))
      .mockResolvedValueOnce()
      .mockRejectedValueOnce(new FalhaApi('nao_encontrado', 404))
      .mockResolvedValue();
    const listar = vi
      .fn<ServicoVinculoFamilia['listar']>()
      .mockResolvedValueOnce([])
      .mockResolvedValue([vinculo]);
    montar({ vincular, listar });
    await screen.findByText('Nenhuma conta da família acompanha este caso ainda.');

    await conceder(' Helena@Example.Test ', 'Filha responsável');
    await screen.findByText(/Não deu para confirmar se o acesso foi dado/);
    await conceder('helena@example.test', 'Filha responsável');
    await screen.findByText('Acesso dado. A família já vê o caso ao entrar.');
    const [primeiro, segundo] = vincular.mock.calls.map(([entrada]) => entrada);
    expect(primeiro).toEqual({
      paciente_id: caso,
      acesso_id: segundo?.acesso_id,
      email: 'helena@example.test',
      motivo: 'Filha responsável',
    });
    expect(screen.getByText('Helena Fictícia')).toBeTruthy();

    await conceder('outra@example.test', 'Neta');
    await screen.findByText(/Não encontramos uma conta da família ativa com este e-mail/);
    await conceder('outra@example.test', 'Neta');
    await waitFor(() => expect(vincular).toHaveBeenCalledTimes(4));
    const [, , terceiro, quarto] = vincular.mock.calls.map(([entrada]) => entrada);
    expect(quarto?.acesso_id).not.toBe(terceiro?.acesso_id);
  });

  it('não envia sem e-mail ou motivo', async () => {
    const { servico } = montar({});
    await screen.findByText('Nenhuma conta da família acompanha este caso ainda.');
    await conceder('helena@example.test', '  ');
    expect(screen.getByLabelText('Motivo').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Informe por que a pessoa precisa de acesso.')).toBeTruthy();
    expect(servico.vincular).not.toHaveBeenCalled();
  });

  it('encerra com motivo; acesso encerrado não oferece novo encerramento', async () => {
    const revogar = vi.fn<ServicoVinculoFamilia['revogar']>().mockResolvedValue();
    const listar = vi
      .fn<ServicoVinculoFamilia['listar']>()
      .mockResolvedValueOnce([vinculo])
      .mockResolvedValue([{ ...vinculo, revogada_em: '2026-12-06T13:00:00.000Z' }]);
    montar({ revogar, listar });
    const abrir = await screen.findByRole('button', { name: 'Encerrar acesso de Helena Fictícia' });
    expect(screen.queryByLabelText('Motivo do encerramento')).toBeNull();
    abrir.focus();
    fireEvent.click(abrir);
    const dialogo = await screen.findByRole('dialog', {
      name: 'Encerrar o acesso de Helena Fictícia?',
    });
    fireEvent.keyDown(dialogo, { key: 'Escape' });
    expect(revogar).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(abrir));
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar acesso de Helena Fictícia' }));
    const campo = screen.getByLabelText('Motivo do encerramento');
    await waitFor(() => expect(document.activeElement).toBe(campo));
    fireEvent.change(campo, { target: { value: 'Pedido da família' } });
    await act(async () => {
      screen.getByRole('button', { name: 'Encerrar acesso' }).closest('form')?.requestSubmit();
    });
    const status = await screen.findByText('Acesso encerrado. A família deixou de ver o caso.');
    expect(status.getAttribute('aria-live')).toBe('polite');
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Acesso da família' }),
      ),
    );
    expect(revogar).toHaveBeenCalledWith({
      paciente_id: caso,
      acesso_id: vinculo.acesso_id,
      motivo: 'Pedido da família',
    });
    expect(screen.queryByRole('button', { name: /Encerrar acesso/ })).toBeNull();
    expect(screen.getByText('Acesso encerrado')).toBeTruthy();
  });

  it('sessão perdida retira a seção antes de avisar', async () => {
    const perda = new FalhaApi('nao_autenticado', 401, true);
    const acessoPerdido = vi.fn();
    const { raiz } = montar({ listar: vi.fn(async () => Promise.reject(perda)) }, acessoPerdido);
    await waitFor(() => expect(acessoPerdido).toHaveBeenCalledWith(perda));
    expect(raiz.textContent).toBe('');
  });
});
