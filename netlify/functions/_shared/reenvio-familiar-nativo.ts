import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  dadosAtestadoSchema,
  reservaReenvioFamiliarSchema,
  resultadoAtestacaoSchema,
} from '../../../packages/contracts/src/rpc.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { z } from 'zod';
import { caixaConviteFamiliarLocal } from './auth-nativo/caixa-convite-familiar-local.ts';
import { enviarConviteFamiliarNativo } from './auth-nativo/enviar-convite-familiar.ts';
import type { carregarCofreNativo } from './cofre-nativo.ts';
import { metadadosAtestadoNativo } from './compor-pacientes-nativo.ts';

type Cliente = ReturnType<typeof criarContextoAuthNativo>['cliente'];
type Cofre = Awaited<ReturnType<typeof carregarCofreNativo>>;

const destinatarioSchema = z.discriminatedUnion('modo', [
  z.strictObject({
    ok: z.literal(true),
    modo: z.literal('nova'),
    usuario_id: uuidSchema.optional(),
    retomar: z.literal(true).optional(),
  }),
  z.strictObject({
    ok: z.literal(true),
    modo: z.literal('existente'),
    usuario_id: uuidSchema,
    entrada: z.enum(['familiar', 'interno']),
  }),
  z.strictObject({ ok: z.literal(true), modo: z.literal('inelegivel') }),
]);

/** O fluxo fica disponível apenas na pilha local com caixa descartável. */
export async function reenviarFamiliarNativo(
  cliente: Cliente,
  cofre: Cofre,
  fonte: FonteDeConfiguracao,
  contexto: {
    usuarioId: string;
    sessaoId: string;
    conviteId: string;
    tentativaId: string;
    keyId: string;
  },
  signal: AbortSignal,
): Promise<'enviado' | 'falha' | 'resultado_incerto'> {
  if (!caixaConviteFamiliarLocal(fonte) || signal.aborted) throw new Error('Convite indisponível.');
  const tentativaId = contexto.tentativaId.toLowerCase();
  async function executar(
    acao: 'reservar' | 'concluir' | 'consultar' | 'destinatario' | 'vincular_prova',
    detalhes: Record<string, string | boolean> = {},
  ) {
    const requestId = crypto.randomUUID();
    const entrada = {
      request_id: requestId,
      convite_id: contexto.conviteId.toLowerCase(),
      tentativa_id: tentativaId,
      acao,
      ...detalhes,
    };
    const metadados = {
      ...metadadosAtestadoNativo(contexto.keyId, requestId, Date.now()),
      usuario_id: contexto.usuarioId.toLowerCase(),
      session_id: contexto.sessaoId.toLowerCase(),
      operacao: 'api.reenvio_familiar',
    };
    const prova = resultadoAtestacaoSchema.parse(
      await cofre.atestador.atestarEntrada(metadados, entrada),
    );
    const dados = dadosAtestadoSchema.parse(JSON.parse(prova.dadosCanonicos));
    const assinada = JSON.parse(prova.entradaCanonica) as Record<string, unknown>;
    if (
      Object.keys(assinada).length !== Object.keys(entrada).length ||
      Object.entries(entrada).some(([campo, valor]) => assinada[campo] !== valor) ||
      Object.entries(metadados).some(
        ([campo, valor]) => dados[campo as keyof typeof metadados] !== valor,
      )
    )
      throw new Error('Convite indisponível.');
    const resultado = await cliente.schema('api').rpc('reenvio_familiar_privado', {
      p_transporte: {
        entrada: { ...assinada, atestado: { ...dados, mac: prova.atestado.mac } },
        entrada_canonica: prova.entradaCanonica,
        dados_canonicos: prova.dadosCanonicos,
      },
    });
    if (resultado.error) throw new Error('Convite indisponível.');
    return resultado.data as unknown;
  }
  const consultado = async () => {
    const resultado = z.object({ estado: z.string() }).safeParse(await executar('consultar'));
    const estado = resultado.data?.estado;
    return estado === 'enviado' || estado === 'falha' ? estado : ('resultado_incerto' as const);
  };
  const disponivel = await executar('reservar');
  const recusado = z.object({ ok: z.literal(false), codigo: z.string() }).safeParse(disponivel);
  if (recusado.success) {
    if (recusado.data.codigo === 'tentativa_concluida') return consultado();
    if (recusado.data.codigo === 'envio_em_andamento') return 'resultado_incerto';
    throw new Error('Convite indisponível.');
  }
  const reserva = reservaReenvioFamiliarSchema.parse(disponivel);
  if (
    reserva.convite_id !== contexto.conviteId.toLowerCase() ||
    reserva.tentativa_id !== tentativaId
  )
    throw new Error('Convite indisponível.');
  if (reserva.repeticao) return 'resultado_incerto';
  let envio: 'enviado' | 'falha' | 'resultado_incerto';
  try {
    const email = await cofre.cifra.decifrar(reserva.email_cifrado, {
      tabela: 'identidade.convite_familiar',
      registro_id: reserva.convite_id,
      campo: 'email',
      formato: 1,
    });
    const entradaDestinatario = {
      email,
      email_hmac: await cofre.cifra.calcularHmac(`email-concessao:${email}`),
    };
    const destinatario = destinatarioSchema.parse(
      await executar('destinatario', entradaDestinatario),
    );
    envio =
      destinatario.modo === 'inelegivel'
        ? 'falha'
        : await enviarConviteFamiliarNativo(
            fonte,
            email,
            {
              conviteId: reserva.convite_id,
              tentativaId,
              ...(destinatario.modo === 'nova'
                ? {
                    modo: 'nova',
                    usuarioEsperado: destinatario.usuario_id,
                    retomar: destinatario.retomar,
                  }
                : {
                    modo: 'existente',
                    usuarioEsperado: destinatario.usuario_id,
                    entrada: destinatario.entrada,
                  }),
            },
            cofre.cifra,
            async ({ usuario_id, modo, expira_em }) => {
              const resultado = await executar('vincular_prova', {
                ...entradaDestinatario,
                usuario_id,
                modo,
                expira_em,
              });
              z.object({ ok: z.literal(true) }).parse(resultado);
            },
            signal,
          );
  } catch {
    // Erros antes da entrega não precisam ser tratados como confirmação.
    envio = 'falha';
  }
  if (envio === 'resultado_incerto' || signal.aborted) return 'resultado_incerto';
  try {
    const concluido = await executar('concluir', { enviado: envio === 'enviado' });
    if (
      typeof concluido !== 'object' ||
      concluido === null ||
      !('ok' in concluido) ||
      concluido.ok !== true
    )
      return 'resultado_incerto';
    return envio;
  } catch {
    return 'resultado_incerto';
  }
}
