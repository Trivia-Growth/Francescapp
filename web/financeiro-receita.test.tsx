// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { TelaFinanceiro } from './financeiro';
import { extratoPorMes, vencimentoNoMes } from './financeiro-receita';
import { FalhaApi } from './api';
import { esquecerRetomada, retomadaFinanceiro } from './retomada-administracao';
import type { ReceitaCaso } from '../packages/contracts/src/financeiro-receita.ts';
import type { ServicoFinanceiro, ServicoReceita } from './servico-financeiro-http';

/** J12a (FR-110): a tela do Financeiro responde "quanto a família pagou". Dados fictícios. */
const caso = '20000000-0000-4000-8000-000000000002';
const autora = '10000000-0000-4000-8000-000000000001';
const contrato = '40000000-0000-4000-8000-000000000004';
const agora = '2026-12-01T10:00:00+00:00';

afterEach(() => {
  cleanup();
  esquecerRetomada();
  window.location.hash = '';
});

const versao = { motivo_retificacao: null, autor_usuario_id: autora, registrado_em: agora };

describe('extrato da família mês a mês', () => {
  it('soma só a versão corrente, sem cancelados, e o recebido pelo mês do pagamento', () => {
    const receita: ReceitaCaso = {
      contratos: [],
      cobrancas: [
        {
          cobranca_id: 'c1000000-0000-4000-8000-000000000001',
          paciente_id: caso,
          competencia: '2026-11-01',
          tipo: 'mensalidade',
          contrato_id: contrato,
          origem: null,
          descricao: null,
          valor_centavos: 300000,
          vencimento: '2026-11-10',
          cancelada: false,
          versao: 1,
          ...versao,
        },
        // Avulso corrigido e depois cancelado: não soma.
        ...[1, 2].map((n) => ({
          cobranca_id: 'c2000000-0000-4000-8000-000000000002',
          paciente_id: caso,
          competencia: '2026-11-01',
          tipo: 'avulso' as const,
          contrato_id: null,
          origem: null,
          descricao: 'Sessão extra',
          valor_centavos: 25000,
          vencimento: '2026-12-10',
          cancelada: n === 2,
          versao: n,
          ...versao,
        })),
      ],
      recebimentos: [1, 2].map((n) => ({
        recebimento_id: 'a1000000-0000-4000-8000-000000000001',
        paciente_id: caso,
        cobranca_id: null,
        valor_centavos: n === 1 ? 200000 : 250000,
        // A correção muda o mês do pagamento: só a data corrente conta.
        data: n === 1 ? '2026-11-28' : '2026-12-02',
        forma: 'pix' as const,
        referencia: null,
        cancelado: false,
        versao: n,
        ...versao,
      })),
    };
    expect(extratoPorMes(receita)).toEqual([
      { competencia: '2026-12-01', cobrado: 0, recebido: 250000, saldo: -250000 },
      { competencia: '2026-11-01', cobrado: 300000, recebido: 0, saldo: 300000 },
    ]);
    expect(vencimentoNoMes('2026-11-01', 5)).toBe('2026-11-05');
  });
});

function servicoCom(receita: Partial<ServicoReceita>): ServicoFinanceiro {
  return {
    identidade: { usuario_id: autora, session_id: '50000000-0000-4000-8000-000000000005' },
    consultarAudiencia: vi.fn(async () => true),
    consultarCatalogo: vi.fn(async () => ({
      equipe: [{ usuario_id: autora, nome: 'Bia Fictícia', perfil: 'financeiro', ativo: true }],
      casos: [{ paciente_id: caso, nome: 'Família Fictícia' }],
    })),
    listarValores: vi.fn(async () => []),
    receita: {
      consultarExtrato: vi.fn(async (competencia: string) => ({
        competencia,
        casos: [
          {
            paciente_id: caso,
            contrato: {
              contrato_id: contrato,
              valor_mensal_centavos: 300000,
              valor_turno_avulso_centavos: 25000,
              dia_vencimento: 10,
            },
            mensalidade_lancada: false,
            cobrado_centavos: 0,
            recebido_centavos: 0,
            turnos_sem_cobranca: 2,
          },
        ],
      })),
      ...receita,
    } as ServicoReceita,
  } as unknown as ServicoFinanceiro;
}

describe('cobranças do mês', () => {
  it.each([
    { contaFinanceiro: true, rota: '', aba: 'Cobranças do mês' },
    { contaFinanceiro: false, rota: '', aba: 'Valor por turno' },
    { contaFinanceiro: true, rota: '', retomada: 'apuracao', aba: 'Apuração' },
    { contaFinanceiro: true, rota: '/despesas', retomada: 'apuracao', aba: 'Despesas do caso' },
    { contaFinanceiro: true, rota: '', retomada: 'notas-fiscais', aba: 'Cobranças do mês' },
  ] as const)(
    'define $aba na entrada com rota $rota e retomada $retomada',
    async ({ contaFinanceiro, rota, aba, ...opcoes }) => {
      window.history.replaceState(null, '', `#administracao/financeiro${rota}`);
      const servico = servicoCom({});
      if (servico.identidade && 'retomada' in opcoes)
        retomadaFinanceiro.gravar(servico.identidade, { aba: opcoes.retomada });
      const tela = render(createElement(TelaFinanceiro, { servico, contaFinanceiro }));
      expect(tela.getByRole('tab', { name: aba, selected: true })).toBeDefined();
      if (aba === 'Cobranças do mês') {
        expect(window.location.hash).toBe('#administracao/financeiro/mensal');
        await tela.findByRole('button', { name: 'Lançar mensalidade' });
        expect(servico.receita?.consultarExtrato).toHaveBeenCalledTimes(1);
        expect(servico.listarValores).not.toHaveBeenCalled();
      }
    },
  );

  it('filtra as ações sem reler o mês nem descartar o lançamento que falhou', async () => {
    const registrarCobranca = vi.fn().mockRejectedValue(new FalhaApi('servico_indisponivel', 503));
    const servico = servicoCom({ registrarCobranca });
    window.location.hash = '#administracao/financeiro/mensal';
    const tela = render(createElement(TelaFinanceiro, { servico }));
    fireEvent.click(await tela.findByRole('button', { name: 'Lançar mensalidade' }));
    const filtros = tela.getByRole('group', { name: 'Filtrar famílias' });
    expect(filtros.hasAttribute('disabled')).toBe(true);
    await tela.findByText(/Não foi salvo/);
    await vi.waitFor(() => expect(filtros.hasAttribute('disabled')).toBe(false));
    fireEvent.click(tela.getByRole('button', { name: /A receber 0/ }));
    expect(tela.queryByRole('button', { name: 'Lançar mensalidade' })).toBeNull();
    expect(tela.getByText('Nenhuma família neste filtro.')).toBeTruthy();
    fireEvent.click(tela.getByRole('button', { name: /Turnos a decidir 1/ }));
    fireEvent.click(tela.getByRole('button', { name: 'Lançar mensalidade' }));
    await vi.waitFor(() => expect(registrarCobranca).toHaveBeenCalledTimes(2));
    expect(registrarCobranca.mock.calls[0]).toEqual(registrarCobranca.mock.calls[1]);
    expect(servico.receita?.consultarExtrato).toHaveBeenCalledTimes(1);
  });

  it('mostra a família pelo nome e lança a mensalidade com o vencimento do contrato', async () => {
    const registrarCobranca = vi.fn(async () => ({}) as never);
    window.location.hash = '#administracao/financeiro/mensal';
    const tela = render(
      createElement(TelaFinanceiro, { servico: servicoCom({ registrarCobranca }) }),
    );
    const lancar = await tela.findByRole('button', { name: 'Lançar mensalidade' });
    expect(tela.getByText('Família Fictícia')).toBeTruthy();
    expect(tela.getByText('2 turnos encerrados com cobrança a decidir.')).toBeTruthy();
    fireEvent.click(lancar);
    await vi.waitFor(() => expect(registrarCobranca).toHaveBeenCalledTimes(1));
    const [entrada, chave] = registrarCobranca.mock.calls[0] as unknown as [
      Record<string, unknown>,
      string,
    ];
    expect(entrada).toMatchObject({
      paciente_id: caso,
      tipo: 'mensalidade',
      contrato_id: contrato,
      valor_centavos: 300000,
    });
    expect(entrada.vencimento).toBe(vencimentoNoMes(String(entrada.competencia), 10));
    expect(chave).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('recusa do banco não vira sucesso e repetir reaproveita o mesmo lançamento', async () => {
    const registrarCobranca = vi
      .fn()
      .mockRejectedValueOnce(new FalhaApi('servico_indisponivel', 503))
      .mockRejectedValueOnce(new FalhaApi('conflito', 409));
    window.location.hash = '#administracao/financeiro/mensal';
    const tela = render(
      createElement(TelaFinanceiro, { servico: servicoCom({ registrarCobranca }) }),
    );
    fireEvent.click(await tela.findByRole('button', { name: 'Lançar mensalidade' }));
    await tela.findByText(/Não foi salvo\./);
    fireEvent.click(tela.getByRole('button', { name: 'Lançar mensalidade' }));
    await tela.findByText(
      'Esta família já tem mensalidade neste mês (uma por mês, mesmo com troca de contrato) ou o contrato não vale neste mês.',
    );
    expect(tela.queryByText('Mensalidade lançada.')).toBeNull();
    const [primeira, segunda] = registrarCobranca.mock.calls as [
      [{ cobranca_id: string }, string],
      [{ cobranca_id: string }, string],
    ];
    expect(segunda[0].cobranca_id).toBe(primeira[0].cobranca_id);
    expect(segunda[1]).toBe(primeira[1]);
  });
});
