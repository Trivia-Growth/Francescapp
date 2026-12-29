// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { criarServicoTarefasHttp } from './servico-tarefas-http.ts';

const paciente = 'c0000000-0000-4000-8000-000000000003';
const tarefa = 'd0000000-0000-4000-8000-000000000004';
const ator = 'a0000000-0000-4000-8000-000000000001';
const sessao = 'b0000000-0000-4000-8000-000000000002';
function versao(numero: number, id = tarefa) {
  return {
    ator_usuario_id: ator,
    tarefa_id: id,
    versao: numero,
    data: '2026-12-01T14:30:00Z',
    tarefa: {
      descricao: 'Apoiar a leitura',
      prazo: '2027-01-02',
      prioridade: 'media',
      estado: 'pendente',
    },
  };
}
function preparar(dados: ReturnType<typeof versao>[]) {
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('fluxo-google', 'a'.repeat(22));
  const fetch = vi.fn().mockResolvedValue(Response.json({ dados, request_id: sessao }));
  vi.stubGlobal('fetch', fetch);
  const servico = criarServicoTarefasHttp(() => ({ usuario_id: ator, session_id: sessao }));
  return { fetch, servico };
}
afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it('consulta as versões da tarefa informada no caso', async () => {
  const dados = [versao(4), versao(3)];
  const { fetch, servico } = preparar(dados);
  await expect(
    servico.consultarHistorico(paciente, tarefa, new AbortController().signal),
  ).resolves.toEqual(dados);
  expect(fetch).toHaveBeenCalledWith(
    `/api/pacientes/${paciente}/tarefas?historico=${tarefa}`,
    expect.objectContaining({ method: 'GET', cache: 'no-store' }),
  );
});

it.each([
  { caso: 'outra tarefa', dados: [versao(2), versao(1, ator)] },
  { caso: 'ordem crescente', dados: [versao(1), versao(2)] },
  { caso: 'versão duplicada', dados: [versao(2), versao(2)] },
  {
    caso: 'mais de vinte versões',
    dados: Array.from({ length: 21 }, (_, pos) => versao(21 - pos)),
  },
])('rejeita todo o histórico quando o servidor devolve $caso', async ({ dados }) => {
  const { servico } = preparar(dados);
  await expect(
    servico.consultarHistorico(paciente, tarefa, new AbortController().signal),
  ).rejects.toMatchObject({ codigo: 'servico_indisponivel' });
});
