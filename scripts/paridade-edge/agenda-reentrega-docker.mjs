import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { conferirImagens, lerAtestacao } from './agenda-reentrega-insumos.mjs';

const comValor = new Set(
  `--add-host --attach --cap-add --cap-drop --cgroup-parent --cidfile --cpus
  --dns --dns-option --dns-search --entrypoint --env --env-file --expose --group-add
  --health-cmd --health-interval --health-retries --health-start-interval --health-start-period --health-timeout
  --hostname --ip --label --label-file --link --log-driver --log-opt --memory --memory-swap --mount
  --name --network --network-alias --platform --publish --restart --security-opt --shm-size --stop-signal
  --stop-timeout --tmpfs --ulimit --user --volume --volumes-from --workdir -a -e -h -l -m -p -u -v -w`.split(
    /\s+/,
  ),
);
const semValor = new Set(
  '--detach --init --interactive --no-healthcheck --publish-all --read-only --rm --tty -d -i -it -t'.split(
    ' ',
  ),
);
const idContainer = /^[a-f0-9]{64}$/;

export function prenderImagem(args, imagens, posse) {
  const inicio = args[0] === 'container' ? 2 : 1;
  assert.ok(['create', 'run'].includes(args[inicio - 1]));
  let posicao = inicio;
  const rotulos = [];
  let plataforma;
  for (; args[posicao]?.startsWith('-'); posicao++) {
    const argumento = args[posicao];
    if (argumento === '--') {
      posicao++;
      break;
    }
    const [opcao] = argumento.split('=');
    if (comValor.has(opcao)) {
      const valor = argumento.includes('=') ? argumento.slice(opcao.length + 1) : args[++posicao];
      if (opcao === '--platform') plataforma = valor;
      if (opcao === '--label' || opcao === '-l') rotulos.push(valor);
    } else assert.ok(semValor.has(argumento), 'opção de criação fora do contrato');
  }
  const ref = args[posicao];
  assert.ok(Object.hasOwn(imagens, ref), 'imagem sem digest aprovado');
  const imagem = imagens[ref];
  if (plataforma) assert.equal(plataforma, imagem.plataforma);
  const etiquetas = posse
    ? [`com.supabase.cli.project=${posse.projeto}`, `com.supabase.cli.workdir=${posse.workdir}`]
    : [];
  for (const etiqueta of etiquetas) {
    const prefixo = `${etiqueta.split('=')[0]}=`;
    assert.ok(
      rotulos
        .filter((rotulo) => rotulo?.startsWith(prefixo))
        .every((rotulo) => rotulo === etiqueta),
    );
  }
  const fimDasOpcoes = args[posicao - 1] === '--' ? posicao - 1 : posicao;
  return {
    ref,
    imagem,
    argv: [
      ...args.slice(0, inicio),
      '--pull=never',
      `--platform=${imagem.plataforma}`,
      ...args.slice(inicio, fimDasOpcoes),
      ...etiquetas.flatMap((etiqueta) => ['--label', etiqueta]),
      ...args.slice(fimDasOpcoes, posicao),
      imagem.id,
      ...args.slice(posicao + 1),
    ],
  };
}

export function rastrearPedido(recibo, operacao, executar, confirmar = () => ({})) {
  const id = randomUUID();
  const pendente = join(recibo, `docker-${id}.pendente`);
  writeFileSync(pendente, `${operacao}\n`, { flag: 'wx', mode: 0o600 });
  const resultado = executar();
  if (resultado.status === 0) {
    const evidencia = confirmar(resultado);
    writeFileSync(pendente, `${JSON.stringify({ operacao, status: 0, ...evidencia })}\n`);
    renameSync(pendente, join(recibo, `docker-${id}.concluido`));
  }
  return resultado.status ?? 1;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const env = process.env;
  try {
    const args = process.argv.slice(2);
    const operacao = ['container', 'volume', 'network'].includes(args[0]) ? args[1] : args[0];
    const fixos = ['--config', env.DOCKER_CONFIG, '--host', `unix://${env.FFCM_AGENDA_SOCKET}`];
    const recibo = env.FFCM_AGENDA_REENTREGA_RECIBO;
    if (args[0] === '--ids-criados') {
      for (const arquivo of readdirSync(recibo)) {
        if (!/^docker-[a-f0-9-]+\.concluido$/.test(arquivo)) continue;
        const { id } = JSON.parse(readFileSync(join(recibo, arquivo), 'utf8'));
        if (id === undefined) continue;
        assert.match(id, idContainer);
        console.log(id);
      }
    } else if (!['create', 'run'].includes(operacao) || ['volume', 'network'].includes(args[0])) {
      process.exitCode = rastrearPedido(
        recibo,
        operacao,
        () => spawnSync(env.FFCM_AGENDA_DOCKER, [...fixos, ...args], { stdio: 'inherit' }),
        () =>
          operacao === 'start' ? { iniciados: args.filter((arg) => idContainer.test(arg)) } : {},
      );
    } else {
      const { imagens } = lerAtestacao(env);
      assert.match(env.FFCM_PILHA_PROJETO, /^ffcmapp-[a-z0-9-]+-s3$/);
      assert.equal(env.FFCM_PILHA_DIR, join(env.TMPDIR, 'pilha'));
      const { ref, imagem, argv } = prenderImagem(args, imagens, {
        projeto: env.FFCM_PILHA_PROJETO,
        workdir: env.FFCM_PILHA_DIR,
      });
      conferirImagens({ [ref]: imagem }, (...args) => {
        const resultado = spawnSync(env.FFCM_AGENDA_DOCKER, [...fixos, ...args], {
          encoding: 'utf8',
          timeout: 8_000,
        });
        assert.equal(resultado.status, 0);
        return resultado.stdout;
      });
      appendFileSync(
        join(recibo, 'imagens-atestadas.jsonl'),
        `${JSON.stringify({ ref, ...imagem, operacao: argv.slice(0, argv.indexOf('--pull=never')) })}\n`,
        { mode: 0o600 },
      );
      const retornaId = operacao === 'create' || argv.includes('--detach') || argv.includes('-d');
      process.exitCode = rastrearPedido(
        recibo,
        operacao,
        () => {
          const resultado = spawnSync(env.FFCM_AGENDA_DOCKER, [...fixos, ...argv], {
            stdio: retornaId ? ['inherit', 'pipe', 'inherit'] : 'inherit',
            encoding: 'utf8',
          });
          if (retornaId && resultado.stdout) process.stdout.write(resultado.stdout);
          return resultado;
        },
        (resultado) => {
          const id = retornaId ? resultado.stdout.trim() : undefined;
          if (retornaId) assert.match(id, idContainer);
          return { imagem: imagem.id, id };
        },
      );
    }
  } catch {
    console.error('agenda: criação Docker sem imagem local atestada recusada');
    process.exitCode = 77;
  }
}
