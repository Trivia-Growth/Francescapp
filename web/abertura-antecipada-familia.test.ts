// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const casoId = '10000000-0000-4000-8000-00000000000b';
const outroCasoId = '10000000-0000-4000-8000-00000000000c';
const sessionId = '20000000-0000-4000-8000-000000000002';
const usuarioId = '30000000-0000-4000-8000-000000000002';
const envelope = (dados: unknown) => Response.json({ dados, request_id: casoId });

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

const rotas = ['#home', '#carteira', `#paciente/${casoId}/dados`];

it.each(
  (['interno', 'familiar', 'google'] as const).flatMap((modo) =>
    rotas.map((rota) => ({ modo, rota })),
  ),
)(
  'restauração familiar via $modo em $rota espera o perfil e só lê sua projeção',
  async ({ modo, rota }) => {
    document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
    window.history.replaceState(null, '', rota);
    sessionStorage.setItem('modo-acesso', modo);
    sessionStorage.setItem(`fluxo-${modo}`, 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem(`sessao-${modo}`, sessionId);
    const sessao = modo === 'familiar' ? '/api/familiar/sessao' : '/api/sessao';
    const carteira = '/api/familiar/pacientes';
    const caso = `${carteira}/${casoId}`;
    const pedidos: string[] = [];
    const pessoa = {
      id: casoId,
      nome: 'Pessoa Fictícia da Família',
      nome_preferencia: null,
      versao: 1,
    };
    let responderSessao: ((resposta: Response) => void) | undefined;

    vi.stubGlobal('fetch', async (url: URL) => {
      // Registra o início do pedido, inclusive se for cancelado mais tarde.
      pedidos.push(url.pathname);
      if (url.pathname === sessao)
        return new Promise<Response>((resolver) => {
          responderSessao = resolver;
        });
      if (url.pathname === carteira)
        return envelope({
          itens: [pessoa, { ...pessoa, id: outroCasoId, nome: 'Outro Caso Fictício' }],
          proximo_cursor: null,
        });
      if (url.pathname === caso) return envelope(pessoa);
      return new Response(null, { status: 403 });
    });

    await montarCascaParaTeste();
    await vi.waitFor(() => expect(responderSessao).toBeDefined());
    expect(pedidos).toEqual([sessao]);
    expect(document.getElementById('patients-view')?.hidden).toBe(true);

    responderSessao?.(
      envelope({
        session_id: sessionId,
        usuario: { id: usuarioId, perfil: 'familia', ativo: true, versao: 1 },
        capacidades: [],
      }),
    );
    if (rota.startsWith('#paciente/')) {
      await vi.waitFor(() =>
        expect(document.getElementById('ficha-painel')?.textContent).toContain(pessoa.nome),
      );
      expect(pedidos).toEqual([sessao, carteira, caso]);
    } else {
      const lista = document.getElementById('lista-view');
      await vi.waitFor(() => expect(lista?.textContent).toContain(pessoa.nome));
      expect(pedidos).toEqual([sessao, carteira]);
    }
  },
);
