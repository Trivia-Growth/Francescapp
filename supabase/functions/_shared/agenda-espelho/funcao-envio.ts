import type { FonteDeConfiguracao } from '../configuracao.ts';
import { compararCsrfEmTempoConstante } from '../sessao/nucleo.ts';
import { configurarDependenciasEdge } from '../edge/dependencias-edge.ts';
import { carregarCofreNativo } from '../../../../netlify/functions/_shared/cofre-nativo.ts';
import { carregarConfiguracaoAuthNativo } from '../../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { lerSegredoIntegracao } from '../../../../netlify/functions/_shared/segredo-integracao.ts';
import { renovarAcessoAgenda } from '../agenda-google-oauth.ts';
import { despacharEspelho, lerTokenEspelho } from './despacho.ts';
import { criarGoogleEspelho } from './google.ts';
import { transacaoEspelho } from './postgres.ts';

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

  let deps: ReturnType<typeof configurarDependenciasEdge>;
  try {
    deps = configurarDependenciasEdge(fonte);
  } catch {
    return new Response(null, { status: 503, headers });
  }
  const registrar = (resultado: string) =>
    transacaoEspelho(deps.pool, 'ffcmapp_agenda_espelho_executor', (db) =>
      db.query('select operacao.agenda_espelho_resultado_despacho($1::text)', [resultado]),
    );

  try {
    const conta = await lerTokenEspelho(deps.pool);
    if (!conta) {
      await registrar('sem_credencial');
      return new Response(null, { status: 503, headers });
    }
    const origem = carregarConfiguracaoAuthNativo(fonte).origem;
    const sinal = AbortSignal.timeout(22_000);
    const [clientId, clientSecret, cofre] = await Promise.all([
      lerSegredoIntegracao(deps.pool, 'ffcmapp.integracao.google_calendar_client_id'),
      lerSegredoIntegracao(deps.pool, 'ffcmapp.integracao.google_calendar_client_secret'),
      carregarCofreNativo(deps.pool, deps.referencias, deps.keyIdAtestado, sinal),
    ]);
    let acesso: string;
    try {
      acesso = await renovarAcessoAgenda(
        { clientId, clientSecret, redirectUri: `${origem}/api/agenda/google/callback` },
        conta.refresh,
      );
    } catch {
      await registrar('refresh_falhou');
      return new Response(null, { status: 503, headers });
    }
    const resumo = await despacharEspelho(
      deps.pool,
      criarGoogleEspelho(acesso, sinal),
      cofre.cifra,
      conta.proprietario,
      origem,
      sinal,
    );
    await registrar(resumo.falhas ? 'falhas_na_fila' : 'ok');
    return Response.json(resumo, { headers });
  } catch {
    // Se o banco inteiro estiver indisponível, o Cron observa a falha HTTP.
    await registrar('edge_falhou').catch(() => undefined);
    return new Response(null, { status: 503, headers });
  }
}
