import { describe, expect, it, vi } from 'vitest';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import {
  metadadosAadConcessaoSchema,
  metadadosAadSchema,
} from '../../../packages/contracts/src/rpc.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import {
  operarFinanceiroNativo,
  type ComandoFinanceiro,
  type PortasFinanceiras,
} from './financeiro-nativo.ts';

/** J12a (FR-110): metade de servidor de contrato, cobrança e recebimento. Quem pode é decidido
 * no banco (supabase/tests/financeiro_receita_producao.sql); aqui se prova que o texto livre só
 * atravessa cifrado e amarrado à LINHA gravada, que a negativa do banco passa inteira e que uma
 * resposta de outro caso falha fechada. Dados fictícios. */
const usuario_id = 'a0000000-0000-4000-8000-000000000001';
const session_id = 'b0000000-0000-4000-8000-000000000002';
const caso = 'e0000000-0000-4000-8000-000000000005';
const outroCaso = 'e0000000-0000-4000-8000-000000000006';
const recebimento = 'f0000000-0000-4000-8000-000000000007';
const chave = '11111111-1111-4111-8111-111111111111';

const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fin-v1',
  chavesDeCifra: { 'fin-v1': new Uint8Array(32).fill(7) },
  chaveHmac: new Uint8Array(32).fill(23),
});

function preparar(
  responder: (acao: string, entrada: Record<string, unknown>) => unknown,
  semCadastro = false,
) {
  const executar = vi.fn(
    async (
      _wrapper: string,
      transporte: {
        p_transporte: { entrada: Record<string, unknown> & { atestado: { operacao: string } } };
      },
    ) => {
      const { atestado, ...entrada } = transporte.p_transporte.entrada;
      return responder(atestado.operacao, entrada);
    },
  );
  const autorizacao = async () =>
    ({ estado: 'autorizado', identidade: { usuario_id, session_id } }) as const;
  const portas: PortasFinanceiras = {
    cifra,
    idempotencia: criarIdempotenciaNativa(cifra),
    executar: executar as unknown as PortasFinanceiras['executar'],
    autorizar: autorizacao,
    revalidar: autorizacao,
    identidade: {
      decifrarEmailConcessao: (valor, concessaoId) =>
        cifra.decifrar(
          valor,
          metadadosAadConcessaoSchema.parse({
            tabela: 'identidade.concessao_equipe',
            registro_id: concessaoId,
            campo: 'email',
            formato: 1,
          }),
        ),
    },
    ...(semCadastro
      ? {}
      : {
          cadastro: {
            decifrarNomePaciente: (valor: Parameters<typeof cifra.decifrar>[0], id: string) =>
              cifra.decifrar(
                valor,
                metadadosAadSchema.parse({
                  tabela: 'cadastro.paciente',
                  registro_id: id,
                  campo: 'nome',
                  formato: 1,
                }),
              ),
          },
        }),
    metadados: (request_id: string) => ({
      key_id: 'teste',
      request_id,
      emitido_em: '2026-12-04T12:00:00Z',
      expira_em: '2026-12-04T12:00:30Z',
    }),
    atestador: criarAtestadorOperacao({ keyId: 'teste', chave: new Uint8Array(32).fill(3) }),
    storage: {
      obter: async () => {
        throw new Error('Sem comprovante aqui.');
      },
      enviar: async () => {
        throw new Error('Sem comprovante aqui.');
      },
    },
  };
  const request = new Request('https://exemplo.test/', {
    headers: { 'x-sessao': session_id, 'x-chave-idempotencia': chave },
  });
  const operar = (comando: ComandoFinanceiro) => operarFinanceiroNativo(request, comando, portas);
  return { operar, executar };
}

const agora = '2026-12-05T10:00:00+00:00';

describe('receita da família na composição financeira', () => {
  it('cifra a referência amarrada à linha, sem texto aberto no transporte, e devolve aberta', async () => {
    const enviados: Record<string, unknown>[] = [];
    const { operar } = preparar((acao, entrada) => {
      enviados.push(entrada);
      expect(acao).toBe('api.registrar_recebimento');
      return {
        ok: true,
        repeticao: false,
        request_id: entrada.request_id,
        dados: {
          id: recebimento,
          recebimento_id: recebimento,
          versao: 1,
          paciente_id: caso,
          cobranca_id: null,
          valor_centavos: 250000,
          data: '2026-11-12',
          forma: 'pix',
          referencia_cifrada: entrada.referencia_cifrada,
          cancelado: false,
          motivo_retificacao_cifrado: null,
          autor_usuario_id: usuario_id,
          registrado_em: agora,
        },
      };
    });
    const r = await operar({
      operacao: 'registrarRecebimento',
      recebimento_id: recebimento,
      paciente_id: caso,
      cobranca_id: null,
      valor_centavos: 250000,
      data: '2026-11-12',
      forma: 'pix',
      referencia: 'PIX família Exemplo',
    });
    expect(r).toMatchObject({ ok: true, dados: { referencia: 'PIX família Exemplo', versao: 1 } });
    expect(JSON.stringify(enviados)).not.toContain('PIX família Exemplo');
    // O envelope só abre no contexto desta linha: em outra linha da mesma tabela, falha.
    const envelope = enviados[0]?.referencia_cifrada as Parameters<typeof cifra.decifrar>[0];
    await expect(
      cifra.decifrar(
        envelope,
        metadadosAadSchema.parse({
          tabela: 'financeiro.recebimento',
          registro_id: outroCaso,
          campo: 'referencia',
          formato: 1,
        }),
      ),
    ).rejects.toThrow();
  });

  it('repassa a negativa do banco sem dados', async () => {
    const { operar } = preparar((_acao, entrada) => ({
      ok: false,
      erro: { codigo: 'sem_permissao' },
      request_id: entrada.request_id,
    }));
    const r = await operar({ operacao: 'consultarExtratoReceita', competencia: '2026-11-01' });
    expect(r).toMatchObject({ ok: false, erro: { codigo: 'sem_permissao' } });
    expect(r).not.toHaveProperty('dados');
  });

  it('falha fechada se a leitura do caso trouxer linha de outro caso', async () => {
    const { operar } = preparar((_acao, entrada) => ({
      ok: true,
      request_id: entrada.request_id,
      dados: {
        contratos: [],
        cobrancas: [],
        recebimentos: [
          {
            id: recebimento,
            recebimento_id: recebimento,
            versao: 1,
            paciente_id: outroCaso,
            cobranca_id: null,
            valor_centavos: 100,
            data: '2026-11-12',
            forma: 'pix',
            referencia_cifrada: null,
            cancelado: false,
            motivo_retificacao_cifrado: null,
            autor_usuario_id: usuario_id,
            registrado_em: agora,
          },
        ],
      },
    }));
    const r = await operar({
      operacao: 'consultarReceitaCaso',
      paciente_id: caso,
    } as ComandoFinanceiro);
    expect(r).toMatchObject({ ok: false, erro: { codigo: 'servico_indisponivel' } });
  });
});
