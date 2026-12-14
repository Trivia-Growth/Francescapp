import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { reterResposta } from './cadastro-relato-portal-resposta-retida.mjs';

const url = 'http://fixture.invalid/resposta';
const bytes = Buffer.from('{"fixture":true}');

function prepararDuble() {
  const pagina = new EventEmitter();
  const ordem = [];
  const registros = [];
  const pedido = { failure: vi.fn(() => null) };
  const resposta = {
    status: () => 200,
    body: async () => bytes,
    headers: () => ({
      connection: 'keep-alive, x-transporte',
      'x-transporte': 'fixture',
      'keep-alive': 'timeout=5',
      'transfer-encoding': 'chunked',
      'content-encoding': 'gzip',
      'content-length': '40',
      'content-type': 'application/json',
      'cache-control': 'private, no-store',
    }),
    dispose: async () => void ordem.push('dispose'),
  };
  const rota = {
    request: () => pedido,
    fetch: vi.fn(async () => resposta),
    fulfill: vi.fn(async () => {
      ordem.push('fulfill');
      expect(ordem).not.toContain('unroute');
      pagina.emit('requestfinished', pedido);
    }),
    abort: vi.fn(async () => {}),
  };
  let interceptar;
  pagina.route = async (endereco, handler, opcoes) => {
    expect(endereco).toBe(url);
    expect(opcoes).toEqual({ times: 1 });
    interceptar = handler;
    ordem.push('route');
  };
  pagina.unroute = async (endereco, handler) => {
    expect(endereco).toBe(url);
    expect(handler).toBe(interceptar);
    ordem.push('unroute');
  };
  const iniciar = (opcoes = {}) =>
    reterResposta(pagina, url, {
      prazoMs: 35,
      registrar: (...evento) => registros.push(evento),
      enquantoRetida: async (esperar) => {
        void interceptar(rota);
        await esperar();
        ordem.push('capturada');
        await opcoes.enquantoCapturada?.();
      },
      ...opcoes,
    });
  return { pagina, iniciar, ordem, registros, rota, pedido };
}

function falharPedido(pagina, pedido, errorText = 'net::ERR_ABORTED') {
  pedido.failure.mockReturnValue({ errorText });
  pagina.emit('requestfailed', pedido);
}

describe('resposta real retida da prova Chromium 2A', () => {
  it('espera a entrega antes de remover a rota e reproduz o conteúdo com cabeçalhos válidos', async () => {
    const d = prepararDuble();
    await expect(d.iniciar()).resolves.toBe('LIBERADA');
    expect(d.ordem).toEqual(['route', 'capturada', 'fulfill', 'dispose', 'unroute']);
    expect(d.rota.fulfill).toHaveBeenCalledExactlyOnceWith({
      status: 200,
      headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' },
      body: bytes,
    });
    expect(d.registros).toEqual([
      ['CAPTURA', 'OK'],
      ['FULFILL', 'OK'],
      ['ENTREGA', 'LIBERADA'],
    ]);
    expect(d.pagina.listenerCount('requestfinished')).toBe(0);
    expect(d.pagina.listenerCount('requestfailed')).toBe(0);
  });

  it('aceita o cancelamento comprovado antes de liberar em uma troca I5', async () => {
    const d = prepararDuble();
    await expect(
      d.iniciar({
        aceitarCancelamento: true,
        enquantoCapturada: () => falharPedido(d.pagina, d.pedido),
      }),
    ).resolves.toBe('CANCELADA');
    expect(d.rota.fulfill).not.toHaveBeenCalled();
    expect(d.registros).toEqual([
      ['CAPTURA', 'OK'],
      ['FULFILL', 'DISPENSADO'],
      ['ENTREGA', 'CANCELADA'],
      ['CANCELAMENTO', 'COMPROVADO'],
    ]);
  });

  it('aceita cancelamento durante o fulfill se requestfailed comprovar o mesmo pedido', async () => {
    const d = prepararDuble();
    d.rota.fulfill.mockImplementation(async () => {
      falharPedido(d.pagina, d.pedido);
      throw new Error('[TESTE] erro bruto reservado');
    });
    await expect(d.iniciar({ aceitarCancelamento: true })).resolves.toBe('CANCELADA');
    expect(d.registros).toContainEqual(['FULFILL', 'FALHOU']);
    expect(d.registros).toContainEqual(['CANCELAMENTO', 'COMPROVADO']);
  });

  it('reprova o cancelamento comprovado na I3 mesmo com captura válida', async () => {
    const d = prepararDuble();
    await expect(
      d.iniciar({ enquantoCapturada: () => falharPedido(d.pagina, d.pedido) }),
    ).rejects.toThrow('Falha na entrega da resposta retida.');
    expect(d.registros).toContainEqual(['CANCELAMENTO', 'COMPROVADO']);
  });

  it('ignora o cancelamento de outro pedido e não converte erro de fulfill em cancelamento', async () => {
    const d = prepararDuble();
    d.rota.fulfill.mockRejectedValue(new Error('[TESTE] mensagem bruta reservada'));
    await expect(
      d.iniciar({
        aceitarCancelamento: true,
        enquantoCapturada: () => falharPedido(d.pagina, { failure: vi.fn() }),
      }),
    ).rejects.toThrow('Falha na entrega da resposta retida.');
    expect(d.registros).toEqual([
      ['CAPTURA', 'OK'],
      ['FULFILL', 'FALHOU'],
      ['ENTREGA', 'TIMEOUT'],
    ]);
  });

  it('reprova uma falha de rede do próprio pedido que não é cancelamento', async () => {
    const d = prepararDuble();
    d.rota.fulfill.mockImplementation(async () =>
      falharPedido(d.pagina, d.pedido, 'net::ERR_FAILED'),
    );
    await expect(d.iniciar({ aceitarCancelamento: true })).rejects.toThrow(
      'Falha na entrega da resposta retida.',
    );
    expect(d.registros).toEqual([
      ['CAPTURA', 'OK'],
      ['FULFILL', 'OK'],
      ['ENTREGA', 'FALHOU'],
    ]);
  });

  it('reprova fulfill que resolve sem confirmação de entrega pelo Chromium', async () => {
    const d = prepararDuble();
    d.rota.fulfill.mockResolvedValue(undefined);
    await expect(d.iniciar()).rejects.toThrow('Falha na entrega da resposta retida.');
    expect(d.registros).toEqual([
      ['CAPTURA', 'OK'],
      ['FULFILL', 'OK'],
      ['ENTREGA', 'TIMEOUT'],
    ]);
    expect(d.ordem.slice(-2)).toEqual(['dispose', 'unroute']);
  });

  it('registra erro de captura sem usar a resposta nem deixar a rota retida', async () => {
    const d = prepararDuble();
    d.rota.fetch.mockResolvedValue({ status: () => 403, dispose: async () => {} });
    await expect(d.iniciar()).rejects.toThrow('Falha ao capturar a resposta.');
    expect(d.registros).toEqual([['CAPTURA', 'FALHOU']]);
    expect(d.rota.fulfill).not.toHaveBeenCalled();
    expect(d.rota.abort).toHaveBeenCalledOnce();
    expect(d.ordem.at(-1)).toBe('unroute');
  });

  it('remove a rota e os listeners se nenhum pedido for capturado no prazo', async () => {
    const d = prepararDuble();
    await expect(d.iniciar({ enquantoRetida: (esperar) => esperar() })).rejects.toThrow(
      'Prazo da captura da resposta retida esgotado.',
    );
    expect(d.registros).toEqual([['CAPTURA', 'TIMEOUT']]);
    expect(d.ordem).toEqual(['route', 'unroute']);
    expect(d.pagina.listenerCount('requestfailed')).toBe(0);
  });
});
