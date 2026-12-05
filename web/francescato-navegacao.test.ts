// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { fireEvent } from '@testing-library/dom';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const sessionId = '20000000-0000-4000-8000-000000000001';
const usuarioId = '30000000-0000-4000-8000-000000000001';
const resposta = (dados: unknown) => Response.json({ dados, request_id: id });
const pagina = (nome: string) =>
  resposta({
    itens: [
      {
        id,
        nome,
        nome_preferencia: null,
        versao: 1,
        sinal: { estado: 'atencao_operacional', motivos: ['Motivo fictício.'] },
      },
    ],
    proximo_cursor: null,
  });

type Pedido = {
  url: URL;
  sinal: AbortSignal;
  responder: (resposta: Response) => void;
};

function elemento<T extends HTMLElement = HTMLElement>(id: string): T {
  const encontrado = document.getElementById(id);
  if (!encontrado) throw new Error(`Elemento ausente: ${id}`);
  return encontrado as T;
}

function ponteiro(atalho: HTMLElement, tipo: string, pointerType: 'mouse' | 'touch') {
  const evento = new Event(tipo, { bubbles: true });
  Object.defineProperty(evento, 'pointerType', { value: pointerType });
  atalho.dispatchEvent(evento);
}

afterEach(() => {
  Reflect.deleteProperty(document, 'hidden');
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it(
  'compartilha leituras entre gesto e rota, mantém a lista diante de falha da agenda e descarta recortes e acesso vencidos',
  { timeout: 10_000 },
  async () => {
    document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
    sessionStorage.setItem('modo-acesso', 'google');
    sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-google', sessionId);
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const pedidos: Pedido[] = [];
    let sessaoRevogada = false;
    let conexoesAgenda = 0;
    let responderAgenda: ((resposta: Response) => void) | undefined;
    vi.stubGlobal('fetch', (destino: URL | string, init: RequestInit) => {
      const url = new URL(destino, location.origin);
      if (url.pathname === '/api/sessao')
        return Promise.resolve(
          sessaoRevogada
            ? new Response(null, { status: 401 })
            : resposta({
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
      if (url.pathname === '/api/agenda/google/conexao') {
        conexoesAgenda += 1;
        return Promise.resolve(Response.json({ estado: 'conectado' }));
      }
      if (url.pathname === '/api/agenda/google/compromissos')
        return new Promise<Response>((resolve) => {
          responderAgenda = resolve;
        });
      if (url.pathname === '/api/pacientes') {
        const sinal = init.signal;
        if (!sinal) throw new Error('A leitura da Carteira saiu sem cancelamento.');
        // O transporte fictício responde mesmo se o AbortSignal for disparado.
        // Assim o teste também exige a guarda de publicação.
        return new Promise<Response>((responder) => pedidos.push({ url, sinal, responder }));
      }
      return Promise.resolve(new Response(null, { status: 503 }));
    });
    const pedir = async (indice: number) => {
      await vi.waitFor(() => expect(pedidos.length).toBeGreaterThan(indice));
      return pedidos[indice] as Pedido;
    };
    const linha = () => document.querySelector<HTMLButtonElement>(`[data-paciente-id="${id}"]`);

    await montarCascaParaTeste();
    await pedir(1);
    await vi.waitFor(() => expect(responderAgenda).toBeDefined());
    const geral = pedidos.find((pedido) => !pedido.url.searchParams.has('filtro_pendencia'));
    const fila = pedidos.find((pedido) => pedido.url.searchParams.has('filtro_pendencia'));
    expect(geral).toBeDefined();
    expect(fila).toBeDefined();
    const atalho = elemento('home-view').querySelector<HTMLAnchorElement>('a[href="#carteira"]');
    if (!atalho) throw new Error('Atalho de Casos ausente.');
    atalho.focus();
    expect(pedidos).toHaveLength(2);
    atalho.blur();
    // Ainda há um consumidor na Home para esta leitura.
    expect(geral?.sinal.aborted).toBe(false);
    fila?.responder(pagina('Pessoa da fila'));
    await vi.waitFor(() => expect(elemento('home-view').textContent).toContain('Pessoa da fila'));
    geral?.responder(new Response(null, { status: 503 }));
    await vi.waitFor(() => expect(elemento('home-view').textContent).toContain('Tentar novamente'));

    ponteiro(atalho, 'pointerover', 'mouse');
    const abandonado = await pedir(2);
    ponteiro(atalho, 'pointerout', 'mouse');
    await vi.waitFor(() => expect(abandonado.sinal.aborted).toBe(true));
    abandonado.responder(pagina('Resposta abandonada'));

    ponteiro(atalho, 'pointerdown', 'touch');
    const toqueCancelado = await pedir(3);
    ponteiro(atalho, 'pointercancel', 'touch');
    await vi.waitFor(() => expect(toqueCancelado.sinal.aborted).toBe(true));
    toqueCancelado.responder(pagina('Resposta de toque cancelado'));

    ponteiro(atalho, 'pointerdown', 'touch');
    const adotado = await pedir(4);
    expect(adotado.url.searchParams.has('filtro_pendencia')).toBe(false);
    ponteiro(atalho, 'pointerout', 'touch');
    await Promise.resolve();
    expect(adotado.sinal.aborted).toBe(false);
    atalho.click();
    await vi.waitFor(() => expect(elemento('lista-view').hidden).toBe(false));
    expect(adotado.sinal.aborted).toBe(false);
    adotado.responder(pagina('Pessoa navegável'));
    await vi.waitFor(() => expect(linha()?.textContent).toContain('Pessoa navegável'));
    expect(pedidos).toHaveLength(5);
    expect(conexoesAgenda).toBe(1);
    await vi.waitFor(() => expect(responderAgenda).toBeDefined());
    expect(linha()?.disabled).toBe(false);
    responderAgenda?.(new Response(null, { status: 503 }));
    await vi.waitFor(() =>
      expect(elemento('lista-view').textContent).toContain('A agenda está indisponível'),
    );
    expect(linha()?.textContent).toContain('Pessoa navegável');

    const filtro = elemento<HTMLSelectElement>('filtro-carteira-pendencia');
    filtro.value = 'abertas';
    filtro.dispatchEvent(new Event('change'));
    const recorteAntigo = await pedir(5);
    filtro.value = 'nenhuma';
    filtro.dispatchEvent(new Event('change'));
    const recorteAtual = await pedir(6);
    await vi.waitFor(() => expect(recorteAntigo.sinal.aborted).toBe(true));
    expect(recorteAtual.url.searchParams.get('filtro_pendencia')).toBe('nenhuma');
    recorteAtual.responder(pagina('Pessoa do recorte'));
    recorteAntigo.responder(pagina('Pessoa de outro recorte'));
    await vi.waitFor(() => expect(linha()?.textContent).toContain('Pessoa do recorte'));

    const busca = () => elemento<HTMLInputElement>('busca-carteira');
    fireEvent.change(busca(), { target: { value: 'recorte' } });
    linha()?.focus();
    linha()?.click();
    await vi.waitFor(() => expect(elemento('ficha-voltar')).toBeDefined());
    elemento('ficha-voltar').click();
    const retorno = await pedir(7);
    expect(retorno.url.searchParams.get('filtro_pendencia')).toBe('nenhuma');
    expect(busca().value).toBe('recorte');
    expect(document.activeElement).toBe(linha());

    sessaoRevogada = true;
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(elemento('patients-view').hidden).toBe(true);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(elemento('login-view').hidden).toBe(false));
    retorno.responder(pagina('Resposta de acesso revogado'));
    await vi.waitFor(() => expect(retorno.sinal.aborted).toBe(true));
    await new Promise((resolver) => setTimeout(resolver, 0));
    expect(linha()).toBeNull();
    expect(document.getElementById('busca-carteira')).toBeNull();
    expect(elemento('patients-view').hidden).toBe(true);
  },
);
