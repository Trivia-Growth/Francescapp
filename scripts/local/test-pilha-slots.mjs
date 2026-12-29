// Contraprovas da escolha de slot de scripts/local/pilha.sh: trava por slot, teto, guarda de
// memória, slot abandonado e limpeza no fim. Rodam o pilha.sh de verdade com docker, ss e
// supabase fictícios no PATH e um pilha-edge-local.sh fictício: nenhuma pilha real é tocada.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const pasta = fileURLToPath(new URL('.', import.meta.url));
const pilha = join(pasta, 'pilha.sh');
const trava = join(pasta, 'com-trava.sh');
const base = mkdtempSync(join(tmpdir(), 'ffcm-slots-'));
after(() => rmSync(base, { recursive: true, force: true }));

let runtime;
let casa;
let falso;
let meminfo;
let psi;

function executavel(caminho, corpo) {
  writeFileSync(caminho, `#!/bin/sh\n${corpo}\n`);
  chmodSync(caminho, 0o755);
}

beforeEach(() => {
  const dir = mkdtempSync(join(base, 'caso-'));
  runtime = join(dir, 'runtime');
  casa = join(dir, 'casa');
  falso = join(dir, 'falso');
  for (const d of [runtime, casa, join(falso, 'bin'), join(falso, 'de-pe')])
    mkdirSync(d, { recursive: true });
  // docker ps lista os bancos "de pé" (arquivos em de-pe/); o resto só registra a chamada.
  executavel(join(falso, 'bin', 'docker'), `[ "$1" = ps ] && ls "${falso}/de-pe"; exit 0`);
  executavel(join(falso, 'bin', 'ss'), 'exit 0');
  executavel(join(falso, 'bin', 'supabase'), `echo "supabase $*" >> "${falso}/chamadas"`);
  // Como o real: sobe gravando o project_id no config.toml do diretório e para pelo que o
  // diretório disser, não pelo ambiente.
  executavel(
    join(falso, 'edge.sh'),
    `case "$1" in
  subir) echo "subir slot=$FFCM_PILHA_SLOT projeto=$FFCM_PILHA_PROJETO dir=$FFCM_PILHA_DIR" >> "${falso}/chamadas"
         mkdir -p "$FFCM_PILHA_DIR/supabase"; echo "project_id = \\"$FFCM_PILHA_PROJETO\\"" > "$FFCM_PILHA_DIR/supabase/config.toml"
         touch "${falso}/de-pe/supabase_db_$FFCM_PILHA_PROJETO" ;;
  ambiente) echo "export FFCM_SUPABASE_URL=http://127.0.0.1:$((55421 + (FFCM_PILHA_SLOT - 1) * 20))" ;;
  parar) p=$(sed -n 's/^project_id = "\\(.*\\)"$/\\1/p' "$FFCM_PILHA_DIR/supabase/config.toml" 2>/dev/null)
         echo "parar slot=$FFCM_PILHA_SLOT dir=$FFCM_PILHA_DIR projeto-parado=$p" >> "${falso}/chamadas"
         [ -z "$p" ] || rm -f "${falso}/de-pe/supabase_db_$p" ;;
  fixture) echo "fixture slot=$FFCM_PILHA_SLOT" >> "${falso}/chamadas" ;;
esac`,
  );
  meminfo = join(dir, 'meminfo');
  memoria(8 * 1024 * 1024, 8 * 1024 * 1024, 7 * 1024 * 1024);
  psi = join(dir, 'psi');
  pressao('0.24');
});

function memoria(disponivelKb, swapTotalKb, swapLivreKb) {
  writeFileSync(
    meminfo,
    `MemTotal: 23000000 kB\nMemAvailable: ${disponivelKb} kB\nSwapTotal: ${swapTotalKb} kB\nSwapFree: ${swapLivreKb} kB\n`,
  );
}

function pressao(avg10) {
  writeFileSync(
    psi,
    `some avg10=${avg10} avg60=0.00 avg300=0.00 total=1\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=1\n`,
  );
}

function ambiente(extra = {}) {
  return {
    PATH: `${join(falso, 'bin')}:${process.env.PATH}`,
    HOME: casa,
    XDG_RUNTIME_DIR: runtime,
    FFCM_PILHA_EDGE_SCRIPT: join(falso, 'edge.sh'),
    FFCM_MEMINFO: meminfo,
    FFCM_PSI: psi,
    FFCM_TRAVA_ESPERA: '0',
    ...extra,
  };
}

const mostrar =
  'printf "%s|%s|%s|%s|%s|%s" "$FFCM_PILHA_SLOT" "$FFCM_PILHA_PROJETO" "$FFCM_SUPABASE_URL" "$FFCM_EDGE_PORTA" "$FFCM_SERVIDOR_LOCAL_PORTA" "$TMPDIR"';

function rodar(argumentos, extra) {
  return spawnSync(pilha, argumentos, { env: ambiente(extra), encoding: 'utf8' });
}

test('reserva externa só sobe com a trava física e preserva posse sem o PID do lançador', () => {
  const recibo = join(casa, 'recibo');
  const escopo = 'ffcm-agenda-1111111111111111.scope';
  const dono = join(runtime, 'ffcm-pilha-3.dono');
  const lock = join(runtime, 'ffcm-pilha-3.lock');
  const reserva = `fase=reservado\nbaixa=externa\nworktree=${resolve(pasta, '../..')}\nrecibo=${recibo}\nescopo=${escopo}\nslot=3\n`;
  writeFileSync(dono, reserva);
  const env = {
    FFCM_PILHA_BAIXA_DELEGADA: 'externa',
    FFCM_AGENDA_REENTREGA_RECIBO: recibo,
    FFCM_AGENDA_ESCOPO: escopo,
    FFCM_PILHA_SLOT: '3',
    FFCM_TRAVA_DETIDA_PILHA_3: '1',
  };
  const args = ['rodar', 'plano', '--', 'true'];
  assert.equal(rodar(args, env).status, 75);
  assert.equal(readFileSync(dono, 'utf8'), reserva);
  assert.equal(existsSync(join(falso, 'chamadas')), false);
  const resultado = spawnSync(
    '/bin/sh',
    ['-ec', 'exec 9>>"$1"; flock -n 9; shift; exec "$@"', 'sh', lock, pilha, ...args],
    { env: ambiente(env), encoding: 'utf8' },
  );
  assert.equal(resultado.status, 0, resultado.stderr);
  const atual = readFileSync(dono, 'utf8');
  assert.doesNotMatch(atual, /^pid=/m);
  assert.match(atual, /^baixa=externa$/m);
  assert.ok(atual.includes(`escopo=${escopo}\n`));
});

function chamadas() {
  return existsSync(join(falso, 'chamadas')) ? readFileSync(join(falso, 'chamadas'), 'utf8') : '';
}

function donoAlheio(slot, campos) {
  const nome = slot === 1 ? 'ffcm-pilha.dono' : `ffcm-pilha-${slot}.dono`;
  writeFileSync(
    join(runtime, nome),
    Object.entries({ worktree: '/outro/worktree', lote: 'plano', desde: 'ontem', ...campos })
      .map(([chave, valor]) => `${chave}=${valor}\n`)
      .join(''),
  );
}

async function segurar(recurso) {
  const filho = spawn(trava, [recurso, 'sh', '-c', 'echo pronto; exec sleep 30'], {
    env: { PATH: process.env.PATH, XDG_RUNTIME_DIR: runtime },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolver) => filho.stdout.once('data', resolver));
  return async () => {
    filho.kill();
    await new Promise((resolver) => filho.once('exit', resolver));
  };
}

test('rodar com a VM livre usa o slot 1, entrega o ambiente e limpa tudo no fim', () => {
  const resultado = rodar(['rodar', 'sessao', '--', 'sh', '-c', `${mostrar}; exit 3`]);
  assert.equal(resultado.status, 3, resultado.stderr);
  const [slot, projeto, url, edge, servidor, temporario] = resultado.stdout.split('|');
  assert.deepEqual(
    [slot, projeto, url, edge, servidor],
    ['1', 'ffcmapp', 'http://127.0.0.1:55421', '55426', '55427'],
  );
  assert.ok(temporario.startsWith(join(casa, '.cache', 'ffcm-tmp')), temporario);
  assert.equal(existsSync(temporario), false, 'TMPDIR do rodar deve sumir');
  assert.equal(existsSync(join(runtime, 'ffcm-pilha.dono')), false);
  assert.match(chamadas(), /subir slot=1 projeto=ffcmapp[\s\S]*parar slot=1/);
});

test('baixa delegada propaga a falha sem tentar a remoção alternativa pelo projeto', () => {
  const delegado = join(falso, 'delegado.sh');
  executavel(
    delegado,
    `if [ "$1" = parar ]; then
      echo 'parar delegado recusou a posse' >> "${falso}/chamadas"
      exit 19
    fi
    exec "${falso}/edge.sh" "$@"`,
  );
  const resultado = rodar(['rodar', 'plano', '--', 'true'], {
    FFCM_PILHA_SLOT: '3',
    FFCM_PILHA_EDGE_SCRIPT: delegado,
    FFCM_PILHA_BAIXA_DELEGADA: '1',
  });
  assert.equal(resultado.status, 1, resultado.stderr);
  assert.match(chamadas(), /parar delegado recusou a posse/);
  assert.doesNotMatch(chamadas(), /supabase stop/);
  const dono = join(runtime, 'ffcm-pilha-3.dono');
  assert.match(readFileSync(dono, 'utf8'), /^baixa=delegada$/m);
  const trabalho = readFileSync(dono, 'utf8').match(/^dir=(.*)$/m)?.[1];
  assert.ok(existsSync(trabalho));
  assert.notEqual(rodar(['rodar', 'plano', '--', 'true'], { FFCM_PILHA_SLOT: '3' }).status, 0);
  assert.equal(rodar(['parar'], { FFCM_PILHA_SLOT: '3', FFCM_PILHA_FORCAR: '1' }).status, 75);
  assert.equal(rodar(['parar']).status, 75);
  assert.doesNotMatch(chamadas(), /supabase stop/);
});

test('erro ao carregar ambiente impede a sonda mesmo com saída parcial do CLI', () => {
  const delegado = join(falso, 'status-falhou.sh');
  executavel(
    delegado,
    `if [ "$1" = ambiente ]; then
      echo 'export FFCM_SUPABASE_URL=http://127.0.0.1:55461'
      exit 19
    fi
    exec "${falso}/edge.sh" "$@"`,
  );
  const resultado = rodar(['rodar', 'plano', '--', 'sh', '-c', `touch "${falso}/sonda"`], {
    FFCM_PILHA_SLOT: '3',
    FFCM_PILHA_EDGE_SCRIPT: delegado,
  });
  assert.equal(resultado.status, 1);
  assert.equal(existsSync(join(falso, 'sonda')), false);
});

test('slot 1 travado por outra frente: o próximo sobe no slot 2, com projeto e portas próprios', async () => {
  const soltar = await segurar('pilha');
  try {
    const resultado = rodar(['rodar', 'sessao', 'sh', '-c', mostrar]);
    assert.equal(resultado.status, 0, resultado.stderr);
    const [slot, projeto, url, edge, servidor] = resultado.stdout.split('|');
    assert.equal(slot, '2');
    assert.match(projeto, /^ffcmapp-[a-z0-9-]+-[0-9a-f]{4}-s2$/);
    assert.deepEqual([url, edge, servidor], ['http://127.0.0.1:55441', '55446', '55447']);
  } finally {
    await soltar();
  }
});

test('pilha persistente de outro worktree no slot 1 é respeitada; slot 1 nunca é parado', () => {
  donoAlheio(1, {});
  writeFileSync(join(falso, 'de-pe', 'supabase_db_ffcmapp'), '');
  const resultado = rodar(['rodar', 'sessao', 'sh', '-c', mostrar]);
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.equal(resultado.stdout.split('|')[0], '2');
  assert.doesNotMatch(chamadas(), /parar slot=1|--project-id ffcmapp /);
  assert.ok(existsSync(join(runtime, 'ffcm-pilha.dono')), 'o dono alheio continua registrado');
});

test('contraprova: teto atingido espera a vez e desiste com 75, sem subir nada', async () => {
  const soltar = await segurar('pilha');
  try {
    const resultado = rodar(['rodar', 'sessao', 'true'], { FFCM_PILHAS_MAX: '1' });
    assert.equal(resultado.status, 75);
    assert.match(resultado.stderr, /os 1 slots estão ocupados/);
    assert.doesNotMatch(chamadas(), /subir/);
  } finally {
    await soltar();
  }
});

test('contraprova: guarda de memória segura pilha nova com pouca RAM ou pressão PSI alta', () => {
  memoria(2 * 1024 * 1024, 8 * 1024 * 1024, 7 * 1024 * 1024);
  const poucaRam = rodar(['rodar', 'sessao', 'true']);
  assert.equal(poucaRam.status, 75);
  assert.match(poucaRam.stderr, /memória insuficiente para outra pilha \(MemAvailable 2048 MB/);
  memoria(8 * 1024 * 1024, 8 * 1024 * 1024, 7 * 1024 * 1024);
  pressao('25.10');
  const pressionada = rodar(['rodar', 'sessao', 'true']);
  assert.equal(pressionada.status, 75);
  assert.match(pressionada.stderr, /PSI some avg10 25\.10/);
  assert.doesNotMatch(chamadas(), /subir/);
});

test('swap quase cheio com RAM e PSI folgados não bloqueia, e o swap fica no log da decisão', () => {
  memoria(6 * 1024 * 1024, 8 * 1024 * 1024, 400 * 1024);
  pressao('0.30');
  const resultado = rodar(['rodar', 'sessao', 'true']);
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.match(
    resultado.stderr,
    /memória na decisão: MemAvailable 6144 MB, swap 95%, PSI some avg10 0\.30/,
  );
});

test('sem /proc/pressure, swap alto só bloqueia junto com MemAvailable abaixo de 8 GB', () => {
  memoria(6 * 1024 * 1024, 8 * 1024 * 1024, 400 * 1024);
  const semPsi = { FFCM_PSI: join(casa, 'inexistente') };
  const apertado = rodar(['rodar', 'sessao', 'true'], semPsi);
  assert.equal(apertado.status, 75);
  assert.match(apertado.stderr, /swap 95%, PSI some avg10 -/);
  memoria(9 * 1024 * 1024, 8 * 1024 * 1024, 400 * 1024);
  assert.equal(rodar(['rodar', 'sessao', 'true'], semPsi).status, 0);
});

test('slot de um rodar morto (pid inexistente) é limpo e reaproveitado', () => {
  donoAlheio(1, { projeto: 'ffcmapp', pid: '999999' });
  writeFileSync(join(falso, 'de-pe', 'supabase_db_ffcmapp'), '');
  const resultado = rodar(['rodar', 'sessao', 'sh', '-c', mostrar]);
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.equal(resultado.stdout.split('|')[0], '1');
  assert.match(resultado.stderr, /slot 1 abandonado/);
  assert.match(chamadas(), /supabase stop --project-id ffcmapp --no-backup/);
});

test('SIGTERM no meio do comando ainda para a pilha e apaga dono e temporários', async () => {
  const filho = spawn(pilha, ['rodar', 'sessao', 'sh', '-c', 'echo "$TMPDIR"; exec sleep 30'], {
    env: ambiente(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const temporario = (await new Promise((resolver) => filho.stdout.once('data', resolver)))
    .toString()
    .trim();
  assert.ok(existsSync(join(runtime, 'ffcm-pilha.dono')));
  filho.kill('SIGTERM');
  const status = await new Promise((resolver) => filho.once('exit', resolver));
  assert.equal(status, 143);
  assert.equal(existsSync(temporario), false);
  assert.equal(existsSync(join(runtime, 'ffcm-pilha.dono')), false);
  assert.match(chamadas(), /parar slot=1/);
});

test('prova legada que já segura ffcm-pilha continua no slot 1 ao chamar pilha subir', () => {
  const resultado = spawnSync(trava, ['pilha', pilha, 'subir', 'plano'], {
    env: ambiente(),
    encoding: 'utf8',
  });
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.match(chamadas(), /subir slot=1 projeto=ffcmapp/);
  assert.match(readFileSync(join(runtime, 'ffcm-pilha.dono'), 'utf8'), /^slot=1$/m);
});

test('dono alheio parado no slot 1: prefere o slot 2 livre e não sobrescreve o registro', () => {
  donoAlheio(1, {});
  const resultado = rodar(['rodar', 'sessao', 'sh', '-c', mostrar]);
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.equal(resultado.stdout.split('|')[0], '2');
  assert.match(
    readFileSync(join(runtime, 'ffcm-pilha.dono'), 'utf8'),
    /^worktree=\/outro\/worktree$/m,
  );
});

test('contraprova: parar no slot 2 sem dono não cai na pasta nem no projeto do slot 1', () => {
  const legado = join(runtime, 'ffcm-pilha-edge', 'supabase');
  mkdirSync(legado, { recursive: true });
  writeFileSync(join(legado, 'config.toml'), 'project_id = "ffcmapp"\n');
  writeFileSync(join(falso, 'de-pe', 'supabase_db_ffcmapp'), '');
  const resultado = rodar(['parar'], { FFCM_PILHA_SLOT: '2' });
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.doesNotMatch(chamadas(), /ffcm-pilha-edge|projeto-parado=ffcmapp\b(?!-)/);
  assert.ok(existsSync(join(falso, 'de-pe', 'supabase_db_ffcmapp')), 'o slot 1 continua de pé');
});

test('segundo rodar do mesmo worktree recusa com 64 e não toca a pilha do primeiro', async () => {
  const primeiro = spawn(pilha, ['rodar', 'sessao', 'sh', '-c', 'echo pronto; exec sleep 30'], {
    env: ambiente(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolver) => primeiro.stdout.once('data', resolver));
  try {
    const segundo = rodar(['rodar', 'sessao', 'true']);
    assert.equal(segundo.status, 64);
    assert.match(segundo.stderr, /já tem pilha no slot 1/);
    assert.ok(existsSync(join(falso, 'de-pe', 'supabase_db_ffcmapp')));
  } finally {
    primeiro.kill('SIGTERM');
    await new Promise((resolver) => primeiro.once('exit', resolver));
  }
});

test('rodar morto do próprio worktree é limpo e o slot reaproveitado', () => {
  writeFileSync(
    join(runtime, 'ffcm-pilha.dono'),
    `worktree=${join(pasta, '..', '..')}\nlote=sessao\nslot=1\nprojeto=ffcmapp\npid=999999\n`,
  );
  const resultado = rodar(['rodar', 'sessao', 'sh', '-c', mostrar]);
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.match(resultado.stderr, /slot 1 abandonado/);
  assert.equal(resultado.stdout.split('|')[0], '1');
});

test('contraprova: roteiro legado segurando ffcm-pilha num worktree com pilha no slot 2 sai com 64', async () => {
  const soltar = await segurar('pilha');
  try {
    const persistente = rodar(['subir', 'plano']);
    assert.equal(persistente.status, 0, persistente.stderr);
    assert.match(chamadas(), /subir slot=2/);
  } finally {
    await soltar();
  }
  const legado = spawnSync(trava, ['pilha', pilha, 'subir', 'plano'], {
    env: ambiente(),
    encoding: 'utf8',
  });
  assert.equal(legado.status, 64);
  assert.match(legado.stderr, /já tem pilha no slot 2/);
});

test('rodar morto: processos órfãos com o TMPDIR dele saem; processo alheio fica', async () => {
  const tmpMorto = join(casa, '.cache', 'ffcm-tmp', 'outro-0000', 'rodar.ABCDEFGH');
  mkdirSync(join(tmpMorto, 'pilha'), { recursive: true });
  const dormir = (tmp) =>
    spawn('sleep', ['30'], { env: { PATH: process.env.PATH, TMPDIR: tmp }, stdio: 'ignore' });
  const orfao = dormir(tmpMorto);
  const alheio = dormir(join(casa, 'outro-tmp'));
  donoAlheio(2, { projeto: 'ffcmapp-outro-0000-s2', pid: '999999', dir: join(tmpMorto, 'pilha') });
  const saida = (filho) =>
    new Promise((resolver) => filho.once('exit', (_c, sinal) => resolver(sinal)));
  try {
    const resultado = rodar(['rodar', 'sessao', 'true'], { FFCM_PILHA_SLOT: '2' });
    assert.equal(resultado.status, 0, resultado.stderr);
    assert.equal(await saida(orfao), 'SIGTERM');
    assert.equal(alheio.exitCode, null, 'processo com outro TMPDIR não pode ser atingido');
    assert.equal(existsSync(tmpMorto), false);
    assert.match(chamadas(), /supabase stop --project-id ffcmapp-outro-0000-s2 --no-backup/);
  } finally {
    orfao.kill();
    alheio.kill();
  }
});

test('subida persistente que falha sem contêineres não deixa dono velho', () => {
  executavel(join(falso, 'edge.sh'), 'exit 1');
  const resultado = rodar(['subir', 'plano']);
  assert.equal(resultado.status, 1);
  assert.equal(existsSync(join(runtime, 'ffcm-pilha.dono')), false);
});

test('FFCM_PILHA_FORCAR com FFCM_PILHA_SLOT para a pilha registrada antes de assumir o slot', () => {
  donoAlheio(2, { projeto: 'ffcmapp-outro-0000-s2' });
  writeFileSync(join(falso, 'de-pe', 'supabase_db_ffcmapp-outro-0000-s2'), '');
  const resultado = rodar(['rodar', 'sessao', 'sh', '-c', mostrar], {
    FFCM_PILHA_FORCAR: '1',
    FFCM_PILHA_SLOT: '2',
  });
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.equal(resultado.stdout.split('|')[0], '2');
  assert.match(
    chamadas(),
    /supabase stop --project-id ffcmapp-outro-0000-s2 --no-backup[\s\S]*subir slot=2/,
  );
});

test('fim do rodar encerra o que o comando deixou em segundo plano (grupo do comando, sob dash)', async () => {
  const marca = join(casa, 'pid-de-fundo');
  const resultado = rodar([
    'rodar',
    'sessao',
    'sh',
    '-c',
    `sleep 60 >/dev/null 2>&1 & echo $! > "${marca}"`,
  ]);
  assert.equal(resultado.status, 0, resultado.stderr);
  const pid = Number(readFileSync(marca, 'utf8'));
  let vivo = true;
  for (let i = 0; i < 20 && vivo; i++) {
    try {
      process.kill(pid, 0);
      await new Promise((r) => setTimeout(r, 100));
    } catch {
      vivo = false;
    }
  }
  if (vivo) process.kill(pid, 'SIGKILL');
  assert.equal(vivo, false, 'processo de fundo do comando sobreviveu ao rodar');
});
