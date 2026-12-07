import { describe, expect, it } from 'vitest';
import { validarSecoesAnamnese } from '../../../packages/contracts/src/anamnese.ts';
import {
  pedidoPreAnamnesePublicaSchema,
  secaoRelatoFamiliar,
} from '../../../packages/contracts/src/pre-anamnese.ts';
import { prepararIncorporacao } from './pre-anamnese.ts';

const relato = {
  informante: { nome: 'Marta Exemplo', vinculo: 'familiar' as const },
  respostas: { identificacao: 'Lara Exemplo', motivo: 'Apoio na rotina em casa.' },
};
const token = 'a'.repeat(64);
const original = {
  id: 'c5700000-0000-4000-8000-000000000001',
  relato,
  versao: 1 as const,
  recebido_em: '2026-12-07T01:20:00Z',
  campos_revisados: [],
};

describe('pré-anamnese por link', () => {
  it('só aceita o núcleo familiar e recusa alvo de caso, versão, anexos e chaves extras', () => {
    const pedido = { acao: 'enviar', token, relato };
    expect(pedidoPreAnamnesePublicaSchema.safeParse(pedido).success).toBe(true);
    expect(
      pedidoPreAnamnesePublicaSchema.safeParse({ ...pedido, paciente_id: original.id }).success,
    ).toBe(false);
    for (const extra of [{ anexos: [] }, { versao: 2 }, { data: '2026-12-07' }]) {
      expect(
        pedidoPreAnamnesePublicaSchema.safeParse({ ...pedido, relato: { ...relato, ...extra } })
          .success,
      ).toBe(false);
    }
    expect(
      pedidoPreAnamnesePublicaSchema.safeParse({
        ...pedido,
        relato: { ...relato, respostas: { identificacao: 'Lara', campos_admin: 'x' } },
      }).success,
    ).toBe(false);
  });

  it('incorpora apenas o campo selecionado, com origem familiar, data civil e texto revisado', () => {
    const clinica = { id: 'História clínica', camposEsperados: ['Medicações'], respostas: [] };
    const resultado = prepararIncorporacao(
      { versao: 8, secoes: [clinica] },
      original,
      'motivo',
      'Apoio na rotina.',
    );
    expect(resultado).toEqual([
      clinica,
      {
        id: secaoRelatoFamiliar,
        camposEsperados: [],
        respostas: [
          {
            campo: 'Motivo da procura',
            estado: 'informado',
            valor: 'Apoio na rotina.',
            fonte: 'Família · Marta Exemplo (familiar, autodeclarado) · relato v1',
            data: '2026-12-06',
            origem_pre_anamnese: { relato_id: original.id, versao: 1 },
          },
        ],
      },
    ]);
    expect(validarSecoesAnamnese(resultado)).toEqual(resultado);
    const posterior = prepararIncorporacao(
      { versao: 9, secoes: validarSecoesAnamnese(resultado) },
      { ...original, id: 'c5700000-0000-4000-8000-000000000002' },
      'motivo',
    );
    expect(posterior?.[1]?.respostas).toMatchObject([
      {
        valor: relato.respostas.motivo,
        origem_pre_anamnese: { relato_id: 'c5700000-0000-4000-8000-000000000002', versao: 1 },
      },
    ]);
    expect(original.relato.respostas.motivo).toBe('Apoio na rotina em casa.');
    expect(prepararIncorporacao(null, original, 'rede')).toBeNull();
    expect(
      prepararIncorporacao(null, { ...original, campos_revisados: ['motivo'] }, 'motivo'),
    ).toBeNull();
  });
});
