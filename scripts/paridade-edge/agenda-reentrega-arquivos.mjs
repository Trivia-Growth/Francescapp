import { createHash } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
} from 'node:fs';
import { join } from 'node:path';

export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const metadados = (info) => ({ modo: info.mode & 0o7777, uid: info.uid, gid: info.gid });

export function lerArquivoRegular(caminho) {
  const fd = openSync(caminho, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = fstatSync(fd);
    if (!info.isFile()) throw new Error('O insumo não é um arquivo regular.');
    return { bytes: readFileSync(fd), metadados: metadados(info) };
  } finally {
    closeSync(fd);
  }
}

export function inventariar(raiz, { excluir, permitirLink, capturar } = {}) {
  const entradas = [];
  function visitar(caminho) {
    if (caminho === excluir) return;
    const absoluto = join(raiz, caminho);
    const info = lstatSync(absoluto);
    if (info.isDirectory()) {
      entradas.push({ caminho, tipo: 'diretorio', ...metadados(info) });
      for (const nome of readdirSync(absoluto).sort()) visitar(join(caminho, nome));
    } else if (caminho !== '.' && info.isFile()) {
      const lido = lerArquivoRegular(absoluto);
      entradas.push({ caminho, tipo: 'arquivo', ...lido.metadados, sha256: digest(lido.bytes) });
      capturar?.(caminho, lido.bytes);
    } else if (caminho !== '.' && info.isSymbolicLink() && permitirLink?.(absoluto)) {
      entradas.push({ caminho, tipo: 'link', ...metadados(info), destino: readlinkSync(absoluto) });
    } else {
      throw new Error('O inventário contém caminho de tipo ou destino não autorizado.');
    }
  }
  visitar('.');
  return entradas;
}
