import { expect, it, vi } from 'vitest';
import type { ConexaoCofrePostgres } from '../cofre-vault-postgres.ts';
import { despacharEspelho } from './despacho.ts';
import { criarGoogleEspelho } from './google.ts';

const usuario = '00000000-0000-4000-8000-000000000001';
const concessao = '00000000-0000-4000-8000-000000000002';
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

function bancada() {
  const fila: unknown[] = [];
  const confirmadas: Array<Record<string, unknown>> = [];
  const falhas: unknown[][] = [];
  let confirmadaAntesDoGoogle = false;
  let observadaAntesDeExcluir = false;
  const pool = {
    async connect() {
      let registrouMutacao = false;
      return {
        async query(sql: string, args: unknown[] = []) {
          if (sql.includes('agenda_espelho_reservar')) registrouMutacao = true;
          if (sql === 'COMMIT' && registrouMutacao) confirmadaAntesDoGoogle = true;
          if (sql.includes('agenda_espelho_observar_acl')) observadaAntesDeExcluir = true;
          if (sql.includes('agenda_espelho_confirmar'))
            confirmadas.push(JSON.parse(String(args[0])));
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
    get duravel() {
      return confirmadaAntesDoGoogle;
    },
    get testemunhou() {
      return observadaAntesDeExcluir;
    },
  };
}

it('não confirma o compartilhamento indeterminado e compensa sua conclusão tardia', async () => {
  const prova = bancada();
  const donoAcl = { id: 'dono', role: 'owner', scope: { type: 'user', value: dono } };
  const leitor = { id: 'leitor', role: 'reader', scope: { type: 'user', value: profissional } };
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
  expect(prova.falhas).toEqual([[usuario, 'resultado_incerto', false]]);
  expect(concluirNoGoogle).toBeTypeOf('function');

  // Uma revogação chega enquanto o provedor ainda pode concluir o POST.
  const reconciliar = { ...tarefa, acao: 'reconciliar_acl', observada: false };
  prova.fila.push(reconciliar);
  await expect(despachar()).resolves.toEqual({ confirmadas: 0, falhas: 1 });
  expect(prova.confirmadas).toEqual([]);
  concluirNoGoogle?.();
  prova.fila.push(reconciliar);
  await expect(despachar()).resolves.toEqual({ confirmadas: 1, falhas: 0 });
  expect(regra).toBeUndefined();
  expect(prova.confirmadas).toEqual([{ acao: 'reconciliar_acl', usuario, concessao }]);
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
  expect(prova.falhas).toEqual([[usuario, 'payload_invalido', false]]);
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
          evento = corpo;
        };
        throw new Error('Resposta não chegou.');
      }
      case 'PATCH':
        return Response.json({});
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
    'PATCH',
    'DELETE',
  ]);
});
