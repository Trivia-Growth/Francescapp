// @vitest-environment jsdom
// Credenciais fictícias, com Auth substituído por dublês.
import { readFileSync } from 'node:fs';
import { cleanup, render } from '@testing-library/react';
import { createElement, createRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ClienteFFCM, FalhaApi } from './api.ts';
import { type ComandoLoginInterno, TelaLoginInterno } from './login-interno.js';
const id = '10000000-0000-4000-8000-000000000001';
const sessao = {
  session_id: id,
  usuario: { id, perfil: 'familia' as const, ativo: true, versao: 1 },
  capacidades: [],
};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  document.body.replaceChildren();
});
function preparar() {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  const raiz = document.getElementById('acesso-interno');
  if (!raiz) throw new Error('Login ausente');
  const api = new ClienteFFCM();
  const aoEntrar = vi.fn(async () => {});
  const destino = document.createElement('div');
  raiz.append(destino);
  const comando = createRef<ComandoLoginInterno>();
  render(createElement(TelaLoginInterno, { api, aoEntrar, comando }), { container: destino });
  const controle = comando.current;
  if (!controle) throw new Error('Comando de limpeza do login indisponível.');
  const obter = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  return { api, aoEntrar, controle, obter };
}
it('descarta senha antes do envio e ignora entrada tardia depois de limpar tela', async () => {
  const p = preparar();
  let liberar!: (valor: typeof sessao) => void;
  const senha = p.obter<HTMLInputElement>('interno-senha');
  const entrar = vi.spyOn(p.api, 'entrarInterno').mockImplementation(async () => {
    expect(senha.value).toBe('');
    return new Promise((resolve) => {
      liberar = resolve;
    });
  });
  p.obter<HTMLInputElement>('interno-email').value = 'familiar@example.test';
  senha.value = 'senha-ficticia';
  p.obter('interno-login-form').dispatchEvent(new Event('submit', { cancelable: true }));
  expect(entrar).toHaveBeenCalledWith('familiar@example.test', 'senha-ficticia');
  expect(p.obter<HTMLFieldSetElement>('interno-login-fields').disabled).toBe(true);
  p.controle.limpar();
  liberar(sessao);
  await vi.waitFor(() =>
    expect(p.obter<HTMLFieldSetElement>('interno-login-fields').disabled).toBe(false),
  );
  expect(p.aoEntrar).not.toHaveBeenCalled();
  expect(senha.value).toBe('');
});

it('só oferece a troca após validar a senha e envia as duas credenciais apenas ao servidor de entrada', async () => {
  const p = preparar();
  expect(document.getElementById('interno-confirmacao-form')).toBeNull();
  const enviar = () =>
    p.obter('interno-login-form').dispatchEvent(new Event('submit', { cancelable: true }));
  const entrar = vi
    .spyOn(p.api, 'entrarInterno')
    .mockRejectedValueOnce(new FalhaApi('conflito', 409))
    .mockResolvedValueOnce(sessao);
  p.obter<HTMLInputElement>('interno-email').value = 'pessoa@example.test';
  p.obter<HTMLInputElement>('interno-senha').value = 'temporaria-teste';
  enviar();
  await vi.waitFor(() => expect(p.obter('interno-nova')).toBeTruthy());
  expect(p.aoEntrar).not.toHaveBeenCalled();
  expect(p.obter<HTMLInputElement>('interno-senha').value).toBe('');
  const nova = p.obter<HTMLInputElement>('interno-nova');
  const repetir = p.obter<HTMLInputElement>('interno-repetir');
  nova.value = repetir.value = 'temporaria-teste';
  enviar();
  expect(entrar).toHaveBeenCalledOnce();
  nova.value = 'escolhida-teste';
  enviar();
  expect(entrar).toHaveBeenCalledOnce();
  repetir.value = nova.value;
  enviar();
  expect(entrar).toHaveBeenLastCalledWith(
    'pessoa@example.test',
    'temporaria-teste',
    undefined,
    undefined,
    'escolhida-teste',
  );
  await vi.waitFor(() => expect(p.aoEntrar).toHaveBeenCalledOnce());
  expect(nova.value).toBe('');
  expect(repetir.value).toBe('');
});
it('limpar a entrada descarta a troca pendente', async () => {
  const p = preparar();
  vi.spyOn(p.api, 'entrarInterno').mockRejectedValueOnce(new FalhaApi('conflito', 409));
  p.obter<HTMLInputElement>('interno-email').value = 'pessoa@example.test';
  p.obter<HTMLInputElement>('interno-senha').value = 'temporaria-teste';
  p.obter('interno-login-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(p.obter('interno-nova')).toBeTruthy());
  p.controle.limpar();
  expect(document.getElementById('interno-nova')).toBeNull();
  expect(p.obter<HTMLInputElement>('interno-senha').value).toBe('');
});
