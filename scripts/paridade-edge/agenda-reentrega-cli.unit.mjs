import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { prenderImagem } from './agenda-reentrega-docker.mjs';
import { conferirCatalogo, referenciasDaPilha } from './agenda-reentrega-insumos.mjs';

const imagens = Object.fromEntries(
  referenciasDaPilha.map((ref, i) => [
    ref,
    { id: `sha256:${String(i + 1).repeat(64)}`, plataforma: 'linux/amd64' },
  ]),
);
const projeto = 'ffcmapp-unidade-s3';

function conferirPinagem(args, workdir) {
  const { argv, ref } = prenderImagem(args, imagens, { projeto, workdir });
  assert.ok(argv.includes('--pull=never'));
  assert.ok(argv.includes(imagens[ref].id));
  assert.ok(!argv.includes(ref));
  const semRef = { ...imagens };
  delete semRef[ref];
  assert.throws(() => prenderImagem(args, semRef), /imagem sem digest aprovado/);
}

test('CLI 3.4.0 emite create/cp/start do PostgreSQL com health-start-interval sob API 1.54', (t) => {
  const workdir = mkdtempSync(join(tmpdir(), 'agenda-cli-unitario.'));
  t.after(() => rmSync(workdir, { recursive: true, force: true }));
  const bin = join(workdir, 'bin');
  mkdirSync(bin);
  mkdirSync(join(workdir, 'home'));
  mkdirSync(join(workdir, 'supabase'));
  const docker = join(bin, 'docker');
  copyFileSync(new URL('./agenda-reentrega-cli-ficticio.py', import.meta.url), docker);
  chmodSync(docker, 0o700);
  const config = readFileSync(new URL('../../supabase/config.toml', import.meta.url), 'utf8');
  writeFileSync(
    join(workdir, 'supabase/config.toml'),
    config.replace(/^project_id = ".*"/m, `project_id = "${projeto}"`),
  );
  const cli = join(homedir(), '.local/bin/supabase');
  const env = {
    PATH: `${bin}:/usr/bin:/bin`,
    HOME: join(workdir, 'home'),
    AGENDA_DOCKER_FIXTURE: workdir,
    SUPABASE_TELEMETRY_DISABLED: '1',
    SUPABASE_NO_UPDATE_NOTIFIER: '1',
  };
  const executar = (...args) =>
    spawnSync(
      '/usr/bin/strace',
      [
        '-f',
        '-qq',
        '-e',
        'trace=socket,connect',
        '-e',
        'inject=socket,connect:error=EACCES',
        '-o',
        join(workdir, 'io.log'),
        cli,
        '--workdir',
        workdir,
        ...args,
      ],
      { cwd: workdir, env, timeout: 16_000, encoding: 'utf8' },
    );
  const versao = executar('--version');
  assert.equal(versao.status, 0, versao.stderr);
  assert.equal(versao.stdout.trim(), '3.4.0');
  const resultado = executar(
    'start',
    '--debug',
    '--ignore-health-check',
    '-x',
    'studio,realtime,storage-api,imgproxy,mailpit,postgres-meta,vector,logflare,edge-runtime',
  );
  assert.equal(resultado.error, undefined);
  assert.equal(resultado.status, 1, resultado.stderr);
  assert.match(resultado.stderr, /agenda: fronteira da sonda antes de iniciar PostgreSQL/);
  const chamadas = readFileSync(join(workdir, 'docker.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse);
  const antesDeSubir = chamadas.slice(0, chamadas.findIndex(([verbo]) => verbo === 'start') + 1);
  assert.deepEqual(
    antesDeSubir
      .filter(([verbo]) => ['create', 'cp', 'start'].includes(verbo))
      .map(([verbo]) => verbo),
    ['create', 'cp', 'start'],
  );
  assert.ok(antesDeSubir.some(([recurso, verbo]) => recurso === 'volume' && verbo === 'create'));
  assert.ok(antesDeSubir.some(([recurso, verbo]) => recurso === 'network' && verbo === 'create'));
  assert.ok(chamadas.every(([verbo]) => verbo !== 'pull'));
  assert.match(readFileSync(join(workdir, 'fronteira-postgres'), 'utf8'), /^[a-f0-9]{64}$/);
  const prejogo = antesDeSubir
    .filter(([recurso, verbo]) => recurso === 'image' && verbo === 'inspect')
    .map((args) => args.at(-1));
  assert.deepEqual(new Set(prejogo), new Set(referenciasDaPilha.slice(0, 5)));
  const criar = antesDeSubir.find(([verbo]) => verbo === 'create');
  assert.equal(criar[criar.indexOf('--health-start-interval') + 1], '1s');
  conferirPinagem(criar, workdir);
});

test('o catálogo exige os jobs transitórios mesmo com Realtime e Storage excluídos da pilha', () => {
  conferirCatalogo(imagens);
  assert.throws(
    () => conferirCatalogo(Object.fromEntries(Object.entries(imagens).slice(0, 5))),
    /catálogo de imagens divergente/,
  );
  // Forma do runStream do CLI 3.4.0, em db-bootstrap/db-setup.ts. A prova do
  // argv real para esta parte fica depois da fronteira do banco fresco.
  for (const [sufixo, ...comando] of [
    ['realtime:v2.177.1', '/app/bin/realtime', 'eval', 'ficticio'],
    ['storage-api:v1.98.8', 'node', 'dist/scripts/migrate-call.js'],
    ['gotrue:v2.198.0', 'gotrue', 'migrate'],
  ]) {
    conferirPinagem(
      [
        'run',
        '--rm',
        '--add-host',
        'host.docker.internal:host-gateway',
        '--network',
        `supabase_network_${projeto}`,
        '--label',
        `com.supabase.cli.project=${projeto}`,
        '--env',
        'DADO=ficticio',
        `public.ecr.aws/supabase/${sufixo}`,
        ...comando,
      ],
      '/clone/pilha',
    );
  }
});
