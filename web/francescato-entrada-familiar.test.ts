// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const outra = '10000000-0000-4000-8000-000000000002';
const sessionId = '20000000-0000-4000-8000-000000000001';
const usuarioId = '30000000-0000-4000-8000-000000000001';
const resposta = (dados: unknown) => Response.json({ dados, request_id: id });
const pessoa = (id: string) => ({
  id,
  nome: id === outra ? 'Outra pessoa acompanhada' : 'Pessoa acompanhada',
  nome_preferencia: null,
  versao: 1,
});

afterEach(() => {
  Reflect.deleteProperty(document, 'hidden');
  sessionStorage.clear();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('orienta família sem vínculo, abre a pessoa única após confirmação e mantém a escolha com vários vínculos', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'familiar');
  sessionStorage.setItem('fluxo-familiar', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-familiar', sessionId);
  let vinculos: string[] = [];
  const pedidos: string[] = [];
  vi.stubGlobal('fetch', async (destino: URL | string) => {
    const { pathname } = new URL(destino, location.origin);
    pedidos.push(pathname);
    if (pathname === '/api/familiar/sessao')
      return resposta({
        session_id: sessionId,
        usuario: { id: usuarioId, perfil: 'familia', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (pathname === '/api/familiar/pacientes')
      return resposta({ itens: vinculos.map(pessoa), proximo_cursor: null });
    if (pathname === `/api/familiar/pacientes/${id}`) return resposta(pessoa(id));
    return new Response(null, { status: 503 });
  });
  const orientacao = () => document.getElementById('casca-orientacao-familiar')?.textContent;
  await montarCascaParaTeste();
  await vi.waitFor(() =>
    expect(document.getElementById('list-empty')?.textContent).toContain('fale com a equipe'),
  );
  expect(pedidos).not.toContain(`/api/familiar/pacientes/${id}`);
  expect(pedidos).not.toContain('/api/pacientes');

  vinculos = [id];
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  document.dispatchEvent(new Event('visibilitychange'));
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(location.hash).toBe(`#paciente/${id}/dados`));
  expect(document.getElementById('ficha-view')?.textContent).toContain('Pessoa acompanhada');

  vinculos = [id, outra];
  document.getElementById('ficha-voltar')?.click();
  await vi.waitFor(() => expect(orientacao()).toContain('Escolha quem você acompanha'));
  expect(location.hash).toBe('#carteira');
  expect(pedidos).not.toContain(`/api/familiar/pacientes/${outra}`);
});
