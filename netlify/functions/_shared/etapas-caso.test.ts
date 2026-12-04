import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { atenderEtapasCaso } from './etapas-caso.ts';
import { criarRotaPacientes } from './rota-pacientes.ts';

const { cofre, lerPlano, flag } = vi.hoisted(() => ({
  cofre: vi.fn(),
  lerPlano: vi.fn(),
  flag: vi.fn(),
}));
vi.mock('./cofre-nativo.ts', () => ({ carregarCofreNativo: cofre }));
vi.mock('./plano-cuidado-nativo.ts', () => ({ operarPlanoCuidadoNativo: lerPlano }));
vi.mock('./configuracao-servidor.ts', () => ({ servicoAtivo: flag }));

const usuario = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated' };
const sessao = '33333333-3333-4333-8333-333333333333';
const paciente = '44444444-4444-4444-8444-444444444444';
const outroCaso = '44444444-4444-4444-8444-444444444445';
const etapa = `/api/casos/${paciente}/etapa`;
const andamento = `/api/casos/${paciente}/andamento`;
const origem = 'https://app.example.test';
const fonte = {
  FFCM_SUPABASE_URL: 'https://projeto-ficticio.supabase.co',
  FFCM_SUPABASE_ANON_KEY: 'chave-publica',
  FFCM_APP_ORIGIN: origem,
};
const dependencias = {
  fonte,
  pool: undefined as unknown as Parameters<typeof atenderEtapasCaso>[1]['pool'],
  referencias: { keyIdAtiva: 'v1', referenciasCifra: { v1: 'cifra' }, referenciaHmac: 'hmac' },
  keyIdAtestado: 'v1',
};
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'v1',
  chavesDeCifra: { v1: new Uint8Array(32).fill(11) },
  chaveHmac: new Uint8Array(32).fill(29),
});

beforeEach(() => {
  cofre.mockReset().mockResolvedValue({
    cifra,
    atestador: criarAtestadorOperacao({ keyId: 'v1', chave: new Uint8Array(32).fill(41) }),
  });
  lerPlano.mockReset();
  flag.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

function pedido(caminho: string, corpo?: unknown, origin = origem) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = `${btoa('{"alg":"HS256"}')}.${Buffer.from(JSON.stringify({ sub: usuario.id, session_id: sessao, exp })).toString('base64url')}.ZmFrZQ`;
  const dados = {
    access_token: token,
    refresh_token: 'ficticio',
    expires_in: 3600,
    expires_at: exp,
    user: usuario,
  };
  const cookie = `sb-projeto-ficticio-auth-token=base64-${Buffer.from(JSON.stringify(dados)).toString('base64url')}`;
  return new Request(`${origem}${caminho}`, {
    method: corpo ? 'POST' : 'GET',
    body: corpo ? JSON.stringify(corpo) : undefined,
    headers: {
      cookie,
      'x-sessao': sessao,
      origin,
      'content-type': 'application/json',
      'x-chave-idempotencia': 'mesma-intencao-ficticia',
    },
  });
}

function redeRpc(ler: (entrada: Record<string, unknown>) => Response) {
  const rede = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const caminho = new URL(String(input)).pathname;
    if (caminho === '/auth/v1/user') return Response.json(usuario);
    if (caminho === '/rest/v1/rpc/consultar_sessao_pedido_nativa')
      return Response.json({
        session_id: sessao,
        usuario: { id: usuario.id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: ['consultar_pacientes_vinculados'],
      });
    expect(caminho).toBe('/rest/v1/rpc/etapas_caso');
    return ler(JSON.parse(String(init?.body)));
  });
  vi.stubGlobal('fetch', rede);
  return rede;
}

it('monta a rota normal de Pacientes com a flag fechada antes de Auth ou cofre', async () => {
  flag.mockResolvedValue(false);
  const rede = redeRpc(() => {
    throw new Error('RPC indevido');
  });
  const rota = criarRotaPacientes(fonte, () => dependencias);
  const resposta = await rota(pedido(etapa));
  expect(resposta.status).toBe(404);
  expect(flag).toHaveBeenCalledWith(dependencias.pool, 'ffcm.etapas_caso.ativo', false);
  expect(rede).not.toHaveBeenCalled();
  expect(cofre).not.toHaveBeenCalled();
});

it('entrega só a projeção familiar e usa uma consulta para todo o lote', async () => {
  flag.mockResolvedValue(true);
  const rpc = vi.fn((entrada: Record<string, unknown>) =>
    Response.json(
      entrada.p_operacao === 'consultar'
        ? { etapa: 'diagnostico' }
        : { itens: [{ paciente_id: paciente, etapa: 'diagnostico' }] },
    ),
  );
  const rede = redeRpc(rpc);
  const rota = criarRotaPacientes(fonte, () => dependencias);
  const individual = await rota(pedido(etapa));
  expect(individual.status).toBe(200);
  expect(individual.headers.get('cache-control')).toBe('private, no-store');
  expect((await individual.json()).dados).toEqual({ etapa: 'diagnostico' });
  const lote = await rota(pedido('/api/carteira/etapas', { paciente_ids: [paciente, outroCaso] }));
  expect(lote.status).toBe(200);
  expect((await lote.json()).dados.itens).toHaveLength(1);
  expect(rpc.mock.calls[1]?.[0]).toMatchObject({
    p_sessao_id: sessao,
    p_operacao: 'lote',
    p_entrada: { paciente_ids: [paciente, outroCaso] },
  });
  expect(rede).toHaveBeenCalledTimes(4);
  expect(cofre).not.toHaveBeenCalled();
});

it('negativa da etapa impede abrir plano ou histórico cifrado', async () => {
  redeRpc(() => Response.json({ erro: { codigo: 'sem_permissao' } }));
  expect((await atenderEtapasCaso(pedido(andamento), dependencias)).status).toBe(403);
  expect((await atenderEtapasCaso(pedido(`${etapa}/historico`), dependencias)).status).toBe(403);
  expect(lerPlano).not.toHaveBeenCalled();
  expect(cofre).not.toHaveBeenCalled();
});

it('agrega páginas do plano autorizado e devolve ausência para plano vazio', async () => {
  redeRpc(() => Response.json({ permitido: true }));
  lerPlano
    .mockResolvedValueOnce({
      ok: true,
      dados: {
        itens: [{ objetivo_id: 'a', objetivo: { estado: 'atingido' } }],
        proximo_cursor: 'pagina-2',
      },
    })
    .mockResolvedValueOnce({
      ok: true,
      dados: {
        itens: [{ objetivo_id: 'b', objetivo: { estado: 'encerrado' } }],
        proximo_cursor: null,
      },
    })
    .mockResolvedValueOnce({
      ok: true,
      dados: { itens: [], proximo_cursor: null },
    });
  const resposta = await atenderEtapasCaso(pedido(andamento), dependencias);
  expect(resposta.status).toBe(200);
  expect((await resposta.json()).dados).toEqual({ andamento: { concluidos: 1, total: 2 } });
  expect(cofre).toHaveBeenCalledTimes(1);
  expect(lerPlano.mock.calls[1]?.[1]).toEqual({
    operacao: 'ler',
    paciente_id: paciente,
    cursor: 'pagina-2',
  });
  expect((await (await atenderEtapasCaso(pedido(andamento), dependencias)).json()).dados).toEqual({
    andamento: null,
  });
});

it('falha no meio do plano descarta a contagem parcial', async () => {
  redeRpc(() => Response.json({ permitido: true }));
  lerPlano
    .mockResolvedValueOnce({
      ok: true,
      dados: {
        itens: [{ objetivo_id: 'a', objetivo: { estado: 'atingido' } }],
        proximo_cursor: 'pagina-2',
      },
    })
    .mockResolvedValueOnce({ ok: false, erro: { codigo: 'sem_permissao' } });
  const resposta = await atenderEtapasCaso(pedido(andamento), dependencias);
  expect(resposta.status).toBe(403);
  expect(await resposta.json()).not.toHaveProperty('dados');
});

it('recusa origem externa e cifra o motivo com digest estável no reenvio', async () => {
  const transportes: Record<string, unknown>[] = [];
  const rede = redeRpc(({ p_entrada }) => {
    transportes.push((p_entrada as { entrada: Record<string, unknown> }).entrada);
    return Response.json({ etapa: 'diagnostico', versao: 1 });
  });
  const comando = { etapa: 'diagnostico', motivo: 'Motivo fictício.', versao_esperada: 0 };
  expect(
    (await atenderEtapasCaso(pedido(etapa, comando, 'https://outra.example.test'), dependencias))
      .status,
  ).toBe(422);
  expect(rede).not.toHaveBeenCalled();
  for (let i = 0; i < 2; i += 1)
    expect((await atenderEtapasCaso(pedido(etapa, comando), dependencias)).status).toBe(200);
  expect(transportes).toHaveLength(2);
  expect(JSON.stringify(transportes)).not.toContain(comando.motivo);
  expect(transportes[0]?.digest_idempotencia).toEqual(transportes[1]?.digest_idempotencia);
  expect(transportes[0]?.transicao_id).not.toEqual(transportes[1]?.transicao_id);

  const { motivo_cifrado, transicao_id } = transportes[0] ?? {};
  const item = {
    id: transicao_id,
    versao: 1,
    etapa: 'diagnostico',
    etapa_anterior: null,
    ator_usuario_id: usuario.id,
    criada_em: '2026-12-02T13:30:00+00:00',
    motivo_cifrado,
  };
  const historico = `${etapa}/historico?antes_da_versao=2`;
  redeRpc(({ p_entrada }) => {
    expect(p_entrada).toMatchObject({ antes_da_versao: 2 });
    return Response.json({ itens: [item], proxima_versao: null });
  });
  const aberto = await atenderEtapasCaso(pedido(historico), dependencias);
  expect(aberto.status).toBe(200);
  expect((await aberto.json()).dados.itens[0]).toEqual({
    ...item,
    motivo: comando.motivo,
    motivo_cifrado: undefined,
  });
  redeRpc(() =>
    Response.json({ itens: [{ ...item, id: crypto.randomUUID() }], proxima_versao: null }),
  );
  expect((await atenderEtapasCaso(pedido(historico), dependencias)).status).toBe(503);
});
