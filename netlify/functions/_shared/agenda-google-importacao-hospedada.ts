import { z } from 'zod';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { conferirAssinaturaProxy } from '../../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import {
  conferirTitular,
  etapaImportacao,
  evidenciasImportacao,
} from './agenda-google-importacao-restricao.ts';

// Alvo fixado na composição revisada, nunca derivado do pedido ou da própria flag.
// Sem uma fonte transacional de exclusão do espelho, não há composição hospedada.
const alvoSchema = z.strictObject({
  origem: z.string().regex(/^https:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,63}$/),
  ref: z.string().regex(/^[a-z]{20}$/),
  hostPooler: z.string().regex(/^[a-z0-9-]+\.pooler\.supabase\.com$/),
  revisaoDeploy: z.string().regex(/^[A-Za-z0-9_-]{1,160}$/),
});
// Projeção do contrato da futura composição. Não autoriza nem despacha comandos.
export function revisoesEscritaHospedada(deploy: string) {
  const revisaoDeploy = z.literal(alvoSchema.shape.revisaoDeploy.parse(deploy));
  const revisao = z.string().min(1).max(256);
  return z.discriminatedUnion('acao', [
    z.strictObject({ acao: z.literal('importar'), revisaoDeploy, revisao }),
    z.strictObject({ acao: z.literal('atualizar'), revisaoDeploy, revisao, revisaoLocal: revisao }),
  ]);
}

const vinculo = { usuarioId: z.uuid(), concessaoId: z.uuid(), inscricaoId: z.uuid() };
const prova = z.strictObject({
  ref: alvoSchema.shape.ref,
  revisaoDeploy: alvoSchema.shape.revisaoDeploy,
  rpc: z.literal('agenda_importacao_piloto'),
  originalExecutavel: z.literal(false),
  inscricoesAtivas: z.literal(1),
  titular: evidenciasImportacao,
  // Atestação administrativa anterior ao OAuth Calendar, vinculada à inscrição.
  identidadeDedicada: z.strictObject({
    ...vinculo,
    subjectVerificado: z.string().min(1),
    exclusivaParaTeste: z.literal(true),
  }),
  exclusaoEspelho: z.strictObject({
    ...vinculo,
    selecao: z.literal(true),
    fila: z.literal(true),
    gatilhos: z.literal(true),
    cron: z.literal(true),
    retomada: z.literal(true),
  }),
});

type FonteAdministrada = Readonly<{
  alvo: z.infer<typeof alvoSchema>;
  destinoEfetivo: Readonly<{ host: string; port: number; user: string; database: string }>;
  ler: () => Promise<unknown>;
}>;

// Exclusivamente no servidor, antes de remover x-nf-sign. Operação vem da sessão,
// state/comprovante e verificação do ID token. Não recebe evidência do navegador.
export async function autorizarImportacaoHospedada(
  fonte: FonteDeConfiguracao,
  request: Request,
  operacao: z.infer<typeof etapaImportacao>,
  administrada?: FonteAdministrada,
): Promise<boolean> {
  if (!administrada || fonte.FFCM_AGENDA_IMPORTACAO_HOSPEDADA !== 'true') return false;
  try {
    const { origem, ref, hostPooler, revisaoDeploy } = alvoSchema.parse(administrada.alvo);
    if (origem.endsWith('.localhost') || origem.includes('--')) return false;
    const api = `https://${ref}.supabase.co`;
    const d8 = administrada.destinoEfetivo;
    if (
      new URL(origem).origin !== origem ||
      fonte.FFCM_APP_ORIGIN !== origem ||
      fonte.SUPABASE_URL !== api ||
      fonte.FFCM_SUPABASE_URL !== api ||
      fonte.DENO_DEPLOYMENT_ID !== revisaoDeploy ||
      fonte.FFCM_PILHA_SLOT ||
      fonte.FFCM_INTEGRACOES_STUB_URL ||
      fonte.FFCM_INTEGRACOES_REAIS_LOCAL ||
      fonte.FFCM_INTEGRACOES_SIMULADAS ||
      fonte.FFCM_AGENDA_IMPORTACAO_PILOTO ||
      fonte.FFCM_VAULT_DB_HOST !== hostPooler ||
      d8.host !== hostPooler ||
      fonte.FFCM_VAULT_DB_PORT !== '6543' ||
      d8.port !== 6543 ||
      fonte.FFCM_VAULT_DB_NAME !== 'postgres' ||
      d8.database !== 'postgres' ||
      fonte.FFCM_VAULT_DB_USER !== `ffcmapp_vault_login.${ref}` ||
      d8.user !== fonte.FFCM_VAULT_DB_USER ||
      !/^-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----\s*$/.test(
        fonte.FFCM_VAULT_DB_CA ?? '',
      )
    )
      return false;

    const ponto = etapaImportacao.parse(operacao);
    const funcao = 'agenda-google';
    const acao =
      ponto.etapa === 'inicio' ? 'conectar' : ponto.etapa === 'retorno' ? 'callback' : 'importacao';
    const padrao = `/api/agenda/google/${acao}`;
    const url = new URL(request.url);
    if (
      url.origin !== api ||
      url.pathname !== `/functions/v1/${funcao}${padrao}` ||
      request.headers.has('x-ffcm-agenda-institucional') ||
      (acao === 'conectar' && request.headers.get('x-ffcm-agenda-importacao') !== '1') ||
      (acao === 'callback'
        ? request.method !== 'GET' ||
          !/^importar_[\w-]{43}$/.test(url.searchParams.get('state') ?? '') ||
          url.searchParams.getAll('state').length !== 1
        : request.method !== 'POST' || url.search || request.headers.get('origin') !== origem) ||
      (await conferirAssinaturaProxy(request, fonte, {
        funcao,
        padrao,
        origem,
        somentePrefixo: true,
      })) !== 'valida'
    )
      return false;

    const atual = prova.parse(await administrada.ler());
    const { inscricao } = atual.titular;
    return (
      atual.ref === ref &&
      atual.revisaoDeploy === revisaoDeploy &&
      [atual.identidadeDedicada, atual.exclusaoEspelho].every(
        (registro) =>
          registro.inscricaoId === inscricao.inscricaoId &&
          registro.usuarioId === inscricao.usuarioId &&
          registro.concessaoId === inscricao.concessaoId,
      ) &&
      atual.identidadeDedicada.subjectVerificado === inscricao.subject &&
      conferirTitular(origem, ponto, atual.titular)
    );
  } catch {
    return false;
  }
}
