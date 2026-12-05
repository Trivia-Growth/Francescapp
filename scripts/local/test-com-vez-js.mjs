// Contraprovas do semáforo de JS pesado (scripts/local/com-vez-js.sh): teto de lugares, guarda de
// CPU por PSI, reentrância, CI e VITEST_MAX_WORKERS. Rodam o script de verdade com diretório de
// travas e PSI fictícios.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const vez = fileURLToPath(new URL('./com-vez-js.sh', import.meta.url));
const base = mkdtempSync(join(tmpdir(), 'ffcm-vez-js-'));
after(async () => {
  while (segurando.length) await segurando.pop()();
  rmSync(base, { recursive: true, force: true });
});

let runtime;
let psi;
const segurando = [];

beforeEach(async () => {
  while (segurando.length) await segurando.pop()();
  runtime = mkdtempSync(join(base, 'caso-'));
  psi = join(runtime, 'cpu');
  pressao('3.10');
});

function pressao(avg10) {
  writeFileSync(psi, `some avg10=${avg10} avg60=0.00 avg300=0.00 total=1\n`);
}

function ambiente(extra = {}) {
  return {
    PATH: process.env.PATH,
    XDG_RUNTIME_DIR: runtime,
    FFCM_PSI_CPU: psi,
    FFCM_TRAVA_ESPERA: '0',
    ...extra,
  };
}

function rodar(argumentos, extra) {
  return spawnSync(vez, argumentos, { env: ambiente(extra), encoding: 'utf8' });
}

async function segurar() {
  const filho = spawn(vez, ['sh', '-c', 'echo pronto; exec sleep 30'], {
    env: ambiente({ FFCM_TRAVA_ESPERA: '5' }),
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolver) => filho.stdout.once('data', resolver));
  const saida = new Promise((resolver) => filho.once('exit', resolver));
  const soltar = async () => {
    filho.kill();
    await saida;
  };
  segurando.push(soltar);
  return soltar;
}

test('dois comandos pesados rodam juntos; o terceiro espera e desiste com 75 sem rodar', async () => {
  await segurar();
  await segurar();
  const terceiro = rodar(['sh', '-c', 'echo rodou']);
  assert.equal(terceiro.status, 75);
  assert.match(terceiro.stderr, /OCUPADO: os 2 lugares de JS pesado estão ocupados/);
  assert.equal(terceiro.stdout, '');
  assert.equal(rodar(['true'], { FFCM_JS_MAX: '3' }).status, 0);
});

test('quando um lugar vaga, o próximo entra', async () => {
  await segurar();
  const soltar = await segurar();
  await soltar();
  assert.equal(rodar(['true']).status, 0);
});

test('contraprova: CPU pressionada (PSI acima de 40) segura o comando mesmo com lugar livre', () => {
  pressao('55.20');
  const resultado = rodar(['sh', '-c', 'echo rodou']);
  assert.equal(resultado.status, 75);
  assert.match(resultado.stderr, /CPU pressionada \(PSI cpu some avg10 55\.20 > 40\)/);
  assert.equal(resultado.stdout, '');
  assert.equal(rodar(['true'], { FFCM_CPU_PSI_MAX: '60' }).status, 0);
});

test('sem /proc/pressure/cpu, só o teto de lugares vale', () => {
  assert.equal(rodar(['true'], { FFCM_PSI_CPU: join(runtime, 'inexistente') }).status, 0);
});

test('reentrante: comando pesado dentro de outro não espera o próprio pai', async () => {
  await segurar();
  const resultado = rodar(['sh', '-c', `"${vez}" sh -c 'echo dentro'`], { FFCM_JS_MAX: '2' });
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.equal(resultado.stdout.trim(), 'dentro');
});

test('na CI passa direto, mesmo com os lugares ocupados; CI=false não desliga o semáforo', async () => {
  await segurar();
  await segurar();
  assert.equal(rodar(['true'], { CI: 'true' }).status, 0);
  assert.equal(rodar(['true'], { CI: 'false' }).status, 75);
});

function esperar(argumentos, extra) {
  const filho = spawn(vez, argumentos, {
    env: ambiente({ FFCM_TRAVA_ESPERA: '20', FFCM_JS_INTERVALO: '0.2', ...extra }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let erro = '';
  filho.stderr.on('data', (d) => {
    erro += d;
  });
  const fim = new Promise((resolver) => filho.once('exit', (status) => resolver({ status, erro })));
  const aviso = new Promise((resolver) => filho.stderr.once('data', resolver));
  return { fim, aviso };
}

test('quem espera entra quando um lugar vaga, dentro do prazo', async () => {
  await segurar();
  const soltar = await segurar();
  const terceiro = esperar(['true']);
  await terceiro.aviso;
  await soltar();
  const { status, erro } = await terceiro.fim;
  assert.equal(status, 0, erro);
  assert.match(erro, /esperando a vez/);
});

test('quem espera a CPU desafogar entra quando a pressão cai', async () => {
  pressao('80.00');
  const espera = esperar(['true']);
  await espera.aviso;
  pressao('5.00');
  const { status, erro } = await espera.fim;
  assert.equal(status, 0, erro);
  assert.match(erro, /CPU pressionada/);
});

test('guarda de CPU tem prazo: pressão alheia contínua não reprova, segue pelo teto de lugares', async () => {
  pressao('95.00');
  const { status, erro } = await esperar(['true'], { FFCM_CPU_ESPERA_MAX: '1' }).fim;
  assert.equal(status, 0, erro);
});

test('VITEST_MAX_WORKERS vale 4 por padrão, respeita valor e não sobrepõe flag de workers', () => {
  const mostrar = ['sh', '-c', 'printf %s "${VITEST_MAX_WORKERS-ausente}"'];
  assert.equal(rodar(mostrar).stdout, '4');
  assert.equal(rodar(mostrar, { VITEST_MAX_WORKERS: '2' }).stdout, '2');
  for (const flag of ['--no-file-parallelism', '--maxWorkers=1', '--inspect-brk']) {
    assert.equal(rodar([...mostrar, '_', flag]).stdout, 'ausente', flag);
  }
});

test('código de saída do comando é preservado', () => {
  assert.equal(rodar(['sh', '-c', 'exit 7']).status, 7);
});
