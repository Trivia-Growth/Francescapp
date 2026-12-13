import { describe, expect, it, vi } from 'vitest';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { operarHabilitacaoCriseNativa } from './habilitacao-crise-nativa.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';

/** M1b: nome da pessoa na lista "Quem aprova plano de crise". Dados fictícios [TESTE].
 * A decisão de quem lê é do banco (só Administrador, provada em
 * supabase/tests/nome_equipe_producao.sql); aqui se prova a metade de servidor: o pedido só
 * vai ao banco quando a tela pede, cada nome abre só com o AAD da própria linha e, sem pedido, a
 * resposta continua igual à de antes. */
const usuario_id = 'a0000000-0000-4000-8000-000000000001';
const session_id = 'b0000000-0000-4000-8000-000000000002';
const comNome = 'c0000000-0000-4000-8000-000000000003';
const doAcesso = 'c0000000-0000-4000-8000-000000000004';
const semNome = 'c0000000-0000-4000-8000-000000000005';
const operacao_id = 'd0000000-0000-4000-8000-000000000006';

function preparar(trocarEnvelope = false) {
  const cifra = criarCifraAutenticada({
    keyIdAtiva: 'v1',
    chavesDeCifra: { v1: new Uint8Array(32).fill(9) },
    chaveHmac: new Uint8Array(32).fill(19),
  });
  const linha = async (concessao_id: string, nome: unknown) => ({
    concessao_id,
    usuario_id: null,
    email: await cifra.cifrar(`${concessao_id.slice(-1)}@exemplo.test`, {
      tabela: 'identidade.concessao_equipe',
      registro_id: concessao_id,
      campo: 'email',
      formato: 1,
    }),
    perfil: 'profissional',
    estado: 'pendente',
    habilitado: false,
    versao: 0,
    ...(nome === undefined ? {} : { nome }),
  });
  const executar = vi.fn(
    async (
      _request: Request,
      t: { p_transporte: { entrada: Record<string, unknown> } },
    ): Promise<unknown> => {
      const entrada = t.p_transporte.entrada;
      const pedido = entrada.com_nome === true;
      const dados = [
        await linha(
          comNome,
          pedido
            ? {
                origem: 'concessao',
                cifra: await cifra.cifrar('Pessoa Fictícia [TESTE]', {
                  tabela: 'identidade.concessao_equipe',
                  registro_id: trocarEnvelope ? doAcesso : comNome,
                  campo: 'nome',
                  formato: 1,
                }),
              }
            : undefined,
        ),
        await linha(
          doAcesso,
          pedido
            ? {
                origem: 'acesso',
                operacao_id,
                cifra: await cifra.cifrar('Conta Acessos [TESTE]', {
                  tabela: 'identidade.acesso_gerenciado',
                  registro_id: operacao_id,
                  campo: 'nome',
                  formato: 1,
                }),
              }
            : undefined,
        ),
        await linha(semNome, pedido ? null : undefined),
      ];
      return { ok: true, dados, request_id: entrada.request_id };
    },
  );
  const autorizacao = async () =>
    ({ estado: 'autorizado', identidade: { usuario_id, session_id } }) as const;
  return {
    executar,
    portas: {
      autorizar: autorizacao,
      revalidar: autorizacao,
      metadados: (request_id: string) => ({
        key_id: 'teste',
        request_id,
        emitido_em: '2026-12-13T12:00:00Z',
        expira_em: '2026-12-13T12:00:30Z',
      }),
      cifra,
      idempotencia: criarIdempotenciaNativa(cifra),
      atestador: criarAtestadorOperacao({ keyId: 'teste', chave: new Uint8Array(32).fill(3) }),
      executar,
    },
  };
}

const pedido = () => new Request('https://exemplo.test/', { headers: { 'x-sessao': session_id } });

describe('nome na lista de quem aprova plano de crise (M1b)', () => {
  it('com o pedido, devolve o nome da concessão, o da conta de Acessos e nulo', async () => {
    const { portas, executar } = preparar();
    const r = await operarHabilitacaoCriseNativa(
      pedido(),
      { operacao: 'listar', com_nome: true },
      portas,
    );
    expect(executar.mock.calls[0]?.[1].p_transporte.entrada.com_nome).toBe(true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((r.dados as { nome?: string | null }[]).map((i) => i.nome)).toEqual([
      'Pessoa Fictícia [TESTE]',
      'Conta Acessos [TESTE]',
      null,
    ]);
  });

  it('sem o pedido, nada muda: sem `com_nome` no banco e sem a chave `nome` na resposta', async () => {
    const { portas, executar } = preparar();
    const r = await operarHabilitacaoCriseNativa(pedido(), { operacao: 'listar' }, portas);
    expect(executar.mock.calls[0]?.[1].p_transporte.entrada).not.toHaveProperty('com_nome');
    expect(r.ok && (r.dados as object[]).every((i) => !('nome' in i))).toBe(true);
  });

  it('nome cifrado para outra concessão não abre: a lista falha fechada', async () => {
    const { portas } = preparar(true);
    const r = await operarHabilitacaoCriseNativa(
      pedido(),
      { operacao: 'listar', com_nome: true },
      portas,
    );
    expect(r).toMatchObject({ ok: false, erro: { codigo: 'servico_indisponivel' } });
    expect(JSON.stringify(r)).not.toContain('Fictícia');
  });
});
