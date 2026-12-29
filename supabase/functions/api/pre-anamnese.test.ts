import { describe, expect, it } from 'vitest';
import { calcularIdade } from '../../../packages/cadastro/src/idade.ts';
import {
  type RespostaAnamnese,
  validarSecoesAnamnese,
} from '../../../packages/contracts/src/anamnese.ts';
import {
  destinoIncorporacaoPreAnamnese,
  pedidoPreAnamnesePublicaSchema,
  pedidoPreAnamneseCmSchema,
  secaoRelatoFamiliar,
  secaoRelatoPaciente,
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
  it('aceita o núcleo textual e recusa alvo de caso, versão, anexos e chaves extras', () => {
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

  it('exige autorização expressa e calcula maioridade no dia civil em São Paulo', () => {
    expect(pedidoPreAnamneseCmSchema.safeParse({ acao: 'emitir_paciente' }).success).toBe(false);
    expect(
      pedidoPreAnamneseCmSchema.safeParse({ acao: 'emitir_paciente', autorizar: false }).success,
    ).toBe(false);
    expect(
      pedidoPreAnamneseCmSchema.safeParse({ acao: 'emitir_paciente', autorizar: true }).success,
    ).toBe(true);
    expect(calcularIdade('2008-12-07', new Date('2026-12-07T02:59:59Z'))).toBe(17);
    expect(calcularIdade('2008-12-07', new Date('2026-12-07T03:00:00Z'))).toBe(18);
  });

  it('incorpora a autodeclaração do paciente sem substituir o relato da família', () => {
    const familia = prepararIncorporacao(null, original, 'motivo');
    if (!familia) throw new Error('Relato familiar ausente.');
    const adulto = {
      ...original,
      id: 'c5700000-0000-4000-8000-000000000003',
      relato: { ...relato, informante: { nome: 'Lara Exemplo', vinculo: 'paciente' as const } },
    };
    const resultado = prepararIncorporacao({ versao: 1, secoes: familia }, adulto, 'motivo');
    expect(resultado?.[0]).toEqual(familia[0]);
    expect(resultado?.[1]).toMatchObject({
      id: secaoRelatoPaciente,
      respostas: [
        {
          fonte: 'Paciente · Lara Exemplo (autodeclaração) · relato v1',
          origem_pre_anamnese: { relato_id: adulto.id, versao: 1 },
        },
      ],
    });
  });

  it.each(['familiar', 'paciente'] as const)(
    'preserva resposta profissional orientada com o mesmo rótulo do relato (%s)',
    (vinculo) => {
      const id = vinculo === 'paciente' ? secaoRelatoPaciente : secaoRelatoFamiliar;
      const profissional: RespostaAnamnese = {
        campo: 'Rotina',
        estado: 'informado',
        pergunta: { versao: 1, tipo: 'multipla', opcoes: ['Em casa', 'Fora', 'Com companhia'] },
        escolhas: [0, 2],
        valor: 'Em casa\nCom companhia',
        fonte: 'Registro fictício da profissional',
        data: '2026-12-01',
        sugestao_etaria: true,
      };
      const camposEsperados = [profissional.campo, 'Rotina (pré-anamnese)'];
      const entrada = [{ id, camposEsperados, respostas: [profissional] }];
      const relatoComRotina = {
        ...original,
        relato: {
          informante: { nome: 'Marta Exemplo', vinculo },
          respostas: { ...relato.respostas, rotina: 'Rotina narrada no link.' },
        },
      };

      const secoes = validarSecoesAnamnese(
        prepararIncorporacao({ versao: 7, secoes: entrada }, relatoComRotina, 'rotina'),
      );
      expect(secoes[0]?.camposEsperados).toEqual(camposEsperados);
      expect(secoes[0]?.respostas[0]).toEqual(profissional);
      const copia = secoes[0]?.respostas[1];
      expect(copia).toMatchObject({
        estado: 'informado',
        valor: 'Rotina narrada no link.',
        fonte: expect.stringMatching(vinculo === 'paciente' ? /^Paciente/ : /^Família/),
        data: '2026-12-06',
        origem_pre_anamnese: { relato_id: original.id, versao: 1 },
      });
      expect(camposEsperados).not.toContain(copia?.campo);
      expect(copia?.pergunta).toBeUndefined();
      expect(destinoIncorporacaoPreAnamnese(secoes[0], 'rotina').vigente).toEqual(copia);

      const outro = { ...relatoComRotina, id: 'c5700000-0000-4000-8000-000000000004' };
      const posterior = prepararIncorporacao(
        { versao: 8, secoes },
        outro,
        'rotina',
        'Segunda rotina revisada.',
      );
      expect(posterior?.[0]?.respostas).toMatchObject([
        profissional,
        {
          campo: copia?.campo,
          valor: 'Segunda rotina revisada.',
          origem_pre_anamnese: { relato_id: outro.id, versao: 1 },
        },
      ]);
    },
  );

  it('mantém a substituição pelo rótulo canônico quando a entrada anterior é legada', () => {
    const anterior: RespostaAnamnese = {
      campo: 'Motivo da procura',
      estado: 'informado',
      valor: 'Texto legado.',
      fonte: 'Registro fictício anterior',
      data: '2026-12-01',
    };
    const resultado = prepararIncorporacao(
      {
        versao: 1,
        secoes: [
          {
            id: secaoRelatoFamiliar,
            camposEsperados: [anterior.campo],
            respostas: [anterior],
          },
        ],
      },
      original,
      'motivo',
    );
    expect(resultado?.[0]?.respostas).toMatchObject([
      {
        campo: anterior.campo,
        valor: relato.respostas.motivo,
        origem_pre_anamnese: { relato_id: original.id, versao: 1 },
      },
    ]);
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
