import { afterEach, expect, it, vi } from 'vitest';
import { caminhoAnotacoes } from '../../../packages/contracts/src/anotacoes-ajustes.ts';
import { criarCifraAutenticada } from '../_shared/cifra-autenticada.ts';
import { criarRotaAnotacoes } from './anotacoes-ajustes.ts';

const { autenticar, executar, cofre } = vi.hoisted(() => ({
  autenticar: vi.fn(),
  executar: vi.fn(),
  cofre: vi.fn(),
}));
vi.mock('../_shared/edge/dependencias-edge.ts', () => ({
  configurarDependenciasEdge: () => ({ pool: {}, referencias: {}, keyIdAtestado: 'teste' }),
}));
vi.mock('../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts', () => ({
  verificarTokenAcesso: autenticar,
}));
vi.mock('../../../netlify/functions/_shared/cofre-nativo.ts', () => ({
  carregarCofreNativo: cofre,
}));
vi.mock('../../../netlify/functions/_shared/auth-nativo/cliente.ts', () => ({
  criarContextoAuthNativo: () => ({
    origem: 'https://exemplo.test',
    cookiesAlterados: false,
    cliente: {
      schema: () => ({
        rpc: (nome: string, parametros: unknown) => ({
          abortSignal: () => executar(nome, parametros),
        }),
      }),
    },
  }),
}));

const id = 'e399f8be-584c-487e-a124-e3e2a4eb2fc5';
const sessao = 'e399f8be-584c-487e-a124-e3e2a4eb2fc6';
const autor = 'e399f8be-584c-487e-a124-e3e2a4eb2fc7';
const nota = { id, tela: 'Agenda', texto: 'Ajuste fictício.' };
const atender = criarRotaAnotacoes({});
function chamada(corpo?: unknown, origem = 'https://exemplo.test') {
  return atender(
    new Request(`https://exemplo.test${caminhoAnotacoes}`, {
      method: corpo ? 'POST' : 'GET',
      headers: { 'x-sessao': sessao, origin: origem, 'content-type': 'application/json' },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    }),
  );
}

afterEach(() => vi.resetAllMocks());

it('recusa autor forjado, dado de caso, tela arbitrária e origem alheia antes da gravação', async () => {
  for (const dados of [
    { ...nota, autor },
    { ...nota, paciente_id: id },
    { ...nota, tela: '/paciente/1' },
    { ...nota, texto: ' '.repeat(10) },
  ])
    expect((await chamada(dados)).status).toBe(422);
  expect((await chamada(nota, 'https://outra.test')).status).toBe(422);
  expect(executar).not.toHaveBeenCalled();
});

it('exige autenticação para consultar ou criar, sem abrir o cofre', async () => {
  autenticar.mockResolvedValue({ estado: 'nao_autenticado' });
  expect((await chamada()).status).toBe(401);
  expect((await chamada(nota)).status).toBe(401);
  expect(cofre).not.toHaveBeenCalled();
  expect(executar).not.toHaveBeenCalled();
});

it('cifra antes da RPC, preserva o recibo, respeita a recusa e só projeta página autorizada', async () => {
  autenticar.mockResolvedValue({ estado: 'autenticado', usuarioId: autor });
  const cifra = criarCifraAutenticada({
    keyIdAtiva: 'teste-efemera',
    chavesDeCifra: { 'teste-efemera': crypto.getRandomValues(new Uint8Array(32)) },
    chaveHmac: crypto.getRandomValues(new Uint8Array(32)),
  });
  cofre.mockResolvedValue({ cifra, atestador: { atestarEntrada: () => ({ atestado: {} }) } });
  executar.mockResolvedValueOnce({ data: { id }, status: 200 });
  const recibo = await chamada(nota);
  expect(recibo.status).toBe(200);
  expect(await recibo.json()).toMatchObject({ dados: { id } });
  const parametros = executar.mock.calls[0]?.[1];
  expect(parametros.p_sessao_id).toBe(sessao);
  expect(JSON.stringify(parametros)).not.toContain(nota.texto);
  const conteudo = JSON.parse(parametros.p_comando.conteudo);
  expect(parametros.p_comando.entrada.resumo).toMatch(/^[a-f0-9]{64}$/);
  executar.mockResolvedValueOnce({ data: { erro: { codigo: 'sem_permissao' } } });
  const negada = await chamada();
  expect(negada.status).toBe(403);
  expect(await negada.text()).not.toContain(nota.texto);
  executar.mockResolvedValueOnce({
    data: {
      itens: [
        {
          id,
          ordem: 1,
          autor: 'profissional · fictício',
          data: '2026-12-29T12:00:00+00:00',
          conteudo,
        },
      ],
      proxima: null,
    },
  });
  const lista = await chamada();
  expect(lista.headers.get('cache-control')).toBe('private, no-store');
  expect(await lista.json()).toMatchObject({ dados: { itens: [nota], proxima: null } });
});
