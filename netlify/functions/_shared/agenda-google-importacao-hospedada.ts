import { z } from 'zod';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { SessaoImportacaoAgendaEncerrada } from '../../../supabase/functions/_shared/agenda-espelho/postgres.ts';
import { conferirAssinaturaProxy } from '../../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import {
  conferirTitular,
  evidenciasImportacao,
  prepararEtapaImportacao,
  type OperacaoImportacao,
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

export type AlvoImportacaoHospedada = Readonly<z.infer<typeof alvoSchema>>;

type Titular = Readonly<{ usuarioId: string; sessaoId: string }>;

export type SelecaoImportacaoHospedada = Readonly<{
  alvo: AlvoImportacaoHospedada;
  // Porta de composição. Nenhum chamador publicado fornece uma regra de Auth.
  conferirAuth?: (titular: Titular) => Promise<boolean>;
}>;

const atestado = Symbol('ingresso de importação');
type Ingresso = Readonly<{
  [atestado]: true;
  acao: 'conectar' | 'callback' | 'importacao';
}>;

export type ContextoImportacaoHospedada =
  | { readonly estado: 'incompativel' }
  | Readonly<{
      estado: 'validado';
      alvo: AlvoImportacaoHospedada;
      ingresso: Ingresso | null;
      conferirAuth: SelecaoImportacaoHospedada['conferirAuth'];
    }>;

// Na borda, após a assinatura comum e ainda com a URL original. Sem ler o corpo.
export async function prepararImportacaoHospedada(
  fonte: FonteDeConfiguracao,
  request: Request,
  selecao: SelecaoImportacaoHospedada,
): Promise<ContextoImportacaoHospedada> {
  const parse = alvoSchema.safeParse(selecao.alvo);
  if (!parse.success) return { estado: 'incompativel' };
  const alvo = Object.freeze(parse.data);
  const { origem, ref, hostPooler, revisaoDeploy } = alvo;
  const api = `https://${ref}.supabase.co`;
  const url = new URL(request.url);
  const prefixo = '/functions/v1/agenda-google/api/agenda/google/';
  if (
    origem.endsWith('.localhost') ||
    origem.includes('--') ||
    url.origin !== api ||
    url.username ||
    url.password ||
    url.hash ||
    !url.pathname.startsWith(prefixo) ||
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
    fonte.FFCM_VAULT_DB_PORT !== '6543' ||
    fonte.FFCM_VAULT_DB_NAME !== 'postgres' ||
    fonte.FFCM_VAULT_DB_USER !== `ffcmapp_vault_login.${ref}` ||
    !/^-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----\s*$/.test(
      fonte.FFCM_VAULT_DB_CA ?? '',
    )
  )
    return { estado: 'incompativel' };

  const acao = url.pathname.slice(prefixo.length);
  if (acao !== 'conectar' && acao !== 'callback' && acao !== 'importacao')
    return { estado: 'incompativel' };

  const pessoal =
    !request.headers.has('x-ffcm-agenda-institucional') &&
    (acao !== 'conectar' || request.headers.get('x-ffcm-agenda-importacao') === '1') &&
    (acao === 'callback'
      ? request.method === 'GET' &&
        /^importar_[\w-]{43}$/.test(url.searchParams.get('state') ?? '') &&
        url.searchParams.getAll('state').length === 1
      : request.method === 'POST' && !url.search && request.headers.get('origin') === origem);
  const assinado =
    pessoal &&
    (await conferirAssinaturaProxy(request, fonte, {
      funcao: 'agenda-google',
      padrao: `/api/agenda/google/${acao}`,
      origem,
      somentePrefixo: true,
    })) === 'valida';

  return Object.freeze({
    estado: 'validado',
    alvo,
    ingresso: assinado ? Object.freeze({ [atestado]: true as const, acao }) : null,
    conferirAuth: selecao.conferirAuth,
  });
}

export function destinoD8Confere(alvo: AlvoImportacaoHospedada, opcoes: unknown): boolean {
  const d8 = opcoes as Readonly<Record<string, unknown>> | undefined;
  return (
    d8 !== undefined &&
    d8.host === alvo.hostPooler &&
    d8.port === 6543 &&
    d8.database === 'postgres' &&
    d8.user === `ffcmapp_vault_login.${alvo.ref}` &&
    d8.tlsComCa === true
  );
}

export async function conferirInscricaoHospedada(
  contexto: Extract<ContextoImportacaoHospedada, { estado: 'validado' }>,
  titular: Titular,
  operacao: OperacaoImportacao,
  ler: () => Promise<unknown>,
  anterior?: string,
): Promise<string | null> {
  const { alvo, ingresso, conferirAuth } = contexto;
  const acao =
    operacao.etapa === 'inicio'
      ? 'conectar'
      : operacao.etapa === 'callback' || operacao.etapa === 'retorno'
        ? 'callback'
        : 'importacao';
  if (!ingresso?.[atestado] || ingresso.acao !== acao || !conferirAuth) return null;
  try {
    if (!(await conferirAuth(titular))) return null;
    const atual = prova.parse(await ler());
    const { inscricao } = atual.titular;
    const ponto = prepararEtapaImportacao(titular, operacao, atual.titular, anterior);
    if (
      !ponto ||
      atual.ref !== alvo.ref ||
      atual.revisaoDeploy !== alvo.revisaoDeploy ||
      ![atual.identidadeDedicada, atual.exclusaoEspelho].every(
        (registro) =>
          registro.inscricaoId === inscricao.inscricaoId &&
          registro.usuarioId === inscricao.usuarioId &&
          registro.concessaoId === inscricao.concessaoId,
      ) ||
      atual.identidadeDedicada.subjectVerificado !== inscricao.subject ||
      !conferirTitular(alvo.origem, ponto, atual.titular)
    )
      return null;
    return ponto.inscricaoId;
  } catch (erro) {
    if (erro instanceof SessaoImportacaoAgendaEncerrada) throw erro;
    return null;
  }
}
