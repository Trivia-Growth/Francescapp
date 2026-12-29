// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FalhaApi } from './api.js';
import { bloquearDialogosDaSessao } from './bloqueio-dialogos-sessao.js';
import type { ObjetivoAtual, Pagina } from './plano-cuidado.js';
import type { CampoExtraCatalogo } from '../packages/contracts/src/plano-cuidado.js';
import { RelatoriosCoordenacao } from './relatorios-coordenacao.js';

const paciente = { id: 'caso-1', nome: 'Caso fictício', nome_preferencia: null };
function montar(consultarCatalogo?: () => Promise<CampoExtraCatalogo[]>) {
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
  const consultarObjetivos = vi.fn(
    async (_id?: string, _cursor?: string): Promise<Pagina<ObjetivoAtual>> => ({
      itens: [
        {
          objetivo_id: 'um',
          versao: 1,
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
    }),
  );
  const props = {
    emitente: () => '[TESTE] Equipe fictícia',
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
      objetivos: { consultarObjetivos, consultarCatalogo },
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
  expect(screen.getByText(/Emitido por Equipe fictícia · Modelo v1/)).toBeTruthy();
  expect(screen.getByText('Confidencial · Uso interno')).toBeTruthy();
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

it('informa o registro já confirmado quando uma fonte recusa a última consulta', async () => {
  const { fontes, registrar } = montar();
  await abrirReuniao();
  registrar.mockImplementationOnce(async () => {
    fontes.tarefas.consultarTarefas = async () => {
      throw new FalhaApi('sem_permissao', 403);
    };
    return { paciente_id: paciente.id, exportacoes: [] };
  });
  fireEvent.click(screen.getByRole('checkbox', { name: /Confirmo a exportação/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Registrar exportação e imprimir síntese' }));
  await screen.findByText(/A exportação foi registrada, mas o acesso mudou/);
  expect(window.print).not.toHaveBeenCalled();
  expect(registrar).toHaveBeenCalledOnce();
});

const campo = { tipo: 'texto' as const, ativo: true, versao: 1, opcoes: null };
const campos = [
  {
    ...campo,
    campo_id: 'tipo',
    nome: 'A qual plano pertence?',
    tipo: 'lista' as const,
    opcoes: ['PTI', 'PFI'],
  },
  { ...campo, campo_id: 'acao', nome: 'Qual intervenção foi combinada?' },
  { ...campo, campo_id: 'ritmo', nome: 'Com que frequência?' },
  { ...campo, campo_id: 'outro', nome: 'Outro assunto' },
];
const terapeutico: ObjetivoAtual = {
  objetivo_id: 'meta-terapeutica',
  registro_id: 'registro-atual',
  versao: 3,
  visibilidade: 'interna',
  aprovacoes: [
    {
      registro_id: 'registro anterior',
      aprovador_usuario_id: 'Conta privada',
      aprovado_em: '2026-12-09T12:00:00Z',
    },
  ],
  objetivo: {
    area: 'Fisioterapia',
    descricao: 'Reduzir desconforto',
    estado: 'revisar',
    responsavel: 'Equipe',
    situacaoInicial: '5',
    observacaoProgresso: 'Escala de conforto · Valor atual na fonte: 6',
    dataRevisao: '2027-01-14',
    medida: { resultadoEsperado: '7', prazo: '2027-03-02' },
    camposExtras: {
      tipo: 'PTI',
      acao: 'Ajustar apoio',
      ritmo: 'Uma vez por semana',
      outro: 'Texto fora do plano',
    },
  },
};
const funcional: ObjetivoAtual = {
  ...terapeutico,
  objetivo_id: 'meta-funcional',
  registro_id: 'registro-funcional',
  aprovacoes: [
    {
      registro_id: 'registro-funcional',
      aprovador_usuario_id: 'Conta privada',
      aprovado_em: '2026-12-09T12:00:00Z',
    },
  ],
  objetivo: {
    ...terapeutico.objetivo,
    descricao: 'Preparar o lanche',
    area: 'Funcional (PFI)',
    camposExtras: {},
  },
};

async function autorizarImpressao() {
  fireEvent.click(screen.getByText('Exportar o caso e imprimir a síntese'));
  fireEvent.change(screen.getByLabelText('Destinatário interno'), { target: { value: 'Equipe' } });
  fireEvent.click(screen.getByRole('checkbox', { name: /Confirmo a exportação/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Registrar exportação e imprimir síntese' }));
  await screen.findByRole('alert');
}

it('separa os documentos, lê a última página e limita campos e aprovações à versão selecionada', async () => {
  const consultarCatalogo = vi.fn(async () => campos);
  const { consultarObjetivos, registrar } = montar(consultarCatalogo);
  expect(consultarCatalogo).not.toHaveBeenCalled();
  const semPlano = {
    ...funcional,
    objetivo_id: 'sem',
    objetivo: { ...funcional.objetivo, descricao: 'Meta sem plano', area: 'Rotina' },
  };
  consultarObjetivos.mockImplementation(async (_id, cursor) =>
    cursor
      ? { itens: [terapeutico], proximo_cursor: null }
      : { itens: [funcional, semPlano], proximo_cursor: 'segunda' },
  );
  fireEvent.click(screen.getByRole('button', { name: 'PTI · Terapêutico' }));
  await screen.findByText('Plano terapêutico individualizado (PTI)');
  expect(screen.getByText('1. Reduzir desconforto')).toBeTruthy();
  expect(screen.getByText(/Sem classificação no plano de cuidado: 1/)).toBeTruthy();
  expect(
    screen.getByText('Versão 3 · revisar · Sem aprovação informada nesta versão'),
  ).toBeTruthy();
  expect(screen.getByText('Intervenção · Ajustar apoio')).toBeTruthy();
  expect(screen.getByText('Frequência · Uma vez por semana')).toBeTruthy();
  expect(screen.getByText('Última medida informada na origem · 6')).toBeTruthy();
  expect(screen.getByText('Prazo do resultado · 02/03/2027')).toBeTruthy();
  expect(screen.getByText('Revisão do objetivo · 14/01/2027')).toBeTruthy();
  expect(
    screen.queryByText(/Preparar o lanche|Meta sem plano|Texto fora do plano|Conta privada/),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'PFI · Funcional' }));
  await screen.findByText('Plano funcional individualizado (PFI)');
  expect(screen.getByText('1. Preparar o lanche')).toBeTruthy();
  expect(screen.getByText(/Aprovação registrada nesta versão/)).toBeTruthy();
  expect(screen.queryByText(/Reduzir desconforto|Ajustar apoio|Conta privada/)).toBeNull();
  expect(registrar).not.toHaveBeenCalled();
});

it('não oferece impressão para plano vazio nem aceita cobertura incompleta', async () => {
  const { consultarObjetivos } = montar(async () => campos);
  consultarObjetivos.mockResolvedValueOnce({ itens: [funcional], proximo_cursor: null });
  fireEvent.click(screen.getByRole('button', { name: 'PTI · Terapêutico' }));
  await screen.findByText(/Nenhum objetivo classificado neste plano/);
  expect(screen.queryByText('Exportar o caso e imprimir a síntese')).toBeNull();
  consultarObjetivos.mockResolvedValue({ itens: [terapeutico], proximo_cursor: 'ciclo' });
  fireEvent.click(screen.getByRole('button', { name: 'PTI · Terapêutico' }));
  await screen.findByText(/Não foi possível conferir todas as páginas/);
  expect(screen.queryByText(/Reduzir desconforto/)).toBeNull();
});

it('reconfere o registro da versão e a classificação após a exportação, mesmo com descrição igual', async () => {
  const { consultarObjetivos, registrar } = montar(async () => campos);
  consultarObjetivos.mockResolvedValue({ itens: [terapeutico], proximo_cursor: null });
  fireEvent.click(screen.getByRole('button', { name: 'PTI · Terapêutico' }));
  await screen.findByText('1. Reduzir desconforto');
  consultarObjetivos.mockResolvedValueOnce({
    itens: [{ ...terapeutico, versao: 4 }],
    proximo_cursor: null,
  });
  await autorizarImpressao();
  expect(registrar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'PTI · Terapêutico' }));
  await screen.findByText('1. Reduzir desconforto');
  registrar.mockImplementationOnce(async () => {
    consultarObjetivos.mockResolvedValue({
      itens: [{ ...terapeutico, registro_id: 'registro-substituido' }],
      proximo_cursor: null,
    });
    return { paciente_id: paciente.id, exportacoes: [] };
  });
  await autorizarImpressao();
  expect(registrar).toHaveBeenCalledOnce();
  expect(window.print).not.toHaveBeenCalled();
  expect(screen.queryByText(/Reduzir desconforto/)).toBeNull();
});

it('omite valores de campos inativos e evita escolher uma frequência entre homônimos', async () => {
  const { consultarObjetivos } = montar(async () => [
    ...campos.filter((item) => item.campo_id !== 'acao'),
    { ...campo, campo_id: 'acao', nome: 'Qual intervenção foi combinada?', ativo: false },
    { ...campo, campo_id: 'ritmo-2', nome: 'Com que frequência?' },
  ]);
  consultarObjetivos.mockResolvedValue({ itens: [terapeutico], proximo_cursor: null });
  fireEvent.click(screen.getByRole('button', { name: 'PTI · Terapêutico' }));
  await screen.findByText('Frequência · Conferir no plano');
  expect(screen.getByText('Intervenção · Não informado')).toBeTruthy();
  expect(screen.queryByText(/Uma vez por semana|Ajustar apoio/)).toBeNull();
});

it('recusa cursor repetido ainda que a página seguinte não contenha metas duplicadas', async () => {
  const { consultarObjetivos } = montar(async () => campos);
  consultarObjetivos
    .mockResolvedValueOnce({ itens: [terapeutico], proximo_cursor: 'segunda' })
    .mockResolvedValue({ itens: [funcional], proximo_cursor: 'segunda' });
  fireEvent.click(screen.getByRole('button', { name: 'PTI · Terapêutico' }));
  await screen.findByText(/Não foi possível conferir todas as páginas/);
  expect(consultarObjetivos).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/Reduzir desconforto/)).toBeNull();
});
