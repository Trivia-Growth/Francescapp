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
const caPem = /^-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----$/;
const intencaoLocal = z.object({ ativo: z.literal(true), ref: z.literal('local') });

type DestinoD8 = { host: string; port: number; user: string; database: string };
type Piloto =
  | { estado: 'desligado' }
  | { estado: 'incompativel'; local: boolean }
  | { estado: 'configurado'; local: boolean; destino: DestinoD8 };

export function lerPilotoImportacaoAgenda(fonte: FonteDeConfiguracao, origem: string): Piloto {
  let declaracao: z.infer<typeof pilotoSchema>;
  let local = false;
  const indisponivel = (): Piloto =>
    local ? { estado: 'incompativel', local } : { estado: 'desligado' };
  try {
    const valor: unknown = JSON.parse(fonte.FFCM_AGENDA_IMPORTACAO_PILOTO ?? 'null');
    local = intencaoLocal.safeParse(valor).success;
    const piloto = pilotoSchema.safeParse(valor);
    if (!piloto.success || piloto.data.origem !== origem) return indisponivel();
    declaracao = piloto.data;
    const site = new URL(origem);
    if (
      site.protocol !== 'https:' ||
      site.hostname === producao.hostname ||
      site.hostname.endsWith(`--${producao.hostname}`)
    )
      return indisponivel();
  } catch {
    return indisponivel();
  }

  const incompativel = { estado: 'incompativel', local } as const;
  try {
    const { ref } = declaracao;
    const site = new URL(origem);
    const supabase = new URL(fonte.FFCM_SUPABASE_URL ?? '');
    const host = fonte.FFCM_VAULT_DB_HOST ?? '';
    const porta = fonte.FFCM_VAULT_DB_PORT ?? '';
    const user = fonte.FFCM_VAULT_DB_USER ?? '';
    const ca = fonte.FFCM_VAULT_DB_CA ?? '';
    const runtime = fonte.SUPABASE_URL;
    if (fonte.FFCM_VAULT_DB_NAME !== 'postgres') return incompativel;
    if (!('hostPooler' in declaracao)) {
      // Mesmo deslocamento do runner pilha-edge-local.sh, com as portas de pilhas-locais.md.
      const slot = fonte.FFCM_PILHA_SLOT ?? '';
      if (!/^[1-4]$/.test(slot)) return incompativel;
      const portaApi = 55421 + (Number(slot) - 1) * 20;
      const api = `http://127.0.0.1:${portaApi}/`;
      if (
        !loopback(site.hostname) ||
        site.port !== String(portaApi + 6) ||
        supabase.href !== api ||
        new URL(runtime ?? '').href !== api ||
        host !== '127.0.0.1' ||
        porta !== String(portaApi + 4) ||
        user !== 'ffcmapp_vault_login.pooler-dev' ||
        (ca !== '' && !caPem.test(ca)) ||
        fonte.FFCM_INTEGRACOES_REAIS_LOCAL === '1'
      )
        return incompativel;
      const transporte = resolverUrlIntegracao(
        'https://oauth2.googleapis.com/token',
        (nome) => fonte[nome],
      );
      if (transporte.origin !== `http://127.0.0.1:${portaApi + 7}`) return incompativel;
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
        return incompativel;
    }

    return {
      estado: 'configurado',
      local,
      destino: { host, port: Number(porta), user, database: 'postgres' },
    };
  } catch {
    return incompativel;
  }
}
