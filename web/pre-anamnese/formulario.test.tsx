// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { camposPreAnamnese } from '../../packages/contracts/src/pre-anamnese.js';
import { Formulario } from './formulario.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function saidaBloqueada() {
  return !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
}

function preencher(valor: string) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: valor } });
}
function clicar(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

it.each(['paciente', 'familia'])(
  'revisa e ajusta o relato de %s sem perder a identificação',
  async (modo) => {
    const paciente = modo === 'paciente';
    const dados = paciente ? { disponivel: true, destinatario: 'paciente' } : { disponivel: true };
    const pedir = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ dados }))
      .mockResolvedValueOnce(new Response(null, { status: paciente ? 200 : 404 }));
    vi.stubGlobal('fetch', pedir);
    render(<Formulario tokenInicial={'a'.repeat(43)} />);
    await screen.findByText('Quem está respondendo?');
    expect(saidaBloqueada()).toBe(false);
    screen.getByText(/não aceita anexos/);
    preencher('Jo Exemplo');
    expect(saidaBloqueada()).toBe(true);
    preencher('  ');
    expect(saidaBloqueada()).toBe(false);
    if (!paciente) {
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'familiar' } });
      expect(saidaBloqueada()).toBe(true);
    }
    preencher('Jo Exemplo');
    clicar('Continuar');
    screen.getByText(/Pergunta 1 de 10 · Obrigatória/);
    preencher('Jo');
    for (const _campo of camposPreAnamnese) clicar('Continuar');
    screen.getByText('1 de 10 perguntas respondidas');
    clicar('Editar: Motivo da procura');
    screen.getByText(/Pergunta 2 de 10 · Opcional/);
    screen.getByText('1 de 10 respostas preenchidas');
    preencher('Apoio na rotina');
    screen.getByText('2 de 10 respostas preenchidas');
    clicar('Voltar à revisão');
    screen.getByText('2 de 10 perguntas respondidas');
    screen.getByText('Jo');
    clicar('Enviar respostas');
    await screen.findByText(paciente ? 'Respostas enviadas' : /^Este link não está disponível/);
    expect(saidaBloqueada()).toBe(false);
    expect(screen.queryByText('Apoio na rotina')).toBeNull();
    expect(JSON.parse(pedir.mock.calls[1]?.[1].body).relato).toEqual({
      informante: { nome: 'Jo Exemplo', vinculo: paciente ? 'paciente' : 'familiar' },
      respostas: { identificacao: 'Jo', motivo: 'Apoio na rotina' },
    });
  },
);

it('protege as respostas enquanto a entrega estiver sem confirmação e remove o aviso ao desmontar', async () => {
  const pedir = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ dados: { disponivel: true, destinatario: 'paciente' } }))
    .mockRejectedValueOnce(new Error('Sem rede'));
  vi.stubGlobal('fetch', pedir);
  const tela = render(<Formulario tokenInicial={'a'.repeat(43)} />);
  await screen.findByText('Quem está respondendo?');
  preencher('Jo Exemplo');
  clicar('Continuar');
  preencher('Jo');
  for (const _campo of camposPreAnamnese) clicar('Continuar');
  clicar('Enviar respostas');
  expect(saidaBloqueada()).toBe(true);
  await screen.findByText(/Sem confirmação de envio/);
  expect(saidaBloqueada()).toBe(true);
  tela.unmount();
  expect(saidaBloqueada()).toBe(false);
});
