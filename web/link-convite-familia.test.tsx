// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DialogoLinkConvite } from './link-convite-familia.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const link = {
  url: 'https://exemplo.test/convite-familiar/#c=ficticio',
  expira_em: '2030-01-01T12:00:00Z',
};

it('só copia a prévia editada por solicitação e descarta o texto ao sair', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const tela = render(<DialogoLinkConvite link={link} aoFechar={vi.fn()} />);
  const previa = screen.getByLabelText<HTMLTextAreaElement>('Mensagem para a família');
  expect(previa.value).toContain(link.url);
  expect(previa.value).toContain('vale até');
  expect(writeText).not.toHaveBeenCalled();
  fireEvent.change(previa, { target: { value: 'Mensagem fictícia editada' } });
  fireEvent.click(screen.getByRole('button', { name: 'Copiar mensagem' }));
  await screen.findByText(/Mensagem copiada/);
  expect(writeText).toHaveBeenCalledWith('Mensagem fictícia editada');
  tela.rerender(<DialogoLinkConvite link={null} aoFechar={vi.fn()} />);
  await waitFor(() => expect(screen.queryByDisplayValue('Mensagem fictícia editada')).toBeNull());
});

it('seleciona a mensagem para cópia manual quando o navegador recusa a transferência', async () => {
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error()) } });
  render(<DialogoLinkConvite link={link} aoFechar={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Copiar mensagem' }));
  await screen.findByText(/Mensagem selecionada/);
  const previa = screen.getByLabelText<HTMLTextAreaElement>('Mensagem para a família');
  expect(document.activeElement).toBe(previa);
  expect(previa.selectionEnd).toBe(previa.value.length);
});
