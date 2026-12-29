import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { digest } from './agenda-reentrega-arquivos.mjs';
import { fixarAlvo } from './agenda-reentrega-docker.mjs';
import { referenciasDaPilha } from './agenda-reentrega-insumos.mjs';
import { conciliarPedidos, rastrearPedido } from './agenda-reentrega-pedidos.mjs';

const projeto = 'ffcmapp-unidade-s3';
const workdir = '/clone/pilha';
const id = 'a'.repeat(64);
const execId = 'b'.repeat(64);
const outro = 'c'.repeat(64);
const momento = '1766000000000000000';
const candidato = { tipo: 'container', operacao: 'exec', alvo: id, projeto, workdir };

function pasta(t) {
  const dir = mkdtempSync(join(tmpdir(), 'agenda-pedidos.'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function evento(acao, extra = {}) {
  return { acao, tipo: 'container', id, tempo: '1766000000000002000', projeto, workdir, ...extra };
}

function conciliar(
  recibo,
  eventos,
  inventario = [`container ${id}`],
  conferirRotulo = () => false,
) {
  return conciliarPedidos(recibo, {
    projeto,
    workdir,
    eventos: () => eventos,
    inventario,
    conferirRotulo,
  });
}

test('drena um exec sem resposta apenas após exec_create e exec_die do mesmo exec no clone', (t) => {
  const recibo = pasta(t);
  rastrearPedido(recibo, candidato, () => ({ status: null, signal: 'SIGTERM' }), {
    relogio: () => momento,
  });
  const criar = evento('exec_create', { execId });
  assert.equal(conciliar(recibo, [], []), false);
  assert.equal(conciliar(recibo, [criar, evento('exec_die', { execId: outro })]), false);
  assert.equal(conciliar(recibo, [criar, evento('exec_die', { execId, id: outro })]), false);
  assert.equal(conciliar(recibo, [criar, evento('exec_die', { execId, tempo: momento })]), false);
  assert.equal(
    conciliar(recibo, [
      criar,
      evento('exec_die', { execId, tempo: '1766000000000003000', exitCode: '2' }),
    ]),
    true,
  );
  const registro = JSON.parse(readFileSync(join(recibo, readdirSync(recibo)[0]), 'utf8'));
  assert.equal(registro.resultado, 'evento-confirmado');
  assert.equal(registro.evento.acao, 'exec_die');
  assert.equal(registro.evento.exitCode, '2');
});

test('distingue recusa síncrona comprovada de erro de transporte e não divulga stderr', (t) => {
  const recibo = pasta(t);
  const status = rastrearPedido(
    recibo,
    { ...candidato, operacao: 'start' },
    () => ({
      status: 1,
      stderr: `Error response from daemon: No such container: ${id}\n`,
    }),
    { relogio: () => momento },
  );
  assert.equal(status, 1);
  assert.ok(readdirSync(recibo)[0].endsWith('.concluido'));
  const registro = JSON.parse(readFileSync(join(recibo, readdirSync(recibo)[0]), 'utf8'));
  assert.equal(registro.resultado, 'daemon-recusou-alvo-ausente');
  assert.equal(Object.hasOwn(registro, 'stderr'), false);
  rastrearPedido(recibo, candidato, () => ({ status: 1, stderr: 'unexpected EOF' }), {
    relogio: () => momento,
  });
  assert.equal(conciliar(recibo, []), false);
  assert.throws(() => rastrearPedido(recibo, candidato, () => assert.fail('mutação tardia')));
});

test('concilia criação e limpeza pelo identificador do pedido e pelo inventário', (t) => {
  const recibo = pasta(t);
  const alvo = `supabase_network_${projeto}`;
  let pedido;
  rastrearPedido(
    recibo,
    { tipo: 'network', operacao: 'create', alvo, projeto, workdir },
    (valor) => {
      pedido = valor;
      return { status: null };
    },
    { relogio: () => momento },
  );
  const criar = evento('create', { tipo: 'network', nome: alvo });
  assert.equal(conciliar(recibo, [criar], []), false);
  assert.equal(conciliar(recibo, [criar], [`network ${id}`]), false);
  assert.equal(
    conciliar(
      recibo,
      [criar],
      [`network ${id}`],
      (tipo, ator, pedidoAtestado) =>
        tipo === 'network' && ator === id && pedidoAtestado === pedido,
    ),
    true,
  );
  rastrearPedido(
    recibo,
    { tipo: 'network', operacao: 'rm', alvo: id, projeto, workdir },
    () => ({ status: null }),
    { relogio: () => momento },
  );
  const destruir = evento('destroy', { tipo: 'network' });
  assert.equal(conciliar(recibo, [destruir], [`network ${id}`]), false);
  assert.equal(conciliar(recibo, [destruir], []), true);
});

test('run efêmero exige create, die e destroy correlacionados mais ausência no inventário', (t) => {
  const recibo = pasta(t);
  let pedido;
  rastrearPedido(
    recibo,
    { tipo: 'container', operacao: 'run', projeto, workdir, autoRemove: true },
    (valor) => {
      pedido = valor;
      return { status: null };
    },
    { relogio: () => momento },
  );
  const criar = evento('create', { pedido });
  const morrer = evento('die', { pedido, tempo: '1766000000000003000', exitCode: '0' });
  const remover = evento('destroy', { pedido, tempo: '1766000000000004000' });
  assert.equal(conciliar(recibo, [criar, morrer], []), false);
  assert.equal(conciliar(recibo, [criar, morrer, { ...remover, pedido: 'alheio' }], []), false);
  assert.equal(conciliar(recibo, [criar, morrer, remover]), false);
  assert.equal(conciliar(recibo, [criar, morrer, remover], []), true);
});

test('normaliza cp e exec para IDs do clone, recusando workdir alheio', () => {
  const posse = { projeto, workdir };
  const consultar = () => `${id}|${projeto}|${workdir}`;
  assert.deepEqual(fixarAlvo(['cp', '-', 'db:/'], 'container', 'cp', posse, consultar), {
    alvo: id,
    argv: ['cp', '-', `${id}:/`],
  });
  const comando = ['exec', '-i', '-u', 'root', 'db', 'sh', '-c', 'ficticio'];
  assert.deepEqual(fixarAlvo(comando, 'container', 'exec', posse, consultar).argv, [
    ...comando.slice(0, 4),
    id,
    ...comando.slice(5),
  ]);
  assert.throws(() =>
    fixarAlvo(comando, 'container', 'exec', posse, () => `${id}|${projeto}|/alheio`),
  );
});

function baixarComDubles(recibo) {
  const docker = join(recibo, 'docker');
  writeFileSync(
    docker,
    `#!/bin/sh
    if [ "$1" = --config ]; then shift 4; fi
    case "$1:$2" in
      container:ls) printf '%s\\n' '${id}' ;;
      container:inspect) printf '%s\\n' '${projeto}|${workdir}' ;;
      network:ls|volume:ls) exit 0 ;;
      events:--since) /usr/bin/cat "$FFCM_AGENDA_REENTREGA_RECIBO/eventos" ;;
      *) exit 71 ;;
    esac
  `,
    { mode: 0o700 },
  );
  writeFileSync(join(recibo, 'eventos'), '');
  const dir = fileURLToPath(new URL('.', import.meta.url));
  return () =>
    spawnSync(
      '/bin/bash',
      [
        '-ec',
        'dir=$1; recibo=$2; projeto=$3; temporario=/clone; export PATH="$recibo:/usr/bin:/bin"; . "$dir/agenda-reentrega-recursos.sh"; conciliar_pedidos',
        'bash',
        dir,
        recibo,
        projeto,
      ],
      {
        env: {
          FFCM_AGENDA_REENTREGA_RECIBO: recibo,
          FFCM_AGENDA_NODE: process.execPath,
          FFCM_AGENDA_DOCKER: docker,
          FFCM_AGENDA_SOCKET: '/ficticio',
          DOCKER_CONFIG: recibo,
        },
      },
    );
}

function eventoDocker(acao, atributos = {}) {
  return {
    Type: 'container',
    Action: acao,
    Actor: {
      ID: id,
      Attributes: {
        'com.supabase.cli.project': projeto,
        'com.supabase.cli.workdir': workdir,
        ...atributos,
      },
    },
  };
}

test('a função de baixa combina inventário e evento do daemon fictício sem registrar o argv', (t) => {
  const recibo = pasta(t);
  const baixar = baixarComDubles(recibo);
  rastrearPedido(recibo, { ...candidato, operacao: 'cp' }, () => ({ status: null }), {
    relogio: () => momento,
  });
  assert.notEqual(baixar().status, 0);
  writeFileSync(
    join(recibo, 'eventos'),
    `1766000000000001000\t${JSON.stringify(
      eventoDocker('extract-to-dir', {
        irrelevante: 'conteudo-nao-registravel',
      }),
    )}\n`,
  );
  const resultado = baixar();
  assert.equal(resultado.status, 0, resultado.stderr.toString());
  const arquivo = readdirSync(recibo).find((nome) => nome.endsWith('.concluido'));
  const conteudo = readFileSync(join(recibo, arquivo), 'utf8');
  assert.doesNotMatch(conteudo, /conteudo-nao-registravel/);
  assert.match(conteudo, /extract-to-dir/);
});

function simularCancelamento(recibo, status) {
  let pedido;
  rastrearPedido(
    recibo,
    candidato,
    (identificador) => {
      pedido = identificador;
      return { status };
    },
    { relogio: () => momento },
  );
  const eventoInicio = '1766000000000002000';
  const hup = '1766000000000004000';
  writeFileSync(
    join(recibo, 'cancelamento-atestado.json'),
    JSON.stringify({ pedido, execId, alvo: id, eventoInicio }),
  );
  writeFileSync(join(recibo, 'cancelamento-hup'), `${hup}\n`);
  writeFileSync(join(recibo, 'saida-runner'), '129\n');
  return pedido;
}

function publicarFim(recibo, identificador, fim) {
  const antes = eventoDocker('exec_create: argv fictício', { execID: identificador });
  const depois = eventoDocker('exec_die', { execID: identificador, exitCode: '0' });
  writeFileSync(
    join(recibo, 'eventos'),
    `1766000000000001000\t${JSON.stringify(antes)}\n${fim}\t${JSON.stringify(depois)}\n`,
  );
}

test('a baixa recusa a corrida em que o exec respondeu antes do HUP e não há pendente', (t) => {
  const recibo = pasta(t);
  const baixar = baixarComDubles(recibo);
  const pedido = simularCancelamento(recibo, 0);
  publicarFim(recibo, execId, '1766000000000003000');
  assert.equal(baixar().status, 1);
  assert.equal(existsSync(join(recibo, 'cancelamento-conciliado.json')), false);
  const registro = JSON.parse(readFileSync(join(recibo, `docker-${pedido}.concluido`), 'utf8'));
  assert.equal(registro.resultado, 'resposta-confirmada');
});

test('a baixa só concilia o exec observado com exec_die do mesmo ID depois do HUP', (t) => {
  const recibo = pasta(t);
  const baixar = baixarComDubles(recibo);
  const pedido = simularCancelamento(recibo, null);
  const pendente = join(recibo, `docker-${pedido}.pendente`);
  for (const [identificador, fim] of [
    [outro, '1766000000000005000'],
    [execId, '1766000000000003000'],
  ]) {
    publicarFim(recibo, identificador, fim);
    assert.equal(baixar().status, 1);
    assert.equal(existsSync(pendente), true);
  }
  publicarFim(recibo, execId, '1766000000000005000');
  assert.equal(baixar().status, 0);
  assert.equal(existsSync(pendente), false);
  assert.equal(baixar().status, 0);
  const evidencia = JSON.parse(readFileSync(join(recibo, 'cancelamento-conciliado.json'), 'utf8'));
  assert.deepEqual(evidencia, {
    pedido,
    execId,
    alvo: id,
    hup: '1766000000000004000',
    execDie: '1766000000000005000',
  });
});

test('a disputa da trava Docker expira sem iniciar cliente ou tocar posse e pedido', (t) => {
  const recibo = pasta(t);
  const socket = join(recibo, 'socket-ficticio');
  const dono = join(recibo, '.dono');
  const pendente = join(recibo, 'docker-11111111-2222-4333-8444-555555555555.pendente');
  const iniciou = join(recibo, 'cliente-executado');
  const cliente = join(recibo, 'cliente');
  writeFileSync(socket, '');
  writeFileSync(dono, 'posse preservada');
  writeFileSync(pendente, 'pedido anterior');
  writeFileSync(
    cliente,
    '#!/bin/sh\n/usr/bin/touch "$FFCM_AGENDA_REENTREGA_RECIBO/cliente-executado"\n',
    { mode: 0o700 },
  );
  const { dev, ino } = statSync(socket);
  const wrapper = fileURLToPath(new URL('./agenda-reentrega-docker.sh', import.meta.url));
  const resultado = spawnSync(
    '/bin/sh',
    [
      '-ec',
      'exec 8>>"$1"; /usr/bin/flock -n 8; shift; exec "$@"',
      'sh',
      join(recibo, 'docker-pedidos.lock'),
      wrapper,
      'container',
      'rm',
      '--force',
      id,
    ],
    {
      env: {
        PATH: '/usr/bin:/bin',
        FFCM_AGENDA_ADMISSAO: '1',
        FFCM_AGENDA_SOCKET: socket,
        FFCM_AGENDA_SOCKET_ID: `${dev}:${ino}`,
        FFCM_AGENDA_REENTREGA_RECIBO: recibo,
        FFCM_AGENDA_NODE: cliente,
        FFCM_AGENDA_BAIXA: '1',
      },
      timeout: 15_000,
      killSignal: 'SIGKILL',
      encoding: 'utf8',
    },
  );
  assert.equal(resultado.status, 75, resultado.error?.message ?? resultado.stderr);
  assert.equal(existsSync(iniciou), false);
  assert.equal(readFileSync(dono, 'utf8'), 'posse preservada');
  assert.equal(readFileSync(pendente, 'utf8'), 'pedido anterior');
});

test('o filtro grava o ID de um job em primeiro plano sem depender do stdout', (t) => {
  const recibo = pasta(t);
  const cli = fileURLToPath(new URL('./agenda-reentrega-docker.mjs', import.meta.url));
  const ref = referenciasDaPilha.find((valor) => valor.endsWith('gotrue:v2.198.0'));
  const imagem = { id: `sha256:${outro}`, plataforma: 'linux/amd64' };
  const hash = 'a'.repeat(64);
  const manifesto = JSON.stringify({
    sha: hash.slice(0, 40),
    arvore: hash.slice(0, 40),
    vm: { machineId: hash.slice(0, 32), isolamento: 'hipervisor-sem-nic' },
    tar: hash,
    lockNode: hash,
    dependenciasNode: hash,
    cacheDeno: hash,
    binarios: Object.fromEntries(
      ['busybox', 'node', 'docker', 'supabase', 'deno', 'strace'].map((nome) => [nome, hash]),
    ),
    imagens: Object.fromEntries(referenciasDaPilha.map((referencia) => [referencia, imagem])),
  });
  writeFileSync(join(recibo, 'atestacao.json'), manifesto, { mode: 0o600 });
  const docker = join(recibo, 'docker');
  writeFileSync(
    docker,
    `#!/bin/sh
    shift 4
    if [ "$1:$2" = image:inspect ]; then
      [ "$5" = '${ref}' ] || exit 71
      printf '%s %s\\n' '${imagem.id}' '${imagem.plataforma}'
      exit
    fi
    [ "$1" = run ] || exit 72
    [ "$2" = --label ] || exit 73
    case "$3" in com.francescapp.agenda.pedido=*) ;; *) exit 74 ;; esac
    [ "$4" = --cidfile ] && [ "$6" = --pull=never ] && [ "$7" = --platform=linux/amd64 ] || exit 75
    case " $* " in *" ${imagem.id} "*) ;; *) exit 76 ;; esac
    printf '%s' '${id}' > "$5"
    printf '%s\\n' 'job fictício'
  `,
    { mode: 0o700 },
  );
  const resultado = spawnSync(process.execPath, [cli, 'run', '--rm', ref, 'gotrue', 'migrate'], {
    env: {
      TMPDIR: recibo,
      DOCKER_CONFIG: recibo,
      FFCM_AGENDA_SOCKET: '/ficticio',
      FFCM_AGENDA_DOCKER: docker,
      FFCM_AGENDA_REENTREGA_RECIBO: recibo,
      FFCM_AGENDA_MANIFESTO_SHA: digest(manifesto),
      FFCM_PILHA_PROJETO: projeto,
      FFCM_PILHA_DIR: join(recibo, 'pilha'),
    },
    encoding: 'utf8',
  });
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.equal(resultado.stdout.trim(), 'job fictício');
  const arquivo = readdirSync(recibo).find((nome) => nome.endsWith('.concluido'));
  const registro = JSON.parse(readFileSync(join(recibo, arquivo), 'utf8'));
  assert.equal(registro.criado, id);
  assert.equal(registro.imagem, imagem.id);
  assert.equal(registro.autoRemove, true);
});
