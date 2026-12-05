import { z } from 'zod';
import { uuidSchema } from './comum.ts';
import { campoCifradoSchema } from './rpc.ts';

/** Vínculos de FR-002, preservados exatamente como o requisito os enumera.
 * Uma pessoa pode acumular vínculos; nenhum deles concede acesso. A autorização
 * continua vindo de `cadastro.acesso_paciente` e da concessão de equipe, nunca
 * deste mapa — por isso não existe campo de permissão nesta estrutura. */
export const VINCULOS_REDE = [
  'paciente',
  'familiar',
  'cuidador',
  'responsavel_legal',
  'contato_emergencia',
  'profissional',
  'responsavel_financeiro',
] as const;

export type VinculoRede = (typeof VINCULOS_REDE)[number];

/** Ecomapa (item 27, 05/12/2026): campos OPCIONAIS dentro do JSON cifrado, sem migration.
 * Registro antigo sem eles continua válido e aparece só com o tipo. */
export const NATUREZAS_VINCULO = ['forte', 'fraco', 'tensao'] as const;
export type NaturezaVinculo = (typeof NATUREZAS_VINCULO)[number];

export const SERVICOS_REDE = [
  'escola',
  'clinica',
  'medico',
  'terapia',
  'hospital',
  'assistencia_social',
  'outro',
] as const;
export type ServicoRede = (typeof SERVICOS_REDE)[number];

export const GRUPOS_REDE = ['familia', 'profissionais', 'servicos'] as const;
export type GrupoRede = (typeof GRUPOS_REDE)[number];

export const ROTULOS_VINCULO: Record<VinculoRede, string> = {
  paciente: 'Paciente',
  familiar: 'Familiar',
  cuidador: 'Cuidador',
  responsavel_legal: 'Responsável legal',
  contato_emergencia: 'Contato de emergência',
  profissional: 'Profissional',
  responsavel_financeiro: 'Responsável financeiro',
};

export const ROTULOS_SERVICO: Record<ServicoRede, string> = {
  escola: 'Escola',
  clinica: 'Clínica',
  medico: 'Médico',
  terapia: 'Terapia',
  hospital: 'Hospital',
  assistencia_social: 'Assistência social',
  outro: 'Outro serviço',
};

export const ROTULOS_NATUREZA: Record<NaturezaVinculo, string> = {
  forte: 'Vínculo forte',
  fraco: 'Vínculo fraco',
  tensao: 'Vínculo com tensão',
};

export const ROTULOS_GRUPO: Record<GrupoRede, string> = {
  familia: 'Família',
  profissionais: 'Profissionais',
  servicos: 'Serviços',
};

export type PessoaRede = {
  id: string;
  nome: string;
  vinculos: readonly VinculoRede[];
  contato: string | null;
  observacao: string | null;
  /** Só a equipe vê. Nunca entra na projeção da família (decisão de 05/12/2026). */
  natureza?: NaturezaVinculo;
  /** Presente: a entrada é um serviço (escola, clínica…) e dispensa vínculo. */
  servico?: ServicoRede;
  /** Padrão falso; registro antigo sem o campo não é publicado. */
  publicar_familia?: true;
};

/** Grupo do ecomapa. `null`: só o próprio paciente, que fica no centro. Precedência:
 * serviço > profissional/cuidador > família. */
export function grupoDaPessoa(pessoa: Pick<PessoaRede, 'vinculos' | 'servico'>): GrupoRede | null {
  if (pessoa.servico) return 'servicos';
  if (pessoa.vinculos.some((v) => v === 'profissional' || v === 'cuidador')) return 'profissionais';
  if (pessoa.vinculos.some((v) => v !== 'paciente')) return 'familia';
  return null;
}

/** Rótulo curto do tipo: serviço, ou os vínculos. */
export function rotuloTipoPessoa(pessoa: Pick<PessoaRede, 'vinculos' | 'servico'>): string {
  const vinculos = pessoa.vinculos.map((v) => ROTULOS_VINCULO[v]);
  return [...(pessoa.servico ? [ROTULOS_SERVICO[pessoa.servico]] : []), ...vinculos].join(' · ');
}

/** O que a família recebe de uma pessoa publicada: nome, grupo e tipo de serviço. Nunca
 * natureza, contato, observação ou vínculos (decisão do dono de 05/12/2026). */
export const pessoaRedeFamiliaSchema = z
  .object({
    id: z.string().min(1).max(64),
    nome: z.string().min(1).max(200),
    grupo: z.enum(GRUPOS_REDE),
    servico: z.enum(SERVICOS_REDE).nullable(),
  })
  .strict();
export type PessoaRedeFamilia = z.output<typeof pessoaRedeFamiliaSchema>;

export const redeFamiliaSchema = z
  .object({ pessoas: pessoaRedeFamiliaSchema.array().max(100) })
  .strict();
export type RedeFamilia = z.output<typeof redeFamiliaSchema>;

export const caminhoRedeFamilia = '/api/familiar/pacientes/:paciente_id/rede';

/** Filtro no servidor: só quem a equipe publicou, sem os campos da equipe. */
export function projetarRedeFamilia(pessoas: readonly PessoaRede[]): RedeFamilia {
  return redeFamiliaSchema.parse({
    pessoas: pessoas.flatMap((pessoa) => {
      const grupo = grupoDaPessoa(pessoa);
      if (pessoa.publicar_familia !== true || !grupo) return [];
      return [{ id: pessoa.id, nome: pessoa.nome, grupo, servico: pessoa.servico ?? null }];
    }),
  });
}

/** Valida dados externos antes de persistir; não infere nem soma permissão. */
export function validarRedeCuidado(entrada: unknown): PessoaRede[] {
  const invalido = (): never => {
    throw new Error('Rede de cuidado inválida.');
  };
  const objeto = (valor: unknown): Record<string, unknown> => {
    if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) return invalido();
    return valor as Record<string, unknown>;
  };
  const texto = (valor: unknown, limite: number): string => {
    if (typeof valor !== 'string') return invalido();
    const limpo = valor.trim();
    if (limpo.length === 0 || limpo.length > limite) return invalido();
    return limpo;
  };
  const opcional = (valor: unknown, limite: number): string | null => {
    if (valor === undefined || valor === null) return null;
    if (typeof valor !== 'string') return invalido();
    const limpo = valor.trim();
    if (limpo.length === 0) return null;
    if (limpo.length > limite) return invalido();
    return limpo;
  };
  if (!Array.isArray(entrada)) return invalido();
  if (entrada.length > 100) return invalido();
  const ids = new Set<string>();
  return entrada.map((item): PessoaRede => {
    const pessoa = objeto(item);
    if (
      Object.keys(pessoa).some(
        (chave) =>
          ![
            'id',
            'nome',
            'vinculos',
            'contato',
            'observacao',
            'natureza',
            'servico',
            'publicar_familia',
          ].includes(chave),
      )
    )
      return invalido();
    const id = texto(pessoa.id, 64);
    if (ids.has(id)) return invalido();
    ids.add(id);
    const nome = texto(pessoa.nome, 200);
    const escolha = <T extends string>(valor: unknown, opcoes: readonly T[]): T | undefined => {
      if (valor === undefined || valor === null) return undefined;
      if (typeof valor !== 'string' || !(opcoes as readonly string[]).includes(valor))
        return invalido();
      return valor as T;
    };
    const natureza = escolha(pessoa.natureza, NATUREZAS_VINCULO);
    const servico = escolha(pessoa.servico, SERVICOS_REDE);
    if (![undefined, null, true, false].includes(pessoa.publicar_familia as never))
      return invalido();
    const vinculos = pessoa.vinculos;
    // Serviço dispensa vínculo; as demais entradas seguem FR-002 (ao menos um).
    if (
      !Array.isArray(vinculos) ||
      (vinculos.length === 0 && !servico) ||
      vinculos.length > VINCULOS_REDE.length
    )
      return invalido();
    const tipos = vinculos.map((vinculo) => {
      if (typeof vinculo !== 'string' || !(VINCULOS_REDE as readonly string[]).includes(vinculo))
        return invalido();
      return vinculo as VinculoRede;
    });
    if (new Set(tipos).size !== tipos.length) return invalido();
    return {
      id,
      nome,
      vinculos: tipos,
      contato: opcional(pessoa.contato, 200),
      observacao: opcional(pessoa.observacao, 1000),
      ...(natureza ? { natureza } : {}),
      ...(servico ? { servico } : {}),
      ...(pessoa.publicar_familia === true ? { publicar_familia: true as const } : {}),
    };
  });
}

/** Aplica a mesma validação do domínio na fronteira HTTP. */
export const redeCuidadoSchema = z.unknown().transform((entrada, ctx) => {
  try {
    return validarRedeCuidado(entrada);
  } catch {
    ctx.addIssue({ code: 'custom', message: 'Rede de cuidado inválida.' });
    return z.NEVER;
  }
});

const versaoRedeSchema = z.number().int().min(0).max(2_147_483_647);

export const salvarRedeCuidadoSchema = z
  .object({
    versao_esperada: versaoRedeSchema.max(2_147_483_646),
    pessoas: redeCuidadoSchema,
  })
  .strict();

export type SalvarRedeCuidado = z.output<typeof salvarRedeCuidadoSchema>;

/** Saída da rota: mapa corrente do paciente, ou nulo quando nada foi registrado. */
export const documentoRedeCuidadoSchema = z
  .object({ versao: versaoRedeSchema.min(1), conteudo: redeCuidadoSchema })
  .strict()
  .nullable();

export type DocumentoRedeCuidado = z.output<typeof documentoRedeCuidadoSchema>;
