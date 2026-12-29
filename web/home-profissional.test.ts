// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement, type ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { FiltrosCarteira, PacienteLista } from '../packages/contracts/src/cadastro';
import { avisoSinalOperacional } from '../packages/contracts/src/pendencia';
import { FalhaApi } from './api';
import { type PaginaCarteira, TelaHomeProfissional } from './home-profissional';

afterEach(cleanup);

function montar(
  listar: ComponentProps<typeof TelaHomeProfissional>['servico']['listar'],
  props: Partial<ComponentProps<typeof TelaHomeProfissional>> = {},
) {
  return render(
    createElement(TelaHomeProfissional, { servico: { listar }, acessoPerdido: vi.fn(), ...props }),
  );
}

const caso: PacienteLista = {
  id: '40000000-0000-4000-8000-000000000001',
  nome: 'Lia Fictícia Cedro',
  versao: 1,
  nome_preferencia: 'Lia',
  sinal: { estado: 'atencao_operacional', motivos: ['Revisão acordada em atraso.'] },
};
const pagina = (itens: PacienteLista[], proximo_cursor: string | null = null): PaginaCarteira => ({
  itens,
  proximo_cursor,
});
const fila = () => within(screen.getByRole('region', { name: 'Casos que precisam de atenção' }));
const casos = () => within(screen.getByRole('region', { name: 'Casos' }));

const servico =
  (pendencias: () => Promise<PaginaCarteira>, pessoas: () => Promise<PaginaCarteira>) =>
  (filtros?: FiltrosCarteira) =>
    filtros?.pendencia === 'abertas' ? pendencias() : pessoas();

it('torna a fila acionável enquanto o resumo e a agenda continuam carregando', async () => {
  const listar = vi.fn(
    servico(
      async () => pagina([caso], 'cursor-ficticio'),
      () => new Promise<PaginaCarteira>(() => {}),
    ),
  );
  montar(listar, {
    agenda: { leitura: { estado: 'carregando' } },
    nome: 'Aline Fictícia',
    resumoCarteira: { estado: 'carregando' },
  });

  expect(screen.getByRole('heading', { name: 'Olá, Aline Fictícia!' })).toBeTruthy();
  const link = await fila().findByRole('link', { name: /Lia/ });
  expect(link.getAttribute('href')).toBe(`#paciente/${caso.id}/pendencias`);
  expect(link.textContent).toContain('Revisão acordada em atraso.');
  expect(screen.getByText(avisoSinalOperacional)).toBeTruthy();
  expect(screen.getByText('Primeira página da fila de pendências abertas.')).toBeTruthy();
  expect(screen.getByText('Carregando compromissos…')).toBeTruthy();
  expect(screen.getByText('Carregando indicadores da carteira…')).toBeTruthy();
  expect(listar.mock.calls).toEqual([[{ pendencia: 'abertas' }], [undefined]]);
});

it('confirma zero de pendências sem deduzir agenda nem descartar a fila sem periodicidade', async () => {
  const semAcordo: PacienteLista = {
    ...caso,
    sinal: { estado: 'informacao_insuficiente', motivos: ['Periodicidade ainda não acordada.'] },
  };
  montar(
    servico(
      async () => pagina([]),
      async () => pagina([semAcordo]),
    ),
  );

  expect(screen.getByRole('heading', { name: 'Que bom ver você!' })).toBeTruthy();
  expect(
    await screen.findByText('Nenhum caso com pendência aberta na página consultada.'),
  ).toBeTruthy();
  const bloco = await screen.findByRole('region', { name: 'Frequência de atualização a combinar' });
  expect(within(bloco).getByText('Combinar frequência de atualização')).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Próximos compromissos' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Novo caso|Abrir agenda/ })).toBeNull();
});

it('repete apenas a página geral de casos se ela falhar', async () => {
  const pessoas = vi
    .fn()
    .mockRejectedValueOnce(new Error('rede'))
    .mockResolvedValueOnce(pagina([caso]));
  const pendencias = vi.fn(async () => pagina([caso]));
  montar(servico(pendencias, pessoas));

  expect(await screen.findByRole('alert')).toBeTruthy();
  const link = fila().getByRole('link', { name: /Lia/ });
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(casos().getByRole('heading')).toBe(document.activeElement);
  expect(fila().getByRole('link', { name: /Lia/ })).toBe(link);
  expect(pendencias).toHaveBeenCalledTimes(1);
  expect(pessoas).toHaveBeenCalledTimes(2);
});

it('retira a fila publicada se a segunda leitura negar acesso', async () => {
  let negar!: (erro: unknown) => void;
  const resumo = new Promise<PaginaCarteira>((_resolver, rejeitar) => {
    negar = rejeitar;
  });
  const acessoPerdido = vi.fn();
  const { container } = montar(
    servico(
      async () => pagina([caso]),
      () => resumo,
    ),
    { acessoPerdido },
  );
  expect(await fila().findByRole('link', { name: /Lia/ })).toBeTruthy();

  const erro = new FalhaApi('nao_autenticado', 401);
  await act(async () => negar(erro));
  expect(acessoPerdido).toHaveBeenCalledWith(erro);
  expect(container.childElementCount).toBe(0);
});

it('reutiliza a fila autorizada antes da página sem filtros', () => {
  const listar = vi.fn(() => new Promise<PaginaCarteira>(() => {}));
  montar(listar, {
    servico: {
      listar,
      retida: (filtros) => (filtros?.pendencia === 'abertas' ? pagina([caso]) : undefined),
    },
  });

  expect(fila().getByRole('link', { name: /Lia/ })).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Destaques' })).toBeNull();
  expect(listar).toHaveBeenCalledTimes(2);
});

it('usa indicadores agregados no topo em vez de contar as páginas', async () => {
  montar(async () => pagina([caso]), {
    resumoCarteira: {
      estado: 'pronto',
      dados: {
        escopo: 'carteira_autorizada',
        total_casos: 32,
        casos_ativos: null,
        casos_com_pendencia_aberta: 9,
        cadastros_na_semana: 0,
        semana: { inicio: '2026-12-28', fim_exclusivo: '2027-01-04', fuso: 'America/Sao_Paulo' },
        casos_aguardando_retorno: null,
        distribuicao_por_situacao: null,
      },
    },
  });
  expect(await fila().findByRole('link', { name: /Lia/ })).toBeTruthy();
  const resumo = within(screen.getByRole('region', { name: 'Casos disponíveis para sua conta' }));
  const contagem = (rotulo: string) => resumo.getByText(rotulo).nextElementSibling?.textContent;
  expect(contagem('Total de casos')).toBe('32');
  expect(contagem('Casos com pendência aberta')).toBe('9');
  expect(contagem('Cadastros na semana')).toMatch(/^0.*28.*dez.*2026.*3.*jan.*2027/);
  expect(resumo.queryByText(/aguardando retorno/)).toBeNull();
});

it('ignora uma negativa recebida depois da desmontagem', async () => {
  let negar!: (erro: unknown) => void;
  const pendencias = new Promise<PaginaCarteira>((_resolver, rejeitar) => {
    negar = rejeitar;
  });
  const acessoPerdido = vi.fn();
  const { unmount } = montar(
    servico(
      () => pendencias,
      async () => pagina([]),
    ),
    { acessoPerdido },
  );

  unmount();
  await act(async () => negar(new FalhaApi('nao_autenticado', 401)));
  expect(acessoPerdido).not.toHaveBeenCalled();
});

it('exibe pessoas e andamento da página geral na ordem recebida, com situação somente quando projetada', async () => {
  const outro = {
    ...caso,
    id: '40000000-0000-4000-8000-000000000002',
    nome_preferencia: 'Beto',
    situacao: null,
  };
  const listar = vi.fn(
    servico(
      async () => pagina([]),
      async () => pagina([caso, outro], 'cursor-ficticio'),
    ),
  );
  montar(listar);

  const tabela = await casos().findByRole('table');
  expect(casos().getByText('Primeira página de casos.')).toBeTruthy();
  const [, lia, beto] = within(tabela).getAllByRole('row');
  expect(within(lia).getByRole('link').getAttribute('href')).toBe(`#paciente/${caso.id}/visao`);
  expect(within(lia).queryByText(/Situação/)).toBeNull();
  expect(within(lia).getByText('Atenção operacional')).toBeTruthy();
  expect(within(beto).getByText('Situação: A completar')).toBeTruthy();
  expect(listar).toHaveBeenCalledTimes(2);
});

it('liga só os comandos próprios do Seu dia, sem atalhos "Escolher caso para…"', async () => {
  const agendar = vi.fn();
  const pendencias = vi.fn();
  const funcionamento = vi.fn();
  montar(async () => pagina([]), {
    aoAgendarCompromisso: agendar,
    aoVerPendencias: pendencias,
    aoAbrirComoFunciona: funcionamento,
  });
  await casos().findByText('Nenhum caso disponível.');

  const acoes = [
    [/Verificar disponibilidade para agendar/, agendar],
    [/Ver fila completa/, pendencias],
    [/Como funciona/, funcionamento],
  ] as const;
  for (const [name, comando] of acoes) {
    fireEvent.click(screen.getByRole('button', { name }));
    expect(comando).toHaveBeenCalledTimes(1);
  }
  // Jornadas, fatia 1: as Ações rápidas repetiam a lateral e levavam à mesma lista de pessoas.
  expect(screen.queryByRole('region', { name: 'Ações rápidas' })).toBeNull();
  expect(
    screen.queryByRole('button', {
      name: /Novo caso|Abrir meu turno|Abrir Diário|Registrar evolução|Anexar documento|Consultar documentos|Ver rede de um caso|^Ver pendências$/,
    }),
  ).toBeNull();
});

it('ordena a prévia da agenda incluindo dia inteiro e encaminha ao período completo', async () => {
  const aoAbrir = vi.fn();
  montar(async () => pagina([]), {
    agenda: {
      aoAbrir,
      leitura: {
        estado: 'pronta',
        periodo: 'Hoje, horário de São Paulo',
        compromissos: [
          { id: '5', inicio: '2026-12-02T21:00:00Z', titulo: 'Compromisso da tarde' },
          { id: '2', inicio: '2026-12-02T12:00:00Z', titulo: 'Compromisso às nove' },
          { id: '1', inicio: '2026-12-02', titulo: 'Compromisso de dia inteiro' },
          { id: '4', inicio: '2026-12-02T17:00:00Z', titulo: 'Compromisso às quatorze' },
          { id: '3', inicio: '2026-12-02T13:00:00Z', titulo: 'Compromisso às dez' },
        ],
      },
    },
  });
  await casos().findByText('Nenhum caso disponível.');
  const agenda = within(screen.getByRole('region', { name: 'Próximos compromissos' }));
  const itens = agenda.getAllByRole('listitem').map((item) => item.textContent);
  expect(itens).toEqual([
    expect.stringContaining('Dia inteiroCompromisso de dia inteiro'),
    expect.stringContaining('09:00Compromisso às nove'),
    expect.stringContaining('10:00Compromisso às dez'),
    expect.stringContaining('14:00Compromisso às quatorze'),
  ]);
  expect(agenda.getByText('Exibindo 4 de 5 compromissos do período.')).toBeTruthy();
  fireEvent.click(agenda.getByRole('button', { name: 'Ver agenda' }));
  expect(aoAbrir).toHaveBeenCalledTimes(1);
});

it('oferece a conexão quando a agenda ainda não está configurada', () => {
  const aoConectar = vi.fn();
  montar(() => new Promise<PaginaCarteira>(() => {}), {
    agenda: { leitura: { estado: 'sem-conexao', aoConectar } },
  });
  const agenda = within(screen.getByRole('region', { name: 'Próximos compromissos' }));
  expect(agenda.getByText(/Agenda ainda não configurada/)).toBeTruthy();
  expect(agenda.queryByRole('alert')).toBeNull();
  fireEvent.click(agenda.getByRole('button', { name: 'Conectar agenda' }));
  expect(aoConectar).toHaveBeenCalledOnce();
});

it('prioriza a fila do Case Manager e permite consultar a carteira sem repetir a lista na abertura', async () => {
  montar(async () => pagina([caso]), {
    caseManager: true,
    meusCasos: createElement('h2', null, 'Meus casos'),
    minhasTarefas: createElement('h3', null, 'Minhas tarefas'),
  });
  const resumo = await screen.findByText('Consultar casos da carteira');
  expect(
    screen
      .getByRole('heading', { name: 'Minhas tarefas' })
      .compareDocumentPosition(screen.getByRole('heading', { name: 'Meus casos' })) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    screen
      .getByRole('heading', { name: 'Meus casos' })
      .compareDocumentPosition(screen.getByRole('region', { name: 'Pendências abertas' })) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.queryByRole('link', { name: /Abrir casos/ })).toBeNull();
  expect(resumo.closest('details')?.open).toBe(false);
  fireEvent.click(resumo);
  expect(casos().getByRole('table')).toBeTruthy();
});
