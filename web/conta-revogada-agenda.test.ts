// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

/** Item 35, A10 (caderno v2, ADM-09): a conta revogada abria a Agenda, recebia 401 em tudo e
 * ficava na tela com "Seu acesso à Agenda não foi confirmado / Tentar novamente"; só a ação
 * seguinte levava ao login, com "precisa ser validado novamente". Dados fictícios; o
 * transporte simulado prova a decisão da casca, não o servidor. */
const id = '10000000-0000-4000-8000-000000000001';
const sessao = {
  session_id: '20000000-0000-4000-8000-000000000001',
  usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
  capacidades: [],
};
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
const naoAutenticado = () =>
  Response.json(
    { erro: { codigo: 'nao_autenticado', mensagem: 'Sessão inválida.' }, request_id: id },
    { status: 401 },
  );

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

it('401 na Agenda leva ao login na hora, dizendo que o acesso foi encerrado', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  window.history.replaceState(null, '', '#agenda');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessao.session_id);
  let revogada = false;
  vi.stubGlobal('fetch', async (url: string | URL) => {
    const caminho = new URL(String(url), window.location.origin).pathname;
    if (caminho === '/api/sessao') return revogada ? naoAutenticado() : envelope(sessao);
    if (caminho === '/api/agenda') {
      revogada = true;
      return naoAutenticado();
    }
    if (caminho.startsWith('/api/auth/')) return naoAutenticado();
    return Response.json({ erro: { codigo: 'nao_encontrado' }, request_id: id }, { status: 404 });
  });

  await montarCascaParaTeste();
  await vi.waitFor(
    () => {
      expect(document.getElementById('login-view')?.hidden).toBe(false);
      expect(document.getElementById('login-feedback')?.textContent).toContain(
        'Seu acesso foi encerrado.',
      );
    },
    { timeout: 3000 },
  );
  expect(document.body.textContent).not.toContain('Seu acesso à Agenda não foi confirmado');
});
