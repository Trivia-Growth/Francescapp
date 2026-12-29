// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { MensagensDoCaso } from './mensagens-do-caso.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('preserva cada edição até fechar e copia só o texto escolhido pela equipe', async () => {
  const pessoa = userEvent.setup();
  const copiar = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  render(<MensagensDoCaso />);
  const abrir = screen.getByRole('button', { name: 'Mensagem para WhatsApp' });
  await pessoa.click(abrir);
  const janela = within(screen.getByRole('dialog'));
  const publico = janela.getByRole('combobox', { name: 'Para quem' });
  const motivo = janela.getByRole('combobox', { name: 'Motivo' });
  const previa = () => janela.getByRole<HTMLTextAreaElement>('textbox');
  const inicial = previa().value;

  await pessoa.clear(previa());
  expect(janela.getByRole<HTMLButtonElement>('button', { name: 'Copiar mensagem' }).disabled).toBe(
    true,
  );
  await pessoa.type(previa(), 'Podemos conversar amanhã?');
  await pessoa.selectOptions(motivo, 'Avisar sobre o Portal');
  expect(previa().value).toContain('Portal');
  await pessoa.selectOptions(publico, 'Profissional');
  expect(janela.queryByRole('option', { name: 'Avisar sobre o Portal' })).toBeNull();
  expect(previa().value).not.toBe(inicial);
  await pessoa.selectOptions(publico, 'Família');
  expect(previa().value).toBe('Podemos conversar amanhã?');
  expect(copiar).not.toHaveBeenCalled();
  await pessoa.click(janela.getByRole('button', { name: 'Copiar mensagem' }));
  expect(copiar).toHaveBeenCalledExactlyOnceWith('Podemos conversar amanhã?');
  expect(janela.getByRole('status').textContent).toContain('Mensagem copiada');
  expect(janela.queryByRole('link')).toBeNull();

  await pessoa.keyboard('{Escape}');
  await waitFor(() => expect(document.activeElement).toBe(abrir));
  await pessoa.keyboard('{Enter}');
  expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe(inicial);
});

it('na folha do celular seleciona a prévia para cópia manual quando o navegador recusa', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const pessoa = userEvent.setup();
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Bloqueado'));
  render(<MensagensDoCaso />);
  await pessoa.click(screen.getByRole('button', { name: 'Mensagem para WhatsApp' }));
  expect(document.querySelector('[data-forma="folha"]')).toBeTruthy();
  await pessoa.click(screen.getByRole('button', { name: 'Copiar mensagem' }));
  const campo = screen.getByRole<HTMLTextAreaElement>('textbox');
  expect(document.activeElement).toBe(campo);
  expect(campo.selectionStart).toBe(0);
  expect(campo.selectionEnd).toBe(campo.value.length);
  expect(screen.getByRole('status').textContent).toContain('Texto selecionado');
});

it('só libera a cópia do resumo semanal da família depois de preencher os três combinados', async () => {
  const pessoa = userEvent.setup();
  const copiar = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  render(<MensagensDoCaso />);
  await pessoa.click(screen.getByRole('button', { name: 'Mensagem para WhatsApp' }));
  await pessoa.selectOptions(screen.getByRole('combobox', { name: 'Motivo' }), 'Resumo da semana');
  const previa = screen.getByRole<HTMLTextAreaElement>('textbox');
  const botao = screen.getByRole<HTMLButtonElement>('button', { name: 'Copiar mensagem' });
  expect(previa.value).toContain('Portal da família');
  expect(previa.value.match(/\[[^\]]*\]/gu)).toHaveLength(3);
  expect(botao.disabled).toBe(true);
  const texto = previa.value.replace(/\[[^\]]*\]/gu, 'Exemplo');
  await pessoa.clear(previa);
  await pessoa.click(previa);
  await pessoa.paste(texto);
  expect(copiar).not.toHaveBeenCalled();
  await pessoa.click(botao);
  expect(copiar).toHaveBeenCalledExactlyOnceWith(texto);
});
