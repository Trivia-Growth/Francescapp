import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { cookieAgendaBemFormado } from '../../netlify/functions/_shared/agenda-google-cookie.ts';
import { comporImportacaoAgenda } from '../../netlify/functions/_shared/agenda-google-importacao.ts';
import {
  candidato,
  conferirBytes,
  conferirExtracao,
  entradas,
  fixarArtefato,
  sha256,
} from './agenda-reentrega-artefato.ts';
import {
  aplicarManifesto,
  conferirExecutor,
  conferirSnapshot,
  conferirSnapshotFinal,
  type Snapshot,
} from './agenda-reentrega-banco.ts';
import { conferirIntervalo } from './agenda-reentrega-runtime.ts';
import {
  callbacksFrios,
  conferirCallback,
  conferirConsentimentoInstitucional,
  conferirEstadoInstitucional,
  conferirTraceAgenda,
} from './agenda-reentrega-sondas.ts';

test('fixa o candidato e recusa TAR diferente mesmo com manifesto recalculado', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agenda-manifesto-unitario.'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bytes = execFileSync('git', ['archive', '--format=tar', candidato, '--', ...entradas], {
    maxBuffer: 20 * 1024 * 1024,
  });
  const publicar = (conteudo: Buffer) => {
    writeFileSync(join(dir, 'agenda-google.tar'), conteudo);
    writeFileSync(
      join(dir, 'agenda-google.tar.sha256'),
      `${sha256(conteudo)}  agenda-google.tar\n`,
    );
  };
  publicar(bytes);
  const fixo = fixarArtefato(dir);
  conferirBytes(bytes, fixo.digest);
  const adulterado = Buffer.concat([bytes, Buffer.from('alterado')]);
  publicar(adulterado);
  assert.throws(() => conferirBytes(adulterado, fixo.digest), /digest do artefato divergiu/);
  assert.throws(() => fixarArtefato(dir), /digest do artefato divergiu/);
});

test('recusa extração com arquivo faltante, estranho ou alterado', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agenda-extracao-unitaria.'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const hash = 'ce013625030ba8dba906f756967f9e9ca394464a';
  const blobs = new Map([['arquivo', hash]]);
  assert.throws(() => conferirExtracao(dir, blobs), /inventário/);
  writeFileSync(join(dir, 'arquivo'), 'hello\n');
  conferirExtracao(dir, blobs);
  writeFileSync(join(dir, 'estranho'), '');
  assert.throws(() => conferirExtracao(dir, blobs), /inventário/);
  rmSync(join(dir, 'estranho'));
  writeFileSync(join(dir, 'arquivo'), 'mundo\n');
  assert.throws(() => conferirExtracao(dir, blobs), /blob extraído divergente/);
});

test('o intervalo só é aprovado por recusa de conexão e não por timeout ou resposta HTTP', () => {
  assert.equal(conferirIntervalo(Object.assign(new Error(), { code: 'ECONNREFUSED' })), true);
  assert.equal(conferirIntervalo(Object.assign(new Error(), { code: 'ETIMEDOUT' })), false);
  assert.equal(conferirIntervalo(new Response(null, { status: 503 })), false);
});

test('aplica a sequência fixada uma vez e registra o digest correspondente ao SQL recebido', () => {
  const sqlRecebido: string[] = [];
  const recibos: { migrationAplicada: { versao: string; digest: string } }[] = [];
  aplicarManifesto(
    (sql) => {
      sqlRecebido.push(sql);
      return '';
    },
    (recibo) => recibos.push(recibo as (typeof recibos)[number]),
  );
  assert.equal(recibos.length, 101);
  assert.equal(sqlRecebido.pop(), "notify pgrst, 'reload schema';");
  const versoes = recibos.map(({ migrationAplicada }) => migrationAplicada.versao);
  assert.deepEqual(versoes, [...new Set(versoes)].sort());
  assert.deepEqual(
    recibos.map(({ migrationAplicada }) => migrationAplicada.digest),
    sqlRecebido.map(sha256),
  );
});

function snapshotMinimo(): Snapshot {
  return {
    banco: 'clone-ficticio',
    postmaster: 'inicio-ficticio',
    cronAtivo: 0,
    pgNet: 0,
    inscricoesAtivas: 0,
    estadosOAuth: 0,
    filaConhecida: 1,
    privado: {
      compromissos: {
        retiravel: { linha: 'item', camposPreservados: 'metadados', retirado: false },
        preservado: { linha: 'conteudo', camposPreservados: 'outros-metadados', retirado: false },
      },
      contas: { titular: 'conta-titular', alheia: 'conta-alheia' },
      refresh: { titular: 'refresh-titular', alheia: 'refresh-alheio' },
      inscricoes: { inscricao: 'subject-alvo-e-baixa' },
    },
    flags: { 'ffcm.agenda_google.espelho_ativo': false },
    marca: {
      usuarioId: '10000000-0000-4000-8000-000000000000',
      concessaoId: 'concessao',
      inscricaoId: 'inscricao',
      xmin: '12',
      baixada: true,
    },
    funcoes: [
      {
        assinatura: 'identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)',
        executor: true,
        login: false,
      },
    ],
    tabelas: [
      'identidade.agenda_importacao_inscricao',
      'identidade.agenda_importacao_trilha',
      'identidade.agenda_importacao_conta',
      'operacao.agenda_espelho_profissional',
    ].map((objeto) => ({ objeto, executor: false, colunas_executor: false })),
    institucional: { fila: 'a' },
  };
}

test('o inventário exige fila conhecida, marca baixada e menor privilégio', () => {
  const snapshot = snapshotMinimo();
  conferirSnapshot(snapshot, 'inscricao');
  assert.throws(() => conferirSnapshot({ ...snapshot, pgNet: 1 }, 'inscricao'));
  assert.throws(() => conferirSnapshot({ ...snapshot, filaConhecida: 0 }, 'inscricao'));
  assert.throws(() =>
    conferirSnapshot({ ...snapshot, marca: { ...snapshot.marca, baixada: false } }, 'inscricao'),
  );
  assert.throws(
    () =>
      conferirSnapshot(
        {
          ...snapshot,
          tabelas: snapshot.tabelas.map((valor) => ({ ...valor, colunas_executor: true })),
        },
        'inscricao',
      ),
    /acesso direto/,
  );
});

test('consentimento institucional distingue o handler de um 503 anterior de composição', async () => {
  const headers = { 'Cache-Control': 'private, no-store' };
  const erroGenerico = () =>
    Response.json({ erro: { codigo: 'servico_indisponivel' } }, { status: 503, headers });
  await assert.rejects(
    conferirConsentimentoInstitucional(erroGenerico(), 503),
    /handler de consentimento/,
  );
  await assert.rejects(conferirEstadoInstitucional(erroGenerico()));
  await conferirConsentimentoInstitucional(new Response(null, { status: 503, headers }), 503);
  await conferirConsentimentoInstitucional(new Response(null, { status: 401, headers }), 401);
  const resumo = {
    conectada: false,
    pendentes: 0,
    mais_antiga_em: null,
    resultados: {},
    despacho: null,
    despacho_em: null,
  };
  await conferirEstadoInstitucional(Response.json(resumo, { headers }));
  await assert.rejects(
    conferirEstadoInstitucional(Response.json({ ...resumo, conectada: true }, { headers })),
  );
});

test('callback frio isola cookies ausentes e de outra finalidade para states válidos', async () => {
  for (const [tipo, formato, outraFinalidade] of [
    ['pessoal', /^importar_[\w-]{43}$/, 'institucional'],
    ['institucional', /^espelho_[\w-]{43}$/, 'pessoal'],
    ['legado', /^[\w-]{43}$/, 'pessoal'],
  ] as const) {
    const casos = callbacksFrios.filter(([url]) =>
      formato.test(new URL(url, 'https://localhost').searchParams.get('state') ?? ''),
    );
    assert.ok(
      casos.some(([, headers]) => !('cookie' in headers)),
      `${tipo} sem cookie`,
    );
    assert.ok(
      casos.some(
        ([, headers]) =>
          'cookie' in headers &&
          cookieAgendaBemFormado(headers.cookie, outraFinalidade) &&
          !cookieAgendaBemFormado(headers.cookie, tipo),
      ),
      `${tipo} com cookie de outra finalidade`,
    );
  }
  const headers = { 'Cache-Control': 'private, no-store' };
  await conferirCallback(
    Response.json({ erro: { codigo: 'servico_indisponivel' } }, { status: 503, headers }),
    503,
  );
  await assert.rejects(
    conferirCallback(
      Response.json({ erro: { codigo: 'sem_permissao' } }, { status: 503, headers }),
      503,
    ),
  );
});

test('trace vazio ou parcial invalida o controle positivo no mesmo processo', () => {
  const conectar = (porta: number) =>
    `100 connect(4, {sa_family=AF_INET, sin_port=htons(${porta}), sin_addr=inet_addr("127.0.0.1")}, 16) = 0\n`;
  assert.deepEqual(conferirTraceAgenda('', 'fria'), { auth: 0, d8: 0 });
  assert.throws(() => conferirTraceAgenda('', 'positiva'), /Auth e D8/);
  assert.throws(() => conferirTraceAgenda(conectar(55461), 'positiva'), /Auth e D8/);
  assert.throws(() => conferirTraceAgenda(conectar(55465), 'fria'), /abriu conexão/);
  assert.deepEqual(conferirTraceAgenda(conectar(55461) + conectar(55465), 'positiva'), {
    auth: 1,
    d8: 1,
  });
});

test('o cookie pessoal é decidido antes do D8 mesmo com piloto habilitado só no dublê', async () => {
  const origem = 'https://localhost:55467';
  const ambiente = {
    FFCM_AGENDA_IMPORTACAO_PILOTO: JSON.stringify({ ativo: true, origem, ref: 'local' }),
    FFCM_PILHA_SLOT: '3',
    FFCM_SUPABASE_URL: 'http://127.0.0.1:55461',
    SUPABASE_URL: 'http://127.0.0.1:55461',
    FFCM_INTEGRACOES_STUB_URL: 'http://127.0.0.1:55468',
    FFCM_INTEGRACOES_REAIS_LOCAL: '0',
    FFCM_VAULT_DB_HOST: '127.0.0.1',
    FFCM_VAULT_DB_PORT: '55465',
    FFCM_VAULT_DB_NAME: 'postgres',
    FFCM_VAULT_DB_USER: 'ffcmapp_vault_login.pooler-dev',
  };
  const montar = (url: string, headers: HeadersInit) =>
    comporImportacaoAgenda(
      new Request(new URL(url, origem), { headers }),
      ambiente,
      () => {
        throw new Error('dependência do D8 alcançada');
      },
      origem,
    );
  const pessoais = callbacksFrios.filter(([url]) => /state=importar_[\w-]{43}$/.test(url));
  assert.equal(pessoais.length, 2);
  for (const [url, headers] of pessoais) await conferirCallback(await montar(url, headers), 503);
  const cruzado = pessoais.find(([, headers]) => 'cookie' in headers);
  assert.ok(cruzado && 'cookie' in cruzado[1]);
  const correto = cruzado[1].cookie.replace(
    '__Host-ffcm-agenda-institucional',
    '__Host-ffcm-agenda-importacao',
  );
  await assert.rejects(montar(cruzado[0], { cookie: correto }), /dependência do D8 alcançada/);
});

test('o delta privado só retira um item e remove a conta e a credencial titulares', () => {
  const antes = snapshotMinimo();
  const fim = structuredClone(antes);
  fim.privado.compromissos.retiravel = {
    linha: 'cancelado',
    camposPreservados: 'metadados',
    retirado: true,
  };
  const { titular: _conta, ...contas } = fim.privado.contas;
  const { titular: _refresh, ...refresh } = fim.privado.refresh;
  fim.privado.contas = contas;
  fim.privado.refresh = refresh;
  conferirSnapshotFinal(antes, fim, 'titular', 'retiravel');
  for (const [campo, id, incorreto] of [
    ['inscricoes', 'inscricao', 'subject-alvo-ou-horario-da-baixa-alterado'],
    ['refresh', 'alheia', 'outro-refresh-presente'],
    ['contas', 'alheia', 'outra-versao-da-conta'],
  ] as const) {
    const alterado = structuredClone(fim);
    alterado.privado[campo][id] = incorreto;
    assert.throws(
      () => conferirSnapshotFinal(antes, alterado, 'titular', 'retiravel'),
      /inscrição|refresh|conta/,
    );
  }
  const outroConteudo = structuredClone(fim);
  const preservado = outroConteudo.privado.compromissos.preservado;
  assert.ok(preservado);
  preservado.linha = 'outro-conteudo-com-mesmo-id';
  assert.throws(
    () => conferirSnapshotFinal(antes, outroConteudo, 'titular', 'retiravel'),
    /fora da retirada/,
  );
  const outrosMetadados = structuredClone(fim);
  const retiravel = outrosMetadados.privado.compromissos.retiravel;
  assert.ok(retiravel);
  retiravel.camposPreservados = 'subject-alterado';
  assert.throws(
    () => conferirSnapshotFinal(antes, outrosMetadados, 'titular', 'retiravel'),
    /metadados/,
  );
});

const projetoUnidade = 'ffcmapp-unidade-s3';
const containerClone = 'a'.repeat(64);
const containerAlheio = 'b'.repeat(64);
const redeClone = 'c'.repeat(64);

function dockerFicticio(dir: string) {
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'docker'),
    `#!/bin/sh
    set -eu
    case "$1:$2" in
      container:ls|network:ls|volume:ls)
        lista=$1-geral
        case " $* " in
          *' --filter label=com.supabase.cli.project=ffcmapp-unidade-s3 ') lista=$1-projeto ;;
          *' --filter '*) exit 91 ;;
        esac
        if [ -f "$DOCKER_FIXTURE/$lista" ]; then cat "$DOCKER_FIXTURE/$lista"; fi
        ;;
      container:inspect|network:inspect|volume:inspect) cat "$DOCKER_FIXTURE/$1-rotulo-$5" ;;
      container:rm|network:rm|volume:rm)
        if [ -n "$DOCKER_CGROUP" ] && [ -f "/sys/fs/cgroup$DOCKER_CGROUP/cgroup.events" ]; then
          grep -Fxq 'populated 0' "/sys/fs/cgroup$DOCKER_CGROUP/cgroup.events"
        fi
        if [ "$1" = container ]; then test "$3" = --force; shift; tipo=container; else tipo=$1; fi
        id=$3
        printf '%s %s\n' "$tipo" "$id" >> "$DOCKER_FIXTURE/removidos"
        for lista in "$DOCKER_FIXTURE/$tipo-projeto" "$DOCKER_FIXTURE/$tipo-geral"; do
          if [ -f "$lista" ]; then sed -i "/^$id\$/d" "$lista"; fi
        done
        ;;
      *) exit 92 ;;
    esac
  `,
    { mode: 0o700 },
  );
  return {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    DOCKER_FIXTURE: dir,
    DOCKER_CGROUP: '',
  };
}

function semearRecursos(dir: string, temp: string, workdir = join(temp, 'pilha')) {
  writeFileSync(join(dir, 'container-projeto'), `${containerClone}\n`);
  writeFileSync(join(dir, 'container-geral'), `${containerClone}\n${containerAlheio}\n`);
  writeFileSync(join(dir, `container-rotulo-${containerClone}`), `${projetoUnidade}|${workdir}\n`);
  writeFileSync(join(dir, 'network-projeto'), `${redeClone}\n`);
  writeFileSync(join(dir, `network-rotulo-${redeClone}`), `${projetoUnidade}\n`);
  writeFileSync(join(dir, 'volume-projeto'), 'volume-ficticio\n');
  writeFileSync(join(dir, 'volume-rotulo-volume-ficticio'), `${projetoUnidade}\n`);
}

function nomeEscopo(temp: string) {
  return `ffcm-agenda-${projetoUnidade}-${temp.slice(-8)}.scope`;
}

function caminhoEscopo(temp: string) {
  const uid = process.getuid?.();
  return `/user.slice/user-${uid}.slice/user@${uid}.service/app.slice/${nomeEscopo(temp)}`;
}

test('devolução recusa clone sem registro, diretório restante ou processo sem socket', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agenda-devolucao-unitaria.'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('./agenda-reentrega-pilha.sh', import.meta.url));
  const verificar = () => spawnSync('sh', [script, 'conferir-devolucao', dir]).status;
  const clone = join(dir, `rodar.${randomBytes(4).toString('hex')}`);
  const registrar = (pid: number) =>
    writeFileSync(join(dir, 'clone-registrado'), `${clone}\nffcmapp-unidade-s3\n${pid}\n9999999\n`);
  assert.notEqual(verificar(), 0, 'falha anterior ao registro não comprova devolução');
  registrar(9999998);
  writeFileSync(join(dir, 'subida-escopo-atestado'), `${caminhoEscopo(clone)}\n`);
  mkdirSync(clone);
  assert.notEqual(verificar(), 0, 'falha após criar o diretório deve conferir a remoção');
  rmSync(clone, { recursive: true });
  rmSync(join(dir, 'subida-escopo-atestado'));
  assert.notEqual(
    verificar(),
    0,
    'há registro do clone, mas o escopo de subida não foi comprovado',
  );
  writeFileSync(join(dir, 'subida-escopo-atestado'), `${caminhoEscopo(clone)}\n`);
  registrar(process.pid);
  assert.notEqual(verificar(), 0, 'PID do runner permanece mesmo sem listener');
  registrar(9999998);
  assert.equal(verificar(), 0, 'subida interrompida com clone comprovadamente removido');
  writeFileSync(join(dir, 'subida-concluida'), '');
  assert.notEqual(verificar(), 0, 'a subida concluída exige o grupo da sonda');
  const grupoAtual = execFileSync('ps', ['-o', 'pgid=', '-p', `${process.pid}`], {
    encoding: 'utf8',
  });
  writeFileSync(join(dir, 'grupo-clone'), `${grupoAtual.trim()}\n`);
  assert.notEqual(verificar(), 0, 'grupo da sonda ainda ativo');
  writeFileSync(join(dir, 'grupo-clone'), '9999997\n');
  assert.equal(verificar(), 0);
});

test('a primeira operação de subida já encontra o registro do clone mesmo se falhar', (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'agenda-subida-unitaria.'));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  const recibo = join(raiz, 'recibo');
  const temp = join(raiz, `rodar.${randomBytes(4).toString('hex')}`);
  const origem = fileURLToPath(new URL('./agenda-reentrega-pilha.sh', import.meta.url));
  const wrapper = join(raiz, 'scripts/paridade-edge/agenda-reentrega-pilha.sh');
  mkdirSync(join(raiz, 'scripts/paridade-edge'), { recursive: true });
  mkdirSync(join(raiz, 'scripts/local'));
  mkdirSync(recibo);
  mkdirSync(temp);
  const runtime = process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid?.()}`;
  symlinkSync(join(runtime, 'systemd'), join(raiz, 'systemd'), 'dir');
  symlinkSync(join(runtime, 'bus'), join(raiz, 'bus'));
  copyFileSync(origem, wrapper);
  const recursos = fileURLToPath(new URL('./agenda-reentrega-recursos.sh', import.meta.url));
  copyFileSync(recursos, join(raiz, 'scripts/paridade-edge/agenda-reentrega-recursos.sh'));
  const env = dockerFicticio(raiz);
  writeFileSync(
    join(raiz, 'scripts/local/pilha-edge-local.sh'),
    `#!/bin/sh
    test -s "$FFCM_AGENDA_REENTREGA_RECIBO/clone-registrado" || exit 19
    read -r cgroup < "$FFCM_AGENDA_REENTREGA_RECIBO/subida-escopo-atestado" || exit 20
    grep -Fxq "0::$cgroup" "/proc/$$/cgroup" || exit 21
    exit 17
    `,
    { mode: 0o700 },
  );
  const resultado = spawnSync(
    'sh',
    [
      '-c',
      `printf '%s\n' "worktree=$1" lote=plano slot=3 "projeto=$FFCM_PILHA_PROJETO" "dir=$FFCM_PILHA_DIR" "pid=$$" > "$XDG_RUNTIME_DIR/ffcm-pilha-3.dono"
    sh "$2" subir plano
    status=$?
    exit "$status"`,
      'sh',
      raiz,
      wrapper,
    ],
    {
      env: {
        ...env,
        TMPDIR: temp,
        XDG_RUNTIME_DIR: raiz,
        FFCM_TRAVA_DETIDA_PILHA_3: '1',
        FFCM_PILHA_SLOT: '3',
        FFCM_PILHA_PROJETO: 'ffcmapp-unidade-s3',
        FFCM_PILHA_DIR: join(temp, 'pilha'),
        FFCM_AGENDA_REENTREGA_RECIBO: recibo,
      },
    },
  );
  assert.equal(resultado.status, 17, resultado.stderr.toString());
  const [diretorio] = readFileSync(join(recibo, 'clone-registrado'), 'utf8').split('\n');
  assert.equal(diretorio, temp);
  assert.equal(
    readFileSync(join(recibo, 'subida-escopo-atestado'), 'utf8').trim(),
    caminhoEscopo(temp),
  );
});

for (const modo of ['mesmo SID', 'outro SID'] as const) {
  test(`devolução aguarda um órfão no ${modo} e remove apenas os recursos registrados`, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'agenda-subida-interrompida.'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const temp = join(dir, `rodar.${randomBytes(4).toString('hex')}`);
    const unidade = nomeEscopo(temp);
    const script = fileURLToPath(new URL('./agenda-reentrega-pilha.sh', import.meta.url));
    const env = { ...dockerFicticio(dir), DOCKER_CGROUP: caminhoEscopo(temp) };
    const verificar = (acao = 'conferir-devolucao') =>
      spawnSync('sh', [script, acao, dir], { env }).status;
    const resultado = spawnSync(
      'systemd-run',
      [
        '--user',
        '--scope',
        '--quiet',
        '--collect',
        '--expand-environment=no',
        '--unit',
        unidade,
        '--property=KillMode=control-group',
        '--property=TimeoutStopSec=1s',
        'setsid',
        '--wait',
        'sh',
        '-c',
        'printf "%s\\n" "$$"\n' +
          'systemctl --user show "$2" --property=ControlGroup --value\n' +
          'if [ "$3" = "outro SID" ]; then\n' +
          '  setsid sh -c \'printf "%s\\n" "$$" > "$1"; exec sleep 20\' sh "$1/descendente" </dev/null >/dev/null 2>&1 &\n' +
          '  while [ ! -s "$1/descendente" ]; do sleep 0.01; done\n' +
          'else\n' +
          '  sleep 20 </dev/null >/dev/null 2>&1 &\n' +
          '  printf "%s\\n" "$!" > "$1/descendente"\n' +
          'fi\n' +
          'exit 17\n',
        'sh',
        dir,
        unidade,
        modo,
      ],
      { encoding: 'utf8', timeout: 3_000 },
    );
    t.after(() => spawnSync('systemctl', ['--user', 'stop', unidade]));
    assert.equal(resultado.status, 17, resultado.stderr);
    const [sid, caminho] = resultado.stdout.trim().split('\n');
    assert.ok(sid && caminho);
    const descendente = readFileSync(join(dir, 'descendente'), 'utf8').trim();
    const sidFilho = execFileSync('ps', ['-o', 'sid=', '-p', descendente], {
      encoding: 'utf8',
    }).trim();
    assert.equal(sidFilho === sid, modo === 'mesmo SID');
    assert.equal(readFileSync(`/proc/${descendente}/cgroup`, 'utf8').trim(), `0::${caminho}`);
    writeFileSync(
      join(dir, 'clone-registrado'),
      [temp, projetoUnidade, '9999998', '9999999', ''].join('\n'),
    );
    // O recibo antigo permite executar a mesma contraprova em 62e1eb41.
    writeFileSync(join(dir, 'subida-sessao'), `${sid} 1\n`);
    writeFileSync(join(dir, 'subida-escopo-atestado'), `${caminho}\n`);
    writeFileSync(join(dir, 'projeto-sem-recursos'), '');
    semearRecursos(dir, temp);

    assert.notEqual(verificar(), 0, 'descendente da subida ainda vivo');
    const baixa = spawnSync(
      'sh',
      [
        '-c',
        'printf "%s\\n" "$TMPDIR" "$FFCM_PILHA_PROJETO" "$$" 9999999 > "$FFCM_AGENDA_REENTREGA_RECIBO/clone-registrado"\n' +
          'sh "$1" parar\n' +
          'status=$?\n' +
          'exit "$status"\n',
        'sh',
        script,
      ],
      {
        env: {
          ...env,
          TMPDIR: temp,
          FFCM_TRAVA_DETIDA_PILHA_3: '1',
          FFCM_PILHA_SLOT: '3',
          FFCM_PILHA_FORCAR: '0',
          FFCM_PILHA_PROJETO: projetoUnidade,
          FFCM_PILHA_DIR: join(temp, 'pilha'),
          FFCM_AGENDA_REENTREGA_RECIBO: dir,
        },
        timeout: 5_000,
      },
    );
    assert.equal(baixa.status, 0, baixa.stderr.toString());
    assert.equal(verificar(), 0);
    assert.equal(verificar('conferir-recursos'), 0);
    const removidos = [
      `container ${containerClone}`,
      `network ${redeClone}`,
      'volume volume-ficticio',
      '',
    ].join('\n');
    assert.equal(readFileSync(join(dir, 'recursos-na-baixa'), 'utf8'), removidos);
    assert.equal(readFileSync(join(dir, 'removidos'), 'utf8'), removidos);
    assert.equal(readFileSync(join(dir, 'container-geral'), 'utf8'), `${containerAlheio}\n`);

    writeFileSync(join(dir, 'container-geral'), `${containerClone}\n${containerAlheio}\n`);
    assert.notEqual(verificar('conferir-recursos'), 0, 'ID registrado que ainda existe no daemon');
  });
}

test('a baixa não usa o rótulo de projeto sem conferir o workdir do container', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agenda-workdir-alheio.'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const temp = join(dir, 'rodar.12345678');
  const env = dockerFicticio(dir);
  semearRecursos(dir, temp, '/worktree/alheio');
  const biblioteca = fileURLToPath(new URL('./agenda-reentrega-recursos.sh', import.meta.url));
  const saida = spawnSync(
    'sh',
    [
      '-ec',
      '. "$1"; projeto="$2"; temporario="$3"; recibo="$4"; remover_recursos',
      'sh',
      biblioteca,
      projetoUnidade,
      temp,
      dir,
    ],
    { env },
  );
  assert.notEqual(saida.status, 0);
  assert.equal(
    readFileSync(join(dir, 'container-geral'), 'utf8'),
    `${containerClone}\n${containerAlheio}\n`,
  );
});

test('o sentinela usa a estável, exige erro específico e devolve todas as transações', async () => {
  const comandos: string[] = [];
  const cliente = {
    async query(sql: string) {
      comandos.push(sql);
      if (sql.includes('current_setting'))
        return {
          rows: [
            {
              login: 'ffcmapp_vault_login',
              executor: 'ffcmapp_agenda_importacao_executor',
              isolamento: 'read committed',
            },
          ],
        };
      if (sql.includes("'lista_local'")) return { rows: [{ itens: [{ id: 'item' }] }] };
      if (sql.includes("'evidencias'"))
        throw Object.assign(new Error('AGENDA_IMPORTACAO_FONTE_RECUSADA'), { code: '42501' });
      if (sql.startsWith('select')) throw Object.assign(new Error('restrito'), { code: '42501' });
      return { rows: [] };
    },
  };
  await conferirExecutor(cliente as unknown as pg.Client, 'item', {});
  assert.equal(comandos.filter((sql) => sql === 'BEGIN ISOLATION LEVEL READ COMMITTED').length, 5);
  assert.equal(comandos.filter((sql) => sql === 'ROLLBACK').length, 5);
  assert.ok(comandos.every((sql) => !sql.includes('credencial')));
});
