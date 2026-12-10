import { z } from 'zod';
import { resolverUrlIntegracao } from './integracao-url.ts';

const idEvento = z.string().regex(/^[A-Za-z0-9_-]{1,1024}$/);
const horario = z.object({ dateTime: z.iso.datetime({ offset: true }).optional() });
const eventoGoogle = z.object({
  id: idEvento,
  etag: z.string().min(1).max(256).optional(),
  status: z.enum(['confirmed', 'tentative', 'cancelled']),
  eventType: z.string().optional(),
  summary: z.string().optional(),
  start: horario.optional(),
  end: horario.optional(),
  extendedProperties: z
    .object({
      private: z
        .object({ origem: z.string().optional(), ffcm_operacao: z.string().optional() })
        .optional(),
    })
    .optional(),
});

const colecao = z.object({
  accessRole: z.literal('owner'),
  items: z.array(eventoGoogle).default([]),
  nextPageToken: z.string().max(4096).optional(),
});

type EventoGoogle = z.infer<typeof eventoGoogle>;
type EventoImportavel =
  | { id: string; cancelado: true }
  | { id: string; cancelado: false; revisao: string; titulo: string; inicio: string; fim: string };

const campos =
  'id,etag,status,eventType,summary,start(dateTime),end(dateTime),extendedProperties(private(origem,ffcm_operacao))';
const endereco = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

function interpretar(evento: EventoGoogle): EventoImportavel | null {
  const privadas = evento.extendedProperties?.private;
  if (privadas?.origem === 'ffcmapp-espelho' || privadas?.ffcm_operacao !== undefined) return null;
  if (evento.status === 'cancelled') return { id: evento.id, cancelado: true };
  const inicio = evento.start?.dateTime;
  const fim = evento.end?.dateTime;
  const titulo = evento.summary?.trim();
  if (
    (evento.eventType !== undefined && evento.eventType !== 'default') ||
    !evento.etag ||
    !titulo ||
    titulo.length > 200 ||
    !inicio ||
    !fim ||
    Date.parse(inicio) >= Date.parse(fim)
  )
    return null;
  return { id: evento.id, cancelado: false, revisao: evento.etag, titulo, inicio, fim };
}

export function criarLeituraImportacaoAgenda(token: string, buscar: typeof fetch = fetch) {
  async function ler(url: URL, prazo: AbortSignal): Promise<unknown> {
    const resposta = await buscar(resolverUrlIntegracao(url), {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: prazo,
    });
    if (!resposta.ok) throw new Error('Leitura da agenda pessoal indisponível.');
    return resposta.json();
  }

  return {
    async listar(inicio: string, fim: string): Promise<EventoImportavel[]> {
      const de = Date.parse(z.iso.datetime({ offset: true }).parse(inicio));
      const ate = Date.parse(z.iso.datetime({ offset: true }).parse(fim));
      if (ate <= de || ate - de > 31 * 86_400_000)
        throw new Error('Período da agenda pessoal inválido.');
      const url = new URL(endereco);
      url.search = new URLSearchParams({
        timeMin: inicio,
        timeMax: fim,
        singleEvents: 'true',
        eventTypes: 'default',
        maxResults: '100',
        fields: `accessRole,nextPageToken,items(${campos})`,
      }).toString();
      const prazo = AbortSignal.timeout(12_000);
      const itens: EventoImportavel[] = [];
      for (let pagina = 0; pagina < 5; pagina += 1) {
        const resposta = colecao.parse(await ler(url, prazo));
        for (const evento of resposta.items) {
          const item = interpretar(evento);
          if (item && !item.cancelado) itens.push(item);
        }
        if (!resposta.nextPageToken) return itens;
        url.searchParams.set('pageToken', resposta.nextPageToken);
      }
      throw new Error('Selecione um período menor para consultar a agenda pessoal.');
    },

    async consultar(id: string): Promise<EventoImportavel | null> {
      const eventoId = idEvento.parse(id);
      const url = new URL(`${endereco}/${encodeURIComponent(eventoId)}`);
      url.searchParams.set('fields', campos);
      const encontrado = eventoGoogle.parse(await ler(url, AbortSignal.timeout(12_000)));
      if (encontrado.id !== eventoId) throw new Error('Leitura da agenda pessoal indisponível.');
      return interpretar(encontrado);
    },
  };
}
