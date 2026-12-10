// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { AgendaImportacao, type ServicoImportacaoAgenda } from './agenda-importacao.js';

afterEach(cleanup);

it('confirma somente o evento escolhido e preserva o compromisso ao desconectar', async () => {
  const periodo = { inicio: '2026-12-11T00:00:00Z', fim: '2026-12-12T00:00:00Z' };
  const horario = { inicio: '2026-12-11T14:00:00Z', fim: '2026-12-11T15:00:00Z' };
  const selecionado = { titulo: 'Visita fictícia', ...horario, comprovante: 'escolhido' };
  let conectada = true;
  let importado = false;
  const operar = vi.fn<ServicoImportacaoAgenda['operar']>(async (pedido) => {
    if (pedido.acao === 'listar')
      return {
        conectada,
        itens: importado
          ? [
              {
                id: 'e02bb611-7159-4f20-a458-7ed1b765e059',
                titulo: selecionado.titulo,
                ...horario,
                atualizadoEm: horario.inicio,
                conferivel: conectada,
              },
            ]
          : [],
      };
    if (pedido.acao === 'previa')
      return {
        itens: [
          selecionado,
          { titulo: 'Evento fictício ignorado', ...horario, comprovante: 'ignorado' },
        ],
      };
    if (pedido.acao === 'aceitar') importado = true;
    if (pedido.acao === 'desconectar') conectada = false;
    return { ok: true };
  });
  const usuario = userEvent.setup();
  render(<AgendaImportacao {...periodo} servico={{ operar, conectar: vi.fn() }} />);
  await usuario.click(await screen.findByRole('button', { name: 'Ver eventos do Google Agenda' }));
  expect(operar.mock.calls.some(([pedido]) => pedido.acao === 'aceitar')).toBe(false);
  await usuario.click(await screen.findByRole('button', { name: 'Importar Visita fictícia' }));
  expect(
    operar.mock.calls.map(([pedido]) => pedido).filter((pedido) => pedido.acao === 'aceitar'),
  ).toEqual([{ acao: 'aceitar', comprovante: 'escolhido' }]);
  await usuario.click(screen.getByRole('button', { name: 'Desconectar importação' }));
  expect(
    await screen.findByRole('button', { name: 'Conectar Google Agenda para importar' }),
  ).toBeTruthy();
  expect(screen.getByText('Visita fictícia')).toBeTruthy();
  expect(screen.queryByText('Evento fictício ignorado')).toBeNull();
});
