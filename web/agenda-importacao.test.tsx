// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { FalhaApi } from './api.js';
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
        disponivel: true,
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

it('limpa itens e prévia privados antes de seguir a saída da Agenda quando o aceite perde sessão', async () => {
  const inicio = '2026-12-11T14:00:00Z';
  const fim = '2026-12-11T15:00:00Z';
  const falha = new FalhaApi('nao_autenticado', 401);
  const sessaoEncerrada = vi.fn();
  const operar = vi.fn<ServicoImportacaoAgenda['operar']>(async (pedido) => {
    if (pedido.acao === 'listar')
      return {
        disponivel: true,
        conectada: true,
        itens: [
          {
            id: 'e02bb611-7159-4f20-a458-7ed1b765e059',
            titulo: 'Compromisso privado',
            inicio,
            fim,
            atualizadoEm: inicio,
            conferivel: true,
          },
        ],
      };
    if (pedido.acao === 'previa')
      return {
        itens: [
          {
            titulo: 'Prévia privada',
            inicio,
            fim,
            comprovante: 'privado',
          },
        ],
      };
    throw falha;
  });
  const pessoa = userEvent.setup();
  render(
    <AgendaImportacao
      inicio={inicio}
      fim={fim}
      servico={{ operar, conectar: vi.fn() }}
      sessaoEncerrada={sessaoEncerrada}
    />,
  );
  expect(await screen.findByText('Compromisso privado')).toBeTruthy();
  await pessoa.click(screen.getByRole('button', { name: 'Ver eventos do Google Agenda' }));
  await pessoa.click(await screen.findByRole('button', { name: 'Importar Prévia privada' }));
  expect(sessaoEncerrada).toHaveBeenCalledExactlyOnceWith(falha);
  expect(screen.queryByText('Compromisso privado')).toBeNull();
  expect(screen.queryByText('Prévia privada')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
});

it.each([
  ['autorizar-novamente', 'A autorização da importação não foi concluída. Conecte novamente.'],
  ['cancelada', 'Importação não autorizada. Você pode conectar novamente.'],
])('mostra o retorno %s e mantém a ação de reconectar', async (retorno, mensagem) => {
  window.history.replaceState(null, '', `/?agenda-importacao=${retorno}#agenda`);
  try {
    const operar = vi
      .fn<ServicoImportacaoAgenda['operar']>()
      .mockResolvedValue({ disponivel: true, conectada: true, itens: [] });
    render(
      <AgendaImportacao
        inicio="2026-12-11T14:00:00Z"
        fim="2026-12-11T15:00:00Z"
        servico={{ operar, conectar: vi.fn() }}
      />,
    );
    expect(await screen.findByText(mensagem)).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Reconectar Google Agenda' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver eventos do Google Agenda' })).toBeTruthy();
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('#agenda');
  } finally {
    window.history.replaceState(null, '', '/');
  }
});

it('retira a prévia quando o piloto fecha e mantém a desconexão e os compromissos privados', async () => {
  const inicio = '2026-12-11T14:00:00Z';
  const fim = '2026-12-11T15:00:00Z';
  const item = {
    id: 'e02bb611-7159-4f20-a458-7ed1b765e059',
    titulo: 'Compromisso aceito',
    inicio,
    fim,
    atualizadoEm: inicio,
    conferivel: true,
  };
  const conectar = vi.fn();
  const abrir = vi.fn<ServicoImportacaoAgenda['operar']>(async (pedido) =>
    pedido.acao === 'listar'
      ? { disponivel: true, conectada: true, itens: [item] }
      : { itens: [{ titulo: 'Evento em prévia', inicio, fim, comprovante: 'previa' }] },
  );
  const operacaoFechada = vi.fn<ServicoImportacaoAgenda['operar']>();
  operacaoFechada
    .mockResolvedValueOnce({ disponivel: false, conectada: true, itens: [item] })
    .mockResolvedValueOnce({ ok: true })
    .mockResolvedValue({ disponivel: false, conectada: false, itens: [item] });

  const pessoa = userEvent.setup();
  const tela = render(
    <AgendaImportacao inicio={inicio} fim={fim} servico={{ operar: abrir, conectar }} />,
  );
  await pessoa.click(await screen.findByRole('button', { name: 'Ver eventos do Google Agenda' }));
  expect(await screen.findByText('Evento em prévia')).toBeTruthy();
  tela.rerender(
    <AgendaImportacao inicio={inicio} fim={fim} servico={{ operar: operacaoFechada, conectar }} />,
  );
  await waitFor(() => expect(screen.queryByText('Evento em prévia')).toBeNull());
  expect(screen.getByText('Compromisso aceito')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Ver eventos do Google Agenda' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Conferir no Google/ })).toBeNull();
  await pessoa.click(screen.getByRole('button', { name: 'Desconectar importação' }));
  expect(operacaoFechada).toHaveBeenCalledWith({ acao: 'desconectar' }, expect.any(AbortSignal));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Desconectar importação' })).toBeNull(),
  );
  expect(screen.getByText('Compromisso aceito')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Conectar Google Agenda para importar' })).toBeNull();
});
