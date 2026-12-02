import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { openSync, closeSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import { criarCifraAutenticada } from '../../../../supabase/functions/_shared/cifra-autenticada.ts';

const origem = 'http://localhost:56827';
const edge = 'http://127.0.0.1:56866';
const banco = 'supabase_db_ffcmfatia1lab';
const resumo = '/api/pacientes/resumo';
const vinculo = (n) => `/api/pacientes/${caso(n)}/vinculo`;
const modo = process.argv[2];
const lab = process.env.TMPDIR;
assert.ok(['http', 'chromium'].includes(modo), 'Informe http ou chromium');
assert.ok(
  lab && realpathSync(lab).includes('/.cache/ffcm-fatia1.'),
  'Use o TMPDIR privado do laboratório',
);
assert.ok(process.env.FFCM_APP_ORIGIN === origem, 'Origem local incorreta');
assert.ok(process.env.FFCM_SUPABASE_URL === 'http://127.0.0.1:56821', 'API local incorreta');
assert.ok(process.env.FFCM_VAULT_DB_HOST === 'db.localhost', 'Host do Vault local incorreto');
assert.ok(process.env.FFCM_VAULT_DB_PORT === '56822', 'Porta do Vault local incorreta');
assert.ok(process.env.FFCM_PROVA_EDGE_BASE === edge, 'Edge local incorreta');
assert.equal(process.env.FFCM_INTEGRACOES_SIMULADAS, '1');
const docker = (args, input) =>
  execFileSync('docker', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
assert.ok(
  docker(['inspect', '--format', '{{index .Config.Labels "com.supabase.cli.workdir"}}', banco]) ===
    join(lab, 'pilha'),
  'O banco precisa pertencer ao diretório descartável',
);
assert.ok(docker(['port', banco, '5432/tcp']) === '127.0.0.1:56822', 'Banco fora do loopback');
assert.ok(
  docker(['port', 'supabase_kong_ffcmfatia1lab', '8000/tcp']) === '127.0.0.1:56821',
  'API fora do loopback',
);
const sql = (input) =>
  docker(
    [
      'exec',
      '-i',
      banco,
      'psql',
      '-X',
      '-qAt',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    input,
  );

// Mesma fixture do roteiro irmão autorizacao/prova-http.mjs, ampliada para cruzar a paginação.
const literal = (s) => `'${s.replaceAll("'", "''")}'`;
const sufixo = randomBytes(6).toString('hex');
const email = (n) => `prova-autorizacao-${sufixo}-${n}@example.test`;
const usuarios = Array.from({ length: 7 }, () => crypto.randomUUID());
const operacoes = Array.from({ length: 7 }, () => crypto.randomUUID());
const casos = Array.from({ length: 28 }, () => crypto.randomUUID());
const lote = crypto.randomUUID();
const usuario = (n) => usuarios[n - 1];
const operacao = (n) => operacoes[n - 1];
const caso = (n) => casos[n - 1];
const senha = randomBytes(24).toString('base64url');
const envelope =
  '\'{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}\'::jsonb';
const atores = new Map([
  [1, 'administrador'],
  [3, 'profissional'],
  [6, 'familia'],
  [7, 'familia'],
]);
const chave = Buffer.from(
  sql(
    "select decrypted_secret from vault.decrypted_secrets where name='ffcmapp.cifra.fixture-v1';",
  ),
  'base64',
);
assert.equal(chave.length, 32);
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave },
  chaveHmac: new Uint8Array(32),
});
const numeros = Array.from({ length: 28 }, (_, i) => i + 1);
const autorizados = numeros.filter((n) => n !== 3);
const nomes = await Promise.all(
  numeros.map((n) =>
    cifra.cifrar(`Caso Fictício ${n}`, {
      tabela: 'cadastro.paciente',
      registro_id: caso(n),
      campo: 'nome',
      formato: 1,
    }),
  ),
);
const semente = ['begin;'];
for (const [n, funcao] of atores) {
  const endereco = literal(email(n));
  const uid = literal(usuario(n));
  const op = literal(operacao(n));
  const perfil = literal(funcao);
  const gerenciado = n !== 7;
  const marcador = gerenciado ? `,'ffcm_provisionamento_id',${op}` : '';
  semente.push(`insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change,email_change_token_current,phone_change,phone_change_token,reauthentication_token)
 values('00000000-0000-0000-0000-000000000000',${uid},'authenticated','authenticated',${endereco},extensions.crypt(${literal(senha)},extensions.gen_salt('bf')),now(),jsonb_build_object('provider','email','providers',jsonb_build_array('email')${marcador}),'{}',now(),now(),'','','','','','','','');`);
  semente.push(`insert into public.usuario(id,perfil) values(${uid},${perfil});`);
  if (!gerenciado) continue;
  const hmac = `rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:hmac:v1:email-concessao:'||${endereco},'UTF8'),decode((select decrypted_secret from vault.decrypted_secrets where name=(select referencia_hmac_email from identidade.configuracao_auth_nativo)),'base64'),'sha256'),'base64'),'+/','-_'),'=')`;
  if (funcao !== 'familia')
    semente.push(`insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,motivo_cifrado,criada_em,vinculada_em)
 values(${op},${envelope},${hmac},${perfil},'interno','vinculada',${uid},${envelope},now()-interval '1 minute',now());`);
  semente.push(`insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,funcao,metodo,estado,concessao_id,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
 values(${op},${uid},${envelope},${envelope},${envelope},${hmac},${literal(funcao)},'interno','ativo',${funcao === 'familia' ? 'null' : op},${literal(usuario(1))},${op},repeat('a',43));`);
}
semente.push(`insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values (${literal(lote)},${literal(`prova-autorizacao-${sufixo}`)},${literal(usuario(1))});
 insert into operacao.configuracao_lote_teste(lote_teste_id) values (${literal(lote)}) on conflict do nothing;`);
for (const [i, nome] of nomes.entries())
  semente.push(
    `insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values (${literal(caso(i + 1))},${literal(JSON.stringify(nome))}::jsonb,${literal(usuario(1))});`,
  );
for (const [n, c] of [...autorizados.map((n) => [3, n]), [6, 1], [6, 2], [7, 1], [7, 2]])
  semente.push(`insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 values(gen_random_uuid(),${literal(caso(c))},${literal(usuario(n))},${literal(usuario(1))},${envelope});`);
semente.push(
  "update identidade.configuracao_sistema set valor='true' where chave in ('ffcm.pacientes.ativo','ffcm.anamnese.ativa');",
  "notify pgrst, 'reload schema';",
  'commit;',
);
try {
  sql(semente.join('\n'));
} catch (e) {
  console.error(
    String(e.stderr)
      .split('\n')
      .filter((l) => l.startsWith('ERROR:'))
      .map((l) => l.replace(/'[^']*'/g, "'[omitido]'"))
      .join('\n'),
  );
  throw new Error('Falha ao carregar a fixture descartável');
}

function revogar(n) {
  const alteradas = sql(`update cadastro.acesso_paciente
    set revogada_em=clock_timestamp(), revogado_por_usuario_id=${literal(usuario(1))},
        motivo_revogacao_cifrado=${envelope}, versao=versao+1
    where paciente_id=${literal(caso(n))} and usuario_id=${literal(usuario(3))}
      and revogada_em is null returning 1;`);
  assert.equal(alteradas, '1', 'Revogação alcançou um único vínculo');
}

const emitir = (mensagem) => console.log(mensagem);
const fase = async (nome, executar) => {
  try {
    const resultado = await executar();
    emitir(nome);
    return resultado;
  } catch (erro) {
    // Mensagens do Playwright, URLs e corpos podem conter identificadores da fixture.
    if (process.env.PROVA_DEBUG_LOCAL === '1') {
      const debug = openSync(join(lab, 'depuracao-local.log'), 'a', 0o600);
      const { writeSync } = await import('node:fs');
      writeSync(debug, String(erro.stack ?? erro));
      closeSync(debug);
    }
    throw new Error(nome);
  }
};
const fluxo = () => randomBytes(16).toString('base64url');

async function loginHttp(n) {
  const f = fluxo();
  const resposta = await fetch(`${origem}/api/auth/interno`, {
    method: 'POST',
    redirect: 'error',
    headers: { origin: origem, 'content-type': 'application/json', 'x-fluxo': f },
    body: JSON.stringify({ email: email(n), senha }),
  });
  assert.equal(resposta.status, 200);
  const { dados } = await resposta.json();
  assert.equal(dados.usuario.funcao, atores.get(n));
  const cookie = resposta.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  assert.ok(cookie);
  return { 'x-fluxo': f, 'x-sessao': dados.session_id, cookie };
}

async function http(caminho, headers, status) {
  const resp = await fetch(origem + caminho, { headers, redirect: 'error' });
  assert.equal(resp.status, status);
  const { dados, erro } = await resp.json();
  if (status === 403) {
    assert.equal(erro?.codigo, 'sem_permissao');
    assert.equal(dados, undefined);
  }
  return dados;
}

async function provarHttp() {
  let headers;
  await fase('HTTP | login do Profissional 200, cookie e sessão reais', async () => {
    headers = await loginHttp(3);
  });
  let alvo;
  await fase('HTTP | filtro e página não limitam o total autorizado: 27', async () => {
    const pagina = await http('/api/pacientes?limite=1', headers, 200);
    const filtrada = await http('/api/pacientes?limite=1&filtro_pendencia=abertas', headers, 200);
    const agregado = await http(resumo, headers, 200);
    assert.ok(pagina.proximo_cursor);
    assert.equal(pagina.itens.length, 1);
    assert.equal(filtrada.itens.length, 0);
    assert.equal(agregado.total_casos, 27);
    assert.equal(agregado.casos_ativos, null);
    assert.equal(agregado.distribuicao_por_situacao, null);
    alvo = autorizados.find((n) => caso(n) !== pagina.itens[0].id);
    assert.deepEqual(await http(vinculo(alvo), headers, 200), { paciente_id: caso(alvo) });
    await http(vinculo(3), headers, 403);
  });
  await fase(
    'HTTP | mesmo cookie: sessão 200, resumo 26 e vínculo revogado 403 neutro',
    async () => {
      revogar(alvo);
      assert.equal((await http('/api/sessao', headers, 200)).session_id, headers['x-sessao']);
      assert.equal((await http(resumo, headers, 200)).total_casos, 26);
      await http(vinculo(alvo), headers, 403);
    },
  );
  await fase(
    'HTTP | Família: carteira familiar 200, lista, resumo e vínculo da equipe 403',
    async () => {
      const familia = await loginHttp(6);
      assert.equal((await http('/api/familiar/pacientes', familia, 200)).itens.length, 2);
      await http('/api/pacientes', familia, 403);
      await http(resumo, familia, 403);
      await http(vinculo(1), familia, 403);
    },
  );
}

const linha =
  '#lista-view :is(#patients-body, .francescato-casos) :is(button, a)[data-paciente-id]';
const total = (pagina, alvo) =>
  pagina
    .locator(`#${alvo} .francescato-resumo dt`)
    .getByText('Total de casos na carteira', { exact: true })
    .locator('xpath=following-sibling::dd/strong');
const mensagemNeutra = 'Não foi possível confirmar acesso à ficha. Confira a lista.';
const respostaDe = (pagina, caminho) =>
  pagina.waitForResponse((r) => new URL(r.url()).pathname === caminho);

async function abrir(navegador, n, pedidos = []) {
  const contexto = await navegador.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(12_000);
  pagina.on('request', (req) => pedidos.push(new URL(req.url()).pathname));
  const erros = [];
  pagina.on('pageerror', () => erros.push('Erro JavaScript durante a prova'));
  await pagina.goto(origem);
  const privado = n === 7;
  if (privado) {
    // Ativa a apresentação do formulário somente nesta página de laboratório.
    // O handler real continua aplicando sessão, papel e vínculo normalmente.
    await pagina.evaluate(() => {
      document.querySelector('#acesso-familiar').hidden = false;
      document.querySelector('#familiar-login-fields').disabled = false;
    });
  }
  const formulario = privado ? 'familiar' : 'interno';
  await pagina.locator(`#acesso-${formulario} > summary`).click();
  await pagina.locator(`#${formulario}-email`).fill(email(n));
  await pagina.locator(`#${formulario}-senha`).fill(senha);
  const login = respostaDe(pagina, `/api/auth/${formulario}`);
  await pagina.locator(`#${formulario}-login-fields button[type=submit]`).click();
  assert.equal((await login).status(), 200);
  return { contexto, pagina, erros };
}

async function provarFamilia(navegador, ator, rotasEsperadas) {
  const pedidos = [];
  const { pagina, erros } = await abrir(navegador, ator, pedidos);
  const estadosEquipe = new Map();
  const eCarteiraEquipe = (req) =>
    req.method() === 'GET' && new URL(req.url()).pathname === '/api/pacientes';
  pagina.on('request', (req) => {
    if (eCarteiraEquipe(req)) estadosEquipe.set(req, 'sem resposta observada');
  });
  pagina.on('response', (resp) => {
    if (eCarteiraEquipe(resp.request())) estadosEquipe.set(resp.request(), resp.status());
  });
  pagina.on('requestfailed', (req) => {
    if (eCarteiraEquipe(req)) estadosEquipe.set(req, 'cancelada ou falhou');
  });
  await expect(pagina.getByText('Caso Fictício 1', { exact: true }).first()).toBeVisible();
  assert.deepEqual(
    [...new Set(pedidos.filter((p) => p.startsWith('/api/')))].sort(),
    rotasEsperadas,
  );
  const lista = respostaDe(pagina, '/api/familiar/pacientes');
  await pagina.reload();
  const r = await lista;
  assert.equal(r.status(), 200);
  assert.equal((await r.json()).dados.itens.length, 2);
  await expect(pagina.getByText('Caso Fictício 1', { exact: true }).first()).toBeVisible();
  await expect(pagina.getByText('Caso Fictício 2', { exact: true }).first()).toBeVisible();
  await expect(pagina.locator('.francescato-resumo, .francescato-distribuicao')).toHaveCount(0);
  assert.equal(erros.length, 0);
  if (estadosEquipe.size > 0) {
    emitir(
      `Chromium | após recarga: GET /api/pacientes × ${estadosEquipe.size} (${[...estadosEquipe.values()].join(', ')})`,
    );
  }
  assert.deepEqual(
    [...new Set(pedidos.filter((p) => p.startsWith('/api/')))].sort(),
    rotasEsperadas,
  );
}

async function provarChromium() {
  const navegador = await chromium.launch();
  try {
    const { contexto, pagina, erros } = await fase(
      'Chromium | formulário de login interno do Profissional 200',
      () => abrir(navegador, 3),
    );
    let alvo;
    let cookiePositivo;
    await fase(
      'Chromium | Seu dia e Casos mostram 27 antes de paginar e com filtro vazio',
      async () => {
        await expect(total(pagina, 'home-view')).toHaveText('27');
        await pagina.locator('#home-view a[href="#carteira"]').first().click();
        await expect(pagina.locator(linha)).toHaveCount(25);
        await expect(total(pagina, 'lista-view')).toHaveText('27');
        const primeira = await pagina
          .locator(linha)
          .evaluateAll((ls) => ls.map((l) => l.dataset.pacienteId));
        assert.ok(!primeira.includes(caso(3)));
        alvo = autorizados.find((n) => !primeira.includes(caso(n)));
        await pagina.locator('#lista-view summary:visible').click();
        const filtro = pagina.locator('#filtro-carteira-pendencia');
        const filtrada = respostaDe(pagina, '/api/pacientes');
        await filtro.selectOption('abertas');
        assert.equal((await filtrada).status(), 200);
        await expect(pagina.locator(linha)).toHaveCount(0);
        await expect(total(pagina, 'lista-view')).toHaveText('27');
        await filtro.selectOption('');
        await expect(pagina.locator(linha)).toHaveCount(25);
      },
    );

    await fase(
      'Chromium | ficha abre pela página 2 e revalidação positiva confirma vínculo 200',
      async () => {
        await pagina.getByRole('button', { name: 'Próxima', exact: true }).click();
        await pagina.locator(`${linha}[data-paciente-id="${caso(alvo)}"]`).click();
        await expect(pagina.locator('#ficha-view')).toBeVisible();
        const resposta = respostaDe(pagina, vinculo(alvo));
        await pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        const r = await resposta;
        assert.equal(r.status(), 200);
        assert.ok((await r.json()).dados.paciente_id === caso(alvo));
        cookiePositivo = (await r.request().allHeaders()).cookie;
        assert.ok(cookiePositivo);
        await expect(pagina.locator('#ficha-view')).toBeVisible();
      },
    );

    await fase(
      'Chromium | revogação após retorno: cookie e sessão preservados, ficha oculta, total 26',
      async () => {
        const cookie = await contexto.cookies(origem);
        const sessao = await pagina.evaluate(() => sessionStorage.getItem('sessao-interno'));
        assert.ok(cookie.length && sessao);
        revogar(alvo);
        const confirmacaoSessao = respostaDe(pagina, '/api/sessao');
        const confirmacaoVinculo = respostaDe(pagina, vinculo(alvo));
        const neutra = await pagina.evaluate(() => {
          document.dispatchEvent(new Event('visibilitychange'));
          return (
            document.querySelector('#ficha-view').getClientRects().length === 0 &&
            document.querySelector('#revalidacao-status').getClientRects().length > 0
          );
        });
        assert.ok(neutra, 'A verificação da aba ocultou a identificação anterior');
        const [s, v] = await Promise.all([confirmacaoSessao, confirmacaoVinculo]);
        assert.equal(s.status(), 200);
        assert.equal((await s.json()).dados.session_id, sessao);
        assert.equal(v.status(), 403);
        const retorno = await v.json();
        assert.equal(retorno.erro.codigo, 'sem_permissao');
        assert.equal(retorno.dados, undefined);
        assert.ok(
          (await v.request().allHeaders()).cookie === cookiePositivo,
          'O Chromium reapresentou o mesmo cookie da consulta positiva',
        );
        assert.ok(
          JSON.stringify(await contexto.cookies(origem)) === JSON.stringify(cookie),
          'Os cookies permaneceram iguais',
        );
        await pagina.waitForURL('**/#carteira');
        await expect(pagina.locator('#ficha-view')).toBeHidden();
        await expect(pagina.locator('#login-view')).toBeHidden();
        await expect(pagina.getByText(mensagemNeutra, { exact: true })).toBeVisible();
        await expect(pagina.getByText(`Caso Fictício ${alvo}`, { exact: true })).toHaveCount(0);
        await expect(total(pagina, 'lista-view')).toHaveText('26');
        const direta = await pagina.evaluate(async (url) => {
          const resposta = await fetch(url, {
            credentials: 'same-origin',
            headers: {
              'x-sessao': sessionStorage.getItem('sessao-interno'),
              'x-fluxo': sessionStorage.getItem('fluxo-interno'),
            },
          });
          const { erro, dados } = await resposta.json();
          return [resposta.status, erro?.codigo, dados === undefined];
        }, vinculo(alvo));
        assert.deepEqual(direta, [403, 'sem_permissao', true]);
        assert.equal(erros.length, 0);
      },
    );

    emitir(`Chromium ${navegador.version()}`);
    await fase(
      'Chromium | Família de acesso dedicado: só rotas familiares no login e na recarga',
      async () => {
        await provarFamilia(navegador, 7, [
          '/api/auth/familiar',
          '/api/familiar/pacientes',
          '/api/familiar/sessao',
        ]);
      },
    );
    await fase('Chromium | Família gerenciada: nenhuma leitura de equipe na recarga', async () => {
      await provarFamilia(navegador, 6, [
        '/api/auth/interno',
        '/api/familiar/pacientes',
        '/api/sessao',
      ]);
    });
  } finally {
    await navegador.close();
  }
}

function iniciar(executavel, argumentos, log, ambiente) {
  const arquivo = openSync(join(lab, log), 'w', 0o600);
  try {
    return spawn(executavel, argumentos, {
      stdio: ['ignore', arquivo, arquivo],
      env: ambiente,
    });
  } finally {
    closeSync(arquivo);
  }
}

async function aguardarEscuta(processo, log, prefixo, mensagem) {
  let falhou = false;
  processo.on('error', () => {
    falhou = true;
  });
  for (let i = 0; i < 100 && !falhou && processo.exitCode === null; i++) {
    if (readFileSync(join(lab, log), 'utf8').includes(prefixo)) return;
    await esperar(100);
  }
  throw new Error(mensagem);
}

const deno = iniciar(
  process.env.DENO ?? join(homedir(), '.deno', 'bin', 'deno'),
  [
    'run',
    '--cached-only',
    '--no-prompt',
    '--allow-env',
    '--allow-read',
    '--allow-net=127.0.0.1:56821,127.0.0.1:56866',
    '--config',
    'supabase/functions/deno.json',
    'supabase/functions/auth/index.ts',
    '--porta-local',
    '56866',
  ],
  'edge-auth.log',
  process.env,
);
try {
  await aguardarEscuta(
    deno,
    'edge-auth.log',
    'Listening on http://127.0.0.1:56866',
    'Edge local não subiu. Consulte o log privado do laboratório',
  );
  const direta = await fetch(`${edge}/auth/api/sessao`, { redirect: 'error' });
  assert.equal(direta.status, 404, 'A sessão na Edge precisa do encaminhamento assinado');
  emitir('Edge Auth local | consulta direta sem assinatura: 404');

  const servidor = iniciar(
    process.execPath,
    ['--experimental-transform-types', 'scripts/local/servidor-local.ts'],
    'servidor-local.log',
    { ...process.env, FFCM_SERVIDOR_LOCAL_PORTA: '56827' },
  );
  try {
    await aguardarEscuta(
      servidor,
      'servidor-local.log',
      'servidor-local:',
      'Servidor local não subiu. Consulte o log privado do laboratório',
    );
    if (modo === 'http') await provarHttp();
    else await provarChromium();
  } finally {
    servidor.kill();
  }
} finally {
  deno.kill();
}
