// Item 32 (R3-1) · renovação da sessão familiar dedicada contra a Edge `auth` real (Deno) e o
// GoTrue real da pilha ES256. Rodar só por renovacao-familiar.sh. Dados fictícios.
//
// 1. A família entra por /api/auth/familiar (senha no GoTrue, admissão dedicada).
// 2. /api/auth/renovar aceita a sessão familiar (p_aceitar_familiar) e a sessão segue.
// 3. Uma segunda sessão da família sai normalmente.
// 4. Vínculo com o caso revogado: a renovação é recusada (401) e apaga o cookie.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  cabecalhoAssinaturaProxy,
  derivarSegredoDoPrefixo,
  prefixoDaAssinatura,
  variavelAssinaturaProxy,
} from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { assinarComoNetlify } from '../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';

const {
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_APP_ORIGIN: origem,
  FFCM_PROVA_EDGE_BASE: edge,
  FFCM_PILHA_PROJETO: projeto,
  FFCM_PILHA_JWT_EXPIRY: expiracao = '3600',
} = process.env;
assert.ok(supabaseUrl && origem && edge && projeto);
assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1', 'Só contra a pilha local.');
const mestra = process.env[variavelAssinaturaProxy];
assert.ok(mestra);
const tokenCurto = Number(expiracao) < 180;
const acesso = '51000000-0000-4000-8000-000000000071';

const sql = (entrada) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      `supabase_db_${projeto}`,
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

async function chamar(caminho, { metodo = 'GET', headers = {}, corpo } = {}) {
  const assinatura = await assinarComoNetlify(
    { site_url: origem },
    { segredo: await derivarSegredoDoPrefixo(mestra, 'auth', prefixoDaAssinatura(caminho)) },
  );
  const resposta = await fetch(`${edge}/auth${caminho}`, {
    method: metodo,
    headers: {
      ...headers,
      ...(corpo === undefined ? {} : { 'Content-Type': 'application/json', Origin: origem }),
      [cabecalhoAssinaturaProxy]: assinatura,
      'x-region': 'sa-east-1',
    },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    redirect: 'manual',
  });
  const texto = await resposta.text();
  let json;
  try {
    json = JSON.parse(texto);
  } catch {
    json = texto;
  }
  return { status: resposta.status, json, resposta };
}

function aplicarCookies(atual, resposta) {
  const mapa = new Map(
    atual
      ? atual.split('; ').map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)])
      : [],
  );
  for (const cookie of resposta.headers.getSetCookie()) {
    const [par] = cookie.split('; ');
    const nome = par.slice(0, par.indexOf('='));
    if (/Max-Age=0/i.test(cookie)) mapa.delete(nome);
    else mapa.set(nome, par.slice(par.indexOf('=') + 1));
  }
  return [...mapa].map(([n, v]) => `${n}=${v}`).join('; ');
}

async function entrar() {
  const fluxo = randomBytes(16).toString('base64url');
  const r = await chamar('/api/auth/familiar', {
    metodo: 'POST',
    headers: { 'x-fluxo': fluxo },
    corpo: { email: 'familia-lote7@example.test', senha: 'senha-ficticia-lote-7!' },
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.dados.usuario.perfil, 'familia');
  return {
    'x-fluxo': fluxo,
    'x-sessao': r.json.dados.session_id,
    cookie: aplicarCookies('', r.resposta),
  };
}
const sessaoFamiliar = (h) => chamar('/api/familiar/sessao', { headers: h });
const renovar = (h) => chamar('/api/auth/renovar', { metodo: 'POST', headers: h, corpo: {} });

// 1.
const familia = await entrar();
assert.equal((await sessaoFamiliar(familia)).status, 200);
console.log('1. família dedicada entrou (/api/auth/familiar) e a sessão vale (200)');

// 2.
const renovacao = await renovar(familia);
assert.equal(renovacao.status, 200, JSON.stringify(renovacao.json));
assert.equal(renovacao.json.dados.renovado, tokenCurto);
for (const c of renovacao.resposta.headers.getSetCookie()) {
  assert.match(c, /HttpOnly/);
  assert.match(c, /Secure/);
}
familia.cookie = aplicarCookies(familia.cookie, renovacao.resposta);
assert.equal((await sessaoFamiliar(familia)).status, 200);
console.log(
  `2. renovação da família 200 (${tokenCurto ? 'girou, cookie HttpOnly e Secure' : 'com folga, conferida no banco'}); a sessão segue (200)`,
);

// 3.
const outra = await entrar();
const saida = await chamar('/api/familiar/sessao/sair', {
  metodo: 'POST',
  headers: outra,
  corpo: {},
});
assert.equal(saida.status, 200, JSON.stringify(saida.json));
assert.equal((await renovar(outra)).status, 401);
console.log('3. outra sessão da família saiu (200) e a renovação dela é recusada (401)');

// 4.
// O efeito da revogação do vínculo, como a rota grava (quem revogou e motivo cifrado fictício).
sql(`update cadastro.acesso_paciente set revogada_em = clock_timestamp(),
  revogado_por_usuario_id = '10000000-0000-4000-8000-000000000001',
  motivo_revogacao_cifrado = '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'
  where id = '${acesso}'`);
const depois = await renovar(familia);
assert.equal(depois.status, 401, JSON.stringify(depois.json));
assert.ok(
  depois.resposta.headers
    .getSetCookie()
    .some((c) => c.startsWith(`ffcm-auth-${familia['x-fluxo']}=`) && /Max-Age=0/i.test(c)),
);
assert.equal((await sessaoFamiliar(familia)).status, 401);
console.log('4. vínculo revogado: renovação 401 com cookie apagado; a sessão familiar também 401');
console.log('RENOVACAO_FAMILIAR_E2E_OK');
