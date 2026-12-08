import { describe, expect, it } from 'vitest';
import type { DespesaVersao } from '../packages/contracts/src/financeiro.ts';
import type { ExtratoReceita } from '../packages/contracts/src/financeiro-receita.ts';
import {
  type DadosFechamento,
  competenciaAnterior,
  despesasDoMes,
  emLotes,
  periodoDaCompetencia,
  situacoes,
} from './fechar-mes';

/** FR-126: cálculo do roteiro "Fechar o mês". Dados fictícios. */
const caso = '20000000-0000-4000-8000-000000000002';
const reais = (centavos: number) => `R$ ${String(centavos / 100)}`;

describe('competência sugerida e período', () => {
  it('sugere o mês anterior no fuso de São Paulo, inclusive na virada do ano', () => {
    expect(competenciaAnterior(new Date('2026-12-07T12:00:00Z'))).toBe('2026-11-01');
    expect(competenciaAnterior(new Date('2027-01-10T12:00:00Z'))).toBe('2026-12-01');
    // 1º/12 às 01h UTC ainda é 30/11 em São Paulo: o mês que acabou é outubro.
    expect(competenciaAnterior(new Date('2026-12-01T01:00:00Z'))).toBe('2026-10-01');
  });

  it('cobre o mês inteiro, com fevereiro bissexto', () => {
    expect(periodoDaCompetencia('2028-02-01')).toEqual({ inicio: '2028-02-01', fim: '2028-02-29' });
    expect(periodoDaCompetencia('2026-11-01')).toEqual({ inicio: '2026-11-01', fim: '2026-11-30' });
  });
});

describe('leituras em lotes', () => {
  it('respeita o limite de chamadas em voo e mantém a ordem', async () => {
    let emVoo = 0;
    let pico = 0;
    const saida = await emLotes([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      emVoo += 1;
      pico = Math.max(pico, emVoo);
      await new Promise((ok) => setTimeout(ok, 1));
      emVoo -= 1;
      return n * 10;
    });
    expect(saida).toEqual([10, 20, 30, 40, 50, 60, 70]);
    expect(pico).toBe(3);
  });

  it('uma falha rejeita tudo e para de pedir: nunca devolve lista parcial', async () => {
    const pedidos: number[] = [];
    await expect(
      emLotes([1, 2, 3, 4, 5, 6], 2, async (n) => {
        pedidos.push(n);
        if (n === 2) throw new Error('falhou');
        await new Promise((ok) => setTimeout(ok, 1));
        return n;
      }),
    ).rejects.toThrow('falhou');
    expect(pedidos.length).toBeLessThan(6);
  });
});

describe('leitura velha', () => {
  it('para de pedir quando deixa de valer (outro mês, painel fechado)', async () => {
    let valendo = true;
    const pedidos: number[] = [];
    await emLotes(
      [1, 2, 3, 4, 5],
      1,
      async (n) => {
        pedidos.push(n);
        if (n === 2) valendo = false;
        return n;
      },
      () => valendo,
    );
    expect(pedidos).toEqual([1, 2]);
  });
});

describe('despesas do mês', () => {
  const versao = (despesa: string, n: number, data: string, valor: number): DespesaVersao => ({
    despesa_id: despesa,
    paciente_id: caso,
    descricao: `Despesa ${despesa.slice(0, 2)} v${String(n)}`,
    valor_centavos: valor,
    data,
    responsavel_usuario_id: caso,
    autorizacao: 'Autorizada',
    autor_usuario_id: caso,
    registrado_em: '2026-11-20T10:00:00Z',
    versao: n,
    retificacao_de_versao: n > 1 ? n - 1 : null,
    motivo_retificacao: n > 1 ? 'Correção' : null,
    tem_comprovante: n === 1,
  });

  it('conta só a versão corrente e pela data corrente', () => {
    const a = 'a1000000-0000-4000-8000-000000000001';
    const b = 'b1000000-0000-4000-8000-000000000002';
    const lista = despesasDoMes(
      caso,
      [
        versao(a, 1, '2026-11-05', 1000),
        versao(a, 2, '2026-11-06', 1500),
        // Retificada para dezembro: sai de novembro.
        versao(b, 1, '2026-11-10', 9000),
        versao(b, 2, '2026-12-01', 9000),
      ],
      '2026-11-01',
    );
    expect(lista).toEqual([
      {
        paciente_id: caso,
        despesa_id: a,
        descricao: 'Despesa a1 v2',
        valor_centavos: 1500,
        data: '2026-11-06',
      },
    ]);
  });
});

describe('situação dos passos', () => {
  const extrato: ExtratoReceita = {
    competencia: '2026-11-01',
    casos: [
      {
        paciente_id: caso,
        contrato: {
          contrato_id: '40000000-0000-4000-8000-000000000004',
          valor_mensal_centavos: 300000,
          valor_turno_avulso_centavos: null,
          dia_vencimento: 10,
        },
        mensalidade_lancada: false,
        cobrado_centavos: 50000,
        recebido_centavos: 20000,
        turnos_sem_cobranca: 2,
      },
      {
        // Sem contrato: não falta mensalidade, e nada a receber.
        paciente_id: '20000000-0000-4000-8000-000000000003',
        contrato: null,
        mensalidade_lancada: false,
        cobrado_centavos: 0,
        recebido_centavos: 0,
        turnos_sem_cobranca: 0,
      },
    ],
  };
  const tudo: DadosFechamento = {
    extrato: { fase: 'ok', dados: extrato },
    despesas: { fase: 'ok', dados: [] },
    apuracao: {
      fase: 'ok',
      dados: [{ profissional_usuario_id: caso, turnos: 3, total_centavos: 84000, pendentes: 1 }],
    },
    notas: { fase: 'ok', dados: [] },
  };

  it('diz o que falta onde o dado define a falta', () => {
    const s = situacoes(tudo, new Set(), reais);
    expect(s.cobrancas).toEqual({ tipo: 'falta', texto: 'Falta lançar 1 mensalidade' });
    expect(s.recebimentos).toEqual({ tipo: 'falta', texto: 'Falta receber R$ 300 de 1 família' });
    expect(s.turnos).toEqual({ tipo: 'falta', texto: '2 turnos com cobrança a decidir' });
    expect(s.apuracao).toEqual({ tipo: 'falta', texto: '1 turno pendente na apuração' });
    expect(s.despesas.tipo).toBe('conferir');
    expect(s.resumo).toEqual({ tipo: 'falta', texto: 'Faltam 6 passos' });
  });

  it('conferência vira conferido ao abrir, e o resumo fica pronto sem pendências', () => {
    const limpo: DadosFechamento = {
      ...tudo,
      extrato: { fase: 'ok', dados: { competencia: '2026-11-01', casos: [] } },
      apuracao: {
        fase: 'ok',
        dados: [{ profissional_usuario_id: caso, turnos: 3, total_centavos: 84000, pendentes: 0 }],
      },
    };
    const s = situacoes(limpo, new Set(['despesas', 'notas']), reais);
    // Caderno v2, FIN-02: mês sem contrato não diz "Mensalidades lançadas".
    expect(s.cobrancas).toEqual({ tipo: 'pronto', texto: 'Nenhuma mensalidade a lançar' });
    expect(s.apuracao).toEqual({ tipo: 'pronto', texto: 'R$ 840 a pagar' });
    expect(s.despesas).toEqual({ tipo: 'conferido', texto: 'Nenhuma despesa no mês' });
    expect(s.resumo).toEqual({ tipo: 'pronto', texto: 'Mês conferido' });
  });

  it('falha em uma fonte deixa o passo e o resumo em erro, sem número', () => {
    const s = situacoes(
      { ...tudo, despesas: { fase: 'erro', codigo: 'servico_indisponivel' } },
      new Set(),
      reais,
    );
    expect(s.despesas).toEqual({ tipo: 'erro' });
    expect(s.resumo).toEqual({ tipo: 'erro' });
    expect(situacoes({ ...tudo, notas: { fase: 'ocioso' } }, new Set(), reais).resumo).toEqual({
      tipo: 'carregando',
    });
  });
});
