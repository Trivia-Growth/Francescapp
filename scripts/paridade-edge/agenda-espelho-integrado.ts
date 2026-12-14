import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { iniciarStubIntegracoes } from '../local/stub-integracoes.ts';
import { assinarCaminhoLocal } from './assinatura-local.ts';
import { criarSessaoFicticia } from './sessao-ficticia.ts';
import { pessoa, sessao } from './tipos.ts';

const env = (nome: string) => {
  const valor = process.env[nome];
  if (!valor) throw new Error(`${nome} obrigatória na pilha local.`);
  return valor;
};
const supabaseUrl = env('FFCM_SUPABASE_URL');
const edge = env('FFCM_PROVA_EDGE_BASE');
const projeto = env('FFCM_PILHA_PROJETO');
for (const url of [supabaseUrl, edge]) assert.match(url, /^http:\/\/127\.0\.0\.1:554\d{2}$/);
assert.match(projeto, /^ffcmapp(?:-[a-z0-9]+)*$/);
const porta = Number(new URL(supabaseUrl).port);
const origem = `https://localhost:${String(porta + 6)}`;
const chaveDespacho = 'chave-ficticia-espelho-cron-integrado-2026';
const banco = `supabase_db_${projeto}`;
const sql = (input: string) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      banco,
      'psql',
      '-X',
      '-qAt',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input, encoding: 'utf8' },
  ).trim();

let desligarDuranteTroca = false;
const stub = await iniciarStubIntegracoes({
  porta: porta + 7,
  antesDeTrocarAgendaInstitucional() {
    if (desligarDuranteTroca)
      sql(
        "update identidade.configuracao_sistema set valor='false' where chave='ffcm.agenda_google.espelho_ativo';",
      );
  },
});
try {
  sql(readFileSync('scripts/e2e-conectado/agenda.sql', 'utf8'));
  sql(
    "update identidade.configuracao_sistema set valor='false' where chave='ffcm.agenda_google.ativa';",
  );
  assert.equal(
    sql(
      "select count(*) from cron.job where jobname='ffcm-agenda-google-espelho' and command='select operacao.agenda_espelho_disparar()' and active;",
    ),
    '1',
  );
  sql(
    "select cron.unschedule('ffcm-agenda-google-espelho');" +
      "select vault.create_secret('https://agenda-ficticia.example.test/functions/v1/agenda-google/espelho-envio','ffcmapp.agenda_espelho.despacho_url','fixture local fictícia');" +
      "select vault.create_secret('chave-ficticia-espelho-cron-integrado-2026','ffcmapp.agenda_espelho.despacho_chave','fixture local fictícia');",
  );
  execFileSync(
    'scripts/local/pilha-edge-local.sh',
    [
      'servir',
      'agenda-google',
      `FFCM_APP_ORIGIN=${origem}`,
      `FFCM_INTEGRACOES_STUB_URL=http://127.0.0.1:${String(porta + 7)}`,
      'FFCM_INTEGRACOES_REAIS_LOCAL=0',
      'FFCM_VAULT_DB_HOST=127.0.0.1',
      `FFCM_VAULT_DB_PORT=${String(porta + 4)}`,
      'FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev',
      'FFCM_VAULT_DB_CA=',
      `FFCM_AGENDA_ESPELHO_DESPACHO_CHAVE=${chaveDespacho}`,
    ],
    { stdio: 'ignore' },
  );

  const ambiente = {
    supabaseUrl,
    anon: env('FFCM_SUPABASE_ANON_KEY'),
    segredoJwt: env('FFCM_PROVA_JWT_SECRET'),
  };
  const admin = await criarSessaoFicticia(ambiente, 1);
  const prof = await criarSessaoFicticia(ambiente, 2);
  const chamar = async (caminho: string, headers: HeadersInit, metodo = 'GET') => {
    const url = new URL(caminho, origem);
    const assinatura = await assinarCaminhoLocal(
      'agenda-google',
      url,
      env('FFCM_PROXY_ASSINATURA_MESTRA'),
    );
    const pedido = new Headers(headers);
    if (assinatura) pedido.set('x-nf-sign', assinatura);
    return await fetch(`${edge}/agenda-google${caminho}`, {
      method: metodo,
      headers: pedido,
      redirect: 'manual',
      body: metodo === 'POST' ? '{}' : undefined,
    });
  };
  const iniciar = (n = 1) =>
    chamar(
      '/api/agenda/google/conectar',
      {
        cookie: n === 1 ? admin.cabecalhoCookie : prof.cabecalhoCookie,
        origin: origem,
        'content-type': 'application/json',
        'x-sessao': sessao(n),
        'x-ffcm-agenda-institucional': '1',
      },
      'POST',
    );
  const status = () =>
    chamar('/api/agenda/google/conexao', {
      cookie: admin.cabecalhoCookie,
      'x-sessao': sessao(1),
      'x-ffcm-agenda-institucional': '1',
    });
  const finalizar = async (inicio: Response) => {
    assert.equal(inicio.status, 200, 'início do consentimento institucional');
    const { url } = (await inicio.json()) as { url: string };
    assert.equal(new URL(url).origin, stub.url);
    const resposta = await fetch(url, { redirect: 'manual' });
    const retorno = new URL(resposta.headers.get('location') ?? '');
    const cookieOAuth = inicio.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookieOAuth);
    return await chamar(retorno.pathname + retorno.search, {
      cookie: `${admin.cabecalhoCookie}; ${cookieOAuth}`,
    });
  };

  assert.equal((await iniciar()).status, 503, 'interruptor administrativo desligado');
  const desligado = await status();
  assert.equal(desligado.status, 200, 'consulta administrativa independe do interruptor');
  assert.equal((await desligado.json()).conectada, false);

  const concessaoOAuth = 'ffcmapp_agenda_espelho_oauth_executor';
  const loginD8 = 'ffcmapp_vault_login';
  sql(`revoke ${concessaoOAuth} from ${loginD8};`);
  try {
    assert.equal((await status()).status, 503, 'consulta sem concessão SET do D8 falha fechada');
  } finally {
    sql(`grant ${concessaoOAuth} to ${loginD8} with inherit false, set true;`);
  }
  const restaurado = await status();
  assert.equal(restaurado.status, 200, 'consulta volta com a concessão SET-only');
  assert.equal((await restaurado.json()).conectada, false);
  console.log('AGENDA_ESPELHO_STATUS_DESLIGADO_E_GRANT_D8_OK');

  sql(
    "update identidade.configuracao_sistema set valor='true' where chave='ffcm.agenda_google.espelho_ativo';",
  );
  assert.equal((await iniciar(2)).status, 401, 'profissional recusado');
  const expirado = await iniciar();
  sql(
    "update identidade.agenda_espelho_state set expira_em=clock_timestamp() - interval '1 second';",
  );
  assert.equal((await finalizar(expirado)).status, 503, 'state expirado');
  const trocasOAuth = () => stub.chamadas.filter((c) => c.caminho === '/google-oauth/token').length;
  assert.equal(trocasOAuth(), 0, 'state expirado não vai ao Google');

  const revogadoDuranteTroca = await iniciar();
  desligarDuranteTroca = true;
  assert.equal(
    (await finalizar(revogadoDuranteTroca)).status,
    503,
    'interruptor revalidado depois de trocar o código',
  );
  assert.equal(trocasOAuth(), 1, 'revogação ocorre durante a troca no Google');
  assert.equal((await (await status()).json()).conectada, false);
  desligarDuranteTroca = false;
  sql(
    "update identidade.configuracao_sistema set valor='true' where chave='ffcm.agenda_google.espelho_ativo';",
  );
  assert.equal((await finalizar(await iniciar())).status, 303, 'consentimento integrado');
  assert.equal((await (await status()).json()).conectada, true);

  // A transação prova a entrega gerada pelo pg_net e a desfaz antes de fazer commit no PostgreSQL.
  // A ponte local repassa método, headers e corpo ao runtime Deno, sem resolver o hostname fictício.
  const disparar = async () => {
    const preparado = JSON.parse(
      sql(
        'begin; select operacao.agenda_espelho_disparar(); ' +
          "select json_build_object('method',q.method,'url',q.url,'headers',q.headers,'body',convert_from(q.body,'UTF8')) " +
          'from net.http_request_queue q where q.id=(select requisicao from operacao.agenda_espelho_despacho); rollback;',
      ),
    ) as { method: string; url: string; headers: Record<string, string>; body: string };
    assert.equal(
      preparado.url,
      'https://agenda-ficticia.example.test/functions/v1/agenda-google/espelho-envio',
    );
    return await fetch(edge + new URL(preparado.url).pathname, {
      method: preparado.method,
      headers: preparado.headers,
      body: preparado.body,
    });
  };
  const revogar = `update public.usuario set ativo=false where id='${pessoa(2)}';`;
  sql(revogar);
  assert.equal((await disparar()).status, 200);
  const resultado = await (await status()).json();
  assert.equal(resultado.despacho, 'ok');
  assert.equal(resultado.pendentes, 0);

  sql(
    `update public.usuario set ativo=true where id='${pessoa(2)}';${revogar}select vault.update_secret(id,'refresh-ficticio-invalido',name,description,null) from vault.secrets where name='ffcmapp.agenda_espelho.refresh';`,
  );
  assert.equal((await disparar()).status, 503);
  const falha = await (await status()).json();
  assert.equal(falha.despacho, 'refresh_falhou');
  assert.equal(falha.pendentes, 1);
  assert.ok(falha.mais_antiga_em);
  assert.equal(
    sql(
      'begin; update operacao.agenda_espelho_despacho set requisicao=-42, ' +
        "enviado_em=clock_timestamp()-interval '2 minutes',resultado_em=clock_timestamp()-interval '3 minutes'; " +
        'insert into net._http_response(id,status_code,timed_out) values (-42,502,false); ' +
        'select operacao.agenda_espelho_disparar(); ' +
        'select resultado from operacao.agenda_espelho_despacho; rollback;',
    ),
    'transporte_falhou',
  );
  sql(
    "delete from vault.secrets where name='ffcmapp.agenda_espelho.despacho_url'; " +
      'select operacao.agenda_espelho_disparar();',
  );
  assert.equal((await (await status()).json()).despacho, 'cron_sem_configuracao');
  console.log('AGENDA_ESPELHO_CONSENTIMENTO_CRON_EDGE_OK');
} finally {
  await stub.fechar();
}
