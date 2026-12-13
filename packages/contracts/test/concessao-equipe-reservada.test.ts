import { describe, expect, it } from 'vitest';
import {
  assinaturasRpc,
  criarConcessaoEquipeReservadaSchema,
  criarConcessaoEquipeSchema,
} from '../src/index.ts';

const id = '31a7e0e6-8b2f-4c85-8baf-9422b39a4175';
const dados = {
  nome: 'Pessoa Fictícia [TESTE]',
  email: 'pessoa@example.test',
  perfil: 'profissional',
  metodo: 'google_workspace',
  motivo: 'Admissão fictícia',
};
const envelope = { entrada: dados, reserva_id: id, geracao_reserva: 1 };

describe('nome no convite de equipe (M1b)', () => {
  it('exige o nome, limpa os espaços e recusa tamanho ou caractere fora do contrato', () => {
    const { nome: _sem, ...semNome } = dados;
    expect(criarConcessaoEquipeSchema.safeParse(semNome).success).toBe(false);
    // Só espaços são normalizados (inclusive o espaço não separável).
    expect(
      criarConcessaoEquipeSchema.parse({ ...dados, nome: '  Ana   Maria\u00a0Souza  ' }).nome,
    ).toBe('Ana Maria Souza');
    // Caractere de controle ou de formatação é recusado, inclusive tab e quebra de linha.
    for (const nome of [
      '',
      '   ',
      'A',
      'x'.repeat(121),
      'Ana\tSouza',
      'Ana\nSouza',
      'Ana\r\nSouza',
      'Ana\u0000Souza',
      'Ana\u200bSouza',
      7,
    ]) {
      expect(criarConcessaoEquipeSchema.safeParse({ ...dados, nome }).success).toBe(false);
    }
    expect(criarConcessaoEquipeSchema.safeParse({ ...dados, nome: 'x'.repeat(120) }).success).toBe(
      true,
    );
  });
});

describe('concessão de equipe reservada', () => {
  it('separa dados públicos da reserva e rejeita gerações inválidas', () => {
    expect(criarConcessaoEquipeSchema.safeParse(dados).success).toBe(true);
    expect(criarConcessaoEquipeSchema.safeParse(envelope).success).toBe(false);
    expect(criarConcessaoEquipeReservadaSchema.safeParse(envelope).success).toBe(true);
    for (const geracao_reserva of [undefined, 0, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(
        criarConcessaoEquipeReservadaSchema.safeParse({ ...envelope, geracao_reserva }).success,
      ).toBe(false);
    }
    expect(
      criarConcessaoEquipeReservadaSchema.safeParse({ ...envelope, reserva_id: 'inválido' })
        .success,
    ).toBe(false);
  });

  it('exige reserva e geração também no contrato interno da RPC', () => {
    const schema = assinaturasRpc.criarConcessao.entradaSemVinculoDoAtestado.pick({
      reserva_id: true,
      geracao_reserva: true,
    });
    expect(schema.safeParse({ reserva_id: id, geracao_reserva: 1 }).success).toBe(true);
    expect(schema.safeParse({ geracao_reserva: 1 }).success).toBe(false);
    expect(schema.safeParse({ reserva_id: id }).success).toBe(false);
    expect(schema.safeParse({ reserva_id: id, geracao_reserva: 0 }).success).toBe(false);
  });
});
