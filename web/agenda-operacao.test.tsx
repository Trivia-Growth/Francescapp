// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ItemAgendaOperacao } from '../packages/contracts/src/agenda-operacao.js';
import { AgendaOperacao } from './agenda-operacao.js';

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
