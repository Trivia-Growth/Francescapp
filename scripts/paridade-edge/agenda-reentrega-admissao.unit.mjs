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
import { rastrearPedido } from './agenda-reentrega-pedidos.mjs';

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

test('a admissão exige identidade da VM dedicada e recusa uplink e rota default', () => {
  const resultado = spawnSync(
    '/usr/bin/python3',
    [
      '-B',
      '-c',
      `
import runpy, sys
regra = runpy.run_path(sys.argv[1])['validar_rede']
lo = [{'ifname':'lo'}]
vm = {'machineId': 'aprovada', 'isolamento': 'hipervisor-sem-nic'}
regra(vm, True, 'aprovada', lo)
for argumentos in [(vm, False, 'aprovada', lo), (vm, True, 'outra', lo),
                   (vm, True, 'aprovada', lo + [{'ifname':'eth0'}]),
                   (vm, True, 'aprovada', lo,[{'dst':'default'}])]:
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

for (const fase of ['negociando', 'antes-do-atestado', 'apos-publicar', 'A', 'B']) {
  test(`o lançador retém a trava e drena HUP durante ${fase}`, (t) => {
    const recibo = pasta(t);
    const unidade = `ffcm-agenda-${randomBytes(8).toString('hex')}.scope`;
    const biblioteca = arquivo('./agenda-reentrega-escopo.sh');
    const pedido = join(recibo, 'pedido.mjs');
    writeFileSync(
      pedido,
      `
      import { rastrearPedido } from ${JSON.stringify(new URL('./agenda-reentrega-pedidos.mjs', import.meta.url).href)};
      import { writeFileSync } from 'node:fs';
      rastrearPedido(process.argv[2], { tipo: 'container', operacao: 'start' }, () => {
        writeFileSync(process.argv[2] + '/processo', String(process.pid));
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20_000);
        return { status: 0 };
      });
    `,
    );
    writeFileSync(join(recibo, 'escopo-nome'), `${unidade}\n`);
    t.after(() => spawnSync('/usr/bin/systemctl', ['--user', 'stop', unidade]));
    const resultado = spawnSync(
      '/bin/bash',
      [
        '-ec',
        `
      recibo=$2; fase=$3; trava=$recibo/slot.lock; . "$1"
      exec 9>>"$trava"
      flock -n 9
      lancador=
      finalizar() { status=$?; trap - EXIT; drenar; exit "$status"; }
      instalar_cancelamento
      lancar_escopo /bin/bash -ec '
        recibo=$2; . "$1"
        if [ "$3" != antes-do-atestado ]; then entrar_escopo; fi
        if [ "$3" = apos-publicar ]; then
          /usr/bin/setsid "$4" "$recibo/pedido.mjs" "$recibo" </dev/null >/dev/null 2>&1 &
        else
          /usr/bin/setsid /bin/sh -c "exec sleep 20" </dev/null >/dev/null 2>&1 &
          echo "$!" > "$recibo/processo"
        fi
        wait
      ' bash "$1" "$recibo" "$fase" "$4"
      if [ "$fase" != negociando ]; then
        for n in {1..80}; do test ! -s "$recibo/processo" || break; sleep 0.025; done
        test -s "$recibo/processo"
        test "$(stat -Lc '%d:%i' "/proc/$lancador/fd/9")" = "$(stat -Lc '%d:%i' "$trava")"
        kill -0 "$lancador"
        exec 9>&-
        if flock -n "$trava" true; then exit 71; fi
      fi
      kill -HUP "$$"
    `,
        'bash',
        biblioteca,
        recibo,
        fase,
        process.execPath,
      ],
      { timeout: 12_000, encoding: 'utf8' },
    );
    assert.equal(resultado.status, 129, resultado.stderr);
    assert.equal(existsSync(join(recibo, 'escopo-drenado')), true);
    assert.equal(existsSync(join(recibo, 'cancelar-ensaio')), true);
    assert.equal(spawnSync('/usr/bin/flock', ['-n', join(recibo, 'slot.lock'), 'true']).status, 0);
    const estado = spawnSync(
      '/usr/bin/systemctl',
      ['--user', 'show', '--property=ActiveState', '--value', unidade],
      { encoding: 'utf8' },
    );
    assert.equal(estado.stdout.trim(), 'inactive');
    if (fase === 'apos-publicar') {
      const recursos = arquivo('./agenda-reentrega-recursos.sh');
      const baixa = spawnSync('/bin/sh', [
        '-ec',
        'recibo=$2; . "$1"; conferir_pedidos_concluidos',
        'sh',
        recursos,
        recibo,
      ]);
      assert.notEqual(baixa.status, 0);
    }
  });
}

test('a baixa não aprova um pedido emitido ao daemon que ficou sem resposta', (t) => {
  const recibo = pasta(t);
  const biblioteca = arquivo('./agenda-reentrega-recursos.sh');
  const conferir = () =>
    spawnSync('/bin/sh', [
      '-ec',
      'recibo=$2; . "$1"; conferir_pedidos_concluidos',
      'sh',
      biblioteca,
      recibo,
    ]).status;
  assert.equal(
    rastrearPedido(recibo, { tipo: 'container', operacao: 'create' }, () => ({ status: 0 }), {
      confirmar: () => ({ criado: 'c'.repeat(64) }),
    }),
    0,
  );
  assert.equal(conferir(), 0);
  assert.equal(
    rastrearPedido(recibo, { tipo: 'container', operacao: 'start' }, () => ({ status: null })),
    1,
  );
  assert.notEqual(conferir(), 0);
});

test('sem .dono, a retomada só admite escopo anunciado no próprio recibo antes do clone', (t) => {
  const recibo = pasta(t);
  const biblioteca = arquivo('./agenda-reentrega-escopo.sh');
  const unidade = 'ffcm-agenda-1234567890abcdef.scope';
  writeFileSync(join(recibo, 'escopo-nome'), `${unidade}\n`);
  writeFileSync(join(recibo, 'recibo-em-curso'), 'worktree=/clone\nmanifesto=aprovado\n');
  const verificar = (manifesto = 'aprovado') =>
    spawnSync('/bin/bash', [
      '-ec',
      'recibo=$2; dono=$recibo/.dono; raiz=/clone; FFCM_AGENDA_MANIFESTO_SHA=$3; . "$1"; posse_do_recibo',
      'bash',
      biblioteca,
      recibo,
      manifesto,
    ]).status;
  assert.equal(verificar(), 0);
  assert.notEqual(verificar('divergente'), 0);
  writeFileSync(join(recibo, 'clone-registrado'), 'clone fictício');
  assert.notEqual(verificar(), 0);
  writeFileSync(
    join(recibo, '.dono'),
    `baixa=externa\nrecibo=${recibo}\nworktree=/clone\nescopo=${unidade}\n`,
  );
  assert.equal(verificar(), 0);
});
