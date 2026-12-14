import { describe, expect, it, vi } from 'vitest';
import { criarLeituraImportacaoAgenda } from './agenda-google-importacao-leitura.ts';

const inicio = '2026-12-11T14:00:00Z';
const fim = '2026-12-11T15:00:00Z';
const evento = {
  id: 'eventoteste',
  status: 'confirmed',
  etag: 'revisao1',
  summary: 'Compromisso fictício',
  start: { dateTime: inicio },
  end: { dateTime: fim },
};

describe('leitura da agenda pessoal para importação', () => {
  it('segue a paginação do primário por GET e exclui as duas origens de exportação', async () => {
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          accessRole: 'owner',
          nextPageToken: 'pagina2',
          items: [
            {
              ...evento,
              id: 'espelho',
              extendedProperties: { private: { origem: 'ffcmapp-espelho' } },
            },
            {
              ...evento,
              id: 'individual',
              extendedProperties: { private: { ffcm_operacao: 'escrita' } },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(Response.json({ accessRole: 'owner', items: [evento] }));
    const resultado = await criarLeituraImportacaoAgenda('token-ficticio', buscar).listar(
      inicio,
      fim,
    );
    expect(resultado).toEqual([
      {
        id: evento.id,
        cancelado: false,
        revisao: evento.etag,
        titulo: evento.summary,
        inicio,
        fim,
      },
    ]);
    for (const [url, opcoes] of buscar.mock.calls) {
      expect(new URL(String(url)).pathname).toBe('/calendar/v3/calendars/primary/events');
      expect(opcoes?.method).toBe('GET');
      expect(JSON.stringify(opcoes)).not.toContain('description');
    }
    expect(new URL(String(buscar.mock.calls[1]?.[0])).searchParams.get('pageToken')).toBe(
      'pagina2',
    );
  });

  it('distingue cancelamento explícito de falha de acesso', async () => {
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ id: evento.id, status: 'cancelled' }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    const agenda = criarLeituraImportacaoAgenda('token-ficticio', buscar);
    await expect(agenda.consultar(evento.id)).resolves.toEqual({ id: evento.id, cancelado: true });
    await expect(agenda.consultar(evento.id)).rejects.toThrow('indisponível');
  });

  it('rejeita uma listagem que perde acesso de titular numa página posterior', async () => {
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ accessRole: 'owner', items: [evento], nextPageToken: 'outra' }),
      )
      .mockResolvedValueOnce(Response.json({ accessRole: 'reader', items: [] }));
    await expect(
      criarLeituraImportacaoAgenda('token-ficticio', buscar).listar(inicio, fim),
    ).rejects.toThrow();
  });
});
