import { expect, it, vi } from 'vitest';
import type { ConexaoCofrePostgres } from '../cofre-vault-postgres.ts';
import { despacharEspelho } from './despacho.ts';
import { criarGoogleEspelho } from './google.ts';

const usuario = '00000000-0000-4000-8000-000000000001';
const concessao = '00000000-0000-4000-8000-000000000002';
const tentativa = '00000000-0000-4000-8000-000000000009';
const agenda = 'agenda-ficticia@group.calendar.google.test';
const dono = 'agenda@example.test';
const profissional = 'prof@example.test';
const envelope = {
  formato: 1,
  key_id: 'teste',
  nonce: 'a'.repeat(16),
  ciphertext: 'YQ',
  tag: 'a'.repeat(22),
};
const cifra = { decifrar: async () => profissional };

function bancada(aoConfirmarInicio?: () => void) {
  const fila: unknown[] = [];
  const confirmadas: Array<Record<string, unknown>> = [];
  const falhas: unknown[][] = [];
  const agendasCriadas: unknown[] = [];
  let ultimaTentativa: unknown;
  let confirmadaAntesDoGoogle = false;
  let observadaAntesDeExcluir = false;
  let retiradaPendente = false;
  const pool = {
    async connect() {
      let registrouMutacao = false;
      let observouAcl = false;
      let registrouRetirada = false;
      let concluiuRetirada = false;
      return {
        async query(sql: string, args: unknown[] = []) {
          if (sql.includes('agenda_espelho_marcar_envio')) {
            ultimaTentativa = args[1];
            registrouMutacao = true;
          }
          if (sql.includes('agenda_espelho_observar_acl')) observouAcl = true;
          if (sql.includes('agenda_espelho_iniciar_retirada_acl')) registrouRetirada = true;
          if (sql.includes('agenda_espelho_concluir_retirada_acl')) concluiuRetirada = true;
          if (sql === 'COMMIT') {
            if (registrouMutacao) {
              confirmadaAntesDoGoogle = true;
              aoConfirmarInicio?.();
            }
            if (observouAcl) observadaAntesDeExcluir = true;
            if (registrouRetirada || concluiuRetirada) retiradaPendente = !concluiuRetirada;
          }
          if (sql.includes('agenda_espelho_confirmar')) {
            confirmadas.push(JSON.parse(String(args[0])));
            if (args[1]) agendasCriadas.push(args[1]);
          }
          if (sql.includes('agenda_espelho_falhar')) falhas.push(args);
          return {
            rows: [
              { resultado: sql.includes('agenda_espelho_proximo') ? (fila.shift() ?? null) : null },
            ],
          };
        },
        release() {},
      };
    },
  } as unknown as ConexaoCofrePostgres;
  return {
    fila,
    pool,
    confirmadas,
    falhas,
    agendasCriadas,
    get tentativa() {
      return ultimaTentativa;
    },
    get duravel() {
      return confirmadaAntesDoGoogle;
    },
    get retiradaPendente() {
      return retiradaPendente;
    },
    get testemunhou() {
      return observadaAntesDeExcluir;
    },
  };
}

it.each([true, false])(
  'distingue expiração no commit de início da expiração no transporte (durante o commit: %s)',
  async (duranteOCommit) => {
    const controle = new AbortController();
    const expirar = () => controle.abort(new DOMException('Prazo esgotado.', 'TimeoutError'));
    const prova = bancada(duranteOCommit ? expirar : undefined);
    const buscar = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === 'GET') return Response.json({ items: [] });
      expect(prova.duravel).toBe(true);
      expect(init?.method).toBe('POST');
      expirar();
      throw controle.signal.reason;
    });
    prova.fila.push({ usuario, agenda: null, acao: 'criar_agenda' });
    const sinal = controle.signal;
    const google = criarGoogleEspelho('token-ficticio', sinal, buscar);
    await expect(
      despacharEspelho(prova.pool, google, cifra, dono, 'https://app.example.test', sinal),
    ).resolves.toEqual({ confirmadas: 0, falhas: 1 });
    expect(prova.duravel).toBe(true);
    const metodos = buscar.mock.calls.map(([, init]) => init?.method);
    expect(metodos).toEqual(duranteOCommit ? ['GET'] : ['GET', 'POST']);
    expect(prova.falhas).toEqual([
      [usuario, duranteOCommit ? 'prazo_antes_envio' : 'resultado_incerto', duranteOCommit, false],
    ]);
    expect(prova.confirmadas).toEqual([]);
  },
);

it('não confirma o compartilhamento indeterminado e compensa sua conclusão tardia', async () => {
  const prova = bancada();
  const donoAcl = { id: 'dono', role: 'owner', scope: { type: 'user', value: dono } };
  const leitor = {
    id: 'leitor',
    etag: '"leitor-v1"',
    role: 'reader',
    scope: { type: 'user', value: profissional },
  };
  let regra: typeof leitor | undefined;
  let concluirNoGoogle: (() => void) | undefined;
  const buscar = vi.fn<typeof fetch>(async (_url, init) => {
    if (init?.method === 'POST') {
      expect(prova.duravel).toBe(true);
      concluirNoGoogle = () => {
        regra = leitor;
      };
      throw new Error('Rede interrompida antes da conclusão no Google.');
    }
    if (init?.method === 'DELETE') {
      expect(prova.testemunhou).toBe(true);
      expect(prova.retiradaPendente).toBe(true);
      regra = undefined;
      return new Response(null, { status: 204 });
    }
    return Response.json({ items: regra ? [donoAcl, regra] : [donoAcl] });
  });
  const sinal = new AbortController().signal;
  const google = criarGoogleEspelho('token-ficticio', sinal, buscar);
  const despachar = () =>
    despacharEspelho(prova.pool, google, cifra, dono, 'https://app.example.test', sinal);
  const tarefa = { usuario, agenda, concessao, email: envelope };
  prova.fila.push({ ...tarefa, acao: 'compartilhar' });
  await expect(despachar()).resolves.toEqual({ confirmadas: 0, falhas: 1 });
  expect(prova.falhas).toEqual([[usuario, 'resultado_incerto', false, false]]);
  expect(concluirNoGoogle).toBeTypeOf('function');

  // Uma revogação chega enquanto o provedor ainda pode concluir o POST.
  const reconciliar = { ...tarefa, acao: 'reconciliar_acl', tentativa, observada: false };
  prova.fila.push(reconciliar);
  await expect(despachar()).resolves.toEqual({ confirmadas: 0, falhas: 1 });
  expect(prova.confirmadas).toEqual([]);
  concluirNoGoogle?.();
  prova.fila.push(reconciliar);
  await expect(despachar()).resolves.toEqual({ confirmadas: 1, falhas: 0 });
  expect(regra).toBeUndefined();
  expect(prova.confirmadas).toEqual([{ acao: 'reconciliar_acl', usuario, concessao, tentativa }]);
  expect(buscar.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
});

it('isola item com payload inválido e ainda retira o acesso da outra agenda', async () => {
  const prova = bancada();
  const outro = '00000000-0000-4000-8000-000000000003';
  prova.fila.push(
    { usuario, agenda, acao: 'enviar', pessoa: 'inválida' },
    { usuario: outro, agenda, acao: 'suspender' },
  );
  const sinal = new AbortController().signal;
  const google = criarGoogleEspelho('token-ficticio', sinal, async () =>
    Response.json({
      items: [{ id: 'dono', role: 'owner', scope: { type: 'user', value: dono } }],
    }),
  );
  await expect(
    despacharEspelho(prova.pool, google, cifra, dono, 'https://app.example.test', sinal),
  ).resolves.toEqual({ confirmadas: 1, falhas: 1 });
  expect(prova.falhas).toEqual([[usuario, 'payload_invalido', false, false]]);
  expect(prova.confirmadas).toEqual([{ acao: 'suspender', usuario: outro }]);
});

it('distingue a versão anterior de uma escrita de evento concluída depois do timeout', async () => {
  const prova = bancada();
  const registro = '00000000-0000-4000-8000-000000000004';
  const anteriores = { extendedProperties: { private: { tentativa: 'outra-tentativa' } } };
  let evento: Record<string, unknown> | undefined = anteriores;
  let concluirNoGoogle: (() => void) | undefined;
  let escritaPendente: string | undefined;
  const buscar = vi.fn<typeof fetch>(async (_url, init) => {
    switch (init?.method) {
      case 'PUT': {
        expect(prova.duravel).toBe(true);
        const corpo = JSON.parse(String(init.body));
        escritaPendente = corpo.extendedProperties.private.tentativa;
        concluirNoGoogle = () => {
          evento = { ...corpo, etag: '"publicada"' };
        };
        throw new Error('Resposta não chegou.');
      }
      case 'PATCH':
        return Response.json({ etag: '"limpa"' });
      case 'DELETE':
        evento = undefined;
        return new Response(null, { status: 204 });
      default:
        return evento ? Response.json(evento) : new Response(null, { status: 404 });
    }
  });
  const sinal = new AbortController().signal;
  const google = criarGoogleEspelho('token-ficticio', sinal, buscar);
  const despachar = () =>
    despacharEspelho(prova.pool, google, cifra, dono, 'https://app.example.test', sinal);
  const origem = { origem: 'compromisso', item: registro };
  prova.fila.push({
    ...origem,
    usuario,
    agenda,
    acao: 'enviar',
    versao: 2,
    inicio: '2026-12-09T10:00:00Z',
    fim: '2026-12-09T11:00:00Z',
    tipo: 'visita',
    modalidade: 'online',
    pessoa: { paciente_id: registro, nome: envelope, nome_preferencia: null, versao: 1 },
  });
  await expect(despachar()).resolves.toEqual({ confirmadas: 0, falhas: 1 });
  expect(escritaPendente).toBeTypeOf('string');

  const reconciliar = {
    ...origem,
    usuario,
    agenda,
    acao: 'reconciliar_evento',
    versao: 2,
    tentativa: escritaPendente,
  };
  prova.fila.push(reconciliar);
  await expect(despachar()).resolves.toEqual({ confirmadas: 0, falhas: 1 });
  concluirNoGoogle?.();
  prova.fila.push(reconciliar, { ...origem, usuario, agenda, acao: 'remover' });
  await expect(despachar()).resolves.toEqual({ confirmadas: 2, falhas: 0 });
  expect(evento).toBeUndefined();
  expect(buscar.mock.calls.map(([, init]) => init?.method)).toEqual([
    'PUT',
    'GET',
    'GET',
    'GET',
    'PATCH',
    'DELETE',
  ]);
});

it('mantém a fila de limpeza pendente se o acesso for perdido na segunda página', async () => {
  const prova = bancada();
  prova.fila.push({ usuario, agenda, acao: 'remover', origem: 'compromisso', item: tentativa });
  const sinal = new AbortController().signal;
  const buscar = vi.fn<typeof fetch>(async (url) => {
    const caminho = new URL(String(url));
    if (caminho.pathname.endsWith('/events')) {
      if (caminho.searchParams.has('pageToken')) return new Response(null, { status: 404 });
      return Response.json({ kind: 'calendar#events', accessRole: 'owner', nextPageToken: '2' });
    }
    return caminho.pathname.includes('/events/')
      ? new Response(null, { status: 404 })
      : Response.json({ id: agenda, dataOwner: dono });
  });
  const google = criarGoogleEspelho('token-ficticio', sinal, buscar);
  await expect(
    despacharEspelho(prova.pool, google, cifra, dono, 'https://app.example.test', sinal),
  ).resolves.toEqual({ confirmadas: 0, falhas: 1 });
  expect(buscar).toHaveBeenCalledTimes(4);
  expect(prova.confirmadas).toEqual([]);
});

it('retenta a suspensão sem restaurar a ACL quando uma retirada antiga pode chegar tarde', async () => {
  const prova = bancada();
  const donoAcl = { id: 'dono', role: 'owner', scope: { type: 'user', value: dono } };
  const leitor = {
    id: 'leitor',
    etag: '"leitor-v1"',
    role: 'reader',
    scope: { type: 'user', value: profissional },
  };
  let regra = true;
  let tentativas = 0;
  let retirarDepois: (() => void) | undefined;
  const buscar = vi.fn<typeof fetch>(async (_url, init) => {
    if (init?.method === 'DELETE') {
      expect(prova.retiradaPendente).toBe(true);
      expect(new Headers(init.headers).get('If-Match')).toBe(leitor.etag);
      if (++tentativas === 1) {
        retirarDepois = () => {
          regra = false;
        };
        throw new Error('Resposta perdida.');
      }
      regra = false;
      return new Response(null, { status: 204 });
    }
    expect(init?.method).toBe('GET');
    return Response.json({ items: regra ? [donoAcl, leitor] : [donoAcl] });
  });
  const sinal = new AbortController().signal;
  const google = criarGoogleEspelho('token-ficticio', sinal, buscar);
  const despachar = () =>
    despacharEspelho(prova.pool, google, cifra, dono, 'https://app.example.test', sinal);
  const suspensao = { usuario, agenda, acao: 'suspender' };

  prova.fila.push(suspensao);
  await expect(despachar()).resolves.toEqual({ confirmadas: 0, falhas: 1 });
  expect(prova.retiradaPendente).toBe(true);
  prova.fila.push({ ...suspensao, retirada_incerta: true });
  await expect(despachar()).resolves.toEqual({ confirmadas: 0, falhas: 1 });
  expect(regra).toBe(false);
  retirarDepois?.();
  expect(prova.retiradaPendente).toBe(true);
  expect(prova.confirmadas).toEqual([]);
});

it('segrega a criação inicial sem dados e ignora a conclusão atrasada da geração antiga', async () => {
  const prova = bancada();
  const agendas: Array<{ description: string; id: string; dataOwner: string }> = [];
  const marcas: string[] = [];
  const primeira = 'atrasada@group.calendar.google.test';
  const nova = 'nova@group.calendar.google.test';
  let concluirDepois: (() => void) | undefined;
  const buscar = vi.fn<typeof fetch>(async (_url, init) => {
    if (init?.method === 'GET') return Response.json({ items: agendas });
    expect(init?.method).toBe('POST');
    const dados = JSON.parse(String(init?.body));
    marcas.push(dados.description);
    if (marcas.length === 1) {
      concluirDepois = () => agendas.push({ ...dados, id: primeira, dataOwner: dono });
      throw new Error('Criação em trânsito.');
    }
    return Response.json({ ...dados, id: nova, dataOwner: dono });
  });
  const sinal = new AbortController().signal;
  const google = criarGoogleEspelho('token-ficticio', sinal, buscar);
  const despachar = () =>
    despacharEspelho(prova.pool, google, cifra, dono, 'https://app.example.test', sinal);
  const criar = { usuario, agenda: null, acao: 'criar_agenda' };
  prova.fila.push(criar);
  await expect(despachar()).resolves.toEqual({ confirmadas: 0, falhas: 1 });
  const antiga = { ...criar, acao: 'reconciliar_agenda', tentativa: prova.tentativa };
  prova.fila.push({ ...antiga, pode_abandonar: false });
  await expect(despachar()).resolves.toEqual({ confirmadas: 0, falhas: 1 });
  prova.fila.push({ ...antiga, pode_abandonar: true });
  await expect(despachar()).resolves.toEqual({ confirmadas: 1, falhas: 0 });
  expect(prova.confirmadas).toEqual([
    { usuario, acao: 'abandonar_criacao', tentativa: antiga.tentativa },
  ]);
  concluirDepois?.();
  prova.fila.push(criar);
  await expect(despachar()).resolves.toEqual({ confirmadas: 1, falhas: 0 });
  expect(new Set(marcas).size).toBe(2);
  expect(prova.agendasCriadas).toEqual([nova]);
});
