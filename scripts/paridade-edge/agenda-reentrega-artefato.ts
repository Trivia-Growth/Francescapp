import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const candidato = 'b616c64cffa241000b71075279ca44674a5eb080';
export const arvore = '56c11ec55ffe6fcb5a4ffdc0f4927808a0ac468d';
export const entradas = [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'config',
  'packages',
  'netlify/functions',
  'supabase/functions',
] as const;
export const sha256 = (dados: Buffer | string) => createHash('sha256').update(dados).digest('hex');
const arquivo = 'agenda-google.tar';

export function comando(executavel: string, args: string[], input?: string): string {
  return execFileSync(executavel, args, {
    input,
    encoding: 'utf8',
    timeout: 120_000,
    stdio: ['pipe', 'pipe', 'ignore'],
  }).trim();
}

export function conferirBytes(pacote: Buffer, digest: string) {
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.equal(sha256(pacote), digest, 'digest do artefato divergiu');
}

export function fixarArtefato(recibo: string) {
  assert.equal(comando('git', ['rev-parse', `${candidato}^{tree}`]), arvore);
  const manifesto = readFileSync(join(recibo, `${arquivo}.sha256`), 'utf8').trim();
  const digest = manifesto.match(/^([a-f0-9]{64}) {2}agenda-google\.tar$/)?.[1];
  assert.ok(digest, 'manifesto do TAR inválido');
  const original = execFileSync('git', ['archive', '--format=tar', candidato, '--', ...entradas], {
    maxBuffer: 20 * 1024 * 1024,
    timeout: 20_000,
  });
  conferirBytes(original, digest);
  conferirBytes(readFileSync(join(recibo, arquivo)), digest);

  const blobs = new Map(
    comando('git', ['ls-tree', '-rz', candidato, '--', ...entradas])
      .split('\0')
      .filter(Boolean)
      .map((linha) => {
        const entrada = linha.match(/^100(644|755) blob ([a-f0-9]{40})\t([^\n]+)$/);
        const [, , hash, nome] = entrada ?? [];
        assert.ok(hash && nome, 'entrada fora do manifesto de arquivos regulares');
        return [nome, hash] as const;
      }),
  );
  assert.ok(blobs.has('supabase/functions/agenda-google/index.ts'));
  return { digest, blobs, caminho: join(recibo, arquivo) };
}

export function conferirExtracao(raiz: string, blobs: ReadonlyMap<string, string>) {
  const arquivos = readdirSync(raiz, { recursive: true, encoding: 'utf8' }).filter(
    (nome) => !lstatSync(join(raiz, nome)).isDirectory(),
  );
  assert.equal(arquivos.length, blobs.size, 'inventário da extração divergiu');
  for (const nome of arquivos) {
    const path = join(raiz, nome);
    const stat = lstatSync(path);
    assert.ok(stat.isFile() && stat.nlink === 1 && blobs.has(nome), 'entrada extraída inesperada');
    const bytes = readFileSync(path);
    const blob = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    assert.equal(blob, blobs.get(nome), `blob extraído divergente: ${nome}`);
  }
}
