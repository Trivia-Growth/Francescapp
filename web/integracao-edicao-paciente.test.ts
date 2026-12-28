// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { within } from '@testing-library/dom';
import { afterEach, expect, it, vi } from 'vitest';

const id = '10000000-0000-4000-8000-000000000001';
const sessionId = '20000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
let desmontarCampos: (() => void) | undefined;
afterEach(() => {
  desmontarCampos?.();
  desmontarCampos = undefined;
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
  vi.resetModules();
});

function abrirMaisDaFicha() {
  const mais = document.querySelector<HTMLDetailsElement>('#ficha-mais-secoes');
  const resumo = mais?.querySelector('summary');
  if (!mais || !resumo) throw new Error('Menu Mais da ficha indisponível.');
  resumo.click();
  expect(mais.open).toBe(true);
  return within(mais);
}

it('não oferece edição enquanto as rotas de paciente não estão disponíveis', async () => {
  window.history.replaceState(null, '', '#carteira');
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  const fetch = vi.fn(async (url: URL) => {
    if (url.pathname === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
        capacidades: ['administrar_cadastro'],
      });
    if (url.pathname === '/api/pacientes')
      return envelope({
        itens: [{ id, nome: 'Paciente fictício', nome_preferencia: null, versao: 1 }],
        proximo_cursor: null,
      });
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetch);
  desmontarCampos = (await import('./main.js')).desmontarCamposDeCadastro;
  await vi.waitFor(() => expect(document.querySelector('button[data-paciente-id]')).not.toBeNull());
  document.querySelector<HTMLButtonElement>('button[data-paciente-id]')?.click();
  abrirMaisDaFicha().getByRole('button', { name: 'Configuração do caso', exact: true }).click();
  await vi.waitFor(() => expect(window.location.hash).toBe(`#paciente/${id}/cadastro`));
  await vi.waitFor(() =>
    expect(document.getElementById('ficha-painel')?.textContent).toContain(
      'A edição do cadastro ainda não está disponível neste ambiente.',
    ),
  );
  expect(fetch.mock.calls.some(([url]) => url.pathname === `/api/pacientes/${id}`)).toBe(false);
});

it.each([
  { perfil: 'administrador', capacidades: ['administrar_cadastro'], visivel: true },
  { perfil: 'profissional', capacidades: [], visivel: false },
])(
  'oferece edição somente com disponibilidade e autorização: $perfil',
  async ({ perfil, capacidades, visivel }) => {
    window.history.replaceState(null, '', '#carteira');
    document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessionId);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => {
        if (url.pathname === '/api/sessao')
          return envelope({
            session_id: sessionId,
            usuario: { id, perfil, ativo: true, versao: 1 },
            capacidades,
          });
        if (url.pathname === '/api/pacientes')
          return envelope({
            itens: [{ id, nome: 'Paciente fictício', nome_preferencia: null, versao: 1 }],
            proximo_cursor: null,
          });
        if (url.pathname === '/api/pacientes/edicao/disponibilidade')
          return envelope({ disponivel: true });
        return new Response(null, { status: 404 });
      }),
    );
    desmontarCampos = (await import('./main.js')).desmontarCamposDeCadastro;
    await vi.waitFor(() =>
      expect(document.querySelector('button[data-paciente-id]')).not.toBeNull(),
    );
    document.querySelector<HTMLButtonElement>('button[data-paciente-id]')?.click();
    const configuracao = abrirMaisDaFicha().queryByRole('button', {
      name: 'Configuração do caso',
      exact: true,
    });
    if (visivel) {
      if (!configuracao)
        throw new Error('Configuração do caso indisponível para a administradora.');
      configuracao.click();
      await vi.waitFor(() => expect(window.location.hash).toBe(`#paciente/${id}/cadastro`));
      await vi.waitFor(() =>
        expect(document.getElementById('ficha-painel')?.textContent).toContain(
          'Contatos cadastrados',
        ),
      );
      expect(document.getElementById('ficha-painel')?.textContent).not.toContain(
        'A edição do cadastro ainda não está disponível neste ambiente.',
      );
    } else {
      expect(configuracao).toBeNull();
      expect(document.getElementById('ficha-aba-cadastro')).toBeNull();
    }
  },
);
