import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  conferirBootstrap,
  conferirMutacaoAtiva,
  formatoEventos,
} from './agenda-reentrega-bootstrap.mjs';
import { prenderImagem } from './agenda-reentrega-docker.mjs';
import { conferirPerfil, referenciasDaPilha } from './agenda-reentrega-insumos.mjs';

const imagens = Object.fromEntries(
  referenciasDaPilha.map((ref, i) => [
    ref,
    { id: `sha256:${String(i + 1).repeat(64)}`, plataforma: 'linux/amd64' },
  ]),
);
const inicio = '1766000000000000000';
const tempo = (delta) => String(BigInt(inicio) + BigInt(delta));

test('o manifesto do bootstrap local não abre a entrada isolada e vice-versa', () => {
  const vm = { machineId: 'a'.repeat(32), isolamento: 'hipervisor-sem-nic' };
  conferirPerfil({ perfil: 'bootstrap-local' }, 'bootstrap-local');
  conferirPerfil({ perfil: 'bootstrap-isolado', vm }, 'bootstrap-isolado');
  conferirPerfil({ vm });
  assert.throws(() => conferirPerfil({ perfil: 'bootstrap-local' }));
  assert.throws(() => conferirPerfil({ perfil: 'bootstrap-local', vm }, 'bootstrap-local'));
  assert.throws(() => conferirPerfil({ vm }, 'bootstrap-isolado'));
});

test('bootstrap publica somente os três destinos fixados no loopback do slot 3', () => {
  const posse = { projeto: 'ffcmapp-unidade-s3', workdir: '/clone', loopback: true };
  const ref = referenciasDaPilha[0];
  const args = ['create', '-p', '55462:5432', '--publish=55465:6543/tcp', ref];
  const { argv } = prenderImagem(args, imagens, posse);
  assert.ok(argv.includes('127.0.0.1:55462:5432'));
  assert.ok(argv.includes('--publish=127.0.0.1:55465:6543'));
  assert.ok(
    prenderImagem(args, imagens, { ...posse, loopback: false }).argv.includes('55462:5432'),
  );
  for (const proibidos of [
    ['-p', '0.0.0.0:55461:8000'],
    ['-p', '55441:8000'],
    ['--publish-all'],
    ['--network', 'host'],
    ['--network', 'container:alheio'],
  ]) {
    assert.throws(() => prenderImagem(['create', ...proibidos, ref], imagens, posse));
  }
});

test('exige subida de cinco serviços e os três jobs efêmeros, com ausência de pull', () => {
  const pedidos = [
    { tipo: 'network', operacao: 'create' },
    { tipo: 'volume', operacao: 'create' },
    ...referenciasDaPilha.slice(0, 5).map((ref) => ({
      tipo: 'container',
      operacao: 'create',
      imagem: imagens[ref].id,
    })),
    ...[5, 6, 3].map((i) => ({
      tipo: 'container',
      operacao: 'run',
      autoRemove: true,
      imagem: imagens[referenciasDaPilha[i]].id,
    })),
  ].map((p, i) => ({ ...p, criado: i.toString(16).repeat(64), inicio, pedido: String(i) }));
  const eventos = pedidos.flatMap((p) => {
    const ciclo =
      p.tipo !== 'container'
        ? ['create']
        : p.operacao === 'run'
          ? ['create', 'start', 'die', 'destroy']
          : ['create', 'start'];
    return ciclo.map((acao, i) => ({
      id: p.criado,
      tipo: p.tipo,
      pedido: p.pedido,
      acao,
      tempo: tempo(i + 1),
      saida: acao === 'die' ? '0' : undefined,
    }));
  });
  const comprovado = conferirBootstrap(pedidos, eventos, imagens);
  assert.equal(comprovado.servicos.length, 5);
  assert.equal(comprovado.jobs.length, 3);
  const semDestroy = eventos.filter((e) => e.acao !== 'destroy');
  assert.throws(() => conferirBootstrap(pedidos, semDestroy, imagens), /evento destroy/);
  const codigoErrado = eventos.map((e) => (e.acao === 'die' ? { ...e, saida: '1' } : e));
  assert.throws(() => conferirBootstrap(pedidos, codigoErrado, imagens));
  assert.throws(
    () => conferirBootstrap(pedidos, [...eventos, { tipo: 'image', acao: 'pull' }], imagens),
    /pull observado/,
  );
  assert.match(formatoEventos, /split \(printf "%s" \.Action\)/);
  assert.doesNotMatch(formatoEventos, /json \.Actor(?:\s|})|json \.\s/);
});

test('o gate registra PID, início e cgroup antes de entregar o pedido ao cliente', (t) => {
  const recibo = mkdtempSync(join(tmpdir(), 'agenda-cliente-ficticio.'));
  t.after(() => rmSync(recibo, { recursive: true, force: true }));
  const pedido = '11111111-2222-4333-8444-555555555555';
  const arquivo = join(recibo, `docker-${pedido}.cliente`);
  writeFileSync(join(recibo, `docker-${pedido}.pendente`), '');
  const script = fileURLToPath(new URL('./agenda-reentrega-cliente.sh', import.meta.url));
  const resposta = spawnSync(
    '/bin/bash',
    [
      script,
      recibo,
      pedido,
      '/bin/bash',
      '-ec',
      'grep -qx "pid=$$" "$1" && grep -q "^cgroup=/" "$1" && grep -Eq "^inicio=[0-9]+$" "$1"',
      'bash',
      arquivo,
    ],
    { encoding: 'utf8' },
  );
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.match(readFileSync(arquivo, 'utf8'), new RegExp(`pedido=${pedido}`));
});

test('recusa cancelamento sem o cliente exato e o exec do daemon em andamento', () => {
  const alvo = 'a'.repeat(64);
  const execId = 'b'.repeat(64);
  const pedido = { pedido: 'dublê', inicio, alvo };
  const cliente = { pedido: pedido.pedido, pid: '321', inicio: '78', cgroup: '/escopo' };
  const esperado = { cgroup: cliente.cgroup, executavel: '/usr/bin/docker' };
  const identificar = () => ({ ...esperado, inicio: cliente.inicio });
  const dados = (acao, delta) => ({
    tipo: 'container',
    id: alvo,
    acao,
    tempo: tempo(delta),
    execId,
  });
  const eventos = [dados('exec_create', 1), dados('exec_start', 2)];
  assert.equal(
    conferirMutacaoAtiva(pedido, cliente, eventos, esperado, identificar).execId,
    execId,
  );
  assert.throws(() =>
    conferirMutacaoAtiva(pedido, cliente, eventos, esperado, () => ({ ...esperado, inicio: '87' })),
  );
  assert.throws(() =>
    conferirMutacaoAtiva(pedido, cliente, eventos.slice(0, 1), esperado, identificar),
  );
  assert.throws(() =>
    conferirMutacaoAtiva(
      pedido,
      cliente,
      [...eventos, dados('exec_die', 3)],
      esperado,
      identificar,
    ),
  );
});

test('o supervisor registra o HUP do cancelamento antes da baixa', (t) => {
  const recibo = mkdtempSync(join(tmpdir(), 'agenda-hup-ficticio.'));
  t.after(() => rmSync(recibo, { recursive: true, force: true }));
  writeFileSync(join(recibo, 'cancelamento-atestado.json'), '{}');
  const biblioteca = fileURLToPath(new URL('./agenda-reentrega-escopo.sh', import.meta.url));
  const resultado = spawnSync(
    '/bin/bash',
    [
      '-ec',
      'recibo=$2; FFCM_AGENDA_MODO=bootstrap-cancelamento; . "$1"; finalizar() { test -s "$recibo/cancelamento-hup"; }; instalar_cancelamento; kill -HUP "$$"',
      'bash',
      biblioteca,
      recibo,
    ],
    { encoding: 'utf8' },
  );
  assert.equal(resultado.status, 129, resultado.stderr);
  assert.match(readFileSync(join(recibo, 'cancelamento-hup'), 'utf8').trim(), /^\d{19}$/);
});

test('o bootstrap delegado usa o config do slot 3 e termina antes do restore e das fixtures', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agenda-bootstrap-ficticio.'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const trabalho = join(dir, 'pilha');
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'supabase'), '#!/bin/sh\nprintf "%s\\n" "$*" > "$FFCM_PILHA_DIR/cli"\n', {
    mode: 0o700,
  });
  writeFileSync(
    join(bin, 'docker'),
    '#!/bin/sh\ntouch "$FFCM_PILHA_DIR/nao-deveria-restaurar"\nexit 71\n',
    { mode: 0o700 },
  );
  const script = fileURLToPath(new URL('../local/pilha-edge-local.sh', import.meta.url));
  const saida = spawnSync('/bin/sh', [script, 'subir', 'plano', '--so-bootstrap'], {
    env: {
      PATH: `${bin}:/usr/bin:/bin`,
      HOME: dir,
      XDG_RUNTIME_DIR: dir,
      FFCM_PILHA_DIR: trabalho,
      FFCM_PILHA_SLOT: '3',
      FFCM_PILHA_PROJETO: 'ffcmapp-unidade-s3',
      FFCM_PILHA_SUPAVISOR: '1',
      FFCM_AGENDA_PERFIL: 'bootstrap-local',
      FFCM_PILHA_BAIXA_DELEGADA: 'externa',
      FFCM_TRAVA_DETIDA_PILHA_3: '1',
    },
    encoding: 'utf8',
  });
  assert.equal(saida.status, 0, saida.stderr);
  assert.match(
    readFileSync(join(trabalho, 'cli'), 'utf8'),
    /^start --ignore-health-check -x studio,realtime,storage-api/,
  );
  assert.doesNotMatch(readFileSync(join(trabalho, 'cli'), 'utf8'), /,supavisor/);
  assert.match(readFileSync(join(trabalho, 'supabase/config.toml'), 'utf8'), /port = 55465/);
  assert.equal(existsSync(join(trabalho, 'nao-deveria-restaurar')), false);
});
