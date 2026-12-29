// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Anamnese, SalvarAnamnese } from '../packages/contracts/src/anamnese.js';
import { reconheceAutonomia } from './autonomia-anamnese.js';
import { TelaAnamnese } from './anamnese.js';

afterEach(cleanup);
function montar(dados: Anamnese | null = null, passoCadastro?: 'funcionalidade') {
  const salvarAnamnese = vi.fn(async (_id: string, entrada: SalvarAnamnese) => ({
    versao: entrada.versao_esperada + 1,
    secoes: entrada.secoes,
  }));
  const tela = render(
    <TelaAnamnese
      pacienteId="teste"
      passoCadastro={passoCadastro}
      servico={{ consultarAnamnese: async () => dados, salvarAnamnese }}
      acessoPerdido={vi.fn()}
      alteracaoPendente={vi.fn()}
      historicoHabilitado={false}
      roteiroSugerido={[]}
    />,
  );
  return { ...tela, salvarAnamnese };
}
async function abrir() {
  fireEvent.click(await screen.findByText('Avaliar autonomia'));
  return screen.getByRole('table', { name: 'Autonomia nas atividades diárias' });
}
function salvar() {
  fireEvent.click(screen.getByText('Salvar anamnese'));
}
it('abrir e fechar sem avaliar não cria respostas', async () => {
  const { salvarAnamnese } = montar();
  const tabela = await abrir();
  expect(tabela.querySelector('input:checked')).toBeNull();
  fireEvent.click(screen.getByText('Avaliar autonomia'));
  salvar();
  await waitFor(() => expect(salvarAnamnese.mock.calls[0]?.[1].secoes).toEqual([]));
});
it('salva apenas escolhas e notas explícitas e reabre a avaliação com a fonte e a data', async () => {
  const { salvarAnamnese, container, unmount } = montar();
  await abrir();
  fireEvent.click(screen.getByLabelText('Alimentação · Parcial'));
  fireEvent.change(screen.getByLabelText('Autonomia em Vestuário'), {
    target: { value: 'Intensivo' },
  });
  fireEvent.click(screen.getByLabelText('Deslocamento · Não avaliado'));
  fireEvent.change(screen.getByLabelText('Observações · Vestuário'), {
    target: { value: 'Confirmar na visita' },
  });
  salvar();
  expect(salvarAnamnese).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Fonte da avaliação'), {
    target: { value: 'Entrevista' },
  });
  const data = container.querySelector<HTMLInputElement>('input[name="autonomia-data"]');
  if (!data) throw new Error('Data ausente');
  fireEvent.change(data, { target: { value: '2026-11-02' } });
  salvar();
  await waitFor(() => expect(salvarAnamnese).toHaveBeenCalledOnce());
  const entrada = salvarAnamnese.mock.calls[0]?.[1];
  const origem = { fonte: 'Entrevista', data: '2026-11-02' };
  expect(entrada?.secoes).toEqual([
    {
      id: 'Avaliação de autonomia',
      camposEsperados: [],
      respostas: [
        { campo: 'Alimentação', estado: 'informado', valor: 'Parcial', ...origem },
        { campo: 'Vestuário', estado: 'informado', valor: 'Intensivo', ...origem },
        {
          campo: 'Observações · Vestuário',
          estado: 'informado',
          valor: 'Confirmar na visita',
          ...origem,
        },
        { campo: 'Deslocamento', estado: 'informado', valor: 'Não avaliado', ...origem },
      ],
    },
  ]);
  if (!entrada) throw new Error('Envio ausente');
  unmount();
  const reaberta = montar({ versao: 1, secoes: entrada.secoes });
  fireEvent.click(
    await screen.findByRole('button', { name: 'Editar esta seção · Avaliação de autonomia' }),
  );
  expect(
    ((await screen.findByLabelText('Alimentação · Parcial')) as HTMLInputElement).checked,
  ).toBe(true);
  expect((screen.getByLabelText('Observações · Vestuário') as HTMLTextAreaElement).value).toBe(
    'Confirmar na visita',
  );
  fireEvent.click(screen.getByLabelText('Limpar escolha de Alimentação'));
  salvar();
  await waitFor(() =>
    expect(reaberta.salvarAnamnese.mock.calls[0]?.[1].secoes[0]?.respostas).toEqual(
      entrada.secoes[0]?.respostas.slice(1),
    ),
  );
});
it('mantém a seção livre homônima incompatível no editor comum', async () => {
  const secoes: Anamnese['secoes'] = [
    {
      id: 'Avaliação de autonomia',
      camposEsperados: ['Outro'],
      respostas: [
        {
          campo: 'Outro',
          estado: 'informado',
          valor: 'Texto livre',
          fonte: 'Relato',
          data: '2026-11-02',
        },
      ],
    },
  ];
  const { salvarAnamnese } = montar({ versao: 3, secoes });
  fireEvent.click(
    await screen.findByRole('button', { name: 'Editar esta seção · Avaliação de autonomia' }),
  );
  await screen.findByText('Salvar anamnese');
  expect(screen.queryByText('Avaliar autonomia')).toBeNull();
  salvar();
  await waitFor(() =>
    expect(salvarAnamnese.mock.calls[0]?.[1]).toEqual({ versao_esperada: 3, secoes }),
  );
});
it('preserva a avaliação fora do passo de funcionalidade do cadastro', async () => {
  const secoes: Anamnese['secoes'] = [
    {
      id: 'Avaliação de autonomia',
      camposEsperados: [],
      respostas: [
        {
          campo: 'Alimentação',
          estado: 'informado',
          valor: 'Independente',
          fonte: 'Observação',
          data: '2026-11-02',
        },
      ],
    },
  ];
  const { salvarAnamnese } = montar({ versao: 4, secoes }, 'funcionalidade');
  const continuar = await screen.findByText('Salvar e continuar');
  expect(screen.queryByText('Avaliar autonomia')).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
  fireEvent.click(continuar);
  await waitFor(() =>
    expect(salvarAnamnese.mock.calls[0]?.[1]).toEqual({ versao_esperada: 4, secoes }),
  );
});
it.each(['fonte', 'data', 'data parcial'])(
  'protege um rascunho com apenas %s ao salvar outra seção',
  async (tipo) => {
    const secao = { id: 'História', camposEsperados: ['Relato'], respostas: [] };
    const { salvarAnamnese, container } = montar({ versao: 2, secoes: [secao] });
    await abrir();
    const campo =
      tipo === 'fonte'
        ? screen.getByLabelText('Fonte da avaliação')
        : tipo === 'data'
          ? container.querySelector('input[name="autonomia-data"]')
          : screen.getByLabelText('Data da avaliação');
    if (!campo) throw new Error('Campo ausente');
    fireEvent.change(campo, {
      target: { value: tipo === 'fonte' ? 'Visita' : tipo === 'data' ? '2026-12-01' : '15' },
    });
    fireEvent.click(screen.getByText('Avaliar autonomia'));
    salvar();
    expect(salvarAnamnese).not.toHaveBeenCalled();
    expect(screen.getByText(/Registre uma escolha ou observação/)).toBeTruthy();
    expect(container.querySelector('details.autonomia')?.hasAttribute('open')).toBe(true);
    fireEvent.change(campo, { target: { value: '' } });
    salvar();
    await waitFor(() =>
      expect(salvarAnamnese.mock.calls[0]?.[1].secoes.map((s) => s.id)).toEqual(['História']),
    );
  },
);
it('limpar a última escolha não apaga a avaliação salva, mesmo sem fonte e data', async () => {
  const secoes: Anamnese['secoes'] = [
    {
      id: 'Avaliação de autonomia',
      camposEsperados: [],
      respostas: [
        {
          campo: 'Alimentação',
          estado: 'informado',
          valor: 'Independente',
          fonte: 'Visita',
          data: '2026-11-02',
        },
      ],
    },
  ];
  const { salvarAnamnese } = montar({ versao: 4, secoes });
  fireEvent.click(
    await screen.findByRole('button', { name: 'Editar esta seção · Avaliação de autonomia' }),
  );
  fireEvent.click(await screen.findByLabelText('Limpar escolha de Alimentação'));
  salvar();
  expect(salvarAnamnese).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Fonte da avaliação'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('Data da avaliação'), { target: { value: '' } });
  salvar();
  expect(salvarAnamnese).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Restaurar avaliação salva'));
  salvar();
  await waitFor(() =>
    expect(salvarAnamnese.mock.calls[0]?.[1]).toEqual({ versao_esperada: 4, secoes }),
  );
});

it('não converte em matriz respostas com definição ou origem própria', () => {
  const resposta = {
    campo: 'Alimentação',
    estado: 'informado' as const,
    valor: 'Independente',
    fonte: 'Relato',
    data: '2026-11-02',
  };
  const origem = { relato_id: '35f06d99-59cf-477e-bb38-945252e5fba1', versao: 1 as const };
  for (const metadados of [
    {
      pergunta: { tipo: 'unica' as const, versao: 1 as const, opcoes: ['Independente', 'Ajuda'] },
      escolhas: [0],
    },
    { origem_portal: origem },
    { origem_pre_anamnese: origem },
  ]) {
    expect(
      reconheceAutonomia({
        id: 'Avaliação de autonomia',
        camposEsperados: [],
        respostas: [{ ...resposta, ...metadados }],
      }),
    ).toBe(false);
  }
});

const origem = { fonte: 'Visita domiciliar', data: '2026-12-01' };
const avaliacao: Anamnese = {
  versao: 1,
  secoes: [
    {
      id: 'Avaliação de autonomia',
      camposEsperados: [],
      respostas: [
        { campo: 'Alimentação', estado: 'informado', valor: 'Apoio frequente', ...origem },
        { campo: 'Higiene pessoal', estado: 'desconhecido', ...origem },
        { campo: 'Vestuário', estado: 'nao_se_aplica', ...origem },
        {
          campo: 'Observações · Organização da rotina',
          estado: 'informado',
          valor: 'Confirmar na visita',
          ...origem,
        },
      ],
    },
  ],
};

function consultar(dados: Anamnese, podeEditar = true, destinos = ['plano']) {
  const abrir = vi.fn();
  const salvarAnamnese = vi.fn();
  const alteracaoPendente = vi.fn();
  render(
    <TelaAnamnese
      pacienteId="teste"
      servico={{
        consultarAnamneseParaFicha: async () => ({ dados, podeEditar, faixa: null }),
        salvarAnamnese,
      }}
      caminhosDoCaso={{ assinar: () => () => {}, ler: () => destinos, abrir }}
      acessoPerdido={vi.fn()}
      alteracaoPendente={alteracaoPendente}
      historicoHabilitado={false}
      roteiroSugerido={[]}
    />,
  );
  return { abrir, salvarAnamnese, alteracaoPendente };
}

it('consulta por atividade, preserva nota isolada e só navega ao plano sem alterações', async () => {
  const { abrir, salvarAnamnese, alteracaoPendente } = consultar(avaliacao);
  const leitura = await screen.findByRole('region', { name: 'Respostas salvas' });
  expect([...leitura.querySelectorAll('dd')].map((item) => item.textContent)).toEqual([
    'Apoio frequente',
    'Desconhecido',
    'Não se aplica',
    'Sem respostaDescrição observável · Confirmar na visita',
    'Sem resposta',
  ]);
  expect(leitura.textContent).toContain('Visita domiciliar · 01/12/2026');
  fireEvent.click(screen.getByRole('button', { name: 'Ver avaliação de autonomia' }));
  expect(document.activeElement).toBe(leitura.querySelector('h3'));
  expect(alteracaoPendente).not.toHaveBeenCalledWith(true);
  fireEvent.click(screen.getByRole('button', { name: 'Plano de cuidado' }));
  expect(abrir).toHaveBeenCalledWith('plano');
  fireEvent.click(
    screen.getByRole('button', { name: 'Editar esta seção · Avaliação de autonomia' }),
  );
  const nota = screen.getByLabelText('Observações · Vestuário');
  fireEvent.input(nota, { target: { value: 'Em andamento' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ver respostas salvas' }));
  fireEvent.click(screen.getByRole('button', { name: 'Plano de cuidado' }));
  expect(abrir).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Continuar preenchimento' }));
  expect(screen.getByDisplayValue('Em andamento')).toBe(nota);
  expect(salvarAnamnese).not.toHaveBeenCalled();
});

it.each([
  [false, ['plano']],
  [true, ['rede']],
] as const)('oculta plano sem edição ou destino autorizado (%s)', async (podeEditar, destinos) => {
  consultar(avaliacao, podeEditar, [...destinos]);
  await screen.findByRole('region', { name: 'Respostas salvas' });
  expect(screen.queryByRole('button', { name: 'Plano de cuidado' })).toBeNull();
});

it('abre a matriz vazia direto da consulta sem alterar a versão salva', async () => {
  const { salvarAnamnese, alteracaoPendente } = consultar({
    versao: 1,
    secoes: [
      {
        id: 'História',
        camposEsperados: [],
        respostas: [{ campo: 'Relato', estado: 'informado', valor: 'Exemplo', ...origem }],
      },
    ],
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Avaliar autonomia' }));
  expect(document.activeElement?.closest('details')?.open).toBe(true);
  expect(screen.getByRole('table').querySelector('input:checked')).toBeNull();
  expect(alteracaoPendente).not.toHaveBeenCalledWith(true);
  expect(salvarAnamnese).not.toHaveBeenCalled();
});

it('preserva escolhas anteriores na revisão sem convertê-las para os quatro níveis atuais', async () => {
  const { salvarAnamnese } = montar(avaliacao);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Editar esta seção · Avaliação de autonomia' }),
  );
  expect((screen.getByLabelText('Autonomia em Alimentação') as HTMLSelectElement).value).toBe(
    'Apoio frequente',
  );
  expect((screen.getByLabelText('Autonomia em Higiene pessoal') as HTMLSelectElement).value).toBe(
    'Desconhecido',
  );
  expect((screen.getByLabelText('Autonomia em Vestuário') as HTMLSelectElement).value).toBe(
    'Não se aplica',
  );
  fireEvent.click(screen.getByLabelText('Alimentação · Intensivo'));
  fireEvent.click(screen.getByText('Restaurar avaliação salva'));
  salvar();
  await waitFor(() => expect(salvarAnamnese.mock.calls[0]?.[1].secoes).toEqual(avaliacao.secoes));
});

it('mantém fonte, datas civis e acompanhamento da atividade, incluindo nota sem escolha', async () => {
  const { container, salvarAnamnese, unmount } = montar();
  await abrir();
  const acao = 'Alimentação';
  fireEvent.click(screen.getByLabelText(`${acao} · Não avaliado`));
  fireEvent.change(screen.getByLabelText('Fonte da avaliação'), {
    target: { value: origem.fonte },
  });
  const campos = [
    ['Observações', 'Usou a colher'],
    ['Contexto', 'Na cozinha\ncom a família'],
    ['Responsável', 'Equipe'],
    ['Meta', 'Usar o garfo\nsem derrubar a comida'],
    ['Prazo da meta', '2027-02-10'],
    ['Data de reavaliação', '2027-01-04'],
  ] as const;
  function escrever(nome: string, valor: string) {
    const item = container.querySelector(`[name="${nome}"]`);
    if (!item) throw new Error(`Campo ausente: ${nome}`);
    fireEvent.change(item, { target: { value: valor } });
  }
  escrever('autonomia-data', origem.data);
  for (const [campo, valor] of campos) escrever(`${campo} · ${acao}`, valor);
  escrever('Contexto · Deslocamento', 'Na rua');
  salvar();
  await waitFor(() => expect(salvarAnamnese).toHaveBeenCalledOnce());
  const secoes = salvarAnamnese.mock.calls[0]?.[1].secoes;
  expect(secoes?.[0]?.respostas).toEqual([
    { campo: acao, estado: 'informado', valor: 'Não avaliado', ...origem },
    ...campos.map(([campo, valor]) => ({
      campo: `${campo} · ${acao}`,
      valor,
      estado: 'informado',
      ...origem,
    })),
    { campo: 'Contexto · Deslocamento', estado: 'informado', valor: 'Na rua', ...origem },
  ]);
  if (!secoes) throw new Error('Sem respostas');
  unmount();
  const reaberta = montar({ versao: 2, secoes });
  const leitura = await screen.findByRole('region', { name: 'Respostas salvas' });
  expect(leitura.textContent).toContain('Não avaliado');
  expect(leitura.textContent).toContain('Prazo da meta · 10/02/2027');
  expect(leitura.textContent).toContain('Data de reavaliação · 04/01/2027');
  expect(leitura.textContent).toContain('Sem respostaContexto · Na rua');
  fireEvent.click(
    screen.getByRole('button', { name: 'Editar esta seção · Avaliação de autonomia' }),
  );
  salvar();
  await waitFor(() => expect(reaberta.salvarAnamnese.mock.calls[0]?.[1].secoes).toEqual(secoes));
});

it('reabre o detalhe com a data incompleta e bloqueia envio sem apagar o rascunho', async () => {
  const { salvarAnamnese, container } = montar();
  await abrir();
  const data = container.querySelector<HTMLInputElement>('.autonomia-datas [data-valor-visivel]');
  if (!data) throw new Error('Prazo ausente');
  fireEvent.change(data, { target: { value: '15' } });
  salvar();
  expect(salvarAnamnese).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(data);
  expect(data.closest('details')?.open).toBe(true);
  expect(data.value).toContain('15');
  expect(screen.getByText(/Complete a data da atividade/)).toBeTruthy();
});

it('oferece Desconhecido e Não se aplica fora dos níveis e mantém os dois estados no envio', async () => {
  const { salvarAnamnese, container } = montar();
  const tabela = await abrir();
  expect([...tabela.querySelectorAll('th[scope="colgroup"]')].map((no) => no.textContent)).toEqual([
    'Nível de apoio',
    'Outros estados',
  ]);
  expect(
    [...tabela.querySelectorAll('th[scope="col"]')].slice(2).map((no) => no.textContent),
  ).toEqual([
    'Independente',
    'Parcial',
    'Intensivo',
    'Não avaliado',
    'Desconhecido',
    'Não se aplica',
  ]);
  const lista = screen.getByLabelText('Autonomia em Vestuário') as HTMLSelectElement;
  expect(
    [...lista.querySelectorAll('optgroup[label="Outros estados"] option')].map(
      (opcao) => opcao.value,
    ),
  ).toEqual(['Desconhecido', 'Não se aplica']);
  fireEvent.click(screen.getByLabelText('Alimentação · Desconhecido'));
  fireEvent.change(lista, { target: { value: 'Não se aplica' } });
  fireEvent.change(screen.getByLabelText('Fonte da avaliação'), {
    target: { value: origem.fonte },
  });
  const data = container.querySelector('input[name="autonomia-data"]');
  if (!data) throw new Error('Data ausente');
  fireEvent.change(data, { target: { value: origem.data } });
  salvar();
  await waitFor(() =>
    expect(salvarAnamnese.mock.calls[0]?.[1].secoes[0]?.respostas).toEqual([
      { campo: 'Alimentação', estado: 'desconhecido', ...origem },
      { campo: 'Vestuário', estado: 'nao_se_aplica', ...origem },
    ]),
  );
});
