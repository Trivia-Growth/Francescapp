// Contraprovas da trava entre workers e da guarda anti-produção. Rodam os scripts de shell
// de verdade, com ambiente controlado; nenhum acessa rede.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const pasta = fileURLToPath(new URL('.', import.meta.url));
const guarda = join(pasta, 'guarda-local.sh');
const trava = join(pasta, 'com-trava.sh');
const runtime = mkdtempSync(join(tmpdir(), 'ffcm-trava-'));
after(() => rmSync(runtime, { recursive: true, force: true }));

const AMBIENTE_LIMPO = { PATH: process.env.PATH, HOME: process.env.HOME, XDG_RUNTIME_DIR: runtime };

function rodar(script, argumentos, ambiente = {}) {
  return spawnSync(script, argumentos, {
    env: { ...AMBIENTE_LIMPO, ...ambiente },
    encoding: 'utf8',
  });
}

test('guarda deixa passar ambiente local e zera a conexão herdada do shell', () => {
  const resultado = rodar(
    guarda,
    ['sh', '-c', 'printf "%s|%s" "${PGHOST-vazio}" "${PGUSER-vazio}"'],
    {
      FFCM_SUPABASE_URL: 'http://127.0.0.1:55421',
      FFCM_VAULT_DB_HOST: 'db.localhost',
      PGHOST: '/tmp/ffcm-pg',
      PGUSER: 'cadeia_fixture',
      DATABASE_URL: 'postgresql://postgres@[::1]:5432/postgres',
    },
  );
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.equal(resultado.stdout, 'vazio|vazio');
});

test('contraprova: URL do projeto de produção no ambiente é recusada sem expor o valor', () => {
  const url = 'https://ndbzhtraromokxjjmoav.supabase.co';
  const resultado = rodar(guarda, ['true'], { FFCM_SUPABASE_URL: url });
  assert.equal(resultado.status, 77);
  assert.match(resultado.stderr, /FFCM_SUPABASE_URL aponta para host não local/);
  assert.doesNotMatch(resultado.stderr, /ndbzhtraromokxjjmoav/);
});

test('host remoto do cofre e pooler citado em qualquer variável são recusados', () => {
  assert.equal(
    rodar(guarda, ['true'], { FFCM_VAULT_DB_HOST: 'db.localhost.exemplo.com' }).status,
    77,
  );
  assert.equal(
    rodar(guarda, ['true'], { FFCM_VAULT_DB_HOST: 'aws-1-sa-east-1.pooler.supabase.com' }).status,
    77,
  );
  const qualquer = rodar(guarda, ['true'], {
    OUTRA_URL: 'postgres://u@db.abcdefghijklmnopqrst.supabase.co/x',
  });
  assert.equal(qualquer.status, 77);
  assert.match(qualquer.stderr, /OUTRA_URL/);
});

test('operações sobre o projeto remoto são recusadas antes de rodar', () => {
  for (const argumentos of [
    ['supabase', 'db', 'push'],
    ['pnpm', 'exec', 'supabase', 'migration', 'list', '--linked'],
    ['supabase', 'link', '--project-ref', 'abcdefghijklmnopqrst'],
    ['supabase', 'functions', 'deploy'],
    ['netlify', 'deploy', '--prod'],
  ]) {
    const resultado = rodar(guarda, argumentos);
    assert.equal(resultado.status, 77, argumentos.join(' '));
  }
  assert.equal(rodar(guarda, ['echo', 'db', 'reset']).status, 0);
});

test('trava: segundo worker no mesmo recurso espera e desiste com 75; outro recurso segue', async () => {
  const primeiro = spawn(trava, ['banco', 'sh', '-c', 'echo pronto; exec sleep 30'], {
    env: AMBIENTE_LIMPO,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolver) => primeiro.stdout.once('data', resolver));
  const ocupado = rodar(trava, ['banco', 'true'], { FFCM_TRAVA_ESPERA: '0' });
  assert.equal(ocupado.status, 75);
  assert.match(ocupado.stderr, /OCUPADO: outro worker usa ffcm-banco/);
  assert.equal(rodar(trava, ['playwright', 'true'], { FFCM_TRAVA_ESPERA: '0' }).status, 0);
  primeiro.kill();
  await new Promise((resolver) => primeiro.once('exit', resolver));
  assert.equal(rodar(trava, ['banco', 'true'], { FFCM_TRAVA_ESPERA: '0' }).status, 0);
});

test('trava reentrante: descendente de quem detém o recurso não espera o próprio pai', () => {
  // pilha.sh subir pega ffcm-pilha e chama pilha-edge-local.sh, que pede a mesma trava.
  // O filho roda num processo próprio enquanto o pai segue com o descritor da trava aberto.
  const aninhado = rodar(trava, ['pilha', 'sh', '-c', `"${trava}" pilha true && echo dentro`], {
    FFCM_TRAVA_ESPERA: '0',
  });
  assert.equal(aninhado.status, 0, aninhado.stderr);
  assert.equal(aninhado.stdout.trim(), 'dentro');
});

test('trava recusa nome de recurso que escaparia do diretório de travas', () => {
  assert.equal(rodar(trava, ['../x', 'true']).status, 64);
});

const meminfo = join(runtime, 'meminfo');
const psiMemoria = join(runtime, 'psi-memoria');
const psiCpu = join(runtime, 'psi-cpu');
const psiAlta = join(runtime, 'psi-alta');
writeFileSync(meminfo, 'MemAvailable: 8192000 kB\n');
writeFileSync(psiMemoria, 'some avg10=0.10 avg60=0.00 total=1\n');
writeFileSync(psiCpu, 'some avg10=0.10 avg60=0.00 total=1\n');
writeFileSync(psiAlta, 'some avg10=95.00 avg60=0.00 total=1\n');

const AMBIENTE_TESTES = {
  FFCM_MEMINFO: meminfo,
  FFCM_PSI: psiMemoria,
  FFCM_PSI_CPU: psiCpu,
  FFCM_TRAVA_ESPERA: '0',
};

test('duas vagas de testes isolam portas e saídas, mantêm a trava antiga e recusam o terceiro', async () => {
  const comando =
    'printf "%s|%s|%s|%s\\n" "$FFCM_TESTES_SLOT" "$FFCM_PROVA_CELULAR_PORTA" "$FFCM_PROVA_DEMONSTRACAO_PORTA" "$FFCM_TESTES_SAIDA"';
  const processos = [];
  try {
    for (const slot of [1, 2]) {
      const processo = spawn(
        trava,
        ['testes', 'sh', '-c', '"$1" testes sh -c "$2" && exec sleep 30', 'sh', trava, comando],
        { env: { ...AMBIENTE_LIMPO, ...AMBIENTE_TESTES }, stdio: ['ignore', 'pipe', 'pipe'] },
      );
      processos.push(processo);
      const saida = await Promise.race([
        once(processo.stdout, 'data').then(([dados]) => dados.toString().trim()),
        once(processo, 'exit').then(([codigo]) => `saiu com ${codigo}`),
      ]);
      assert.equal(saida, `${slot}|${26000 + slot}|${27000 + slot}|test-results/slot-${slot}`);
    }
    const legado = spawnSync('flock', ['-n', join(runtime, 'ffcm-testes.lock'), 'true']);
    assert.equal(legado.status, 1, 'a vaga 1 conta na trava dos worktrees antigos');
    const terceiro = rodar(trava, ['testes', 'echo', 'rodou'], AMBIENTE_TESTES);
    assert.equal(terceiro.status, 75);
    assert.equal(terceiro.stdout, '');
    assert.match(terceiro.stderr, /as 2 vagas estão ocupadas/);
  } finally {
    await Promise.all(
      processos.map(async (processo) => {
        if (processo.exitCode !== null || processo.signalCode !== null) return;
        const terminou = once(processo, 'exit');
        processo.kill();
        await terminou;
      }),
    );
  }
  assert.equal(
    rodar(trava, ['testes', 'true'], { ...AMBIENTE_TESTES, FFCM_TESTES_MAX: '1' }).status,
    0,
  );
});

test('vaga livre de testes continua fechada sob pressão de CPU ou memória', () => {
  for (const [fonte, motivo] of [
    ['FFCM_PSI_CPU', /CPU pressionada/],
    ['FFCM_PSI', /memória pressionada/],
  ]) {
    const resultado = rodar(trava, ['testes', 'echo', 'rodou'], {
      ...AMBIENTE_TESTES,
      [fonte]: psiAlta,
    });
    assert.equal(resultado.status, 75);
    assert.equal(resultado.stdout, '');
    assert.match(resultado.stderr, motivo);
  }
});
