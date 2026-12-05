import { expect, it, vi } from 'vitest';
import { criarRotaTour } from './rota-tour.ts';

// J13: a borda só valida entrada e sessão e repassa; quem autoriza e escolhe o tour é a RPC
// (supabase/tests/tour_primeiro_acesso_local.sql). Aqui: 401, 403, 404/405, 422 e 200.
const sessao = '20000000-0000-4000-8000-000000000006';
const usuario = '10000000-0000-4000-8000-000000000002';
const origem = 'http://localhost';

function montar(resposta: unknown, user: { id: string } | null = { id: usuario }) {
  const rpc = vi.fn(async (_nome: string, _args: unknown) => ({
    data: resposta,
    error: null,
    status: 200,
  }));
  const contexto = {
    cookiesAlterados: false,
    origem,
    cliente: {
      auth: { getUser: async () => ({ data: { user }, error: null }) },
      schema: () => ({ rpc }),
    },
  };
  const rota = criarRotaTour({} as never, (() => contexto) as never);
  return {
    rpc,
    chamar: (
      metodo: string,
      opcoes: { sessao?: boolean; origem?: string; corpo?: unknown; busca?: string } = {},
    ) =>
      rota(
        new Request(`${origem}/api/tour${opcoes.busca ?? ''}`, {
          method: metodo,
          headers: {
            ...(opcoes.sessao === false ? {} : { 'x-sessao': sessao }),
            ...(metodo === 'POST'
              ? { origin: opcoes.origem ?? origem, 'content-type': 'application/json' }
              : {}),
          },
          ...(opcoes.corpo !== undefined ? { body: JSON.stringify(opcoes.corpo) } : {}),
        }),
      ),
  };
}

const lido = { ativo: true, tour: 'familia', estado: null };

it('lê o estado do tour da própria pessoa', async () => {
  const { chamar, rpc } = montar(lido);
  const resposta = await chamar('GET');
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get('cache-control')).toBe('private, no-store');
  expect((await resposta.json()).dados).toEqual(lido);
  expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_sessao_id: sessao });
  expect(rpc.mock.calls[0]?.[1]).not.toHaveProperty('p_acao');
});

it('grava concluir ou pular e repassa só a ação', async () => {
  const { chamar, rpc } = montar({ ...lido, estado: 'pulado' });
  const resposta = await chamar('POST', { corpo: { acao: 'pular' } });
  expect(resposta.status).toBe(200);
  expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_acao: 'pular' });
});

it('recusa sem sessão (401), origem alheia (403), ação inventada ou parâmetro extra (422)', async () => {
  const { chamar, rpc } = montar(lido);
  expect((await chamar('GET', { sessao: false })).status).toBe(401);
  expect(
    (await chamar('POST', { corpo: { acao: 'concluir' }, origem: 'http://outro.test' })).status,
  ).toBe(403);
  expect((await chamar('POST', { corpo: { acao: 'apagar' } })).status).toBe(422);
  expect((await chamar('POST', { corpo: { acao: 'pular', tour: 'administrador' } })).status).toBe(
    422,
  );
  expect((await chamar('GET', { busca: '?tour=administrador' })).status).toBe(422);
  expect((await chamar('DELETE')).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});

it('traduz a negativa do banco e a sessão sem usuário', async () => {
  expect((await montar({ erro: { codigo: 'sem_permissao' } }).chamar('GET')).status).toBe(403);
  expect((await montar({ erro: { codigo: 'nao_autenticado' } }).chamar('GET')).status).toBe(401);
  expect(
    (
      await montar({ erro: { codigo: 'nao_encontrado' } }).chamar('POST', {
        corpo: { acao: 'pular' },
      })
    ).status,
  ).toBe(404);
  expect((await montar(lido, null).chamar('GET')).status).toBe(401);
  // Resposta fora do contrato nunca chega à tela.
  expect((await montar({ ativo: true, tour: 'qualquer', estado: null }).chamar('GET')).status).toBe(
    503,
  );
});
