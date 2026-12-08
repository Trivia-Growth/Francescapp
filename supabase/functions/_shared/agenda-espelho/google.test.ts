import { describe, expect, it, vi } from 'vitest';
import { executarEspelho } from './despacho.ts';
import { criarGoogleEspelho, idEspelhoGoogle } from './google.ts';

const usuario = '00000000-0000-4000-8000-000000000001';
const registro = '00000000-0000-4000-8000-000000000002';
const tentativa = '00000000-0000-4000-8000-000000000003';
const agenda = 'calendario-ficticio@group.calendar.google.test';
const proprietario = 'agenda@example.test';
const origem = 'https://app.example.test';

const fakeCifra = { decifrar: async () => 'Pessoa Fictícia' };
const envelope = {
  formato: 1 as const,
  key_id: 'teste',
  nonce: 'a'.repeat(16),
  ciphertext: 'YQ',
  tag: 'a'.repeat(22),
};

describe('Edge do espelho com Google simulado', () => {
  it('reaproveita o calendário depois de perder a resposta da criação', async () => {
    let criada: { description: string; id: string } | undefined;
    const buscar = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === 'GET') return Response.json({ items: criada ? [criada] : [] });
      criada = { ...JSON.parse(String(init?.body)), id: agenda, dataOwner: proprietario };
      throw new Error('Resposta perdida.');
    });
    const google = criarGoogleEspelho('token-ficticio', new AbortController().signal, buscar);
    await expect(google.criarAgenda(usuario, tentativa, proprietario)).rejects.toThrow();
    await expect(google.criarAgenda(usuario, tentativa, proprietario)).resolves.toBe(agenda);
    expect(buscar.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  });

  it('repete criação com o mesmo ID, altera horário e limpa antes de excluir', async () => {
    const metodos: string[] = [];
    const eventos = new Map<string, Record<string, unknown>>();
    const buscar = vi.fn<typeof fetch>(async (url, init) => {
      const metodo = init?.method ?? 'GET';
      metodos.push(metodo);
      const id = new URL(String(url)).pathname.split('/').at(-1) ?? '';
      if (metodo === 'GET') return Response.json(eventos.get(id));
      if (metodo === 'DELETE') {
        eventos.delete(id);
        return new Response(null, { status: 204 });
      }
      if (metodo === 'PUT' && !eventos.has(id)) return new Response(null, { status: 404 });
      const corpo = JSON.parse(String(init?.body));
      if (metodo === 'POST') {
        eventos.set(corpo.id, corpo);
        throw new Error('Resposta perdida.');
      }
      const resultado = {
        ...eventos.get(id),
        ...corpo,
        etag: metodo === 'PATCH' ? '"limpa"' : '"editada"',
      };
      eventos.set(id, resultado);
      return Response.json(resultado);
    });
    const google = criarGoogleEspelho('token-ficticio', new AbortController().signal, buscar);
    const tarefa = {
      acao: 'enviar' as const,
      agenda,
      usuario,
      origem: 'compromisso' as const,
      item: registro,
      versao: 1,
      inicio: '2026-12-21T17:00:00Z',
      fim: '2026-12-21T18:00:00Z',
      tipo: 'visita' as const,
      modalidade: 'presencial' as const,
      pessoa: { paciente_id: registro, nome: envelope, nome_preferencia: null, versao: 1 },
    };
    await expect(
      executarEspelho(tarefa, google, fakeCifra, proprietario, origem),
    ).rejects.toThrow();
    await executarEspelho(
      { ...tarefa, versao: 2, fim: '2026-12-21T19:00:00Z' },
      google,
      fakeCifra,
      proprietario,
      origem,
    );
    expect(metodos).toEqual(['PUT', 'POST', 'PUT']);
    expect(eventos.size).toBe(1);
    const id = await idEspelhoGoogle('compromisso', registro);
    expect(id).not.toBe(await idEspelhoGoogle('turno', registro));
    const evento = eventos.get(id);
    expect(evento).toMatchObject({
      summary: 'Visita · Pessoa Fictícia',
      end: { dateTime: '2026-12-21T19:00:00.000Z' },
      extendedProperties: { private: { origem: 'ffcmapp-espelho' } },
    });
    expect(evento?.description).toMatch(
      /^Tipo: Visita\nHorário: .+\nModalidade: Presencial\nhttps:\/\/app\.example\.test\/#agenda$/,
    );
    expect(evento).not.toHaveProperty('attendees');
    await executarEspelho(
      { agenda, usuario, acao: 'remover', origem: 'compromisso', item: registro },
      google,
      fakeCifra,
      proprietario,
      origem,
    );
    expect(metodos.slice(-3)).toEqual(['GET', 'PATCH', 'DELETE']);
    expect(eventos.size).toBe(0);
  });

  it('remove regras adicionais e confirma somente leitura para a conta indicada', async () => {
    const dono = { id: 'owner', role: 'owner', scope: { type: 'user', value: proprietario } };
    const outro = {
      id: 'other',
      etag: '"other-v1"',
      role: 'reader',
      scope: { type: 'user', value: 'outro@example.test' },
    };
    const regras = new Map([
      ['owner', dono],
      ['other', outro],
    ]);
    let falhaRetirada = true;
    const buscar = vi.fn<typeof fetch>(async (url, init) => {
      if (init?.method === 'GET') return Response.json({ items: [...regras.values()] });
      if (init?.method === 'DELETE') {
        if (falhaRetirada) return new Response(null, { status: 503 });
        regras.delete(new URL(String(url)).pathname.split('/').at(-1) ?? '');
        return new Response(null, { status: 204 });
      }
      const regra = { id: 'prof', ...JSON.parse(String(init?.body)) };
      regras.set(regra.id, regra);
      return Response.json(regra);
    });
    const google = criarGoogleEspelho('token-ficticio', new AbortController().signal, buscar);
    await expect(google.suspender(agenda, proprietario)).rejects.toThrow();
    falhaRetirada = false;
    await google.suspender(agenda, proprietario);
    expect([...regras.values()]).toEqual([dono]);
    await google.compartilhar(agenda, proprietario, 'prof@example.test');
    await google.compartilhar(agenda, proprietario, 'prof@example.test');
    expect([...regras.values()]).toEqual([
      dono,
      { id: 'prof', role: 'reader', scope: { type: 'user', value: 'prof@example.test' } },
    ]);
    expect(buscar.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
    await expect(
      google.compartilhar('primary', proprietario, 'prof@example.test'),
    ).rejects.toThrow();
  });
  it('remove a leitura do profissional mesmo se outra ACL não puder ser removida', async () => {
    const regras = new Map([
      ['dono', { id: 'dono', role: 'owner', scope: { type: 'user', value: proprietario } }],
      [
        'extra',
        {
          id: 'extra',
          etag: '"extra-v1"',
          role: 'owner',
          scope: { type: 'user', value: 'extra@example.test' },
        },
      ],
      [
        'prof',
        {
          id: 'prof',
          etag: '"prof-v1"',
          role: 'reader',
          scope: { type: 'user', value: 'prof@example.test' },
        },
      ],
    ]);
    const buscar = vi.fn<typeof fetch>(async (url, init) => {
      if (init?.method === 'GET') return Response.json({ items: [...regras.values()] });
      const id = new URL(String(url)).pathname.split('/').at(-1) ?? '';
      expect(new Headers(init?.headers).get('If-Match')).toBe(regras.get(id)?.etag);
      if (id === 'extra') return new Response(null, { status: 403 });
      regras.delete(id);
      return new Response(null, { status: 204 });
    });
    const google = criarGoogleEspelho('token-ficticio', new AbortController().signal, buscar);
    await expect(google.suspender(agenda, proprietario)).rejects.toThrow();
    expect([...regras.keys()]).toEqual(['dono', 'extra']);
  });
});

it.each([
  'sem agenda',
  'outro dono',
  'sem eventos',
  'só disponibilidade',
  'evento ainda existe',
  'evento cancelado',
  'acesso válido',
  'coleção incompleta',
])('só confirma o 404 do evento com acesso à agenda institucional (%s)', async (situacao) => {
  const paginas: Array<string | null> = [];
  const buscar = vi.fn<typeof fetch>(async (url, init) => {
    expect(init?.method).toBe('GET');
    const caminho = new URL(String(url));
    if (caminho.pathname.endsWith('/evento')) return new Response(null, { status: 404 });
    if (caminho.pathname.endsWith('/events')) {
      const { searchParams } = caminho;
      expect(searchParams.get('fields')).toBe('kind,accessRole,nextPageToken,items(id,status)');
      expect(searchParams.get('showDeleted')).toBe('true');
      expect(searchParams.has('timeMin') || searchParams.has('privateExtendedProperty')).toBe(
        false,
      );
      const pagina = searchParams.get('pageToken');
      paginas.push(pagina);
      if (situacao === 'sem eventos') return new Response(null, { status: 403 });
      return Response.json({
        kind: 'calendar#events',
        accessRole: situacao === 'só disponibilidade' ? 'freeBusyReader' : 'owner',
        // A primeira página pode vir vazia mesmo existindo outros resultados.
        nextPageToken: !pagina || situacao === 'coleção incompleta' ? '2' : undefined,
        items:
          pagina && situacao === 'evento ainda existe'
            ? [{ id: 'evento', status: 'confirmed' }]
            : pagina && situacao === 'evento cancelado'
              ? [{ id: 'evento', status: 'cancelled' }]
              : [],
      });
    }
    return situacao === 'sem agenda'
      ? new Response(null, { status: 404 })
      : Response.json({
          id: agenda,
          dataOwner: situacao === 'outro dono' ? 'outro@example.test' : proprietario,
        });
  });
  const google = criarGoogleEspelho('token-ficticio', new AbortController().signal, buscar);
  const remover = google.remover(agenda, 'evento', proprietario);
  if (situacao === 'acesso válido' || situacao === 'evento cancelado')
    await expect(remover).resolves.toBeUndefined();
  else await expect(remover).rejects.toThrow();
  if (['acesso válido', 'evento ainda existe', 'evento cancelado'].includes(situacao))
    expect(paginas).toEqual([null, '2']);
  expect(
    buscar.mock.calls.filter(([url]) => new URL(String(url)).pathname.endsWith('/evento')),
  ).toHaveLength(1);
});

it('impede o DELETE atrasado de remover o evento restaurado com nova versão', async () => {
  let evento = { etag: '"original"', status: 'confirmed', summary: 'Pessoa Fictícia' };
  let entregar: (() => number) | undefined;
  const buscar = vi.fn<typeof fetch>(async (url, init) => {
    const versao = new Headers(init?.headers).get('If-Match');
    const destino = new URL(String(url)).pathname;
    if (init?.method === 'PATCH') {
      expect(versao).toBe(evento.etag);
      evento = { ...evento, ...JSON.parse(String(init.body)), etag: '"limpa"' };
      return Response.json(evento);
    }
    if (init?.method === 'DELETE' && !entregar) {
      expect(versao).toBe('"limpa"');
      entregar = () => (versao === evento.etag ? 204 : 412);
      throw new Error('DELETE ainda em trânsito.');
    }
    if (init?.method === 'DELETE') {
      expect(versao).toBe(evento.etag);
      evento = { ...evento, status: 'cancelled' };
      return new Response(null, { status: 204 });
    }
    if (init?.method === 'PUT') {
      evento = { ...JSON.parse(String(init.body)), etag: '"restaurada"' };
      return Response.json(evento);
    }
    expect(destino).toMatch(/\/events\/evento$/);
    return Response.json(evento);
  });
  const google = criarGoogleEspelho('token-ficticio', new AbortController().signal, buscar);
  await expect(google.remover(agenda, 'evento', proprietario)).rejects.toThrow();
  await google.remover(agenda, 'evento', proprietario);
  await google.enviar(
    agenda,
    'evento',
    {
      summary: 'Pessoa Fictícia',
      description: '',
      start: { dateTime: '2026-12-21T17:00:00Z' },
      end: { dateTime: '2026-12-21T18:00:00Z' },
    },
    tentativa,
  );
  expect(entregar?.()).toBe(412);
  expect(evento).toMatchObject({ etag: '"restaurada"', status: 'confirmed' });
});
