// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const casoId = '10000000-0000-4000-8000-00000000000c';
const sessaoA = '20000000-0000-4000-8000-00000000000a';
const sessaoB = '20000000-0000-4000-8000-00000000000b';
const usuarioId = '30000000-0000-4000-8000-000000000003';
const envelope = (dados: unknown) => Response.json({ dados, request_id: casoId });

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

/* Revisão de segurança do #136 (B1): a aba guardou a sessão A, mas o cookie já é da sessão B
 * (nova entrada em outra aba). A carteira antecipada sai endereçada a A; a confirmação traz
 * B. O que foi lido para A não pode aparecer nem ser adotado: a tela relê com B. */
it('sessão confirmada diferente da guardada: nada lido para a antiga chega à tela', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  window.history.replaceState(null, '', '/#carteira');
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-google', sessaoA);
  const enderecados: (string | null)[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    if (url.pathname === '/api/sessao')
      return envelope({
        session_id: sessaoB,
        usuario: { id: usuarioId, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (url.pathname === '/api/pacientes') {
      const alvo = new Headers(init.headers).get('x-sessao');
      enderecados.push(alvo);
      const nome = alvo === sessaoA ? 'Pessoa Lida Para A Sessão Antiga' : 'Pessoa Da Sessão Atual';
      return envelope({
        itens: [{ id: casoId, nome, nome_preferencia: null, versao: 1 }],
        proximo_cursor: null,
      });
    }
    return new Response(null, { status: 404 });
  });
  await montarCascaParaTeste();
  const lista = document.getElementById('patients-view');
  await vi.waitFor(() => expect(lista?.textContent).toContain('Pessoa Da Sessão Atual'));
  expect(lista?.textContent).not.toContain('Pessoa Lida Para A Sessão Antiga');
  expect(enderecados).toEqual([sessaoA, sessaoB]);
  expect(sessionStorage.getItem('sessao-google')).toBe(sessaoB);
});
