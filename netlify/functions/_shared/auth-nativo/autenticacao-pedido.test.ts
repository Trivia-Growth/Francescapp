import { expect, it, vi } from 'vitest';
import {
  autenticarSessaoPedido,
  type ContextoAuthNativo,
  verificarTokenAcesso,
} from './autenticacao-pedido.ts';

/** O retrato de paridade (`paridade-autenticacao.test.ts`) cobre o caminho de cada rota. Aqui
 * ficam as variações que nenhuma rota exercita sozinha no retrato: a ordem do cookie renovado
 * frente ao erro do Auth, e a saída que ignora a renovação. A recusa antecipada pelo
 * `session_id` do token só é alcançável com a verificação local e é provada com ela. */

const USUARIO = '00000000-0000-4000-8000-00000000a001';
const SESSAO = '00000000-0000-4000-8000-00000000b001';

type RespostaAuth = { data: { user: { id: string } | null }; error: unknown };

function contexto(resposta: RespostaAuth, cookiesAlterados = false) {
  const rpc = vi.fn(async () => ({
    data: {
      usuario: { id: USUARIO, perfil: 'administrador', ativo: true, versao: 1 },
      capacidades: [],
      session_id: SESSAO,
    },
    error: null,
  }));
  const ctx = {
    cliente: { auth: { getUser: async () => resposta }, schema: () => ({ rpc }) },
    cookiesAlterados,
  } as unknown as ContextoAuthNativo;
  return { ctx, rpc };
}

const falhaAuth = { name: 'AuthRetryableFetchError', status: 503 };
const recusaAuth = { name: 'AuthApiError', status: 401 };
const valido: RespostaAuth = { data: { user: { id: USUARIO } }, error: null };

it('cookie renovado no pedido: recusa antes do erro por padrão e depois dele quando pedido', async () => {
  const comFalha = { data: { user: null }, error: falhaAuth };
  expect((await verificarTokenAcesso(contexto(comFalha, true).ctx)).estado).toBe('nao_autenticado');
  expect(
    (
      await verificarTokenAcesso(contexto(comFalha, true).ctx, {
        cookiesAlterados: 'recusar_apos_erro',
      })
    ).estado,
  ).toBe('servico_indisponivel');
  expect(
    (
      await verificarTokenAcesso(contexto(valido, true).ctx, {
        cookiesAlterados: 'recusar_apos_erro',
      })
    ).estado,
  ).toBe('nao_autenticado');
  expect(
    await verificarTokenAcesso(contexto(valido, true).ctx, { cookiesAlterados: 'ignorar' }),
  ).toEqual({ estado: 'autenticado', usuarioId: USUARIO, sessionId: null });
});

it('erro do Auth: credencial recusada é 401, falha é 503 com a causa para o registro', async () => {
  expect(
    (await verificarTokenAcesso(contexto({ data: { user: null }, error: recusaAuth }).ctx)).estado,
  ).toBe('nao_autenticado');
  expect(
    await verificarTokenAcesso(contexto({ data: { user: null }, error: falhaAuth }).ctx),
  ).toEqual({ estado: 'servico_indisponivel', erro: falhaAuth });
  expect(
    (
      await verificarTokenAcesso(contexto({ data: { user: null }, error: falhaAuth }).ctx, {
        credencialRecusada: (erro) => erro.status === 503,
      })
    ).estado,
  ).toBe('nao_autenticado');
});

it('cancelamento lançado depois do Auth interrompe antes de qualquer decisão', async () => {
  await expect(
    verificarTokenAcesso(contexto(valido).ctx, {
      verificarCancelamento: () => {
        throw new Error('cancelado');
      },
    }),
  ).rejects.toThrow('cancelado');
});

it('sessão do pedido: x-sessao diferente da sessão do banco é recusada', async () => {
  const request = new Request('https://site.exemplo.invalid/api/sessao');
  const { ctx, rpc } = contexto(valido);
  expect((await autenticarSessaoPedido(request, ctx, { alvo: SESSAO.toUpperCase() })).estado).toBe(
    'autorizado',
  );
  expect(
    (await autenticarSessaoPedido(request, ctx, { alvo: '00000000-0000-4000-8000-00000000b002' }))
      .estado,
  ).toBe('nao_autenticado');
  expect(rpc).toHaveBeenCalledTimes(2);
});
