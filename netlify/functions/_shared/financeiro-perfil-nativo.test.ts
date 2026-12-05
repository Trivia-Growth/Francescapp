import { describe, expect, it, vi } from 'vitest';
import { cabecalhoHistoricoProfissional } from '../../../packages/contracts/src/financeiro.ts';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import {
  metadadosAadConcessaoSchema,
  metadadosAadSchema,
} from '../../../packages/contracts/src/rpc.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import {
  nomeDoEmail,
  operarFinanceiroNativo,
  type ComandoFinanceiro,
  type PortasFinanceiras,
} from './financeiro-nativo.ts';

/** Fatia 7 (perfil financeiro): metade de servidor do catálogo por nome e da conversão de
 * conta. A decisão de quem pode é do banco, provada em
 * `supabase/tests/financeiro_perfil_proprio_producao.sql`; aqui se prova que a borda não
 * devolve e-mail nem campo além do nome, que repassa a negativa inteira e que a recusa por
 * vínculo ativo sai como `conflito`. Dados fictícios. */
const usuario_id = 'a0000000-0000-4000-8000-000000000001';
const session_id = 'b0000000-0000-4000-8000-000000000002';
const concessao = 'c0000000-0000-4000-8000-000000000003';
const colega = 'd0000000-0000-4000-8000-000000000004';
const caso = 'e0000000-0000-4000-8000-000000000005';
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
  const operar = (comando: ComandoFinanceiro, solicitarHistorico = false) => {
    const headers = new Headers({ 'x-sessao': session_id, 'x-chave-idempotencia': chave });
    if (solicitarHistorico) headers.set(cabecalhoHistoricoProfissional, '1');
    return operarFinanceiroNativo(
      new Request('https://exemplo.test/', { headers }),
      comando,
      portas,
    );
  };
  return { operar, executar };
}

async function catalogoCifrado() {
  return {
    equipe: [
      {
        usuario_id: colega,
        concessao_id: concessao,
        perfil: 'profissional',
        ativo: false,
        tem_historico_profissional: true,
        email_cifrado: await cifra.cifrar('ana.ficticia@example.test', {
          tabela: 'identidade.concessao_equipe',
          registro_id: concessao,
          campo: 'email',
          formato: 1,
        }),
      },
    ],
    casos: [
      {
        paciente_id: caso,
        nome_cifrado: await cifra.cifrar('Gabriel Fictício', {
          tabela: 'cadastro.paciente',
          registro_id: caso,
          campo: 'nome',
          formato: 1,
        }),
      },
    ],
  };
}

describe('catálogo do financeiro por nome (fatia 7)', () => {
  it('devolve só nome e perfil da equipe e só o nome do caso', async () => {
    const dados = await catalogoCifrado();
    const { operar } = preparar((_acao, entrada) => ({
      ok: true,
      dados,
      request_id: entrada.request_id,
    }));
    const r = await operar({ operacao: 'consultarCatalogo' }, true);
    expect(r).toMatchObject({
      ok: true,
      dados: {
        equipe: [
          {
            usuario_id: colega,
            nome: 'Ana Ficticia',
            perfil: 'profissional',
            ativo: false,
            tem_historico_profissional: true,
          },
        ],
        casos: [{ paciente_id: caso, nome: 'Gabriel Fictício' }],
      },
    });
    // O endereço decifrado não atravessa a borda.
    expect(JSON.stringify(r)).not.toContain('@');
    const legado = await operar({ operacao: 'consultarCatalogo' });
    expect(legado).toMatchObject({ ok: true, dados: { equipe: [{ usuario_id: colega }] } });
    expect(JSON.stringify(legado)).not.toContain('tem_historico_profissional');
  });

  it('repassa a negativa do banco sem inventar lista vazia', async () => {
    const { operar } = preparar((_acao, entrada) => ({
      ok: false,
      erro: { codigo: 'sem_permissao' },
      request_id: entrada.request_id,
    }));
    expect(await operar({ operacao: 'consultarCatalogo' })).toMatchObject({
      ok: false,
      erro: { codigo: 'sem_permissao' },
    });
  });

  it('sem a porta do nome do caso falha fechado, sem chamar o banco', async () => {
    const { operar, executar } = preparar(() => {
      throw new Error('não deveria chamar');
    }, true);
    expect(await operar({ operacao: 'consultarCatalogo' })).toMatchObject({
      ok: false,
      erro: { codigo: 'servico_indisponivel' },
    });
    expect(executar).not.toHaveBeenCalled();
  });

  it('o rótulo vem do e-mail sem o domínio', () => {
    expect(nomeDoEmail('maria.da-silva@example.test')).toBe('Maria Da Silva');
    expect(nomeDoEmail('@example.test')).toBe('Pessoa da equipe');
  });
});

describe('conversão de conta para o perfil financeiro (fatia 7)', () => {
  it('envia a versão e a chave da tentativa e devolve a conta convertida', async () => {
    const { operar, executar } = preparar((_acao, entrada) => ({
      ok: true,
      repeticao: false,
      dados: { concessao_id: concessao, usuario_id: colega, perfil: 'financeiro', versao: 4 },
      request_id: entrada.request_id,
    }));
    const r = await operar({
      operacao: 'converterConta',
      concessao_id: concessao.toUpperCase(),
      versao_esperada: 3,
    });
    expect(r).toMatchObject({ ok: true, dados: { perfil: 'financeiro', versao: 4 } });
    const entrada = executar.mock.calls[0]?.[1].p_transporte.entrada;
    expect(executar.mock.calls[0]?.[0]).toBe('financeiro_conversao_privado');
    expect(entrada).toMatchObject({
      concessao_id: concessao,
      versao_esperada: 3,
      chave_idempotencia: chave,
    });
  });

  it('vínculo de caso ativo sai como conflito', async () => {
    const { operar } = preparar((_acao, entrada) => ({
      ok: false,
      erro: { codigo: 'vinculo_ativo' },
      request_id: entrada.request_id,
    }));
    expect(
      await operar({ operacao: 'converterConta', concessao_id: concessao, versao_esperada: 1 }),
    ).toMatchObject({ ok: false, erro: { codigo: 'conflito' } });
  });
});
