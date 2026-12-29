// Mesmo padrão da ponte profissional: o Node recebe os bytes que foram conferidos.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest, lerArquivoRegular } from './agenda-reentrega-arquivos.mjs';
import { arquivosGit, inventariarDependencias } from './agenda-reentrega-fontes.mjs';
import { lerAtestacao } from './agenda-reentrega-insumos.mjs';

const raiz = process.cwd();
const fontes = arquivosGit(raiz);
const dependencias = inventariarDependencias(raiz, fontes);
assert.equal(dependencias.sha256, lerAtestacao(process.env).dependenciasNode);

registerHooks({
  resolve(specifier, contexto, integrar) {
    const resolvido = integrar(specifier, contexto);
    if (resolvido.url.startsWith('node:')) return resolvido;
    assert.ok(resolvido.url.startsWith('file:'), 'módulo externo recusado');
    const caminho = fileURLToPath(resolvido.url);
    assert.ok(
      fontes.has(relative(raiz, caminho)) || dependencias.arquivos.has(caminho),
      'módulo fora dos insumos',
    );
    return resolvido;
  },
  load(url, contexto, carregar) {
    if (!url.startsWith('file:')) return carregar(url, contexto);
    const caminho = fileURLToPath(url);
    const { bytes, metadados } = lerArquivoRegular(caminho);
    const blob = fontes.get(relative(raiz, caminho));
    if (blob) {
      assert.equal(
        createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),
        blob,
      );
    } else {
      assert.deepEqual({ ...metadados, sha256: digest(bytes) }, dependencias.arquivos.get(caminho));
      assert.ok(!['.node', '.wasm'].includes(extname(caminho)));
    }
    return { ...carregar(url, contexto), source: bytes };
  },
});
