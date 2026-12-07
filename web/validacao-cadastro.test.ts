// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('sessao-tecnica', '20000000-0000-4000-8000-000000000001');
});

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('identifica e limpa erros nos campos de preferência e nascimento sem enviar cadastro', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  const id = '10000000-0000-4000-8000-000000000001';
  const sessao = {
    session_id: '20000000-0000-4000-8000-000000000001',
    usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
    capacidades: ['administrar_cadastro'],
  };
  const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
  let postagens = 0;
  let autenticada = false;
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    if (url.pathname === '/api/sessao' && !autenticada) return new Response(null, { status: 401 });
    if (url.pathname === '/api/auth/tecnica') {
      autenticada = true;
      return envelope(sessao);
    }
    if (url.pathname === '/api/sessao') return envelope(sessao);
    if (url.pathname === '/api/cadastro/barreira')
      return envelope({ epoca: 1, reserva: null, resultado_pendente: null });
    if (url.pathname === '/api/cadastro/barreira/encerrar') return envelope({ estado: 'vazia' });
    if (url.pathname === '/api/pacientes' && init.method === 'GET')
      return envelope({ itens: [], proximo_cursor: null });
    if (url.pathname === '/api/pacientes' && init.method === 'POST') postagens++;
    throw new Error('Rota inesperada');
  });
  await montarCascaParaTeste();
  const elemento = <T extends HTMLElement>(nome: string) => document.getElementById(nome) as T;
  await vi.waitFor(() =>
    expect(elemento<HTMLFieldSetElement>('login-fields').disabled).toBe(false),
  );
  elemento<HTMLInputElement>('email').value = 'tecnica@example.test';
  elemento<HTMLInputElement>('password').value = 'senha-ficticia';
  elemento('login-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(elemento('patients-view').hidden).toBe(false));
  elemento('new-patient-link').click();
  await vi.waitFor(() =>
    expect(document.querySelector<HTMLButtonElement>('[data-acao="encerrar"]')).not.toBeNull(),
  );
  document.querySelector<HTMLButtonElement>('[data-acao="encerrar"]')?.click();
  await vi.waitFor(() => expect(elemento<HTMLButtonElement>('create-submit').disabled).toBe(false));
  elemento<HTMLInputElement>('patient-name').value = 'Paciente fictício';
  const preferencia = elemento<HTMLInputElement>('preferred-name');
  const nascimento = elemento<HTMLInputElement>('birth-date');
  preferencia.value = 'x'.repeat(201);
  nascimento.value = '10000-01-01';
  elemento('create-form').dispatchEvent(new Event('submit', { cancelable: true }));
  expect(preferencia.getAttribute('aria-invalid')).toBe('true');
  expect(nascimento.getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe(preferencia);
  expect(elemento('preferred-error').textContent).toBeTruthy();
  expect(elemento('birth-error').textContent).toBeTruthy();
  expect(preferencia.getAttribute('aria-describedby')).toBe('preferred-error');
  expect(nascimento.getAttribute('aria-describedby')).toBe('birth-error');
  preferencia.value = 'x'.repeat(202);
  nascimento.value = '10001-01-01';
  preferencia.dispatchEvent(new Event('input'));
  nascimento.dispatchEvent(new Event('input'));
  expect(preferencia.getAttribute('aria-invalid')).toBe('true');
  expect(nascimento.getAttribute('aria-invalid')).toBe('true');
  expect(elemento('preferred-error').textContent).toBeTruthy();
  expect(elemento('birth-error').textContent).toBeTruthy();
  preferencia.value = 'Nome fictício';
  nascimento.value = '2000-01-01';
  preferencia.dispatchEvent(new Event('input'));
  nascimento.dispatchEvent(new Event('input'));
  expect(preferencia.hasAttribute('aria-invalid')).toBe(false);
  expect(nascimento.hasAttribute('aria-invalid')).toBe(false);
  expect(elemento('preferred-error').textContent).toBe('');
  expect(elemento('birth-error').textContent).toBe('');
  expect(postagens).toBe(0);
});

// Caderno v2, ADM-05: o navegador barrava o envio com o balão nativo (um campo por vez) antes
// das nossas mensagens. Com `novalidate`, o envio vazio mostra o erro junto de cada campo.
it('envio vazio do Novo caso mostra nossas mensagens por campo, não o balão do navegador', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  const id = '10000000-0000-4000-8000-000000000001';
  const sessao = {
    session_id: '20000000-0000-4000-8000-000000000001',
    usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
    capacidades: ['administrar_cadastro'],
  };
  const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
  let postagens = 0;
  let autenticada = false;
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    if (url.pathname === '/api/sessao' && !autenticada) return new Response(null, { status: 401 });
    if (url.pathname === '/api/auth/tecnica') {
      autenticada = true;
      return envelope(sessao);
    }
    if (url.pathname === '/api/sessao') return envelope(sessao);
    if (url.pathname === '/api/cadastro/barreira')
      return envelope({ epoca: 1, reserva: null, resultado_pendente: null });
    if (url.pathname === '/api/cadastro/barreira/encerrar') return envelope({ estado: 'vazia' });
    if (url.pathname === '/api/pacientes' && init.method === 'GET')
      return envelope({ itens: [], proximo_cursor: null });
    if (url.pathname === '/api/pacientes' && init.method === 'POST') postagens++;
    throw new Error('Rota inesperada');
  });
  await montarCascaParaTeste();
  const elemento = <T extends HTMLElement>(nome: string) => document.getElementById(nome) as T;
  await vi.waitFor(() =>
    expect(elemento<HTMLFieldSetElement>('login-fields').disabled).toBe(false),
  );
  elemento<HTMLInputElement>('email').value = 'tecnica@example.test';
  elemento<HTMLInputElement>('password').value = 'senha-ficticia';
  elemento('login-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(elemento('patients-view').hidden).toBe(false));
  elemento('new-patient-link').click();
  await vi.waitFor(() =>
    expect(document.querySelector<HTMLButtonElement>('[data-acao="encerrar"]')).not.toBeNull(),
  );
  document.querySelector<HTMLButtonElement>('[data-acao="encerrar"]')?.click();
  await vi.waitFor(() => expect(elemento<HTMLButtonElement>('create-submit').disabled).toBe(false));
  const formulario = elemento<HTMLFormElement>('create-form');
  expect(formulario.noValidate).toBe(true);
  formulario.requestSubmit();
  await vi.waitFor(() =>
    expect(elemento('name-error').textContent).toBe('Informe o nome com até 200 caracteres.'),
  );
  expect(elemento('preferred-error').textContent).toBeTruthy();
  expect(document.activeElement).toBe(elemento('patient-name'));
  expect(elemento<HTMLInputElement>('patient-name').placeholder).toMatch(/^ex\.: /);
  expect(postagens).toBe(0);
});
