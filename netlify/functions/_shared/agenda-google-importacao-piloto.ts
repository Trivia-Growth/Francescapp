import { z } from 'zod';
import ambientes from '../../../config/ambientes.json' with { type: 'json' };
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { resolverUrlIntegracao } from '../../../supabase/functions/_shared/integracao-url.ts';

const campos = {
  ativo: z.literal(true),
  origem: z.string(),
};
const pilotoSchema = z.union([
  z.strictObject({ ...campos, ref: z.literal('local') }),
  z.strictObject({
    ...campos,
    ref: z.string().regex(/^[a-z]{20}$/),
    hostPooler: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.pooler\.supabase\.com$/),
  }),
]);
const producao = new URL(ambientes.contextos.production.origem);
const loopback = (host: string) => host === 'localhost' || host === '127.0.0.1';
const portasPoolerLocal = new Set(['55425', '55445', '55465', '55485']);
const caPem = /^-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----$/;

type DestinoD8 = { host: string; port: number; user: string; database: string };
type Piloto =
  | { estado: 'desligado' }
  | { estado: 'incompativel' }
  | { estado: 'configurado'; destino: DestinoD8 };

export function lerPilotoImportacaoAgenda(fonte: FonteDeConfiguracao, origem: string): Piloto {
  let declaracao: z.infer<typeof pilotoSchema>;
  try {
    const piloto = pilotoSchema.safeParse(
      JSON.parse(fonte.FFCM_AGENDA_IMPORTACAO_PILOTO ?? 'null'),
    );
    if (!piloto.success || piloto.data.origem !== origem) return { estado: 'desligado' };
    declaracao = piloto.data;
    const site = new URL(origem);
    if (
      site.protocol !== 'https:' ||
      site.hostname === producao.hostname ||
      site.hostname.endsWith(`--${producao.hostname}`)
    )
      return { estado: 'desligado' };
  } catch {
    return { estado: 'desligado' };
  }

  try {
    const { ref } = declaracao;
    const site = new URL(origem);
    const supabase = new URL(fonte.FFCM_SUPABASE_URL ?? '');
    const host = fonte.FFCM_VAULT_DB_HOST ?? '';
    const porta = fonte.FFCM_VAULT_DB_PORT ?? '';
    const user = fonte.FFCM_VAULT_DB_USER ?? '';
    const ca = fonte.FFCM_VAULT_DB_CA ?? '';
    const runtime = fonte.SUPABASE_URL;
    if (fonte.FFCM_VAULT_DB_NAME !== 'postgres') return { estado: 'incompativel' };
    if (!('hostPooler' in declaracao)) {
      if (
        !loopback(site.hostname) ||
        !loopback(supabase.hostname) ||
        (runtime !== undefined && !loopback(new URL(runtime).hostname)) ||
        !loopback(host) ||
        !portasPoolerLocal.has(porta) ||
        user !== 'ffcmapp_vault_login.pooler-dev' ||
        (ca !== '' && !caPem.test(ca)) ||
        fonte.FFCM_INTEGRACOES_REAIS_LOCAL === '1'
      )
        return { estado: 'incompativel' };
      const transporte = resolverUrlIntegracao(
        'https://oauth2.googleapis.com/token',
        (nome) => fonte[nome],
      );
      if (!loopback(transporte.hostname)) return { estado: 'incompativel' };
    } else {
      const destino = `https://${ref}.supabase.co/`;
      if (
        ref === ambientes.supabase.ref ||
        ambientes.refsAposentados.includes(ref) ||
        ambientes.refsFicticios.includes(ref) ||
        loopback(site.hostname) ||
        supabase.href !== destino ||
        new URL(runtime ?? '').href !== destino ||
        user !== `ffcmapp_vault_login.${ref}` ||
        host !== declaracao.hostPooler ||
        porta !== '6543' ||
        !caPem.test(ca)
      )
        return { estado: 'incompativel' };
    }

    return {
      estado: 'configurado',
      destino: { host, port: Number(porta), user, database: 'postgres' },
    };
  } catch {
    return { estado: 'incompativel' };
  }
}
