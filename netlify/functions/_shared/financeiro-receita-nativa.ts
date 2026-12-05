import type { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  avulsosSugeridosSchema,
  cobrancaLinhaSchema,
  competenciaSchema,
  contratoFamiliaLinhaSchema,
  extratoReceitaSchema,
  receitaCasoLinhasSchema,
  recebimentoLinhaSchema,
  registrarCobrancaSchema,
  registrarContratoFamiliaSchema,
  registrarRecebimentoSchema,
  retificarCobrancaSchema,
  retificarContratoFamiliaSchema,
  retificarRecebimentoSchema,
  type CobrancaVersao,
  type ContratoFamiliaVersao,
  type RecebimentoVersao,
} from '../../../packages/contracts/src/financeiro-receita.ts';
import type {
  AcaoFinanceira,
  CampoCifrado,
  MetadadosAadFinanceiro,
} from '../../../packages/contracts/src/rpc.ts';

/** J12a (FR-110). Comandos de contrato, cobrança e recebimento da família. */
export type ComandoReceita =
  | { operacao: 'consultarReceitaCaso'; paciente_id: string }
  | { operacao: 'sugerirAvulsos'; paciente_id: string; competencia: string }
  | { operacao: 'consultarExtratoReceita'; competencia: string }
  | ({ operacao: 'registrarContratoFamilia' } & z.infer<typeof registrarContratoFamiliaSchema>)
  | ({ operacao: 'retificarContratoFamilia' } & z.infer<typeof retificarContratoFamiliaSchema>)
  | ({ operacao: 'registrarCobranca' } & z.infer<typeof registrarCobrancaSchema>)
  | ({ operacao: 'retificarCobranca' } & z.infer<typeof retificarCobrancaSchema>)
  | ({ operacao: 'registrarRecebimento' } & z.infer<typeof registrarRecebimentoSchema>)
  | ({ operacao: 'retificarRecebimento' } & z.infer<typeof retificarRecebimentoSchema>);

export const ACOES_RECEITA: Record<ComandoReceita['operacao'], AcaoFinanceira> = {
  consultarReceitaCaso: 'api.consultar_receita_caso',
  sugerirAvulsos: 'api.sugerir_avulsos',
  consultarExtratoReceita: 'api.consultar_extrato_receita',
  registrarContratoFamilia: 'api.registrar_contrato_familia',
  retificarContratoFamilia: 'api.retificar_contrato_familia',
  registrarCobranca: 'api.registrar_cobranca',
  retificarCobranca: 'api.retificar_cobranca',
  registrarRecebimento: 'api.registrar_recebimento',
  retificarRecebimento: 'api.retificar_recebimento',
};

export const MUTACOES_RECEITA = new Set<string>([
  'registrarContratoFamilia',
  'retificarContratoFamilia',
  'registrarCobranca',
  'retificarCobranca',
  'registrarRecebimento',
  'retificarRecebimento',
]);

export function ehComandoReceita(comando: { operacao: string }): comando is ComandoReceita {
  return comando.operacao in ACOES_RECEITA;
}

type Codigo =
  | 'entrada_invalida'
  | 'nao_autenticado'
  | 'sem_permissao'
  | 'nao_encontrado'
  | 'conflito'
  | 'conflito_idempotencia'
  | 'servico_indisponivel'
  | 'pendencia_externa';
type Resultado<T> = { ok: true; dados: T; repeticao: boolean } | { ok: false; codigo: Codigo };

/** Ferramentas que a composição financeira já montou para esta requisição: chamada atestada,
 * cifra restrita ao AAD financeiro e digest de idempotência. Nada de autorização aqui. */
export type FerramentasReceita = {
  chamar<T>(
    acao: AcaoFinanceira,
    entrada: Record<string, unknown>,
    schema: z.ZodType<T>,
  ): Promise<Resultado<T>>;
  cifrar(texto: string, aad: MetadadosAadFinanceiro): Promise<CampoCifrado>;
  decifrar(valor: CampoCifrado, aad: MetadadosAadFinanceiro): Promise<string>;
  digestDe(comandoLogico: unknown): Promise<string>;
  chaveIdempotencia: string | undefined;
  /** Marca a mutação como iniciada: falha depois daqui vira pendência, nunca "pode repetir". */
  iniciar(): void;
};

type Tabela = 'financeiro.contrato_familia' | 'financeiro.cobranca' | 'financeiro.recebimento';
const aadDe = (tabela: Tabela, registroId: string, campo: string) =>
  ({ tabela, registro_id: registroId.toLowerCase(), campo, formato: 1 }) as MetadadosAadFinanceiro;

function semOperacao(comando: ComandoReceita): Record<string, unknown> {
  const { operacao: _despacho, ...resto } = comando;
  return resto;
}

export async function operarReceita(
  comando: ComandoReceita,
  f: FerramentasReceita,
): Promise<{ ok: true; dados: unknown } | { ok: false; codigo: Codigo }> {
  const acao = ACOES_RECEITA[comando.operacao];
  const abrir = async (valor: CampoCifrado | null, tabela: Tabela, id: string, campo: string) =>
    valor === null ? null : f.decifrar(valor, aadDe(tabela, id, campo));

  const abrirContrato = async (
    l: z.infer<typeof contratoFamiliaLinhaSchema>,
  ): Promise<ContratoFamiliaVersao> => ({
    contrato_id: l.contrato_id,
    paciente_id: l.paciente_id,
    valor_mensal_centavos: l.valor_mensal_centavos,
    valor_turno_avulso_centavos: l.valor_turno_avulso_centavos,
    vigencia_inicio: l.vigencia_inicio,
    vigencia_fim: l.vigencia_fim,
    dia_vencimento: l.dia_vencimento,
    versao: l.versao,
    motivo_retificacao: await abrir(
      l.motivo_retificacao_cifrado,
      'financeiro.contrato_familia',
      l.id,
      'motivo_retificacao',
    ),
    autor_usuario_id: l.autor_usuario_id,
    registrado_em: l.registrado_em,
  });
  const abrirCobranca = async (
    l: z.infer<typeof cobrancaLinhaSchema>,
  ): Promise<CobrancaVersao> => ({
    cobranca_id: l.cobranca_id,
    paciente_id: l.paciente_id,
    competencia: l.competencia,
    tipo: l.tipo,
    contrato_id: l.contrato_id,
    origem: l.origem_tipo && l.origem_id ? { tipo: l.origem_tipo, id: l.origem_id } : null,
    descricao: await abrir(l.descricao_cifrada, 'financeiro.cobranca', l.id, 'descricao'),
    valor_centavos: l.valor_centavos,
    vencimento: l.vencimento,
    cancelada: l.cancelada,
    versao: l.versao,
    motivo_retificacao: await abrir(
      l.motivo_retificacao_cifrado,
      'financeiro.cobranca',
      l.id,
      'motivo_retificacao',
    ),
    autor_usuario_id: l.autor_usuario_id,
    registrado_em: l.registrado_em,
  });
  const abrirRecebimento = async (
    l: z.infer<typeof recebimentoLinhaSchema>,
  ): Promise<RecebimentoVersao> => ({
    recebimento_id: l.recebimento_id,
    paciente_id: l.paciente_id,
    cobranca_id: l.cobranca_id,
    valor_centavos: l.valor_centavos,
    data: l.data,
    forma: l.forma,
    referencia: await abrir(l.referencia_cifrada, 'financeiro.recebimento', l.id, 'referencia'),
    cancelado: l.cancelado,
    versao: l.versao,
    motivo_retificacao: await abrir(
      l.motivo_retificacao_cifrado,
      'financeiro.recebimento',
      l.id,
      'motivo_retificacao',
    ),
    autor_usuario_id: l.autor_usuario_id,
    registrado_em: l.registrado_em,
  });

  /** Escrita comum: digest do comando lógico (texto aberto), entrada com textos cifrados,
   * e conferência de que a linha devolvida é a desta tentativa. */
  const escrever = async <T extends { id: string }>(
    logico: Record<string, unknown>,
    entrada: Record<string, unknown>,
    linhaId: string,
    schema: z.ZodType<T>,
  ): Promise<Resultado<T>> => {
    const digest = await f.digestDe({ operacao: acao, ...logico });
    f.iniciar();
    const r = await f.chamar(
      acao,
      {
        ...entrada,
        chave_idempotencia: f.chaveIdempotencia,
        digest_idempotencia: digest,
        auditoria_id: crypto.randomUUID(),
      },
      schema,
    );
    if (r.ok && r.dados.id.toLowerCase() !== linhaId) throw new Error();
    return r;
  };

  switch (comando.operacao) {
    case 'consultarReceitaCaso': {
      const paciente = uuidSchema.parse(comando.paciente_id).toLowerCase();
      const r = await f.chamar(acao, { paciente_id: paciente }, receitaCasoLinhasSchema);
      if (!r.ok) return r;
      if (
        [...r.dados.contratos, ...r.dados.cobrancas, ...r.dados.recebimentos].some(
          (l) => l.paciente_id.toLowerCase() !== paciente,
        )
      )
        throw new Error();
      return {
        ok: true,
        dados: {
          contratos: await Promise.all(r.dados.contratos.map(abrirContrato)),
          cobrancas: await Promise.all(r.dados.cobrancas.map(abrirCobranca)),
          recebimentos: await Promise.all(r.dados.recebimentos.map(abrirRecebimento)),
        },
      };
    }
    case 'sugerirAvulsos': {
      const r = await f.chamar(
        acao,
        {
          paciente_id: uuidSchema.parse(comando.paciente_id).toLowerCase(),
          competencia: competenciaSchema.parse(comando.competencia),
        },
        avulsosSugeridosSchema,
      );
      return r.ok ? { ok: true, dados: r.dados } : r;
    }
    case 'consultarExtratoReceita': {
      const competencia = competenciaSchema.parse(comando.competencia);
      const r = await f.chamar(acao, { competencia }, extratoReceitaSchema);
      if (!r.ok) return r;
      if (r.dados.competencia !== competencia) throw new Error();
      return { ok: true, dados: r.dados };
    }
    case 'registrarContratoFamilia': {
      const d = registrarContratoFamiliaSchema.parse(semOperacao(comando));
      const id = d.contrato_id.toLowerCase();
      const campos = {
        contrato_id: id,
        paciente_id: d.paciente_id.toLowerCase(),
        valor_mensal_centavos: d.valor_mensal_centavos,
        valor_turno_avulso_centavos: d.valor_turno_avulso_centavos,
        vigencia_inicio: d.vigencia_inicio,
        vigencia_fim: d.vigencia_fim,
        dia_vencimento: d.dia_vencimento,
      };
      const r = await escrever(campos, campos, id, contratoFamiliaLinhaSchema);
      return r.ok ? { ok: true, dados: await abrirContrato(r.dados) } : r;
    }
    case 'retificarContratoFamilia': {
      const d = retificarContratoFamiliaSchema.parse(semOperacao(comando));
      const linha = d.retificacao_id.toLowerCase();
      const campos = {
        contrato_id: d.contrato_id.toLowerCase(),
        retificacao_id: linha,
        valor_mensal_centavos: d.valor_mensal_centavos,
        valor_turno_avulso_centavos: d.valor_turno_avulso_centavos,
        vigencia_inicio: d.vigencia_inicio,
        vigencia_fim: d.vigencia_fim,
        dia_vencimento: d.dia_vencimento,
      };
      const r = await escrever(
        { ...campos, motivo: d.motivo },
        {
          ...campos,
          motivo_retificacao_cifrado: await f.cifrar(
            d.motivo,
            aadDe('financeiro.contrato_familia', linha, 'motivo_retificacao'),
          ),
        },
        linha,
        contratoFamiliaLinhaSchema,
      );
      return r.ok ? { ok: true, dados: await abrirContrato(r.dados) } : r;
    }
    case 'registrarCobranca': {
      const d = registrarCobrancaSchema.parse(semOperacao(comando));
      const id = d.cobranca_id.toLowerCase();
      const campos = {
        cobranca_id: id,
        paciente_id: d.paciente_id.toLowerCase(),
        competencia: d.competencia,
        tipo: d.tipo,
        contrato_id: d.contrato_id?.toLowerCase() ?? null,
        origem_tipo: d.origem?.tipo ?? null,
        origem_id: d.origem?.id.toLowerCase() ?? null,
        valor_centavos: d.valor_centavos,
        vencimento: d.vencimento,
      };
      const r = await escrever(
        { ...campos, descricao: d.descricao },
        {
          ...campos,
          descricao_cifrada:
            d.descricao === null
              ? null
              : await f.cifrar(d.descricao, aadDe('financeiro.cobranca', id, 'descricao')),
        },
        id,
        cobrancaLinhaSchema,
      );
      return r.ok ? { ok: true, dados: await abrirCobranca(r.dados) } : r;
    }
    case 'retificarCobranca': {
      const d = retificarCobrancaSchema.parse(semOperacao(comando));
      const linha = d.retificacao_id.toLowerCase();
      const campos = {
        cobranca_id: d.cobranca_id.toLowerCase(),
        retificacao_id: linha,
        valor_centavos: d.valor_centavos,
        vencimento: d.vencimento,
        cancelada: d.cancelada,
      };
      const r = await escrever(
        { ...campos, descricao: d.descricao, motivo: d.motivo },
        {
          ...campos,
          descricao_cifrada:
            d.descricao === null
              ? null
              : await f.cifrar(d.descricao, aadDe('financeiro.cobranca', linha, 'descricao')),
          motivo_retificacao_cifrado: await f.cifrar(
            d.motivo,
            aadDe('financeiro.cobranca', linha, 'motivo_retificacao'),
          ),
        },
        linha,
        cobrancaLinhaSchema,
      );
      return r.ok ? { ok: true, dados: await abrirCobranca(r.dados) } : r;
    }
    case 'registrarRecebimento': {
      const d = registrarRecebimentoSchema.parse(semOperacao(comando));
      const id = d.recebimento_id.toLowerCase();
      const campos = {
        recebimento_id: id,
        paciente_id: d.paciente_id.toLowerCase(),
        cobranca_id: d.cobranca_id?.toLowerCase() ?? null,
        valor_centavos: d.valor_centavos,
        data: d.data,
        forma: d.forma,
      };
      const r = await escrever(
        { ...campos, referencia: d.referencia },
        {
          ...campos,
          referencia_cifrada:
            d.referencia === null
              ? null
              : await f.cifrar(d.referencia, aadDe('financeiro.recebimento', id, 'referencia')),
        },
        id,
        recebimentoLinhaSchema,
      );
      return r.ok ? { ok: true, dados: await abrirRecebimento(r.dados) } : r;
    }
    case 'retificarRecebimento': {
      const d = retificarRecebimentoSchema.parse(semOperacao(comando));
      const linha = d.retificacao_id.toLowerCase();
      const campos = {
        recebimento_id: d.recebimento_id.toLowerCase(),
        retificacao_id: linha,
        cobranca_id: d.cobranca_id?.toLowerCase() ?? null,
        valor_centavos: d.valor_centavos,
        data: d.data,
        forma: d.forma,
        cancelado: d.cancelado,
      };
      const r = await escrever(
        { ...campos, referencia: d.referencia, motivo: d.motivo },
        {
          ...campos,
          referencia_cifrada:
            d.referencia === null
              ? null
              : await f.cifrar(d.referencia, aadDe('financeiro.recebimento', linha, 'referencia')),
          motivo_retificacao_cifrado: await f.cifrar(
            d.motivo,
            aadDe('financeiro.recebimento', linha, 'motivo_retificacao'),
          ),
        },
        linha,
        recebimentoLinhaSchema,
      );
      return r.ok ? { ok: true, dados: await abrirRecebimento(r.dados) } : r;
    }
  }
}
