import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as esperar } from 'node:timers/promises';
import {
  andamentoCadastroRelatoPortalSchema,
  caminhoCadastroRelatoPortal,
  caminhoOriginalRelatoPortal,
  originalRelatoPortalSchema,
} from '../packages/contracts/src/cadastro-relato-portal.ts';
import { uuidSchema } from '../packages/contracts/src/comum.ts';
import { mensagensErro } from '../packages/contracts/src/erros.ts';
import { cookiesDaSessao, jws } from './paridade-edge/sessao-ficticia.ts';

const {
  FFCM_APP_ORIGIN: origem,
  FFCM_PROVA_EDGE_BASE: edge,
  FFCM_PILHA_PROJETO: projeto,
  FFCM_PILHA_DIR: pasta,
  FFCM_PILHA_SLOT: slot,
  FFCM_SERVIDOR_LOCAL_PORTA: porta,
  FFCM_EDGE_PORTA: portaEdge,
  FFCM_SUPABASE_URL: supabase,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredo,
} = process.env;
assert.match(slot ?? '', /^[234]$/);
assert.match(projeto ?? '', new RegExp(`^ffcmapp-[a-z0-9-]+-s${slot}$`));
assert.ok(pasta && existsSync(`${pasta}/2a-http-fixture`), '[TESTE] Sentinela do runner ausente.');
const deslocamento = 20 * (Number(slot) - 1);
assert.equal(origem, `http://localhost:${porta}`);
assert.equal(origem, `http://localhost:${55427 + deslocamento}`);
assert.equal(edge, `http://127.0.0.1:${portaEdge}`);
assert.equal(edge, `http://127.0.0.1:${55426 + deslocamento}`);
assert.equal(supabase, `http://127.0.0.1:${55421 + deslocamento}`);
assert.ok(anon && segredo, '[TESTE] Auth do slot ausente.');

const caso = '7f300000-0000-4000-8000-000000000001';
const outroCaso = '7f300000-0000-4000-8000-000000000002';
const usuario = (sufixo) => `7f000000-0000-4000-8000-0000000000${sufixo}`;
const sessao = (sufixo) => `7f100000-0000-4000-8000-0000000000${sufixo}`;
const familia = (id = caso) => caminhoCadastroRelatoPortal.replace(':paciente_id', id);
const original = (id, paciente = caso) =>
  caminhoOriginalRelatoPortal.replace(':paciente_id', paciente).replace(':relato_id', id);

const sql = (input) =>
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
    { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] },
  ).trim();

async function conta(ator, sessaoAtual = ator, metodo = 'oauth') {
  const agora = Math.floor(Date.now() / 1_000);
  const token = jws(
    {
      iss: `${supabase}/auth/v1`,
      aud: 'authenticated',
      role: 'authenticated',
      sub: usuario(ator),
      session_id: sessao(sessaoAtual),
      email: `${usuario(ator)}@example.test`,
      aal: 'aal1',
      amr: [{ method: metodo, timestamp: agora }],
      iat: agora,
      exp: agora + 600,
    },
    segredo,
  );
  const cookies = await cookiesDaSessao(supabase, anon, token);
  return {
    Cookie: [...cookies].map(([nome, valor]) => `${nome}=${valor}`).join('; '),
    'X-Sessao': sessao(sessaoAtual),
  };
}

function pedir(
  caminho,
  { sessao: credencial, metodo = 'GET', corpo, ajustar, direto = false, sinal } = {},
) {
  const headers = new Headers(credencial);
  if (metodo === 'POST') {
    headers.set('Origin', origem);
    headers.set('Content-Type', 'application/json');
  }
  ajustar?.(headers);
  return fetch(`${direto ? `${edge}/api` : origem}${caminho}`, {
    method: metodo,
    headers,
    body: corpo,
    redirect: 'manual',
    cache: 'no-store',
    signal: sinal ?? AbortSignal.timeout(20_000),
  });
}

function privados(resposta) {
  assert.equal(resposta.headers.get('cache-control'), 'private, no-store');
  assert.equal(resposta.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(resposta.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(resposta.headers.has('set-cookie'), false);
}

async function negar(rotulo, pedido, status, codigo, semCorpo = false) {
  const resposta = await pedido;
  assert.equal(resposta.status, status, rotulo);
  privados(resposta);
  if (semCorpo) {
    assert.equal(await resposta.text(), '', rotulo);
    return;
  }
  const json = await resposta.json();
  assert.deepEqual(Object.keys(json).sort(), ['erro', 'request_id'], rotulo);
  assert.deepEqual(Object.keys(json.erro).sort(), ['codigo', 'mensagem'], rotulo);
  assert.equal(json.erro.codigo, codigo, rotulo);
  assert.ok(
    json.erro.mensagem === mensagensErro[codigo],
    `${rotulo}: mensagem pública divergente.`,
  );
  uuidSchema.parse(json.request_id);
  return json.erro;
}

async function dados(rotulo, pedido, schema = andamentoCadastroRelatoPortalSchema) {
  const resposta = await pedido;
  assert.equal(resposta.status, 200, rotulo);
  privados(resposta);
  const json = await resposta.json();
  const validado = schema.safeParse(json.dados);
  assert.ok(validado.success, `${rotulo}: DTO inválido.`);
  uuidSchema.parse(json.request_id);
  return validado.data;
}

async function perderResposta(pedido, rotulo) {
  // Simula a perda depois do commit. O cliente recebe os headers, desiste do corpo e
  // precisa repetir o comando original. Um timeout antes do commit não seria determinístico.
  const controlador = new AbortController();
  const resposta = await pedido(AbortSignal.any([controlador.signal, AbortSignal.timeout(20_000)]));
  assert.equal(resposta.status, 200, rotulo);
  privados(resposta);
  controlador.abort();
  await assert.rejects(() => resposta.json(), { name: 'AbortError' });
}

const fase = process.argv[2];
assert.ok(fase === 'desligada' || fase === 'ligada');
if (fase === 'desligada') {
  await negar('flag off familiar', pedir(familia()), 404, 'nao_encontrado');
  await negar('flag off clínica', pedir(original(crypto.randomUUID())), 404, 'nao_encontrado');
  console.log('[TESTE] HTTP_FLAG_OFF_OK');
  process.exit(0);
}

const primeiraFamilia = await conta('e1', 'e1', 'password');
const segundaFamilia = await conta('e2', 'e2', 'password');
const cm = await conta('0c');
const profissional = await conta('0b');
const rascunho = '[TESTE] Rascunho da primeira família.';
const textoFinal = '[TESTE] Original.\r\n🙂  Espaços finais. ';
const salvar = (texto, revisao = null) => ({
  acao: 'salvar',
  comando_id: crypto.randomUUID(),
  texto,
  revisao,
});
const primeiro = salvar(rascunho);
const consultar = (sessao, caminho = familia()) => pedir(caminho, { sessao });
const postar = (sessao, comando, opcoes = {}) =>
  pedir(familia(), {
    sessao,
    metodo: 'POST',
    corpo: JSON.stringify(comando),
    ...opcoes,
  });
const ler = (sessao, id, paciente) => pedir(original(id, paciente), { sessao });

for (const metodo of ['HEAD', 'PUT', 'OPTIONS']) {
  await negar(metodo, pedir(familia(), { metodo }), 404, 'nao_encontrado', metodo === 'HEAD');
}
await negar(
  'POST clínico',
  pedir(original(crypto.randomUUID()), { metodo: 'POST' }),
  404,
  'nao_encontrado',
);
for (const origemIndevida of [null, 'https://outra-origem.example.test']) {
  await negar(
    'Origin',
    postar(primeiraFamilia, primeiro, {
      ajustar: (h) => {
        if (origemIndevida) h.set('Origin', origemIndevida);
        else h.delete('Origin');
      },
    }),
    403,
    'sem_permissao',
  );
}
await negar(
  'x-sessao ausente',
  pedir(familia(), { sessao: { Cookie: primeiraFamilia.Cookie } }),
  401,
  'nao_autenticado',
);
// O isolate HS256 usa getUser; a RPC compara a sessão do atestado com a claim assinada.
await negar(
  'x-sessao diferente da claim',
  pedir(familia(), { sessao: primeiraFamilia, ajustar: (h) => h.set('X-Sessao', sessao('e2')) }),
  403,
  'sem_permissao',
);
await negar(
  'content-type',
  postar(primeiraFamilia, primeiro, { ajustar: (h) => h.set('Content-Type', 'text/plain') }),
  422,
  'entrada_invalida',
);
await negar('query', consultar(primeiraFamilia, `${familia()}?teste=1`), 422, 'entrada_invalida');
const corpoValido = JSON.stringify(primeiro);
await negar(
  '8.193 bytes',
  postar(primeiraFamilia, primeiro, { corpo: corpoValido.padEnd(8_193, ' ') }),
  422,
  'entrada_invalida',
);
await negar(
  'Edge sem assinatura',
  pedir(familia(), { sessao: primeiraFamilia, direto: true }),
  404,
  'nao_encontrado',
);
await negar('outro caso', consultar(primeiraFamilia, familia(outroCaso)), 403, 'sem_permissao');
assert.equal((await dados('estado inicial', consultar(primeiraFamilia))).estado, 'inicial');
console.log('[TESTE] HTTP_GUARDAS_E_REWRITE_OK');

await perderResposta(
  (sinal) => postar(primeiraFamilia, primeiro, { sinal }),
  'gravação sem corpo recebido',
);
const salvo = await dados('replay da gravação', postar(primeiraFamilia, primeiro));
assert.ok(salvo.estado === 'rascunho' && salvo.revisao.versao === 1 && salvo.texto === rascunho);
await negar(
  'mesma chave com texto diferente',
  postar(primeiraFamilia, { ...primeiro, texto: textoFinal }),
  409,
  'conflito_idempotencia',
);
assert.equal((await dados('segunda família isolada', consultar(segundaFamilia))).estado, 'inicial');
await negar(
  'segunda família tenta enviar revisão alheia',
  postar(segundaFamilia, { acao: 'enviar', revisao: salvo.revisao }),
  409,
  'conflito_versao',
);
const comandoDaSegunda = salvar('[TESTE] Rascunho da segunda família.');
const salvoDaSegunda = await dados(
  'rascunho independente',
  postar(segundaFamilia, comandoDaSegunda),
);
assert.ok(salvoDaSegunda.estado === 'rascunho' && salvoDaSegunda.revisao.id !== salvo.revisao.id);

sql(
  `update identidade.sessao set encerrada_em=clock_timestamp() where session_id='${sessao('e1')}';`,
);
await negar('sessão encerrada', consultar(primeiraFamilia), 401, 'nao_autenticado');
const novaSessao = await conta('e1', 'e3', 'password');
const retomado = await dados('nova sessão retoma', consultar(novaSessao));
assert.ok(
  retomado.estado === 'rascunho' &&
    retomado.revisao.id === salvo.revisao.id &&
    retomado.texto === rascunho,
);
const atual = await dados(
  'revisão seguinte',
  postar(novaSessao, salvar(textoFinal, salvo.revisao)),
);
assert.ok(atual.estado === 'rascunho' && atual.revisao.versao === 2);
await negar(
  'revisão ultrapassada ao salvar',
  postar(novaSessao, salvar(rascunho, salvo.revisao)),
  409,
  'conflito_versao',
);
await negar(
  'revisão ultrapassada ao enviar',
  postar(novaSessao, { acao: 'enviar', revisao: salvo.revisao }),
  409,
  'conflito_versao',
);

const envio = { acao: 'enviar', revisao: atual.revisao };
const [, recebido] = await Promise.all([
  perderResposta(
    (sinal) => postar(novaSessao, envio, { sinal }),
    'envio concorrente sem corpo recebido',
  ),
  dados('envio concorrente', postar(novaSessao, envio)),
]);
const replay = await dados('replay do envio', postar(novaSessao, envio));
assert.equal(recebido.estado, 'enviado');
assert.deepEqual(replay, recebido);
const id = uuidSchema.parse(recebido.recibo.id);
console.log('[TESTE] HTTP_REVISAO_E_RECIBO_OK');

const lido = await dados('titular lê o original', ler(cm, id), originalRelatoPortalSchema);
assert.ok(lido.texto === textoFinal, 'O original deve preservar o texto integral.');
assert.equal(lido.id, id);
assert.equal(lido.paciente_id, caso);
assert.equal(lido.autor_id, usuario('e1'));
assert.equal(lido.origem, 'portal');
assert.equal(lido.versao, 1);
assert.equal(lido.recebido_em, recebido.recibo.recebido_em);
await negar('outro profissional com vínculo', ler(profissional, id), 403, 'sem_permissao');
await negar('titular de outro caso', ler(cm, id, outroCaso), 403, 'sem_permissao');
await negar('referência inexistente', ler(cm, crypto.randomUUID()), 404, 'nao_encontrado');
// A rota clínica exige a sessão da equipe: a sessão familiar não é admitida nesta audiência.
await negar('família na própria referência', ler(novaSessao, id), 401, 'nao_autenticado');

const env = '{"formato":1,"key_id":"fixture","nonce":"AA","ciphertext":"AA","tag":"AA"}';
const vinculo = (ator) =>
  `paciente_id='${caso}' and usuario_id='${usuario(ator)}' and revogada_em is null`;
function revogar(ator) {
  sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
    revogado_por_usuario_id='${usuario('0a')}', motivo_revogacao_cifrado='${env}' where ${vinculo(ator)};`);
}
revogar('e2');
await negar(
  'revogada não recupera a gravação',
  postar(segundaFamilia, comandoDaSegunda),
  401,
  'nao_autenticado',
);
await negar(
  'revogada não envia',
  postar(segundaFamilia, { acao: 'enviar', revisao: salvoDaSegunda.revisao }),
  401,
  'nao_autenticado',
);
sql(`insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
   values (gen_random_uuid(),'${caso}','${usuario('e2')}','${usuario('0a')}','${env}');`);
assert.equal(
  (await dados('novo vínculo sem texto anterior', consultar(segundaFamilia))).estado,
  'inicial',
);
await negar(
  'novo vínculo não envia revisão antiga',
  postar(segundaFamilia, { acao: 'enviar', revisao: salvoDaSegunda.revisao }),
  409,
  'conflito_versao',
);
revogar('e1');
await negar('revogada não recupera o recibo', postar(novaSessao, envio), 401, 'nao_autenticado');
assert.ok(
  (await dados('original preservado após revogação', ler(cm, id), originalRelatoPortalSchema))
    .texto === textoFinal,
);

sql(`with evento as (
  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
  values(gen_random_uuid(),'${usuario('0a')}','fixture','acompanhamento_caso','${caso}','permitido',gen_random_uuid()) returning id
) insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
select gen_random_uuid(),'${caso}',2,'ativo','${usuario('0b')}',id,'${usuario('0a')}' from evento;`);
await negar('ex-CM ainda vinculado', ler(cm, id), 403, 'sem_permissao');
assert.equal(
  (await dados('novo titular', ler(profissional, id), originalRelatoPortalSchema)).id,
  id,
);
sql("update identidade.configuracao_sistema set valor='false' where chave='ffcm.anamnese.ativa';");
let recusada;
for (let tentativa = 0; tentativa < 18; tentativa++) {
  const resposta = await ler(profissional, id);
  if (resposta.status !== 200) {
    recusada = resposta;
    break;
  }
  await resposta.body?.cancel();
  await esperar(2_000);
}
assert.ok(recusada, 'Anamnese permaneceu habilitada após a janela do cache.');
// Durante a expiração do cache a guarda da RPC pode recusar antes da guarda Edge.
if (recusada.status === 404)
  await negar('Anamnese desligada na RPC', recusada, 404, 'nao_encontrado');
else await negar('Anamnese desligada na Edge', recusada, 503, 'servico_indisponivel');

assert.equal(
  sql(`select count(*) = 1 and bool_and(autor_id='${usuario('e1')}') and
  bool_and(rascunho_versao=2 and conteudo->>'key_id'='fixture-v1' and conteudo ? 'ciphertext'
           and strpos(conteudo::text, '[TESTE]')=0)
  from cadastro.cadastro_relato_portal_original where paciente_id='${caso}';`),
  't',
);
assert.equal(
  sql(`select count(*) = 2 and bool_and(case when autor_id='${usuario('e1')}'
    then recebido_em is not null and conteudo is null
    else recebido_em is null and coalesce(conteudo->>'key_id'='fixture-v1' and conteudo ? 'ciphertext'
         and strpos(conteudo::text, '[TESTE]')=0,false) end)
  from cadastro.cadastro_relato_portal_rascunho where paciente_id='${caso}';`),
  't',
);
assert.equal(
  sql(`select not exists(select 1 from auditoria.evento e
  where tipo_objeto='cadastro_relato_portal' and (strpos(to_jsonb(e)::text,'[TESTE]')>0
  or strpos(to_jsonb(e)::text,'ciphertext')>0
  or (resultado='negado' and (objeto_id is not null or paciente_id is not null))));`),
  't',
);
console.log('[TESTE] HTTP_AUTORIZACAO_E_ORIGINAL_OK');
