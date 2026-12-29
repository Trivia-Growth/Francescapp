// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { TelaFinanceiro } from './financeiro';
import { FalhaApi } from './api';
import { esquecerRetomada } from './retomada-administracao';
import type { ExtratoReceita } from '../packages/contracts/src/financeiro-receita.ts';
import type {
  ServicoFinanceiro,
  ServicoNotasFiscais,
  ServicoReceita,
} from './servico-financeiro-http';

/** FR-126: roteiro "Fechar o mês" na tela, com serviço dublê. Dados fictícios. */
const gabriel = '20000000-0000-4000-8000-000000000002';
const marina = '20000000-0000-4000-8000-000000000003';
const ana = '10000000-0000-4000-8000-000000000002';
const bia = '10000000-0000-4000-8000-000000000001';
const contrato = '40000000-0000-4000-8000-000000000004';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-07T12:00:00Z'));
  window.history.replaceState(null, '', '#administracao/financeiro/fechar-mes');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  esquecerRetomada();
  window.location.hash = '';
});

function servicoCom(
  sobrepor: Partial<ServicoFinanceiro> = {},
  receita: Partial<ServicoReceita> = {},
) {
  let lancada = false;
  const extrato = vi.fn(
    async (competencia: string): Promise<ExtratoReceita> => ({
      competencia,
      casos: [
        {
          paciente_id: gabriel,
          contrato: {
            contrato_id: contrato,
            valor_mensal_centavos: 300000,
            valor_turno_avulso_centavos: 25000,
            dia_vencimento: 10,
          },
          mensalidade_lancada: lancada,
          cobrado_centavos: lancada ? 300000 : 0,
          recebido_centavos: 0,
          turnos_sem_cobranca: 0,
        },
        {
          paciente_id: marina,
          contrato: null,
          mensalidade_lancada: false,
          cobrado_centavos: 45000,
          recebido_centavos: 20000,
          turnos_sem_cobranca: 1,
        },
      ],
    }),
  );
  const notas: ServicoNotasFiscais = {
    listar: vi.fn(async () => []),
    registrar: vi.fn(),
    baixar: vi.fn(),
  };
  const servico = {
    identidade: { usuario_id: bia, session_id: '50000000-0000-4000-8000-000000000005' },
    consultarAudiencia: vi.fn(async () => true),
    consultarCatalogo: vi.fn(async () => ({
      equipe: [
        { usuario_id: bia, nome: 'Bia Fictícia', perfil: 'financeiro', ativo: true },
        { usuario_id: ana, nome: 'Ana Fictícia', perfil: 'profissional', ativo: true },
      ],
      casos: [
        { paciente_id: gabriel, nome: 'Gabriel Fictício' },
        { paciente_id: marina, nome: 'Marina Fictícia' },
      ],
    })),
    listarValores: vi.fn(async () => []),
    listarDespesas: vi.fn(async (paciente: string) =>
      paciente === gabriel
        ? [
            {
              despesa_id: 'd1000000-0000-4000-8000-000000000001',
              paciente_id: gabriel,
              descricao: 'Fralda fictícia',
              valor_centavos: 12000,
              data: '2026-11-15',
              responsavel_usuario_id: bia,
              autorizacao: 'Autorizada pela família',
              autor_usuario_id: bia,
              registrado_em: '2026-11-15T10:00:00Z',
              versao: 1,
              retificacao_de_versao: null,
              motivo_retificacao: null,
              tem_comprovante: true,
            },
          ]
        : [],
    ),
    consultarApuracao: vi.fn(async (entrada) => ({
      origem: 'consulta_aberta' as const,
      consultado_em: '2026-12-07T12:00:00Z',
      profissional_usuario_id: entrada.profissional_usuario_id,
      periodo_inicio: entrada.periodo_inicio,
      periodo_fim: entrada.periodo_fim,
      linhas: [
        {
          situacao: 'apurada' as const,
          turno_id: 't1000000-0000-4000-8000-000000000001',
          profissional_usuario_id: entrada.profissional_usuario_id,
          data: '2026-11-10T12:00:00Z',
          valor_centavos: 28000,
          vigencia_id: 'v1000000-0000-4000-8000-000000000001',
        },
      ],
      total_centavos: 28000,
      pendentes: 0,
    })),
    receita: {
      consultarExtrato: extrato,
      consultarCaso: vi.fn(async () => ({ contratos: [], cobrancas: [], recebimentos: [] })),
      sugerirAvulsos: vi.fn(async () => []),
      registrarCobranca: vi.fn(async () => {
        lancada = true;
        return {} as never;
      }),
      ...receita,
    } as unknown as ServicoReceita,
    notasFiscais: notas,
    ...sobrepor,
  } as unknown as ServicoFinanceiro;
  return servico;
}

const passo = (tela: ReturnType<typeof render>, id: string) => {
  const item = tela.container.querySelector(`[data-passo="${id}"]`);
  if (!(item instanceof HTMLElement)) throw new Error(`passo ${id} ausente`);
  return item;
};

describe('roteiro Fechar o mês', () => {
  it('abre no mês anterior e carrega cada passo sem nenhum "Consultar"', async () => {
    const servico = servicoCom();
    const tela = render(createElement(TelaFinanceiro, { servico, contaFinanceiro: true }));
    expect(tela.getByRole('tab', { name: 'Fechar o mês', selected: true })).toBeDefined();
    expect(((await tela.findByLabelText('Mês a fechar')) as HTMLSelectElement).value).toBe(
      '2026-11-01',
    );
    await vi.waitFor(() =>
      expect(passo(tela, 'cobrancas').getAttribute('data-situacao')).toBe('falta'),
    );
    expect(within(passo(tela, 'cobrancas')).getByText(/Falta lançar 1 mensalidade/)).toBeTruthy();
    expect(
      within(passo(tela, 'recebimentos')).getByText(/Falta receber R\$\s?250,00 de 1 família/),
    ).toBeTruthy();
    expect(within(passo(tela, 'turnos')).getByText(/1 turno com cobrança a decidir/)).toBeTruthy();
    await vi.waitFor(() =>
      expect(passo(tela, 'apuracao').getAttribute('data-situacao')).toBe('pronto'),
    );
    expect(within(passo(tela, 'despesas')).getByText(/Para conferir · 1 despesa/)).toBeTruthy();
    expect(servico.receita?.consultarExtrato).toHaveBeenCalledWith('2026-11-01');
    expect(servico.notasFiscais?.listar).toHaveBeenCalledWith({ competencia: '2026-11-01' });
    // Só profissionais entram na apuração, com o período do mês já preenchido.
    expect(servico.consultarApuracao).toHaveBeenCalledTimes(1);
    expect(servico.consultarApuracao).toHaveBeenCalledWith({
      profissional_usuario_id: ana,
      periodo_inicio: '2026-11-01',
      periodo_fim: '2026-11-30',
    });
    expect(tela.queryByRole('button', { name: /Consultar/ })).toBeNull();
  });

  it('lançar a mensalidade no passo 1 deixa o passo pronto', async () => {
    const servico = servicoCom();
    const tela = render(createElement(TelaFinanceiro, { servico, contaFinanceiro: true }));
    fireEvent.click(await tela.findByRole('button', { name: 'Lançar mensalidade' }));
    await vi.waitFor(() =>
      expect(passo(tela, 'cobrancas').getAttribute('data-situacao')).toBe('pronto'),
    );
    expect(servico.receita?.registrarCobranca).toHaveBeenCalledWith(
      expect.objectContaining({ competencia: '2026-11-01', tipo: 'mensalidade' }),
      expect.any(String),
    );
  });

  it('leva o foco direto à próxima pendência depois de lançar a mensalidade', async () => {
    const tela = render(
      createElement(TelaFinanceiro, { servico: servicoCom(), contaFinanceiro: true }),
    );
    fireEvent.click(await tela.findByRole('button', { name: 'Lançar mensalidade' }));
    fireEvent.click(await tela.findByRole('button', { name: /Ir ao passo 2/ }));
    expect(tela.getByRole('button', { name: /Passo 2:/, expanded: true })).toBe(
      document.activeElement,
    );
  });

  it('segue e volta entre passos; conferir despesas marca conferido', async () => {
    const tela = render(
      createElement(TelaFinanceiro, { servico: servicoCom(), contaFinanceiro: true }),
    );
    fireEvent.click(
      await tela.findByRole('button', { name: /Próximo passo: registrar os recebimentos/ }),
    );
    expect(
      tela.getByRole('button', { name: /Passo 2: Registrar os recebimentos/, expanded: true }),
    ).toBe(document.activeElement);
    expect(
      await tela.findByRole('button', { name: 'Registrar recebimento: Marina Fictícia' }),
    ).toBeTruthy();
    fireEvent.click(tela.getByRole('button', { name: 'Voltar ao passo 1' }));
    expect(tela.getByRole('button', { name: /Passo 1:/, expanded: true })).toBeTruthy();
    fireEvent.click(tela.getByRole('button', { name: /Passo 4:/ }));
    expect(await tela.findByText('Fralda fictícia')).toBeTruthy();
    expect(within(passo(tela, 'despesas')).getByText(/Conferido · 1 despesa/)).toBeTruthy();
  });

  it('passo 3 marca o turno como não cobrado pelas rotas existentes; falha parcial repete com as mesmas chaves', async () => {
    // Caderno v2, FIN-04: o passo dizia "ou se não é cobrado", mas só havia "Lançar avulso".
    const turno = 'a1000000-0000-4000-8000-000000000001';
    let decidido = false;
    const registrarCobranca = vi.fn(async () => ({}) as never);
    const retificarCobranca = vi
      .fn()
      .mockRejectedValueOnce(new FalhaApi('servico_indisponivel', 503))
      .mockImplementation(async () => {
        decidido = true;
        return {} as never;
      });
    const servico = servicoCom(
      {},
      {
        registrarCobranca,
        retificarCobranca,
        sugerirAvulsos: vi.fn(async () =>
          decidido
            ? []
            : [
                {
                  turno_id: turno,
                  aberto_em: '2026-11-20T09:00:00Z',
                  encerrado_em: '2026-11-20T15:00:00Z',
                  periodo: null,
                  cobranca_id: null,
                },
              ],
        ),
      },
    );
    const extrato = servico.receita?.consultarExtrato as ReturnType<typeof vi.fn>;
    const original = extrato.getMockImplementation() as (c: string) => Promise<ExtratoReceita>;
    extrato.mockImplementation(async (c: string) => {
      const dados = await original(c);
      return {
        ...dados,
        casos: dados.casos.map((caso) => ({
          ...caso,
          turnos_sem_cobranca: decidido ? 0 : caso.turnos_sem_cobranca,
        })),
      };
    });
    const tela = render(createElement(TelaFinanceiro, { servico, contaFinanceiro: true }));
    fireEvent.click(await tela.findByRole('button', { name: /Passo 3:/ }));
    fireEvent.click(
      await tela.findByRole('button', { name: 'Decidir os turnos: Marina Fictícia' }),
    );
    fireEvent.click(await tela.findByRole('button', { name: 'Não cobrar' }));
    await tela.findByText(/a marca de não cobrado não foi confirmada/);
    expect(passo(tela, 'turnos').getAttribute('data-situacao')).toBe('falta');
    fireEvent.click(tela.getByRole('button', { name: 'Não cobrar' }));
    await vi.waitFor(() =>
      expect(passo(tela, 'turnos').getAttribute('data-situacao')).toBe('pronto'),
    );
    const [[primeiro, chave1], [segundo, chave2]] = registrarCobranca.mock.calls as unknown as [
      [Record<string, unknown>, string],
      [Record<string, unknown>, string],
    ];
    expect(primeiro).toMatchObject({
      tipo: 'avulso',
      competencia: '2026-11-01',
      origem: { tipo: 'turno', id: turno },
    });
    expect(segundo).toEqual(primeiro);
    expect(chave2).toBe(chave1);
    const [[c1, k1], [c2, k2]] = retificarCobranca.mock.calls as [
      [Record<string, unknown>, string],
      [Record<string, unknown>, string],
    ];
    expect(c1).toMatchObject({
      cobranca_id: primeiro.cobranca_id,
      cancelada: true,
      motivo: 'Turno não cobrado da família.',
    });
    expect(c2).toEqual(c1);
    expect(k2).toBe(k1);
  });

  it('falha numa leitura de despesas não vira total; tentar de novo recupera', async () => {
    const listarDespesas = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new FalhaApi('servico_indisponivel', 503))
      .mockResolvedValue([]);
    const tela = render(
      createElement(TelaFinanceiro, {
        servico: servicoCom({ listarDespesas }),
        contaFinanceiro: true,
      }),
    );
    await vi.waitFor(() =>
      expect(passo(tela, 'despesas').getAttribute('data-situacao')).toBe('erro'),
    );
    expect(passo(tela, 'resumo').getAttribute('data-situacao')).toBe('erro');
    fireEvent.click(tela.getByRole('button', { name: /Passo 7:/ }));
    expect(tela.queryByText('Cobrado')).toBeNull();
    fireEvent.click(tela.getByRole('button', { name: 'Tentar de novo' }));
    await tela.findByText('Saldo do mês');
    expect(tela.getByText('A pagar aos profissionais')).toBeTruthy();
  });

  it('sem notas fiscais no serviço, o roteiro não aparece', () => {
    const tela = render(
      createElement(TelaFinanceiro, {
        servico: servicoCom({ notasFiscais: undefined }),
        contaFinanceiro: true,
      }),
    );
    expect(tela.queryByRole('tab', { name: 'Fechar o mês' })).toBeNull();
  });
});
