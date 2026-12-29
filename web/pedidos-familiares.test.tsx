// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { ClienteFFCM, FalhaApi } from './api.js';
import { PedidosFamiliares } from './pedidos-familiares.js';

afterEach(cleanup);
const caso = crypto.randomUUID();
const email = 'pessoa@example.invalid';
const recibo_id = crypto.randomUUID();
const criado_em = new Date().toISOString();
function servicos() {
  return {
    pedidosFamilia: vi.fn(async () => ({
      itens: [{ id: recibo_id, estado: 'pendente' as const, criado_em }],
    })),
    pedidosEquipe: vi.fn(async () => ({ itens: [{ recibo_id, email, criado_em }] })),
  };
}
it('limpa o e-mail após pedir e não oferece decisão à família', async () => {
  const servico = servicos();
  render(<PedidosFamiliares pacienteId={caso} servico={servico} aoPerderAcesso={vi.fn()} />);
  const campo = await screen.findByRole('textbox');
  fireEvent.change(campo, { target: { value: email } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar pedido' }));
  await screen.findByText(/Pedido recebido/);
  expect(servico.pedidosFamilia).toHaveBeenLastCalledWith(caso, expect.any(AbortSignal), email);
  expect(screen.queryByDisplayValue(email)).toBeNull();
  expect(screen.queryByText('Aprovar')).toBeNull();
  expect(servico.pedidosEquipe).not.toHaveBeenCalled();
});
it('remove endereço ao perder titularidade durante a decisão', async () => {
  const servico = servicos();
  const perda = vi.fn();
  render(<PedidosFamiliares equipe pacienteId={caso} servico={servico} aoPerderAcesso={perda} />);
  await screen.findByText(email);
  servico.pedidosEquipe.mockRejectedValueOnce(new FalhaApi('sem_permissao', 403));
  fireEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
  await waitFor(() => expect(perda).toHaveBeenCalledOnce());
  expect(servico.pedidosEquipe).toHaveBeenLastCalledWith(caso, expect.any(AbortSignal), {
    acao: 'aprovar',
    recibo_id,
  });
  expect(screen.queryByText(email)).toBeNull();
});

it('transporta o e-mail somente no corpo do pedido e barra a fila na sessão familiar', async () => {
  const session_id = crypto.randomUUID();
  const dadosSessao = {
    session_id,
    usuario: { id: crypto.randomUUID(), perfil: 'familia', ativo: true, versao: 1 },
    capacidades: [],
  };
  const chamadas: URL[] = [];
  sessionStorage.setItem('modo-acesso', 'familiar');
  sessionStorage.setItem('sessao-familiar', session_id);
  sessionStorage.setItem('fluxo-familiar', 'A'.repeat(22));
  const cliente = new ClienteFFCM();
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    if (url.pathname === '/api/familiar/sessao')
      return Response.json({ dados: dadosSessao, request_id: crypto.randomUUID() });
    chamadas.push(url);
    expect(new Headers(init.headers).get('x-sessao')).toBe(session_id);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ email });
    return Response.json({ dados: { itens: [] }, request_id: crypto.randomUUID() });
  });
  try {
    await cliente.consultarSessaoFamiliar();
    const sinal = new AbortController().signal;
    await cliente.pedidosFamilia(caso, sinal, email);
    await expect(cliente.pedidosEquipe(caso, sinal)).rejects.toThrow();
    expect(chamadas.map((url) => url.pathname + url.search)).toEqual([
      `/api/familiar/pacientes/${caso}/pedidos-acesso`,
    ]);
  } finally {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  }
});

it('preserva o endereço ao conferir uma falha e limpa somente após confirmação', async () => {
  const servico = servicos();
  render(<PedidosFamiliares pacienteId={caso} servico={servico} aoPerderAcesso={vi.fn()} />);
  await screen.findByText(/Em análise/);
  servico.pedidosFamilia.mockRejectedValueOnce(new FalhaApi('servico_indisponivel', 503));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: email } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar pedido' }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Consultar novamente' }));
  await screen.findByDisplayValue(email);
  expect(servico.pedidosFamilia).toHaveBeenLastCalledWith(caso, expect.any(AbortSignal), undefined);
  fireEvent.click(screen.getByRole('button', { name: 'Enviar pedido' }));
  await screen.findByText(/Pedido recebido/);
  expect(screen.queryByDisplayValue(email)).toBeNull();
});

it('informa o limite sem identificar o destino ou distinguir qual teto foi atingido', async () => {
  const servico = servicos();
  render(<PedidosFamiliares pacienteId={caso} servico={servico} aoPerderAcesso={vi.fn()} />);
  const campo = await screen.findByRole('textbox');
  servico.pedidosFamilia.mockRejectedValueOnce(new FalhaApi('limite_excedido', 429));
  fireEvent.change(campo, { target: { value: email } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar pedido' }));
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Limite de pedidos em análise atingido. Aguarde uma decisão da equipe.',
  );
});
