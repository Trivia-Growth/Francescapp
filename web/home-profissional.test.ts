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
  nome_preferencia: 'Lia',
  sinal: { estado: 'atencao_operacional', motivos: ['Revisão acordada em atraso.'] },
};
const pagina = (itens: PacienteLista[], proximo_cursor: string | null = null): PaginaCarteira => ({
  itens,
  proximo_cursor,
});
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
  const link = await screen.findByRole('link', { name: /Lia/ });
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
  expect(screen.queryByRole('region', { name: 'Destaques' })).toBeNull();
  const bloco = await screen.findByRole('region', { name: 'Esperando combinar' });
  expect(within(bloco).getByText('Periodicidade ainda não acordada.')).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Próximos compromissos' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Novo caso|Abrir agenda/ })).toBeNull();
});

it('repete apenas a página que alimenta Esperando combinar se ela falhar', async () => {
  const pessoas = vi
    .fn()
    .mockRejectedValueOnce(new Error('rede'))
    .mockResolvedValueOnce(pagina([caso]));
  const pendencias = vi.fn(async () => pagina([caso]));
  montar(servico(pendencias, pessoas));

  expect(await screen.findByRole('alert')).toBeTruthy();
  const link = screen.getByRole('link', { name: /Lia/ });
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(screen.getByRole('link', { name: /Lia/ })).toBe(link);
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
  expect(await screen.findByRole('link', { name: /Lia/ })).toBeTruthy();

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

  expect(screen.getByRole('link', { name: /Lia/ })).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Destaques' })).toBeNull();
  expect(listar).toHaveBeenCalledTimes(2);
});

it('usa os destaques agregados no lugar das contagens das páginas', async () => {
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
  expect(await screen.findByRole('link', { name: /Lia/ })).toBeTruthy();
  const destaques = within(screen.getByRole('region', { name: 'Destaques' }));
  expect(destaques.getByText('Carteira autorizada')).toBeTruthy();
  const contagem = (rotulo: string) => destaques.getByText(rotulo).nextElementSibling?.textContent;
  expect(contagem('Total de casos na carteira')).toBe('32');
  expect(contagem('Casos com pendência aberta')).toBe('9');
  expect(contagem('Cadastros na semana')).toMatch(/^0.*28.*dez.*2026.*3.*jan.*2027/);
  expect(destaques.queryByText(/aguardando retorno/)).toBeNull();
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
