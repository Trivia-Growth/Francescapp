// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const casoId = '10000000-0000-4000-8000-00000000000b';
const sessionId = '20000000-0000-4000-8000-000000000002';
const usuarioId = '30000000-0000-4000-8000-000000000002';
const envelope = (dados: unknown) => Response.json({ dados, request_id: casoId });

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

/* Conta da família que entrou pelo Google: antes da sessão o cliente ainda não sabe o
 * perfil e a carteira antecipada sai pela rota da equipe. Confirmado o perfil, essa leitura
 * é descartada — nada dela chega à tela — e a lista vem da rota da família. */
it('família pelo Google descarta a carteira antecipada e lê pela rota da família', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  window.history.replaceState(null, '', '/#carteira');
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-google', sessionId);
  const linha: string[] = [];
  const pessoa = (nome: string) => ({
    itens: [{ id: casoId, nome, nome_preferencia: null, versao: 1 }],
    proximo_cursor: null,
  });
  vi.stubGlobal('fetch', async (url: URL) => {
    linha.push(url.pathname);
    if (url.pathname === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id: usuarioId, perfil: 'familia', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (url.pathname === '/api/pacientes') return envelope(pessoa('Leitura da Rota da Equipe'));
    if (url.pathname === '/api/familiar/pacientes')
      return envelope(pessoa('Pessoa Fictícia da Família'));
    return new Response(null, { status: 404 });
  });
  await montarCascaParaTeste();
  const lista = document.getElementById('patients-view');
  await vi.waitFor(() => expect(lista?.textContent).toContain('Pessoa Fictícia da Família'));
  expect(linha).toContain('/api/familiar/pacientes');
  expect(lista?.textContent).not.toContain('Leitura da Rota da Equipe');
});
