// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { PacienteLista, ResumoCarteira } from '../../packages/contracts/src/cadastro.js';
import type { ItemListaCasos } from '../../packages/contracts/src/lista-casos.js';
import {
  restaurarFocoCarteira,
  TelaListaPacientes,
  type PropsDistribuicaoEtapas,
  type PropsListaPacientes,
} from './lista-pacientes.js';

afterEach(cleanup);

const ID_RESPONSAVEL = '33333333-3333-4333-8333-333333333333';
const ANA: PacienteLista = {
  id: '11111111-1111-4111-8111-111111111111',
  nome: 'Ana Fictícia Moreira',
  nome_preferencia: 'Aninha Fictícia',
  situacao: 'ativo',
  responsavel_usuario_id: ID_RESPONSAVEL,
  sinal: { estado: 'atencao_operacional', motivos: ['Revisão atrasada.'] },
};
const BRUNO: PacienteLista = {
  id: '22222222-2222-4222-8222-222222222222',
  nome: 'Bruno Fictício Salles',
  situacao: null,
  responsavel_usuario_id: null,
};

function montar(extra: Partial<PropsListaPacientes> = {}) {
  const props = {
    pacientes: [ANA, BRUNO],
    administrador: true,
    aoAbrir: vi.fn(),
    aoFiltrar: vi.fn(),
    ...extra,
  };
  const montagem = render(<TelaListaPacientes {...props} />);
  return {
    ...montagem,
    props,
    atualizar: (novas: Partial<PropsListaPacientes>) =>
      montagem.rerender(<TelaListaPacientes {...props} {...novas} />),
  };
}

it('mostra a projeção administrativa mesmo sem filtros administrativos e abre a pessoa', () => {
  const { props, container } = montar({
    administrador: false,
    projecaoAdministrativa: true,
    responsaveis: [{ usuario_id: ID_RESPONSAVEL, rotulo: 'Carla Fictícia', ativo: false }],
  });
  const tabela = screen.getByRole('table', { name: 'Casos em acompanhamento' });
  expect(
    within(tabela)
      .getAllByRole('columnheader')
      .map((celula) => celula.textContent),
  ).toEqual(['Caso', 'Situação', 'Motivo de atenção', 'Responsável']);
  const linhas = within(tabela).getAllByRole('row').slice(1);
  expect(linhas.map((linha) => within(linha).getAllByRole('cell').length)).toEqual([4, 4]);
  expect(linhas[0]?.textContent).toContain('Revisão atrasada.');
  expect(linhas[0]?.textContent).toContain('Carla Fictícia');
  expect(linhas[0]?.textContent).toContain('Ativo');
  expect(linhas[1]?.textContent).toContain('Motivo indisponível');
  expect(linhas[1]?.textContent).toContain('Sem responsável indicado');
  expect(linhas[1]?.textContent).toContain('A completar');
  expect(screen.getAllByText(/Não é avaliação clínica/)).toHaveLength(1);
  expect(
    within(tabela).getByRole('button', { name: /Ajuda sobre A completar no caso de Bruno/ }),
  ).toBeTruthy();
  expect(container.querySelector('select[name="responsavel"]')).toBeNull();
  expect(container.querySelector('select[name="situacao"]')).toBeNull();
  fireEvent.click(within(tabela).getByRole('button', { name: /^Abrir ficha de Aninha Fictícia/ }));
  expect(props.aoAbrir).toHaveBeenCalledWith(ANA);
});

it('mantém contexto e comandos restritos fora da composição sem audiência confirmada', () => {
  const { container } = montar({
    administrador: false,
    projecaoAdministrativa: false,
    responsaveis: [{ usuario_id: ID_RESPONSAVEL, rotulo: 'Carla Fictícia', ativo: true }],
  });
  expect(screen.queryByRole('columnheader', { name: 'Situação' })).toBeNull();
  expect(screen.queryByRole('columnheader', { name: 'Responsável' })).toBeNull();
  expect(screen.queryByText('Carla Fictícia')).toBeNull();
  expect(container.querySelector('select[name="responsavel"]')).toBeNull();
  expect(container.querySelector('select[name="situacao"]')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Próximos compromissos' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Novo caso' })).toBeNull();
});

it('distingue responsável sem nome no catálogo de ausência confirmada de atribuição', () => {
  montar({ administrador: false, projecaoAdministrativa: true });
  expect(screen.getByText('Nome indisponível')).toBeTruthy();
  expect(screen.getByText('Sem responsável indicado')).toBeTruthy();
  expect(screen.queryByText(ID_RESPONSAVEL)).toBeNull();
});

it('abre Pendências do caso pelo motivo, restaura o foco e mantém os estados sem ação como texto', async () => {
  const usuario = userEvent.setup();
  const aoAbrirPendencias = vi.fn();
  const { atualizar, container, props } = montar({
    administrador: false,
    aoAbrirPendencias,
    pacientes: [
      ANA,
      {
        ...BRUNO,
        sinal: { estado: 'em_dia', motivos: ['Registros em dia.'] },
      },
    ],
  });
  const pessoa = screen.getByRole('button', { name: /^Abrir ficha de Aninha Fictícia/ });
  const tabela = within(screen.getByRole('table'));
  const ler = tabela.getByRole('button', { name: 'Ler linha de Aninha Fictícia' });
  const motivo = tabela.getByRole('link', { name: /^Abrir pendências de Aninha Fictícia/ });
  expect(motivo.getAttribute('href')).toBe(`#paciente/${ANA.id}/pendencias`);
  expect(within(motivo).getByText('Revisão atrasada.')).toBeTruthy();
  expect(screen.getByText('Registros em dia.')).toBeTruthy();
  expect(tabela.getAllByRole('link')).toEqual([motivo]);
  pessoa.focus();
  await usuario.tab();
  expect(document.activeElement).toBe(ler);
  await usuario.keyboard('{Enter}');
  const painel = tabela.getByRole('dialog', { name: 'Texto completo da linha' });
  expect(document.activeElement).toBe(painel);
  expect(within(painel).getByText(ANA.nome)).toBeTruthy();
  expect(within(painel).getByText('Revisão atrasada.')).toBeTruthy();
  expect(props.aoAbrir).not.toHaveBeenCalled();
  expect(aoAbrirPendencias).not.toHaveBeenCalled();
  await usuario.keyboard('{Escape}');
  expect(tabela.queryByRole('dialog', { name: 'Texto completo da linha' })).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(ler));
  await usuario.tab();
  expect(document.activeElement).toBe(motivo);
  await usuario.keyboard('{Enter}');
  expect(aoAbrirPendencias).toHaveBeenCalledExactlyOnceWith(ANA);
  expect(props.aoAbrir).not.toHaveBeenCalled();
  pessoa.focus();
  expect(restaurarFocoCarteira(container, ANA.id, 'pendencias')).toBe(motivo);
  expect(document.activeElement).toBe(motivo);

  atualizar({ pacientes: [{ ...ANA, sinal: undefined }, BRUNO] });
  expect(screen.queryByRole('link')).toBeNull();
  expect(restaurarFocoCarteira(container, ANA.id, 'pendencias')).toBe(pessoa);
  expect(document.activeElement).toBe(pessoa);
});

it('resume o motivo padrão na linha única e mantém a justificativa inteira na leitura', () => {
  const motivo = 'Nenhum compromisso operacional em atraso.';
  montar({ casosRicos: [{ ...ANA_RICA, sinal: { estado: 'em_dia', motivos: [motivo] } }] });
  const tabela = within(screen.getByRole('table'));
  expect(tabela.getByText('Sem compromissos em atraso')).toBeTruthy();
  expect(tabela.queryByText(motivo)).toBeNull();
  expect(tabela.queryByRole('link')).toBeNull();
  expect(tabela.queryByText('— Dado indisponível')).toBeNull();
  fireEvent.click(tabela.getByRole('button', { name: 'Ler linha de Aninha Fictícia' }));
  expect(within(tabela.getByRole('dialog')).getByText(motivo)).toBeTruthy();
});

it('mostra até três casos de atenção do recorte local e restaura cada atalho de Pendências', async () => {
  const aoAbrirPendencias = vi.fn();
  const { container } = montar({
    aoAbrirPendencias,
    pacientes: [
      ANA,
      ...['Carla', 'Denise', 'Elisa'].map((nome) => ({
        ...ANA,
        id: nome,
        nome,
        nome_preferencia: null,
      })),
      BRUNO,
    ],
  });
  const apoio = within(screen.getByRole('region', { name: 'Casos que exigem atenção' }));
  expect(apoio.getByText('Até 3 casos desta página.')).toBeTruthy();
  expect(apoio.getAllByRole('link')).toHaveLength(3);
  expect(apoio.queryByText('Elisa')).toBeNull();
  expect(apoio.queryByText(/Bruno/)).toBeNull();
  const atalho = apoio.getByRole('link', { name: /Abrir pendências de Aninha/ });
  const motivoTabela = within(screen.getByRole('table')).getByRole('link', {
    name: /Abrir pendências de Aninha/,
  });
  expect(atalho.getAttribute('href')).toBe(motivoTabela.getAttribute('href'));
  expect(within(atalho).getByText('Revisão atrasada.')).toBeTruthy();
  fireEvent.click(atalho);
  expect(aoAbrirPendencias).toHaveBeenCalledExactlyOnceWith(ANA, atalho);
  expect(restaurarFocoCarteira(container, ANA.id, 'atencao')).toBe(atalho);
  expect(document.activeElement).toBe(atalho);
  fireEvent.click(motivoTabela);
  expect(restaurarFocoCarteira(container, ANA.id, 'pendencias')).toBe(motivoTabela);
  expect(document.activeElement).toBe(motivoTabela);

  await userEvent.setup().type(screen.getByRole('searchbox'), 'Elisa');
  expect(apoio.getAllByRole('link')).toEqual([apoio.getByRole('link', { name: /Elisa/ })]);
});

it('busca na página por nome preferido e informa que outras páginas ficam fora do resultado', async () => {
  const usuario = userEvent.setup();
  const { props } = montar();
  const busca = screen.getByRole('searchbox', {
    name: 'Buscar pessoa acompanhada por nome',
  });
  await usuario.type(busca, 'aninha ficticia');
  expect(screen.getByText('1 de 2 nesta página correspondem à busca.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Abrir ficha de Bruno/ })).toBeNull();
  expect(props.aoFiltrar).not.toHaveBeenCalled();

  await usuario.clear(busca);
  await usuario.type(busca, 'inexistente');
  expect(screen.getByText('Nenhuma correspondência nesta página.')).toBeTruthy();
  await usuario.click(screen.getByRole('button', { name: 'Limpar busca' }));
  expect(screen.getByRole('button', { name: /^Abrir ficha de Bruno/ })).toBeTruthy();
});

it('mantém visível o recorte ativo com o painel recolhido e entrega mudanças ao chamador', () => {
  const { container, props } = montar({ filtros: { pendencia: 'abertas' } });
  const resumo = container.querySelector('summary');
  expect(resumo?.textContent).toContain('Com pendência em aberto');

  const revisao = container.querySelector('select[name="revisao"]') as HTMLSelectElement;
  revisao.value = 'vencida';
  fireEvent(revisao, new Event('change'));
  expect(props.aoFiltrar).toHaveBeenCalledWith({ pendencia: 'abertas', revisao: 'vencida' });
  expect(resumo?.textContent).toContain('Revisão do caso vencida');
});

it('restaura busca, filtro, página e foco com contexto autorizado e anuncia uma linha ausente', () => {
  const { atualizar, container } = montar({
    busca: 'aninha',
    filtros: { revisao: 'proxima' },
    paginacao: { pagina: 2, aoAnterior: vi.fn() },
  });
  expect(screen.getByText('Página 2')).toBeTruthy();
  expect(screen.getByRole('searchbox')).toHaveProperty('value', 'aninha');
  expect(container.querySelector('summary')?.textContent).toContain('Revisão do caso próxima');
  expect(restaurarFocoCarteira(container, ANA.id)).toBeTruthy();
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: /Abrir ficha de Aninha/ }),
  );

  atualizar({ pacientes: [BRUNO] });
  expect(restaurarFocoCarteira(container, ANA.id)).toBeUndefined();
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Casos' }));
  expect(screen.getByText('O caso não está mais nesta lista.')).toBeTruthy();
});

it('agenda elegível passa de espera a resultados ordenados e mantém a lista acionável em falha', () => {
  const aoAbrir = vi.fn();
  const { atualizar } = montar({ agenda: { leitura: { estado: 'carregando' }, aoAbrir } });
  const pessoa = screen.getByRole('button', { name: /^Abrir ficha de Aninha Fictícia/ });
  expect(screen.getByText('Carregando compromissos…')).toBeTruthy();

  atualizar({
    agenda: {
      aoAbrir,
      leitura: {
        estado: 'pronta',
        periodo: '1 a 2 de dezembro · São Paulo',
        compromissos: [
          { id: 'horario', titulo: 'Revisão fictícia', inicio: '2026-12-01T13:30:00Z' },
          { id: 'dia', titulo: 'Acompanhamento fictício', inicio: '2026-12-01' },
        ],
      },
    },
  });
  const agenda = screen.getByRole('region', { name: 'Próximos compromissos' });
  expect(within(agenda).getByText('1 a 2 de dezembro · São Paulo')).toBeTruthy();
  expect(
    within(agenda)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual([expect.stringContaining('Dia inteiro'), expect.stringContaining('10:30')]);
  fireEvent.click(within(agenda).getByRole('button', { name: 'Ver agenda' }));
  expect(aoAbrir).toHaveBeenCalled();

  atualizar({ agenda: { leitura: { estado: 'erro' } } });
  expect(within(agenda).getByRole('alert').textContent).toContain('A agenda está indisponível.');
  expect(screen.getByRole('button', { name: /^Abrir ficha de Aninha Fictícia/ })).toBe(pessoa);
});

it('um registro que não pode ser apresentado degrada sozinho', () => {
  const quebrado = {
    ...ANA,
    get nome(): string {
      throw new Error('conteúdo ilegível');
    },
  };
  const aoFalharLinha = vi.fn();
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    montar({ pacientes: [quebrado, BRUNO], aoFalharLinha });
    expect(aoFalharLinha).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Este registro não pôde ser apresentado/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Abrir ficha de Bruno/ })).toBeTruthy();
  } finally {
    consoleError.mockRestore();
  }
});

it('carregamento local não substitui a lista e falha sem dados oferece nova tentativa', () => {
  const aoTentarNovamente = vi.fn();
  const { atualizar } = montar({ carregando: true });
  expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true');
  expect(screen.getByRole('button', { name: /^Abrir ficha de Aninha Fictícia/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Ler linha de Aninha Fictícia' })).toBeTruthy();

  atualizar({
    pacientes: [],
    carregando: false,
    erro: 'A consulta não respondeu a tempo.',
    aoTentarNovamente,
  });
  expect(screen.getByRole('heading', { name: 'Casos' })).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('A consulta não respondeu a tempo.');
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(aoTentarNovamente).toHaveBeenCalled();
});

const DADOS_CARTEIRA: ResumoCarteira = {
  escopo: 'carteira_autorizada',
  total_casos: 28,
  casos_ativos: 0,
  casos_com_pendencia_aberta: 9,
  cadastros_na_semana: 4,
  semana: { inicio: '2026-11-30', fim_exclusivo: '2026-12-07', fuso: 'America/Sao_Paulo' },
  casos_aguardando_retorno: 6,
  distribuicao_por_situacao: [
    { situacao: 'pausado', quantidade: 25 },
    { situacao: 'a_completar', quantidade: 3 },
    { situacao: 'ativo', quantidade: 0 },
  ],
};

it('mantém indicadores e distribuição da carteira quando muda a busca, o filtro ou a página', async () => {
  const { atualizar } = montar({ resumoCarteira: { estado: 'pronto', dados: DADOS_CARTEIRA } });
  const indicadores = within(
    screen.getByRole('region', { name: 'Casos disponíveis para sua conta' }),
  );
  expect(indicadores.getByText('Casos ativos').nextElementSibling?.textContent).toBe('0');
  expect(
    indicadores.getByText('Casos aguardando retorno de encaminhamento').nextElementSibling
      ?.textContent,
  ).toBe('6');
  expect(indicadores.getByText(/30.*nov.*6.*dez.*2026/)).toBeTruthy();
  expect(indicadores.queryByText('Total de casos')).toBeNull();
  const distribuicao = within(screen.getByRole('region', { name: 'Distribuição por situação' }));
  expect(distribuicao.getByText('28')).toBeTruthy();
  expect(distribuicao.getByText('A completar').nextElementSibling?.textContent).toBe('3');
  expect(distribuicao.getByText('Ativo').nextElementSibling?.textContent).toBe('0');

  atualizar({ pacientes: [BRUNO], filtros: { revisao: 'proxima' }, paginacao: { pagina: 2 } });
  await userEvent.setup().type(screen.getByRole('searchbox'), 'Nome inexistente');
  expect(screen.getByText('0 de 1 nesta página correspondem à busca.')).toBeTruthy();
  expect(indicadores.getByText('9')).toBeTruthy();
  expect(distribuicao.getByText('28')).toBeTruthy();
});

it('mantém a lista operável durante a espera e repete somente a fonte do resumo', () => {
  const aoTentarNovamente = vi.fn();
  const { atualizar, props } = montar({ resumoCarteira: { estado: 'carregando' } });
  const pessoa = screen.getByRole('button', { name: /Abrir ficha de Aninha/ });
  expect(screen.getByText('Carregando indicadores da carteira…')).toBeTruthy();
  fireEvent.click(pessoa);
  expect(props.aoAbrir).toHaveBeenCalledExactlyOnceWith(ANA);

  atualizar({ resumoCarteira: { estado: 'erro', aoTentarNovamente } });
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(aoTentarNovamente).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: /Abrir ficha de Aninha/ })).toBe(pessoa);
  expect(props.aoFiltrar).not.toHaveBeenCalled();
});

it('preserva o foco no título após repetir o resumo, inclusive se falhar de novo', async () => {
  const usuario = userEvent.setup();
  const aoTentarNovamente = vi.fn();
  const erro = { estado: 'erro', aoTentarNovamente } as const;
  const carregando = { estado: 'carregando' } as const;
  const pronto = { estado: 'pronto', dados: DADOS_CARTEIRA } as const;
  const { atualizar } = montar({ resumoCarteira: erro });
  const titulo = screen.getByRole('heading', { name: 'Casos disponíveis para sua conta' });
  const tentar = () => screen.getByRole('button', { name: 'Tentar novamente' });

  tentar().focus();
  await usuario.keyboard('{Enter}');
  atualizar({ resumoCarteira: carregando });
  expect(document.activeElement).toBe(titulo);
  atualizar({ resumoCarteira: erro });
  expect(document.activeElement).toBe(titulo);
  await usuario.tab();
  expect(document.activeElement).toBe(tentar());
  await usuario.keyboard('{Enter}');
  atualizar({ resumoCarteira: carregando });
  atualizar({ resumoCarteira: pronto });
  expect(document.activeElement).toBe(titulo);

  atualizar({ resumoCarteira: erro });
  tentar().focus();
  await usuario.keyboard('{Enter}');
  atualizar({ resumoCarteira: carregando });
  const pessoa = screen.getByRole('button', { name: /Abrir ficha de Aninha/ });
  pessoa.focus();
  atualizar({ resumoCarteira: pronto });
  expect(document.activeElement).toBe(pessoa);
  expect(aoTentarNovamente).toHaveBeenCalledTimes(3);
});

it('combina filtros rápidos com os refinamentos e espelha o recorte restaurado', async () => {
  const usuario = userEvent.setup();
  const { atualizar, props } = montar({ filtros: { situacao: 'ativo', revisao: 'proxima' } });
  const rapidos = within(screen.getByRole('group', { name: 'Filtros rápidos' }));
  const pendencias = rapidos.getByRole('button', { name: 'Pendências abertas' });
  const ativos = rapidos.getByRole('button', { name: 'Ativos' });
  const todos = rapidos.getByRole('button', { name: 'Todos' });

  expect(ativos.getAttribute('aria-pressed')).toBe('true');
  expect(todos.getAttribute('aria-pressed')).toBe('false');
  await usuario.click(pendencias);
  expect(props.aoFiltrar).toHaveBeenLastCalledWith({
    situacao: 'ativo',
    revisao: 'proxima',
    pendencia: 'abertas',
  });
  expect(pendencias.getAttribute('aria-pressed')).toBe('true');
  await usuario.click(ativos);
  expect(props.aoFiltrar).toHaveBeenLastCalledWith({ revisao: 'proxima', pendencia: 'abertas' });

  atualizar({ filtros: { revisao: 'vencida' } });
  expect(pendencias.getAttribute('aria-pressed')).toBe('false');
  expect(
    rapidos.getByRole('button', { name: 'Revisão do caso vencida' }).getAttribute('aria-pressed'),
  ).toBe('true');
  await usuario.click(todos);
  expect(props.aoFiltrar).toHaveBeenLastCalledWith({});
  expect(todos.getAttribute('aria-pressed')).toBe('true');
  await usuario.click(todos);
  expect(props.aoFiltrar).toHaveBeenCalledTimes(3);
});

it.each([{ pendencia: 'abertas' }, { revisao: 'vencida' }] as const)(
  'recupera o vazio de %j pelo teclado e preserva busca e refinamentos',
  async (rapido) => {
    const usuario = userEvent.setup();
    const { atualizar, props } = montar({
      pacientes: [],
      filtros: { situacao: 'ativo', ...rapido },
      busca: 'Ana',
    });
    const voltar = screen.getByRole('button', { name: 'Voltar a todos' });
    expect(screen.getByRole('button', { name: 'Limpar busca' })).toBeDefined();
    voltar.focus();
    await usuario.keyboard('{Enter}');
    expect(props.aoFiltrar).toHaveBeenCalledExactlyOnceWith({ situacao: 'ativo' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Todos' }));
    atualizar({ pacientes: [ANA, BRUNO], filtros: { situacao: 'ativo' } });
    expect(screen.queryByRole('button', { name: /Abrir ficha de Bruno/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Abrir ficha de Aninha/ })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Voltar a todos' })).toBeNull();
  },
);

it('preserva a seleção da Home e mantém resultados de apoio fora do seletor', () => {
  const aoVoltar = vi.fn();
  const { props } = montar({
    seletor: { acao: 'registrar evolução', rotuloVoltar: 'Voltar ao Seu dia', aoVoltar },
    administrador: false,
    agenda: { leitura: { estado: 'carregando' } },
    resumoCarteira: { estado: 'pronto', dados: DADOS_CARTEIRA },
    aoAbrirPendencias: vi.fn(),
    aoCadastrar: vi.fn(),
  });
  expect(screen.queryByRole('group', { name: 'Filtros rápidos' })).toBeNull();
  expect(screen.queryByRole('region', { name: 'Próximos compromissos' })).toBeNull();
  expect(screen.queryByRole('region', { name: 'Casos disponíveis para sua conta' })).toBeNull();
  expect(screen.queryByRole('link', { name: /Abrir pendências/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Novo caso' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Registrar evolução de Aninha/ }));
  expect(props.aoAbrir).toHaveBeenCalledExactlyOnceWith(ANA);
  fireEvent.click(screen.getByRole('button', { name: 'Voltar ao Seu dia' }));
  expect(aoVoltar).toHaveBeenCalledTimes(1);
});

it('distingue espera sem resposta, vazio vigente em atualização e erro da lista', () => {
  const { atualizar, container } = montar({
    pacientes: [],
    carregando: true,
    filtros: { revisao: 'proxima' },
  });
  const regiao = () => container.querySelector('.francescato-casos-leitura');
  expect(regiao()?.getAttribute('data-forma')).toBe('vazio');
  expect(screen.queryByText(/Nenhuma pessoa/)).toBeNull();

  atualizar({ carregando: false, atualizando: true });
  expect(regiao()?.getAttribute('data-forma')).toBe('recuo');
  expect(screen.getByText('Nenhum caso nesta página com os filtros aplicados.')).toBeTruthy();
  expect(screen.getByText(/Atualizando casos/)).toBeTruthy();

  atualizar({ carregando: false, erro: 'A consulta falhou.', pacientes: [ANA] });
  expect(screen.getByRole('alert').textContent).toContain('A consulta falhou.');
  expect(screen.queryByRole('button', { name: /^Abrir ficha de Aninha Fictícia/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Ler linha de Aninha Fictícia' })).toBeNull();
  expect(regiao()).toBeNull();
});

it('preserva linha, detalhe e indicação de página durante a releitura vigente', () => {
  const aoAnterior = vi.fn();
  const { atualizar } = montar({
    paginacao: { pagina: 2, aoAnterior },
    resumoCarteira: { estado: 'pronto', dados: DADOS_CARTEIRA },
  });
  const pessoa = screen.getByRole('button', { name: /Abrir ficha de Aninha/ });
  pessoa.focus();
  atualizar({ atualizando: true, atualizandoResumo: true });
  expect(document.activeElement).toBe(pessoa);
  expect(pessoa.closest('[data-forma]')?.getAttribute('data-forma')).toBe('recuo');
  expect(screen.getByText('Página 2')).toBeTruthy();
  expect(screen.getByText(/Atualizando indicadores/)).toBeTruthy();
  expect(screen.getByText('28')).toBeTruthy();
  const anterior = screen.getByRole('button', { name: 'Anterior' });
  expect(anterior.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(anterior);
  expect(aoAnterior).not.toHaveBeenCalled();

  atualizar({ atualizando: false });
  fireEvent.click(anterior);
  expect(aoAnterior).toHaveBeenCalledExactlyOnceWith(expect.anything());
});

it('mantém a página vigente e os atalhos após falha transitória até a nova tentativa', () => {
  const aoTentarNovamente = vi.fn();
  const aoAbrirPendencias = vi.fn();
  const { atualizar, props } = montar({ aoAbrirPendencias, aoTentarNovamente });
  const pessoa = screen.getByRole('button', { name: /Abrir ficha de Aninha/ });
  const emFalha = { paginaConfirmada: true, erro: 'A consulta falhou.' };

  atualizar(emFalha);
  expect(screen.getByRole('alert').textContent).toContain('A consulta falhou.');
  expect(screen.getByRole('button', { name: /Abrir ficha de Aninha/ })).toBe(pessoa);
  fireEvent.click(pessoa);
  expect(props.aoAbrir).toHaveBeenCalledExactlyOnceWith(ANA);
  const apoio = screen.getByRole('region', { name: 'Casos que exigem atenção' });
  fireEvent.click(within(apoio).getByRole('link', { name: /Abrir pendências de Aninha/ }));
  expect(aoAbrirPendencias).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(aoTentarNovamente).toHaveBeenCalledTimes(1);

  atualizar({ ...emFalha, pacientes: [] });
  expect(screen.getByText('Nenhum caso nesta página.')).toBeTruthy();
  expect(screen.getByRole('alert')).toBeTruthy();
});

const ANA_RICA: ItemListaCasos = {
  ...ANA,
  codigo: 'CASO-0001',
  responsavel_nome: 'Carla Fictícia',
  etapa: 'coordenacao',
  proxima_acao: { tipo: 'revisao_objetivo', data: '2026-12-04' },
  ultimo_contato: { tipo: 'turno', em: '2026-12-02T01:30:00Z' },
  prazo: '2026-12-08',
};

it('apresenta os campos ricos projetados, com fonte, datas e ausência conhecidas', () => {
  montar({
    casosRicos: [
      ANA_RICA,
      { ...BRUNO, proxima_acao: null, prazo: null, etapa: null },
      {
        ...ANA,
        id: '33333333-3333-4333-8333-333333333333',
        nome_preferencia: null,
        nome: 'Pessoa com consulta inconclusiva',
        proxima_acao: null,
        proxima_acao_estado: 'indisponivel',
        etapa: 'planejamento',
      },
    ],
  });
  const tabela = within(screen.getByRole('table'));
  const [ana, bruno, inconclusiva] = tabela.getAllByRole('row').slice(1);
  expect(tabela.getAllByRole('columnheader').map((celula) => celula.textContent)).toEqual([
    'Caso',
    'Situação',
    'Motivo de atenção',
    'Responsável',
    'Etapa',
    'Próxima ação',
    'Último registro',
  ]);
  if (!ana) throw new Error('A tabela precisa mostrar o primeiro caso da fixture.');
  const linhaAna = within(ana);
  const celulaSituacao = linhaAna.getByText('Ativo', { exact: true }).closest('td');
  const celulaResponsavel = linhaAna.getByText('Carla Fictícia', { exact: true }).closest('td');
  expect(celulaSituacao).toBe(ana.children[1]);
  expect(celulaResponsavel).toBe(ana.children[3]);
  expect(celulaResponsavel?.textContent).not.toContain('Ativo');
  const proximaAcao = linhaAna.getByText('04/12/2026', { exact: true }).closest('td');
  expect(linhaAna.getByText('08/12/2026', { exact: true }).closest('td')).toBe(proximaAcao);
  expect(proximaAcao?.textContent).toContain('Revisão do objetivo');
  expect(proximaAcao?.querySelector('strong')).toBeNull();
  expect(ana?.textContent).toContain('CASO-0001');
  expect(ana?.textContent).toContain('Carla Fictícia');
  expect(ana?.textContent).toContain('Coordenação');
  expect(ana?.textContent).toContain('Revisão de objetivo04/12/2026');
  expect(ana?.textContent).toContain('Turno01/12/2026');
  expect(ana?.textContent).toContain('08/12/2026');
  expect(bruno?.textContent).toContain('Sem ação prevista');
  expect(bruno?.textContent).toContain('Revisão do objetivoSem data prevista');
  expect(bruno?.textContent).toContain('Sem etapa definida');
  expect(bruno?.textContent).toContain('Último registro—Indisponível');
  expect(tabela.getByText('— Dado indisponível')).toBeTruthy();
  expect(
    tabela.getByText('O último registro considera Diário, turnos e compromissos.'),
  ).toBeTruthy();
  expect(inconclusiva?.textContent).toContain('Próxima açãoNão foi possível confirmar');
  expect(inconclusiva?.textContent).toContain('Planejamento');
  expect(inconclusiva?.textContent).not.toContain('Sem ação prevista');
  expect(tabela.queryByRole('columnheader', { name: /contato|progresso/i })).toBeNull();
});

it('mostra o estado inconclusivo sozinho na lista rica e recolhe a coluna no modo compatível', () => {
  const { atualizar } = montar({
    pacientes: [ANA],
    casosRicos: [{ ...ANA, proxima_acao_estado: 'indisponivel' }],
    projecaoAdministrativa: false,
  });
  expect(screen.getByRole('columnheader', { name: 'Próxima ação' })).toBeTruthy();
  expect(screen.getByText('Não foi possível confirmar')).toBeTruthy();
  expect(screen.queryByRole('columnheader', { name: 'Responsável' })).toBeNull();
  atualizar({ casosRicos: undefined } as Partial<PropsListaPacientes>);
  expect(screen.getByRole('button', { name: /Abrir ficha de Aninha/ })).toBeTruthy();
  expect(screen.queryByRole('columnheader', { name: 'Próxima ação' })).toBeNull();
});

it('omite colunas sem projeção e retira dados ricos ao voltar ao modo compatível', () => {
  const { atualizar } = montar({
    administrador: false,
    projecaoAdministrativa: false,
    casosRicos: [{ ...ANA, codigo: 'CASO-0001', responsavel_nome: 'Carla Fictícia' }],
  });
  expect(screen.getByText('CASO-0001')).toBeTruthy();
  expect(screen.queryByRole('columnheader', { name: 'Responsável' })).toBeNull();
  expect(screen.queryByRole('columnheader', { name: 'Situação' })).toBeNull();
  expect(screen.queryByRole('columnheader', { name: 'Etapa' })).toBeNull();
  expect(screen.queryByText('Carla Fictícia')).toBeNull();
  atualizar({ casosRicos: undefined } as Partial<PropsListaPacientes>);
  expect(screen.queryByText('CASO-0001')).toBeNull();
  expect(screen.getByText('Busca nesta página.')).toBeTruthy();
});

it('separa digitação e termo aplicado e entrega a busca integral por Enter e botão', async () => {
  const usuario = userEvent.setup();
  const aoAplicarBusca = vi.fn();
  const { atualizar, props } = montar({
    casosRicos: [ANA_RICA],
    buscaAplicada: 'termo anterior',
    aoAplicarBusca,
  });
  const busca = screen.getByRole('searchbox', { name: 'Buscar por nome ou código do caso' });
  await usuario.type(busca, '  CASO-0001  ');
  expect(aoAplicarBusca).not.toHaveBeenCalled();
  expect(screen.getByText('1 caso nesta página para “termo anterior”.')).toBeTruthy();
  expect(screen.getByText('Aninha Fictícia')).toBeTruthy();
  await usuario.keyboard('{Enter}');
  expect(aoAplicarBusca).toHaveBeenLastCalledWith('CASO-0001');
  await usuario.click(screen.getByRole('button', { name: 'Buscar', exact: true }));
  expect(aoAplicarBusca).toHaveBeenCalledTimes(2);

  atualizar({ casosRicos: [], buscaAplicada: 'CASO-0001' });
  expect(screen.getByText('Nenhum caso nesta página para a busca aplicada.')).toBeTruthy();
  await usuario.click(screen.getByRole('button', { name: 'Limpar busca' }));
  expect(aoAplicarBusca).toHaveBeenLastCalledWith('');
  expect(props.aoFiltrar).not.toHaveBeenCalled();
});

it('delimita a página vazia de uma busca rica que já retornou pessoas', async () => {
  const usuario = userEvent.setup();
  const aoAnterior = vi.fn();
  const aoProxima = vi.fn();
  const aoAplicarBusca = vi.fn();
  const { atualizar } = montar({
    casosRicos: [ANA_RICA],
    busca: 'Ana',
    buscaAplicada: 'Ana',
    aoAplicarBusca,
    paginacao: { pagina: 1, aoProxima },
  });
  expect(screen.getByRole('button', { name: /Abrir ficha de Aninha/ })).toBeTruthy();
  await usuario.click(screen.getByRole('button', { name: 'Próxima' }));
  expect(aoProxima).toHaveBeenCalledOnce();

  atualizar({ casosRicos: [], paginacao: { pagina: 2, aoAnterior } });
  expect(screen.getByText('Nenhum caso nesta página para a busca aplicada.')).toBeTruthy();
  expect(screen.getByText('Página 2')).toBeTruthy();
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('Ana');
  expect(aoAplicarBusca).not.toHaveBeenCalled();
  await usuario.click(screen.getByRole('button', { name: 'Anterior' }));
  expect(aoAnterior).toHaveBeenCalledOnce();
});

it('envia motivo como estado do sinal junto do recorte rico e conserva a etapa na tabela', () => {
  const aoFiltrarRicos = vi.fn();
  const { container, props } = montar({
    casosRicos: [ANA_RICA],
    filtrosRicos: { pendencia: 'abertas' },
    aoFiltrarRicos,
  });
  const motivo = container.querySelector('select[name="motivo"]') as HTMLSelectElement;
  motivo.value = 'informacao_insuficiente';
  fireEvent(motivo, new Event('change'));
  expect(aoFiltrarRicos).toHaveBeenCalledExactlyOnceWith({
    pendencia: 'abertas',
    motivo: 'informacao_insuficiente',
  });
  expect(props.aoFiltrar).not.toHaveBeenCalled();
  expect(container.querySelector('select[name="etapa"]')).toBeNull();
  expect(screen.getByRole('columnheader', { name: 'Etapa' })).toBeTruthy();
});

const ETAPAS_PRONTAS = {
  estado: 'pronta',
  dados: {
    total: 14,
    sem_etapa: 2,
    etapas: [
      { etapa: 'diagnostico', quantidade: 0 },
      { etapa: 'planejamento', quantidade: 3 },
      { etapa: 'implementacao', quantidade: 5 },
      { etapa: 'coordenacao', quantidade: 0 },
      { etapa: 'monitoramento', quantidade: 4 },
    ],
  },
} satisfies PropsDistribuicaoEtapas;

it('exibe a distribuição por etapa da carteira integral com situação em outro painel', () => {
  const { atualizar } = montar({
    casosRicos: [ANA_RICA],
    resumoCarteira: { estado: 'pronto', dados: DADOS_CARTEIRA },
    distribuicaoEtapas: ETAPAS_PRONTAS,
  });
  const painel = within(screen.getByRole('region', { name: 'Distribuição por etapa' }));
  expect(painel.getByText('14')).toBeTruthy();
  expect(painel.getAllByRole('term').map((termo) => termo.textContent)).toEqual([
    'Diagnóstico',
    'Planejamento',
    'Implementação',
    'Coordenação',
    'Monitoramento',
    'Sem etapa',
  ]);
  expect(painel.getByText('Sem etapa').nextElementSibling?.textContent).toBe('2');
  expect(screen.getByRole('region', { name: 'Distribuição por situação' })).toBeTruthy();

  atualizar({
    filtrosRicos: { motivo: 'atencao_operacional' },
    buscaAplicada: 'CASO-0001',
    casosRicos: [],
  });
  expect(painel.getByText('14')).toBeTruthy();
  atualizar({ distribuicaoEtapas: { estado: 'negada' } });
  expect(screen.queryByRole('region', { name: 'Distribuição por etapa' })).toBeNull();
  expect(screen.getByRole('region', { name: 'Distribuição por situação' })).toBeTruthy();
  atualizar({ projecaoAdministrativa: false });
  expect(screen.queryByRole('region', { name: 'Distribuição por etapa' })).toBeNull();
});

it('oferece nova tentativa de etapas, devolve o foco ao título e anuncia vazio confirmado', async () => {
  const usuario = userEvent.setup();
  const aoTentarNovamente = vi.fn();
  const { atualizar, props } = montar({
    casosRicos: [ANA_RICA],
    distribuicaoEtapas: { estado: 'erro', aoTentarNovamente },
  });
  const painel = within(screen.getByRole('region', { name: 'Distribuição por etapa' }));
  const titulo = painel.getByRole('heading');
  const tentar = painel.getByRole('button', { name: 'Tentar novamente' });
  tentar.focus();
  await usuario.keyboard('{Enter}');
  expect(document.activeElement).toBe(titulo);
  expect(aoTentarNovamente).toHaveBeenCalledTimes(1);
  expect(props.aoFiltrar).not.toHaveBeenCalled();
  atualizar({ distribuicaoEtapas: { estado: 'carregando' } });
  expect(painel.getByText('Carregando a distribuição por etapa…')).toBeTruthy();
  expect(painel.queryByText('Nenhum caso disponível para sua conta.')).toBeNull();
  atualizar({
    distribuicaoEtapas: {
      estado: 'pronta',
      dados: {
        total: 0,
        sem_etapa: 0,
        etapas: ETAPAS_PRONTAS.dados.etapas.map((item) => ({ ...item, quantidade: 0 })),
      },
    },
  });
  expect(document.activeElement).toBe(titulo);
  expect(painel.getByText('Nenhum caso disponível para sua conta.')).toBeTruthy();
});
