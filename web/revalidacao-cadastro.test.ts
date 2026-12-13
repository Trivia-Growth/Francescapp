// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';
import { CAMINHO_EQUIPE, preencherCasoNovo, respostaEquipe } from './teste-caso-novo.js';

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

it('revalida acesso ao retornar à aba durante cadastro ainda em andamento', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  const id = '10000000-0000-4000-8000-000000000001';
  let sessao = {
    session_id: '20000000-0000-4000-8000-000000000001',
    usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
    capacidades: ['administrar_cadastro', 'administrar_concessoes'],
  };
  const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
  let concluir!: (resposta: Response) => void;
  let cadastroIniciado = false;
  let cadastrosEnviados = 0;
  let consultasSessao = 0;
  let revogada = false;
  let autenticada = false;
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    if (url.pathname === '/api/sessao' && !autenticada) return new Response(null, { status: 401 });
    if (url.pathname === '/api/auth/tecnica') {
      autenticada = true;
      return envelope(sessao);
    }
    if (url.pathname === CAMINHO_EQUIPE) return respostaEquipe();
    if (url.pathname === '/api/sessao') {
      consultasSessao++;
      return revogada ? new Response(null, { status: 401 }) : envelope(sessao);
    }
    if (url.pathname === '/api/cadastro/barreira')
      return envelope({
        epoca: 1,
        reserva: null,
        resultado_pendente: cadastrosEnviados
          ? { recibo_id: id, reserva_id: id, resultado: 'confirmada', paciente_id: id }
          : null,
      });
    if (url.pathname === '/api/cadastro/barreira/encerrar') return envelope({ estado: 'vazia' });
    if (url.pathname === '/api/cadastro/barreira/reservar') return envelope({ estado: 'aberta' });
    if (url.pathname === '/api/pacientes' && init.method === 'GET')
      return envelope({ itens: [], proximo_cursor: null });
    if (url.pathname === '/api/pacientes' && init.method === 'POST') {
      cadastrosEnviados++;
      cadastroIniciado = true;
      return new Promise<Response>((resolver) => {
        concluir = resolver;
      });
    }
    throw new Error('Rota inesperada no teste.');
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
  await vi.waitFor(() => expect(document.querySelector('[data-acao="encerrar"]')).not.toBeNull());
  document.querySelector<HTMLButtonElement>('[data-acao="encerrar"]')?.click();
  await vi.waitFor(() => expect(elemento<HTMLButtonElement>('create-submit').disabled).toBe(false));
  await preencherCasoNovo('Paciente fictício');
  elemento('create-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(cadastroIniciado).toBe(true));
  consultasSessao = 0;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(elemento('patients-view').hidden).toBe(true);
  const conteudo = elemento('conteudo');
  const progresso = elemento('progresso-acesso');
  expect(document.documentElement.dataset.abertura).toMatch(/^sessao/);
  expect(conteudo.getAttribute('aria-busy')).toBe('true');
  expect(progresso.getAttribute('role')).toBe('status');
  expect(progresso.textContent).toBe('Verificando seu acesso…');
  expect(progresso.closest('[aria-busy="true"]')).toBeNull();
  expect(elemento('revalidacao-status').hidden).toBe(true);
  concluir(new Response(null, { status: 503 }));
  await vi.waitFor(() => expect(consultasSessao).toBeGreaterThan(0));
  await vi.waitFor(() => expect(elemento('patients-view').hidden).toBe(false));
  expect(document.documentElement.dataset.abertura).toBeUndefined();
  expect(conteudo.hasAttribute('aria-busy')).toBe(false);
  expect(progresso.textContent).toBe('');
  expect(elemento('revalidacao-status').hidden).toBe(true);
  sessao = { ...sessao, capacidades: [] };
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(elemento('cadastro').hidden).toBe(true));
  sessao = { ...sessao, capacidades: ['administrar_cadastro', 'administrar_concessoes'] };
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(elemento('cadastro').hidden).toBe(false));
  expect(elemento<HTMLButtonElement>('create-submit').disabled).toBe(true);
  revogada = true;
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(elemento('login-view').hidden).toBe(false));
  expect(elemento('login-feedback').textContent).not.toContain('Paciente fictício');
  revogada = false;
  elemento<HTMLInputElement>('email').value = 'tecnica@example.test';
  elemento<HTMLInputElement>('password').value = 'senha-ficticia';
  elemento('login-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(elemento('patients-view').hidden).toBe(false));
  expect(elemento<HTMLButtonElement>('create-submit').disabled).toBe(true);
  elemento('new-patient-link').click();
  await vi.waitFor(() =>
    expect(elemento('create-feedback').textContent).toContain('O cadastro enviado antes foi salvo'),
  );
  expect(elemento<HTMLInputElement>('patient-name').value).toBe('');
  await preencherCasoNovo('Paciente fictício');
  elemento('create-form').dispatchEvent(new Event('submit', { cancelable: true }));
  expect(cadastrosEnviados).toBe(1);
});
