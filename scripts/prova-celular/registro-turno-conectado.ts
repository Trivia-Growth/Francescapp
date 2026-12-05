/** Prova local da RPC e da Edge do registro. Requer pilha plano recém-carregada e Edge pacientes. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as esperar } from 'node:timers/promises';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia, jws } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const origem = 'http://localhost:55427';
const supabaseUrl = 'http://127.0.0.1:55421';
assert.equal(process.env.FFCM_SUPABASE_URL, supabaseUrl);
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
assert.ok(anon && segredoJwt);
const ambiente = { supabaseUrl, anon, segredoJwt };
const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const turno = '70000000-0000-4000-8000-000000000001';
const legado = '70000000-0000-4000-8000-000000000002';
const maisNovo = '70000000-0000-4000-8000-000000000003';
const operacao = '30000000-0000-4000-8000-000000000002';
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const textoPrivado = 'Descrição fictícia privada do turno.';
const textoFamiliar = 'Descrição fictícia compartilhada com a família.';
const nome = 'Profissional fictício do turno';
const rpcNome = 'consultar_ultimo_turno_compartilhado';

const sql = (entrada: string) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_ffcmapp',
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
const literal = (valor: string) => `'${valor.replaceAll("'", "''")}'`;
const chave = (referencia: string) =>
  new Uint8Array(
    Buffer.from(
      sql(
        `select decrypted_secret from vault.decrypted_secrets where name = ${literal(referencia)};`,
      ),
      'base64',
    ),
  );
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
  chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
});
const nomeCifrado = await cifra.cifrar(nome, {
  tabela: 'identidade.acesso_gerenciado',
  registro_id: operacao,
  campo: 'nome',
  formato: 1,
});

sql(`
begin;
set local session_replication_role = replica;
-- A família dedicada começa com um único vínculo para provar sua revogação isolada. A fixture
-- plano do #184 também cria U8 com vínculos em P31 e P32: esta prova assume U8 do zero.
delete from cadastro.acesso_paciente where usuario_id = '${pessoa(8)}';
delete from identidade.sessao where usuario_id = '${pessoa(8)}';
delete from public.usuario where id = '${pessoa(8)}';
delete from auth.sessions where user_id = '${pessoa(8)}';
delete from auth.users where id = '${pessoa(8)}';
insert into auth.users (
  instance_id,id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,
  confirmation_token,recovery_token,email_change_token_new,email_change,email_change_token_current,
  phone_change,phone_change_token,reauthentication_token
) values ('00000000-0000-0000-0000-000000000000','${pessoa(8)}','authenticated','authenticated',
  'pessoa-ficticia-8@example.test',now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),'','','','','','','','');
insert into auth.sessions (id,user_id,created_at,updated_at,aal)
  values ('${sessao(8)}','${pessoa(8)}',now(),now(),'aal1');
insert into public.usuario (id, perfil, ativo) values ('${pessoa(8)}','familia',true);
insert into cadastro.turno (id, paciente_id, profissional_usuario_id, aberto_em, encerrado_em, situacao, parametros) values
  ('${turno}', '${caso}', '${pessoa(2)}', '2026-12-02T12:00:00Z', null, 'aberto', '{}'),
  ('${legado}', '${outroCaso}', '${pessoa(2)}', '2026-12-01T12:00:00Z', '2026-12-01T14:00:00Z', 'encerrado', '{}');
insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
  values
    (gen_random_uuid(), '${outroCaso}', '${pessoa(2)}', '${pessoa(1)}', ${literal(JSON.stringify(nomeCifrado))}),
    (gen_random_uuid(), '${caso}', '${pessoa(8)}', '${pessoa(1)}', ${literal(JSON.stringify(nomeCifrado))}),
    (gen_random_uuid(), '${caso}', '${pessoa(4)}', '${pessoa(1)}', ${literal(JSON.stringify(nomeCifrado))});
update identidade.sessao set encerrada_em = null where session_id = '${sessao(4)}';
set local session_replication_role = origin;
insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
  values (gen_random_uuid(), 'ffcm.turno.ativo', 'true', 'booleano', 'Turno fictício', 'servidor')
  on conflict (chave) do update set valor=excluded.valor;
insert into identidade.acesso_gerenciado
  (operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,funcao,metodo,estado,
    subject_google,concessao_id,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
  values ('${operacao}', '${pessoa(2)}', ${literal(JSON.stringify(nomeCifrado))}, '{}', '{}',
    identidade.email_auth_hmac_nativo('${pessoa(2)}'), 'profissional', 'google_workspace', 'ativo',
    'google-${pessoa(2)}', '${operacao}', '${pessoa(1)}', 'registro-turno-fixture', repeat('a',43));
commit;
`);
sql(readFileSync('supabase/migrations/20261202220000_registro_turno_compartilhado.sql', 'utf-8'));
sql("notify pgrst, 'reload schema';");

const pro = await criarSessaoFicticia(ambiente, 2, { fluxo });
const profissionalNaoTitular = await criarSessaoFicticia(ambiente, 4, { fluxo });
const fam = await criarSessaoFicticia(ambiente, 6, { metodoAuth: 'password', fluxo });
const famOutro = await criarSessaoFicticia(ambiente, 7, { metodoAuth: 'password', fluxo });
const dedicada = await criarSessaoFicticia(ambiente, 8, { metodoAuth: 'password', fluxo });
const familias = [
  [6, fam],
  [8, dedicada],
] as const;
const admin = await criarSessaoFicticia(ambiente, 1, { fluxo });
const urlRegistro = (alvo: string, id: string) => `/api/pacientes/${alvo}/turnos/${id}/registro`;
const urlFamilia = (alvo: string) => `/api/pacientes/${alvo}/ultimo-turno-compartilhado`;

async function edge(n: number, cookie: string, caminho: string, status: number, corpo?: unknown) {
  const resposta = await fetch(origem + caminho, {
    method: corpo === undefined ? 'GET' : 'PUT',
    headers: {
      'x-fluxo': fluxo,
      'x-sessao': sessao(n),
      cookie,
      ...(corpo === undefined ? {} : { 'content-type': 'application/json', origin: origem }),
    },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    redirect: 'error',
  });
  assert.equal(resposta.status, status, caminho);
  assert.match(resposta.headers.get('cache-control') ?? '', /no-store/);
  return resposta.json();
}
async function rpc(token: string, metodo: string, entrada: Record<string, unknown>) {
  return fetch(`${supabaseUrl}/rest/v1/rpc/${metodo}`, {
    method: 'POST',
    headers: {
      apikey: anon as string,
      authorization: `Bearer ${token}`,
      'content-profile': 'api',
      'content-type': 'application/json',
    },
    body: JSON.stringify(entrada),
    redirect: 'error',
  });
}
const rpcSemAtestado = (token: string) =>
  rpc(token, rpcNome, { p_transporte: { entrada: { paciente_id: caso } } });
for (let i = 0; i < 15; i++) {
  const tentativa = await rpcSemAtestado(fam.token);
  await tentativa.body?.cancel();
  if (tentativa.status !== 404) break;
  await esperar(400);
}

const admissao = await rpc(dedicada.token, 'admitir_sessao_familiar_nativa', {
  p_request_id: crypto.randomUUID(),
});
assert.equal(admissao.status, 200);
assert.equal((await admissao.json()).session_id, sessao(8));
assert.equal(
  sql(`select metodo from identidade.sessao where session_id='${sessao(8)}';`),
  'familia',
);

const registro = urlRegistro(caso, turno);
const familiar = urlFamilia(caso);
assert.deepEqual((await edge(2, pro.cabecalhoCookie, registro, 200)).dados, null);
assert.deepEqual(
  (await edge(2, pro.cabecalhoCookie, urlRegistro(outroCaso, legado), 200)).dados,
  null,
);
assert.deepEqual(await edge(7, famOutro.cabecalhoCookie, urlFamilia(outroCaso), 200), {
  dados: null,
});
for (const [n, familia] of familias)
  assert.deepEqual(await edge(n, familia.cabecalhoCookie, familiar, 200), { dados: null });
assert.equal(
  sql(`select has_table_privilege('authenticated', 'cadastro.turno_registro', 'select')
  or has_table_privilege('service_role', 'cadastro.turno_registro', 'select');`),
  'f',
);

const privado = {
  comando_id: crypto.randomUUID(),
  versao_esperada: 0,
  tipo_atividade: 'atendimento',
  descricao: textoPrivado,
  compartilhar_com_familia: false,
};
assert.equal((await edge(2, pro.cabecalhoCookie, registro, 200, privado)).dados.versao, 1);
assert.equal((await edge(2, pro.cabecalhoCookie, registro, 200)).dados.descricao, textoPrivado);
for (const [n, familia] of familias)
  assert.deepEqual(await edge(n, familia.cabecalhoCookie, familiar, 200), { dados: null });

const compartilhado = {
  ...privado,
  comando_id: crypto.randomUUID(),
  versao_esperada: 1,
  descricao: textoFamiliar,
  compartilhar_com_familia: true,
};
assert.equal((await edge(2, pro.cabecalhoCookie, registro, 200, compartilhado)).dados.versao, 2);
assert.equal((await edge(2, pro.cabecalhoCookie, registro, 200, compartilhado)).dados.versao, 2);
await edge(2, pro.cabecalhoCookie, registro, 409, { ...compartilhado, descricao: textoPrivado });
await edge(2, pro.cabecalhoCookie, urlRegistro(outroCaso, legado), 409, privado);

for (const [n, familia] of familias) {
  assert.deepEqual(await edge(n, familia.cabecalhoCookie, familiar, 200), {
    dados: { profissional: nome, instante: '2026-12-02T12:00:00.000Z', descricao: textoFamiliar },
  });
  await edge(n, familia.cabecalhoCookie, urlFamilia(outroCaso), 403);
  assert.equal((await rpcSemAtestado(familia.token)).status, 403);
}
const serviceRole = jws(
  {
    aud: 'authenticated',
    role: 'service_role',
    exp: Math.floor(Date.now() / 1000) + 600,
  },
  segredoJwt,
);
assert.equal(
  sql(
    "select has_function_privilege('service_role', 'api.consultar_ultimo_turno_compartilhado(jsonb)', 'execute');",
  ),
  'f',
);
const chamadaPrivilegiada = await rpcSemAtestado(serviceRole);
assert.ok([401, 403].includes(chamadaPrivilegiada.status));
await edge(4, profissionalNaoTitular.cabecalhoCookie, registro, 403);
await edge(4, profissionalNaoTitular.cabecalhoCookie, registro, 403, compartilhado);
await edge(6, fam.cabecalhoCookie, registro, 403);
await edge(6, fam.cabecalhoCookie, registro, 403, compartilhado);
await edge(1, admin.cabecalhoCookie, familiar, 403);
await edge(7, famOutro.cabecalhoCookie, familiar, 403);
await edge(7, fam.cabecalhoCookie, familiar, 401);
assert.equal((await rpcSemAtestado(anon)).status, 401);
assert.equal((await rpc(pro.token, 'salvar_registro_turno', { p_transporte: {} })).status, 403);

sql(`begin; set local session_replication_role = replica;
update cadastro.turno set situacao='encerrado', encerrado_em='2026-12-02T14:00:00Z' where id='${turno}';
insert into cadastro.turno (id,paciente_id,profissional_usuario_id,aberto_em,parametros)
  values ('${maisNovo}','${caso}','${pessoa(2)}','2026-12-02T15:00:00Z','{}');
commit;`);
const registroNovo = urlRegistro(caso, maisNovo);
await edge(2, pro.cabecalhoCookie, registroNovo, 200, privado);
assert.equal((await edge(6, fam.cabecalhoCookie, familiar, 200)).dados.descricao, textoFamiliar);
const textoNovo = 'Registro fictício do turno mais recente.';
await edge(2, pro.cabecalhoCookie, registroNovo, 200, { ...compartilhado, descricao: textoNovo });
assert.equal((await edge(6, fam.cabecalhoCookie, familiar, 200)).dados.descricao, textoNovo);
await edge(2, pro.cabecalhoCookie, registroNovo, 200, {
  ...privado,
  comando_id: crypto.randomUUID(),
  versao_esperada: 2,
});
assert.equal((await edge(6, fam.cabecalhoCookie, familiar, 200)).dados.descricao, textoFamiliar);

sql(`begin; set local session_replication_role = replica;
update cadastro.acesso_paciente set revogada_em=clock_timestamp(), revogado_por_usuario_id='${pessoa(1)}',
  motivo_revogacao_cifrado=${literal(JSON.stringify(nomeCifrado))}, versao=versao+1 where paciente_id='${caso}' and usuario_id in ('${pessoa(6)}','${pessoa(8)}');
commit;`);
for (const [n, familia] of familias) {
  await edge(n, familia.cabecalhoCookie, familiar, 403);
}

sql(`begin; set local session_replication_role = replica;
update cadastro.acesso_paciente set revogada_em=null, revogado_por_usuario_id=null, motivo_revogacao_cifrado=null,
  versao=versao+1 where paciente_id='${caso}' and usuario_id in ('${pessoa(6)}','${pessoa(8)}');
update identidade.sessao set revogada_em=clock_timestamp(), revogada_por_usuario_id='${pessoa(1)}',
  motivo_revogacao_cifrado=${literal(JSON.stringify(nomeCifrado))} where session_id in ('${sessao(6)}','${sessao(8)}');
commit;`);
for (const [n, familia] of familias) {
  await edge(n, familia.cabecalhoCookie, familiar, 401);
}
assert.equal(
  sql(`select count(*) from auditoria.evento where acao = 'api.salvar_registro_turno';`),
  '5',
);
console.log(
  'RPC e Edge locais: família dedicada e gerenciada, RPC atestada, outro profissional e revogações.',
);
