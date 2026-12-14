import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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
const slot = Number(env('FFCM_PILHA_SLOT'));
for (const url of [supabaseUrl, edge]) assert.match(url, /^http:\/\/127\.0\.0\.1:554\d{2}$/);
assert.match(projeto, /^ffcmapp(?:-[a-z0-9]+)*$/);
const porta = Number(new URL(supabaseUrl).port);
assert.ok(Number.isInteger(slot) && slot >= 1 && slot <= 4);
assert.equal(porta, 55421 + (slot - 1) * 20);
const origem = `https://localhost:${porta + 6}`;
const sql = (input: string) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      `supabase_db_${projeto}`,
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

const periodo = { inicio: '2026-12-11T00:00:00Z', fim: '2026-12-12T00:00:00Z' };
const evento = {
  id: 'eventoficticio',
  status: 'confirmed',
  etag: 'revisao1',
  summary: 'Compromisso fictício particular',
  start: { dateTime: '2026-12-11T14:00:00Z' },
  end: { dateTime: '2026-12-11T15:00:00Z' },
};
let versao: Record<string, unknown> = evento;
const segundoEvento = { ...evento, id: 'segundoevento', summary: 'Segundo compromisso fictício' };
const terceiroEvento = {
  ...evento,
  id: 'terceiroevento',
  summary: 'Terceiro compromisso fictício',
};
let quandoLerTerceiro: (() => Promise<void>) | undefined;
const stub = await iniciarStubIntegracoes({
  porta: porta + 7,
  async lerAgendaImportacao(id) {
    if (id === evento.id) return versao;
    if (id === segundoEvento.id) return segundoEvento;
    if (id === terceiroEvento.id) {
      await quandoLerTerceiro?.();
      return terceiroEvento;
    }
    if (id) return undefined;
    return {
      accessRole: 'owner',
      items: [
        versao,
        segundoEvento,
        terceiroEvento,
        {
          ...evento,
          id: 'eventoespelhado',
          extendedProperties: { private: { origem: 'ffcmapp-espelho' } },
        },
        {
          ...evento,
          id: 'eventoescrito',
          extendedProperties: { private: { ffcm_operacao: 'escrita-ficticia' } },
        },
      ],
    };
  },
});
try {
  sql(
    "select vault.create_secret('cliente-importacao-ficticio.apps.googleusercontent.com','ffcmapp.integracao.google_importacao_client_id','fixture local fictícia');" +
      "select vault.create_secret('segredo-importacao-ficticio','ffcmapp.integracao.google_importacao_client_secret','fixture local fictícia');",
  );
  execFileSync(
    'scripts/local/pilha-edge-local.sh',
    [
      'servir',
      'agenda-google',
      `FFCM_APP_ORIGIN=${origem}`,
      `SUPABASE_URL=${supabaseUrl}`,
      `FFCM_AGENDA_IMPORTACAO_PILOTO=${JSON.stringify({ ativo: true, origem, ref: 'local' })}`,
      `FFCM_INTEGRACOES_STUB_URL=http://127.0.0.1:${porta + 7}`,
      'FFCM_INTEGRACOES_REAIS_LOCAL=0',
      'FFCM_VAULT_DB_HOST=127.0.0.1',
      `FFCM_VAULT_DB_PORT=${porta + 4}`,
      'FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev',
      'FFCM_VAULT_DB_CA=',
    ],
    { stdio: 'ignore' },
  );
  const ambiente = {
    supabaseUrl,
    anon: env('FFCM_SUPABASE_ANON_KEY'),
    segredoJwt: env('FFCM_PROVA_JWT_SECRET'),
  };
  sql(`update identidade.sessao set encerrada_em = null where session_id = '${sessao(4)}';`);
  const titular = await criarSessaoFicticia(ambiente, 2);
  const outro = await criarSessaoFicticia(ambiente, 4);
  const admin = await criarSessaoFicticia(ambiente, 1);
  const chamar = async (caminho: string, headers: HeadersInit, corpo?: object) => {
    const url = new URL(caminho, origem);
    const assinatura = await assinarCaminhoLocal(
      'agenda-google',
      url,
      env('FFCM_PROXY_ASSINATURA_MESTRA'),
    );
    const pedido = new Headers(headers);
    if (assinatura) pedido.set('x-nf-sign', assinatura);
    if (corpo) {
      pedido.set('origin', origem);
      pedido.set('content-type', 'application/json');
    }
    return fetch(`${edge}/agenda-google${caminho}`, {
      method: corpo ? 'POST' : 'GET',
      headers: pedido,
      redirect: 'manual',
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  };
  const cabecalhos = (n: 1 | 2 | 4) => ({
    cookie:
      n === 2 ? titular.cabecalhoCookie : n === 4 ? outro.cabecalhoCookie : admin.cabecalhoCookie,
    'x-sessao': sessao(n),
  });
  const operar = (dados: object, n: 1 | 2 | 4 = 2) =>
    chamar('/api/agenda/google/importacao', cabecalhos(n), dados);
  const chamadasAntesAdmin = stub.chamadas.length;
  assert.equal((await operar({ acao: 'listar', ...periodo }, 1)).status, 403);
  assert.equal(
    (
      await chamar(
        '/api/agenda/google/conectar',
        {
          ...cabecalhos(1),
          'x-ffcm-agenda-importacao': '1',
        },
        {},
      )
    ).status,
    401,
  );
  assert.equal(stub.chamadas.length, chamadasAntesAdmin);
  console.log('AGENDA_IMPORTACAO_EDGE_ADMIN_RECUSADO_OK');
  async function conectarTitular() {
    const iniciar = await chamar(
      '/api/agenda/google/conectar',
      {
        ...cabecalhos(2),
        'x-ffcm-agenda-importacao': '1',
      },
      {},
    );
    assert.equal(iniciar.status, 200);
    const { url } = await iniciar.json();
    assert.equal(new URL(url).origin, stub.url);
    const volta = new URL((await fetch(url, { redirect: 'manual' })).headers.get('location') ?? '');
    const cookieOAuth = iniciar.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookieOAuth);
    const retorno = await chamar(volta.pathname + volta.search, {
      cookie: `${titular.cabecalhoCookie}; ${cookieOAuth}`,
    });
    assert.equal(retorno.status, 303);
    assert.equal(retorno.headers.get('location'), `${origem}/?agenda-importacao=conectada#agenda`);
  }
  await conectarTitular();

  async function duranteAceite(comprovante: string, mudar: () => Promise<void>) {
    const chegou = Promise.withResolvers<void>();
    const liberar = Promise.withResolvers<void>();
    quandoLerTerceiro = () => {
      chegou.resolve();
      return liberar.promise;
    };
    const resposta = operar({ acao: 'aceitar', comprovante });
    try {
      await Promise.race([
        chegou.promise,
        resposta.then((r) => {
          throw new Error(`Aceite terminou antes da consulta Google: ${r.status}.`);
        }),
      ]);
      await mudar();
    } finally {
      liberar.resolve();
      quandoLerTerceiro = undefined;
    }
    return resposta;
  }

  const previa = await operar({ acao: 'previa', ...periodo });
  assert.equal(previa.status, 200);
  const { itens } = await previa.json();
  assert.equal(itens.length, 3);
  assert.equal(itens[0].titulo, evento.summary);
  assert.deepEqual(Object.keys(itens[0]).sort(), ['comprovante', 'fim', 'inicio', 'titulo']);
  const aceitar = { acao: 'aceitar', comprovante: itens[0].comprovante };
  assert.deepEqual(
    (await Promise.all([operar(aceitar), operar(aceitar)])).map((r) => r.status),
    [200, 200],
  );
  const lista = await (await operar({ acao: 'listar', ...periodo })).json();
  assert.equal(lista.disponivel, true);
  assert.equal(lista.itens.length, 1);
  assert.equal(lista.itens[0].titulo, evento.summary);
  assert.equal((await (await operar({ acao: 'listar', ...periodo }, 4)).json()).itens.length, 0);
  assert.equal((await operar({ acao: 'retirar', id: lista.itens[0].id }, 4)).ok, false);
  assert.equal((await operar(aceitar, 4)).ok, false);
  assert.equal(
    sql(
      "select count(*) from identidade.agenda_importacao_compromisso where titulo_cifrado::text like '%Compromisso fictício particular%'",
    ),
    '0',
  );

  versao = { ...evento, etag: 'revisao2', summary: 'Compromisso fictício alterado' };
  const alteracao = await (await operar({ acao: 'conferir', id: lista.itens[0].id })).json();
  assert.equal(alteracao.estado, 'atualizar');
  assert.equal(
    (await (await operar({ acao: 'listar', ...periodo })).json()).itens[0].titulo,
    evento.summary,
  );
  assert.equal((await operar({ acao: 'aceitar', comprovante: alteracao.comprovante })).status, 200);
  versao = { id: evento.id, status: 'cancelled' };
  const cancelamento = await (await operar({ acao: 'conferir', id: lista.itens[0].id })).json();
  assert.equal(cancelamento.estado, 'cancelar');
  assert.equal((await (await operar({ acao: 'listar', ...periodo })).json()).itens.length, 1);
  assert.equal(
    (await operar({ acao: 'aceitar', comprovante: cancelamento.comprovante })).status,
    200,
  );
  assert.equal((await (await operar({ acao: 'listar', ...periodo })).json()).itens.length, 0);

  assert.equal((await operar({ acao: 'aceitar', comprovante: itens[1].comprovante })).status, 200);
  const terceiro = itens.find((item: { titulo: string }) => item.titulo === terceiroEvento.summary);
  assert.ok(terceiro);
  const expirado = await duranteAceite(terceiro.comprovante, async () => {
    sql(`update auth.sessions set not_after = clock_timestamp() where id = '${sessao(2)}';`);
  });
  assert.equal(expirado.status, 401);
  sql(`update auth.sessions set not_after = null where id = '${sessao(2)}';`);
  assert.equal(
    sql(
      "select count(*) from identidade.agenda_importacao_compromisso where evento_id='terceiroevento';",
    ),
    '0',
  );
  console.log('AGENDA_IMPORTACAO_EDGE_AUTH_EXPIRADO_NO_ACEITE_OK');

  const desconectado = await duranteAceite(terceiro.comprovante, async () => {
    assert.equal((await operar({ acao: 'desconectar' })).status, 200);
  });
  assert.equal(desconectado.ok, false);
  const antes = stub.chamadas.length;
  assert.equal((await operar({ acao: 'aceitar', comprovante: terceiro.comprovante })).ok, false);
  assert.equal(stub.chamadas.length, antes);
  const preservada = await (await operar({ acao: 'listar', ...periodo })).json();
  assert.equal(preservada.conectada, false);
  assert.equal(preservada.itens.length, 1);
  assert.equal(preservada.itens[0].titulo, segundoEvento.summary);
  console.log('AGENDA_IMPORTACAO_EDGE_DESCONECTOU_DURANTE_ACEITE_OK');

  await conectarTitular();
  const novaPrevia = await (await operar({ acao: 'previa', ...periodo })).json();
  assert.equal(novaPrevia.itens.length, 1);
  const revogado = await duranteAceite(novaPrevia.itens[0].comprovante, async () => {
    sql(
      `update identidade.sessao set revogada_em = clock_timestamp(), revogada_por_usuario_id = '${pessoa(1)}',
      motivo_revogacao_cifrado = '{"formato":1,"key_id":"tf","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'
      where usuario_id = '${pessoa(2)}';`,
    );
  });
  assert.equal(revogado.status, 401);
  assert.equal((await operar({ acao: 'listar', ...periodo })).status, 401);
  assert.equal(
    sql(
      "select count(*) from identidade.agenda_importacao_compromisso where evento_id='terceiroevento';",
    ),
    '0',
  );
  console.log('AGENDA_IMPORTACAO_EDGE_REVOGOU_DURANTE_ACEITE_OK');
  assert.ok(
    stub.chamadas.filter((c) => c.caminho.includes('/calendars/')).every((c) => c.metodo === 'GET'),
  );
  console.log('AGENDA_IMPORTACAO_EDGE_GOOGLE_SIMULADO_OK');
} finally {
  await stub.fechar();
}
