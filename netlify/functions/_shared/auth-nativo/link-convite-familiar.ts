import {
  type ProvaConviteFamiliar,
  provaConviteFamiliarSchema,
} from '../../../../packages/contracts/src/identidade.ts';
import type { ConexaoCofrePostgres } from '../../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../../../supabase/functions/_shared/configuracao.ts';
import { caixaConviteFamiliarLocal } from './caixa-convite-familiar-local.ts';
import { carregarConfiguracaoAuthNativo } from './cliente.ts';

/** Teto do link, também conferido no banco (`identidade.convite_familiar_link`). */
export const HORAS_MAXIMAS_LINK = 24;
/** Padrão do Supabase Auth para OTP de e-mail quando a configuração não é informada. */
const OTP_PADRAO_SEGUNDOS = 3600;

function inteiroEntre(valor: string | undefined, padrao: number, minimo: number, maximo: number) {
  if (valor === undefined) return padrao;
  if (!/^\d{1,6}$/.test(valor)) return minimo;
  return Math.min(maximo, Math.max(minimo, Number(valor)));
}

/**
 * Convite da família por link copiável (sem e-mail). Fica fechado sem as duas entradas da Edge
 * (`FFCM_CONVITE_FAMILIAR_ATIVO` e `FFCM_CONVITE_FAMILIAR_LINK_ATIVO`) e sem origem de aplicativo
 * válida; o banco tem o próprio interruptor (`ffcm.convite_familiar.link_ativo`).
 *
 * Validade: `FFCM_CONVITE_FAMILIAR_LINK_HORAS` (padrão e teto 24). Para conta nova o link carrega
 * o token nativo do Auth, que vence pelo OTP do projeto: `FFCM_AUTH_OTP_VALIDADE_SEGUNDOS` informa
 * esse valor (padrão 3600, o do Supabase) e a validade efetiva é o menor dos dois.
 */
export function conviteLinkAtivo(fonte: FonteDeConfiguracao) {
  if (
    fonte.FFCM_CONVITE_FAMILIAR_ATIVO !== 'true' ||
    fonte.FFCM_CONVITE_FAMILIAR_LINK_ATIVO !== 'true'
  )
    return;
  let origem: string;
  try {
    origem = carregarConfiguracaoAuthNativo(fonte).origem;
  } catch {
    return;
  }
  return {
    origem,
    segundosLink:
      inteiroEntre(
        fonte.FFCM_CONVITE_FAMILIAR_LINK_HORAS,
        HORAS_MAXIMAS_LINK,
        1,
        HORAS_MAXIMAS_LINK,
      ) * 3600,
    segundosOtp: inteiroEntre(
      fonte.FFCM_AUTH_OTP_VALIDADE_SEGUNDOS,
      OTP_PADRAO_SEGUNDOS,
      60,
      86400,
    ),
  };
}

/** Validade efetiva do link para o modo da conta. */
export function validadeDoLink(
  configuracao: NonNullable<ReturnType<typeof conviteLinkAtivo>>,
  modo: 'nova' | 'existente',
  agora = Date.now(),
): Date {
  const segundos =
    modo === 'nova'
      ? Math.min(configuracao.segundosLink, configuracao.segundosOtp)
      : configuracao.segundosLink;
  // Folga para o relógio do banco: o teto de 24 h é conferido lá.
  return new Date(agora + segundos * 1000 - 5000);
}

/** Algum canal do convite aberto: a caixa local de bancada ou o link copiável. */
export function conviteFamiliarAberto(fonte: FonteDeConfiguracao): boolean {
  return Boolean(caixaConviteFamiliarLocal(fonte) || conviteLinkAtivo(fonte));
}

export const tokenLinkSchema = /^[A-Za-z0-9_-]{43}$/;

/** 256 bits do gerador do sistema, em base64url. Só o SHA-256 vai ao banco. */
export function gerarTokenLink(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function digestTokenLink(token: string): Promise<string> {
  const hash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)),
  );
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
const deBase64url = (texto: string) =>
  Uint8Array.from(atob(texto.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

export type ProvaCifradaComToken = { formato: 1; nonce: string; ciphertext: string };

/** Chave AES-GCM derivada do token do link (HKDF-SHA256, sal = convite). Só quem tem o link a
 * recalcula: o banco guarda o ticket cifrado com ela e nunca o ticket reapresentável. */
async function chaveDoToken(token: string, conviteId: string) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(token),
    'HKDF',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode(conviteId),
      info: new TextEncoder().encode('ffcm.convite_link.prova.v1'),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function cifrarProvaComToken(
  token: string,
  prova: ProvaConviteFamiliar,
): Promise<ProvaCifradaComToken> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const texto = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: new TextEncoder().encode(prova.convite_id) },
    await chaveDoToken(token, prova.convite_id),
    new TextEncoder().encode(JSON.stringify(prova)),
  );
  return { formato: 1, nonce: base64url(nonce), ciphertext: base64url(new Uint8Array(texto)) };
}

export async function abrirProvaComToken(
  token: string,
  conviteId: string,
  envelope: unknown,
): Promise<ProvaConviteFamiliar | null> {
  try {
    if (
      !envelope ||
      typeof envelope !== 'object' ||
      !('nonce' in envelope) ||
      !('ciphertext' in envelope) ||
      typeof envelope.nonce !== 'string' ||
      typeof envelope.ciphertext !== 'string'
    )
      return null;
    const texto = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: deBase64url(envelope.nonce),
        additionalData: new TextEncoder().encode(conviteId),
      },
      await chaveDoToken(token, conviteId),
      deBase64url(envelope.ciphertext),
    );
    const prova = provaConviteFamiliarSchema.safeParse(JSON.parse(new TextDecoder().decode(texto)));
    return prova.success && prova.data.convite_id === conviteId ? prova.data : null;
  } catch {
    return null;
  }
}

export function urlDoLink(origem: string, token: string): URL {
  const url = new URL('/convite-familiar/', origem);
  url.hash = new URLSearchParams({ c: token }).toString();
  return url;
}

/**
 * Troca o token pelo ticket selado da tentativa vigente. Sem sessão: o executor interno do cofre
 * só alcança a função de resgate, que tem teto por minuto e audita sem token nem digest.
 */
export async function resgatarLinkConviteFamiliar(
  pool: ConexaoCofrePostgres,
  token: string,
  requestId: string,
): Promise<{ estado: 'ok'; prova: unknown } | { estado: 'recusado' | 'limite' }> {
  if (!tokenLinkSchema.test(token)) return { estado: 'recusado' };
  const digest = await digestTokenLink(token);
  const cliente = await pool.connect();
  let descartar = true;
  try {
    await cliente.query('BEGIN');
    await cliente.query("SET LOCAL statement_timeout = '5s'");
    await cliente.query('SET LOCAL ROLE ffcmapp_vault_executor');
    const consulta = await cliente.query<{ dados: unknown }>(
      'select identidade.resgatar_link_convite_familiar($1::text, $2::uuid) as dados',
      [digest, requestId],
    );
    await cliente.query('COMMIT');
    descartar = false;
    const dados = consulta.rows[0]?.dados;
    if (dados && typeof dados === 'object' && 'limite' in dados) return { estado: 'limite' };
    if (
      !dados ||
      typeof dados !== 'object' ||
      !('convite_id' in dados) ||
      typeof dados.convite_id !== 'string' ||
      !('prova' in dados)
    )
      return { estado: 'recusado' };
    const prova = await abrirProvaComToken(token, dados.convite_id, dados.prova);
    return prova ? { estado: 'ok', prova } : { estado: 'recusado' };
  } finally {
    await cliente.release(descartar);
  }
}

/** Com a chave do banco desligada, o ticket que veio de link também não ativa (achado 3). */
export async function linkConviteFamiliarFechado(
  pool: ConexaoCofrePostgres,
  conviteId: string,
  tentativaId: string,
): Promise<boolean> {
  const cliente = await pool.connect();
  let descartar = true;
  try {
    await cliente.query('BEGIN READ ONLY');
    await cliente.query("SET LOCAL statement_timeout = '5s'");
    await cliente.query('SET LOCAL ROLE ffcmapp_vault_executor');
    const consulta = await cliente.query<{ fechado: boolean }>(
      'select identidade.link_convite_familiar_fechado($1::uuid, $2::uuid) as fechado',
      [conviteId, tentativaId],
    );
    await cliente.query('COMMIT');
    descartar = false;
    return consulta.rows[0]?.fechado !== false;
  } finally {
    await cliente.release(descartar);
  }
}
