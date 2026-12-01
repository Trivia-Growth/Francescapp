import { describe, expect, it } from 'vitest';
import { assinaturasRpc } from '../src/index.ts';

// Desde o zod 4.5, `.omit()`/`.pick()` recusam objeto refinado; o zod 4.1 descartava o
// refinamento em silêncio. Os derivados de produção partem de `entradaBase` (o objeto antes do
// refinamento do atestado). Estes testes provam que, nos três contratos derivados em runtime,
// nada se perde: o derivado não aceita `atestado`, e quem o carrega continua refinado.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const base64Url = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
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
    const { entrada, entradaBase } = assinaturasRpc.listarPacientes;
    const consulta = entradaBase.omit({ atestado: true, request_id: true });
    expect(consulta.safeParse({ limite: 25 }).success).toBe(true);
    expect(
      consulta.safeParse({ limite: 25, atestado: atestado('api.listar_pacientes', id(3)) }).success,
    ).toBe(false);
    const assinada = entradaBase.omit({ atestado: true });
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
    const { entrada, entradaBase } = assinaturasRpc.listarConcessoes;
    const assinada = entradaBase.omit({ atestado: true });
    const valida = { limite: 25, request_id: id(5) };
    expect(assinada.safeParse(valida).success).toBe(true);
    const op = 'api.listar_concessoes_equipe';
    expect(assinada.safeParse({ ...valida, atestado: atestado(op, id(5)) }).success).toBe(false);
    expect(entrada.safeParse({ ...valida, atestado: atestado(op, id(5)) }).success).toBe(true);
    expect(entrada.safeParse({ ...valida, atestado: atestado(op, id(6)) }).success).toBe(false);
  });

  it('criarConcessao: o derivado sem atestado recusa atestado; a entrada completa mantém o refinamento', () => {
    const { entrada, entradaBase } = assinaturasRpc.criarConcessao;
    const assinada = entradaBase.omit({ atestado: true });
    expect(assinada.shape).not.toHaveProperty('atestado');
    expect(assinada.safeParse({ atestado: {} }).success).toBe(false);
    // O refinamento do atestado continua na entrada completa, usada no transporte final.
    expect(entrada).not.toBe(entradaBase);
    expect(entrada._zod.def.checks?.length).toBe(1);
  });
});
