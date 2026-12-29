import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as esperar } from 'node:timers/promises';
import { createServerClient } from '@supabase/ssr';
import {
  andamentoCadastroRelatoPortalSchema,
  caminhoCadastroRelatoPortal,
  caminhoDisponibilidadeRelatoPortal,
  caminhoOriginalRelatoPortal,
  disponibilidadeRelatoPortalSchema,
  definicaoAtualRelatoPortal,
  originalRelatoPortalSchema,
} from '../packages/contracts/src/cadastro-relato-portal.ts';
import {
  erroRespostaSchema,
  sucessoRespostaSchema,
  uuidSchema,
} from '../packages/contracts/src/comum.ts';
import { codigosErro } from '../packages/contracts/src/erros.ts';
import { jws } from './paridade-edge/sessao-ficticia.ts';
import { conferirAdmissaoAuth } from './prova-cadastro-relato-portal-auth.mjs';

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

async function conta(rotulo, ator, sessaoAtual = ator, metodo = 'oauth') {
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
  // O helper de paridade admite cookie cru após recusa do Auth, útil para suas negativas.
  // Nesta prova toda credencial da matriz precisa ser aceita pelo Auth antes de usá-la.
  const cookies = new Map();
  await conferirAdmissaoAuth({
    ator: rotulo,
    fase,
    usuarioEsperado: usuario(ator),
    cookies,
    admitir: () => {
      const cliente = createServerClient(supabase, anon, {
        auth: { autoRefreshToken: false, detectSessionInUrl: false },
        cookies: {
          getAll: () => [],
          setAll: (gravados) => {
            for (const { name, value } of gravados) cookies.set(name, value);
          },
        },
      });
      return cliente.auth.setSession({ access_token: token, refresh_token: 'x' });
    },
  });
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
  assert.ok(
    resposta.headers.get('cache-control') === 'private, no-store',
    'Cache-Control divergente.',
  );
  assert.ok(
    resposta.headers.get('x-content-type-options') === 'nosniff',
    'X-Content-Type-Options divergente.',
  );
  assert.ok(
    resposta.headers.get('referrer-policy') === 'no-referrer',
    'Referrer-Policy divergente.',
  );
  assert.equal(resposta.headers.has('set-cookie'), false);
}

function etapas(resposta) {
  return (resposta.headers.get('server-timing') ?? '')
    .split(',')
    .map(
      (metrica) =>
        /^(borda|auth|sessao|cofre|config|rpc|total);dur=\d+(?:\.\d+)?(?:;desc="[1-9]\d*")?$/.exec(
          metrica.trim(),
        )?.[1] ?? 'ausente_ou_invalida',
    );
}

function registrarFronteira(resposta, rotulo, codigo, esperadas) {
  const medidas = etapas(resposta);
  console.log(
    `[TESTE] ${rotulo} status=${resposta.status} codigo=${codigo} etapas=${medidas.join(',')}`,
  );
  assert.deepEqual(medidas, esperadas, `${rotulo}: fronteira diferente da esperada.`);
}

async function negar(rotulo, pedido, status, codigo, { semCorpo = false, fronteira } = {}) {
  const resposta = await pedido;
  privados(resposta);
  if (semCorpo) {
    assert.equal(resposta.status, status, rotulo);
    assert.ok((await resposta.text()) === '', rotulo);
    return;
  }
  const json = await resposta.json().catch(() => null);
  const recebido = codigosErro.includes(json?.erro?.codigo)
    ? json.erro.codigo
    : 'envelope_invalido';
  if (fronteira) registrarFronteira(resposta, rotulo, recebido, fronteira);
  assert.equal(resposta.status, status, `${rotulo}: codigo=${recebido}`);
  const parsed = erroRespostaSchema.safeParse(json);
  assert.ok(
    parsed.success && !Object.hasOwn(parsed.data.erro, 'campos'),
    `${rotulo}: envelope público inválido.`,
  );
  assert.equal(parsed.data.erro.codigo, codigo, rotulo);
  return parsed.data.erro;
}

async function dados(
  rotulo,
  pedido,
  schema = andamentoCadastroRelatoPortalSchema,
  fronteira = null,
) {
  const resposta = await pedido;
  privados(resposta);
  const json = await resposta.json().catch(() => null);
  if (fronteira) {
    const codigo = codigosErro.includes(json?.erro?.codigo)
      ? json.erro.codigo
      : resposta.ok
        ? 'ok'
        : 'envelope_invalido';
    registrarFronteira(resposta, rotulo, codigo, fronteira);
  }
  assert.equal(resposta.status, 200, rotulo);
  const validado = sucessoRespostaSchema(schema).safeParse(json);
  assert.ok(validado.success, `${rotulo}: DTO inválido.`);
  return validado.data.dados;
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
  // C3: a interface só monta com esta sondagem positiva.
  await negar(
    'flag off sondagem',
    pedir(caminhoDisponibilidadeRelatoPortal),
    404,
    'nao_encontrado',
  );
  console.log('[TESTE] HTTP_FLAG_OFF_OK');
  process.exit(0);
}

const primeiraFamilia = await conta('familia_a', 'e1', 'e1', 'password');
const segundaFamilia = await conta('familia_b', 'e2', 'e2', 'password');
const cm = await conta('cm_titular', '0c');
const profissional = await conta('profissional_vinculado', '0b');
const rascunho = '[TESTE] Rascunho da primeira família.';
const textoFinal = '[TESTE] Original.\r\n🙂  Espaços finais. ';
const salvar = (texto, revisao, respostas) => ({
  acao: 'salvar',
  comando_id: crypto.randomUUID(),
  texto,
  revisao,
  respostas,
});
const confirmar = (texto, conferencia) => ({
  acao: 'salvar',
  comando_id: conferencia.comando_id,
  prova_conferencia: conferencia.prova,
  texto,
  revisao: null,
});
const escolhasVazias = { versao: definicaoAtualRelatoPortal.versao, apoio: null, momentos: [] };
const consultar = (sessao, caminho = familia()) => pedir(caminho, { sessao });
const postar = (sessao, comando, opcoes = {}) =>
  pedir(familia(), {
    sessao,
    metodo: 'POST',
    corpo: JSON.stringify(comando),
    ...opcoes,
  });
const ler = (sessao, id, paciente) => pedir(original(id, paciente), { sessao });
const snapshotRascunho = (id) =>
  sql(`
  select jsonb_build_object('id',r.id,'versao',r.versao,'conteudo',r.conteudo,
    'usado_em',r.usado_em,'recebido_em',r.recebido_em)
  from cadastro.cadastro_relato_portal_rascunho r
  where r.id='${uuidSchema.parse(id)}' and r.recebido_em is null and not exists (
    select 1 from cadastro.cadastro_relato_portal_original o where o.id=r.id
  );
`);

for (const metodo of ['HEAD', 'PUT', 'OPTIONS']) {
  await negar(metodo, pedir(familia(), { metodo }), 404, 'nao_encontrado', {
    semCorpo: metodo === 'HEAD',
  });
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
    postar(
      primeiraFamilia,
      {},
      {
        ajustar: (h) => {
          if (origemIndevida) h.set('Origin', origemIndevida);
          else h.delete('Origin');
        },
      },
    ),
    403,
    'sem_permissao',
  );
}
await negar(
  'x-sessao ausente',
  pedir(familia(), { sessao: { Cookie: primeiraFamilia.Cookie } }),
  401,
  'nao_autenticado',
  { fronteira: ['borda', 'total'] },
);
const fronteiraRpc = ['borda', 'auth', 'cofre', 'rpc', 'total'];
const estadoInicial = async (rotulo) => {
  const estado = await dados(
    rotulo,
    consultar(primeiraFamilia),
    andamentoCadastroRelatoPortalSchema,
    fronteiraRpc,
  );
  assert.ok(estado.estado === 'inicial' && estado.paciente_id === caso, rotulo);
  return estado.conferencia;
};
await estadoInicial('HTTP_SESSAO_VALIDA_ANTES');
// O isolate HS256 usa getUser; a RPC compara a sessão do atestado com a claim assinada.
await negar(
  'HTTP_X_SESSAO_DIVERGENTE_RPC',
  pedir(familia(), { sessao: primeiraFamilia, ajustar: (h) => h.set('X-Sessao', sessao('e2')) }),
  403,
  'sem_permissao',
  { fronteira: fronteiraRpc },
);
const primeiro = confirmar(rascunho, await estadoInicial('HTTP_SESSAO_VALIDA_DEPOIS'));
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
assert.equal(
  (
    await dados(
      'sondagem ligada sem sessão',
      pedir(caminhoDisponibilidadeRelatoPortal),
      disponibilidadeRelatoPortalSchema,
    )
  ).disponivel,
  true,
);
// Intertravamento: a Edge ligada não basta; sem a retenção no banco a família não alcança o rascunho.
sql(
  "update identidade.configuracao_sistema set valor='false' where chave='ffcm.cadastro_relato_portal.retencao_ativa';",
);
await negar('retenção desligada', consultar(primeiraFamilia), 404, 'nao_encontrado');
await negar(
  'retenção desligada ao salvar',
  postar(primeiraFamilia, primeiro),
  404,
  'nao_encontrado',
);
assert.equal(sql('select count(*) from cadastro.cadastro_relato_portal_rascunho;'), '0');
sql(
  "update identidade.configuracao_sistema set valor='true' where chave='ffcm.cadastro_relato_portal.retencao_ativa';",
);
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
const segundaConferencia = await dados('segunda família isolada', consultar(segundaFamilia));
assert.equal(segundaConferencia.estado, 'inicial');
await negar(
  'segunda família tenta enviar revisão alheia',
  postar(segundaFamilia, { acao: 'enviar', revisao: salvo.revisao }),
  409,
  'conflito_versao',
);
const comandoDaSegunda = confirmar(
  '[TESTE] Rascunho da segunda família.',
  segundaConferencia.conferencia,
);
const salvoDaSegunda = await dados(
  'rascunho independente',
  postar(segundaFamilia, comandoDaSegunda),
);
assert.ok(salvoDaSegunda.estado === 'rascunho' && salvoDaSegunda.revisao.id !== salvo.revisao.id);

sql(
  `update identidade.sessao set encerrada_em=clock_timestamp() where session_id='${sessao('e1')}';`,
);
await negar('sessão encerrada', consultar(primeiraFamilia), 401, 'nao_autenticado');
const novaSessao = await conta('familia_a_nova_sessao', 'e1', 'e3', 'password');
const retomado = await dados('nova sessão retoma', consultar(novaSessao));
assert.ok(
  retomado.estado === 'rascunho' &&
    retomado.revisao.id === salvo.revisao.id &&
    retomado.texto === rascunho,
);
const revisar = salvar(textoFinal, salvo.revisao, escolhasVazias);
const atual = await dados('revisão seguinte', postar(novaSessao, revisar));
assert.ok(atual.estado === 'rascunho' && atual.revisao.versao === 2);
const antesDoConflito = snapshotRascunho(atual.revisao.id);
assert.ok(antesDoConflito.length > 0, 'A revisão nova deve existir sem recibo ou original.');
assert.deepEqual(await dados('replay legítimo da revisão', postar(novaSessao, revisar)), atual);
assert.ok(
  snapshotRascunho(atual.revisao.id) === antesDoConflito,
  'O replay alterou a revisão salva.',
);
await negar(
  'revisão ultrapassada ao salvar',
  postar(novaSessao, salvar(rascunho, salvo.revisao, escolhasVazias)),
  409,
  'conflito_versao',
);
assert.ok(
  snapshotRascunho(atual.revisao.id) === antesDoConflito,
  'A gravação em conflito alterou o rascunho.',
);
await negar(
  'revisão ultrapassada ao enviar',
  postar(novaSessao, { acao: 'enviar', revisao: salvo.revisao }),
  409,
  'conflito_versao',
);
assert.ok(
  snapshotRascunho(atual.revisao.id) === antesDoConflito,
  'O envio em conflito alterou o rascunho.',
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
await negar(
  'novo vínculo não confirma a conferência anterior',
  postar(segundaFamilia, comandoDaSegunda),
  409,
  'conflito_versao',
);
assert.equal(
  (await dados('novo vínculo sem rascunho após replay', consultar(segundaFamilia))).estado,
  'inicial',
);
await negar(
  'novo vínculo não envia revisão antiga',
  postar(segundaFamilia, { acao: 'enviar', revisao: salvoDaSegunda.revisao }),
  409,
  'conflito_versao',
);
const conferenciaReconcedida = await dados(
  'conferência do novo vínculo',
  consultar(segundaFamilia),
);
assert.equal(conferenciaReconcedida.estado, 'inicial');
const comandoReconcedido = confirmar(comandoDaSegunda.texto, conferenciaReconcedida.conferencia);
const salvoReconcedido = await dados(
  'salvar no vínculo novo',
  postar(segundaFamilia, comandoReconcedido),
);
assert.ok(
  salvoReconcedido.estado === 'rascunho' && salvoReconcedido.texto === comandoDaSegunda.texto,
);
assert.equal(salvoReconcedido.revisao.versao, 1);
assert.notEqual(salvoReconcedido.revisao.id, salvoDaSegunda.revisao.id);
const idReconcedido = uuidSchema.parse(salvoReconcedido.revisao.id);
const antesDoReplay = snapshotRascunho(idReconcedido);
assert.ok(antesDoReplay.length > 0, 'O rascunho reconcedido deve existir sem recibo ou original.');
for (const [rotulo, comando] of [
  ['replay da primeira confirmação', comandoDaSegunda],
  [
    'gravação com revisão do vínculo antigo',
    salvar(comandoDaSegunda.texto, salvoDaSegunda.revisao, escolhasVazias),
  ],
  ['envio com revisão do vínculo antigo', { acao: 'enviar', revisao: salvoDaSegunda.revisao }],
]) {
  await negar(rotulo, postar(segundaFamilia, comando), 409, 'conflito_versao');
  assert.ok(
    snapshotRascunho(idReconcedido) === antesDoReplay,
    `${rotulo} alterou o rascunho novo.`,
  );
}
assert.deepEqual(
  await dados('retomada legítima após a recusa', consultar(segundaFamilia)),
  salvoReconcedido,
);
const retomadaReconcedida = JSON.parse(snapshotRascunho(idReconcedido));
const snapshotOriginal = JSON.parse(antesDoReplay);
const { usado_em: usadoEmAntes, ...camposAntes } = snapshotOriginal;
const { usado_em: usadoEmDepois, ...camposDepois } = retomadaReconcedida;
assert.ok(usadoEmDepois > usadoEmAntes, 'A retomada deve renovar o uso.');
assert.ok(
  JSON.stringify(camposAntes) === JSON.stringify(camposDepois),
  'A retomada mudou o conteúdo salvo.',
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
  sql(`select count(*) = 3 and bool_and(case when autor_id='${usuario('e1')}'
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

// Retenção: o rascunho não enviado do vínculo revogado sai no expurgo; o enviado e o original ficam.
assert.equal(sql('select operacao.expurgar_rascunhos_relato_portal();'), '1');
assert.equal(
  sql(`select count(*) = 2 and bool_and(
    (autor_id='${usuario('e1')}' and recebido_em is not null)
    or (id='${idReconcedido}' and autor_id='${usuario('e2')}' and recebido_em is null)
  ) from cadastro.cadastro_relato_portal_rascunho where paciente_id='${caso}';`),
  't',
);
assert.equal(
  sql(`select count(*) from cadastro.cadastro_relato_portal_original where paciente_id='${caso}';`),
  '1',
);
assert.equal(
  sql(`select count(*) = 1 and bool_and(paciente_id is null and operador_restrito='pg_cron.cadastro_relato_portal_expurgo')
  from auditoria.evento where acao='cadastro_relato_portal.expurgar';`),
  't',
);
console.log('[TESTE] HTTP_RETENCAO_OK');
