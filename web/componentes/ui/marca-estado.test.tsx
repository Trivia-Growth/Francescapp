// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MarcaEstado } from './marca-estado.js';

afterEach(cleanup);

it('preserva os tons legados e permite explicitar espera e atenção', () => {
  render(
    <>
      <MarcaEstado>Em acompanhamento</MarcaEstado>
      <MarcaEstado tom="contorno">Completar cadastro</MarcaEstado>
      <MarcaEstado tom="suave">3</MarcaEstado>
      <MarcaEstado tom="aguardando">Aguardando</MarcaEstado>
      <MarcaEstado tom="atencao">Atenção</MarcaEstado>
    </>,
  );
  expect(screen.getByText('Em acompanhamento').dataset.tom).toBe('padrao');
  expect(screen.getByText('Completar cadastro').dataset.tom).toBe('contorno');
  expect(screen.getByText('3').dataset.tom).toBe('suave');
  expect(screen.getByText('Aguardando').dataset.tom).toBe('aguardando');
  expect(screen.getByText('Atenção').dataset.tom).toBe('atencao');
});

it('cada tom muda a superfície, e o contorno é contínuo', () => {
  render(
    <>
      <MarcaEstado>Em acompanhamento</MarcaEstado>
      <MarcaEstado tom="contorno">Completar cadastro</MarcaEstado>
      <MarcaEstado tom="suave">3</MarcaEstado>
      <MarcaEstado tom="aguardando">Aguardando</MarcaEstado>
      <MarcaEstado tom="atencao">Atenção</MarcaEstado>
    </>,
  );
  const padrao = screen.getByText('Em acompanhamento').className;
  const contorno = screen.getByText('Completar cadastro').className;
  const suave = screen.getByText('3').className;
  expect(padrao).toContain('bg-sistema-hoje');
  expect(padrao).toContain('text-sistema-acao');
  expect(contorno).toContain('border-borda');
  expect(contorno).toContain('bg-sistema-superficie');
  // A borda tracejada saiu por parecer defeito de renderização.
  expect(contorno).not.toContain('border-dashed');
  expect(suave).toBe(contorno);
  expect(screen.getByText('Aguardando').className).toContain('bg-sistema-fundo-aviso');
  expect(screen.getByText('Atenção').className).toContain('bg-sistema-fundo-erro');
});

it('mantém a mesma medida de selo em todos os tons', () => {
  render(
    <>
      <MarcaEstado>Em acompanhamento</MarcaEstado>
      <MarcaEstado tom="contorno">Completar</MarcaEstado>
      <MarcaEstado tom="suave">3</MarcaEstado>
      <MarcaEstado tom="aguardando">Aguardando</MarcaEstado>
      <MarcaEstado tom="atencao">Atenção</MarcaEstado>
    </>,
  );
  for (const marca of [
    screen.getByText('Em acompanhamento'),
    screen.getByText('Completar'),
    screen.getByText('3'),
  ]) {
    expect(marca.className).toContain('rounded-pilula');
  }
  expect(screen.getByText('Completar').className).toContain('text-(length:--text-selo)');
  expect(screen.getByText('3').className).toContain('text-(length:--text-selo)');
});

it('nenhum tom escreve cor literal nem usa o oliva como cor de texto', () => {
  render(
    <>
      <MarcaEstado>Em acompanhamento</MarcaEstado>
      <MarcaEstado tom="contorno">Completar</MarcaEstado>
      <MarcaEstado tom="suave">3</MarcaEstado>
      <MarcaEstado tom="aguardando">Aguardando</MarcaEstado>
      <MarcaEstado tom="atencao">Atenção</MarcaEstado>
    </>,
  );
  for (const marca of [
    screen.getByText('Em acompanhamento'),
    screen.getByText('Completar'),
    screen.getByText('3'),
  ]) {
    expect(marca.className).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
    expect(marca.className).not.toContain('text-marca');
    expect(marca.className).not.toContain('brand-olive');
  }
});

it('é texto, não só cor: o estado está escrito na marca', () => {
  render(<MarcaEstado tom="contorno">Completar cadastro</MarcaEstado>);
  expect(screen.getByText('Completar cadastro').textContent).toBe('Completar cadastro');
});

it('não vira controle: sem papel interativo e fora da tabulação', () => {
  render(<MarcaEstado>Em acompanhamento</MarcaEstado>);
  const marca = screen.getByText('Em acompanhamento');
  expect(marca.tagName).toBe('SPAN');
  expect(marca.getAttribute('role')).toBeNull();
  expect(marca.tabIndex).toBe(-1);
});
