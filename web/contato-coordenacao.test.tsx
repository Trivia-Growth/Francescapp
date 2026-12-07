// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { FormularioContato } from './contato-coordenacao.js';

/** Caderno v2, CM-12: com um resultado de tarefa ainda não conferido, o contato com tarefa era
 *  recusado ("Confira o envio anterior em Tarefas…") e a pessoa perdia o texto ao ir a
 *  Tarefas. Agora a conferência roda aqui e o contato segue. Dados fictícios. */
const paciente = '20000000-0000-4000-8000-000000000001';
const identidade = {
  usuario_id: '10000000-0000-4000-8000-000000000001',
  session_id: '50000000-0000-4000-8000-000000000001',
};
const pendente = {
  recibo_id: '40000000-0000-4000-8000-000000000001',
  reserva_id: '50000000-0000-4000-8000-000000000002',
  resultado: 'confirmada' as const,
  paciente_id: paciente,
  tarefa_id: '30000000-0000-4000-8000-000000000001',
  versao_esperada: 0,
};
const limpa = { epoca: 3, reserva: null, resultado_pendente: null };

afterEach(cleanup);

function montar(api: Record<string, unknown>) {
  const aoConcluir = vi.fn();
  const tela = render(
    createElement(FormularioContato, {
      pacienteId: paciente,
      portas: {
        api: api as never,
        identidadeAtual: () => identidade,
        acessoPerdido: vi.fn(),
        aoConfirmar: vi.fn(),
      },
      aoConcluir,
    }),
  );
  fireEvent.change(tela.getByLabelText('Com quem'), { target: { value: 'Escola fictícia' } });
  fireEvent.change(tela.getByLabelText('Meio'), { target: { value: 'ligacao' } });
  fireEvent.change(tela.getByLabelText('Resumo'), {
    target: { value: 'Combinamos os cartões de rotina.' },
  });
  fireEvent.change(tela.getByLabelText('Próximo passo'), {
    target: { value: 'Enviar cartões para a escola' },
  });
  fireEvent.click(tela.getByLabelText('Criar tarefa para o próximo passo'));
  fireEvent.change(tela.getByLabelText('Prazo'), { target: { value: '2026-12-10' } });
  return { tela, aoConcluir };
}

it('resultado de tarefa pendente é conferido aqui e o contato com tarefa segue, sem redigitar', async () => {
  const api = {
    consultarBarreiraTarefa: vi
      .fn()
      .mockResolvedValueOnce({ epoca: 2, reserva: null, resultado_pendente: pendente })
      .mockResolvedValue(limpa),
    reconhecerBarreiraTarefa: vi.fn().mockResolvedValue({ estado: 'reconhecido' }),
    encerrarBarreiraTarefa: vi.fn().mockResolvedValue({ estado: 'vazia' }),
    reservarBarreiraTarefa: vi.fn().mockResolvedValue({ estado: 'aberta' }),
    registrarContatoCoordenacao: vi.fn().mockResolvedValue({}),
  };
  const { tela, aoConcluir } = montar(api);
  fireEvent.click(tela.getByRole('button', { name: /Registrar contato/ }));
  await vi.waitFor(() =>
    expect(aoConcluir).toHaveBeenCalledWith('Contato registrado e tarefa criada.'),
  );
  expect(api.reconhecerBarreiraTarefa).toHaveBeenCalledWith({ comando_id: pendente.recibo_id });
  const [, entrada] = api.registrarContatoCoordenacao.mock.calls[0] as [
    string,
    Record<string, unknown>,
  ];
  expect(entrada).toMatchObject({
    resumo: 'Combinamos os cartões de rotina.',
    proximoPasso: 'Enviar cartões para a escola',
    tarefa: expect.objectContaining({ prazo: '2026-12-10' }),
  });
});

it('envio de tarefa em curso noutra aba segura o contato sem encerrá-lo sozinho; o rascunho fica', async () => {
  const aberta = {
    epoca: 2,
    reserva: { id: pendente.reserva_id, estado: 'aberta' },
    resultado_pendente: null,
  };
  const api = {
    consultarBarreiraTarefa: vi.fn().mockResolvedValue(aberta),
    reconhecerBarreiraTarefa: vi.fn(),
    encerrarBarreiraTarefa: vi.fn().mockResolvedValue({ estado: 'cancelada' }),
    reservarBarreiraTarefa: vi.fn(),
    registrarContatoCoordenacao: vi.fn(),
  };
  const { tela, aoConcluir } = montar(api);
  fireEvent.click(tela.getByRole('button', { name: /Registrar contato/ }));
  await tela.findByText(/Há um envio de tarefa em andamento/);
  // O envio da outra aba não é encerrado sem a pessoa pedir de novo.
  expect(api.encerrarBarreiraTarefa).not.toHaveBeenCalled();
  fireEvent.click(tela.getByRole('button', { name: /Registrar contato/ }));
  await vi.waitFor(() => expect(api.encerrarBarreiraTarefa).toHaveBeenCalledOnce());
  expect(api.registrarContatoCoordenacao).not.toHaveBeenCalled();
  expect(aoConcluir).not.toHaveBeenCalled();
  expect((tela.getByLabelText('Resumo') as HTMLTextAreaElement).value).toBe(
    'Combinamos os cartões de rotina.',
  );
});
