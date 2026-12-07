// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { criarErroPublicoSemCampos } from '../packages/contracts/src/erros.js';
import { montarCascaParaTeste } from './teste-casca.js';

/** Dados fictícios. O transporte simulado prova a decisão local da casca, não o servidor. */
const casoId = '10000000-0000-4000-8000-00000000000b';
const sessionId = '20000000-0000-4000-8000-000000000002';
const usuarioId = '30000000-0000-4000-8000-000000000002';
const envelope = (dados: unknown) => Response.json({ dados, request_id: casoId });
const naoEncontrado = () =>
  Response.json(criarErroPublicoSemCampos('nao_encontrado', casoId), { status: 404 });

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

it.each([
  { portal: 'desligado', destino: 'diario' },
  { portal: 'ligado', destino: 'falar-com-equipe' },
] as const)(
  'endereço salvo de Falar com a equipe com o Portal $portal abre $destino',
  async ({ portal, destino }) => {
    document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
    window.history.replaceState(null, '', `#paciente/${casoId}/falar-com-equipe`);
    sessionStorage.setItem('modo-acesso', 'familiar');
    sessionStorage.setItem('fluxo-familiar', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-familiar', sessionId);
    const carteira = '/api/familiar/pacientes';
    const pessoa = { id: casoId, nome: 'Pessoa Fictícia', nome_preferencia: null, versao: 1 };
    const pedidos: string[] = [];
    vi.stubGlobal('fetch', async (entrada: URL | string, opcoes?: RequestInit) => {
      const { pathname } = new URL(String(entrada), window.location.origin);
      pedidos.push(`${opcoes?.method ?? 'GET'} ${pathname}`);
      if (pathname === '/api/familiar/sessao')
        return envelope({
          session_id: sessionId,
          usuario: { id: usuarioId, perfil: 'familia', ativo: true, versao: 1 },
          capacidades: [],
        });
      if (pathname === carteira) return envelope({ itens: [pessoa], proximo_cursor: null });
      if (pathname === `${carteira}/${casoId}`) return envelope(pessoa);
      if (pathname === `${carteira}/${casoId}/portal`)
        return portal === 'desligado'
          ? naoEncontrado()
          : envelope({
              paciente_id: casoId,
              itens: [],
              corte: '2026-12-02T21:00:00Z',
              equipe: [],
              proximo_cursor: null,
            });
      if (pathname === '/api/diario/disponibilidade')
        return envelope({ disponivel: true, areas: [] });
      if (pathname === `/api/pacientes/${casoId}/diario`) return envelope([]);
      return naoEncontrado();
    });

    await montarCascaParaTeste();
    await vi.waitFor(
      () => {
        expect(window.location.hash).toBe(`#paciente/${casoId}/${destino}`);
        const retorno = Array.from(
          document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
        ).find((input) =>
          input.labels?.[0]?.textContent?.includes('Gostaria de um retorno da coordenação'),
        );
        if (portal === 'ligado') {
          const campo = Array.from(document.querySelectorAll('textarea')).find(
            (textarea) => textarea.labels?.[0]?.textContent?.trim() === 'Sua mensagem',
          );
          expect(campo).toBeDefined();
          expect(campo?.form?.querySelector('button[type="submit"]')?.textContent?.trim()).toBe(
            'Enviar mensagem',
          );
          expect(retorno).toBeUndefined();
        } else {
          expect(retorno?.checked).toBe(false);
        }
      },
      { timeout: 4000 },
    );
    // A capacidade é a mesma leitura do feed da página inicial, sem consulta extra ao Diário.
    expect(pedidos.filter((p) => p.endsWith('/portal'))).toHaveLength(1);
  },
);
