// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FalhaApi } from './api.ts';
import { criarServicoPreautorizacoesHttp } from './servico-preautorizacoes-http.ts';

/* A4: `servico_indisponivel` tinha dois sentidos. O servidor recusa com esse código quando o
 * convite familiar está desligado por produto; o serviço usava o MESMO código para falha de
 * rede, e a tela dizia "o acesso da família ainda não foi liberado" a quem só perdeu a conexão.
 * Agora a falha local tem código próprio. Dados fictícios. */

const identidade = {
  usuario_id: '30000000-0000-4000-8000-000000000001',
  session_id: '20000000-0000-4000-8000-000000000001',
};
const caso = '10000000-0000-4000-8000-00000000000a';

beforeEach(() => {
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
});
afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

async function falhaDe(promessa: Promise<unknown>): Promise<FalhaApi> {
  const erro = await promessa.then(
    () => null,
    (e: unknown) => e,
  );
  if (!(erro instanceof FalhaApi)) throw new Error('esperava FalhaApi');
  return erro;
}

it('falha de rede vira falha_conexao, não servico_indisponivel', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  const falha = await falhaDe(criarServicoPreautorizacoesHttp(() => identidade).listar(caso));
  expect(falha.codigo).toBe('falha_conexao');
  expect(falha.status).toBe(0);
});

it('recusa do servidor por produto continua servico_indisponivel, com o status 503', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      Response.json(
        {
          erro: {
            codigo: 'servico_indisponivel',
            mensagem: 'Serviço temporariamente indisponível.',
          },
          request_id: '10000000-0000-4000-8000-000000000001',
        },
        { status: 503 },
      ),
    ),
  );
  const falha = await falhaDe(criarServicoPreautorizacoesHttp(() => identidade).listar(caso));
  expect(falha.codigo).toBe('servico_indisponivel');
  expect(falha.status).toBe(503);
});
