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
  fireEvent.click(screen.getByLabelText('Alimentação · Apoio pontual'));
  fireEvent.change(screen.getByLabelText('Autonomia em Vestuário'), {
    target: { value: 'Desconhecido' },
  });
  fireEvent.click(screen.getByLabelText('Deslocamento · Não se aplica'));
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
        { campo: 'Alimentação', estado: 'informado', valor: 'Apoio pontual', ...origem },
        { campo: 'Vestuário', estado: 'desconhecido', ...origem },
        {
          campo: 'Observações · Vestuário',
          estado: 'informado',
          valor: 'Confirmar na visita',
          ...origem,
        },
        { campo: 'Deslocamento', estado: 'nao_se_aplica', ...origem },
      ],
    },
  ]);
  if (!entrada) throw new Error('Envio ausente');
  unmount();
  const reaberta = montar({ versao: 1, secoes: entrada.secoes });
  expect(
    ((await screen.findByLabelText('Alimentação · Apoio pontual')) as HTMLInputElement).checked,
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
