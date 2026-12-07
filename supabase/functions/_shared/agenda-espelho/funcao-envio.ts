import type { FonteDeConfiguracao } from '../configuracao.ts';
import { compararCsrfEmTempoConstante } from '../sessao/nucleo.ts';
import { configurarDependenciasEdge } from '../edge/dependencias-edge.ts';
import { carregarCofreNativo } from '../../../../netlify/functions/_shared/cofre-nativo.ts';
import { carregarConfiguracaoAuthNativo } from '../../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { lerSegredoIntegracao } from '../../../../netlify/functions/_shared/segredo-integracao.ts';
import { renovarAcessoAgenda } from '../agenda-google-oauth.ts';
import { despacharEspelho, lerTokenEspelho } from './despacho.ts';
import { criarGoogleEspelho } from './google.ts';

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

export async function atenderDespachoAgenda(
  request: Request,
  fonte: FonteDeConfiguracao,
): Promise<Response> {
  const chave = fonte.FFCM_AGENDA_ESPELHO_DESPACHO_CHAVE ?? '';
  if (
    request.method !== 'POST' ||
    chave.length < 32 ||
    chave.length > 128 ||
    !compararCsrfEmTempoConstante(request.headers.get('x-ffcm-despacho') ?? '', chave)
  )
    return new Response(null, { status: 404, headers });

  try {
    const deps = configurarDependenciasEdge(fonte);
    const conta = await lerTokenEspelho(deps.pool);
    if (!conta) return new Response(null, { status: 204, headers });
    const origem = carregarConfiguracaoAuthNativo(fonte).origem;
    const sinal = AbortSignal.timeout(22_000);
    const [clientId, clientSecret, cofre] = await Promise.all([
      lerSegredoIntegracao(deps.pool, 'ffcmapp.integracao.google_calendar_client_id'),
      lerSegredoIntegracao(deps.pool, 'ffcmapp.integracao.google_calendar_client_secret'),
      carregarCofreNativo(deps.pool, deps.referencias, deps.keyIdAtestado, sinal),
    ]);
    const accessToken = await renovarAcessoAgenda(
      {
        clientId,
        clientSecret,
        redirectUri: `${origem}/api/agenda/google/callback`,
      },
      conta.refresh,
    );
    const resumo = await despacharEspelho(
      deps.pool,
      criarGoogleEspelho(accessToken, sinal),
      cofre.cifra,
      conta.proprietario,
      origem,
      sinal,
    );
    return Response.json(resumo, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
