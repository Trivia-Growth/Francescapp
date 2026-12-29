import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { conferirImagens, lerAtestacao } from './agenda-reentrega-insumos.mjs';
import {
  agoraNanos,
  conciliarPedidos,
  idLongo,
  lerEventos,
  rastrearPedido,
  recursosCriados,
  rotuloPedido,
  rotuloProjeto,
  rotuloWorkdir,
} from './agenda-reentrega-pedidos.mjs';

const comValor = new Set(
  `--add-host --attach --cap-add --cap-drop --cgroup-parent --cpus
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

export function prenderImagem(args, imagens, posse) {
  const fixados = [...args];
  const inicio = args[0] === 'container' ? 2 : 1;
  assert.ok(['create', 'run'].includes(args[inicio - 1]));
  let posicao = inicio;
  const rotulos = [];
  let plataforma;
  let destacado = false;
  let autoRemove = false;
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
      if (posse?.loopback && (opcao === '-p' || opcao === '--publish')) {
        const porta = /^(?:127\.0\.0\.1:)?(55461|55462|55465):([0-9]{1,5})(?:\/tcp)?$/.exec(valor);
        assert.ok(porta, 'publicação fora do loopback do bootstrap');
        const endereco = `127.0.0.1:${porta[1]}:${porta[2]}`;
        fixados[posicao] = argumento.includes('=') ? `${opcao}=${endereco}` : endereco;
      }
      if (posse?.loopback && opcao === '--network')
        assert.ok(valor !== 'host' && !valor.startsWith('container:'), 'rede fora do clone');
    } else {
      assert.ok(semValor.has(argumento), 'opção de criação fora do contrato');
      if (posse?.loopback) assert.notEqual(opcao, '--publish-all', 'publicação não determinada');
      if (opcao === '--detach' || opcao === '-d') destacado = true;
      if (opcao === '--rm') autoRemove = true;
    }
  }
  const ref = args[posicao];
  assert.ok(Object.hasOwn(imagens, ref), 'imagem sem digest aprovado');
  const imagem = imagens[ref];
  if (plataforma) assert.equal(plataforma, imagem.plataforma);
  const etiquetas = posse
    ? [`${rotuloProjeto}=${posse.projeto}`, `${rotuloWorkdir}=${posse.workdir}`]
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
  assert.ok(rotulos.every((rotulo) => !rotulo?.startsWith(`${rotuloPedido}=`)));
  return {
    ref,
    imagem,
    destacado,
    autoRemove,
    argv: [
      ...args.slice(0, inicio),
      '--pull=never',
      `--platform=${imagem.plataforma}`,
      ...fixados.slice(inicio, fimDasOpcoes),
      ...etiquetas.flatMap((etiqueta) => ['--label', etiqueta]),
      ...args.slice(fimDasOpcoes, posicao),
      imagem.id,
      ...args.slice(posicao + 1),
    ],
  };
}

function inspecao(tipo, campo) {
  const rotulos = tipo === 'container' ? '.Config.Labels' : '.Labels';
  return `{{index ${rotulos} "${campo}"}}`;
}

const opcoesAlvo = {
  exec: {
    comValor: ['--user', '-u', '--env', '-e', '--workdir', '-w'],
    semValor: ['--interactive', '-i', '--tty', '-t', '-it'],
  },
  cp: { comValor: [], semValor: ['--archive', '-a', '--follow-link', '-L', '--quiet', '-q'] },
  start: { comValor: [], semValor: [] },
  stop: { comValor: ['--time', '-t', '--signal', '-s'], semValor: [] },
  rm: { comValor: [], semValor: ['--force', '-f'] },
};

export function fixarAlvo(args, tipo, operacao, posse, consultar) {
  let i = args[0] === tipo ? 2 : 1;
  const { comValor, semValor } = opcoesAlvo[operacao];
  for (; args[i]?.startsWith('-') && args[i] !== '-'; i++) {
    const [opcao] = args[i].split('=');
    if (comValor.includes(opcao)) {
      if (!args[i].includes('=')) assert.ok(args[++i]);
    } else assert.ok(semValor.includes(opcao), 'opção de alvo Docker fora do contrato');
  }
  const argv = [...args];
  let caminho = '';
  if (operacao === 'cp') {
    assert.equal(args.length, i + 2);
    // O recorte copia o bootstrap para o contêiner. A leitura em sentido inverso tem outro ciclo.
    assert.ok(!args[i].includes(':') && args[i + 1].includes(':'));
    i++;
    caminho = args[i].slice(args[i].indexOf(':'));
  } else if (operacao !== 'exec') {
    assert.equal(args.length, i + 1);
  }
  const referencia = caminho ? args[i].slice(0, -caminho.length) : args[i];
  assert.match(referencia, /^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/);
  const campoId = tipo === 'volume' ? '{{.Name}}' : '{{.Id}}';
  const campos = [campoId, inspecao(tipo, rotuloProjeto)];
  if (tipo === 'container') campos.push(inspecao(tipo, rotuloWorkdir));
  const [alvo, projeto, workdir] = consultar(
    tipo,
    'inspect',
    '--format',
    campos.join('|'),
    referencia,
  ).split('|');
  assert.match(alvo, tipo === 'volume' ? /^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/ : idLongo);
  assert.equal(projeto, posse.projeto);
  if (tipo === 'container') assert.equal(workdir, posse.workdir);
  argv[i] = `${alvo}${caminho}`;
  return { alvo, argv };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const env = process.env;
  try {
    const args = process.argv.slice(2);
    const tipo = ['volume', 'network'].includes(args[0]) ? args[0] : 'container';
    const operacao = args[0] === tipo ? args[1] : args[0];
    const fixos = ['--config', env.DOCKER_CONFIG, '--host', `unix://${env.FFCM_AGENDA_SOCKET}`];
    const recibo = env.FFCM_AGENDA_REENTREGA_RECIBO;
    const consultar = (...arg) => {
      const resultado = spawnSync(env.FFCM_AGENDA_DOCKER, [...fixos, ...arg], {
        encoding: 'utf8',
        timeout: 8_000,
        killSignal: 'SIGKILL',
      });
      assert.equal(resultado.status, 0);
      return resultado.stdout.trim();
    };
    const executar = (argv, capturar, pedido) => {
      const gate = fileURLToPath(new URL('./agenda-reentrega-cliente.sh', import.meta.url));
      const cliente = [
        '/bin/bash',
        gate,
        recibo,
        pedido,
        env.FFCM_AGENDA_DOCKER,
        ...fixos,
        ...argv,
      ];
      const [bin, ...arg] =
        env.FFCM_AGENDA_BAIXA === '1'
          ? ['/usr/bin/timeout', '--kill-after=2s', '20s', ...cliente]
          : cliente;
      const resultado = spawnSync(bin, arg, {
        stdio: ['inherit', capturar ? 'pipe' : 'inherit', 'pipe'],
        encoding: 'utf8',
      });
      if (resultado.stdout) process.stdout.write(resultado.stdout);
      if (resultado.stderr) process.stderr.write(resultado.stderr);
      return resultado;
    };
    const posse = { projeto: env.FFCM_PILHA_PROJETO, workdir: env.FFCM_PILHA_DIR };
    const descricao = { ...posse, tipo, operacao };
    if (args[0] === '--recursos-criados') {
      for (const linha of recursosCriados(recibo)) console.log(linha);
    } else if (args[0] === '--conciliar') {
      const [projeto, workdir, arquivoInventario] = args.slice(1);
      const nanos = (valor) => valor.replace(/(\d{9})$/, '.$1');
      const resultado = conciliarPedidos(recibo, {
        projeto,
        workdir,
        inventario: readFileSync(arquivoInventario, 'utf8').trim().split('\n'),
        eventos: ({ inicio, tipo }) =>
          lerEventos(
            consultar(
              'events',
              '--since',
              nanos(inicio),
              '--until',
              nanos(agoraNanos()),
              '--filter',
              'scope=local',
              '--filter',
              `type=${tipo}`,
              '--format',
              '{{.TimeNano}}{{printf "\\t"}}{{json .}}',
            ),
          ),
        conferirRotulo: (tipo, id, pedido) =>
          consultar(tipo, 'inspect', '--format', inspecao(tipo, rotuloPedido), id) === pedido,
      });
      process.exitCode = resultado ? 0 : 75;
    } else if (operacao === 'create' && tipo !== 'container') {
      assert.match(posse.projeto, /^ffcmapp-[a-z0-9-]+-s3$/);
      const alvo =
        tipo === 'network' ? `supabase_network_${posse.projeto}` : `supabase_db_${posse.projeto}`;
      assert.equal(args.at(-1), alvo);
      assert.ok(args.every((arg) => !arg.includes(`${rotuloPedido}=`)));
      process.exitCode = rastrearPedido(
        recibo,
        { ...descricao, alvo },
        (pedido) =>
          executar(
            [...args.slice(0, 2), '--label', `${rotuloPedido}=${pedido}`, ...args.slice(2)],
            true,
            pedido,
          ),
        {
          confirmar: ({ stdout }) => {
            const criado = stdout.trim();
            if (tipo === 'network') assert.match(criado, idLongo);
            else assert.equal(criado, alvo);
            return { criado };
          },
        },
      );
    } else if (!['create', 'run'].includes(operacao)) {
      const { alvo, argv } = fixarAlvo(args, tipo, operacao, posse, consultar);
      process.exitCode = rastrearPedido(recibo, { ...descricao, alvo }, (pedido) =>
        executar(argv, false, pedido),
      );
    } else {
      const { imagens } = lerAtestacao(env);
      assert.match(env.FFCM_PILHA_PROJETO, /^ffcmapp-[a-z0-9-]+-s3$/);
      assert.equal(env.FFCM_PILHA_DIR, join(env.TMPDIR, 'pilha'));
      const { ref, imagem, argv, destacado, autoRemove } = prenderImagem(args, imagens, {
        ...posse,
        loopback: env.FFCM_AGENDA_PERFIL?.startsWith('bootstrap-'),
      });
      conferirImagens({ [ref]: imagem }, consultar);
      appendFileSync(
        join(recibo, 'imagens-atestadas.jsonl'),
        `${JSON.stringify({ ref, ...imagem, operacao: argv.slice(0, argv.indexOf('--pull=never')) })}\n`,
        { mode: 0o600 },
      );
      const retornaId = operacao === 'create' || destacado;
      const inicio = argv.indexOf('--pull=never');
      process.exitCode = rastrearPedido(
        recibo,
        { ...descricao, imagem: imagem.id, destacado, autoRemove },
        (pedido) => {
          const cidfile = join(recibo, `docker-${pedido}.cid`);
          const opcoes = ['--label', `${rotuloPedido}=${pedido}`, '--cidfile', cidfile];
          const resultado = executar(
            [...argv.slice(0, inicio), ...opcoes, ...argv.slice(inicio)],
            retornaId,
            pedido,
          );
          return { ...resultado, cidfile };
        },
        {
          confirmar: ({ stdout, cidfile }) => {
            const criado = readFileSync(cidfile, 'utf8').trim();
            assert.match(criado, idLongo);
            if (retornaId) assert.equal(criado, stdout.trim());
            return { criado };
          },
        },
      );
    }
  } catch {
    console.error('agenda: pedido Docker fora do contrato ou sem conclusão comprovada');
    process.exitCode = 77;
  }
}
