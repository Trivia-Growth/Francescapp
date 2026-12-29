// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { within } from '@testing-library/dom';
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

it(
  'prioriza o resumo de Seu dia do Case Manager e compartilha a lista em voo com Casos',
  { timeout: 10_000 },
  async () => {
    document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
    window.history.replaceState(null, '', '#home');
    sessionStorage.setItem('modo-acesso', 'google');
    sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-google', sessionId);
    const sessao = '/api/sessao';
    const lista = '/api/pacientes?limite=25';
    const fila = `${lista}&filtro_pendencia=abertas`;
    const resumo = '/api/pacientes/resumo';
    const agenda = '/api/agenda/google/conexao';
    const compromissos = '/api/agenda/google/compromissos';
    const pedidos: string[] = [];
    const leiturasDaHome = () =>
      pedidos
        .filter(
          (pedido) => pedido.startsWith('/api/pacientes') || pedido.startsWith('/api/agenda/'),
        )
        .sort();
    const responder = new Map<string, (resposta: Response) => void>();

    vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
      const pedido = url.pathname === compromissos ? compromissos : `${url.pathname}${url.search}`;
      pedidos.push(pedido);
      if (pedido !== sessao) expect(new Headers(init.headers).get('x-sessao')).toBe(sessionId);
      if (pedido === '/api/avisos' || pedido === '/api/financeiro/audiencia')
        return new Response(null, { status: 503 });
      return new Promise<Response>((resolver) => responder.set(pedido, resolver));
    });

    await montarCascaParaTeste();
    await vi.waitFor(() => expect(responder.has(sessao)).toBe(true));
    expect(pedidos).toEqual([sessao]);
    expect(document.getElementById('patients-view')?.hidden).toBe(true);
    responder.get(sessao)?.(
      envelope({
        session_id: sessionId,
        usuario: {
          id: usuarioId,
          perfil: 'profissional',
          funcao: 'case_manager',
          ativo: true,
          versao: 1,
        },
        capacidades: [],
      }),
    );
    await vi.waitFor(() => expect(leiturasDaHome()).toEqual([resumo, agenda].sort()));
    responder.get(agenda)?.(Response.json({ estado: 'conectado' }));
    await vi.waitFor(() => expect(responder.has(compromissos)).toBe(true));
    expect(leiturasDaHome()).toEqual([resumo, agenda, compromissos].sort());

    responder.get(resumo)?.(new Response(null, { status: 503 }));
    await vi.waitFor(() =>
      expect(leiturasDaHome()).toEqual([lista, fila, resumo, agenda, compromissos].sort()),
    );

    const pagina = envelope({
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
    const home = within(document.getElementById('home-view') as HTMLElement);
    responder.get(fila)?.(pagina.clone());
    await vi.waitFor(() =>
      expect(home.getByRole('link', { name: /Caso Fictício da Recarga/ })).toBeDefined(),
    );
    home.getByRole('link', { name: 'Ver todos os casos' }).click();
    const casos = within(document.getElementById('lista-view') as HTMLElement);
    await vi.waitFor(() => expect(document.getElementById('lista-view')?.hidden).toBe(false));
    responder.get(lista)?.(pagina);
    await vi.waitFor(() =>
      expect(
        casos.getByRole('button', { name: /Abrir ficha de Caso Fictício da Recarga/ }),
      ).toBeDefined(),
    );
    expect(leiturasDaHome()).toEqual([lista, fila, resumo, resumo, agenda, compromissos].sort());

    responder.get(resumo)?.(new Response(null, { status: 503 }));
    responder.get(compromissos)?.(new Response(null, { status: 503 }));
  },
);
