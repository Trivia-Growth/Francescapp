// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type {
  AtencaoOperacao,
  IndicadoresOperacao,
} from '../packages/contracts/src/central-operacao.js';
import { FalhaApi } from './api.js';
import { tomarAjustePedido } from './foco-ajuste.js';
import {
  type ServicoCentral,
  TelaCentralAdministradora,
  tempoDesde,
} from './central-administradora.js';

// J3 (FR-101): cada bloco tem carregamento, vazio e erro próprios; cada motivo abre a seção
// que o resolve; nenhum valor financeiro aparece.
const caso = '40000000-0000-4000-8000-000000000031';
const atencao: AtencaoOperacao = {
  dias_sem_registro: 7,
  total: 1,
  proximo_cursor: null,
  casos: [
    {
      paciente_id: caso,
      paciente_nome: 'Maria Fictícia',
      motivos: [
        { motivo: 'familia_sem_retorno', desde: '2026-12-02' },
        { motivo: 'pendencia_vencida', desde: '2026-11-30' },
        { motivo: 'plano_vencido', desde: '2026-11-30' },
        { motivo: 'sem_registro', desde: null },
      ],
    },
  ],
};
const indicadores: IndicadoresOperacao = {
  data: '2026-12-04',
  casos: { total: 4, por_situacao: { ativo: 3 }, sem_situacao: 1, por_etapa: null },
  turnos: { previstos_hoje: 2, em_andamento: 1, encerrados_hoje: 0, nao_encerrados: 1 },
  familia: {
    aguardando: 2,
    mais_antigo: '2026-12-01',
    respondidos_30d: 3,
    mediana_dias_30d: 1.5,
  },
  carteira: {
    casos_sem_responsavel: 1,
    sem_responsavel_em_atencao: 1,
    responsaveis: [
      {
        responsavel_id: '10000000-0000-4000-8000-000000000004',
        nome: 'Bea Coordenação',
        casos: 3,
        em_atencao: 2,
        com_pendencia_vencida: 1,
      },
    ],
  },
};

afterEach(cleanup);

function montar(central: ServicoCentral, acessoPerdido = vi.fn()) {
  render(createElement(TelaCentralAdministradora, { central, acessoPerdido, nome: 'Edilaine' }));
  return acessoPerdido;
}

it('lista os casos com cada motivo levando à seção da ficha que o resolve', async () => {
  montar({ atencao: async () => atencao, indicadores: async () => indicadores });
  const lista = await screen.findByRole('list', { name: 'Motivos de atenção de Maria Fictícia' });
  const links = ['Responder no Diário', 'Abrir pendências', 'Revisar plano', 'Ver registros'].map(
    (acao) => within(lista).getByRole('link', { name: new RegExp(`${acao} · Maria Fictícia`) }),
  );
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    `#paciente/${caso}/diario`,
    `#paciente/${caso}/pendencias`,
    `#paciente/${caso}/plano`,
    `#paciente/${caso}/diario`,
  ]);
  expect(await screen.findByText('Turnos não encerrados')).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/R\$|recebid|repasse|despesa/i);
});

it('a falha dos indicadores não apaga os casos em atenção e oferece nova tentativa', async () => {
  const lerIndicadores = vi
    .fn<ServicoCentral['indicadores']>()
    .mockRejectedValueOnce(new FalhaApi('servico_indisponivel', 503))
    .mockResolvedValueOnce(indicadores);
  montar({ atencao: async () => atencao, indicadores: lerIndicadores });
  expect(await screen.findByText('Os indicadores de operação estão indisponíveis.')).toBeTruthy();
  expect(screen.getByText('Maria Fictícia')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(await screen.findByText('Casos cadastrados')).toBeTruthy();
  expect(screen.getByText('Maria Fictícia')).toBeTruthy();
});

it('sem casos em atenção mostra o vazio, e sessão perdida descarta a tela', async () => {
  montar({
    atencao: async () => ({ ...atencao, total: 0, casos: [] }),
    indicadores: async () => indicadores,
  });
  expect(await screen.findByText('Nenhum caso pede atenção agora.')).toBeTruthy();
  cleanup();
  const perdido = montar({
    atencao: async () => {
      throw new FalhaApi('nao_autenticado', 401);
    },
    indicadores: () => new Promise(() => {}),
  });
  await vi.waitFor(() => expect(perdido).toHaveBeenCalledTimes(1));
  expect(screen.queryByText('Pedem atenção')).toBeNull();
});

it('carga por Case Manager abre a carteira do responsável e o retorno à família aparece', async () => {
  const aoAbrir = vi.fn();
  render(
    createElement(TelaCentralAdministradora, {
      central: { atencao: async () => atencao, indicadores: async () => indicadores },
      acessoPerdido: vi.fn(),
      aoAbrirCarteiraResponsavel: aoAbrir,
    }),
  );
  fireEvent.click(await screen.findByRole('button', { name: /Bea Coordenação/ }));
  expect(aoAbrir).toHaveBeenCalledWith('10000000-0000-4000-8000-000000000004');
  expect(screen.getByText('Aguardando retorno')).toBeTruthy();
  expect(screen.getByText(/Retorno mediano em 30 dias: 1,5 dias/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Sem responsável/ }));
  expect(aoAbrir).toHaveBeenLastCalledWith('nenhum');
});

it('tempo desde usa a data civil e trata registro inexistente', () => {
  expect(tempoDesde('2026-11-26', '2026-12-04')).toBe('há 8 dias');
  expect(tempoDesde('2026-12-03', '2026-12-04')).toBe('há 1 dia');
  expect(tempoDesde(null, '2026-12-04')).toBe('sem registro anterior');
});

// Caderno v2, ADM-04: "há mais de 1 dias" e "Ajustar regra" que abria o topo da Configuração.
it('regra de 1 dia no singular; "Ajustar regra" pede o ajuste da regra de atenção', async () => {
  montar({
    atencao: vi.fn(async () => ({ ...atencao, dias_sem_registro: 1 })),
    indicadores: vi.fn(async () => indicadores),
  } as unknown as ServicoCentral);
  expect(await screen.findByText(/há mais de\s+1 dia\.$/)).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: /Ajustar regra/ }));
  expect(tomarAjustePedido()).toBe('ffcm.atencao.dias_sem_registro');
  expect(tomarAjustePedido()).toBeNull();
});

it('oferece Registrar atendimento na Central somente quando recebe o registro', async () => {
  const central = { atencao: async () => atencao, indicadores: async () => indicadores };
  const { rerender } = render(
    createElement(TelaCentralAdministradora, { central, acessoPerdido: vi.fn() }),
  );
  await screen.findByRole('list', { name: 'Motivos de atenção de Maria Fictícia' });
  expect(screen.queryByRole('heading', { name: /Registrar atendimento/ })).toBeNull();
  rerender(
    createElement(TelaCentralAdministradora, {
      central,
      acessoPerdido: vi.fn(),
      registro: {
        identidadeAtual: () => null,
        listarCasos: async () => ({ itens: [], proximo_cursor: null }),
        acessoPerdido: vi.fn(),
        aoCompleto: async () => undefined,
        aoRegistrar: vi.fn(),
      },
    }),
  );
  expect(await screen.findByRole('heading', { name: /Registrar atendimento/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /Registrar atendimento/ })).toBeTruthy();
});
