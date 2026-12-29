// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { expect, it, onTestFinished, vi } from 'vitest';
import { envelope } from './fixtures/comum.js';
import { sessaoAdministrador } from './fixtures/sessao.js';
import { montarCascaParaTeste } from './teste-casca.js';

it('mantém a espera da retomada quando a sondagem que bloqueava a abertura termina', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  window.history.replaceState(null, '', '/#administracao/financeiro');
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-google', sessaoAdministrador.session_id);

  const audienciaInicial = Promise.withResolvers<Response>();
  const sessaoDaRetomada = Promise.withResolvers<Response>();
  const audienciaDaRetomada = Promise.withResolvers<Response>();
  let consultasSessao = 0;
  let consultasAudiencia = 0;
  vi.stubGlobal('fetch', async (destino: URL | string) => {
    switch (new URL(destino, location.origin).pathname) {
      case '/api/sessao':
        consultasSessao += 1;
        return consultasSessao === 1
          ? Response.json(envelope(sessaoAdministrador))
          : sessaoDaRetomada.promise;
      case '/api/financeiro/audiencia':
        consultasAudiencia += 1;
        return consultasAudiencia === 1 ? audienciaInicial.promise : audienciaDaRetomada.promise;
      default:
        return new Response(null, { status: 404 });
    }
  });
  onTestFinished(() => {
    audienciaInicial.resolve(Response.json(envelope({ permitida: false })));
    audienciaDaRetomada.resolve(Response.json(envelope({ permitida: false })));
    sessaoDaRetomada.resolve(Response.json(envelope(sessaoAdministrador)));
    Reflect.deleteProperty(document, 'hidden');
    sessionStorage.clear();
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  await montarCascaParaTeste();
  const raiz = document.documentElement;
  const conteudo = document.getElementById('conteudo');
  const login = document.getElementById('login-fields') as HTMLFieldSetElement;
  const protegido = document.getElementById('patients-view');
  await vi.waitFor(() => expect(consultasAudiencia).toBe(1));
  expect(login.disabled).toBe(true);
  for (const hidden of [true, false]) {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }
  await vi.waitFor(() => expect(consultasSessao).toBe(2));
  expect(raiz.dataset.abertura).toMatch(/^sessao/);
  expect(protegido?.hidden).toBe(true);

  audienciaInicial.resolve(Response.json(envelope({ permitida: false })));
  // A liberação do formulário é o último efeito da restauração inicial.
  await vi.waitFor(() => expect(login.disabled).toBe(false));
  expect.soft(raiz.dataset.abertura).toMatch(/^sessao/);
  expect.soft(conteudo?.getAttribute('aria-busy')).toBe('true');
  expect(protegido?.hidden).toBe(true);
  const progresso = document.getElementById('progresso-acesso');
  expect.soft(progresso?.textContent).toBe('Verificando seu acesso…');
  expect.soft(progresso?.closest('[aria-busy="true"]')).toBeNull();

  sessaoDaRetomada.resolve(Response.json(envelope(sessaoAdministrador)));
  await vi.waitFor(() => expect(consultasAudiencia).toBe(2));
  expect(protegido?.hidden).toBe(true);
  audienciaDaRetomada.resolve(Response.json(envelope({ permitida: false })));
  await vi.waitFor(() => expect(protegido?.hidden).toBe(false));
  expect(raiz.dataset.abertura).toBeUndefined();
  expect(conteudo?.hasAttribute('aria-busy')).toBe(false);
  expect.soft(progresso?.textContent).toBe('');
  expect(consultasSessao).toBe(2);
});
