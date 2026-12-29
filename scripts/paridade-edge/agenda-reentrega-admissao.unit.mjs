import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { digest, inventariar } from './agenda-reentrega-arquivos.mjs';
import { prenderImagem } from './agenda-reentrega-docker.mjs';
import { conferirImagens, prepararCache } from './agenda-reentrega-insumos.mjs';

const arquivo = (nome) => fileURLToPath(new URL(nome, import.meta.url));
function pasta(t) {
  const dir = mkdtempSync(join(tmpdir(), 'agenda-admissao-unitaria.'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('o shell dinâmico não recebe BASH_ENV e a entrada estática recusa LD_ e seletores Docker', (t) => {
  const dir = pasta(t);
  const dotenv = join(dir, 'bash-env');
  const testemunha = join(dir, 'bash-executado');
  writeFileSync(dotenv, `/usr/bin/touch '${testemunha}'\n`);
  const exec = (extra = {}) =>
    spawnSync(
      arquivo('./agenda-reentrega.sh'),
      ['executar', join(dir, 'recibo-inexistente'), '0'.repeat(64)],
      { env: { ...process.env, BASH_ENV: dotenv, PATH: dir, ...extra } },
    );
  assert.notEqual(exec().status, 0);
  assert.equal(existsSync(testemunha), false);
  for (const nome of [
    'LD_FICTICIO',
    'DOCKER_CONFIG',
    'DOCKER_CONTEXT',
    'DOCKER_TLS',
    'SUPABASE_WORKDIR',
  ]) {
    assert.equal(exec({ [nome]: dir }).status, 77, nome);
    assert.equal(existsSync(testemunha), false);
  }
});

test('cache Deno alterado e imagem ausente ou reetiquetada são recusados antes de usar', (t) => {
  const dir = pasta(t);
  const origem = join(dir, 'origem');
  mkdirSync(origem);
  writeFileSync(join(origem, 'fonte'), 'aprovada');
  const esperado = digest(JSON.stringify(inventariar(origem)));
  prepararCache(origem, join(dir, 'A'), esperado);
  assert.equal(readFileSync(join(dir, 'A', 'fonte'), 'utf8'), 'aprovada');
  writeFileSync(join(origem, 'fonte'), 'alterada');
  assert.throws(() => prepararCache(origem, join(dir, 'B'), esperado), /cache Deno divergente/);
  assert.equal(existsSync(join(dir, 'B')), false);

  const ref = 'local/teste:v1';
  const id = `sha256:${'a'.repeat(64)}`;
  const imagens = { [ref]: { id, plataforma: 'linux/amd64' } };
  conferirImagens(imagens, () => `${id} linux/amd64`);
  assert.throws(() => conferirImagens(imagens, () => ''), /imagem ausente/);
  assert.throws(() => conferirImagens(imagens, () => `${id} linux/arm64`), /imagem ausente/);
  for (const comando of ['create', 'run']) {
    const args = [comando, '--label', 'projeto=teste', ref, 'ficticio'];
    assert.deepEqual(prenderImagem(args, imagens).argv, [
      comando,
      '--pull=never',
      '--platform=linux/amd64',
      '--label',
      'projeto=teste',
      id,
      'ficticio',
    ]);
    assert.throws(() => prenderImagem([comando, '--pull=always', ref], imagens));
    assert.throws(() => prenderImagem([comando, 'imagem-alheia', ref], imagens));
    assert.throws(() => prenderImagem([comando, '--platform=linux/arm64', ref], imagens));
  }
  const posse = { projeto: 'ffcmapp-unidade-s3', workdir: '/clone/pilha' };
  assert.ok(
    prenderImagem(['run', '--rm', ref], imagens, posse).argv.includes(
      'com.supabase.cli.workdir=/clone/pilha',
    ),
  );
  assert.throws(() =>
    prenderImagem(['run', '--label', 'com.supabase.cli.project=outro', ref], imagens, posse),
  );
});

test('a admissão de rede recusa o namespace do host, daemon externo, uplink e rota default', () => {
  const resultado = spawnSync(
    '/usr/bin/python3',
    [
      '-B',
      '-c',
      `
import runpy, sys
regra = runpy.run_path(sys.argv[1])['validar_rede']
lo = [{'ifname':'lo'}]
regra('isolado','host','isolado',lo)
for argumentos in [('host','host','host',lo), ('isolado','host','externo',lo),
                   ('isolado','host','isolado',lo + [{'ifname':'eth0'}]),
                   ('isolado','host','isolado',lo,[{'dst':'default'}])]:
    try: regra(*argumentos)
    except ValueError: continue
    raise AssertionError('admissão aceitou egress')
  `,
      arquivo('./agenda-reentrega-rede.py'),
    ],
    { encoding: 'utf8' },
  );
  assert.equal(resultado.status, 0, resultado.stderr);
});

for (const fase of ['antes-do-atestado', 'apos-publicar', 'A', 'B']) {
  test(`o cancelamento drena descendentes em outro SID durante ${fase}`, (t) => {
    const recibo = pasta(t);
    const unidade = `ffcm-agenda-${randomBytes(8).toString('hex')}.scope`;
    const biblioteca = arquivo('./agenda-reentrega-escopo.sh');
    writeFileSync(join(recibo, 'escopo-nome'), `${unidade}\n`);
    t.after(() => spawnSync('/usr/bin/systemctl', ['--user', 'stop', unidade]));
    const iniciar = spawnSync(
      '/usr/bin/systemd-run',
      [
        '--user',
        '--scope',
        '--quiet',
        '--collect',
        '--expand-environment=no',
        '--slice=app.slice',
        '--property=KillMode=control-group',
        '--property=TimeoutStopSec=1s',
        '--unit',
        unidade,
        '/bin/bash',
        '-ec',
        `
        recibo=$2; export FFCM_AGENDA_ESCOPO=$3; . "$1"
        if [ "$4" != antes-do-atestado ]; then entrar_escopo; fi
        /usr/bin/setsid /bin/sh -c 'echo "$$" > "$1"; exec sleep 20' sh "$recibo/processo" </dev/null >/dev/null 2>&1 &
        while [ ! -s "$recibo/processo" ]; do sleep 0.01; done
        exit 17
      `,
        'bash',
        biblioteca,
        recibo,
        unidade,
        fase,
      ],
      { encoding: 'utf8', timeout: 4_000 },
    );
    assert.equal(iniciar.status, 17, iniciar.stderr);
    const pid = readFileSync(join(recibo, 'processo'), 'utf8').trim();
    assert.match(readFileSync(`/proc/${pid}/cgroup`, 'utf8'), new RegExp(`${unidade}$`, 'm'));
    const drenar = spawnSync(
      '/bin/bash',
      ['-ec', 'recibo=$2; lancador=; . "$1"; drenar', 'bash', biblioteca, recibo],
      { timeout: 8_000 },
    );
    assert.equal(drenar.status, 0, drenar.stderr.toString());
    assert.equal(existsSync(join(recibo, 'escopo-drenado')), true);
    const repetir = spawnSync('/bin/bash', [
      '-ec',
      'recibo=$2; . "$1"; test ! -e "$recibo/cancelar-ensaio"',
      'bash',
      biblioteca,
      recibo,
    ]);
    assert.equal(repetir.status, 1);
  });
}
