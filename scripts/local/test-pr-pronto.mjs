// O pr-pronto é a porta da ativação: sem selo do HEAD, publicado no remoto, não chama o gh.
// Repositório git temporário com remoto local e um `gh` falso que só registra a chamada.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const prPronto = fileURLToPath(new URL('../pr-pronto.sh', import.meta.url));
const base = mkdtempSync(join(tmpdir(), 'ffcm-pr-pronto-'));
after(() => rmSync(base, { recursive: true, force: true }));

const bin = join(base, 'bin');
const chamadas = join(base, 'gh-chamadas');
mkdirSync(bin);
writeFileSync(join(bin, 'gh'), `#!/bin/sh\necho "$*" >>"${chamadas}"\n`);
chmodSync(join(bin, 'gh'), 0o755);

const repo = join(base, 'repo');
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
execFileSync('git', ['init', '-q', '--bare', join(base, 'remoto.git')]);
execFileSync('git', ['init', '-q', '-b', 'claude/x', repo]);
git('config', 'user.email', 'teste@exemplo.invalid');
git('config', 'user.name', 'Teste');
writeFileSync(join(repo, 'a.txt'), '1\n');
git('add', '.');
git('commit', '-q', '-m', 'um');
git('remote', 'add', 'origin', join(base, 'remoto.git'));
git('push', '-q', '-u', 'origin', 'claude/x');
const selo = join(repo, git('rev-parse', '--git-path', 'ffcm-selo'));

function ativar() {
  const resultado = spawnSync(prPronto, ['123'], {
    cwd: repo,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    encoding: 'utf8',
  });
  let gh = '';
  try {
    gh = readFileSync(chamadas, 'utf8');
    rmSync(chamadas);
  } catch {}
  return { ...resultado, gh };
}

test('contraprova: sem selo, recusa e não chama o gh', () => {
  const { status, stderr, gh } = ativar();
  assert.equal(status, 1);
  assert.match(stderr, /sem selo; rode pnpm run verificar:pr/);
  assert.equal(gh, '');
});

test('selo de outro commit é recusado', () => {
  writeFileSync(selo, '0000000000000000000000000000000000000000\n');
  const { status, stderr, gh } = ativar();
  assert.equal(status, 1);
  assert.match(stderr, /o selo é de 000000000000, não do HEAD/);
  assert.equal(gh, '');
});

test('alteração não commitada é recusada mesmo com selo do HEAD', () => {
  writeFileSync(selo, `${git('rev-parse', 'HEAD')}\n`);
  writeFileSync(join(repo, 'a.txt'), '2\n');
  const { status, stderr } = ativar();
  assert.equal(status, 1);
  assert.match(stderr, /alterações não commitadas/);
  git('checkout', '-q', '--', 'a.txt');
});

test('HEAD não publicado é recusado', () => {
  writeFileSync(join(repo, 'b.txt'), '1\n');
  git('add', '.');
  git('commit', '-q', '-m', 'dois');
  writeFileSync(selo, `${git('rev-parse', 'HEAD')}\n`);
  const { status, stderr, gh } = ativar();
  assert.equal(status, 1);
  assert.match(stderr, /o HEAD não é o que está no remoto/);
  assert.equal(gh, '');
});

test('com selo do HEAD publicado, chama gh pr ready com os argumentos', () => {
  git('push', '-q');
  const { status, gh } = ativar();
  assert.equal(status, 0);
  assert.equal(gh, 'pr ready 123\n');
});
