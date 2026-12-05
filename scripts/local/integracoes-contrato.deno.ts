/* Prova de contrato das integrações NO DENO, o runtime das Edge Functions: os módulos
 * compartilhados reais (agenda Google: consentimento, troca de código com id_token, renovação,
 * leitura e revogação) falam com o stub local por `integracao-url.ts`, e na pilha local sem stub
 * a chamada é recusada antes de sair. São os mesmos módulos que as Edge do Lote 6 vão importar.
 *
 * deno test --allow-net=127.0.0.1 --allow-env --allow-read \
 *   --config supabase/functions/deno.json scripts/local/integracoes-contrato.deno.ts */

import assert from 'node:assert/strict';

import {
  iniciarConsentimentoAgenda,
  renovarAcessoAgenda,
  trocarCodigoAgenda,
} from '../../supabase/functions/_shared/agenda-google-oauth.ts';
import { consultarAgendaGoogleIndividual } from '../../supabase/functions/_shared/agenda-google-leitura.ts';
import { revogarConcessaoGoogle } from '../../supabase/functions/_shared/agenda-google-revogacao.ts';
import { criarInfraGoogleJwks } from '../../supabase/functions/_shared/identidade/google-jwks.ts';
import { IntegracaoExternaBloqueada } from '../../supabase/functions/_shared/integracao-url.ts';
import { iniciarStubIntegracoes } from './stub-integracoes.ts';

const sub = 'google-pessoa-ficticia-1';
const dominio = 'example.test';
const oauth = {
  clientId: 'cliente-ficticio.apps.googleusercontent.com',
  clientSecret: 'segredo-ficticio',
  redirectUri: 'https://localhost:55427/api/agenda/google/callback',
};

Deno.test('agenda Google no Deno: consentimento, troca, renovação, leitura e revogação pelo stub', async () => {
  const stub = await iniciarStubIntegracoes({ sub, dominio });
  Deno.env.set('FFCM_SUPABASE_URL', 'http://127.0.0.1:55421');
  Deno.env.set('FFCM_INTEGRACOES_STUB_URL', stub.url);
  try {
    const consentimento = await iniciarConsentimentoAgenda(oauth);
    assert(consentimento.url.startsWith(`${stub.url}/google-contas/o/oauth2/v2/auth?`));
    const volta = await fetch(consentimento.url, { redirect: 'manual' });
    await volta.body?.cancel();
    const destino = new URL(volta.headers.get('location') ?? '');
    assert.deepEqual(destino.origin + destino.pathname, oauth.redirectUri);
    assert.deepEqual(destino.searchParams.get('state'), consentimento.state);

    const { chaveDeVerificacao } = criarInfraGoogleJwks();
    const tokens = await trocarCodigoAgenda(
      oauth,
      destino.searchParams.get('code') ?? '',
      consentimento.verificador,
      {
        audienciaEsperada: oauth.clientId,
        dominioWorkspace: dominio,
        nonceEsperado: consentimento.nonce,
        chaveDeVerificacao,
      },
      sub,
    );
    assert(tokens.accessToken && tokens.refreshToken);
    const acesso = await renovarAcessoAgenda(oauth, tokens.refreshToken);
    const agenda = await consultarAgendaGoogleIndividual({
      habilitada: true,
      token: acesso,
      inicio: '2026-12-01T00:00:00.000Z',
      fim: '2026-12-02T00:00:00.000Z',
    });
    assert.deepEqual(agenda.estado, 'disponivel');
    assert.deepEqual(await revogarConcessaoGoogle(tokens.refreshToken), 'confirmada');
    assert.deepEqual(
      stub.chamadas.map((c) => `${c.metodo} ${c.caminho}`),
      [
        'GET /google-contas/o/oauth2/v2/auth',
        'POST /google-oauth/token',
        'GET /google-apis/oauth2/v3/certs',
        'POST /google-oauth/token',
        'GET /google-apis/calendar/v3/calendars/primary/events',
        'POST /google-oauth/revoke',
      ],
    );
  } finally {
    Deno.env.delete('FFCM_INTEGRACOES_STUB_URL');
    Deno.env.delete('FFCM_SUPABASE_URL');
    await stub.fechar();
  }
});

Deno.test('contraprova no Deno: pilha local sem stub recusa antes da chamada sair', async () => {
  const stub = await iniciarStubIntegracoes({ sub, dominio });
  Deno.env.set('FFCM_SUPABASE_URL', 'http://127.0.0.1:55421');
  try {
    await assert.rejects(() => iniciarConsentimentoAgenda(oauth), IntegracaoExternaBloqueada);
    await assert.rejects(() => renovarAcessoAgenda(oauth, 'renovacao-ficticia'));
    assert.deepEqual(await revogarConcessaoGoogle('renovacao-ficticia'), 'nao_comprovada');
    assert.deepEqual(stub.chamadas.length, 0);
  } finally {
    Deno.env.delete('FFCM_SUPABASE_URL');
    await stub.fechar();
  }
});
