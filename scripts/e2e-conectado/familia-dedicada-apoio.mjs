// Apoio das provas conectadas da família com sessão DEDICADA (Portal), contra a Edge `auth` e a
// agregadora `api` reais (Deno), o GoTrue e o PostgreSQL da pilha descartável. Só pilha local;
// dados fictícios ([TESTE]); nada aqui imprime token, ID ou corpo.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  cabecalhoAssinaturaProxy,
  derivarSegredoDoPrefixo,
  prefixoDaAssinatura,
  variavelAssinaturaProxy,
} from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { assinarComoNetlify } from '../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

export const ambiente = (() => {
  const {
    FFCM_SUPABASE_URL: supabaseUrl,
    FFCM_SUPABASE_ANON_KEY: anon,
    FFCM_PROVA_JWT_SECRET: segredoJwt,
    FFCM_APP_ORIGIN: origem,
    FFCM_PROVA_AUTH_BASE: baseAuth,
    FFCM_PROVA_API_BASE: baseApi,
    FFCM_PILHA_PROJETO: projeto,
    TMPDIR: temporario,
  } = process.env;
  assert.ok(supabaseUrl && anon && segredoJwt && origem && baseAuth && baseApi && projeto);
  assert.ok(temporario, 'TMPDIR exclusivo do `pilha rodar`.');
  assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1', 'Só contra a pilha local.');
  const mestra = process.env[variavelAssinaturaProxy];
  assert.ok(mestra);
  return { supabaseUrl, anon, segredoJwt, origem, baseAuth, baseApi, projeto, temporario, mestra };
})();

export const P1 = '60000000-0000-4000-8000-000000000001';
export const P2 = '60000000-0000-4000-8000-000000000002';
export const familiaA = '10000000-0000-4000-8000-000000000106';
export const familiaB = '10000000-0000-4000-8000-000000000107';
const email = (u) => `familia-${u === familiaA ? 'a' : 'b'}-106@example.test`;
const senha = 'senha-ficticia-106!';
export const ENVELOPE_FICTICIO =
  '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}';

export const sql = (entrada) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      `supabase_db_${ambiente.projeto}`,
      'psql',
      '-XAtq',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: entrada, encoding: 'utf8' },
  ).trim();
export const contar = (onde) => Number(sql(`select count(*) from ${onde};`));

/** Pedido assinado como a regra da Netlify (`auth` para a entrada e a sessão familiar; a
 * agregadora `api` para as rotas do caso), sem passar pelo navegador. */
export async function chamar(funcao, caminho, { metodo = 'GET', headers = {}, corpo } = {}) {
  const assinatura = await assinarComoNetlify(
    { site_url: ambiente.origem },
    {
      segredo: await derivarSegredoDoPrefixo(
        ambiente.mestra,
        funcao,
        prefixoDaAssinatura(caminho.split('?')[0]),
      ),
    },
  );
  const base = funcao === 'auth' ? ambiente.baseAuth : ambiente.baseApi;
  const resposta = await fetch(`${base}/${funcao}${caminho}`, {
    method: metodo,
    headers: {
      ...headers,
      ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
      [cabecalhoAssinaturaProxy]: assinatura,
      'x-region': 'sa-east-1',
    },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    redirect: 'manual',
  });
  const tipo = resposta.headers.get('content-type') ?? '';
  const json = tipo.includes('application/json') ? await resposta.json().catch(() => null) : null;
  if (!json) await resposta.arrayBuffer().catch(() => null);
  return { status: resposta.status, json, resposta };
}

const cookiesDe = (resposta) =>
  resposta.headers
    .getSetCookie()
    .filter((c) => !/Max-Age=0/i.test(c))
    .map((c) => c.split('; ')[0])
    .join('; ');

export async function entrarFamilia(u) {
  const fluxo = randomBytes(16).toString('base64url');
  const r = await chamar('auth', '/api/auth/familiar', {
    metodo: 'POST',
    headers: { 'x-fluxo': fluxo, Origin: ambiente.origem },
    corpo: { email: email(u), senha },
  });
  assert.equal(r.status, 200, `entrada familiar ${r.status}`);
  assert.equal(r.json.dados.usuario.perfil, 'familia');
  return { 'x-fluxo': fluxo, 'x-sessao': r.json.dados.session_id, cookie: cookiesDe(r.resposta) };
}

export async function entrarEquipe(n) {
  const fluxo = randomBytes(16).toString('base64url');
  const conta = await criarSessaoFicticia(
    { supabaseUrl: ambiente.supabaseUrl, anon: ambiente.anon, segredoJwt: ambiente.segredoJwt },
    n,
    { fluxo },
  );
  return { 'x-fluxo': fluxo, 'x-sessao': sessao(n), cookie: conta.cabecalhoCookie };
}

export const ler = (h, caminho) => chamar('api', caminho, { headers: h });
export const gravar = (h, caminho, corpo) =>
  chamar('api', caminho, {
    metodo: 'POST',
    headers: { ...h, Origin: ambiente.origem, 'x-chave-idempotencia': randomUUID() },
    corpo,
  });

/** Famílias A (vínculo com P1) e B (vínculo com P2): contas não gerenciadas, com senha, que
 * entram pela entrada familiar dedicada. */
export function criarFamilias() {
  sql(`begin;
insert into auth.users
  (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
   raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
   confirmation_token, recovery_token, email_change_token_new, email_change,
   email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', c.id::uuid, 'authenticated', 'authenticated', c.email,
  extensions.crypt('${senha}', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '', '', '', ''
from (values ('${familiaA}', '${email(familiaA)}'), ('${familiaB}', '${email(familiaB)}')) c(id, email);
insert into public.usuario(id, perfil) values ('${familiaA}', 'familia'), ('${familiaB}', 'familia');
set local session_replication_role = replica;
insert into cadastro.acesso_paciente
  (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
select gen_random_uuid(), v.p::uuid, v.u::uuid, '${pessoa(1)}', '${ENVELOPE_FICTICIO}'
from (values ('${P1}', '${familiaA}'), ('${P2}', '${familiaB}')) v(p, u);
commit;`);
}

export const ok = (texto) => console.log(`ok  ${texto}`);
