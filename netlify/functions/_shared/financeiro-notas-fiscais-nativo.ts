import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  metaAnexoFiscalSchema,
  notasFiscaisSchema,
  referenciaDriveFiscalSchema,
  type ConsultaNotasFiscais,
  type RegistrarNotaFiscal,
} from '../../../packages/contracts/src/financeiro-notas-fiscais.ts';
import type { FerramentasReceita } from './financeiro-receita-nativa.ts';
import type { PortaDrive } from './google-drive.ts';

export type ComandoNotasFiscais =
  | ({ operacao: 'listarNotasFiscais' } & ConsultaNotasFiscais)
  | { operacao: 'lerAnexoFiscal'; nota_id: string }
  | (Omit<RegistrarNotaFiscal, 'anexo'> & {
      operacao: 'registrarNotaFiscal';
      mime_type: RegistrarNotaFiscal['anexo']['mime_type'];
      bytes: Uint8Array;
    });

export type DriveFiscal = {
  porta: PortaDrive;
  pastaRaiz: string;
  pastaClinica?: string;
};

export const ACOES_NOTAS_FISCAIS = {
  listarNotasFiscais: 'api.listar_notas_fiscais',
  lerAnexoFiscal: 'api.consultar_anexo_nota_fiscal',
  registrarNotaFiscal: 'api.registrar_nota_fiscal',
} as const;

const notaInternaSchema = z
  .object({
    id: uuidSchema.nullable(),
    drive_file_id: referenciaDriveFiscalSchema.nullable(),
    pasta_raiz: referenciaDriveFiscalSchema.nullable(),
  })
  .strict();

async function sha256(bytes: Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function exigirPrivado(porta: PortaDrive, id: string) {
  if ((await porta.consultarCompartilhamento?.(id, 'somente_servico')) !== 'somente_servico')
    throw new Error('Audiência do Drive fiscal indisponível.');
}

export async function operarNotasFiscais(
  comando: ComandoNotasFiscais,
  {
    chamar,
    digestDe,
    chaveIdempotencia,
    iniciar,
  }: Pick<FerramentasReceita, 'chamar' | 'digestDe' | 'chaveIdempotencia' | 'iniciar'>,
  carregarDrive: () => Promise<DriveFiscal>,
) {
  const { operacao, ...campos } = comando;
  if (operacao === 'listarNotasFiscais') {
    return await chamar(ACOES_NOTAS_FISCAIS.listarNotasFiscais, campos, notasFiscaisSchema);
  }
  if (operacao === 'lerAnexoFiscal') {
    const consultar = () =>
      chamar(ACOES_NOTAS_FISCAIS.lerAnexoFiscal, campos, metaAnexoFiscalSchema);
    const antes = await consultar();
    if (!antes.ok) return antes;
    const { porta } = await carregarDrive();
    const anexo = antes.dados;
    await exigirPrivado(porta, anexo.drive_file_id);
    const bytes = await porta.obter?.(anexo.drive_file_id, anexo.tamanho_bytes);
    if (bytes?.byteLength !== anexo.tamanho_bytes || (await sha256(bytes)) !== anexo.sha256)
      return { ok: false as const, codigo: 'servico_indisponivel' as const };
    const depois = await consultar();
    if (!depois.ok) return depois;
    if (depois.dados.drive_file_id !== anexo.drive_file_id || depois.dados.sha256 !== anexo.sha256)
      return { ok: false as const, codigo: 'sem_permissao' as const };
    return { ok: true as const, dados: bytes };
  }
  const { bytes, vinculo, ...nota } = comando;
  const dadosNota = {
    numero: nota.numero,
    emitida_em: nota.emitida_em,
    valor_centavos: nota.valor_centavos,
    mime_type: nota.mime_type,
    ...vinculo,
    tamanho_bytes: bytes.byteLength,
    sha256: await sha256(bytes),
  };
  const entrada = {
    ...dadosNota,
    chave_idempotencia: chaveIdempotencia,
    digest_idempotencia: await digestDe(dadosNota),
  };
  const previa = await chamar('api.preautorizar_nota_fiscal', entrada, notaInternaSchema);
  if (!previa.ok) return previa;
  if (previa.dados.id) return { ok: true as const, dados: { id: previa.dados.id } };

  const { porta, pastaRaiz, pastaClinica } = await carregarDrive();
  const drive = await porta.identificarDriveDaPasta?.(pastaRaiz);
  if (
    drive !== pastaRaiz ||
    (pastaClinica && (await porta.identificarDriveDaPasta?.(pastaClinica)) === drive)
  )
    throw new Error('Raiz fiscal fora do Drive dedicado.');
  await exigirPrivado(porta, pastaRaiz);
  iniciar();
  let reservado = previa.dados;
  if (!reservado.drive_file_id) {
    const candidato = referenciaDriveFiscalSchema.parse(await porta.gerarId?.());
    const reserva = await chamar(
      'api.reservar_anexo_nota_fiscal',
      {
        ...entrada,
        drive_file_id: candidato,
        pasta_raiz: pastaRaiz,
      },
      notaInternaSchema,
    );
    if (!reserva.ok) return reserva;
    reservado = reserva.dados;
    if (reservado.id) return { ok: true as const, dados: { id: reservado.id } };
  }
  if (!reservado.drive_file_id || reservado.pasta_raiz !== pastaRaiz)
    throw new Error('A reserva fiscal pertence a outra pasta.');
  const arquivo = reservado.drive_file_id;
  const envio = await porta.enviar({
    nome: arquivo,
    tipo: nota.mime_type,
    bytes,
    pastaRaiz,
    idReservado: arquivo,
  });
  if (envio.file_id !== arquivo) throw new Error();
  await exigirPrivado(porta, arquivo);
  if (envio.repetido) {
    const guardado = await porta.obter?.(arquivo, dadosNota.tamanho_bytes);
    if (
      guardado?.byteLength !== dadosNota.tamanho_bytes ||
      (await sha256(guardado)) !== dadosNota.sha256
    )
      throw new Error('O anexo reservado diverge do original.');
  }
  const registro = await chamar(
    ACOES_NOTAS_FISCAIS.registrarNotaFiscal,
    {
      ...entrada,
      drive_file_id: arquivo,
      pasta_raiz: pastaRaiz,
    },
    notaInternaSchema,
  );
  if (!registro.ok) return registro;
  if (!registro.dados.id || registro.dados.drive_file_id !== arquivo) throw new Error();
  return { ok: true as const, dados: { id: registro.dados.id } };
}
