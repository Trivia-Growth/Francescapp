import { expect, it, vi } from 'vitest';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { atenderVinculoFamiliaCom } from './vinculo-familia.ts';

// Orca 27: a rota valida a entrada, calcula o HMAC do e-mail, cifra o motivo com a AAD do
// vínculo, atesta e projeta; quem autoriza é a RPC (supabase/tests/vinculo_familia_local.sql).
// Aqui: o que a borda recusa sem chamar o banco, o que ela manda e o que ela nunca devolve.
const sessao = '20000000-0000-4000-8000-000000000006';
const usuario = '10000000-0000-4000-8000-000000000002';
const caso = '40000000-0000-4000-8000-000000000031';
const acesso = '50000000-0000-4000-8000-000000000091';
const conta = '31000000-0000-4000-8000-000000000006';
const origem = 'http://localhost';
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture',
  chavesDeCifra: { fixture: new Uint8Array(32).fill(7) },
  chaveHmac: new Uint8Array(32).fill(9),
});

function montar(resposta: unknown) {
  const rpc = vi.fn((_nome: string, _args: Record<string, unknown>) => ({
    abortSignal: async () => ({ data: resposta, error: null, status: 200 }),
  }));
  const atestarEntrada = vi.fn(async (_d: unknown, _e: Record<string, unknown>) => ({
    atestado: { mac: 'fixture' },
    entradaCanonica: '{}',
    dadosCanonicos: '{}',
  }));
  const hmacEmail = vi.fn(async (email: string) => `hmac-${email.length}`);
  const cifrar = vi.fn((valor: string, aad: never) => cifra.cifrar(valor, aad));
  const cifraEspiada = { cifrar, decifrar: cifra.decifrar.bind(cifra) };
  const contexto = {
    origem,
    cookiesAlterados: false,
    cliente: {
      auth: { getUser: async () => ({ data: { user: { id: usuario } }, error: null }) },
      schema: () => ({ rpc }),
    },
  };
  const atender = (
    caminho: string,
    init: { metodo?: string; corpo?: unknown; origem?: string; sessao?: boolean } = {},
  ) =>
    atenderVinculoFamiliaCom(
      new Request(`${origem}${caminho}`, {
        method: init.metodo ?? (init.corpo === undefined ? 'GET' : 'POST'),
        headers: {
          ...(init.sessao === false ? {} : { 'x-sessao': sessao }),
          ...(init.corpo === undefined ? {} : { 'content-type': 'application/json' }),
          origin: init.origem ?? origem,
        },
        ...(init.corpo === undefined ? {} : { body: JSON.stringify(init.corpo) }),
      }),
      {
        contexto: contexto as never,
        carregarCofre: async () =>
          ({ cifra: cifraEspiada, atestador: { atestarEntrada } }) as never,
        hmacEmail,
        keyIdAtestado: 'fixture',
      },
    );
  return { atender, rpc, atestarEntrada, hmacEmail, cifrar };
}

const vincular = {
  paciente_id: caso,
  acesso_id: acesso,
  email: ' Helena@Example.Test ',
  motivo: 'Filha responsável',
};

it('vincular: HMAC do e-mail normalizado, motivo cifrado com a AAD da concessão e atestado', async () => {
  const { atender, rpc, atestarEntrada, hmacEmail, cifrar } = montar({
    acesso_id: acesso,
    repeticao: false,
  });
  const resposta = await atender('/api/vinculo-familia', { corpo: vincular });
  expect(resposta.status).toBe(200);
  expect((await resposta.json()).dados).toEqual({ acesso_id: acesso, repeticao: false });
  expect(hmacEmail).toHaveBeenCalledWith('helena@example.test');
  expect(cifrar).toHaveBeenCalledWith('Filha responsável', {
    tabela: 'cadastro.acesso_paciente',
    registro_id: acesso,
    campo: 'motivo_concessao',
    formato: 1,
  });
  const [, entrada] = atestarEntrada.mock.calls[0] ?? [];
  expect(entrada).toMatchObject({
    operacao: 'vincular',
    paciente_id: caso,
    acesso_id: acesso,
    email_hmac: 'hmac-19',
  });
  // O e-mail em claro nunca vai ao banco: só o HMAC.
  expect(JSON.stringify(rpc.mock.calls)).not.toContain('helena@example.test');
  expect(rpc).toHaveBeenCalledWith(
    'vinculo_familia',
    expect.objectContaining({ p_sessao_id: sessao }),
  );
});

it('revogar: motivo com a AAD da revogação e sem HMAC', async () => {
  const { atender, hmacEmail, cifrar } = montar({ acesso_id: acesso, repeticao: true });
  const resposta = await atender('/api/vinculo-familia/revogacao', {
    corpo: { paciente_id: caso, acesso_id: acesso, motivo: 'Encerrado' },
  });
  expect(resposta.status).toBe(200);
  expect(hmacEmail).not.toHaveBeenCalled();
  expect(cifrar).toHaveBeenCalledWith(
    'Encerrado',
    expect.objectContaining({ campo: 'motivo_revogacao' }),
  );
});

it('listar: decifra nome e e-mail da conta e não devolve envelope cifrado', async () => {
  const aad = (campo: 'nome' | 'email') => ({
    tabela: 'identidade.acesso_gerenciado' as const,
    registro_id: conta,
    campo,
    formato: 1 as const,
  });
  const { atender } = montar({
    itens: [
      {
        acesso_id: acesso,
        concedido_em: '2026-12-05T10:00:00.123456-03:00',
        revogada_em: null,
        conta_id: conta,
        nome_cifrado: await cifra.cifrar('Helena Fictícia', aad('nome')),
        email_cifrado: await cifra.cifrar('helena@example.test', aad('email')),
      },
      // Conta antiga, sem envelope válido: vira rótulo genérico, não derruba a lista.
      {
        acesso_id: '50000000-0000-4000-8000-000000000092',
        concedido_em: '2026-12-01T10:00:00+00:00',
        revogada_em: '2026-12-02T10:00:00+00:00',
        conta_id: null,
        nome_cifrado: {},
        email_cifrado: null,
      },
    ],
  });
  const resposta = await atender(`/api/vinculo-familia?paciente_id=${caso}`);
  expect(resposta.status).toBe(200);
  const texto = await resposta.text();
  expect(texto).not.toContain('ciphertext');
  expect(JSON.parse(texto).dados.itens).toEqual([
    {
      acesso_id: acesso,
      nome: 'Helena Fictícia',
      email: 'helena@example.test',
      concedido_em: '2026-12-05T13:00:00.123Z',
      revogada_em: null,
    },
    {
      acesso_id: '50000000-0000-4000-8000-000000000092',
      nome: null,
      email: null,
      concedido_em: '2026-12-01T10:00:00.000Z',
      revogada_em: '2026-12-02T10:00:00.000Z',
    },
  ]);
});

it('recusas de negócio do banco viram o envelope público existente', async () => {
  for (const [codigo, status] of [
    ['familiar_indisponivel', 404],
    ['acesso_ja_existente', 409],
    ['sem_permissao', 403],
    ['nao_autenticado', 401],
    ['vinculo_indisponivel', 404],
  ] as const) {
    const resposta = await montar({ erro: { codigo } }).atender('/api/vinculo-familia', {
      corpo: vincular,
    });
    expect(resposta.status, codigo).toBe(status);
  }
});

it('a borda recusa sem chamar o banco', async () => {
  const { atender, rpc } = montar({});
  expect((await atender('/api/vinculo-familia', { sessao: false })).status).toBe(401);
  expect((await atender('/api/vinculo-familia?paciente_id=x')).status).toBe(422);
  expect(
    (await atender(`/api/vinculo-familia?paciente_id=${caso}&paciente_id=${caso}`)).status,
  ).toBe(422);
  expect((await atender('/api/vinculo-familia/revogacao')).status).toBe(404);
  expect((await atender('/api/vinculo-familia', { metodo: 'DELETE' })).status).toBe(404);
  // Mutação de outra origem (CSRF) e corpo com campo extra (id de conta escolhido pelo cliente).
  expect(
    (await atender('/api/vinculo-familia', { corpo: vincular, origem: 'https://outro.invalid' }))
      .status,
  ).toBe(403);
  expect(
    (await atender('/api/vinculo-familia', { corpo: { ...vincular, usuario_id: usuario } })).status,
  ).toBe(422);
  expect(
    (await atender('/api/vinculo-familia', { corpo: { ...vincular, motivo: ' ' } })).status,
  ).toBe(422);
  expect(rpc).not.toHaveBeenCalled();
});
