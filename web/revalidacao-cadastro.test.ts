// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { within } from '@testing-library/dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';
import { CAMINHO_EQUIPE, preencherCasoNovo, respostaEquipe } from './teste-caso-novo.js';

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('sessao-tecnica', '20000000-0000-4000-8000-000000000001');
});

afterEach(() => {
  Reflect.deleteProperty(document, 'hidden');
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
  const status = elemento('revalidacao-status');
  expect(document.documentElement.dataset.abertura).toBeUndefined();
  expect(elemento('login-view').hidden).toBe(true);
  expect(elemento('session-actions')).toBeNull();
  expect(status.hidden).toBe(false);
  expect(status.getAttribute('role')).toBe('status');
  expect(status.textContent).toBe('Confirmando acesso…');
  expect(elemento<HTMLButtonElement>('create-submit').disabled).toBe(true);
  elemento('create-form').dispatchEvent(new Event('submit', { cancelable: true }));
  expect(cadastrosEnviados).toBe(1);
  expect(consultasSessao).toBe(0);
  concluir(new Response(null, { status: 503 }));
  await vi.waitFor(() => expect(consultasSessao).toBeGreaterThan(0));
  await vi.waitFor(() => expect(elemento('patients-view').hidden).toBe(false));
  expect(document.documentElement.dataset.abertura).toBeUndefined();
  expect(status.hidden).toBe(true);
  expect(elemento('session-actions')).not.toBeNull();
  await vi.waitFor(() =>
    expect(elemento('create-feedback').textContent).toContain('O cadastro enviado antes foi salvo'),
  );
  expect(elemento<HTMLButtonElement>('create-submit').disabled).toBe(true);
  elemento('create-form').dispatchEvent(new Event('submit', { cancelable: true }));
  expect(cadastrosEnviados).toBe(1);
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

it.each(['já aberto', 'resposta tardia'] as const)(
  'retira o link de convite %s ao bloquear a sessão',
  async (estadoDoLink) => {
    document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
    sessionStorage.setItem('modo-acesso', 'google');
    sessionStorage.setItem('sessao-google', '20000000-0000-4000-8000-000000000001');
    sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
    window.history.replaceState(null, '', '/#carteira');

    const id = '10000000-0000-4000-8000-000000000001';
    const sessao = {
      session_id: '20000000-0000-4000-8000-000000000001',
      usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
      capacidades: ['administrar_cadastro', 'administrar_concessoes'],
    };
    const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
    const caminhoConvites = '/api/admin/convites-familiares';
    const convite = Promise.withResolvers<Response>();
    const novaSessao = Promise.withResolvers<Response>();
    const urlFicticia = `https://exemplo.test/convite-familiar/#c=${'A'.repeat(43)}`;
    function devolverLink() {
      convite.resolve(
        envelope({
          convite_id: id,
          envio: 'enviado',
          link: { url: urlFicticia, expira_em: '2026-12-29T12:00:00.000Z' },
        }),
      );
    }
    let criouConvite = false;
    let consultasSessao = 0;
    vi.stubGlobal('fetch', async (entrada: URL | string, init: RequestInit) => {
      const { pathname } = new URL(entrada, location.origin);
      if (pathname === '/api/sessao')
        return ++consultasSessao === 1 ? envelope(sessao) : novaSessao.promise;
      if (pathname === caminhoConvites && init.method === 'POST') {
        criouConvite = true;
        return convite.promise;
      }
      if (pathname === caminhoConvites) return envelope({ disponivel: true, canais: ['link'] });
      if (pathname === '/api/cadastro/barreira')
        return envelope({ epoca: 1, reserva: null, resultado_pendente: null });
      if (pathname === '/api/cadastro/barreira/encerrar') return envelope({ estado: 'vazia' });
      if (pathname === '/api/cadastro/barreira/reservar') return envelope({ estado: 'aberta' });
      if (pathname === CAMINHO_EQUIPE) return respostaEquipe();
      if (pathname === '/api/pacientes')
        return init.method === 'POST'
          ? envelope({
              id,
              nome: '[TESTE] Pessoa para convite',
              nome_preferencia: null,
              data_nascimento: '2000-01-31',
              contatos: [],
              versao: 1,
            })
          : envelope({ itens: [], proximo_cursor: null });
      return new Response(null, { status: 404 });
    });

    await montarCascaParaTeste();
    await vi.waitFor(() => expect(document.getElementById('patients-view')?.hidden).toBe(false));
    document.getElementById('new-patient-link')?.click();
    const continuar = await vi.waitFor(() => {
      const botao = document.querySelector<HTMLButtonElement>('[data-acao="encerrar"]');
      expect(botao).not.toBeNull();
      return botao;
    });
    continuar?.click();
    await vi.waitFor(() =>
      expect(document.querySelector<HTMLButtonElement>('#create-submit')?.disabled).toBe(false),
    );
    await preencherCasoNovo('[TESTE] Pessoa para convite');
    const autorizar = document.querySelector<HTMLInputElement>('#cadastro-convite-autorizar');
    const email = document.querySelector<HTMLInputElement>('#cadastro-convite-email');
    expect(autorizar).not.toBeNull();
    expect(email).not.toBeNull();
    if (!autorizar || !email) return;
    autorizar.checked = true;
    autorizar.dispatchEvent(new Event('change', { bubbles: true }));
    email.value = 'responsavel@exemplo.test';
    document
      .getElementById('create-form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(criouConvite).toBe(true));

    if (estadoDoLink === 'já aberto') {
      devolverLink();
      await within(document.body).findByRole('dialog', { name: /Link/ });
      expect(document.body.innerHTML).toContain(urlFicticia);
    }
    for (const oculto of [true, false]) {
      Object.defineProperty(document, 'hidden', { configurable: true, value: oculto });
      document.dispatchEvent(new Event('visibilitychange'));
    }
    await vi.waitFor(() => expect(consultasSessao).toBe(2));
    expect(document.getElementById('patients-view')?.hidden).toBe(true);
    expect(document.body.innerHTML).not.toContain(urlFicticia);

    devolverLink();
    novaSessao.resolve(envelope(sessao));
    await vi.waitFor(() => expect(document.getElementById('patients-view')?.hidden).toBe(false));
    expect(within(document.body).queryByRole('dialog', { name: /Link/ })).toBeNull();
    expect(document.body.innerHTML).not.toContain(urlFicticia);
  },
);
