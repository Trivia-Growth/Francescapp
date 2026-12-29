// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bloquearDialogosDaSessao } from './bloqueio-dialogos-sessao.js';
import { RelatoriosCoordenacao } from './relatorios-coordenacao.js';

const paciente = { id: 'caso-1', nome: 'Caso fictício', nome_preferencia: null };
function montar() {
  const consultar = vi.fn(async () => ({
    paciente_id: paciente.id,
    estado: 'informacao_insuficiente' as const,
    acordo: null,
    ultima_atualizacao_em: null,
    perfil_escrita_acordo: false,
    pendencias: [
      {
        tipo: 'tarefa_atrasada' as const,
        chave_origem: 'tarefa',
        motivo: 'Conteúdo reservado',
        desde: '2026-10-04',
        estado: 'aberta' as const,
        atribuido_usuario_id: null,
        tratada_em: null,
      },
    ],
  }));
  const confirmarVinculoFonte = vi.fn(async () => undefined);
  const registrar = vi.fn(async () => ({ paciente_id: paciente.id, exportacoes: [] }));
  const consultarObjetivos = vi.fn(async () => ({
    itens: [
      {
        objetivo_id: 'um',
        versao: 1,
        data: '2026-10-01T12:00:00Z',
        visibilidade: 'interna' as const,
        objetivo: {
          descricao: 'Retomar a leitura',
          estado: 'em andamento' as const,
          dataRevisao: '2026-11-10',
          area: 'Rotina',
          responsavel: 'Equipe',
          situacaoInicial: 'Conteúdo reservado',
          observacaoProgresso: 'Conteúdo reservado',
          camposExtras: {},
        },
      },
    ],
    proximo_cursor: 'outra-pagina',
  }));
  const props = {
    paciente,
    fontes: {
      tarefas: {
        consultarTarefas: async () => [
          {
            tarefa_id: 'tarefa',
            versao: 1,
            ator_usuario_id: 'autor',
            data: '2026-10-01T12:00:00Z',
            tarefa: {
              descricao: 'Conferir retorno da equipe',
              prazo: '2026-10-17',
              estado: 'em_andamento' as const,
              prioridade: 'media' as const,
            },
          },
        ],
      },
      pendencias: { consultar },
      objetivos: { consultarObjetivos },
    },
    acessoPerdido: vi.fn(() => true),
    registrar,
    confirmarVinculoFonte,
  };
  const tela = render(<RelatoriosCoordenacao {...props} />);
  fireEvent.click(screen.getByRole('button', { name: 'Relatórios' }));
  return { ...props, tela, consultar, consultarObjetivos };
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal('print', vi.fn());
});
afterEach(() => {
  cleanup();
  bloquearDialogosDaSessao(false);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function abrirReuniao() {
  fireEvent.click(screen.getByRole('button', { name: 'Reunião e pendências' }));
  await screen.findByText(/Tarefa atrasada · aberta desde 04\/10\/2026/);
  fireEvent.click(screen.getByText('Exportar o caso e imprimir a síntese'));
  fireEvent.change(screen.getByLabelText('Destinatário interno'), {
    target: { value: 'Equipe interna' },
  });
}

it('consulta só o modelo escolhido e registra o propósito antes da impressão isolada', async () => {
  const { registrar, consultarObjetivos, confirmarVinculoFonte } = montar();
  await abrirReuniao();
  expect(consultarObjetivos).not.toHaveBeenCalled();
  expect(
    screen.getByText(
      /Conferir retorno da equipe · Prazo 17\/10\/2026 · Prioridade média · Em andamento/,
    ),
  ).toBeTruthy();
  expect(screen.queryByText('Conteúdo reservado')).toBeNull();
  expect(
    screen
      .getByRole('button', { name: 'Registrar exportação e imprimir síntese' })
      .hasAttribute('disabled'),
  ).toBe(true);
  expect(registrar).not.toHaveBeenCalled();
  const imprimir = vi.fn(() => {
    expect(document.body.querySelector(':scope > .relatorios-impressao')?.textContent).toContain(
      'Caso fictício',
    );
    expect(document.querySelector('.relatorios-impressao input')).toBeNull();
    expect(confirmarVinculoFonte.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
      registrar.mock.invocationCallOrder[0] ?? 0,
    );
  });
  vi.stubGlobal('print', imprimir);
  fireEvent.click(screen.getByRole('checkbox', { name: /Confirmo a exportação/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Registrar exportação e imprimir síntese' }));
  await waitFor(() => expect(imprimir).toHaveBeenCalledOnce());
  expect(registrar).toHaveBeenCalledWith(
    paciente.id,
    expect.objectContaining({
      finalidade: 'acompanhamento',
      destinatario: 'Equipe interna',
      proposito: expect.stringContaining('Reunião e pendências'),
    }),
  );
  expect(document.querySelector('.relatorios-impressao')).toBeTruthy();
  fireEvent(window, new Event('afterprint'));
  expect(document.querySelector('.relatorios-impressao')).toBeNull();
});

it('descarta a prévia se o vínculo falhar depois do registro e não repete a gravação', async () => {
  const { registrar, confirmarVinculoFonte } = montar();
  await abrirReuniao();
  confirmarVinculoFonte.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('recusa'));
  fireEvent.click(screen.getByRole('checkbox', { name: /Confirmo a exportação/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Registrar exportação e imprimir síntese' }));
  await screen.findByRole('alert');
  expect(screen.queryByText('Caso fictício')).toBeNull();
  expect(registrar).toHaveBeenCalledOnce();
  expect(window.print).not.toHaveBeenCalled();
});

it('indica cobertura parcial e descarta a prévia no bloqueio da sessão', async () => {
  const { consultar } = montar();
  fireEvent.click(screen.getByRole('button', { name: 'Evolução dos objetivos' }));
  await screen.findByText(/Cobertura parcial/);
  expect(screen.getByText(/Retomar a leitura · Revisão em 10\/11\/2026/)).toBeTruthy();
  expect(screen.queryByText(/Conteúdo reservado/)).toBeNull();
  expect(consultar).not.toHaveBeenCalled();
  bloquearDialogosDaSessao(true);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  bloquearDialogosDaSessao(false);
  expect(screen.queryByText('Caso fictício')).toBeNull();
});

it('ordena as revisões ativas pelo dia de Brasília sem indicar cumprimento do objetivo', async () => {
  vi.setSystemTime(new Date('2026-11-11T01:30:00Z'));
  const { consultarObjetivos } = montar();
  const [item] = (await consultarObjetivos()).itens;
  const datas = ['2026-11-11', '2026-11-10', '2026-11-09'];
  consultarObjetivos.mockResolvedValueOnce({
    itens: datas.map((dataRevisao, i) => ({
      ...item,
      objetivo_id: String(i),
      objetivo: { ...item.objetivo, dataRevisao },
    })),
    proximo_cursor: '',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Evolução dos objetivos' }));
  await screen.findByText('Revisão prevista para hoje (1)');
  const titulos = screen.getAllByRole('heading', { level: 4 }).map((el) => el.textContent);
  expect(titulos.slice(-3)).toEqual([
    'Com data de revisão anterior a hoje (1)',
    'Revisão prevista para hoje (1)',
    'Próximas revisões (1)',
  ]);
  expect(screen.queryByText(/Conteúdo reservado/)).toBeNull();
});

it('ignora uma resposta da ficha anterior depois de trocar de caso', async () => {
  const { tela, consultar, ...props } = montar();
  const resposta = Promise.withResolvers<Awaited<ReturnType<typeof consultar>>>();
  consultar.mockImplementationOnce(() => resposta.promise);
  fireEvent.click(screen.getByRole('button', { name: 'Reunião e pendências' }));
  await waitFor(() => expect(consultar).toHaveBeenCalledOnce());
  tela.rerender(<RelatoriosCoordenacao {...props} paciente={{ ...paciente, id: 'caso-2' }} />);
  resposta.resolve(await consultar());
  await resposta.promise;
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('Caso fictício')).toBeNull();
});

it('impede a impressão se uma tarefa da prévia deixou de estar visível', async () => {
  const { fontes, registrar } = montar();
  await abrirReuniao();
  fontes.tarefas.consultarTarefas = async () => [];
  fireEvent.click(screen.getByRole('checkbox', { name: /Confirmo a exportação/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Registrar exportação e imprimir síntese' }));
  await screen.findByText(/Os dados mudaram/);
  expect(registrar).not.toHaveBeenCalled();
  expect(window.print).not.toHaveBeenCalled();
  expect(screen.queryByText(/Conferir retorno da equipe/)).toBeNull();
});

it('cancela a impressão se uma fonte mudou durante o registro da exportação', async () => {
  const { fontes, registrar } = montar();
  await abrirReuniao();
  registrar.mockImplementationOnce(async () => {
    fontes.tarefas.consultarTarefas = async () => [];
    return { paciente_id: paciente.id, exportacoes: [] };
  });
  fireEvent.click(screen.getByRole('checkbox', { name: /Confirmo a exportação/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Registrar exportação e imprimir síntese' }));
  await screen.findByText(/A exportação foi registrada, mas as fontes mudaram/);
  expect(window.print).not.toHaveBeenCalled();
  expect(registrar).toHaveBeenCalledOnce();
});
