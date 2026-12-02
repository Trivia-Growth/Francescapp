// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { PacienteLista } from '../../packages/contracts/src/cadastro.js';
import {
  restaurarFocoCarteira,
  TelaListaPacientes,
  type PropsListaPacientes,
} from './lista-pacientes.js';

afterEach(cleanup);

const ANA: PacienteLista = {
  id: '11111111-1111-4111-8111-111111111111',
  nome: 'Ana Fictícia Moreira',
  nome_preferencia: 'Aninha Fictícia',
  situacao: 'ativo',
  sinal: { estado: 'atencao_operacional', motivos: ['Revisão atrasada.'] },
};
const BRUNO: PacienteLista = {
  id: '22222222-2222-4222-8222-222222222222',
  nome: 'Bruno Fictício Salles',
  situacao: null,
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

it('alinha pessoas e motivos e abre a ficha com a identidade retornada', () => {
  const { props } = montar();
  const tabela = screen.getByRole('table', { name: 'Pessoas em acompanhamento' });
  expect(
    within(tabela)
      .getAllByRole('columnheader')
      .map((celula) => celula.textContent),
  ).toEqual(['Pessoa acompanhada', 'Motivo de atenção']);
  const linhas = within(tabela).getAllByRole('row').slice(1);
  expect(linhas.map((linha) => within(linha).getAllByRole('cell').length)).toEqual([2, 2]);
  expect(linhas[0]?.textContent).toContain('Revisão atrasada.');
  expect(linhas[1]?.textContent).toContain('Motivo indisponível');
  expect(linhas[1]?.textContent).toContain('Situação: A completar');
  fireEvent.click(within(tabela).getByRole('button', { name: 'Abrir ficha de Aninha Fictícia' }));
  expect(props.aoAbrir).toHaveBeenCalledWith(ANA);
});

it('mantém contexto e comandos restritos fora da composição sem audiência confirmada', () => {
  const { container } = montar({ administrador: false });
  expect(screen.queryByText('Situação: Ativo')).toBeNull();
  expect(container.querySelector('select[name="responsavel"]')).toBeNull();
  expect(container.querySelector('select[name="situacao"]')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Próximos compromissos' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Novo caso' })).toBeNull();
});

it('busca na página por nome preferido e informa que outras páginas ficam fora do resultado', async () => {
  const usuario = userEvent.setup();
  const { props } = montar();
  const busca = screen.getByRole('searchbox', {
    name: 'Buscar paciente por nome ou nome preferido',
  });
  await usuario.type(busca, 'aninha ficticia');
  expect(screen.getByText('1 de 2 nesta página correspondem à busca.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Bruno/ })).toBeNull();
  expect(props.aoFiltrar).not.toHaveBeenCalled();

  await usuario.clear(busca);
  await usuario.type(busca, 'inexistente');
  expect(screen.getByText('Nenhuma correspondência nesta página.')).toBeTruthy();
  await usuario.click(screen.getByRole('button', { name: 'Limpar busca' }));
  expect(screen.getByRole('button', { name: /Bruno/ })).toBeTruthy();
});

it('mantém visível o recorte ativo com o painel recolhido e entrega mudanças ao chamador', () => {
  const { container, props } = montar({ filtros: { pendencia: 'abertas' } });
  const resumo = container.querySelector('summary');
  expect(resumo?.textContent).toContain('Com pendência em aberto');

  const revisao = container.querySelector('select[name="revisao"]') as HTMLSelectElement;
  revisao.value = 'vencida';
  fireEvent(revisao, new Event('change'));
  expect(props.aoFiltrar).toHaveBeenCalledWith({ pendencia: 'abertas', revisao: 'vencida' });
  expect(resumo?.textContent).toContain('Revisão vencida');
});

it('restaura busca, filtro, página e foco com contexto autorizado e anuncia uma linha ausente', () => {
  const { atualizar, container } = montar({
    busca: 'aninha',
    filtros: { revisao: 'proxima' },
    paginacao: { pagina: 2, aoAnterior: vi.fn() },
  });
  expect(screen.getByText('Página 2')).toBeTruthy();
  expect(screen.getByRole('searchbox')).toHaveProperty('value', 'aninha');
  expect(container.querySelector('summary')?.textContent).toContain('Revisão próxima');
  expect(restaurarFocoCarteira(container, ANA.id)).toBe(true);
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: /Abrir ficha de Aninha/ }),
  );

  atualizar({ pacientes: [BRUNO] });
  expect(restaurarFocoCarteira(container, ANA.id)).toBe(false);
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Casos' }));
  expect(screen.getByText('O caso não está mais nesta lista.')).toBeTruthy();
});

it('agenda elegível passa de espera a resultados ordenados e mantém a lista acionável em falha', () => {
  const aoAbrir = vi.fn();
  const { atualizar } = montar({ agenda: { leitura: { estado: 'carregando' }, aoAbrir } });
  const pessoa = screen.getByRole('button', { name: 'Abrir ficha de Aninha Fictícia' });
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
  expect(screen.getByRole('button', { name: 'Abrir ficha de Aninha Fictícia' })).toBe(pessoa);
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
    expect(screen.getByRole('button', { name: /Bruno/ })).toBeTruthy();
  } finally {
    consoleError.mockRestore();
  }
});

it('carregamento local não substitui a lista e falha sem dados oferece nova tentativa', () => {
  const aoTentarNovamente = vi.fn();
  const { atualizar } = montar({ carregando: true });
  expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true');
  expect(screen.getByRole('button', { name: /Aninha/ })).toBeTruthy();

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
