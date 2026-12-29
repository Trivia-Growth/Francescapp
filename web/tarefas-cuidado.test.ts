// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { createElement, type ComponentProps } from 'react';
import { expect, it, vi } from 'vitest';
import { FalhaApi } from './api.ts';
import { TelaTarefasCuidado } from './tarefas-cuidado.js';

type Propriedades = ComponentProps<typeof TelaTarefasCuidado>;

function montarTarefasCuidado(
  raiz: HTMLElement,
  pacienteId: string,
  servico: Propriedades['servico'],
  acessoPerdido: Propriedades['acessoPerdido'],
  alteracaoPendente: Propriedades['alteracaoPendente'] = () => {},
) {
  render(
    createElement(TelaTarefasCuidado, { pacienteId, servico, acessoPerdido, alteracaoPendente }),
    { container: raiz },
  );
}

it.each([401, 403])('remove rascunho antes de informar perda de acesso %s', async (status) => {
  const raiz = document.createElement('div');
  const acessoPerdido = vi.fn(() => expect(raiz.textContent).not.toContain('Dado fictício'));
  montarTarefasCuidado(
    raiz,
    'paciente',
    {
      consultarTarefas: vi.fn().mockResolvedValue([]),
      criarTarefa: vi.fn().mockRejectedValue(new FalhaApi('sem_permissao', status)),
    },
    acessoPerdido,
  );
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  const descricao = raiz.querySelector<HTMLTextAreaElement>('form textarea[name="descricao"]');
  const prazo = raiz.querySelector<HTMLInputElement>('form input[name="prazo"]');
  if (!descricao || !prazo) throw new Error('Campos ausentes');
  descricao.value = 'Dado fictício';
  prazo.value = '2026-12-01';
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledOnce());
  expect(raiz.childElementCount).toBe(0);
});

const pendenteBase = {
  recibo_id: '40000000-0000-4000-8000-000000000001',
  reserva_id: '50000000-0000-4000-8000-000000000001',
  resultado: 'confirmada' as const,
  paciente_id: '20000000-0000-4000-8000-000000000001',
  tarefa_id: '30000000-0000-4000-8000-000000000001',
  versao_esperada: 0,
};
const limpa = { epoca: 2, reserva: null, resultado_pendente: null };

// Caderno v2 (CM-05, PRO-06, JOR-02): "Conferir e liberar" aparecia ao abrir e depois de CADA
// salvamento. A conferência agora roda sozinha com as mesmas chamadas do protocolo.
it('confere sozinho ao abrir: reconhece o resultado definido, informa e libera sem clique', async () => {
  const raiz = document.createElement('div');
  const ciclo = {
    consultar: vi
      .fn()
      .mockResolvedValueOnce({ epoca: 2, reserva: null, resultado_pendente: pendenteBase })
      .mockResolvedValue(limpa),
    encerrar: vi.fn(),
    reconhecer: vi.fn().mockResolvedValue('reconhecido'),
    liberar: vi.fn(),
    gravar: vi.fn(),
  };
  montarTarefasCuidado(
    raiz,
    pendenteBase.paciente_id,
    { consultarTarefas: vi.fn().mockResolvedValue([]), criarTarefa: vi.fn(), ciclo },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  expect(raiz.textContent).toContain('A alteração enviada antes foi salva e já aparece na lista.');
  expect(raiz.textContent).not.toContain('Conferir e liberar');
  expect(ciclo.reconhecer).toHaveBeenCalledOnce();
  expect(ciclo.liberar).toHaveBeenCalledOnce();
});

it('depois de salvar, volta liberado com "Tarefa salva." sem pedir conferência', async () => {
  const raiz = document.createElement('div');
  const proprio = { ...pendenteBase, recibo_id: '40000000-0000-4000-8000-000000000009' };
  const ciclo = {
    consultar: vi
      .fn()
      .mockResolvedValueOnce(limpa)
      .mockResolvedValueOnce(limpa)
      // Depois do salvamento, o recibo do próprio envio confirmado.
      .mockResolvedValueOnce({ epoca: 3, reserva: null, resultado_pendente: proprio })
      .mockResolvedValue({ ...limpa, epoca: 3 }),
    encerrar: vi.fn().mockResolvedValue('vazia'),
    reconhecer: vi.fn().mockResolvedValue('reconhecido'),
    liberar: vi.fn(),
    gravar: vi.fn(),
  };
  const criarTarefa = vi.fn().mockResolvedValue(undefined);
  montarTarefasCuidado(
    raiz,
    pendenteBase.paciente_id,
    { consultarTarefas: vi.fn().mockResolvedValue([]), criarTarefa, ciclo },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  const descricao = raiz.querySelector<HTMLTextAreaElement>('form textarea[name="descricao"]');
  const prazo = raiz.querySelector<HTMLInputElement>('form input[name="prazo"]');
  if (!(descricao instanceof HTMLTextAreaElement) || !(prazo instanceof HTMLInputElement))
    throw new Error('Campos ausentes');
  descricao.value = 'Ligar para a escola fictícia';
  prazo.value = '2026-12-10';
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Tarefa salva.'));
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  expect(criarTarefa).toHaveBeenCalledOnce();
  expect(ciclo.reconhecer).toHaveBeenCalledOnce();
  expect(ciclo.liberar).toHaveBeenCalledTimes(2);
  expect(raiz.querySelector('button')?.textContent).not.toContain('Conferir');
});

it('envio de tarefa em curso noutra aba: não o encerra sozinho; só o clique encerra', async () => {
  const raiz = document.createElement('div');
  const aberta = {
    epoca: 2,
    reserva: { id: pendenteBase.reserva_id, estado: 'aberta' },
    resultado_pendente: null,
  };
  const ciclo = {
    consultar: vi
      .fn()
      .mockResolvedValueOnce(aberta)
      .mockResolvedValueOnce(aberta)
      .mockResolvedValue(limpa),
    encerrar: vi.fn().mockResolvedValue('cancelada'),
    reconhecer: vi.fn(),
    liberar: vi.fn(),
    gravar: vi.fn(),
  };
  montarTarefasCuidado(
    raiz,
    pendenteBase.paciente_id,
    { consultarTarefas: vi.fn().mockResolvedValue([]), criarTarefa: vi.fn(), ciclo },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Há um envio de tarefa em andamento'));
  expect(ciclo.encerrar).not.toHaveBeenCalled();
  expect(ciclo.liberar).not.toHaveBeenCalled();
  expect(raiz.querySelector('form')).toBeNull();
  [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Conferir de novo')?.click();
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  expect(ciclo.encerrar).toHaveBeenCalledOnce();
  expect(ciclo.liberar).toHaveBeenCalledOnce();
});

it('falha na conferência não libera; conferir de novo não repete o reconhecimento feito', async () => {
  const raiz = document.createElement('div');
  const ciclo = {
    consultar: vi
      .fn()
      .mockResolvedValueOnce({ epoca: 2, reserva: null, resultado_pendente: pendenteBase })
      .mockRejectedValueOnce(new Error('indisponível'))
      .mockResolvedValue(limpa),
    encerrar: vi.fn(),
    reconhecer: vi.fn().mockResolvedValue('reconhecido'),
    liberar: vi.fn(),
    gravar: vi.fn(),
  };
  montarTarefasCuidado(
    raiz,
    pendenteBase.paciente_id,
    { consultarTarefas: vi.fn().mockResolvedValue([]), criarTarefa: vi.fn(), ciclo },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Não foi possível conferir agora'));
  expect(raiz.querySelector('form')).toBeNull();
  [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Conferir de novo')?.click();
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  expect(ciclo.reconhecer).toHaveBeenCalledOnce();
  expect(ciclo.liberar).toHaveBeenCalledOnce();
});

it('reconhece também o resultado novo surgido no meio e avisa o que não foi salvo', async () => {
  const raiz = document.createElement('div');
  const novo = {
    ...pendenteBase,
    resultado: 'cancelada' as const,
    recibo_id: '40000000-0000-4000-8000-000000000002',
  };
  const ciclo = {
    consultar: vi
      .fn()
      .mockResolvedValueOnce({ epoca: 2, reserva: null, resultado_pendente: pendenteBase })
      .mockResolvedValueOnce({ epoca: 3, reserva: null, resultado_pendente: novo })
      .mockResolvedValue({ ...limpa, epoca: 3 }),
    encerrar: vi.fn(),
    reconhecer: vi.fn().mockResolvedValue('reconhecido'),
    liberar: vi.fn(),
    gravar: vi.fn(),
  };
  montarTarefasCuidado(
    raiz,
    pendenteBase.paciente_id,
    { consultarTarefas: vi.fn().mockResolvedValue([]), criarTarefa: vi.fn(), ciclo },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  expect(ciclo.reconhecer).toHaveBeenCalledTimes(2);
  expect(raiz.textContent).toContain('Alguma alteração enviada antes não foi salva.');
});

const registroVinculado = {
  tarefa_id: pendenteBase.tarefa_id,
  versao: 2,
  data: '2026-12-01T10:20:00Z',
  ator_usuario_id: '10000000-0000-4000-8000-000000000001',
  tarefa: {
    descricao: '[TESTE] Verificar o apoio',
    prazo: '2026-12-02',
    prioridade: 'media' as const,
    estado: 'pendente' as const,
    objetivo_id: '10000000-0000-4000-8000-000000000020',
  },
};

it.each(['falha', 'carregando', 'troca'])(
  'protege o vínculo e permite troca explícita na edição · %s',
  async (modo) => {
    const raiz = document.createElement('div');
    const atualizarTarefa = vi.fn().mockResolvedValue(undefined);
    const outraMeta = '10000000-0000-4000-8000-000000000021';
    const consultarObjetivos = vi.fn();
    if (modo === 'falha') consultarObjetivos.mockRejectedValue(new Error());
    else if (modo === 'carregando') consultarObjetivos.mockReturnValue(new Promise(() => {}));
    else
      consultarObjetivos.mockResolvedValue([
        { id: registroVinculado.tarefa.objetivo_id, descricao: '[TESTE] Caminhar no quintal' },
        { id: outraMeta, descricao: 'Caminhar no parque' },
      ]);
    montarTarefasCuidado(
      raiz,
      pendenteBase.paciente_id,
      {
        consultarTarefas: vi.fn().mockResolvedValue([registroVinculado]),
        consultarObjetivos,
        atualizarTarefa,
      },
      vi.fn(),
    );
    const editor = () => raiz.querySelector('details form');
    await vi.waitFor(() => expect(editor()).toBeTruthy());
    const form = editor();
    if (!(form instanceof HTMLFormElement)) throw new Error('Editor ausente');
    if (modo === 'troca') {
      expect(raiz.textContent).toContain('Caminhar no quintal');
      const select = form.elements.namedItem('objetivo_id');
      if (!(select instanceof HTMLSelectElement)) throw new Error('Escolha ausente');
      expect(select.value).toBe(registroVinculado.tarefa.objetivo_id);
      select.value = outraMeta;
    }
    form.requestSubmit();
    await vi.waitFor(() =>
      expect(atualizarTarefa).toHaveBeenCalledWith(
        pendenteBase.paciente_id,
        registroVinculado.tarefa_id,
        2,
        expect.any(String),
        expect.objectContaining({
          ...registroVinculado.tarefa,
          objetivo_id: modo === 'troca' ? outraMeta : registroVinculado.tarefa.objetivo_id,
        }),
      ),
    );
  },
);

it('abre o histórico sob demanda e separa as anotações por versão', async () => {
  const raiz = document.createElement('div');
  const consultarHistorico = vi.fn().mockResolvedValue(
    [2, 1].map((versao) => ({
      ...registroVinculado,
      versao,
      tarefa: { ...registroVinculado.tarefa, justificativa: `Evolução ${versao}` },
    })),
  );
  montarTarefasCuidado(
    raiz,
    pendenteBase.paciente_id,
    { consultarTarefas: vi.fn().mockResolvedValue([registroVinculado]), consultarHistorico },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.querySelector('summary')).toBeTruthy());
  expect(consultarHistorico).not.toHaveBeenCalled();
  raiz.querySelector('summary')?.click();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Evolução 1'));
  expect(consultarHistorico).toHaveBeenCalledWith(
    pendenteBase.paciente_id,
    registroVinculado.tarefa_id,
    expect.any(AbortSignal),
  );
  expect(
    [...raiz.querySelectorAll('details ol li strong:first-child')]
      .map((x) => x.textContent)
      .filter((x) => x?.startsWith('Versão')),
  ).toEqual(['Versão 2', 'Versão 1']);
});

it.each([true, false])(
  'abre apenas a tarefa escolhida com edição disponível %s',
  async (edicao) => {
    const atualizarTarefa = vi.fn();
    const painel = render(
      createElement(TelaTarefasCuidado, {
        pacienteId: pendenteBase.paciente_id,
        tarefaInicialId: registroVinculado.tarefa_id,
        acessoPerdido: vi.fn(),
        alteracaoPendente: vi.fn(),
        servico: {
          consultarTarefas: async () => [
            { ...registroVinculado, tarefa_id: '30000000-0000-4000-8000-000000000002' },
            registroVinculado,
          ],
          ...(edicao ? { atualizarTarefa } : {}),
        },
      }),
    );
    const artigos = await painel.findAllByRole('article');
    const alvo = artigos[1];
    expect(artigos[0].querySelector('details[open]')).toBeNull();
    if (edicao) {
      await vi.waitFor(() => expect(alvo.querySelector('details[open]')).not.toBeNull());
      expect(document.activeElement).toBe(alvo.querySelector('[name="estado"] + button'));
    } else {
      await vi.waitFor(() => expect(document.activeElement).toBe(alvo));
      expect(alvo.querySelector('form')).toBeNull();
    }
    expect(atualizarTarefa).not.toHaveBeenCalled();
    painel.unmount();
  },
);

it('o atalho mantém a tarefa consultável enquanto outro envio impede a edição', async () => {
  const ciclo = {
    consultar: vi.fn().mockResolvedValue({
      epoca: 2,
      reserva: { id: pendenteBase.reserva_id, estado: 'aberta' },
      resultado_pendente: null,
    }),
    encerrar: vi.fn(),
    reconhecer: vi.fn(),
    liberar: vi.fn(),
    gravar: vi.fn(),
  };
  const painel = render(
    createElement(TelaTarefasCuidado, {
      pacienteId: pendenteBase.paciente_id,
      tarefaInicialId: registroVinculado.tarefa_id,
      acessoPerdido: vi.fn(),
      alteracaoPendente: vi.fn(),
      servico: {
        consultarTarefas: async () => [registroVinculado],
        atualizarTarefa: vi.fn(),
        ciclo,
      },
    }),
  );
  await painel.findByText(/Há um envio de tarefa em andamento/);
  const artigo = await painel.findByRole('article');
  await vi.waitFor(() => expect(document.activeElement).toBe(artigo));
  expect(artigo.querySelector('form')).toBeNull();
  expect(ciclo.encerrar).not.toHaveBeenCalled();
  expect(ciclo.gravar).not.toHaveBeenCalled();
  painel.unmount();
});
