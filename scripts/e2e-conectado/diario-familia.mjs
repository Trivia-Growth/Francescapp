// Item 106 · Diário lido e escrito pela família com sessão DEDICADA, contra a Edge `auth` e a
// agregadora `api` reais (Deno), o GoTrue e o PostgreSQL da pilha descartável. Rodar só por
// diario-familia.sh. Dados fictícios ([TESTE]); a saída tem só status, booleanos e contagens.
//
// preparar: famílias A (vínculo com P1) e B (vínculo com P2), contas não gerenciadas com senha;
//           o profissional vinculado a P1 ("CM") publica um registro compartilhado, um interno e
//           deixa um rascunho compartilhado.
// antes:    a base recusa a família A no Diário (401) na consulta de sessão, antes da RPC.
// depois:   positivos e negativos de audiência, caso, sessão, vínculo e escrita.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  cabecalhoAssinaturaProxy,
  derivarSegredoDoPrefixo,
  prefixoDaAssinatura,
  variavelAssinaturaProxy,
} from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { assinarComoNetlify } from '../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const fase = process.argv[2];
assert.ok(['preparar', 'antes', 'depois'].includes(fase ?? ''), 'fase: preparar|antes|depois');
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

const P1 = '60000000-0000-4000-8000-000000000001';
const P2 = '60000000-0000-4000-8000-000000000002';
const familiaA = '10000000-0000-4000-8000-000000000106';
const familiaB = '10000000-0000-4000-8000-000000000107';
const email = (u) => `familia-${u === familiaA ? 'a' : 'b'}-106@example.test`;
const senha = 'senha-ficticia-106!';
const estado = join(temporario, 'diario-familia-106.json');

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
const contar = (onde) => Number(sql(`select count(*) from ${onde};`));

/** Pedido assinado como a regra da Netlify (`auth` para `/api/auth/*` e a sessão familiar; a
 * agregadora `api` para o Diário), sem passar pelo navegador. */
async function chamar(funcao, caminho, { metodo = 'GET', headers = {}, corpo } = {}) {
  const assinatura = await assinarComoNetlify(
    { site_url: origem },
    { segredo: await derivarSegredoDoPrefixo(mestra, funcao, prefixoDaAssinatura(caminho)) },
  );
  const base = funcao === 'auth' ? baseAuth : baseApi;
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
  const json = await resposta.json().catch(() => null);
  return { status: resposta.status, json, resposta };
}

function cookiesDe(resposta) {
  return resposta.headers
    .getSetCookie()
    .filter((c) => !/Max-Age=0/i.test(c))
    .map((c) => c.split('; ')[0])
    .join('; ');
}

async function entrarFamilia(u) {
  const fluxo = randomBytes(16).toString('base64url');
  const r = await chamar('auth', '/api/auth/familiar', {
    metodo: 'POST',
    headers: { 'x-fluxo': fluxo, Origin: origem },
    corpo: { email: email(u), senha },
  });
  assert.equal(r.status, 200, `entrada familiar ${r.status}`);
  assert.equal(r.json.dados.usuario.perfil, 'familia');
  return { 'x-fluxo': fluxo, 'x-sessao': r.json.dados.session_id, cookie: cookiesDe(r.resposta) };
}

async function entrarEquipe(n) {
  const fluxo = randomBytes(16).toString('base64url');
  const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n, { fluxo });
  return { 'x-fluxo': fluxo, 'x-sessao': sessao(n), cookie: conta.cabecalhoCookie };
}

const diario = (paciente) => `/api/pacientes/${paciente}/diario`;
const ler = (h, paciente = P1) => chamar('api', diario(paciente), { headers: h });
const gravar = (h, corpo, paciente = P1) =>
  chamar('api', diario(paciente), {
    metodo: 'POST',
    headers: { ...h, Origin: origem, 'x-chave-idempotencia': randomUUID() },
    corpo,
  });

const evolucao = (audiencia, estadoRegistro = 'publicado') => ({
  versao_esperada: 0,
  tipo: 'evolucao_profissional',
  estado: estadoRegistro,
  audiencia,
  atencao: false,
  retorno_solicitado: false,
  origem_conteudo: 'texto',
  conteudo: {
    data: '2026-12-01',
    area: 'Rotina [TESTE]',
    atividade: `Evolução ${audiencia} ${estadoRegistro} [TESTE]`,
  },
});
const relato = (audiencia = 'equipe') => ({
  versao_esperada: 0,
  tipo: 'relato_familiar',
  estado: 'publicado',
  audiencia,
  atencao: false,
  retorno_solicitado: false,
  origem_conteudo: 'texto',
  conteudo: { dataAcontecimento: '2026-12-01', descricao: 'Relato da família [TESTE]' },
});

const ok = (texto) => console.log(`ok  ${texto}`);
const ids = (r) => new Set((r.json?.dados ?? []).map((item) => item.diario_registro_id));

if (fase === 'preparar') {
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
select gen_random_uuid(), v.p::uuid, v.u::uuid, '${pessoa(1)}',
  '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'
from (values ('${P1}', '${familiaA}'), ('${P2}', '${familiaB}')) v(p, u);
commit;`);
  const cm = await entrarEquipe(2);
  const criados = {};
  for (const [nome, corpo] of [
    ['compartilhado', evolucao('equipe_e_familia')],
    ['interno', evolucao('equipe')],
    ['rascunho', evolucao('equipe_e_familia', 'rascunho')],
  ]) {
    const r = await gravar(cm, corpo);
    assert.equal(r.status, 200, `CM grava ${nome}: ${r.status}`);
    criados[nome] = r.json.dados.diario_registro_id;
    ok(`CM grava registro ${nome} em P1: 200`);
  }
  writeFileSync(estado, JSON.stringify(criados), { mode: 0o600 });
  console.log('DIARIO_FAMILIA_PREPARAR_OK');
  process.exit(0);
}

const criados = JSON.parse(readFileSync(estado, 'utf8'));
const cm = await entrarEquipe(2);
const a = await entrarFamilia(familiaA);
const rotaDiario = 'GET /api/pacientes/~/diario';
const sessaoNegada = () =>
  contar(`auditoria.evento where acao='consultar_sessao_pedido' and rota='${rotaDiario}'
    and resultado='negado' and ator_usuario_id='${familiaA}'`);
const leiturasRpc = () =>
  contar(`auditoria.evento where acao='api.ler_diario' and ator_usuario_id='${familiaA}'`);

// Controles comuns às duas fases: a credencial da família vale e a cadeia do Diário funciona.
const sessaoA = await chamar('auth', '/api/familiar/sessao', { headers: a });
assert.equal(sessaoA.status, 200);
ok('controle: sessão familiar dedicada de A vale na Edge auth: 200');
const doCm = await ler(cm);
assert.equal(doCm.status, 200);
assert.equal(doCm.resposta.headers.get('cache-control'), 'private, no-store');
assert.ok(ids(doCm).has(criados.compartilhado) && ids(doCm).has(criados.interno));
ok('controle: CM lê o Diário de P1 com compartilhado e interno: 200, no-store');

if (fase === 'antes') {
  const [negadas, leituras] = [sessaoNegada(), leiturasRpc()];
  const r = await ler(a);
  const deltaNegada = sessaoNegada() - negadas;
  const deltaRpc = leiturasRpc() - leituras;
  console.log(
    `obs família A lê o Diário de P1: status=${r.status} no-store=${r.resposta.headers.get('cache-control') === 'private, no-store'} delta_sessao_negada=${deltaNegada} delta_rpc_diario=${deltaRpc}`,
  );
  assert.equal(r.status, 401);
  assert.ok(deltaNegada >= 1, 'recusa registrada na consulta de sessão do pedido');
  assert.equal(deltaRpc, 0, 'a RPC do Diário não foi alcançada');
  ok('antes: recusa na consulta de sessão (p_aceitar_familiar=false), antes da RPC do Diário');
  console.log('DIARIO_FAMILIA_ANTES_OK');
  process.exit(0);
}

// depois
{
  const [negadas, leituras] = [sessaoNegada(), leiturasRpc()];
  const r = await ler(a);
  assert.equal(r.status, 200, `família A lê P1: ${r.status}`);
  assert.equal(r.resposta.headers.get('cache-control'), 'private, no-store');
  const vistos = ids(r);
  const itens = r.json.dados;
  assert.ok(vistos.has(criados.compartilhado), 'compartilhado visível');
  assert.ok(!vistos.has(criados.interno), 'interno invisível');
  assert.ok(!vistos.has(criados.rascunho), 'rascunho alheio invisível');
  assert.ok(
    itens.every((i) => i.audiencia === 'equipe_e_familia' || i.autor_usuario_id === familiaA),
  );
  assert.ok(itens.every((i) => i.estado !== 'rascunho' || i.autor_usuario_id === familiaA));
  assert.equal(sessaoNegada() - negadas, 0);
  assert.ok(leiturasRpc() - leituras >= 1, 'a RPC do Diário decidiu');
  ok(
    `família A lê P1: 200, no-store, itens=${itens.length}, compartilhado=true, interno=false, rascunho_alheio=false`,
  );
}
const registrosA = () => contar(`cadastro.diario_registro where autor_usuario_id='${familiaA}'`);
const versoesA = () =>
  contar(`cadastro.diario_registro_versao where criado_por_usuario_id='${familiaA}'`);
let relatoA;
{
  const antes = registrosA();
  const r = await gravar(a, relato());
  assert.equal(r.status, 200, `relato da família: ${r.status}`);
  assert.equal(r.json.dados.tipo, 'relato_familiar');
  assert.equal(r.json.dados.audiencia, 'equipe');
  assert.equal(registrosA(), antes + 1);
  relatoA = r.json.dados.diario_registro_id;
  ok('família A grava relato_familiar (audiência equipe) em P1: 200');
}
{
  // Recusas definitivas, cada uma com o status e o código exatos; nada gravado.
  const [registros, versoes] = [registrosA(), versoesA()];
  const ev = await gravar(a, evolucao('equipe_e_familia'));
  assert.equal(ev.status, 422, `evolução pela família: ${ev.status}`);
  assert.equal(ev.json?.erro?.codigo, 'entrada_invalida');
  // O contrato da Edge aceita `tarefa_id` no relato; quem recusa é a guarda do banco.
  const tarefa = await gravar(a, { ...relato(), tarefa_id: randomUUID() });
  assert.equal(tarefa.status, 422, `relato com tarefa: ${tarefa.status}`);
  assert.equal(tarefa.json?.erro?.codigo, 'entrada_invalida');
  const ampla = await gravar(a, relato('equipe_e_familia'));
  assert.equal(ampla.status, 422, `relato ampliado: ${ampla.status}`);
  assert.equal(ampla.json?.erro?.codigo, 'entrada_invalida');
  const alheia = await gravar(a, {
    ...relato(),
    diario_registro_id: criados.compartilhado,
    versao_esperada: 1,
    estado: 'retificado',
    justificativa: 'Retificação alheia [TESTE]',
  });
  assert.equal(alheia.status, 409, `retificação de registro alheio: ${alheia.status}`);
  assert.equal(alheia.json?.erro?.codigo, 'conflito_versao');
  assert.equal(registrosA(), registros);
  assert.equal(versoesA(), versoes);
  assert.equal(
    contar(
      `cadastro.diario_registro where autor_usuario_id='${familiaA}' and tipo<>'relato_familiar'`,
    ),
    0,
  );
  ok(
    'família A: evolução 422 entrada_invalida (guarda do banco); relato com tarefa 422 entrada_invalida (guarda do banco); relato ampliado 422 entrada_invalida (contrato da Edge); retificação de registro alheio 409 conflito_versao; nada gravado',
  );
  // Controle logo depois das recusas: a infraestrutura estava de pé.
  const controle = await gravar(a, relato());
  assert.equal(controle.status, 200);
  ok('controle: novo relato válido de A logo depois das recusas: 200');
  // FR-012: o próprio relato publicado só muda retificando, com justificativa.
  const propria = await gravar(a, {
    ...relato(),
    diario_registro_id: relatoA,
    versao_esperada: 1,
    estado: 'retificado',
    justificativa: 'Correção da família [TESTE]',
  });
  assert.equal(propria.status, 200, `retificação do próprio relato: ${propria.status}`);
  assert.equal(propria.json.dados.versao, 2);
  ok('família A retifica o próprio relato com justificativa (FR-012): 200, versão 2');
}
{
  const r = await ler(a, P2);
  assert.equal(r.status, 403);
  assert.equal(r.json?.dados, undefined);
  ok('família A lê P2 (outro caso, sem vínculo): 403 sem dados');
  const g = await gravar(a, relato(), P2);
  assert.equal(g.status, 403);
  ok('família A grava relato em P2: 403');
}
const b = await entrarFamilia(familiaB);
{
  const r = await ler(b);
  assert.equal(r.status, 403);
  assert.equal(r.json?.dados, undefined);
  ok('família B (vínculo só com P2) lê P1: 403 sem dados');
  const proprio = await ler(b, P2);
  assert.equal(proprio.status, 200);
  ok('família B lê P2 (próprio caso): 200');
}
{
  const r = await ler(cm);
  assert.equal(r.status, 200);
  const relatoVisivel = r.json.dados.some(
    (i) => i.tipo === 'relato_familiar' && i.autor_usuario_id === familiaA,
  );
  assert.ok(relatoVisivel && ids(r).has(criados.interno) && ids(r).has(criados.rascunho));
  ok('CM lê P1: 200 com interno, rascunho próprio e o relato da família A');
  const nova = await gravar(cm, evolucao('equipe'));
  assert.equal(nova.status, 200);
  ok('CM publica nova evolução em P1: 200');
  // 20261219500000: a retificação mantém a audiência do que já foi publicado. Restringir o
  // compartilhado é recusado (422, nada gravado); retificar na mesma audiência segue valendo, e a
  // família passa a ver a versão nova.
  const versoesCompartilhado = () =>
    contar(`cadastro.diario_registro_versao where diario_registro_id='${criados.compartilhado}'`);
  const retificar = (audiencia, versaoEsperada = 1) =>
    gravar(cm, {
      ...evolucao(audiencia, 'retificado'),
      diario_registro_id: criados.compartilhado,
      versao_esperada: versaoEsperada,
      justificativa: 'Correção da equipe [TESTE]',
    });
  const v0 = versoesCompartilhado();
  const restringe = await retificar('equipe');
  assert.equal(restringe.status, 422, `retificação que restringe: ${restringe.status}`);
  assert.equal(restringe.json?.erro?.codigo, 'entrada_invalida');
  assert.equal(versoesCompartilhado(), v0);
  const mantem = await retificar('equipe_e_familia');
  assert.equal(mantem.status, 200, `retificação na mesma audiência: ${mantem.status}`);
  assert.equal(mantem.json.dados.versao, 2);
  // Retificação de uma retificação (v3 sobre a v2): mesma regra.
  const restringeV2 = await retificar('equipe', 2);
  assert.equal(restringeV2.status, 422, `restringir sobre a v2: ${restringeV2.status}`);
  assert.equal(versoesCompartilhado(), v0 + 1);
  const mantemV2 = await retificar('equipe_e_familia', 2);
  assert.equal(mantemV2.status, 200, `manter sobre a v2: ${mantemV2.status}`);
  assert.equal(mantemV2.json.dados.versao, 3);
  const lidoFamilia = await ler(a);
  assert.equal(lidoFamilia.status, 200);
  assert.equal(
    lidoFamilia.json.dados.find((i) => i.diario_registro_id === criados.compartilhado)?.versao,
    3,
  );
  ok(
    'CM retifica o compartilhado: restringir 422 entrada_invalida, nada gravado; mesma audiência 200 (v2); sobre a v2, restringir 422 e manter 200 (v3); a família vê a v3',
  );
  const semVinculo = await ler(cm, P2);
  assert.equal(semVinculo.status, 403);
  ok('profissional sem vínculo com P2 lê o Diário de P2: 403');
}
{
  // Revogação pela administração (não a saída): a sessão de B deixa de valer.
  sql(`update identidade.sessao set revogada_em = clock_timestamp(),
    revogada_por_usuario_id = '${pessoa(1)}',
    motivo_revogacao_cifrado = '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'
    where session_id = '${b['x-sessao']}' and revogada_em is null`);
  const r = await ler(b, P2);
  assert.equal(r.status, 401, `sessão revogada: ${r.status}`);
  ok('sessão de B revogada pela administração: Diário de P2 401');
}
{
  const b2 = await entrarFamilia(familiaB);
  assert.equal((await ler(b2, P2)).status, 200);
  const saida = await chamar('auth', '/api/familiar/sessao/sair', {
    metodo: 'POST',
    headers: { ...b2, Origin: origem },
    corpo: {},
  });
  assert.equal(saida.status, 200);
  const r = await ler(b2, P2);
  assert.equal(r.status, 401);
  ok('nova sessão de B lê P2 (200), encerra a sessão e o Diário de P2 passa a 401');
}
{
  const b3 = await entrarFamilia(familiaB);
  assert.equal((await ler(b3, P2)).status, 200);
  sql(`update public.usuario set ativo = false where id = '${familiaB}'`);
  const r = await ler(b3, P2);
  assert.equal(r.status, 401, `conta desativada: ${r.status}`);
  assert.equal(r.json?.dados, undefined);
  const g = await gravar(b3, relato(), P2);
  assert.equal(g.status, 401, `gravação com conta desativada: ${g.status}`);
  ok('conta de B desativada com sessão aberta: leitura 401 e gravação 401, sem dados');
}
{
  sql(`update cadastro.acesso_paciente set revogada_em = clock_timestamp(),
    revogado_por_usuario_id = '${pessoa(1)}',
    motivo_revogacao_cifrado = '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'
    where usuario_id = '${familiaA}' and paciente_id = '${P1}' and revogada_em is null`);
  const r = await ler(a);
  // A só tinha vínculo com P1: sem vínculo vigente algum, a sessão familiar não se resolve.
  assert.equal(r.status, 401, `após revogação: ${r.status}`);
  assert.equal(r.json?.dados, undefined);
  const g = await gravar(a, relato());
  assert.equal(g.status, 401, `gravação após revogação: ${g.status}`);
  ok(`vínculo de A revogado: leitura ${r.status} e gravação ${g.status}, sem dados`);
}
console.log('DIARIO_FAMILIA_DEPOIS_OK');
