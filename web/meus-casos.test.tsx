// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { MeusCasos } from '../packages/contracts/src/meus-casos.js';
import { FalhaApi } from './api.js';
import { PainelMeusCasos } from './meus-casos.js';

afterEach(cleanup);

const caso = (id: string, papel: 'titular' | 'substituto' | 'atuo', nome: string) => ({
  paciente_id: `10000000-0000-4000-8000-00000000000${id}`,
  papel,
  paciente_nome: nome,
  motivos: [],
});

const dados: MeusCasos = {
  motivos_disponiveis: true,
  revisao_disponivel: true,
  casos: [
    {
      ...caso('1', 'titular', 'Clara fictícia'),
      motivos: [{ motivo: 'pendencia_vencida', desde: '2026-11-01' }],
    },
    {
      ...caso('2', 'substituto', 'Davi fictício'),
      proxima_revisao: { data: '2026-12-20', estado: 'em_dia' },
    },
    caso('3', 'atuo', 'Eva fictícia'),
  ],
};

it('mostra só os casos sob responsabilidade, na ordem do servidor; os de atuação ficam na carteira', async () => {
  const aoConfirmar = vi.fn();
  render(
    <PainelMeusCasos
      ler={async () => dados}
      acessoPerdido={vi.fn()}
      sempreVisivel
      aoConfirmar={aoConfirmar}
    />,
  );
  const responsaveis = await screen.findByRole('list', { name: 'Casos que pedem atenção' });
  expect(
    within(responsaveis).getByRole('link', { name: /Abrir ficha de Clara fictícia/ }),
  ).toBeTruthy();
  expect(within(responsaveis).getByText('Abrir pendências')).toBeTruthy();
  expect(within(responsaveis).queryByText('Davi fictício')).toBeNull();
  const resumo = screen.getByText(/Outros casos sob sua responsabilidade/);
  fireEvent.click(resumo);
  const demais = screen.getByRole('list', { name: 'Demais casos sob sua responsabilidade' });
  expect(within(demais).getByText('Substituição temporária')).toBeTruthy();
  expect(within(demais).getByText('Davi fictício')).toBeTruthy();
  // O motivo leva ao ponto do caso que o resolve.
  expect(
    within(responsaveis)
      .getByRole('link', { name: /Pendência vencida/ })
      .getAttribute('href'),
  ).toContain('pendencias');
  expect(
    within(demais)
      .getByRole('link', { name: 'Ajustar intervalo de Davi fictício' })
      .getAttribute('href'),
  ).toBe('#paciente/10000000-0000-4000-8000-000000000002/preferencias');
  // FR-102: o caso de outro responsável não entra em "Meus casos"; fica na carteira.
  expect(screen.queryByText('Eva fictícia')).toBeNull();
  expect(screen.getByText(/também atua em 1 caso de outro responsável/)).toBeTruthy();
  expect(aoConfirmar).toHaveBeenCalledWith(dados);
});

it('some para quem não é responsável por nenhum caso, mas o Case Manager vê o vazio explicado', async () => {
  const soAtua: MeusCasos = { ...dados, casos: [caso('3', 'atuo', 'Eva fictícia')] };
  const { container } = render(
    <PainelMeusCasos ler={async () => soAtua} acessoPerdido={vi.fn()} />,
  );
  await Promise.resolve();
  expect(container.textContent).toBe('');
  cleanup();
  render(<PainelMeusCasos ler={async () => soAtua} acessoPerdido={vi.fn()} sempreVisivel />);
  expect(await screen.findByText(/Nenhum caso sob sua responsabilidade agora/)).toBeTruthy();
});

it('falha comum oferece nova tentativa; perda de sessão vai para a casca', async () => {
  const ler = vi
    .fn()
    .mockRejectedValueOnce(new FalhaApi('servico_indisponivel', 503))
    .mockResolvedValueOnce(dados);
  render(<PainelMeusCasos ler={ler} acessoPerdido={vi.fn()} sempreVisivel />);
  fireEvent.click(await screen.findByRole('button', { name: 'Tentar novamente' }));
  expect(await screen.findByText('Clara fictícia')).toBeTruthy();
  expect(ler).toHaveBeenCalledTimes(2);

  cleanup();
  const acessoPerdido = vi.fn();
  render(
    <PainelMeusCasos
      ler={() => Promise.reject(new FalhaApi('nao_autenticado', 401))}
      acessoPerdido={acessoPerdido}
      sempreVisivel
    />,
  );
  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull();
});

it('sem a regra de atenção não afirma que nenhum caso pede atenção', async () => {
  const semRegra: MeusCasos = {
    motivos_disponiveis: false,
    revisao_disponivel: false,
    casos: [
      {
        paciente_id: '10000000-0000-4000-8000-000000000001',
        papel: 'titular',
        paciente_nome: 'Clara fictícia',
      },
    ],
  };
  render(<PainelMeusCasos ler={async () => semRegra} acessoPerdido={vi.fn()} sempreVisivel />);
  expect(await screen.findByText(/regra de atenção ainda não está disponível/)).toBeTruthy();
  expect(screen.queryByText(/pede atenção agora/)).toBeNull();
});

it('sem função de Case Manager, uma falha antes de confirmar o papel não aparece no Início', async () => {
  const ler = vi.fn().mockRejectedValue(new FalhaApi('servico_indisponivel', 503));
  const { container } = render(<PainelMeusCasos ler={ler} acessoPerdido={vi.fn()} />);
  await vi.waitFor(() => expect(ler).toHaveBeenCalled());
  await Promise.resolve();
  expect(container.textContent).toBe('');
});

it('não apresenta ausência de atenção quando um caso veio sem motivos', async () => {
  const parcial = { ...caso('1', 'titular', 'Ana fictícia'), motivos: undefined };
  render(
    <PainelMeusCasos
      ler={async () => ({ ...dados, casos: [parcial] })}
      acessoPerdido={vi.fn()}
      sempreVisivel
    />,
  );
  expect(await screen.findByText(/regra de atenção ainda não está disponível/)).toBeTruthy();
  expect(screen.queryByText(/pede atenção agora/)).toBeNull();
});

it('mantém o caso visível mesmo sem alerta e não repete o que está fora do resumo', async () => {
  const casos = ['1', '2', '3', '4'].map((id) => caso(id, 'titular', `Paciente ${id}`));
  render(
    <PainelMeusCasos
      ler={async () => ({ ...dados, casos })}
      acessoPerdido={vi.fn()}
      sempreVisivel
    />,
  );
  const lista = await screen.findByRole('list', { name: 'Casos sob sua responsabilidade' });
  expect(within(lista).getByText('Paciente 1')).toBeTruthy();
  expect(within(lista).queryByText('Paciente 4')).toBeNull();
  fireEvent.click(screen.getByText(/Outros casos sob sua responsabilidade/));
  expect(screen.getAllByText('Paciente 1')).toHaveLength(1);
  expect(screen.getByText('Paciente 4')).toBeTruthy();
});

it('reúne os motivos de cada paciente em uma linha e conta somente casos geridos', async () => {
  const casos: MeusCasos['casos'] = [
    {
      ...caso('1', 'titular', 'Caso 1'),
      motivos: [
        { motivo: 'pendencia_vencida', desde: '2026-12-10' },
        { motivo: 'familia_sem_retorno', desde: '2026-12-12' },
      ],
    },
    { ...caso('2', 'substituto', 'Caso 2'), motivos: [{ motivo: 'sem_registro', desde: null }] },
    caso('3', 'titular', 'Caso 3'),
    caso('4', 'titular', 'Caso 4'),
    caso('5', 'titular', 'Caso 5'),
  ];
  render(
    <PainelMeusCasos
      ler={async () => ({ ...dados, casos })}
      acessoPerdido={vi.fn()}
      sempreVisivel
    />,
  );
  const fila = await screen.findByRole('list', { name: 'Casos que pedem atenção' });
  expect(fila.children).toHaveLength(2);
  expect(screen.getByText('2 casos pedem atenção')).toBeTruthy();
  expect(within(fila).getAllByText('Caso 1')).toHaveLength(1);
  const motivos = within(fila).getByRole('list', { name: 'Motivos de atenção de Caso 1' });
  expect(within(motivos).getAllByRole('link')).toHaveLength(2);
  expect(within(motivos).getByText('Responder no Diário')).toBeTruthy();
  expect(screen.getByText('Outros casos sob sua responsabilidade (3)')).toBeTruthy();
});
