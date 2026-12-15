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
import {
  emitirProvaConviteFamiliar,
  enviarConviteFamiliarNativo,
} from './auth-nativo/enviar-convite-familiar.ts';
import {
  cifrarProvaComToken,
  conviteLinkAtivo,
  digestTokenLink,
  gerarTokenLink,
  urlDoLink,
  validadeDoLink,
} from './auth-nativo/link-convite-familiar.ts';
import { selarProvaConviteFamiliar } from './auth-nativo/prova-convite-familiar.ts';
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

/** Igualdade estrutural, sem depender da ordem das chaves da forma canônica. */
function mesmoValor(a: unknown, b: unknown): boolean {
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
  if (Array.isArray(a) || Array.isArray(b)) return false;
  const chavesA = Object.keys(a);
  return (
    chavesA.length === Object.keys(b).length &&
    chavesA.every(
      (chave) =>
        Object.hasOwn(b, chave) &&
        mesmoValor((a as Record<string, unknown>)[chave], (b as Record<string, unknown>)[chave]),
    )
  );
}

export type CanalConviteFamiliar = 'caixa' | 'link';
export type ResultadoEnvioFamiliar = {
  envio: 'enviado' | 'falha' | 'resultado_incerto';
  /** Só no canal de link, e só quando a tentativa foi gravada e concluída. Mostrado uma vez. */
  link?: { url: string; expira_em: string };
};

/** Caixa: só na pilha local com caixa descartável. Link: entradas próprias da Edge e do banco. */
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
  canal: CanalConviteFamiliar = 'caixa',
): Promise<ResultadoEnvioFamiliar> {
  const configuracaoLink = canal === 'link' ? conviteLinkAtivo(fonte) : undefined;
  if ((canal === 'caixa' ? !caixaConviteFamiliarLocal(fonte) : !configuracaoLink) || signal.aborted)
    throw new Error('Convite indisponível.');
  const tentativaId = contexto.tentativaId.toLowerCase();
  async function executar(
    acao: 'reservar' | 'concluir' | 'consultar' | 'destinatario' | 'vincular_prova' | 'vincular',
    detalhes: Record<string, unknown> = {},
  ) {
    const requestId = crypto.randomUUID();
    const link = acao === 'vincular';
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
      operacao: link ? 'api.convite_familiar_link' : 'api.reenvio_familiar',
    };
    const prova = resultadoAtestacaoSchema.parse(
      await cofre.atestador.atestarEntrada(metadados, entrada),
    );
    const dados = dadosAtestadoSchema.parse(JSON.parse(prova.dadosCanonicos));
    const assinada = JSON.parse(prova.entradaCanonica) as Record<string, unknown>;
    if (
      Object.keys(assinada).length !== Object.keys(entrada).length ||
      Object.entries(entrada).some(([campo, valor]) => !mesmoValor(assinada[campo], valor)) ||
      Object.entries(metadados).some(
        ([campo, valor]) => dados[campo as keyof typeof metadados] !== valor,
      )
    )
      throw new Error('Convite indisponível.');
    const resultado = await cliente
      .schema('api')
      .rpc(link ? 'convite_familiar_link_privado' : 'reenvio_familiar_privado', {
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
    // O link só aparece na resposta da própria geração: repetir não o devolve.
    if (recusado.data.codigo === 'tentativa_concluida') return { envio: await consultado() };
    if (recusado.data.codigo === 'envio_em_andamento') return { envio: 'resultado_incerto' };
    throw new Error('Convite indisponível.');
  }
  const reserva = reservaReenvioFamiliarSchema.parse(disponivel);
  if (
    reserva.convite_id !== contexto.conviteId.toLowerCase() ||
    reserva.tentativa_id !== tentativaId
  )
    throw new Error('Convite indisponível.');
  if (reserva.repeticao) return { envio: 'resultado_incerto' };
  let envio: 'enviado' | 'falha' | 'resultado_incerto';
  let link: ResultadoEnvioFamiliar['link'];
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
    const identificacao =
      destinatario.modo === 'nova'
        ? ({
            conviteId: reserva.convite_id,
            tentativaId,
            modo: 'nova',
            usuarioEsperado: destinatario.usuario_id,
            retomar: destinatario.retomar,
          } as const)
        : destinatario.modo === 'existente'
          ? ({
              conviteId: reserva.convite_id,
              tentativaId,
              modo: 'existente',
              usuarioEsperado: destinatario.usuario_id,
              entrada: destinatario.entrada,
            } as const)
          : undefined;
    if (configuracaoLink) {
      envio = 'falha';
      if (identificacao) {
        const expira = validadeDoLink(configuracaoLink, identificacao.modo);
        const prova = await emitirProvaConviteFamiliar(fonte, email, identificacao, expira, signal);
        if (prova) {
          const selada = await selarProvaConviteFamiliar(cofre.cifra, prova);
          const token = gerarTokenLink();
          const gravado = z.object({ ok: z.literal(true), expira_em: z.string() }).safeParse(
            await executar('vincular', {
              ...entradaDestinatario,
              usuario_id: prova.usuario_id,
              modo: prova.modo,
              expira_em: prova.expira_em,
              digest: await digestTokenLink(token),
              // O banco guarda o ticket só cifrado com o token: sem o link, não reabre.
              prova: await cifrarProvaComToken(token, selada),
            }),
          );
          if (gravado.success) {
            envio = 'enviado';
            link = {
              url: urlDoLink(configuracaoLink.origem, token).href,
              expira_em: new Date(gravado.data.expira_em).toISOString(),
            };
          }
        }
      }
    } else
      envio = !identificacao
        ? 'falha'
        : await enviarConviteFamiliarNativo(
            fonte,
            email,
            identificacao,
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
    link = undefined;
  }
  if (envio === 'resultado_incerto' || signal.aborted) return { envio: 'resultado_incerto' };
  try {
    const concluido = await executar('concluir', { enviado: envio === 'enviado' });
    if (
      typeof concluido !== 'object' ||
      concluido === null ||
      !('ok' in concluido) ||
      concluido.ok !== true
    )
      return { envio: 'resultado_incerto' };
    return link ? { envio, link } : { envio };
  } catch {
    return { envio: 'resultado_incerto' };
  }
}
