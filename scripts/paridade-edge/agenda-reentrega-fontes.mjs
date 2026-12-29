import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { digest, inventariar } from './agenda-reentrega-arquivos.mjs';

export function arquivosGit(raiz) {
  const arvore = execFileSync(
    '/usr/bin/git',
    ['--no-replace-objects', '-C', raiz, 'ls-tree', '-rz', 'HEAD'],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  );
  const fontes = new Map();
  for (const linha of arvore.split('\0').filter(Boolean)) {
    const m = /^100(?:644|755) blob ([a-f0-9]{40})\t(.+)$/s.exec(linha);
    if (m) fontes.set(m[2], m[1]);
  }
  return fontes;
}

function contem(raiz, destino) {
  const rel = relative(raiz, destino);
  return rel !== '..' && !rel.startsWith('../') && resolve(raiz, rel) === destino;
}

export function inventariarDependencias(raiz, fontes = arquivosGit(raiz)) {
  const pacotes = [
    ...new Set([
      '.',
      ...[...fontes.keys()]
        .filter((arquivo) => arquivo.endsWith('/package.json'))
        .map((arquivo) => dirname(arquivo)),
    ]),
  ];
  const pastas = pacotes
    .map((pasta) => join(raiz, pasta, 'node_modules'))
    .filter((pasta) => lstatSync(pasta, { throwIfNoEntry: false }))
    .sort();
  if (!pastas.includes(join(raiz, 'node_modules'))) throw new Error('node_modules local ausente.');
  const arquivos = new Map();
  const arvores = pastas.map((pasta) => {
    const entradas = inventariar(pasta, {
      permitirLink(caminho) {
        const destino = realpathSync(caminho);
        return (
          pastas.some((diretorio) => contem(diretorio, destino)) ||
          (contem(raiz, destino) &&
            (fontes.has(relative(raiz, destino)) ||
              [...fontes.keys()].some((arquivo) =>
                arquivo.startsWith(`${relative(raiz, destino)}/`),
              )))
        );
      },
    });
    for (const { caminho, tipo, ...info } of entradas) {
      if (tipo === 'arquivo') arquivos.set(join(pasta, caminho), info);
    }
    return [relative(raiz, pasta), entradas];
  });
  return { sha256: digest(JSON.stringify(arvores)), arquivos };
}

export function excluirConfiguracaoLocal(raiz) {
  for (const pasta of [raiz, join(raiz, 'web')]) {
    for (const nome of [
      '.env',
      '.env.local',
      '.env.production',
      '.env.production.local',
      '.corepack.env',
    ]) {
      if (lstatSync(join(pasta, nome), { throwIfNoEntry: false })) {
        throw new Error('Arquivo .env local fora da configuração atestada.');
      }
    }
  }
}
