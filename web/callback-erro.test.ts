// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

beforeEach(async () => {
  // A casca importa o tour sob demanda depois da entrada; carregado aqui, dentro do ambiente,
  // o import tardio sai do cache em vez de buscar o CSS depois da desmontagem do jsdom.
  await import('./tour-montagem.js');
  sessionStorage.clear();
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', '20000000-0000-4000-8000-000000000001');
});

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  history.replaceState(null, '', '/');
});

it('mostra falha genérica e remove somente marcador de retorno após sessão não autorizada', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  history.replaceState(null, '', '/?acesso=indisponivel&outra=valor#inicio');
  vi.stubGlobal('fetch', async () => new Response(null, { status: 401 }));
  await montarCascaParaTeste();
  await vi.waitFor(() =>
    expect(document.getElementById('login-feedback')?.textContent).toContain(
      'Não foi possível entrar com Google',
    ),
  );
  expect(location.pathname + location.search + location.hash).toBe('/?outra=valor#inicio');
  expect(document.getElementById('patients-view')?.hidden).toBe(true);
});

it('avisa sobre falha de entrada quando a sessão anterior continua válida', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  history.replaceState(null, '', '/?acesso=indisponivel');
  const id = '10000000-0000-4000-8000-000000000001';
  const sessao = {
    session_id: '20000000-0000-4000-8000-000000000001',
    usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
    capacidades: ['administrar_cadastro'],
  };
  vi.stubGlobal('fetch', async (url: URL) =>
    Response.json({
      dados: url.pathname === '/api/sessao' ? sessao : { itens: [], proximo_cursor: null },
      request_id: id,
    }),
  );
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(document.getElementById('patients-view')?.hidden).toBe(false));
  expect(document.getElementById('workspace-feedback')?.textContent).toContain(
    'Sua sessão anterior continua ativa',
  );
  expect(location.search).toBe('');
  // O tour de primeiro acesso carrega sob demanda depois de abrir a ficha; esperar o módulo evita
  // que a importação termine depois do encerramento do ambiente (erro de teardown intermitente).
  await import('./tour-primeiro-acesso.js');
});
