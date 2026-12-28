import { describe, expect, it, vi } from 'vitest';
import { chaveDespacho, dispararCronLocal } from './agenda-espelho-cron-local.ts';

const edge = 'http://127.0.0.1:55466';
const caminho = '/functions/v1/agenda-google/espelho-envio';
const pedido = {
  method: 'POST',
  url: `https://agenda-ficticia.example.test${caminho}`,
  headers: { 'content-type': 'application/json', 'x-ffcm-despacho': chaveDespacho },
  body: '{}',
};
const responder = (envelope: unknown, falhou = false) =>
  JSON.stringify({ pedido: envelope, falhou });

describe('ponte cron local da Agenda', () => {
  it('só encaminha o envelope ao loopback depois de a transação de captura terminar em rollback', async () => {
    const sql = vi.fn((texto: string) => {
      expect(texto).toMatch(
        /begin isolation level read committed;[\s\S]+agenda_espelho_disparar\(\)[\s\S]+net\.http_request_queue[\s\S]+rollback;$/,
      );
      expect(texto).not.toMatch(/\bcommit\s*;/i);
      return responder(pedido);
    });
    const enviar = vi.fn<typeof fetch>().mockResolvedValue(new Response());
    await dispararCronLocal(sql, edge, 'cron', enviar);
    expect(enviar).toHaveBeenCalledExactlyOnceWith(
      edge + caminho,
      expect.objectContaining({
        method: pedido.method,
        body: pedido.body,
        redirect: 'error',
      }),
    );
    expect(new Headers(enviar.mock.calls[0]?.[1]?.headers).get('x-ffcm-despacho')).toBe(
      chaveDespacho,
    );
    expect(sql.mock.invocationCallOrder[0]).toBeLessThan(enviar.mock.invocationCallOrder[0] ?? 0);
  });

  it('distingue fila ociosa de erro do cron e recusa URL inesperada', async () => {
    const enviar = vi.fn<typeof fetch>();
    await expect(
      dispararCronLocal(() => responder(null), edge, 'cron', enviar),
    ).resolves.toBeNull();
    await expect(
      dispararCronLocal(() => responder(null, true), edge, 'cron', enviar),
    ).rejects.toThrow();
    await expect(
      dispararCronLocal(
        () => responder({ ...pedido, url: 'https://outro.example.test' }),
        edge,
        'cron',
        enviar,
      ),
    ).rejects.toThrow();
    const sql = vi.fn();
    await expect(
      dispararCronLocal(sql, 'https://fora.example.test:55466', 'cron', enviar),
    ).rejects.toThrow();
    expect(sql).not.toHaveBeenCalled();
    expect(enviar).not.toHaveBeenCalled();
  });
});
