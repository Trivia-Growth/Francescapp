// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const casoId = '10000000-0000-4000-8000-00000000000a';
const sessionId = '20000000-0000-4000-8000-000000000001';
const usuarioId = '30000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: casoId });

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

/* F1 do diagnóstico de carregamento (01/12/2026). Na recarga com o id da sessão guardado na
 * aba (aqui, o do Google), "Seu dia" pede as duas listas junto com `/api/sessao`, e não
 * depois dela, e a tela adota essas leituras em vez de repeti-las. Arquivo de um teste só: o
 * `main.js` registra ouvintes em `document` que `vi.resetModules()` não remove. */
it('recarga de "Seu dia" lê a carteira junto com a sessão e não repete a leitura', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-google', sessionId);
  const linha: string[] = [];
  let confirmar: () => void = () => {};
  const sessaoPendente = new Promise<void>((resolver) => {
    confirmar = resolver;
  });
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    const pedido = `${url.pathname}${url.search}`;
    linha.push(pedido);
    if (url.pathname === '/api/sessao') {
      await sessaoPendente;
      return envelope({
        session_id: sessionId,
        usuario: { id: usuarioId, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    }
    expect(new Headers(init.headers).get('x-sessao')).toBe(sessionId);
    if (url.pathname === '/api/pacientes')
      return envelope({
        itens: [
          {
            id: casoId,
            nome: 'Caso Fictício da Recarga',
            nome_preferencia: null,
            versao: 1,
            sinal: { estado: 'atencao_operacional', motivos: ['Motivo fictício.'] },
          },
        ],
        proximo_cursor: null,
      });
    return new Response(null, { status: 404 });
  });
  await montarCascaParaTeste();
  // Antes de a sessão responder, as duas listas de "Seu dia" já saíram.
  await vi.waitFor(() =>
    expect(linha).toEqual(
      expect.arrayContaining([
        '/api/sessao',
        '/api/pacientes?limite=25',
        '/api/pacientes?limite=25&filtro_pendencia=abertas',
      ]),
    ),
  );
  const home = document.getElementById('home-view');
  expect(home?.textContent ?? '').not.toContain('Caso Fictício da Recarga');
  confirmar();
  await vi.waitFor(() => expect(home?.textContent).toContain('Caso Fictício da Recarga'));
  await new Promise((resolver) => setTimeout(resolver, 50));
  expect(linha.filter((pedido) => pedido === '/api/pacientes?limite=25')).toHaveLength(1);
  expect(
    linha.filter((pedido) => pedido === '/api/pacientes?limite=25&filtro_pendencia=abertas'),
  ).toHaveLength(1);
});
