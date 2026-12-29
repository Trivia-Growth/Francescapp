import assert from 'node:assert/strict';
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { setTimeout as pausa } from 'node:timers/promises';
import { comando, sha256 } from './agenda-reentrega-artefato.ts';

export const edge = 'http://127.0.0.1:55466';
const entrypoint = 'supabase/functions/agenda-google/index.ts';

export async function aguardar(predicado: () => boolean, mensagem: string, ms = 10_000) {
  const limite = performance.now() + ms;
  do {
    if (predicado()) return;
    await pausa(100);
  } while (performance.now() < limite);
  throw new Error(mensagem);
}

export function ouvintesEdge() {
  return comando('ss', ['-Hltnp', 'sport = :55466']);
}

export function conferirIntervalo(erro: unknown): boolean {
  return erro instanceof Error && 'code' in erro && erro.code === 'ECONNREFUSED';
}

function identidade(pid: number) {
  const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
  const campos = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  return { pid, ppid: Number(campos[1]), grupo: Number(campos[2]), inicio: campos[19] };
}

export function supervisionarEdge() {
  let atual: ChildProcess | undefined;
  let processo: ReturnType<typeof identidade> | undefined;
  let terminou = false;

  async function parar() {
    if (!atual || !atual.pid || terminou) return;
    const filho = identidade(atual.pid);
    assert.equal(filho.ppid, process.pid, 'processo fora da supervisão');
    if (processo) assert.deepEqual(filho, processo, 'identidade do processo mudou');
    assert.ok(atual.kill('SIGTERM'), 'TERM não entregue ao filho');
    await aguardar(() => terminou, 'Deno não encerrou após TERM');
    assert.equal(ouvintesEdge(), '', 'listener persistiu após o filho encerrar');
  }

  async function iniciar(raiz: string, deno: string, ambiente: NodeJS.ProcessEnv, trace: string) {
    assert.ok(!atual || terminou, 'processo anterior ainda ativo');
    assert.equal(ouvintesEdge(), '', 'porta da Edge ocupada');
    processo = undefined;
    terminou = false;
    const args = [
      'run',
      '--cached-only',
      '--frozen',
      '--no-prompt',
      '--config=supabase/functions/deno.json',
      '--lock=supabase/functions/deno.lock',
      '--allow-net=127.0.0.1:55461,127.0.0.1:55465,127.0.0.1:55466,127.0.0.1:55468',
      '--allow-env',
      '--allow-read',
      entrypoint,
      '--porta-local',
      '55466',
    ];
    // -D mantém o tracee como filho direto do supervisor. Só o PID do Deno recebe TERM.
    atual = spawn(
      '/usr/bin/strace',
      ['-D', '-f', '-e', 'trace=connect', '-o', trace, deno, ...args],
      {
        cwd: raiz,
        env: ambiente,
        stdio: 'ignore',
      },
    );
    atual.once('error', () => {
      terminou = true;
    });
    atual.once('exit', () => {
      terminou = true;
    });
    const pid = atual.pid;
    assert.ok(pid, 'falha ao iniciar o filho da Edge');
    await aguardar(() => {
      assert.ok(!terminou, 'Edge terminou antes da prontidão');
      const socket = ouvintesEdge();
      if (!socket) return false;
      assert.equal(socket.split('\n').length, 1, 'mais de um listener da Edge');
      assert.ok(
        socket.includes('127.0.0.1:55466') && socket.includes(`pid=${pid},`),
        'listener sem posse',
      );
      return true;
    }, 'Edge não ficou pronta');
    processo = identidade(pid);
    assert.equal(processo.ppid, process.pid);
    assert.equal(processo.grupo, identidade(process.pid).grupo);
    assert.equal(realpathSync(`/proc/${pid}/exe`), deno);
    assert.equal(realpathSync(`/proc/${pid}/cwd`), raiz);
    assert.deepEqual(readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').slice(0, -1), [
      deno,
      ...args,
    ]);
    return { ...processo, raiz, entrypoint, denoSha256: sha256(readFileSync(deno)) };
  }

  return { iniciar, parar };
}

export function caminhoDeno() {
  const binario = process.env.FFCM_AGENDA_DENO;
  assert.ok(binario);
  assert.ok(binario.startsWith('/'));
  const deno = realpathSync(binario);
  assert.equal(comando(deno, ['-V']), 'deno 2.9.8');
  assert.equal(spawnSync('/usr/bin/strace', ['-V'], { stdio: 'ignore', timeout: 3_000 }).status, 0);
  return deno;
}
