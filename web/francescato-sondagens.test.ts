// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const sessionId = '20000000-0000-4000-8000-000000000001';
const usuarioId = '30000000-0000-4000-8000-000000000001';
const resposta = (dados: unknown) => Response.json({ dados, request_id: id });
const pagina = (nome: string) =>
  resposta({
    itens: [{ id, nome, nome_preferencia: null, versao: 1 }],
    proximo_cursor: null,
  });

afterEach(() => {
  Reflect.deleteProperty(document, 'hidden');
  sessionStorage.clear();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('sonda edição só na ficha e remove o recorte quando a mesma sessão muda de perfil', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  window.history.replaceState(null, '', '/#carteira');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  const sondagens: { sinal: AbortSignal; responder: (resposta: Response) => void }[] = [];
  let mudouPerfil = false;
  let responderNovaLista: ((resposta: Response) => void) | undefined;
  vi.stubGlobal('fetch', (destino: URL | string, init: RequestInit) => {
    const url = new URL(destino, location.origin);
    if (url.pathname === '/api/sessao')
      return Promise.resolve(
        resposta({
          session_id: sessionId,
          usuario: {
            id: usuarioId,
            perfil: mudouPerfil ? 'profissional' : 'administrador',
            ativo: true,
            versao: 1,
          },
          capacidades: mudouPerfil ? [] : ['administrar_cadastro'],
        }),
      );
    if (url.pathname === '/api/pacientes') {
      if (!mudouPerfil) return Promise.resolve(pagina('Pessoa do acesso administrativo'));
      return new Promise<Response>((resolver) => {
        responderNovaLista = resolver;
      });
    }
    if (url.pathname.endsWith('/disponibilidade')) {
      const sinal = init.signal;
      if (!sinal) throw new Error('Sondagem sem sinal.');
      return new Promise<Response>((responder) => sondagens.push({ sinal, responder }));
    }
    return Promise.resolve(new Response(null, { status: 503 }));
  });
  await montarCascaParaTeste();
  const lista = () => document.querySelector(`[data-paciente-id="${id}"]`);
  await vi.waitFor(() => expect(lista()?.textContent).toContain('Pessoa do acesso administrativo'));
  expect(sondagens).toHaveLength(0);
  (lista() as HTMLAnchorElement).click();
  await vi.waitFor(() => expect(sondagens).toHaveLength(1));
  window.history.replaceState(null, '', '/#carteira');

  mudouPerfil = true;
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  document.dispatchEvent(new Event('visibilitychange'));
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(responderNovaLista).toBeDefined());
  expect(lista()).toBeNull();
  expect(sondagens.every(({ sinal }) => sinal.aborted)).toBe(true);
  for (const { responder } of sondagens) responder(resposta({ disponivel: true }));
  responderNovaLista?.(pagina('Pessoa do acesso profissional'));
  await vi.waitFor(() => expect(lista()?.textContent).toContain('Pessoa do acesso profissional'));
  expect(sondagens).toHaveLength(1);
  expect(document.getElementById('new-patient-link')?.hidden).toBe(true);
});
