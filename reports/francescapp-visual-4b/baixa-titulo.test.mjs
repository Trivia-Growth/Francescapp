import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import { promisify } from 'node:util';
import { finalizarTemporario } from './baixa-titulo.mjs';

const executar = promisify(execFile);

test('grupo fictício ainda vivo preserva o PID, o temporário e a trava após saída com erro', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'ffcm-baixa-focal-'));
  const temporario = await mkdtemp(join(pasta, 'prova-'));
  const lock = join(pasta, 'vaga.lock');
  const arquivoPid = join(temporario, 'chromium.pid');
  const recibo = join(pasta, 'limpeza.json');
  const ficticio = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    detached: true,
    stdio: 'ignore',
  });
  const saiu = once(ficticio, 'exit');
  let guardiao;
  try {
    await once(ficticio, 'spawn');
    await writeFile(arquivoPid, String(ficticio.pid));
    const codigo = [
      'import { writeFile } from "node:fs/promises";',
      'import { join } from "node:path";',
      `import { confirmarBaixa, finalizarTemporario } from ${JSON.stringify(new URL('./baixa-titulo.mjs', import.meta.url).href)};`,
      'const [temporario, recibo, pid] = process.argv.slice(1);',
      'const limpeza = { temporario, chromiumLancamentoSolicitado: true, pidChromiumComPosseConfirmada: Number(pid) };',
      'try { await confirmarBaixa(join(temporario, "chromium.pid"), limpeza); }',
      'finally {',
      '  try { await finalizarTemporario(limpeza); }',
      '  finally { await writeFile(recibo, JSON.stringify(limpeza)); }',
      '}',
    ].join('\n');
    await assert.rejects(
      executar('sh', [
        '-c',
        'exec 8>>"$1"; flock -n 8 || exit 75; shift; exec "$@"',
        'teste-local',
        lock,
        process.execPath,
        '--input-type=module',
        '-e',
        codigo,
        temporario,
        recibo,
        String(ficticio.pid),
      ]),
      { code: 1, message: /temporário e posse do slot preservados/ },
    );
    const resultado = JSON.parse(await readFile(recibo, 'utf8'));
    guardiao = resultado.pidGuardiaoTrava;
    assert.equal(resultado.pidChromium, ficticio.pid);
    assert.equal(resultado.grupoChromiumBaixado, false);
    assert.equal(resultado.temporarioRemovido, false);
    assert.equal(resultado.temporarioPreservado, true);
    assert.equal(await readFile(arquivoPid, 'utf8'), String(ficticio.pid));
    assert.equal(spawnSync('flock', ['-n', lock, 'true']).status, 1);

    ficticio.kill();
    await saiu;
    for (let tentativa = 0; tentativa < 30; tentativa++) {
      if (spawnSync('flock', ['-n', lock, 'true']).status === 0) {
        guardiao = undefined;
        break;
      }
      await esperar(100);
    }
    assert.equal(guardiao, undefined, 'A trava deve voltar quando o grupo fictício desaparecer.');
    assert.ok((await stat(temporario)).isDirectory());
  } finally {
    if (ficticio.exitCode === null && ficticio.signalCode === null) {
      ficticio.kill();
      await saiu;
    }
    if (guardiao) process.kill(guardiao, 'SIGTERM');
    await rm(pasta, { recursive: true, force: true });
  }
});

test('preparação que não solicitou Chromium remove o temporário', async () => {
  const temporario = await mkdtemp(join(tmpdir(), 'ffcm-baixa-preparo-'));
  try {
    const limpeza = { temporario, chromiumLancamentoSolicitado: false };
    await finalizarTemporario(limpeza);
    assert.equal(limpeza.temporarioRemovido, true);
    await assert.rejects(stat(temporario), { code: 'ENOENT' });
  } finally {
    await rm(temporario, { recursive: true, force: true });
  }
});
