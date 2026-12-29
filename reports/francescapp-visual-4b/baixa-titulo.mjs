import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, rm, stat } from 'node:fs/promises';
import { setTimeout as esperar } from 'node:timers/promises';

export async function pidDoNavegador(arquivoPid) {
  const pid = Number(await readFile(arquivoPid, 'utf8'));
  assert.ok(Number.isSafeInteger(pid) && pid > 1, 'PID do Chromium ausente ou inválido.');
  return pid;
}

function grupoExiste(pid) {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (erro) {
    if (erro.code === 'ESRCH') return false;
    throw erro;
  }
}

export async function confirmarBaixa(arquivoPid, limpeza) {
  if (!limpeza.chromiumLancamentoSolicitado) return;
  const pid = await pidDoNavegador(arquivoPid);
  limpeza.pidChromium = pid;
  assert.equal(
    limpeza.pidChromiumComPosseConfirmada,
    pid,
    'Posse do grupo Chromium indeterminada.',
  );
  for (let tentativa = 0; tentativa < 20 && grupoExiste(pid); tentativa++) await esperar(100);
  limpeza.grupoChromiumBaixado = !grupoExiste(pid);
  assert.ok(
    limpeza.grupoChromiumBaixado,
    'Grupo próprio ainda existe após o encerramento pelo Playwright.',
  );
}

// O guardião herda o mesmo arquivo aberto e mantém o flock depois que o runner sai.
// Com posse indeterminada, só uma intervenção explícita pode devolver a vaga.
async function preservarTrava(pid) {
  const codigo = [
    'const pid = Number(process.argv[1]);',
    'setInterval(() => {',
    '  if (!pid) return;',
    '  try { process.kill(-pid, 0); }',
    '  catch (erro) { if (erro.code === "ESRCH") process.exit(0); }',
    '}, 250);',
  ].join('\n');
  const guardiao = spawn(process.execPath, ['-e', codigo, String(pid ?? 0)], {
    detached: true,
    stdio: ['ignore', 'ignore', 'ignore', 8],
  });
  await once(guardiao, 'spawn');
  guardiao.unref();
  return guardiao.pid;
}

export async function finalizarTemporario(limpeza) {
  if (limpeza.chromiumLancamentoSolicitado && limpeza.grupoChromiumBaixado !== true) {
    limpeza.temporarioRemovido = false;
    limpeza.temporarioPreservado = true;
    try {
      limpeza.pidGuardiaoTrava = await preservarTrava(limpeza.pidChromiumComPosseConfirmada);
    } catch (erro) {
      limpeza.erroGuardiaoTrava = erro.message;
      throw new Error('Temporário preservado; não foi possível manter a posse do slot.', {
        cause: erro,
      });
    }
    throw new Error('Baixa do Chromium não confirmada; temporário e posse do slot preservados.');
  }
  await rm(limpeza.temporario, { recursive: true });
  limpeza.temporarioRemovido = await stat(limpeza.temporario).then(
    () => false,
    (erro) => {
      if (erro.code !== 'ENOENT') throw erro;
      return true;
    },
  );
  assert.ok(limpeza.temporarioRemovido);
}
