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
// Com FFCM_TOKEN_LOCAL=true (pilha ES256, validade curta), também a renovação do item 32:
// 1b. POST /api/auth/renovar gira o refresh da sessão real (cookie HttpOnly) e a sessão segue;
//     recusa x-sessao alheia e origem alheia sem girar;
// 3b. depois de revogar_conta_gerenciada (#252), a renovação é recusada e apaga o cookie.
// Capturas (FFCM_E2E_EVIDENCIAS) da tela Acessos a 390 e 1440 px: linha revogada e diálogo.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { createChunks, stringToBase64URL } from '@supabase/ssr';
import {
  cabecalhoAssinaturaProxy,
  derivarSegredoDoPrefixo,
  prefixoDaAssinatura,
  variavelAssinaturaProxy,
} from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { assinarComoNetlify } from '../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { cookiesDaSessao, criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_SUPABASE_AUTH_SECRET_KEY: chaveServico,
  FFCM_PILHA_PROJETO: projeto = 'ffcmapp',
  FFCM_SERVIDOR_LOCAL_PORTA: porta = '55427',
  FFCM_E2E_EVIDENCIAS: evidencias,
  FFCM_TOKEN_LOCAL: tokenLocal,
} = process.env;
const renovacaoLocal = tokenLocal === 'true';
// Token da pilha com menos de 180 s de vida: a renovação gira. Com folga (R3-2), não gira,
// mas confere a sessão no banco e recusa a revogada do mesmo jeito.
const tokenCurto = Number(process.env.FFCM_PILHA_JWT_EXPIRY ?? 3600) < 180;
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
const rpcCom = (token, nome, corpo) =>
  fetch(`${supabaseUrl}/rest/v1/rpc/${nome}`, {
    method: 'POST',
    headers: {
      apikey: anon,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Content-Profile': 'api',
    },
    body: JSON.stringify(corpo),
  }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));
/** A entrada como `/api/auth/interno` faz (essa rota fica na Edge `auth`, fora da agregadora
 *  servida pela pilha): senha no GoTrue real, admissão pela RPC real e cookies gravados pelo SDK. */
const entrar = async () => {
  const tokens = await senhaDireta();
  if (tokens.status !== 200) return { status: tokens.status, tokens };
  const admissao = await rpcCom(tokens.json.access_token, 'admitir_sessao_interna_nativa', {
    p_request_id: crypto.randomUUID(),
  });
  if (!admissao.json) return { status: 401, tokens, admissao };
  // A sessão real do GoTrue, refresh incluído, no formato do `@supabase/ssr`: é o que
  // `/api/auth/interno` grava e o que a renovação gira.
  const cookies = createChunks(
    `ffcm-auth-${fluxoConta}`,
    `base64-${stringToBase64URL(JSON.stringify(tokens.json))}`,
  );
  return {
    status: 200,
    tokens,
    headers: {
      Cookie: cookies.map(({ name, value }) => `${name}=${value}`).join('; '),
      'X-Sessao': admissao.json.session_id,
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

// A fixture `plano.sql` grava as contas Família gerenciadas com envelope vazio (`{}`), que a lista
// de Acessos não abre (falha fechada, já na main). Envelopes fictícios válidos só nesta pilha.
for (const linha of sql(
  `select operacao_id from identidade.acesso_gerenciado where nome_cifrado='{}'::jsonb`,
)
  .split('\n')
  .filter(Boolean)) {
  const aadFixture = (campo) => ({
    tabela: 'identidade.acesso_gerenciado',
    registro_id: linha,
    campo,
    formato: 1,
  });
  const nomeFixture = textoSql(
    JSON.stringify(await cifra.cifrar('Família Fictícia', aadFixture('nome'))),
  );
  const emailFixture = textoSql(
    JSON.stringify(
      await cifra.cifrar(`familia-${linha.slice(-4)}@example.test`, aadFixture('email')),
    ),
  );
  sql(
    `update identidade.acesso_gerenciado set nome_cifrado=${nomeFixture}, email_cifrado=${emailFixture} where operacao_id='${linha}'`,
  );
}

// 1. A conta entra e a sessão vale.
const primeira = await entrar();
assert.equal(primeira.status, 200, JSON.stringify(primeira));
const conta = primeira.headers;
assert.equal((await pedir('/api/sessao', conta)).status, 200);
const tokensDiretos = primeira.tokens;
console.log(
  '1. conta interna entrou (senha no GoTrue + admissão) e a sessão vale em /api/sessao (200)',
);

/** Aplica os `Set-Cookie` da resposta ao cabeçalho `Cookie` de quem pediu. */
function aplicarCookies(headers, resposta) {
  const atuais = new Map(
    headers.Cookie.split('; ').map((par) => [
      par.slice(0, par.indexOf('=')),
      par.slice(par.indexOf('=') + 1),
    ]),
  );
  for (const cookie of resposta.headers.getSetCookie()) {
    const [par] = cookie.split('; ');
    const nome = par.slice(0, par.indexOf('='));
    if (/Max-Age=0/i.test(cookie)) atuais.delete(nome);
    else atuais.set(nome, par.slice(par.indexOf('=') + 1));
  }
  headers.Cookie = [...atuais].map(([n, v]) => `${n}=${v}`).join('; ');
}
/** `POST /api/auth/renovar` direto na Edge `auth` (Deno à parte), assinado como a regra
 *  `/api/auth/*` da Netlify; o servidor local só encaminha à agregadora. */
async function renovarAcesso(headers) {
  const base = process.env.FFCM_PROVA_AUTH_BASE;
  assert.ok(base, 'FFCM_PROVA_AUTH_BASE: rode pelo revogar-conta.sh com FFCM_TOKEN_LOCAL=true');
  const assinatura = await assinarComoNetlify(
    { site_url: origem },
    {
      segredo: await derivarSegredoDoPrefixo(
        process.env[variavelAssinaturaProxy],
        'auth',
        prefixoDaAssinatura('/api/auth/renovar'),
      ),
    },
  );
  const resposta = await fetch(`${base}/auth/api/auth/renovar`, {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
      [cabecalhoAssinaturaProxy]: assinatura,
      'x-region': 'sa-east-1',
    },
    body: '{}',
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
}
if (renovacaoLocal) {
  const alheia = await renovarAcesso({ ...conta, 'X-Sessao': sessao(2) });
  assert.equal(alheia.status, 401, JSON.stringify(alheia.json));
  assert.deepEqual(alheia.resposta.headers.getSetCookie(), []);
  const origemAlheia = await renovarAcesso({ ...conta, Origin: 'https://exemplo.invalid' });
  assert.equal(origemAlheia.status, 422, JSON.stringify(origemAlheia.json));
  const renovacao = await renovarAcesso(conta);
  assert.equal(renovacao.status, 200, JSON.stringify(renovacao.json));
  assert.equal(renovacao.json.dados.renovado, tokenCurto);
  assert.equal(JSON.stringify(renovacao.json).includes(tokensDiretos.json.refresh_token), false);
  const gravados = renovacao.resposta.headers.getSetCookie();
  assert.equal(gravados.length > 0, tokenCurto);
  for (const c of gravados) assert.match(c, /HttpOnly/);
  // A admissão depois do giro deixa o evento de auditoria da rota, permitido.
  assert.equal(
    sql(
      `select count(*) from auditoria.evento where acao='consultar_sessao_pedido' and rota='POST /api/auth/renovar' and resultado='permitido' and ator_usuario_id='${usuarioConta}'`,
    ),
    '1',
  );
  aplicarCookies(conta, renovacao.resposta);
  assert.equal((await pedir('/api/sessao', conta)).status, 200);
  console.log(
    `1b. renovação (item 32): x-sessao alheia ${alheia.status} e origem alheia ${origemAlheia.status} sem girar; ${tokenCurto ? 'giro 200 com cookie HttpOnly' : 'com folga 200 sem girar, sessão conferida no banco'} e a sessão segue (200)`,
  );
}

// 2. Negativos.
const admin = await equipe(1);
const cm = await equipe(2);
const revogar = (headers, motivo = 'Desligamento fictício da prova') =>
  pedir(`/api/acessos/operacoes/${operacao}`, headers, { acao: 'revogar', motivo });
for (const [rotulo, headers, esperado] of [
  ['CM/profissional', cm.headers, 403],
  ['a própria conta', conta, 403],
  ['origem alheia', { ...admin.headers, Origin: 'https://exemplo.invalid' }, [403, 422]],
  ['sem sessão', { Origin: origem }, [401, 422]],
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
  '2. negativos: CM 403, própria conta 403, origem alheia recusada, sem sessão recusado; nada mudou',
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
const direta = await senhaDireta();
assert.notEqual(direta.status, 200, `GoTrue direto: ${JSON.stringify(direta.json)}`);
// O JWT ainda não expirado da sessão derrubada não é readmitido nem lê sessão.
const readmissao = await rpcCom(tokensDiretos.json.access_token, 'admitir_sessao_interna_nativa', {
  p_request_id: crypto.randomUUID(),
});
assert.equal(readmissao.json, null, JSON.stringify(readmissao));
console.log(
  `3. revogada (200): sessão ativa 401 na hora, renovação ${renovar.status}, senha no GoTrue ${direta.status} (${direta.json?.error_code ?? direta.json?.code ?? ''}), JWT antigo não readmitido`,
);
if (renovacaoLocal) {
  const depois = await renovarAcesso(conta);
  assert.equal(depois.status, 401, JSON.stringify(depois.json));
  const apagados = depois.resposta.headers.getSetCookie();
  assert.ok(
    apagados.some((c) => c.startsWith(`ffcm-auth-${fluxoConta}=`) && /Max-Age=0/i.test(c)),
    JSON.stringify(apagados),
  );
  console.log(
    `3b. depois de revogar_conta_gerenciada: renovação 401 e cookie da sessão apagado (${tokenCurto ? 'ramo que gira' : 'ramo com folga, token ainda vigente'})`,
  );
}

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
// Recusas de CM e da própria conta param no servidor, antes do banco (como na criação de
// acesso); a auditoria de recusa NO banco é provada no SQL (fase A).
console.log(
  '4. lista com quem, quando e motivo (sem envelope); auditoria permitida com motivo cifrado',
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
      await expect(
        pagina.getByText('Iara Profissional Fictícia').filter({ visible: true }).first(),
      ).toBeVisible();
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
  await expect(
    pagina.getByText('Motivo: Desligamento fictício da prova').filter({ visible: true }).first(),
  ).toBeVisible();
});
await capturar('dialogo-reativar', async (pagina) => {
  await pagina
    .getByRole('button', { name: 'Reativar acesso de Iara Profissional Fictícia' })
    .filter({ visible: true })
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
assert.equal(segunda.status, 200, JSON.stringify(segunda));
assert.equal((await pedir('/api/sessao', segunda.headers)).status, 200);
console.log('5. reativada (200): a sessão antiga continua 401; a mesma senha entra de novo (200)');
await capturar('reativada', async (pagina) => {
  await expect(
    pagina
      .getByRole('button', { name: 'Revogar acesso de Iara Profissional Fictícia' })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

// A última Administradora (inclusive a própria) e a conta técnica são provadas no SQL
// (supabase/tests/revogar_conta_gerenciada_producao.sql, fase E): na pilha, tornar a
// Administradora fictícia uma conta gerenciada quebraria a própria entrada Google dela.
await gotrue(`/admin/users/${usuarioConta}`, null, 'DELETE').catch(() => undefined);
console.log('ORCA27_REVOGACAO_E2E_OK');
