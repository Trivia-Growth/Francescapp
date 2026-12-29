// @vitest-environment jsdom
// Tarefas por conta (06/12/2026): o que a tela mostra como responsável, quem vê o seletor e o
// bloco "Minhas tarefas". A alçada é do banco (supabase/tests/tarefa_atribuicao_producao.sql);
// aqui se prova que a tela não oferece a atribuição a quem não gere o caso e que o texto antigo
// aparece como foi escrito.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ResponsaveisTarefas } from '../packages/contracts/src/tarefa-atribuicao.js';
import type { RegistroTarefaCuidado } from '../packages/contracts/src/tarefa-cuidado.js';
import { FalhaApi } from './api.js';
import { PainelMinhasTarefas } from './minhas-tarefas.js';
import { TelaTarefasCuidado } from './tarefas-cuidado.js';

const caso = '20000000-0000-4000-8000-000000000001';
const antiga = '30000000-0000-4000-8000-000000000001';
const nova = '30000000-0000-4000-8000-000000000002';
const ana = '40000000-0000-4000-8000-00000000000a';
const bia = '40000000-0000-4000-8000-00000000000b';

afterEach(() => {
  document.body.innerHTML = '';
});

function registro(
  tarefaId: string,
  tarefa: Partial<RegistroTarefaCuidado['tarefa']>,
): RegistroTarefaCuidado {
  return {
    tarefa_id: tarefaId,
    versao: 1,
    ator_usuario_id: ana,
    data: '2026-12-01T12:00:00.000Z',
    tarefa: {
      descricao: `Tarefa fictícia ${tarefaId.slice(-1)}`,
      prazo: '2026-12-10',
      prioridade: 'media',
      estado: 'pendente',
      ...tarefa,
    },
  };
}

const registros = [registro(antiga, { responsavel: 'Enfermagem da manhã' }), registro(nova, {})];

function responsaveis(pode: boolean, comAcesso = true): ResponsaveisTarefas {
  return {
    pode_atribuir: pode,
    atribuicoes: [
      {
        tarefa_id: nova,
        versao: 1,
        responsavel_usuario_id: ana,
        atribuida_em: '2026-12-06T12:00:00.000Z',
        com_acesso: comAcesso,
      },
    ],
    contas: [
      { id: ana, nome: 'Ana fictícia', elegivel: pode && comAcesso },
      ...(pode ? [{ id: bia, nome: 'Bia fictícia', elegivel: true }] : []),
    ],
  };
}

function montar(porta: ResponsaveisTarefas | Error, atribuir = vi.fn()) {
  render(
    createElement(TelaTarefasCuidado, {
      pacienteId: caso,
      servico: {
        consultarTarefas: vi.fn().mockResolvedValue(registros),
        responsaveis: {
          consultar: vi.fn(() =>
            porta instanceof Error ? Promise.reject(porta) : Promise.resolve(porta),
          ),
          atribuir,
        },
      },
      acessoPerdido: vi.fn(),
      alteracaoPendente: vi.fn(),
    }),
  );
}

// O seletor aprimorado repete o rótulo no botão de abertura; o `<select>` nativo tem o id.
const seletor = (tarefaId: string) =>
  document.getElementById(`atribuir-${tarefaId}`) as HTMLSelectElement;

const cartao = (texto: string) => {
  const titulo = screen.getByRole('heading', { name: texto });
  return within(titulo.closest('article') as HTMLElement);
};

it('mostra o texto antigo como está, a conta atribuída e o seletor só para quem gere o caso', async () => {
  montar(responsaveis(false));
  await screen.findByText('Responsável: Ana fictícia');
  expect(cartao('Tarefa fictícia 1').getByText('Responsável: Enfermagem da manhã')).toBeDefined();
  expect(seletor(antiga)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Atribuir responsável' })).toBeNull();
});

it('sem a leitura de responsáveis, as tarefas seguem com o texto e nenhuma conta', async () => {
  montar(new FalhaApi('servico_indisponivel', 503));
  await screen.findByText('Responsável: Enfermagem da manhã');
  expect(screen.getByText('Responsável: Sem responsável')).toBeDefined();
  expect(seletor(antiga)).toBeNull();
  expect(
    screen.getByText(
      'Não foi possível carregar os responsáveis por conta agora. Tente novamente para ver ou atribuir.',
    ),
  ).toBeDefined();
});

it('marca o responsável sem acesso ao caso para reatribuir', async () => {
  montar(responsaveis(true, false));
  await screen.findByText('Responsável: Ana fictícia (sem acesso ao caso)');
});

it('o CM atribui a tarefa antiga a uma conta com a versão esperada', async () => {
  const atribuir = vi.fn().mockResolvedValue({
    ...responsaveis(true),
    atribuicoes: [
      ...responsaveis(true).atribuicoes,
      {
        tarefa_id: antiga,
        versao: 1,
        responsavel_usuario_id: bia,
        atribuida_em: '2026-12-06T13:00:00.000Z',
        com_acesso: true,
      },
    ],
  } satisfies ResponsaveisTarefas);
  montar(responsaveis(true), atribuir);
  await screen.findByText('Responsável: Ana fictícia');
  const alvo = cartao('Tarefa fictícia 1');
  fireEvent.change(seletor(antiga), { target: { value: bia } });
  fireEvent.click(alvo.getByRole('button', { name: 'Atribuir responsável' }));
  await waitFor(() =>
    expect(atribuir).toHaveBeenCalledWith(caso, {
      tarefa_id: antiga,
      versao: 0,
      responsavel_usuario_id: bia,
    }),
  );
  await screen.findByText('Responsável: Bia fictícia');
});

it('conflito de versão recarrega os responsáveis e avisa', async () => {
  const atribuir = vi.fn().mockRejectedValue(new FalhaApi('conflito_versao', 409));
  montar(responsaveis(true), atribuir);
  await screen.findByText('Responsável: Ana fictícia');
  const alvo = cartao('Tarefa fictícia 2');
  fireEvent.change(seletor(nova), { target: { value: bia } });
  fireEvent.click(alvo.getByRole('button', { name: 'Trocar responsável' }));
  await screen.findByText('O responsável foi alterado por outra pessoa. Confira e tente de novo.');
  expect(atribuir).toHaveBeenCalledWith(caso, {
    tarefa_id: nova,
    versao: 1,
    responsavel_usuario_id: bia,
  });
});

it('Minhas tarefas lista só as atribuídas em aberto, por prazo, com link para o caso', async () => {
  const outro = '20000000-0000-4000-8000-000000000002';
  const lerTarefas = vi.fn(async (pacienteId: string) =>
    pacienteId === caso
      ? [
          registro(antiga, { prazo: '2026-12-20' }),
          registro(nova, { estado: 'concluida', acaoRealizada: 'Feita' }),
          registro('30000000-0000-4000-8000-000000000003', { prazo: '2026-12-01' }),
        ]
      : [registro('30000000-0000-4000-8000-000000000004', { prazo: '2026-12-05' })],
  );
  render(
    createElement(PainelMinhasTarefas, {
      lerMinhas: vi.fn().mockResolvedValue({
        tarefas: [
          { paciente_id: caso, tarefa_id: antiga },
          { paciente_id: caso, tarefa_id: nova },
          { paciente_id: outro, tarefa_id: '30000000-0000-4000-8000-000000000004' },
        ],
      }),
      lerTarefas,
      lerCasos: vi.fn().mockResolvedValue({
        motivos_disponiveis: false,
        revisao_disponivel: false,
        casos: [
          { paciente_id: caso, paciente_nome: 'Caso fictício A', papel: 'atuo' },
          { paciente_id: outro, paciente_nome: 'Caso fictício B', papel: 'atuo' },
        ],
      }),
      acessoPerdido: vi.fn(),
    }),
  );
  const lista = await screen.findByRole('list');
  const itens = within(lista).getAllByRole('listitem');
  // A não atribuída (…003) e a concluída (…002) ficam fora; a de prazo mais curto vem antes.
  expect(itens.map((item) => item.textContent)).toEqual([
    'Tarefa fictícia 4Caso fictício B · Prazo: 05/12/2026 · Pendente',
    'Tarefa fictícia 1Caso fictício A · Prazo: 20/12/2026 · Pendente',
  ]);
  expect(
    within(itens[1] as HTMLElement)
      .getByRole('link')
      .getAttribute('href'),
  ).toBe(`#paciente/${caso}/tarefas`);
});

it('o repasse do CM aparece na primeira página mesmo quando vem após o limite de casos', async () => {
  const comuns = Array.from({ length: 13 }, (_, indice) => ({
    paciente_id: `20000000-0000-4000-8000-${String(indice + 1).padStart(12, '0')}`,
    tarefa_id: `30000000-0000-4000-8000-${String(indice + 1).padStart(12, '0')}`,
  }));
  const novoCaso = '40000000-0000-4000-8000-000000000037';
  const repasse = { paciente_id: novoCaso, tarefa_id: novoCaso };
  const titulo = 'Completar o cadastro do caso';
  const lerTarefas = vi.fn(async (id: string) => {
    if (id === novoCaso) return [registro(id, { descricao: titulo })];
    const comum = comuns.find(({ paciente_id }) => paciente_id === id);
    return comum ? [registro(comum.tarefa_id, { descricao: `Tarefa de ${id}` })] : [];
  });
  render(
    <PainelMinhasTarefas
      conduzCadastro
      lerMinhas={vi.fn().mockResolvedValue({ tarefas: [...comuns, repasse] })}
      lerTarefas={lerTarefas}
      lerCasos={vi.fn().mockResolvedValue({
        casos: [{ paciente_id: novoCaso, paciente_nome: 'Caso fictício F2', papel: 'titular' }],
      })}
      acessoPerdido={vi.fn()}
    />,
  );

  expect((await screen.findByRole('link', { name: titulo })).getAttribute('href')).toBe(
    `#paciente/${novoCaso}/cadastro-guiado`,
  );
  expect(lerTarefas).toHaveBeenCalledTimes(12);
  fireEvent.click(screen.getByRole('button', { name: 'Mais tarefas' }));
  await screen.findByRole('link', { name: `Tarefa de ${comuns[12]?.paciente_id}` });
  expect(lerTarefas).toHaveBeenCalledTimes(14);
  fireEvent.click(screen.getByRole('button', { name: 'Tarefas anteriores' }));
  await screen.findByRole('link', { name: titulo });
});

it('Minhas tarefas vazio não lê tarefas de caso nenhum', async () => {
  const lerTarefas = vi.fn();
  render(
    createElement(PainelMinhasTarefas, {
      lerMinhas: vi.fn().mockResolvedValue({ tarefas: [] }),
      lerTarefas,
      lerCasos: vi.fn(),
      acessoPerdido: vi.fn(),
    }),
  );
  await screen.findByText('Nenhuma tarefa em aberto atribuída a você.');
  expect(lerTarefas).not.toHaveBeenCalled();
});

it('editar a tarefa antiga preserva o texto do responsável', async () => {
  const atualizarTarefa = vi.fn().mockResolvedValue(undefined);
  render(
    createElement(TelaTarefasCuidado, {
      pacienteId: caso,
      servico: { consultarTarefas: vi.fn().mockResolvedValue(registros), atualizarTarefa },
      acessoPerdido: vi.fn(),
      alteracaoPendente: vi.fn(),
    }),
  );
  await screen.findByText('Responsável: Enfermagem da manhã');
  fireEvent.click(cartao('Tarefa fictícia 1').getByText('Editar tarefa e anotar andamento'));
  const grupo = cartao('Tarefa fictícia 1').getByRole('group', {
    name: 'Editar tarefa: Tarefa fictícia 1',
  });
  const formulario = grupo.closest('form') as HTMLFormElement;
  fireEvent.click(within(formulario).getByRole('button', { name: 'Salvar tarefa' }));
  await waitFor(() => expect(atualizarTarefa).toHaveBeenCalledTimes(1));
  expect(atualizarTarefa.mock.calls[0]?.[1]).toBe(antiga);
  expect(atualizarTarefa.mock.calls[0]?.[4]).toMatchObject({ responsavel: 'Enfermagem da manhã' });
});

it('cria uma única tarefa do plano e trata falha de atribuição sem reenviar as anotações', async () => {
  const criarTarefa = vi.fn().mockResolvedValue(undefined);
  const atribuir = vi.fn().mockRejectedValue(new FalhaApi('servico_indisponivel', 503));
  const confirmada = vi.fn();
  render(
    <TelaTarefasCuidado
      pacienteId={caso}
      servico={{
        consultarTarefas: vi.fn().mockResolvedValue([]),
        criarTarefa,
        responsaveis: { consultar: vi.fn().mockResolvedValue(responsaveis(true, false)), atribuir },
      }}
      acessoPerdido={vi.fn()}
      alteracaoPendente={vi.fn()}
      sugestao={{
        descricao: 'Conferir o objetivo fictício',
        tarefaId: antiga,
        titulo: 'Tarefa do plano',
        confirmada,
        cancelar: vi.fn(),
      }}
    />,
  );
  await screen.findByText('Atribuir depois', { selector: 'option' });
  const formulario = screen
    .getByRole('group', { name: 'Nova tarefa · Pendente' })
    .closest('form') as HTMLFormElement;
  const conta = formulario.elements.namedItem('conta') as HTMLSelectElement;
  expect([...conta.options].map((opcao) => opcao.value)).toEqual(['', bia]);
  fireEvent.change(conta, { target: { value: bia } });
  fireEvent.input(formulario.elements.namedItem('prazo') as HTMLInputElement, {
    target: { value: '2026-12-20' },
  });
  fireEvent.input(formulario.elements.namedItem('justificativa') as HTMLTextAreaElement, {
    target: { value: '  Verificar antes da próxima visita.  ' },
  });
  fireEvent.submit(formulario);
  const voltar = await screen.findByRole('button', { name: 'Voltar ao plano' });
  expect(criarTarefa).toHaveBeenCalledWith(caso, antiga, expect.any(String), {
    descricao: 'Conferir o objetivo fictício',
    prazo: '2026-12-20',
    prioridade: 'baixa',
    estado: 'pendente',
    justificativa: 'Verificar antes da próxima visita.',
  });
  expect(atribuir).toHaveBeenCalledWith(caso, {
    tarefa_id: antiga,
    versao: 0,
    responsavel_usuario_id: bia,
  });
  expect(screen.queryByRole('button', { name: 'Criar tarefa' })).toBeNull();
  fireEvent.click(voltar);
  expect(confirmada).toHaveBeenCalledOnce();
  expect(criarTarefa).toHaveBeenCalledOnce();
});
