import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import pg from 'pg';
import { carregarCofreNativo } from '../../netlify/functions/_shared/cofre-nativo.ts';
import { configurarDependenciasEdge } from '../../supabase/functions/_shared/edge/dependencias-edge.ts';
import { iniciarStubIntegracoes } from '../local/stub-integracoes.ts';
import { itemFixtureM2, prepararFixtureM2, revogarFixtureM2 } from './agenda-importacao-m2.ts';
import { conferirTitularAntesDeIsolar, lerExclusao } from './agenda-piloto-espelho.ts';
import { assinarCaminhoLocal } from './assinatura-local.ts';
import { criarSessaoFicticia } from './sessao-ficticia.ts';
import { pessoa, sessao } from './tipos.ts';
import {
  arvore,
  candidato,
  comando,
  conferirBytes,
  conferirExtracao,
  fixarArtefato,
  sha256,
} from './agenda-reentrega-artefato.ts';
import {
  aplicarManifesto,
  conferirGuardaConsentimento,
  conferirExecutor,
  conferirSnapshot,
  conferirSnapshotFinal,
  lerSnapshot,
} from './agenda-reentrega-banco.ts';
import {
  caminhoDeno,
  conferirIntervalo,
  edge,
  ouvintesEdge,
  supervisionarEdge,
} from './agenda-reentrega-runtime.ts';
import {
  callbacksFrios,
  conferirCallback,
  conferirConsentimentoInstitucional,
  conferirEstadoInstitucional,
  conferirTraceAgenda,
} from './agenda-reentrega-sondas.ts';

const api = 'http://127.0.0.1:55461';
const origem = 'https://localhost:55467';
const raiz = realpathSync(process.cwd());
const periodo = { inicio: '2026-12-11T00:00:00Z', fim: '2026-12-12T00:00:00Z' };
const outroItem = '70000000-0000-4000-8000-000000000063';
const rota = '/api/agenda/google/importacao';
const conectar = '/api/agenda/google/conectar';
const callback = '/api/agenda/google/callback';

function env(nome: string) {
  const valor = process.env[nome];
  assert.ok(valor, `variável local ausente: ${nome}`);
  return valor;
}

function conferirPosse() {
  const projeto = env('FFCM_PILHA_PROJETO');
  assert.match(projeto, /^ffcmapp-[a-z0-9-]+-s3$/);
  const diretorio = realpathSync(env('FFCM_PILHA_DIR'));
  assert.equal(diretorio, join(realpathSync(env('TMPDIR')), 'pilha'));
  const arquivo = join(process.env.XDG_RUNTIME_DIR ?? '/tmp', 'ffcm-pilha-3.dono');
  const dono = new Map(
    readFileSync(arquivo, 'utf8')
      .trim()
      .split('\n')
      .map((linha) => {
        const divisao = linha.indexOf('=');
        return [linha.slice(0, divisao), linha.slice(divisao + 1)];
      }),
  );
  assert.equal(dono.get('worktree'), raiz);
  assert.equal(dono.get('slot'), '3');
  assert.equal(dono.get('lote'), 'plano');
  assert.equal(dono.get('projeto'), projeto);
  assert.equal(dono.get('dir'), diretorio);
  const grupo = dono.get('comando') ?? '';
  assert.match(grupo, /^[1-9]\d*$/);
  assert.equal(comando('ps', ['-o', 'pgid=', '-p', String(process.pid)]), grupo);
  const inspecao = comando('docker', [
    'inspect',
    '--format',
    '{{.Id}} {{index .Config.Labels "com.supabase.cli.workdir"}} {{.State.Running}}',
    `supabase_db_${projeto}`,
  ]);
  const [id, rotulo, executando] = inspecao.split(' ');
  assert.ok(id && /^[a-f0-9]{64}$/.test(id));
  assert.equal(rotulo, diretorio);
  assert.equal(executando, 'true');
  return { id, projeto };
}

function clienteD8() {
  return new pg.Client({
    host: '127.0.0.1',
    port: 55465,
    database: 'postgres',
    user: 'ffcmapp_vault_login.pooler-dev',
    password: env('FFCM_VAULT_DB_PASSWORD'),
    ssl: false,
    connectionTimeoutMillis: 5_000,
    query_timeout: 8_000,
  });
}

function idsDaLista(dados: { itens: { id: string }[]; disponivel: boolean; conectada: boolean }) {
  assert.equal(dados.disponivel, false);
  return dados.itens.map(({ id }) => id).sort();
}

async function executar(recibo: string) {
  assert.equal(env('FFCM_PILHA_SLOT'), '3');
  assert.equal(env('FFCM_PILHA_FORCAR'), '0');
  assert.equal(env('FFCM_PILHA_SUPAVISOR'), '1');
  assert.equal(env('FFCM_INTEGRACOES_REAIS_LOCAL'), '0');
  assert.equal(env('FFCM_SUPABASE_URL'), api);
  assert.equal(env('FFCM_PROVA_EDGE_BASE'), edge);
  assert.equal(env('FFCM_STUB_PORTA'), '55468');
  assert.ok(!process.env.FFCM_AGENDA_IMPORTACAO_HOSPEDADA && !process.env.FFCM_PROVA_EDGE_FUNCAO);
  const banco = conferirPosse();
  const sql = (texto: string) => {
    assert.deepEqual(conferirPosse(), banco, 'clone do banco divergente');
    return comando(
      'docker',
      [
        'exec',
        '-i',
        banco.id,
        'psql',
        '-XqAt',
        '-U',
        'supabase_admin',
        '-d',
        'postgres',
        '-v',
        'ON_ERROR_STOP=1',
      ],
      texto,
    );
  };
  const log = join(recibo, 'janela.jsonl');
  const registrar = (dados: unknown) =>
    appendFileSync(log, `${JSON.stringify({ horario: new Date().toISOString(), dados })}\n`, {
      mode: 0o600,
    });
  const artefato = fixarArtefato(recibo);
  const deno = caminhoDeno();
  assert.match(process.version, /^v22\.23\.5$/);
  registrar({
    candidato,
    arvore,
    adaptador: comando('git', ['rev-parse', 'HEAD']),
    digest: artefato.digest,
    banco,
    processoNode: process.version,
    cliSupabase: comando('supabase', ['--version']),
  });
  aplicarManifesto(sql, registrar);
  comando('scripts/local/pilha-edge-local.sh', ['cofre']);
  // O cofre só cria novos SET grants antes da linha de base.
  const base = await iniciarStubIntegracoes({ porta: 55468 });
  const edgeLocal = supervisionarEdge();
  let antigo: pg.Client | undefined;
  let novo: pg.Client | undefined;
  try {
    assert.equal(base.url, 'http://127.0.0.1:55468');
    const ajustesD8 = {
      FFCM_APP_ORIGIN: origem,
      SUPABASE_URL: api,
      FFCM_INTEGRACOES_STUB_URL: base.url,
      FFCM_AGENDA_IMPORTACAO_PILOTO: '',
      FFCM_AGENDA_IMPORTACAO_HOSPEDADA: '',
      FFCM_VAULT_DB_HOST: '127.0.0.1',
      FFCM_VAULT_DB_PORT: '55465',
      FFCM_VAULT_DB_USER: 'ffcmapp_vault_login.pooler-dev',
      FFCM_VAULT_DB_CA: '',
    };
    // Só os nomes necessários são encaminhados ao runtime. Nenhum valor fica no recibo.
    const ambiente: NodeJS.ProcessEnv = {
      ...Object.fromEntries(
        [
          'PATH',
          'HOME',
          'TMPDIR',
          'FFCM_SUPABASE_URL',
          'FFCM_SUPABASE_ANON_KEY',
          'FFCM_PROXY_ASSINATURA_MESTRA',
          'FFCM_VAULT_DB_NAME',
          'FFCM_VAULT_DB_PASSWORD',
          'FFCM_VAULT_CIFRA_KEY_ID',
          'FFCM_VAULT_ATESTADO_KEY_ID',
          'FFCM_VAULT_CIFRA_REFERENCIAS',
          'FFCM_VAULT_HMAC_REFERENCIA',
          'FFCM_PILHA_SLOT',
        ].map((nome) => [nome, process.env[nome]]),
      ),
      ...ajustesD8,
      DENO_NO_UPDATE_CHECK: '1',
      FFCM_AGENDA_ESPELHO_DESPACHO_CHAVE: randomBytes(32).toString('hex'),
      FFCM_INTEGRACOES_REAIS_LOCAL: '0',
    };
    sql(readFileSync('scripts/paridade-edge/agenda-piloto-titular.sql', 'utf8'));
    conferirTitularAntesDeIsolar(sql);
    const trio = await prepararFixtureM2({
      sql,
      ajustesD8,
      conferirIsolamento: (id) => lerExclusao(sql, id, false),
    });
    assert.ok(trio);
    revogarFixtureM2(sql, pessoa(0));
    const { pool, referencias, keyIdAtestado } = configurarDependenciasEdge(ambiente);
    const { cifra } = await carregarCofreNativo(pool, referencias, keyIdAtestado);
    const envelope = await cifra.cifrar('Outro compromisso fictício', {
      tabela: 'identidade.agenda_importacao_compromisso',
      registro_id: outroItem,
      campo: 'titulo',
      formato: 1,
    });
    const hex = Buffer.from(JSON.stringify(envelope)).toString('hex');
    sql(`begin;
      select cron.unschedule(jobid) from cron.job where jobname='ffcm-agenda-google-espelho' and active;
      update identidade.configuracao_sistema set valor='false'
        where chave in ('ffcm.agenda_google.ativa','ffcm.agenda_google.espelho_ativo');
      insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
        values (gen_random_uuid(),'ffcm.agenda_google.dominio_workspace','"example.test"',
          'texto','Domínio da fixture local','servidor')
        on conflict (chave) do update set valor=excluded.valor;
      insert into identidade.referencias_integracao_vault(referencia,formato) values
        ('ffcmapp.integracao.google_calendar_client_id','token'),
        ('ffcmapp.integracao.google_calendar_client_secret','token')
        on conflict (referencia) do update set ativa=true;
      select vault.create_secret(valor,nome,'fixture local fictícia')
        from (values
          ('cliente-ficticio.apps.googleusercontent.com','ffcmapp.integracao.google_calendar_client_id'),
          ('segredo-ficticio-do-cliente','ffcmapp.integracao.google_calendar_client_secret')
        ) f(valor,nome)
        where not exists (select from vault.secrets s where s.name=f.nome);
      select operacao.agenda_espelho_enfileirar('${pessoa(2)}',false);
      insert into identidade.agenda_importacao_compromisso
        (id,usuario_id,subject,evento_id,revisao,titulo_cifrado,inicio,fim)
      select '${outroItem}',usuario_id,subject,'retido','v1',convert_from(decode('${hex}','hex'),'utf8')::jsonb,
        inicio,fim from identidade.agenda_importacao_compromisso where id='${itemFixtureM2}';
      commit;`);
    conferirGuardaConsentimento(sql);
    registrar({
      guardaConsentimento: '42501 CONSENTIMENTO_ESPELHO_RECUSADO, RPC com Administradora admitida',
    });

    const auth = {
      supabaseUrl: api,
      anon: env('FFCM_SUPABASE_ANON_KEY'),
      segredoJwt: env('FFCM_PROVA_JWT_SECRET'),
    };
    const titular = await criarSessaoFicticia(auth, 0);
    const alheia = await criarSessaoFicticia(auth, 2);
    const encerrada = await criarSessaoFicticia(auth, 4);
    const admin = await criarSessaoFicticia(auth, 1);
    async function pedido(
      path: string,
      init: {
        dados?: object;
        n?: 0 | 1 | 2 | 4;
        headers?: Record<string, string>;
        assinar?: boolean;
        socketNovo?: boolean;
      } = {},
    ) {
      const headers = new Headers(init.headers);
      if (init.n !== undefined) {
        headers.set('x-sessao', sessao(init.n));
        headers.set(
          'cookie',
          { 0: titular, 1: admin, 2: alheia, 4: encerrada }[init.n].cabecalhoCookie,
        );
      }
      if (init.assinar !== false) {
        const assinatura = await assinarCaminhoLocal(
          'agenda-google',
          new URL(path, origem),
          env('FFCM_PROXY_ASSINATURA_MESTRA'),
        );
        if (assinatura) headers.set('x-nf-sign', assinatura);
      }
      if (init.dados) {
        headers.set('origin', origem);
        headers.set('content-type', 'application/json');
      }
      const url = `${edge}/agenda-google${path}`;
      if (init.socketNovo) {
        await new Promise<void>((resolver, rejeitar) => {
          const tentativa = request(
            url,
            {
              agent: false,
              method: 'POST',
              headers: Object.fromEntries(headers),
              signal: AbortSignal.timeout(5_000),
            },
            (resposta) => {
              resposta.resume();
              resolver();
            },
          );
          tentativa.once('error', rejeitar);
          tentativa.end(JSON.stringify(init.dados));
        });
        throw new Error('ingresso respondeu no intervalo');
      }
      return fetch(url, {
        method: init.dados ? 'POST' : 'GET',
        headers,
        body: init.dados && JSON.stringify(init.dados),
        redirect: 'manual',
        signal: AbortSignal.timeout(5_000),
      });
    }

    async function sondarFrio(trace: string) {
      for (const [path, headers, status] of callbacksFrios) {
        await conferirCallback(await pedido(path, { headers }), status);
      }
      const destinos = conferirTraceAgenda(readFileSync(trace, 'utf8'), 'fria');
      assert.equal(base.chamadas.length, 0, 'callback frio acionou o dublê');
      registrar({ callbackFrio: { negativas: callbacksFrios.length, destinos, chamadasDuble: 0 } });
    }

    async function listar(n: 0 | 2 | 4) {
      return pedido(rota, { n, dados: { acao: 'listar', ...periodo } });
    }

    async function status(chamada: Promise<Response>) {
      const resposta = await chamada;
      await resposta.arrayBuffer();
      return resposta.status;
    }

    async function sondar(trace: string) {
      const lista = await listar(0);
      assert.equal(lista.status, 200);
      assert.equal(lista.headers.get('cache-control'), 'private, no-store');
      const dados = await lista.json();
      assert.deepEqual(idsDaLista(dados), [itemFixtureM2, outroItem]);
      assert.equal(dados.conectada, true);
      conferirTraceAgenda(readFileSync(trace, 'utf8'), 'positiva');
      const outra = await listar(2);
      assert.equal(outra.status, 200);
      assert.deepEqual(idsDaLista(await outra.json()), []);
      assert.equal(await status(listar(4)), 401);
      assert.equal(
        await status(pedido(rota, { n: 2, dados: { acao: 'retirar', id: itemFixtureM2 } })),
        503,
      );
      const headers = { 'x-ffcm-agenda-institucional': '1' };
      await conferirEstadoInstitucional(
        await pedido('/api/agenda/google/conexao', { n: 1, headers }),
      );
      await conferirConsentimentoInstitucional(
        await pedido(conectar, { n: 2, dados: {}, headers }),
        401,
      );
      await conferirConsentimentoInstitucional(
        await pedido(conectar, { n: 1, dados: {}, headers }),
        503,
      );
      assert.equal(
        await status(
          pedido(conectar, { n: 0, dados: {}, headers: { 'x-ffcm-agenda-importacao': '1' } }),
        ),
        503,
      );
      assert.equal(
        await status(pedido(rota, { n: 0, dados: { acao: 'previa', ...periodo } })),
        503,
      );
      assert.equal(
        await status(pedido(rota, { n: 0, dados: { acao: 'conferir', id: itemFixtureM2 } })),
        503,
      );
      assert.equal(await status(pedido(callback, { assinar: false })), 404);
      assert.equal(
        await status(pedido(callback, { assinar: false, headers: { 'x-nf-sign': 'invalida' } })),
        404,
      );
      const despacho = (headers?: HeadersInit) =>
        fetch(`${edge}/agenda-google/espelho-envio`, {
          method: 'POST',
          headers,
          redirect: 'manual',
          signal: AbortSignal.timeout(5_000),
        });
      assert.equal(await status(despacho()), 404);
      assert.equal(await status(despacho({ 'x-ffcm-despacho': 'chave-incorreta' })), 404);
      assert.equal(base.chamadas.length, 0);
      registrar({
        sondas: 'manutenção, oferta fechada, sessões, assinatura e despacho recusado',
        legado: 'compatibilidade atribuída ao focal de b616c64c, com flag legada fechada no clone',
      });
    }

    async function iniciar(fase: 'A' | 'B') {
      comando('/usr/bin/python3', [
        'scripts/paridade-edge/agenda-reentrega-rede.py',
        'conferir',
        env('FFCM_AGENDA_SOCKET'),
        join(recibo, 'daemon-atestado'),
        join(recibo, 'atestacao.json'),
      ]);
      const cacheDeno = comando(env('FFCM_AGENDA_NODE'), [
        'scripts/paridade-edge/agenda-reentrega-insumos.mjs',
        'cache-runtime',
        fase,
      ]);
      const bytes = readFileSync(artefato.caminho);
      conferirBytes(bytes, artefato.digest);
      const extraido = join(env('TMPDIR'), `agenda-${fase}`);
      mkdirSync(extraido, { mode: 0o700 });
      // Extrair exatamente os bytes que foram conferidos, sem reabrir a origem durante o tar.
      const copia = join(extraido, '..', `arquivo-${fase}.tar`);
      writeFileSync(copia, bytes, { mode: 0o400, flag: 'wx' });
      comando('tar', ['--extract', '--no-same-owner', '--file', copia, '--directory', extraido]);
      conferirExtracao(extraido, artefato.blobs);
      const trace = join(recibo, `${fase}.connect`);
      const processo = await edgeLocal.iniciar(
        extraido,
        deno,
        { ...ambiente, DENO_DIR: cacheDeno },
        trace,
      );
      registrar({
        fase,
        digest: artefato.digest,
        processo,
        banco,
        configuracao: {
          api,
          edge,
          origem,
          pooler: '127.0.0.1:55465',
          ofertaHospedada: false,
          ofertaLocal: false,
          cacheDeno,
        },
        resolucao: {
          denoJson: sha256(readFileSync(join(extraido, 'supabase/functions/deno.json'))),
          denoLock: sha256(readFileSync(join(extraido, 'supabase/functions/deno.lock'))),
        },
      });
      await sondarFrio(trace);
      await sondar(trace);
      registrar({
        fase,
        conexoesLoopback: conferirTraceAgenda(readFileSync(trace, 'utf8'), 'positiva'),
      });
      return processo;
    }

    const antes = lerSnapshot(sql, banco.id);
    conferirSnapshot(antes, trio.inscricaoId);
    assert.equal(antes.flags['ffcm.agenda_google.ativa'], false);
    for (const id of [pessoa(0), pessoa(4)]) {
      assert.ok(
        antes.privado.contas[id] && antes.privado.refresh[id],
        'fixture privada incompleta',
      );
    }
    assert.ok(antes.privado.inscricoes[trio.inscricaoId], 'inscrição baixada ausente do snapshot');
    registrar({ snapshotAntes: antes });
    const a = await iniciar('A');
    antigo = clienteD8();
    await antigo.connect();
    await conferirExecutor(antigo, itemFixtureM2, periodo);
    await edgeLocal.parar();
    assert.equal(ouvintesEdge(), '');
    await assert.rejects(
      pedido(rota, { n: 0, dados: { acao: 'listar', ...periodo }, socketNovo: true }),
      conferirIntervalo,
    );
    const intervalo = lerSnapshot(sql, banco.id);
    assert.deepEqual(intervalo, antes, 'mudança no intervalo sem Edge');
    registrar({ intervalo: 'ECONNREFUSED pelo ingresso assinado, snapshot preservado' });
    const b = await iniciar('B');
    assert.notEqual(a.pid, b.pid, 'PID da Edge não mudou');
    assert.equal(a.denoSha256, b.denoSha256);
    const depois = lerSnapshot(sql, banco.id);
    registrar({ snapshotDepois: depois });
    assert.deepEqual(depois, antes, 'banco, catálogo ou fila divergiram na reentrega');
    novo = clienteD8();
    await novo.connect();
    await conferirExecutor(antigo, itemFixtureM2, periodo);
    await conferirExecutor(novo, itemFixtureM2, periodo);
    registrar({ d8: 'cliente sentinela e cliente novo conferidos em READ COMMITTED' });

    assert.equal(
      await status(pedido(rota, { n: 0, dados: { acao: 'retirar', id: itemFixtureM2 } })),
      200,
    );
    assert.equal(await status(pedido(rota, { n: 0, dados: { acao: 'desconectar' } })), 200);
    const lista = await listar(0);
    assert.equal(lista.status, 200);
    const resultado = await lista.json();
    assert.deepEqual(idsDaLista(resultado), [outroItem]);
    assert.equal(resultado.conectada, false);
    assert.equal(lerExclusao(sql, trio.inscricaoId, true), antes.marca.xmin);
    const fim = lerSnapshot(sql, banco.id);
    registrar({ snapshotFinal: fim });
    conferirSnapshotFinal(antes, fim, pessoa(0), itemFixtureM2);
    assert.equal(base.chamadas.length, 0);
    registrar({
      reentrega: 'controles concluídos',
      digest: artefato.digest,
      itemPreservado: outroItem,
    });
  } finally {
    const saidas = await Promise.allSettled([
      edgeLocal.parar(),
      antigo?.end(),
      novo?.end(),
      base.fechar(),
    ]);
    assert.ok(
      saidas.every((saida) => saida.status === 'fulfilled'),
      'falha ao devolver recursos do adaptador',
    );
  }
}

try {
  await executar(realpathSync(process.argv[2] ?? ''));
} catch (erro) {
  // Evita stdout de psql, ambiente, cookies e valores do banco.
  const mensagem =
    erro instanceof assert.AssertionError ? erro.message.split('\n')[0] : 'falha operacional local';
  console.error('Reentrega interrompida:', mensagem);
  process.exitCode = 1;
}
