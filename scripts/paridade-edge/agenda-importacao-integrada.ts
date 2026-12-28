import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { configurarDependenciasEdge } from '../../supabase/functions/_shared/edge/dependencias-edge.ts';
import { iniciarStubIntegracoes, type OpcoesStub } from '../local/stub-integracoes.ts';
import { chaveDespacho, prepararCronLocal } from './agenda-espelho-cron-local.ts';
import { iniciarStubEspelho } from './agenda-espelho-stub-local.ts';
import {
  conferirTitularAntesDeIsolar,
  lerExclusao,
  observarDiario,
  provarDespacho,
  trocarConcessaoTitular,
} from './agenda-piloto-espelho.ts';
import { abrirListaNaFixture } from './agenda-importacao-revalidacao.ts';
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
const modo = process.argv[2];
const comEspelho = modo === 'm2-espelho';
const manutencao = modo === 'm2' || comEspelho;
assert.ok(modo === 'edge' || modo === 'chromium' || manutencao);
for (const url of [supabaseUrl, edge]) assert.match(url, /^http:\/\/127\.0\.0\.1:554\d{2}$/);
assert.match(projeto, /^ffcmapp(?:-[a-z0-9]+)*$/);
const porta = Number(new URL(supabaseUrl).port);
assert.ok(Number.isInteger(slot) && slot >= 1 && slot <= 4);
assert.equal(porta, 55421 + (slot - 1) * 20);
assert.equal(edge, `http://127.0.0.1:${porta + 5}`);
if (manutencao) {
  assert.equal(slot, 3);
  assert.match(projeto, /^ffcmapp-(?:[a-z0-9]+-)+s3$/);
  assert.equal(env('FFCM_INTEGRACOES_REAIS_LOCAL'), '0');
  assert.equal(env('FFCM_PILHA_SUPAVISOR'), '1');
  assert.ok(!process.env.FFCM_AGENDA_IMPORTACAO_HOSPEDADA);
}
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
const eventoParaRetirar = { ...evento, id: 'retiradaficticia', summary: 'Retirada fictícia' };
let incluirRetirada = false;
let quandoLerTerceiro: (() => Promise<void>) | undefined;
let proximoSubjectDivergente = false;
const stubEspelho = comEspelho
  ? await iniciarStubEspelho(porta + 7, (acao, marca) => observarDiario(sql, acao, marca))
  : undefined;
const opcoesImportacao: OpcoesStub = {
  // Somente o próximo ID token de importação muda. O dublê usa a chave normal, o nonce do pedido e o mesmo e-mail.
  subjectAgendaImportacao:
    modo === 'chromium'
      ? () => {
          if (!proximoSubjectDivergente) return 'google-pessoa-ficticia';
          proximoSubjectDivergente = false;
          return 'google-outra-pessoa-ficticia';
        }
      : undefined,
  porta: porta + (modo === 'chromium' ? 10 : 7),
  async lerAgendaImportacao(id) {
    if (id === evento.id) return versao;
    if (id === segundoEvento.id) return segundoEvento;
    if (id === eventoParaRetirar.id) return eventoParaRetirar;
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
        ...(incluirRetirada ? [eventoParaRetirar] : []),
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
};
const stub = stubEspelho ?? (await iniciarStubIntegracoes(opcoesImportacao));
const ajustesD8 = {
  FFCM_APP_ORIGIN: origem,
  SUPABASE_URL: supabaseUrl,
  FFCM_AGENDA_IMPORTACAO_PILOTO: manutencao
    ? ''
    : JSON.stringify({ ativo: true, origem, ref: 'local' }),
  FFCM_INTEGRACOES_STUB_URL: stub.url,
  FFCM_INTEGRACOES_REAIS_LOCAL: '0',
  FFCM_VAULT_DB_HOST: '127.0.0.1',
  FFCM_VAULT_DB_PORT: String(porta + 4),
  FFCM_VAULT_DB_USER: 'ffcmapp_vault_login.pooler-dev',
  FFCM_VAULT_DB_CA: '',
};
try {
  if (!manutencao)
    sql(
      "select vault.create_secret('cliente-importacao-ficticio.apps.googleusercontent.com','ffcmapp.integracao.google_importacao_client_id','fixture local fictícia');" +
        "select vault.create_secret('segredo-importacao-ficticio','ffcmapp.integracao.google_importacao_client_secret','fixture local fictícia');",
    );
  if (comEspelho) {
    assert.equal(sql('show transaction_isolation'), 'read committed');
    assert.equal(
      sql(`select not exists(select from vault.secrets where name in
      ('ffcmapp.integracao.google_importacao_client_id','ffcmapp.integracao.google_importacao_client_secret'))`),
      't',
    );
    prepararCronLocal(sql);
    sql(readFileSync('scripts/paridade-edge/agenda-piloto-titular.sql', 'utf8'));
    conferirTitularAntesDeIsolar(sql);
    sql(readFileSync('scripts/e2e-conectado/agenda.sql', 'utf8'));
    sql(`update identidade.configuracao_sistema set valor='false' where chave in
      ('ffcm.agenda_google.ativa','ffcm.agenda_google.espelho_ativo');`);
  }
  if (modo === 'edge' || manutencao)
    execFileSync(
      'scripts/local/pilha-edge-local.sh',
      [
        'servir',
        'agenda-google',
        ...(comEspelho ? [`FFCM_AGENDA_ESPELHO_DESPACHO_CHAVE=${chaveDespacho}`] : []),
        ...Object.entries(ajustesD8).map(([nome, valor]) => `${nome}=${valor}`),
      ],
      { stdio: 'ignore' },
    );
  const ambiente = {
    supabaseUrl,
    anon: env('FFCM_SUPABASE_ANON_KEY'),
    segredoJwt: env('FFCM_PROVA_JWT_SECRET'),
  };
  sql(`update identidade.sessao set encerrada_em = null where session_id = '${sessao(4)}';`);
  if (!manutencao)
    sql(`insert into identidade.agenda_importacao_inscricao(origem,usuario_id,concessao_id,subject)
    select '${origem}',usuario_id,concessao_id,'google-pessoa-ficticia' from identidade.sessao
    where session_id='${sessao(2)}' and usuario_id='${pessoa(2)}';`);
  if (modo === 'chromium') {
    const { provarChromium } = await import('./agenda-importacao-chromium.ts');
    const { observarProvedorPkce } = await import('./agenda-importacao-pkce-chromium.ts');
    const provedor = await observarProvedorPkce(stub.url, porta + 7);
    try {
      await provarChromium({
        origem,
        ambiente,
        ajustesD8: { ...ajustesD8, FFCM_INTEGRACOES_STUB_URL: provedor.url },
        stub,
        provedor,
        evento,
        outroEvento: segundoEvento,
        divergirProximoSubject: () => {
          proximoSubjectDivergente = true;
        },
        conferirRecusaSubject: () => {
          assert.equal(proximoSubjectDivergente, false);
          assert.equal(
            sql(`select count(*) from identidade.agenda_importacao_state
            where usuario_id='${pessoa(2)}' and sessao_id='${sessao(2)}' and consumido`),
            '1',
          );
        },
        conferirItensPrivados: () => {
          assert.equal(
            sql(`select count(*) filter (where usuario_id='${pessoa(2)}'),
            count(*) filter (where usuario_id='${pessoa(4)}')
            from identidade.agenda_importacao_compromisso`),
            '1|0',
          );
        },
        lerPersistencia: () => {
          // Só indicadores da pessoa fictícia. Nunca seleciona o valor de uma credencial.
          const [vinculo, token] = sql(`select
            exists(select 1 from identidade.agenda_importacao_conta where usuario_id='${pessoa(2)}'),
            exists(select 1 from vault.secrets where name='ffcmapp.agenda_importacao.refresh.${pessoa(2)}')`).split(
            '|',
          );
          assert.ok((vinculo === 't' || vinculo === 'f') && (token === 't' || token === 'f'));
          return { vinculo: vinculo === 't', token: token === 't' };
        },
      });
    } finally {
      await provedor.fechar();
    }
  } else await provarEdge(ambiente);
} finally {
  await stub.fechar();
}

async function provarEdge(ambiente: { supabaseUrl: string; anon: string; segredoJwt: string }) {
  const numeroTitular = comEspelho ? 0 : 2;
  const titular = await criarSessaoFicticia(ambiente, numeroTitular);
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
      signal: comEspelho ? AbortSignal.timeout(35_000) : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  };
  const cabecalhos = (n: 1 | 2 | 4) => ({
    cookie:
      n === 2 ? titular.cabecalhoCookie : n === 4 ? outro.cabecalhoCookie : admin.cabecalhoCookie,
    'x-sessao': sessao(n === 2 ? numeroTitular : n),
  });
  const operar = (dados: object, n: 1 | 2 | 4 = 2) =>
    chamar('/api/agenda/google/importacao', cabecalhos(n), dados);
  if (manutencao) {
    const { provarRecuperacao } = await import('./agenda-importacao-m2.ts');
    let xmin = '';
    const inscricao = await provarRecuperacao({
      conferirIsolamento: comEspelho
        ? (id) => {
            xmin = lerExclusao(sql, id, false);
          }
        : undefined,
      sql,
      operar,
      periodo,
      ajustesD8,
      conectar: () =>
        chamar(
          '/api/agenda/google/conectar',
          { ...cabecalhos(2), 'x-ffcm-agenda-importacao': '1' },
          {},
        ),
      chamadas: () => stub.chamadas.length,
    });
    if (!stubEspelho) return;
    assert.ok(inscricao && xmin);
    const verificarTitular = () =>
      assert.equal(lerExclusao(sql, inscricao, true), xmin, 'fila original de T preservada');
    verificarTitular();
    trocarConcessaoTitular(sql);
    verificarTitular();
    console.log('AGENDA_PILOTO_EXCLUSAO_APOS_LIMPEZA_OK');
    const consentir = async () => {
      const headers = { ...cabecalhos(1), 'x-ffcm-agenda-institucional': '1' };
      const conectar = '/api/agenda/google/conectar';
      const status = () => chamar('/api/agenda/google/conexao', headers);
      assert.equal((await chamar(conectar, headers, {})).status, 503);
      const desligado = await status();
      assert.equal(desligado.status, 200);
      assert.equal((await desligado.json()).conectada, false);
      sql(
        "update identidade.configuracao_sistema set valor='true' where chave='ffcm.agenda_google.espelho_ativo';",
      );
      assert.equal(
        (await chamar(conectar, { ...cabecalhos(4), 'x-ffcm-agenda-institucional': '1' }, {}))
          .status,
        401,
      );
      const inicio = await chamar(conectar, headers, {});
      assert.equal(inicio.status, 200);
      const { url } = await inicio.json();
      assert.equal(new URL(url).origin, stub.url);
      const autorizacao = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(5_000),
      });
      assert.equal(autorizacao.status, 302);
      const retorno = new URL(autorizacao.headers.get('location') ?? '');
      assert.ok(retorno.origin === origem && retorno.pathname === '/api/agenda/google/callback');
      const cookieOAuth = inicio.headers.get('set-cookie')?.split(';')[0];
      assert.ok(cookieOAuth);
      assert.equal(
        (
          await chamar(retorno.pathname + retorno.search, {
            cookie: `${admin.cabecalhoCookie}; ${cookieOAuth}`,
          })
        ).status,
        303,
      );
      const conectado = await status();
      assert.equal(conectado.status, 200);
      assert.equal((await conectado.json()).conectada, true);
    };
    await provarDespacho({
      sql,
      edge,
      stub: stubEspelho,
      ajustesD8,
      inscricaoTitular: inscricao,
      verificarTitular,
      consentir,
    });
    return;
  }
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
    403,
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
  const fechado = { ...process.env, ...ajustesD8, FFCM_AGENDA_IMPORTACAO_PILOTO: undefined };
  const listar = { acao: 'listar', ...periodo };
  const listarNoConector = (depoisDoPrimeiroCommit?: () => Promise<void>) =>
    abrirListaNaFixture(fechado, cabecalhos(2), listar, depoisDoPrimeiroCommit);
  assert.equal(
    sql(`select coalesce(bool_and(set_option and not inherit_option and not admin_option), false) from pg_auth_members
      where member = 'ffcmapp_vault_login'::regrole
        and roleid = 'ffcmapp_agenda_importacao_executor'::regrole`),
    't',
  );
  const semPapel = await configurarDependenciasEdge(fechado).pool.connect();
  try {
    await assert.rejects(
      semPapel.query('select identidade.agenda_importacao_piloto($1::uuid,$2::uuid,$3,$4::jsonb)', [
        pessoa(2),
        sessao(2),
        'listar',
        JSON.stringify(periodo),
      ]),
      { code: '42501' },
    );
  } finally {
    await semPapel.release();
  }
  const antesListaLocal = stub.chamadas.length;
  const leituraAutorizada = await listarNoConector();
  assert.equal(leituraAutorizada.resposta.status, 200);
  assert.equal(leituraAutorizada.commits, 2);
  const privada = await leituraAutorizada.resposta.json();
  assert.equal(privada.disponivel, false);
  assert.equal(privada.itens[0].titulo, segundoEvento.summary);
  const leituraOutro = await abrirListaNaFixture(fechado, cabecalhos(4), listar);
  assert.deepEqual((await leituraOutro.resposta.json()).itens, []);
  const leituraAdmin = await abrirListaNaFixture(fechado, cabecalhos(1), listar);
  assert.equal(leituraAdmin.resposta.status, 403);
  assert.equal(leituraAdmin.leituras, 0);
  const mudouGeracao = await listarNoConector(async () => {
    sql(
      `update identidade.agenda_importacao_conta set geracao = geracao + 1 where usuario_id = '${pessoa(2)}'`,
    );
  });
  assert.equal(mudouGeracao.commits, 2);
  assert.deepEqual(await mudouGeracao.resposta.json(), {
    disponivel: false,
    conectada: false,
    itens: [],
  });
  assert.equal(
    (await (await listarNoConector()).resposta.json()).itens[0].titulo,
    segundoEvento.summary,
  );
  assert.equal(stub.chamadas.length, antesListaLocal);

  incluirRetirada = true;
  const candidatosParaRetirar = await (await operar({ acao: 'previa', ...periodo })).json();
  const paraRetirar = candidatosParaRetirar.itens.find(
    (item: { titulo: string }) => item.titulo === eventoParaRetirar.summary,
  );
  assert.ok(paraRetirar);
  assert.equal(
    (await operar({ acao: 'aceitar', comprovante: paraRetirar.comprovante })).status,
    200,
  );
  const itensComRetirada = (await (await listarNoConector()).resposta.json()).itens;
  const id = itensComRetirada.find(
    (item: { titulo: string }) => item.titulo === eventoParaRetirar.summary,
  )?.id;
  assert.ok(id);
  const antesRetiradaLocal = stub.chamadas.length;
  const retirar = { acao: 'retirar', id };
  assert.equal((await abrirListaNaFixture(fechado, cabecalhos(4), retirar)).resposta.ok, false);
  const retiradoDuranteLista = await listarNoConector(async () => {
    assert.equal((await abrirListaNaFixture(fechado, cabecalhos(2), retirar)).resposta.status, 200);
  });
  assert.equal(retiradoDuranteLista.commits, 2);
  assert.deepEqual(await retiradoDuranteLista.resposta.json(), {
    disponivel: false,
    conectada: false,
    itens: [],
  });
  assert.deepEqual(
    (await (await listarNoConector()).resposta.json()).itens.map(
      (item: { titulo: string }) => item.titulo,
    ),
    [segundoEvento.summary],
  );
  assert.equal(stub.chamadas.length, antesRetiradaLocal);
  console.log('AGENDA_IMPORTACAO_EDGE_SET_ONLY_E_LISTA_LOCAL_REVALIDADA_OK');

  const novaPrevia = await (await operar({ acao: 'previa', ...periodo })).json();
  assert.equal(novaPrevia.itens.length, 1);
  const revogado = await duranteAceite(novaPrevia.itens[0].comprovante, async () => {
    const leituraRevogada = await listarNoConector(async () => {
      sql(
        `update identidade.sessao set revogada_em = clock_timestamp(), revogada_por_usuario_id = '${pessoa(1)}',
        motivo_revogacao_cifrado = '{"formato":1,"key_id":"tf","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'
        where usuario_id = '${pessoa(2)}';`,
      );
    });
    assert.equal(leituraRevogada.leituras, 2);
    assert.equal(leituraRevogada.commits, 1);
    assert.equal(leituraRevogada.resposta.status, 401);
    assert.ok(!(await leituraRevogada.resposta.text()).includes(segundoEvento.summary));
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
}
