import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  closeSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { setTimeout as aguardar } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { lerAtestacao, referenciasDaPilha } from './agenda-reentrega-insumos.mjs';
import { agoraNanos, idLongo, rotuloPedido } from './agenda-reentrega-pedidos.mjs';

// O formato é aplicado pelo CLI antes de escrever. A ação de exec pode conter o argv bruto.
export const formatoEventos = [
  '{"tempo":{{json (printf "%d" .TimeNano)}}',
  '"tipo":{{json .Type}}',
  '"acao":{{json (index (split (printf "%s" .Action) ": ") 0)}}',
  '"id":{{json .Actor.ID}}',
  `"pedido":{{json (index .Actor.Attributes "${rotuloPedido}")}}`,
  '"execId":{{json (index .Actor.Attributes "execID")}}',
  '"saida":{{json (index .Actor.Attributes "exitCode")}}}',
].join(',');

function lerEventos(recibo) {
  const texto = readFileSync(join(recibo, 'eventos-bootstrap.jsonl'), 'utf8');
  return texto
    .slice(0, texto.lastIndexOf('\n') + 1)
    .trim()
    .split('\n')
    .filter(Boolean)
    .map(JSON.parse);
}

function pedidosConcluidos(recibo, projeto, workdir) {
  return readdirSync(recibo)
    .filter((nome) => /^docker-[a-f0-9-]+\.concluido$/.test(nome))
    .map((nome) => JSON.parse(readFileSync(join(recibo, nome), 'utf8')))
    .filter((p) => p.projeto === projeto && p.workdir === workdir && p.status === 0);
}

export function conferirBootstrap(pedidos, eventos, imagens) {
  assert.ok(
    eventos.every((e) => e.tipo !== 'image' || e.acao !== 'pull'),
    'pull observado no daemon',
  );
  function umPedido(filtro) {
    const encontrados = pedidos.filter(filtro);
    assert.equal(encontrados.length, 1, 'pedido do bootstrap ausente ou duplicado');
    return encontrados[0];
  }
  function evento(pedido, acao) {
    const encontrados = eventos.filter(
      (e) =>
        e.tipo === pedido.tipo &&
        e.id === pedido.criado &&
        (pedido.tipo !== 'container' || e.pedido === pedido.pedido) &&
        e.acao === acao &&
        /^\d{19}$/.test(e.tempo) &&
        e.tempo > pedido.inicio,
    );
    assert.equal(encontrados.length, 1, `evento ${acao} do bootstrap ausente ou duplicado`);
    return encontrados[0];
  }
  for (const tipo of ['network', 'volume']) {
    evento(
      umPedido((p) => p.tipo === tipo && p.operacao === 'create'),
      'create',
    );
  }
  const servicos = referenciasDaPilha.slice(0, 5).map((ref) => {
    const pedido = umPedido(
      (p) => p.tipo === 'container' && p.operacao === 'create' && p.imagem === imagens[ref].id,
    );
    assert.match(pedido.criado, idLongo);
    assert.ok(evento(pedido, 'create').tempo < evento(pedido, 'start').tempo);
    return { ref, pedido: pedido.pedido, id: pedido.criado };
  });
  const jobs = ['realtime:', 'storage-api:', 'gotrue:'].map((sufixo) => {
    const ref = referenciasDaPilha.find((imagem) => imagem.includes(`/${sufixo}`));
    const pedido = umPedido(
      (p) =>
        p.tipo === 'container' &&
        p.operacao === 'run' &&
        p.autoRemove &&
        !p.destacado &&
        p.imagem === imagens[ref].id,
    );
    assert.match(pedido.criado, idLongo);
    const criar = evento(pedido, 'create');
    const iniciar = evento(pedido, 'start');
    const encerrar = evento(pedido, 'die');
    const remover = evento(pedido, 'destroy');
    assert.equal(encerrar.saida, '0');
    assert.ok(
      criar.tempo < iniciar.tempo &&
        iniciar.tempo < encerrar.tempo &&
        encerrar.tempo < remover.tempo,
    );
    return { ref, pedido: pedido.pedido, id: pedido.criado, saida: 0 };
  });
  return { servicos, jobs };
}

function identificar(pid) {
  assert.match(String(pid), /^[1-9]\d*$/);
  const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
  const inicio = stat.slice(stat.lastIndexOf(') ') + 2).split(' ')[19];
  const cgroup = readFileSync(`/proc/${pid}/cgroup`, 'utf8')
    .split('\n')
    .find((linha) => linha.startsWith('0::'))
    ?.slice(3);
  return { inicio, cgroup, executavel: readlinkSync(`/proc/${pid}/exe`) };
}

export function conferirMutacaoAtiva(
  pedido,
  cliente,
  eventos,
  { cgroup, executavel },
  identificarPid = identificar,
) {
  assert.equal(cliente.pedido, pedido.pedido);
  assert.equal(cliente.cgroup, cgroup);
  assert.deepEqual(identificarPid(cliente.pid), { inicio: cliente.inicio, cgroup, executavel });
  const eventosExec = eventos.filter(
    (e) => e.tipo === 'container' && e.id === pedido.alvo && e.tempo > pedido.inicio,
  );
  const criacoes = eventosExec.filter((e) => e.acao === 'exec_create');
  assert.equal(criacoes.length, 1);
  const criou = criacoes[0];
  assert.match(criou.execId, idLongo);
  const iniciou = eventosExec.find(
    (e) => e.acao === 'exec_start' && e.execId === criou.execId && e.tempo > criou.tempo,
  );
  assert.ok(
    iniciou && !eventosExec.some((e) => e.acao === 'exec_die' && e.execId === criou.execId),
  );
  return { ...cliente, execId: criou.execId, alvo: pedido.alvo, eventoInicio: iniciou.tempo };
}

async function noPrazo(conferir) {
  for (let tentativa = 0; tentativa < 50; tentativa++) {
    try {
      return await conferir();
    } catch (erro) {
      if (tentativa === 49) throw erro;
      await aguardar(200);
    }
  }
}

async function sql(port, user) {
  const cliente = new pg.Client({
    host: '127.0.0.1',
    port,
    user,
    password: 'postgres',
    database: 'postgres',
    connectionTimeoutMillis: 800,
    query_timeout: 800,
  });
  try {
    await cliente.connect();
    assert.equal((await cliente.query('select 1 as ok')).rows[0].ok, 1);
  } finally {
    await cliente.end();
  }
}

async function coletar(recibo, env) {
  const socket = lstatSync(env.FFCM_AGENDA_SOCKET);
  assert.ok(socket.isSocket());
  assert.equal(`${socket.dev}:${socket.ino}`, env.FFCM_AGENDA_SOCKET_ID);
  const fd = openSync(join(recibo, 'eventos-bootstrap.jsonl'), 'wx', 0o600);
  const desde = agoraNanos().replace(/(\d{9})$/, '.$1');
  const filho = spawn(
    env.FFCM_AGENDA_DOCKER,
    [
      '--config',
      env.DOCKER_CONFIG,
      '--host',
      `unix://${env.FFCM_AGENDA_SOCKET}`,
      'events',
      '--since',
      desde,
      '--filter',
      'scope=local',
      '--format',
      formatoEventos,
    ],
    { stdio: ['ignore', fd, 'ignore'] },
  );
  closeSync(fd);
  const fim = once(filho, 'exit');
  await once(filho, 'spawn');
  writeFileSync(join(recibo, 'eventos-observador'), `${filho.pid}\n`, { flag: 'wx', mode: 0o600 });
  await fim;
  throw Error('observador do daemon terminou antes da baixa');
}

async function interromper(recibo, alvo, env) {
  assert.equal(env.FFCM_AGENDA_PERFIL, 'bootstrap-isolado');
  const leitor = (arquivo) => readFileSync(join(recibo, arquivo), 'utf8').trim();
  const [supervisor, inicio] = leitor('supervisor').split('\n');
  const cgroup = leitor('escopo-atestado');
  const filho = spawn('docker', ['exec', alvo, '/bin/sh', '-c', 'sleep 8'], { stdio: 'ignore' });
  const saiu = once(filho, 'exit');
  const ativo = await noPrazo(() => {
    assert.equal(filho.exitCode, null, 'mutação encerrou antes da interrupção');
    const arquivo = readdirSync(recibo).find((nome) => /^docker-[a-f0-9-]+\.pendente$/.test(nome));
    assert.ok(arquivo);
    const pedido = JSON.parse(leitor(arquivo));
    assert.equal(pedido.operacao, 'exec');
    assert.equal(pedido.alvo, alvo);
    const cliente = Object.fromEntries(
      leitor(arquivo.replace(/\.pendente$/, '.cliente'))
        .split('\n')
        .map((linha) => linha.split('=')),
    );
    return conferirMutacaoAtiva(pedido, cliente, lerEventos(recibo), {
      cgroup,
      executavel: env.FFCM_AGENDA_DOCKER,
    });
  });
  const processo = identificar(supervisor);
  assert.equal(processo.inicio, inicio);
  assert.equal(processo.executavel, realpathSync('/bin/bash'));
  assert.notEqual(processo.cgroup, cgroup);
  writeFileSync(join(recibo, 'cancelamento-atestado.json'), `${JSON.stringify(ativo)}\n`, {
    flag: 'wx',
    mode: 0o600,
  });
  process.kill(Number(supervisor), 'SIGHUP');
  await saiu;
  throw Error('o supervisor não drenou a sonda de cancelamento');
}

async function sondar(recibo, env) {
  assert.equal(env.FFCM_PILHA_SLOT, '3');
  assert.equal(env.FFCM_INTEGRACOES_REAIS_LOCAL, '0');
  assert.equal(env.FFCM_SUPABASE_URL, 'http://127.0.0.1:55461');
  assert.match(env.FFCM_SUPABASE_ANON_KEY, /^[a-zA-Z0-9_.-]+$/);
  const { imagens } = lerAtestacao(env);
  const pedidos = pedidosConcluidos(recibo, env.FFCM_PILHA_PROJETO, env.FFCM_PILHA_DIR);
  const evidencias = await noPrazo(() => {
    const pid = readFileSync(join(recibo, 'eventos-observador'), 'utf8').trim();
    const coletor = identificar(pid);
    assert.equal(coletor.cgroup, readFileSync(join(recibo, 'escopo-atestado'), 'utf8').trim());
    assert.equal(coletor.executavel, env.FFCM_AGENDA_DOCKER);
    return conferirBootstrap(pedidos, lerEventos(recibo), imagens);
  });
  await noPrazo(async () => {
    const resposta = await fetch('http://127.0.0.1:55461/auth/v1/health', {
      headers: { apikey: env.FFCM_SUPABASE_ANON_KEY },
      redirect: 'error',
      signal: AbortSignal.timeout(800),
    });
    assert.equal(resposta.status, 200);
    assert.match((await resposta.json()).version, /^v?\d+\./);
  });
  await noPrazo(() => sql(55462, 'postgres'));
  await noPrazo(() => sql(55465, 'postgres.pooler-dev'));
  assert.ok(lerEventos(recibo).every((e) => e.tipo !== 'image' || e.acao !== 'pull'));
  writeFileSync(
    join(recibo, 'bootstrap-funcional.json'),
    `${JSON.stringify(
      {
        ...evidencias,
        api: '127.0.0.1:55461',
        postgres: '127.0.0.1:55462',
        supavisor: '127.0.0.1:55465',
        pullsObservados: 0,
        egress: 'nao-exercitado',
      },
      null,
      2,
    )}\n`,
    { flag: 'wx', mode: 0o600 },
  );
  if (env.FFCM_AGENDA_MODO === 'bootstrap-cancelamento')
    await interromper(recibo, evidencias.servicos[0].id, env);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [acao, recibo] = process.argv.slice(2);
  const env = process.env;
  try {
    assert.equal(recibo, env.FFCM_AGENDA_REENTREGA_RECIBO);
    assert.ok(['bootstrap-local', 'bootstrap-isolado'].includes(env.FFCM_AGENDA_PERFIL));
    if (acao === 'eventos') await coletar(recibo, env);
    else if (acao === 'sondar') await sondar(recibo, env);
    else throw Error('ação de bootstrap inválida');
  } catch {
    console.error(`agenda: etapa ${acao} do bootstrap não comprovada`);
    process.exitCode = 1;
  }
}
