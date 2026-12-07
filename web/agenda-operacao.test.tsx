// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ItemAgendaOperacao } from '../packages/contracts/src/agenda-operacao.js';
import { AgendaOperacao } from './agenda-operacao.js';
import { FalhaApi } from './api.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('troca o estado do turno ao completar 24 horas em aberto', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-07T15:00:00Z'));

  const turno: ItemAgendaOperacao = {
    id: '10000000-0000-4000-8000-000000000001',
    paciente_id: '10000000-0000-4000-8000-000000000002',
    profissional_id: '10000000-0000-4000-8000-000000000003',
    paciente_nome: 'Gabriel fictício',
    profissional_nome: 'Ana fictícia',
    inicio: '2026-12-06T15:00:00Z',
    fim: null,
    tipo: 'aberto',
    observado_em: '2026-12-07T14:59:59.999Z',
  };
  const ler = vi.fn().mockResolvedValue([turno]);
  const { rerender } = render(<AgendaOperacao ler={ler} revalidacao={0} />);

  expect(await screen.findByText('Turno aberto')).toBeTruthy();
  expect(screen.queryByText(/Aberto há .* verificar/)).toBeNull();

  ler.mockResolvedValue([{ ...turno, observado_em: '2026-12-07T15:00:00Z' }]);
  rerender(<AgendaOperacao ler={ler} revalidacao={1} />);

  const aviso = await screen.findByText('Aberto há 24 h, verificar');
  expect(aviso.closest('li')?.getAttribute('data-verificar')).toBe('true');
  expect(screen.queryByText('Turno aberto')).toBeNull();
});

// Item 35, A10 (caderno v2, ADM-09): com a conta revogada, a Agenda recebia 401 e ficava na
// tela com "Seu acesso à Agenda não foi confirmado / Tentar novamente".
it('401 entrega a sessão encerrada à casca; 403 continua na Agenda', async () => {
  const sessaoEncerrada = vi.fn();
  const ler = vi.fn().mockRejectedValue(new FalhaApi('nao_autenticado', 401));
  const { rerender } = render(
    <AgendaOperacao ler={ler} revalidacao={0} sessaoEncerrada={sessaoEncerrada} />,
  );
  await vi.waitFor(() => expect(sessaoEncerrada).toHaveBeenCalledTimes(1));
  expect(sessaoEncerrada.mock.calls[0]?.[0]).toMatchObject({ status: 401 });

  sessaoEncerrada.mockClear();
  ler.mockRejectedValue(new FalhaApi('sem_permissao', 403));
  rerender(<AgendaOperacao ler={ler} revalidacao={1} sessaoEncerrada={sessaoEncerrada} />);
  expect(await screen.findByText('Seu acesso à Agenda não foi confirmado')).toBeTruthy();
  expect(sessaoEncerrada).not.toHaveBeenCalled();
});
