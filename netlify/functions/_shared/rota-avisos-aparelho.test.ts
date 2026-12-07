import { expect, it, vi } from 'vitest';
import { criarRotaAvisosAparelho } from './rota-avisos-aparelho.ts';

// Item 36: a borda valida entrada, origem e endereço do serviço de push; quem autoriza e decide o
// dono da inscrição é a RPC (supabase/tests/avisos_aparelho_local.sql).
const sessao = '20000000-0000-4000-8000-000000000006';
const origem = 'http://localhost';
const chave = `B${'A'.repeat(86)}`;
const inscricao = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
  p256dh: chave,
  segredo: 'Q'.repeat(22),
};

function montar(
  resposta: unknown,
  fonte: Record<string, string> = { FFCM_PUSH_VAPID_PUBLICA: chave },
) {
  const rpc = vi.fn(async (_nome: string, _args: unknown) => ({
    data: resposta,
    error: null,
    status: 200,
  }));
  const contexto = {
    cookiesAlterados: false,
    origem,
    cliente: {
      auth: { getUser: async () => ({ data: { user: { id: 'x' } }, error: null }) },
      schema: () => ({ rpc }),
    },
  };
  const rota = criarRotaAvisosAparelho(fonte as never, (() => contexto) as never);
  return {
    rpc,
    chamar: (corpo: unknown, opcoes: { origem?: string; metodo?: string } = {}) =>
      rota(
        new Request(`${origem}/api/avisos/aparelho`, {
          method: opcoes.metodo ?? 'POST',
          headers: {
            'x-sessao': sessao,
            origin: opcoes.origem ?? origem,
            'content-type': 'application/json',
          },
          ...(opcoes.metodo === 'GET' ? {} : { body: JSON.stringify(corpo) }),
        }),
      ),
  };
}

it('inscreve repassando só endpoint e chaves, e devolve a chave pública', async () => {
  const { chamar, rpc } = montar({ ativo: true, inscrito: true });
  const resposta = await chamar({ acao: 'inscrever', inscricao });
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get('cache-control')).toBe('private, no-store');
  expect((await resposta.json()).dados).toEqual({
    ativo: true,
    inscrito: true,
    chave_publica: chave,
  });
  expect(rpc.mock.calls[0]?.[1]).toEqual({
    p_sessao_id: sessao,
    p_request_id: expect.any(String),
    p_acao: 'inscrever',
    p_inscricao: inscricao,
  });
});

it('recusa endereço que não é de serviço de push sem chamar o banco', async () => {
  const { chamar, rpc } = montar({ ativo: true, inscrito: true });
  for (const endpoint of ['https://atacante.example/x', 'http://fcm.googleapis.com/fcm/send/a'])
    expect(
      (await chamar({ acao: 'inscrever', inscricao: { ...inscricao, endpoint } })).status,
    ).toBe(422);
  expect(rpc).not.toHaveBeenCalled();
});

it('sem chave VAPID no servidor, não convida nem grava', async () => {
  const { chamar, rpc } = montar({ ativo: true, inscrito: false }, {});
  const consulta = await chamar({ acao: 'consultar' });
  expect((await consulta.json()).dados).toEqual({
    ativo: false,
    inscrito: false,
    chave_publica: null,
  });
  expect((await chamar({ acao: 'inscrever', inscricao })).status).toBe(404);
  expect(rpc).toHaveBeenCalledTimes(1);
});

it('recusa outra origem, GET, campo extra e repassa a negativa do banco', async () => {
  const { chamar, rpc } = montar({ erro: { codigo: 'sem_permissao' } });
  expect((await chamar({ acao: 'consultar' }, { origem: 'https://outro.example' })).status).toBe(
    403,
  );
  expect((await chamar(undefined, { metodo: 'GET' })).status).toBe(404);
  expect(
    (await chamar({ acao: 'remover', endpoint: inscricao.endpoint, usuario_id: 'x' })).status,
  ).toBe(422);
  expect(rpc).not.toHaveBeenCalled();
  expect((await chamar({ acao: 'remover', endpoint: inscricao.endpoint })).status).toBe(403);
});
