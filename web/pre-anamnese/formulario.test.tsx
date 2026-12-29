// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { camposPreAnamnese } from '../../packages/contracts/src/pre-anamnese.js';
import { Formulario } from './formulario.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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
    preencher('Jo Exemplo');
    if (!paciente)
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'familiar' } });
    clicar('Continuar');
    preencher('Jo');
    for (const _campo of camposPreAnamnese) clicar('Continuar');
    screen.getByText('1 de 10 perguntas respondidas');
    clicar('Editar: Motivo da procura');
    preencher('Apoio na rotina');
    clicar('Voltar à revisão');
    screen.getByText('2 de 10 perguntas respondidas');
    screen.getByText('Jo');
    clicar('Enviar respostas');
    await screen.findByText(paciente ? 'Respostas enviadas' : /^Este link não está disponível/);
    expect(screen.queryByText('Apoio na rotina')).toBeNull();
    expect(JSON.parse(pedir.mock.calls[1]?.[1].body).relato).toEqual({
      informante: { nome: 'Jo Exemplo', vinculo: paciente ? 'paciente' : 'familiar' },
      respostas: { identificacao: 'Jo', motivo: 'Apoio na rotina' },
    });
  },
);
