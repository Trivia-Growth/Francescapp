import { z } from 'zod';
import ambientes from '../../../config/ambientes.json' with { type: 'json' };
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { resolverUrlIntegracao } from '../../../supabase/functions/_shared/integracao-url.ts';

const pilotoSchema = z.strictObject({
  ativo: z.literal(true),
  origem: z.string(),
  ref: z.union([z.literal('local'), z.string().regex(/^[a-z]{20}$/)]),
});
const producao = new URL(ambientes.contextos.production.origem);
const loopback = (host: string) => host === 'localhost' || host === '127.0.0.1';

export function pilotoImportacaoAgendaAtivo(fonte: FonteDeConfiguracao, origem: string): boolean {
  try {
    const piloto = pilotoSchema.safeParse(
      JSON.parse(fonte.FFCM_AGENDA_IMPORTACAO_PILOTO ?? 'null'),
    );
    if (!piloto.success || piloto.data.origem !== origem) return false;
    const site = new URL(origem);
    if (
      site.protocol !== 'https:' ||
      site.hostname === producao.hostname ||
      site.hostname.endsWith(`--${producao.hostname}`)
    )
      return false;

    const { ref } = piloto.data;
    const supabase = new URL(fonte.FFCM_SUPABASE_URL ?? '');
    if (ref === 'local') {
      if (
        !loopback(site.hostname) ||
        !loopback(supabase.hostname) ||
        !loopback(fonte.FFCM_VAULT_DB_HOST ?? '') ||
        fonte.FFCM_INTEGRACOES_REAIS_LOCAL === '1'
      )
        return false;
      const transporte = resolverUrlIntegracao(
        'https://oauth2.googleapis.com/token',
        (nome) => fonte[nome],
      );
      return loopback(transporte.hostname);
    }

    const destino = `https://${ref}.supabase.co/`;
    return (
      ref !== ambientes.supabase.ref &&
      !ambientes.refsAposentados.includes(ref) &&
      !ambientes.refsFicticios.includes(ref) &&
      !loopback(site.hostname) &&
      supabase.href === destino &&
      new URL(fonte.SUPABASE_URL ?? '').href === destino &&
      fonte.FFCM_VAULT_DB_USER === `ffcmapp_vault_login.${ref}`
    );
  } catch {
    return false;
  }
}
