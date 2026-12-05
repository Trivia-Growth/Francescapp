// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import usuario from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { Botao } from './botao.js';
import { ConfirmacaoGravacao } from './confirmacao-gravacao.js';

afterEach(cleanup);

it('é uma região de estado educada, montada mesmo sem mensagem', () => {
  const { rerender } = render(<ConfirmacaoGravacao />);
  const regiao = screen.getByRole('status');
  expect(regiao.getAttribute('aria-live')).toBe('polite');
  // A mesma região recebe o texto depois: o leitor de tela só anuncia o que muda numa região já presente.
  rerender(<ConfirmacaoGravacao salvo>Salvo.</ConfirmacaoGravacao>);
  expect(screen.getByRole('status')).toBe(regiao);
  expect(regiao.textContent).toBe('Salvo.');
});

it('só o sucesso confirmado leva a marca; a mensagem neutra e o erro não', () => {
  const { rerender } = render(<ConfirmacaoGravacao salvo>Salvo.</ConfirmacaoGravacao>);
  expect(screen.getByRole('status').getAttribute('data-confirmacao')).toBe('salvo');
  rerender(<ConfirmacaoGravacao>Salvando…</ConfirmacaoGravacao>);
  expect(screen.getByRole('status').hasAttribute('data-confirmacao')).toBe(false);
  rerender(<ConfirmacaoGravacao data-tone="error">Não foi possível salvar.</ConfirmacaoGravacao>);
  expect(screen.getByRole('status').hasAttribute('data-confirmacao')).toBe(false);
});

it('não rouba o foco ao aparecer', async () => {
  function Tela() {
    return (
      <>
        <Botao aoAtivar={() => undefined}>Salvar</Botao>
        <ConfirmacaoGravacao salvo>Salvo.</ConfirmacaoGravacao>
      </>
    );
  }
  render(<Tela />);
  const botao = screen.getByRole('button', { name: 'Salvar' });
  await usuario.click(botao);
  expect(document.activeElement).toBe(botao);
  expect(screen.getByRole('status').hasAttribute('tabindex')).toBe(false);
});
