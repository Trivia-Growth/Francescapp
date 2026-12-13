import { describe, expect, it } from 'vitest';
import { assinaturasRpc } from '../src/index.ts';

// Desde o zod 4.5, `.omit()`/`.pick()` recusam objeto refinado; o zod 4.1 descartava o
// refinamento em silêncio. Os derivados de produção partem de `entradaSemVinculoDoAtestado` (o objeto antes do
// refinamento do atestado). Estes testes provam que, nos três contratos derivados em runtime,
// nada se perde: o derivado não aceita `atestado`, e quem o carrega continua refinado.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const base64Url = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const cifrado = {
  formato: 1,
  key_id: 'chave-ficticia',
  nonce: base64Url,
  ciphertext: base64Url,
  tag: base64Url,
};
const atestado = (operacao: string, request_id: string) => ({
  key_id: 'chave-ficticia',
  usuario_id: id(1),
  session_id: id(2),
  emitido_em: '2026-12-01T12:00:00.000Z',
  expira_em: '2026-12-01T12:05:00.000Z',
  request_id,
  operacao,
  digest_entrada: base64Url,
  mac: base64Url,
});

describe('derivações sem o refinamento do atestado', () => {
  it('listarPacientes: o derivado sem atestado recusa atestado; a entrada completa segue refinada', () => {
    const { entrada, entradaSemVinculoDoAtestado } = assinaturasRpc.listarPacientes;
    const consulta = entradaSemVinculoDoAtestado.omit({ atestado: true, request_id: true });
    expect(consulta.safeParse({ limite: 25 }).success).toBe(true);
    expect(
      consulta.safeParse({ limite: 25, atestado: atestado('api.listar_pacientes', id(3)) }).success,
    ).toBe(false);
    const assinada = entradaSemVinculoDoAtestado.omit({ atestado: true });
    expect(assinada.safeParse({ limite: 25, request_id: id(3) }).success).toBe(true);
    expect(
      assinada.safeParse({
        limite: 25,
        request_id: id(3),
        atestado: atestado('api.listar_pacientes', id(3)),
      }).success,
    ).toBe(false);
    const completa = { limite: 25, request_id: id(3) };
    expect(
      entrada.safeParse({ ...completa, atestado: atestado('api.listar_pacientes', id(3)) }).success,
    ).toBe(true);
    expect(
      entrada.safeParse({ ...completa, atestado: atestado('api.criar_paciente', id(3)) }).success,
    ).toBe(false);
    expect(
      entrada.safeParse({ ...completa, atestado: atestado('api.listar_pacientes', id(4)) }).success,
    ).toBe(false);
  });

  it('listarConcessoes: o derivado sem atestado recusa atestado; a entrada completa segue refinada', () => {
    const { entrada, entradaSemVinculoDoAtestado } = assinaturasRpc.listarConcessoes;
    const assinada = entradaSemVinculoDoAtestado.omit({ atestado: true });
    const valida = { limite: 25, request_id: id(5) };
    expect(assinada.safeParse(valida).success).toBe(true);
    const op = 'api.listar_concessoes_equipe';
    expect(assinada.safeParse({ ...valida, atestado: atestado(op, id(5)) }).success).toBe(false);
    expect(entrada.safeParse({ ...valida, atestado: atestado(op, id(5)) }).success).toBe(true);
    expect(entrada.safeParse({ ...valida, atestado: atestado(op, id(6)) }).success).toBe(false);
  });

  it('criarConcessao: o derivado sem atestado recusa atestado; a entrada completa mantém o refinamento', () => {
    const { entrada, entradaSemVinculoDoAtestado } = assinaturasRpc.criarConcessao;
    const assinada = entradaSemVinculoDoAtestado.omit({ atestado: true });
    expect(assinada.shape).not.toHaveProperty('atestado');
    expect(assinada.safeParse({ atestado: {} }).success).toBe(false);
    // O vínculo do atestado continua na entrada completa, usada no transporte final.
    const op = 'api.criar_concessao_equipe';
    const valida = {
      request_id: id(7),
      chave_idempotencia: 'chave-idempotencia-ficticia',
      digest_idempotencia: base64Url,
      auditoria_id: id(8),
      reserva_id: id(9),
      geracao_reserva: 1,
      concessao_id: id(10),
      versao_idempotencia: 'v1',
      candidatos_idempotencia: { v1: { concessao_id: id(10), digest_idempotencia: base64Url } },
      email: cifrado,
      email_hmac: base64Url,
      perfil: 'profissional',
      metodo: 'google_workspace',
      motivo: cifrado,
      nome: cifrado,
    };
    expect(assinada.safeParse(valida).success).toBe(true);
    expect(entrada.safeParse({ ...valida, atestado: atestado(op, id(7)) }).success).toBe(true);
    expect(entrada.safeParse({ ...valida, atestado: atestado(op, id(11)) }).success).toBe(false);
    expect(
      entrada.safeParse({ ...valida, atestado: atestado('api.revogar_concessao_equipe', id(7)) })
        .success,
    ).toBe(false);
    // Sem o refinamento, o mesmo atestado incompatível passaria: é ele que faz o vínculo.
    expect(
      entradaSemVinculoDoAtestado.safeParse({ ...valida, atestado: atestado(op, id(11)) }).success,
    ).toBe(true);
  });
});
