// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { envelope } from './fixtures/comum.js';
import { avisos, pacientes, sessaoAdministrador } from './fixtures/sessao.js';
import { montarCascaParaTeste } from './teste-casca.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

it('ignora a conclusão de avisos da audiência anterior antes de liberar os recortes', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'A'.repeat(22));
  sessionStorage.setItem('sessao-tecnica', sessaoAdministrador.session_id);
  onTestFinished(() => window.dispatchEvent(new Event('pagehide')));
  const responderAvisos: ((resposta: Response) => void)[] = [];
  const recortes: string[] = [];
  // Começa na Central (Administradora) e muda para Seu dia (Profissional): a nova audiência é a
  // que espera resumo e avisos (`priorizar-seu-dia-login`). A Central não espera avisos
  // (carregamento progressivo, Orca 29).
  let perfil: 'profissional' | 'administrador' = 'administrador';
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/api/sessao')
      return Response.json(
        envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil },
          capacidades: [],
        }),
      );
    if (url.pathname === '/api/avisos')
      return new Promise<Response>((responder) => responderAvisos.push(responder));
    if (url.pathname === '/api/pacientes/resumo')
      return Response.json(
        envelope({
          escopo: 'carteira_autorizada',
          total_casos: 19,
          casos_com_pendencia_aberta: 0,
          cadastros_na_semana: 0,
          semana: { inicio: '2026-11-30', fim_exclusivo: '2026-12-07', fuso: 'America/Sao_Paulo' },
          casos_aguardando_retorno: 0,
          casos_ativos: null,
          distribuicao_por_situacao: null,
        }),
      );
    if (url.pathname === '/api/pacientes') {
      recortes.push(perfil);
      return Response.json(envelope(pacientes));
    }
    if (url.pathname.startsWith('/api/operacao/')) {
      recortes.push(perfil);
      return new Response(null, { status: 503 });
    }
    return new Response(null, { status: 503 });
  });

  await montarCascaParaTeste();
  const home = document.getElementById('home-view');
  await vi.waitFor(() => expect(home?.textContent).toContain('Pedem atenção'));
  await vi.waitFor(() => expect(recortes).toEqual(['administrador', 'administrador']));
  expect(responderAvisos).toHaveLength(0);
  document.querySelector<HTMLButtonElement>('#avisos-sino')?.click();
  await vi.waitFor(() => expect(responderAvisos).toHaveLength(1));
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  document.dispatchEvent(new Event('visibilitychange'));
  Reflect.deleteProperty(document, 'hidden');
  perfil = 'profissional';
  document.dispatchEvent(new Event('visibilitychange'));

  await vi.waitFor(() => expect(home?.textContent).toContain('19'));
  expect(home?.textContent).not.toContain('Pedem atenção');
  expect(responderAvisos).toHaveLength(2);
  // Os avisos atrasados da Administradora não liberam os recortes de Seu dia.
  responderAvisos[0]?.(Response.json(envelope(avisos)));
  await new Promise((resolver) => setTimeout(resolver, 0));
  expect(recortes).toEqual(['administrador', 'administrador']);
  responderAvisos[1]?.(Response.json(envelope(avisos)));
  await vi.waitFor(() =>
    expect(recortes).toEqual(['administrador', 'administrador', 'profissional', 'profissional']),
  );
});
