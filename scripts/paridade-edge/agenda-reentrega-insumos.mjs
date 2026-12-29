import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, lstatSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { digest, inventariar, lerArquivoRegular } from './agenda-reentrega-arquivos.mjs';
import { excluirConfiguracaoLocal, inventariarDependencias } from './agenda-reentrega-fontes.mjs';

const hex = /^[0-9a-f]{64}$/;
// Catálogo do CLI 3.4.0 com PostgreSQL 17, serviços do slot 3 e banco fresco.
// Realtime e Storage entram pelos jobs de schema mesmo excluídos como serviços.
export const referenciasDaPilha = [
  'postgres:17.12.0.002',
  'kong:2.8.1',
  'supavisor:2.10.1',
  'gotrue:v2.198.0',
  'postgrest:v16.6',
  'realtime:v2.177.1',
  'storage-api:v1.98.8',
].map((ref) => `public.ecr.aws/supabase/${ref}`);

export function conferirCatalogo(imagens) {
  assert.deepEqual(
    Object.keys(imagens).sort(),
    [...referenciasDaPilha].sort(),
    'catálogo de imagens divergente',
  );
}

const binarios = (env) => ({
  busybox: '/bin/busybox',
  node: env.FFCM_AGENDA_NODE,
  docker: env.FFCM_AGENDA_DOCKER,
  supabase: env.FFCM_AGENDA_SUPABASE,
  ...(env.FFCM_AGENDA_PERFIL?.startsWith('bootstrap-')
    ? {}
    : {
        deno: env.FFCM_AGENDA_DENO,
        strace: '/usr/bin/strace',
      }),
});

export function conferirPerfil(plano, perfil = 'reentrega-isolada') {
  assert.ok(['reentrega-isolada', 'bootstrap-local', 'bootstrap-isolado'].includes(perfil));
  assert.equal(plano.perfil ?? 'reentrega-isolada', perfil);
  if (perfil === 'bootstrap-local') assert.equal(plano.vm, undefined);
  else {
    assert.match(plano.vm?.machineId, /^[a-f0-9]{32}$/);
    assert.equal(plano.vm.isolamento, 'hipervisor-sem-nic');
  }
}

export function lerAtestacao(env) {
  const arquivo = join(env.FFCM_AGENDA_REENTREGA_RECIBO, 'atestacao.json');
  const { bytes, metadados } = lerArquivoRegular(arquivo);
  assert.equal(metadados.modo, 0o600);
  assert.equal(metadados.uid, process.getuid());
  assert.equal(digest(bytes), env.FFCM_AGENDA_MANIFESTO_SHA, 'manifesto operacional divergente');
  const plano = JSON.parse(bytes);
  conferirPerfil(plano, env.FFCM_AGENDA_PERFIL);
  const reentrega = (plano.perfil ?? 'reentrega-isolada') === 'reentrega-isolada';
  for (const campo of ['sha', 'arvore']) assert.match(plano[campo], /^[0-9a-f]{40}$/);
  for (const campo of ['lockNode', 'dependenciasNode', ...(reentrega ? ['tar', 'cacheDeno'] : [])])
    assert.match(plano[campo], hex);
  for (const campo of Object.keys(binarios(env))) assert.match(plano.binarios[campo], hex);
  conferirCatalogo(plano.imagens);
  const imagens = Object.entries(plano.imagens);
  for (const [ref, imagem] of imagens) {
    assert.match(ref, /^[a-zA-Z0-9][a-zA-Z0-9_.:/@-]*$/);
    assert.match(imagem.id, /^sha256:[a-f0-9]{64}$/);
    assert.match(imagem.plataforma, /^linux\/(amd64|arm64)$/);
  }
  return plano;
}

const dados = (arquivo) => lerArquivoRegular(arquivo).bytes;
const hashCache = (raiz) => digest(JSON.stringify(inventariar(raiz)));
export function conferirCache(raiz, esperado) {
  assert.equal(hashCache(raiz), esperado, 'cache Deno divergente');
}

export function conferirImagens(imagens, executar) {
  for (const [ref, imagem] of Object.entries(imagens)) {
    assert.equal(
      executar('image', 'inspect', '--format', '{{.Id}} {{.Os}}/{{.Architecture}}', ref).trim(),
      `${imagem.id} ${imagem.plataforma}`,
      'imagem ausente ou divergente',
    );
  }
}

export function prepararCache(origem, destino, esperado) {
  conferirCache(origem, esperado);
  assert.equal(lstatSync(destino, { throwIfNoEntry: false }), undefined);
  cpSync(origem, destino, { recursive: true, force: false, errorOnExist: true });
  conferirCache(destino, esperado);
}

function executar(bin, args) {
  return execFileSync(bin, args, {
    encoding: 'utf8',
    timeout: 20_000,
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const env = process.env;
  const recibo = env.FFCM_AGENDA_REENTREGA_RECIBO;
  const modo = process.argv[2];
  try {
    if (modo === 'inventariar-cache') {
      console.log(hashCache(join(recibo, 'cache-deno-origem')));
    } else if (modo === 'inventariar-node') {
      console.log(inventariarDependencias(process.cwd()).sha256);
    } else {
      const plano = lerAtestacao(env);
      if (modo === 'cache-runtime') {
        const fase = process.argv[3];
        assert.ok(fase === 'A' || fase === 'B');
        const destino = join(env.TMPDIR, `cache-deno-${fase}`);
        prepararCache(join(recibo, 'cache-deno-origem'), destino, plano.cacheDeno);
        console.log(destino);
        process.exit(0);
      }
      const git = (...args) => executar('/usr/bin/git', args);
      assert.equal(git('rev-parse', 'HEAD'), plano.sha);
      assert.equal(git('rev-parse', 'HEAD^{tree}'), plano.arvore);
      assert.equal(git('status', '--porcelain'), '');
      for (const [nome, caminho] of Object.entries(binarios(env))) {
        assert.equal(
          digest(dados(realpathSync(caminho))),
          plano.binarios[nome],
          `${nome} divergente`,
        );
      }
      assert.equal(process.version, 'v22.23.5');
      const reentrega = (plano.perfil ?? 'reentrega-isolada') === 'reentrega-isolada';
      if (reentrega) assert.equal(executar(env.FFCM_AGENDA_DENO, ['-V']), 'deno 2.9.8');
      assert.equal(executar(env.FFCM_AGENDA_SUPABASE, ['--version']), '3.4.0');
      if (modo === 'admitir') {
        excluirConfiguracaoLocal(process.cwd());
        assert.equal(digest(dados('pnpm-lock.yaml')), plano.lockNode);
        assert.equal(inventariarDependencias(process.cwd()).sha256, plano.dependenciasNode);
        if (reentrega) {
          assert.equal(digest(dados(join(recibo, 'agenda-google.tar'))), plano.tar);
          conferirCache(join(recibo, 'cache-deno-origem'), plano.cacheDeno);
        }
        conferirImagens(plano.imagens, (...args) => executar(join(recibo, 'bin/docker'), args));
      } else assert.equal(modo, 'retomar-baixa');
    }
  } catch {
    console.error('agenda: atestação de insumos recusada');
    process.exitCode = 77;
  }
}
