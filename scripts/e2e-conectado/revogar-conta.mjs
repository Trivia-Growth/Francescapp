// Orca 27 · prova conectada: revogar e reativar conta interna (GoTrue real, agregadora `api`,
// servidor local com o build do web). Rodar só pela pilha descartável
// (scripts/e2e-conectado/revogar-conta.sh). Dados fictícios.
//
// 1. Conta interna ativa (profissional) entra com e-mail e senha; a sessão vale.
// 2. Negativos: o CM/profissional e a própria conta não revogam (403); origem alheia 403.
// 3. A Administradora revoga pela rota real: a sessão ativa cai NA HORA (mesmos cookies → 401),
//    a renovação do GoTrue é recusada, a senha não entra mais (aplicação e GoTrue direto).
// 4. A lista mostra quem, quando e o motivo, sem envelope cifrado; auditoria com motivo cifrado.
// 5. A Administradora reativa: a mesma senha entra de novo; a sessão antiga continua morta.
// Capturas (FFCM_E2E_EVIDENCIAS) da tela Acessos a 390 e 1440 px: linha revogada e diálogo.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_SUPABASE_AUTH_SECRET_KEY: chaveServico,
  FFCM_PILHA_PROJETO: projeto = 'ffcmapp',
  FFCM_SERVIDOR_LOCAL_PORTA: porta = '55427',
  FFCM_E2E_EVIDENCIAS: evidencias,
} = process.env;
assert.ok(supabaseUrl && anon && segredoJwt && chaveServico);
assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1', 'Só contra a pilha local.');
const origem = `http://localhost:${porta}`;
const fluxo = 'BBBBBBBBBBBBBBBBBBBBBB';
const fluxoConta = 'EEEEEEEEEEEEEEEEEEEEEE';
const email = 'profissional-revogada-e2e@example.test';
const senha = 'senha-ficticia-revogacao-e2e!';
const operacao = crypto.randomUUID();

const sql = (entrada) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      `supabase_db_${projeto}`,
      'psql',
      '-XAtq',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: entrada, encoding: 'utf8' },
  ).trim();
const textoSql = (valor) => `'${valor.replaceAll("'", "''")}'`;
const chave = (nome) =>
  new Uint8Array(
    Buffer.from(
      sql(`select decrypted_secret from vault.decrypted_secrets where name=${textoSql(nome)}`),
      'base64',
    ),
  );
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
  chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
});
const aad = (campo) => ({
  tabela: 'identidade.acesso_gerenciado',
  registro_id: operacao,
  campo,
  formato: 1,
});

const gotrue = async (caminho, corpo, metodo = 'POST') => {
  const resposta = await fetch(`${supabaseUrl}/auth/v1${caminho}`, {
    method: metodo,
    headers: {
      apikey: chaveServico,
      Authorization: `Bearer ${chaveServico}`,
      'Content-Type': 'application/json',
    },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  });
  return { status: resposta.status, json: await resposta.json().catch(() => null) };
};
const pedir = async (caminho, headers, corpo) => {
  const resposta = await fetch(`${origem}${caminho}`, {
    method: corpo === undefined ? 'GET' : 'POST',
    headers: { ...headers, ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    redirect: 'manual',
  });
  const texto = await resposta.text();
  let json;
  try {
    json = JSON.parse(texto);
  } catch {
    json = texto;
  }
  return { status: resposta.status, json, resposta };
};
async function equipe(n, f = fluxo) {
  const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n, { fluxo: f });
  return {
    conta,
    headers: { Cookie: conta.cabecalhoCookie, 'X-Sessao': sessao(n), 'X-Fluxo': f, Origin: origem },
  };
}
const senhaDireta = () =>
  fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anon, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: senha }),
  }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));
const entrar = async () => {
  const login = await pedir(
    '/api/auth/interno',
    { Origin: origem, 'X-Fluxo': fluxoConta },
    { email, senha },
  );
  if (login.status !== 200) return { login };
  const cookies = login.resposta.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .filter((c) => !c.endsWith('='))
    .join('; ');
  return {
    login,
    headers: {
      Cookie: cookies,
      'X-Sessao': login.json.dados.session_id,
      'X-Fluxo': fluxoConta,
      Origin: origem,
    },
  };
};

// Conta interna ativa: estado final do caminho de Acessos (reserva, Auth confirmado, código).
sql(`insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
values (gen_random_uuid(),'ffcm.acessos.ativo','true','booleano','Prova Orca 27','servidor')
on conflict (chave) do update set valor='true';`);
const criado = await gotrue('/admin/users', {
  email,
  password: senha,
  email_confirm: true,
  app_metadata: { ffcm_provisionamento_id: operacao },
});
assert.equal(criado.status, 200, JSON.stringify(criado.json));
const usuarioConta = criado.json.id;
const envelope = async (valor, campo) =>
  textoSql(JSON.stringify(await cifra.cifrar(valor, aad(campo))));
sql(`begin;
insert into public.usuario(id,perfil) values('${usuarioConta}','profissional');
insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,criado_por_usuario_id,motivo_cifrado,vinculada_em)
 values('${operacao}',${await envelope(email, 'email')},identidade.email_auth_hmac_nativo('${usuarioConta}'),'profissional','interno','vinculada','${usuarioConta}','${pessoa(1)}',${await envelope('Prova', 'motivo')},clock_timestamp());
insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,funcao,metodo,estado,concessao_id,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
 values('${operacao}','${usuarioConta}',${await envelope('Iara Profissional Fictícia', 'nome')},${await envelope(email, 'email')},${await envelope('Prova', 'motivo')},
 identidade.email_auth_hmac_nativo('${usuarioConta}'),'profissional','interno','ativo','${operacao}','${pessoa(1)}','e2e-revogacao-${operacao}','${'d'.repeat(43)}');
commit;`);

// 1. A conta entra e a sessão vale.
const primeira = await entrar();
assert.equal(primeira.login.status, 200, JSON.stringify(primeira.login.json));
const conta = primeira.headers;
assert.equal((await pedir('/api/sessao', conta)).status, 200);
const tokensDiretos = await senhaDireta();
assert.equal(tokensDiretos.status, 200);
console.log('1. conta interna entrou pela rota (200) e a sessão vale');

// 2. Negativos.
const admin = await equipe(1);
const cm = await equipe(2);
const revogar = (headers, motivo = 'Desligamento fictício da prova') =>
  pedir(`/api/acessos/operacoes/${operacao}`, headers, { acao: 'revogar', motivo });
for (const [rotulo, headers, esperado] of [
  ['CM/profissional', cm.headers, 403],
  ['a própria conta', conta, 403],
  ['origem alheia', { ...admin.headers, Origin: 'https://exemplo.invalid' }, [403, 422]],
  ['sem sessão', { Origin: origem }, 401],
]) {
  const r = await revogar(headers);
  assert.ok(
    [esperado].flat().includes(r.status),
    `${rotulo}: ${r.status} ${JSON.stringify(r.json)}`,
  );
}
assert.equal(
  sql(`select estado from identidade.acesso_gerenciado where operacao_id='${operacao}'`),
  'ativo',
);
assert.equal((await pedir('/api/sessao', conta)).status, 200);
console.log(
  '2. negativos: CM 403, própria conta 403, origem alheia recusada, sem sessão 401; nada mudou',
);

// 3. A Administradora revoga; a sessão ativa cai na hora.
const revogada = await revogar(admin.headers);
assert.equal(revogada.status, 200, JSON.stringify(revogada.json));
assert.equal(revogada.json.dados.estado, 'revogado');
assert.ok(revogada.json.dados.sessoes_encerradas >= 2, JSON.stringify(revogada.json));
assert.equal(revogada.json.dados.revogacao.motivo, 'Desligamento fictício da prova');
assert.equal(revogada.json.dados.revogacao.por_usuario_id, pessoa(1));
assert.equal((await pedir('/api/sessao', conta)).status, 401);
assert.equal(sql(`select count(*) from auth.sessions where user_id='${usuarioConta}'`), '0');
const renovar = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
  method: 'POST',
  headers: { apikey: anon, 'Content-Type': 'application/json' },
  body: JSON.stringify({ refresh_token: tokensDiretos.json.refresh_token }),
});
assert.notEqual(renovar.status, 200, 'a renovação do GoTrue precisa ser recusada');
const negada = await entrar();
assert.notEqual(negada.login.status, 200, JSON.stringify(negada.login.json));
const direta = await senhaDireta();
assert.notEqual(direta.status, 200, `GoTrue direto: ${JSON.stringify(direta.json)}`);
console.log(
  `3. revogada (200): sessão ativa 401 na hora, renovação ${renovar.status}, nova entrada ${negada.login.status}, GoTrue direto ${direta.status}`,
);

// 4. Lista e auditoria.
const lista = await pedir('/api/acessos', admin.headers);
assert.equal(lista.status, 200, JSON.stringify(lista.json));
const item = lista.json.dados.itens.find((i) => i.operacao_id === operacao);
assert.equal(item.estado, 'revogado');
assert.equal(item.nome, 'Iara Profissional Fictícia');
assert.equal(item.revogacao.motivo, 'Desligamento fictício da prova');
assert.equal(JSON.stringify(lista.json).includes('ciphertext'), false);
assert.equal(
  sql(
    `select count(*) from auditoria.evento where acao='api.revogar_acesso_gerenciado' and resultado='permitido' and objeto_id='${operacao}' and ator_usuario_id='${pessoa(1)}' and motivo_cifrado is not null`,
  ),
  '1',
);
assert.equal(
  sql(
    `select count(*) from auditoria.evento where acao='api.revogar_acesso_gerenciado' and resultado='negado' and objeto_id='${operacao}'`,
  ),
  '2',
);
console.log(
  '4. lista com quem, quando e motivo (sem envelope); auditoria permitida com motivo cifrado e 2 recusas',
);

async function capturar(rotulo, preparar) {
  if (!evidencias) return;
  mkdirSync(evidencias, { recursive: true });
  const navegador = await chromium.launch();
  try {
    for (const width of [390, 1440]) {
      const sessaoAdmin = await equipe(1, 'DDDDDDDDDDDDDDDDDDDDDD');
      const contexto = await navegador.newContext({
        locale: 'pt-BR',
        viewport: { width, height: width === 390 ? 844 : 900 },
        serviceWorkers: 'block',
      });
      await contexto.route('**/*', (rota) =>
        new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
      );
      await contexto.addCookies(
        [...sessaoAdmin.conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
      );
      await contexto.addInitScript(
        ({ f, sid }) => {
          sessionStorage.setItem('modo-acesso', 'google');
          sessionStorage.setItem('fluxo-google', f);
          sessionStorage.setItem('sessao-google', sid);
        },
        { f: 'DDDDDDDDDDDDDDDDDDDDDD', sid: sessao(1) },
      );
      const pagina = await contexto.newPage();
      const erros = [];
      pagina.on('pageerror', (e) => erros.push(String(e)));
      await pagina.goto(`${origem}/#administracao/acessos`);
      await expect(
        pagina.getByRole('heading', { name: 'Acessos ao sistema', level: 2 }),
      ).toBeVisible();
      await expect(pagina.getByText('Iara Profissional Fictícia').first()).toBeVisible();
      await preparar(pagina);
      await pagina.evaluate(() => document.fonts.ready);
      assert.ok(
        await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      );
      await pagina.screenshot({
        path: join(evidencias, `acessos-${rotulo}-${width}.png`),
        fullPage: true,
      });
      assert.deepEqual(erros, []);
      await contexto.close();
    }
  } finally {
    await navegador.close();
  }
  console.log(`   capturas · Acessos (${rotulo}) a 390 e 1440 px`);
}
await capturar('revogada', async (pagina) => {
  await expect(pagina.getByText('Motivo: Desligamento fictício da prova').first()).toBeVisible();
});
await capturar('dialogo-reativar', async (pagina) => {
  await pagina
    .getByRole('button', { name: 'Reativar acesso de Iara Profissional Fictícia' })
    .first()
    .click();
  await expect(pagina.getByRole('dialog')).toBeVisible();
  await pagina.getByLabel(/Motivo da reativação/).fill('Retorno fictício ao serviço');
});

// 5. Reativação.
const reativada = await pedir(`/api/acessos/operacoes/${operacao}`, admin.headers, {
  acao: 'reativar',
  motivo: 'Retorno fictício ao serviço',
});
assert.equal(reativada.status, 200, JSON.stringify(reativada.json));
assert.equal(reativada.json.dados.estado, 'ativo');
assert.equal((await pedir('/api/sessao', conta)).status, 401, 'a sessão antiga continua morta');
const segunda = await entrar();
assert.equal(segunda.login.status, 200, JSON.stringify(segunda.login.json));
assert.equal((await pedir('/api/sessao', segunda.headers)).status, 200);
console.log('5. reativada (200): a sessão antiga continua 401; a mesma senha entra de novo (200)');
await capturar('reativada', async (pagina) => {
  await expect(
    pagina.getByRole('button', { name: 'Revogar acesso de Iara Profissional Fictícia' }).first(),
  ).toBeVisible();
});

// A última Administradora (inclusive a própria) e a conta técnica são provadas no SQL
// (supabase/tests/revogar_conta_gerenciada_producao.sql, fase E): na pilha, tornar a
// Administradora fictícia uma conta gerenciada quebraria a própria entrada Google dela.
await gotrue(`/admin/users/${usuarioConta}`, null, 'DELETE').catch(() => undefined);
console.log('ORCA27_REVOGACAO_E2E_OK');
