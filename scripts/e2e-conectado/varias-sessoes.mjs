// Várias sessões por conta (change `varias-sessoes`) · prova conectada: GoTrue real, Edge `auth`
// real (entrada e saída), agregadora `api`, servidor local com o build do web e navegadores
// Playwright em contextos separados (cada contexto é um aparelho; duas páginas no mesmo contexto
// são duas abas do mesmo navegador). Rodar só pela pilha descartável
// (scripts/e2e-conectado/varias-sessoes.sh). Dados fictícios.
//
// 1. A conta interna entra numa aba (A1); a segunda aba do MESMO navegador entra (A2) com o
//    cookie da primeira no pedido, e a resposta não expira o cookie da primeira. Outro aparelho
//    (B) entra. As três abas mostram "Seu dia".
// 2. A aba A1 sai: ela e sua duplicata voltam à entrada; A2 e B continuam.
// 3. Um cookie descartado pelo orçamento encerra a sessão correspondente. Duas entradas
//    concorrentes acima do teto encerram e auditam a mais antiga (A2); B continua.
// 4. A Administradora revoga a conta: B e D caem no pedido seguinte.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium, expect } from '@playwright/test';
import {
  cookiesDaSessao,
  lerTokensDoCookie,
} from '../../netlify/functions/_shared/auth-nativo/sessao-cookie.ts';
import {
  cabecalhoAssinaturaProxy,
  derivarSegredoDoPrefixo,
  prefixoDaAssinatura,
  variavelAssinaturaProxy,
} from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { assinarComoNetlify } from '../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia, jwtDaPessoa } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_SUPABASE_AUTH_SECRET_KEY: chaveServico,
  FFCM_PILHA_PROJETO: projeto = 'ffcmapp',
  FFCM_PROVA_AUTH_BASE: baseAuth,
  FFCM_PROVA_ORIGEM: origem,
  FFCM_TOKEN_LOCAL: tokenLocal,
} = process.env;
assert.ok(supabaseUrl && anon && segredoJwt && chaveServico && baseAuth && origem);
assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1', 'Só contra a pilha local.');
assert.equal(new URL(origem).hostname, 'localhost', 'Só contra o servidor local.');
const email = 'profissional-varias-sessoes-e2e@example.test';
const senha = 'senha-ficticia-varias-sessoes-e2e!';
const operacao = crypto.randomUUID();
const fluxo = (letra) => letra.repeat(22);

const psql = [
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
];
const sql = (entrada) => execFileSync('docker', psql, { input: entrada, encoding: 'utf8' }).trim();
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
const envelope = async (valor, campo) =>
  textoSql(
    JSON.stringify(
      await cifra.cifrar(valor, {
        tabela: 'identidade.acesso_gerenciado',
        registro_id: operacao,
        campo,
        formato: 1,
      }),
    ),
  );

const assinaturaAuth = async (caminho) =>
  assinarComoNetlify(
    { site_url: origem },
    {
      segredo: await derivarSegredoDoPrefixo(
        process.env[variavelAssinaturaProxy],
        'auth',
        prefixoDaAssinatura(caminho),
      ),
    },
  );
/** Pedido à Edge `auth` (Deno à parte), assinado como a regra `/api/auth/*` da Netlify. */
async function pedirAuth(caminho, headers, corpo) {
  const resposta = await fetch(`${baseAuth}/auth${caminho}`, {
    method: 'POST',
    headers: {
      ...headers,
      Origin: origem,
      'Content-Type': 'application/json',
      [cabecalhoAssinaturaProxy]: await assinaturaAuth(caminho),
      'x-region': 'sa-east-1',
    },
    body: JSON.stringify(corpo),
    redirect: 'manual',
  });
  return { status: resposta.status, json: await resposta.json().catch(() => null), resposta };
}
/** `Set-Cookie` da resposta → cookies vigentes (nome → valor) e nomes expirados. */
function lerSetCookie(resposta) {
  const gravados = new Map();
  const expirados = [];
  for (const cookie of resposta.headers.getSetCookie()) {
    const [par] = cookie.split('; ');
    const nome = par.slice(0, par.indexOf('='));
    if (/Max-Age=0/i.test(cookie)) expirados.push(nome);
    else gravados.set(nome, par.slice(par.indexOf('=') + 1));
  }
  return { gravados, expirados };
}
const cabecalhoCookie = (cookies) => [...cookies].map(([n, v]) => `${n}=${v}`).join('; ');
const cabecalhosDaAba = (aba) => ({
  Cookie: cabecalhoCookie(aba.cookies),
  'x-fluxo': aba.fluxo,
  'x-sessao': aba.sessionId,
});
/** A entrada real: `POST /api/auth/interno` na Edge `auth`, com os cookies que o navegador
 *  já tem. Devolve a sessão admitida e os cookies da aba nova. */
async function entrar(f, cookiesDoNavegador = new Map()) {
  const r = await pedirAuth(
    '/api/auth/interno',
    {
      'x-fluxo': f,
      ...(cookiesDoNavegador.size ? { Cookie: cabecalhoCookie(cookiesDoNavegador) } : {}),
    },
    { email, senha },
  );
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const { gravados, expirados } = lerSetCookie(r.resposta);
  assert.ok([...gravados.keys()].some((n) => n.startsWith(`ffcm-auth-${f}`)));
  return { sessionId: r.json.dados.session_id, fluxo: f, cookies: gravados, expirados };
}

const navegador = await chromium.launch();
const aparelho = async (...abas) => {
  const contexto = await navegador.newContext({ locale: 'pt-BR', serviceWorkers: 'block' });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  const paginas = [];
  for (const aba of abas) {
    await contexto.addCookies(
      [...aba.cookies].map(([name, value]) => ({ name, value, url: origem })),
    );
    const pagina = await contexto.newPage();
    await pagina.addInitScript(
      ({ f, sid }) => {
        sessionStorage.setItem('modo-acesso', 'interno');
        sessionStorage.setItem('fluxo-interno', f);
        sessionStorage.setItem('sessao-interno', sid);
      },
      { f: aba.fluxo, sid: aba.sessionId },
    );
    paginas.push(pagina);
  }
  return paginas;
};
const seuDia = (pagina) => pagina.getByRole('heading', { level: 1, name: 'Seu dia', exact: true });
/** Abre (ou recarrega) a aba e espera a resposta de `/api/sessao`. */
async function abrir(pagina) {
  const resposta = pagina.waitForResponse((r) => new URL(r.url()).pathname === '/api/sessao');
  if (pagina.url().startsWith(origem)) await pagina.reload();
  else await pagina.goto(`${origem}/`);
  return (await resposta).status();
}
async function dentro(pagina, rotulo) {
  assert.equal(await abrir(pagina), 200, `${rotulo}: /api/sessao`);
  await expect(seuDia(pagina), rotulo).toBeVisible();
}
async function fora(pagina, rotulo) {
  assert.equal(await abrir(pagina), 401, `${rotulo}: /api/sessao`);
  await expect(seuDia(pagina), rotulo).toHaveCount(0);
}
const vigentes = (usuario) =>
  Number(
    sql(
      `select count(*) from identidade.sessao where usuario_id='${usuario}' and revogada_em is null and encerrada_em is null`,
    ),
  );

try {
  // Conta interna ativa (profissional): estado final do caminho de Acessos.
  sql(`insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
values (gen_random_uuid(),'ffcm.acessos.ativo','true','booleano','Prova várias sessões','servidor')
on conflict (chave) do update set valor='true';`);
  const criado = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      apikey: chaveServico,
      Authorization: `Bearer ${chaveServico}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      password: senha,
      email_confirm: true,
      app_metadata: { ffcm_provisionamento_id: operacao },
    }),
  }).then(async (r) => ({ status: r.status, json: await r.json() }));
  assert.equal(criado.status, 200, JSON.stringify(criado.json));
  const usuario = criado.json.id;
  sql(`begin;
insert into public.usuario(id,perfil) values('${usuario}','profissional');
insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,criado_por_usuario_id,motivo_cifrado,vinculada_em)
 values('${operacao}',${await envelope(email, 'email')},identidade.email_auth_hmac_nativo('${usuario}'),'profissional','interno','vinculada','${usuario}','${pessoa(1)}',${await envelope('Prova', 'motivo')},clock_timestamp());
insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,funcao,metodo,estado,concessao_id,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
 values('${operacao}','${usuario}',${await envelope('Iara Profissional Fictícia', 'nome')},${await envelope(email, 'email')},${await envelope('Prova', 'motivo')},
 identidade.email_auth_hmac_nativo('${usuario}'),'profissional','interno','ativo','${operacao}','${pessoa(1)}','e2e-varias-${operacao}','${'v'.repeat(43)}');
commit;`);

  // 1. Duas abas do mesmo navegador e outro aparelho.
  const a1 = await entrar(fluxo('A'));
  const a2 = await entrar(fluxo('Q'), a1.cookies);
  const daPrimeira = [...a1.cookies.keys()];
  assert.deepEqual(
    a2.expirados.filter((n) => daPrimeira.includes(n)),
    [],
    'a segunda entrada expirou o cookie da primeira aba',
  );
  const b = await entrar(fluxo('B'));
  assert.equal(new Set([a1.sessionId, a2.sessionId, b.sessionId]).size, 3);
  assert.equal(vigentes(usuario), 3);
  if (tokenLocal === 'true') {
    const renovar = (headers) => pedirAuth('/api/auth/renovar', headers, {});
    const alheia = await renovar({ ...cabecalhosDaAba(b), 'x-sessao': a2.sessionId });
    assert.equal(alheia.status, 401, 'B não renova a sessão de A2');
    assert.deepEqual(alheia.resposta.headers.getSetCookie(), [], 'B mantém o próprio cookie');
    const renovacao = await renovar(cabecalhosDaAba(b));
    assert.equal(renovacao.status, 200, JSON.stringify(renovacao.json));
    if (process.env.FFCM_PILHA_JWT_EXPIRY === '175')
      assert.equal(renovacao.json.dados.renovado, true, 'o refresh de B foi girado');
    const { gravados } = lerSetCookie(renovacao.resposta);
    if (gravados.size) b.cookies = gravados;
    console.log('1b. token local: B renova a própria sessão e o alvo de A2 é recusado');
  }
  const [abaA1, abaA2, copiaA1] = await aparelho(a1, a2, a1);
  const [abaB] = await aparelho(b);
  await dentro(abaA1, 'A1');
  await dentro(copiaA1, 'outra aba da sessão A1');
  await dentro(abaA2, 'A2');
  await dentro(abaB, 'B');
  console.log(
    '1. duas abas do mesmo navegador (a 2ª entrada não expira o cookie da 1ª) e outro aparelho: as três em "Seu dia"',
  );

  // 2. A1 sai pela rota real; só ela cai.
  const negativa = await pedirAuth(
    '/api/sessao/sair',
    {
      ...cabecalhosDaAba(a1),
      'x-sessao': b.sessionId,
    },
    {},
  );
  assert.equal(negativa.status, 401, 'o cookie de A1 não encerra a sessão de B');
  await dentro(abaB, 'B depois da tentativa de A1 encerrar B');
  const saida = await pedirAuth('/api/sessao/sair', cabecalhosDaAba(a1), {});
  assert.equal(saida.status, 200, JSON.stringify(saida.json));
  await fora(abaA1, 'A1 depois de sair');
  await fora(copiaA1, 'outra aba da sessão A1 depois de sair');
  await dentro(abaA2, 'A2 depois de A1 sair');
  await dentro(abaB, 'B depois de A1 sair');
  assert.equal(vigentes(usuario), 2);
  console.log(
    '2. A1 e sua duplicata voltam à entrada; A2 e B seguem. A1 não pode encerrar B (401)',
  );

  // 3a. Reproduz um cookie de perfil grande com os tokens reais de C. Ao descartá-lo, a
  // Edge precisa encerrar apenas C no banco e deixar B no outro navegador.
  const c = await entrar(fluxo('C'));
  const nomeC = `ffcm-auth-${c.fluxo}`;
  const tokensC = await lerTokensDoCookie(c.cookies, nomeC);
  assert.ok(tokensC);
  const cookieGrande = new Map(
    cookiesDaSessao(
      nomeC,
      {
        access_token: tokensC.accessToken,
        refresh_token: tokensC.refreshToken,
        expires_at: Math.floor(Date.now() / 1000) + 175,
        user: { user_metadata: { prova: 'x'.repeat(6_400) } },
      },
      [],
    ).map(({ name, value }) => [name, value]),
  );
  const d = await entrar(fluxo('D'), cookieGrande);
  assert.deepEqual(
    new Set(d.expirados.filter((nome) => cookieGrande.has(nome))),
    new Set(cookieGrande.keys()),
  );
  assert.equal(vigentes(usuario), 3);
  assert.equal(
    sql(
      `select count(*) from auditoria.evento where acao='encerrar_sessao_nativa' and ator_usuario_id='${usuario}' and objeto_id='${c.sessionId}'`,
    ),
    '1',
  );
  await dentro(abaB, 'B depois do descarte de C');
  console.log('3a. o cookie de C excede o orçamento; a sessão C é encerrada e B segue');

  // 3b. Com A2, B, D e E, duas entradas concorrentes passam pelo teto de cinco.
  await entrar(fluxo('E'));
  await Promise.all([entrar(fluxo('F')), entrar(fluxo('G'))]);
  assert.equal(vigentes(usuario), 5);
  assert.equal(
    sql(
      `select encerrada_em is not null from identidade.sessao where session_id='${a2.sessionId}'`,
    ),
    't',
  );
  assert.equal(
    sql(
      `select count(*) from auditoria.evento where acao='encerrar_sessao_excedente' and ator_usuario_id='${usuario}' and objeto_id='${a2.sessionId}'`,
    ),
    '1',
  );
  await fora(abaA2, 'A2 depois do teto');
  await dentro(abaB, 'B depois do teto');
  console.log(
    '3b. teto: entradas concorrentes encerram e auditam a mais antiga (A2); B segue e restam 5',
  );

  const sessoesNoTeto = () =>
    sql(`select string_agg(session_id::text, ',' order by session_id)
    from identidade.sessao where usuario_id='${usuario}' and revogada_em is null and encerrada_em is null`);
  async function definirMetadadosAuth(tamanho) {
    const resposta = await fetch(`${supabaseUrl}/auth/v1/admin/users/${usuario}`, {
      method: 'PUT',
      headers: {
        apikey: chaveServico,
        Authorization: `Bearer ${chaveServico}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ user_metadata: { prova: 'x'.repeat(tamanho) } }),
    });
    assert.equal(resposta.status, 200);
  }
  const antesDaRecusa = sessoesNoTeto();
  // JWT ainda abaixo dos limites do Auth, porém o cookie contém JWT e objeto user.
  await definirMetadadosAuth(3_900);
  const grandeDemais = await pedirAuth(
    '/api/auth/interno',
    { 'x-fluxo': fluxo('L') },
    { email, senha },
  );
  assert.equal(grandeDemais.status, 503);
  assert.deepEqual(grandeDemais.resposta.headers.getSetCookie(), []);
  assert.equal(
    sessoesNoTeto(),
    antesDaRecusa,
    'a entrada recusada preserva as cinco sessões do app',
  );
  assert.equal(vigentes(usuario), 5);
  await definirMetadadosAuth(0);
  console.log('3c. entrada com cookie excessivo não admite nem derruba as cinco sessões vigentes');

  // 4. A Administradora revoga a conta: B e D caem no pedido seguinte.
  const [abaD] = await aparelho(d);
  await dentro(abaD, 'D antes da revogação');
  const admin = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, 1, {
    fluxo: fluxo('Z'),
  });
  sql(
    "update identidade.configuracao_sistema set valor='true' where chave='ffcm.avisos_aparelho.ativo'",
  );
  const tokenB = await lerTokensDoCookie(b.cookies, `ffcm-auth-${b.fluxo}`);
  assert.ok(tokenB);
  // Detém as mesmas primeiras linhas que a revogação. Uma mutação de avisos
  // já em espera precisa deixar livre a sessão que a revogação vai encerrar.
  const trava = spawn('docker', psql, { stdio: ['pipe', 'pipe', 'inherit'] });
  const fimDaTrava = once(trava, 'close');
  const travada = new Promise((resolver, rejeitar) => {
    trava.stdout.on('data', (dados) => {
      if (String(dados).includes('VS_TRAVA_CONTA')) resolver();
    });
    fimDaTrava.then(() => rejeitar(new Error('A trava da fixture foi encerrada cedo')), rejeitar);
  });
  trava.stdin.write(`begin;
    select 1 from identidade.acesso_gerenciado where operacao_id='${operacao}' for update;
    select 1 from public.usuario where id='${usuario}' for update;
    select 'VS_TRAVA_CONTA';\n`);
  const revogar = () =>
    fetch(`${origem}/api/acessos/operacoes/${operacao}`, {
      method: 'POST',
      headers: {
        Cookie: admin.cabecalhoCookie,
        'X-Sessao': sessao(1),
        'X-Fluxo': fluxo('Z'),
        Origin: origem,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ acao: 'revogar', motivo: 'Desligamento fictício da prova' }),
    }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));
  await travada;
  const mutacaoAvisos = fetch(`${supabaseUrl}/rest/v1/rpc/avisos_aparelho`, {
    method: 'POST',
    headers: {
      apikey: anon,
      Authorization: `Bearer ${tokenB.accessToken}`,
      'Content-Profile': 'api',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      p_sessao_id: b.sessionId,
      p_request_id: crypto.randomUUID(),
      p_acao: 'inscrever',
      p_inscricao: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/varias-sessoes-concorrente-fixture',
        p256dh: `B${'A'.repeat(86)}`,
        segredo: 'Q'.repeat(22),
      },
    }),
  });
  const pedidoRevogacao = revogar();
  try {
    await expect
      .poll(
        () =>
          sql(`select count(*) from pg_stat_activity where pid<>pg_backend_pid()
      and wait_event_type='Lock'
      and query ilike any(array['%avisos_aparelho%', '%revogacao_acesso_gerenciado_privado%'])`),
        { timeout: 3_000 },
      )
      .toBe('2');
    trava.stdin.end(`select 1 from identidade.sessao where session_id='${b.sessionId}' for update nowait;
rollback;
`);
  } finally {
    if (!trava.stdin.writableEnded) trava.stdin.end('rollback;\n');
  }
  assert.deepEqual(await fimDaTrava, [0, null], 'a sessão esperava atrás da conta e estava livre');
  const [revogada, avisos] = await Promise.all([pedidoRevogacao, mutacaoAvisos]);
  assert.equal(avisos.status, 200);
  const resultadoAvisos = await avisos.json();
  assert.ok(
    resultadoAvisos.inscrito === true || resultadoAvisos.erro?.codigo === 'nao_autenticado',
  );
  console.log('4a. inscrição concorrente aguarda a conta antes da sessão e a revogação conclui');
  assert.equal(revogada.status, 200, JSON.stringify(revogada.json));
  assert.equal(revogada.json.dados.estado, 'revogado');
  await fora(abaB, 'B depois da revogação');
  await fora(abaD, 'D depois da revogação');
  if (tokenLocal === 'true') {
    const renovacao = await pedirAuth('/api/auth/renovar', cabecalhosDaAba(b), {});
    assert.equal(renovacao.status, 401, 'B revogada não renova');
  }
  assert.equal(vigentes(usuario), 0);
  console.log('4. revogação da conta: B e D (aparelhos diferentes) caem no pedido seguinte');

  // Trilha: cada entrada, a saída e o encerramento pelo teto ficaram auditados.
  const trilha = sql(
    `select string_agg(acao||':'||n, ',' order by acao) from (select acao, count(*) n from auditoria.evento
     where ator_usuario_id='${usuario}' and acao in ('admitir_sessao_gerenciada','encerrar_sessao_nativa','encerrar_sessao_excedente')
     group by acao) x`,
  );
  assert.equal(
    trilha,
    'admitir_sessao_gerenciada:8,encerrar_sessao_excedente:1,encerrar_sessao_nativa:2',
  );
  console.log(`   trilha de auditoria da conta: ${trilha}`);

  // A partir daqui o jar é do Chromium. As três submissões simultâneas passam pelo
  // cliente web real. A fixture aumenta cada sessão para forçar a poda no terceiro login.
  const reativada = await fetch(`${origem}/api/acessos/operacoes/${operacao}`, {
    method: 'POST',
    headers: {
      Cookie: admin.cabecalhoCookie,
      'X-Sessao': sessao(1),
      'X-Fluxo': fluxo('Z'),
      Origin: origem,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      acao: 'reativar',
      motivo: 'Reativação fictícia para o jar compartilhado',
    }),
  });
  assert.equal(reativada.status, 200);
  const medida = await entrar(fluxo('P'));
  assert.equal((await pedirAuth('/api/sessao/sair', cabecalhosDaAba(medida), {})).status, 200);
  // O metadado fictício aparece no JWT e no objeto user. O formato codifica os dois
  // em base64 no cookie. Alvo intermediário para caberem dois fluxos e nunca três.
  const enchimento = Math.max(0, Math.ceil((4_240 - cabecalhoCookie(medida.cookies).length) / 3.1));
  await definirMetadadosAuth(enchimento);

  const jar = await navegador.newContext({
    locale: 'pt-BR',
    serviceWorkers: 'block',
    viewport: { width: 390, height: 844 },
  });
  const entradas = [];
  let emVoo = 0;
  let maxEmVoo = 0;
  let retornoGooglePostado = false;
  const renovacoesNoJar = new Set();
  let liberarSaida;
  const atrasarSaida = new Promise((liberar) => {
    liberarSaida = liberar;
  });
  let saidaChegou = false;
  await jar.route('**/*', async (rota) => {
    const pedido = rota.request();
    const url = new URL(pedido.url());
    if (url.origin !== origem) return rota.abort();
    if (
      ![
        '/api/auth/interno',
        '/api/auth/renovar',
        '/api/sessao/sair',
        '/api/auth/callback',
      ].includes(url.pathname)
    )
      return rota.continue();
    const headers = await pedido.allHeaders();
    if (pedido.method() === 'POST') {
      emVoo++;
      maxEmVoo = Math.max(maxEmVoo, emVoo);
    }
    try {
      if (url.pathname === '/api/sessao/sair') {
        saidaChegou = true;
        await atrasarSaida;
      }
      const resposta = await rota.fetch({
        url: `${baseAuth}/auth${url.pathname}${url.search}`,
        headers: {
          ...headers,
          [cabecalhoAssinaturaProxy]: await assinaturaAuth(url.pathname),
          'x-region': 'sa-east-1',
        },
        maxRedirects: 0,
      });
      if (url.pathname === '/api/auth/callback' && pedido.method() === 'GET') {
        assert.equal(resposta.status(), 303);
        assert.ok(!resposta.headers()['content-type']?.includes('text/html'));
        assert.equal(resposta.headers().location, `/retorno-google.html?fluxo=${fluxo('X')}#`);
      }
      if (url.pathname === '/api/auth/callback' && pedido.method() === 'POST') {
        assert.ok(headers.cookie?.includes(`ffcm-retorno-google-${headers['x-fluxo']}=`));
        assert.equal(url.search, '');
        assert.equal(resposta.headers().location, `/?fluxo=${fluxo('X')}#`);
        retornoGooglePostado = true;
      }
      if (url.pathname === '/api/auth/renovar' && resposta.status() === 200) {
        assert.equal(headers['x-ffcm-cookies-coordenados'], '1');
        renovacoesNoJar.add(headers['x-fluxo']);
      }
      if (url.pathname === '/api/sessao/sair')
        assert.equal(headers['x-ffcm-cookies-coordenados'], '1');
      if (url.pathname === '/api/auth/interno') {
        assert.equal(headers['x-ffcm-cookies-coordenados'], '1');
        assert.equal(resposta.status(), 200);
        entradas.push({ fluxo: headers['x-fluxo'], pagina: pedido.frame().page() });
      }
      await rota.fulfill({ response: resposta });
    } finally {
      if (pedido.method() === 'POST') emVoo--;
    }
  });

  async function prepararEntrada() {
    const pagina = await jar.newPage();
    await pagina.clock.install();
    await pagina.goto(origem);
    assert.equal(await pagina.evaluate(() => typeof navigator.locks?.request), 'function');
    await pagina.locator('#acesso-interno > summary').click();
    await pagina.locator('#interno-email').fill(email);
    await pagina.locator('#interno-senha').fill(senha);
    return pagina;
  }
  const paginas = await Promise.all(Array.from({ length: 3 }, prepararEntrada));
  const enviarEntrada = (pagina) =>
    pagina.locator('#interno-login-form button[type=submit]').click();
  await Promise.all(paginas.map(enviarEntrada));
  await expect.poll(() => entradas.length).toBe(3);
  assert.equal(maxEmVoo, 1, 'mutações de sessões serializadas pelo navegador');
  async function verificarJar() {
    const cookies = (await jar.cookies(origem)).filter(({ name }) => name.startsWith('ffcm-auth-'));
    assert.ok(cabecalhoCookie(cookies.map(({ name, value }) => [name, value])).length <= 10_240);
    return new Set(cookies.map(({ name }) => name.split('.')[0]));
  }
  const preservadas = await verificarJar();
  assert.deepEqual(
    preservadas,
    new Set(entradas.slice(-2).map(({ fluxo }) => `ffcm-auth-${fluxo}`)),
  );
  const abaVigente = entradas.at(-1).pagina;
  await abaVigente.bringToFront();
  await expect(seuDia(abaVigente)).toBeVisible();
  console.log(
    '5. jar compartilhado: três logins da interface foram serializados, os dois recentes cabem',
  );

  if (tokenLocal === 'true') {
    const anterior = entradas.at(-2).pagina;
    await anterior.bringToFront();
    await expect(seuDia(anterior)).toBeVisible();
    await Promise.all([anterior, abaVigente].map((pagina) => pagina.clock.fastForward(15_100)));
    await expect.poll(() => renovacoesNoJar.size).toBe(2);
    assert.equal(maxEmVoo, 1, 'o renovador real usa a fila do aplicativo');
    assert.deepEqual(await verificarJar(), preservadas);
  }
  const sessaoSaindo = entradas.at(-1).fluxo;
  const novoLogin = await prepararEntrada();
  await abaVigente.bringToFront();
  await abaVigente.getByRole('button', { name: 'Mais', exact: true }).click();
  await abaVigente.getByRole('button', { name: 'Sair', exact: true }).click();
  try {
    await expect.poll(() => saidaChegou).toBe(true);
    await enviarEntrada(novoLogin);
    await expect
      .poll(() =>
        novoLogin.evaluate(async () =>
          (await navigator.locks.query()).pending.some(
            (lock) => lock.name === 'ffcm-cookies-sessao',
          ),
        ),
      )
      .toBe(true);
    assert.equal(entradas.length, 3, 'entrada aguarda a resposta da saída');
  } finally {
    liberarSaida();
  }
  await expect(abaVigente.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await expect.poll(() => entradas.length).toBe(4);
  assert.ok(!(await verificarJar()).has(`ffcm-auth-${sessaoSaindo}`));
  await novoLogin.bringToFront();
  await expect(seuDia(novoLogin)).toBeVisible();
  assert.equal((await verificarJar()).size, 2);
  console.log(
    tokenLocal === 'true'
      ? '6. renovação e saída preservam o orçamento e a sessão do novo login'
      : '6. a saída preserva o orçamento e a sessão do novo login',
  );
  // A mesma fixture usada pela prova de identidade simula exclusivamente o
  // resultado do provedor. A Edge, PKCE e a concessão executam de verdade.
  const fluxoGoogle = fluxo('X');
  const inicioGoogle = await fetch(`${baseAuth}/auth/api/auth/google`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      Origin: origem,
      'Content-Type': 'application/x-www-form-urlencoded',
      [cabecalhoAssinaturaProxy]: await assinaturaAuth('/api/auth/google'),
      'x-region': 'sa-east-1',
    },
    body: new URLSearchParams({ fluxo: fluxoGoogle }),
  });
  assert.equal(inicioGoogle.status, 303);
  const autorizar = new URL(inicioGoogle.headers.get('location'));
  const desafio = autorizar.searchParams.get('code_challenge');
  assert.ok(/^[A-Za-z0-9_-]{43}$/.test(desafio ?? ''));
  const codigoGoogle = crypto.randomUUID();
  sql(`insert into auth.flow_state
    (id, user_id, auth_code, code_challenge_method, code_challenge, provider_type,
     provider_access_token, provider_refresh_token, authentication_method,
     created_at, updated_at, auth_code_issued_at)
    values (gen_random_uuid(), '${pessoa(1)}', '${codigoGoogle}', 's256', '${desafio}',
      'google', 'token-ficticio-do-provedor', 'refresh-ficticio-do-provedor',
      'oauth', now(), now(), now());`);
  await jar.addCookies(
    [...lerSetCookie(inicioGoogle).gravados].map(([name, value]) => ({
      name,
      value,
      url: origem,
      httpOnly: true,
      sameSite: 'Lax',
    })),
  );
  await novoLogin.evaluate(
    () =>
      new Promise((entrou) => {
        void navigator.locks.request(
          'ffcm-cookies-sessao',
          () =>
            new Promise((liberar) => {
              window.addEventListener('liberar-lock-da-prova', liberar, { once: true });
              entrou();
            }),
        );
      }),
  );
  const google = await jar.newPage();
  const consultaGoogle = google.waitForResponse((r) => new URL(r.url()).pathname === '/api/sessao');
  try {
    await google.addInitScript((f) => sessionStorage.setItem('fluxo-google', f), fluxoGoogle);
    await google.goto(`${origem}/api/auth/callback?fluxo=${fluxo('X')}&code=${codigoGoogle}`);
    await google.waitForURL(`${origem}/retorno-google.html`);
    assert.equal(retornoGooglePostado, false, 'callback Google aguarda a vez');
    assert.ok(!(await google.content()).includes(codigoGoogle));
  } finally {
    await novoLogin.evaluate(() => window.dispatchEvent(new Event('liberar-lock-da-prova')));
  }
  await expect.poll(() => retornoGooglePostado).toBe(true);
  const sessaoGoogle = await consultaGoogle;
  assert.equal(sessaoGoogle.status(), 200);
  const dadosGoogle = (await sessaoGoogle.json()).dados;
  assert.equal(dadosGoogle.usuario.perfil, 'administrador');
  assert.ok(!(await jar.cookies()).some(({ name }) => name.startsWith('ffcm-retorno-google-')));
  console.log(
    '7. retorno servido pelo frontend: PKCE consumiu o código fictício após esperar a fila',
  );
  const googleCookies = new Map(
    (await jar.cookies(origem))
      .filter(({ name }) => name.startsWith(`ffcm-auth-${fluxoGoogle}`))
      .map(({ name, value }) => [name, value]),
  );
  await jar.close();

  function cookieDeProva(f, accessToken, refreshToken, expiraEm) {
    const gerar = (preenchimento) =>
      cookiesDaSessao(
        `ffcm-auth-${f}`,
        {
          access_token: accessToken,
          refresh_token: refreshToken,
          expires_at: expiraEm,
          user: { user_metadata: { prova: 'p'.repeat(preenchimento) } },
        },
        [],
      ).map(({ name, value }) => [name, value]);
    const prefixo = cabecalhoCookie(gerar(0)).length;
    return gerar(Math.max(0, Math.floor((4_100 - prefixo) * 0.75)));
  }

  async function entrarNoJar(f, existentes) {
    const contexto = await navegador.newContext({ serviceWorkers: 'block' });
    try {
      await contexto.addCookies(
        existentes.map(([name, value]) => ({ name, value, url: origem, httpOnly: true })),
      );
      const pagina = await contexto.newPage();
      await pagina.route('**/api/auth/interno', async (rota) => {
        const resposta = await rota.fetch({
          url: `${baseAuth}/auth/api/auth/interno`,
          headers: {
            ...(await rota.request().allHeaders()),
            [cabecalhoAssinaturaProxy]: await assinaturaAuth('/api/auth/interno'),
            'x-region': 'sa-east-1',
          },
          maxRedirects: 0,
        });
        await rota.fulfill({ response: resposta });
      });
      await pagina.goto(origem);
      const entrada = await pagina.evaluate(
        async ({ fluxo, email, senha }) => {
          const resposta = await navigator.locks.request('ffcm-cookies-sessao', () =>
            fetch('/api/auth/interno', {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'x-fluxo': fluxo,
                'x-ffcm-cookies-coordenados': '1',
              },
              body: JSON.stringify({ email, senha }),
            }),
          );
          return { status: resposta.status, corpo: await resposta.json() };
        },
        { fluxo: f, email, senha },
      );
      const cookies = (await contexto.cookies(origem)).filter(({ name }) =>
        name.startsWith('ffcm-auth-'),
      );
      assert.ok(cabecalhoCookie(cookies.map(({ name, value }) => [name, value])).length <= 10_240);
      return {
        ...entrada,
        fluxos: new Set(cookies.map(({ name }) => name.split('.')[0])),
        intactos: new Set(
          cookies
            .filter(({ name, value }) =>
              existentes.some(([nome, valor]) => nome === name && valor === value),
            )
            .map(({ name }) => name),
        ),
      };
    } finally {
      await contexto.close();
    }
  }
  const agora = Math.floor(Date.now() / 1_000);
  const tokenGoogle = await lerTokensDoCookie(googleCookies, `ffcm-auth-${fluxoGoogle}`);
  assert.ok(tokenGoogle);
  const orfa = jwtDaPessoa(supabaseUrl, segredoJwt, 1, { exp: agora - 120 });
  sql(
    `update identidade.sessao set encerrada_em=clock_timestamp() where session_id='${sessao(1)}'`,
  );
  const ponteOrfas = await fetch(`${supabaseUrl}/rest/v1/rpc/sessoes_cookie_orfas`, {
    method: 'POST',
    headers: {
      apikey: chaveServico,
      Authorization: `Bearer ${chaveServico}`,
      'Content-Profile': 'api',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_usuario: pessoa(1), p_sessoes: [sessao(1), dadosGoogle.session_id] }),
  });
  assert.equal(
    ponteOrfas.status,
    200,
    'a credencial de servidor consegue chamar só a ponte autorizada',
  );
  assert.deepEqual(await ponteOrfas.json(), [sessao(1)]);
  const outroAparelho = cookieDeProva(
    fluxoGoogle,
    tokenGoogle.accessToken,
    tokenGoogle.refreshToken,
    agora + 180,
  );
  const cookieOrfao = cookieDeProva(fluxo('Z'), orfa, 'refresh-orfa-ficticio', agora + 360);
  const recuperada = await entrarNoJar(fluxo('V'), [...outroAparelho, ...cookieOrfao]);
  assert.equal(recuperada.status, 200);
  assert.deepEqual(recuperada.intactos, new Set(outroAparelho.map(([nome]) => nome)));
  assert.deepEqual(
    recuperada.fluxos,
    new Set([`ffcm-auth-${fluxoGoogle}`, `ffcm-auth-${fluxo('V')}`]),
  );
  assert.equal(
    sql(
      `select encerrada_em is null from identidade.sessao where session_id='${dadosGoogle.session_id}'`,
    ),
    't',
  );
  console.log(
    '8. jar com duas contas: recupera cookie órfão vencido e conserva a outra sessão vigente',
  );

  sql(
    `update identidade.sessao set encerrada_em=clock_timestamp() where usuario_id='${usuario}' and encerrada_em is null`,
  );
  const maisAntiga = await entrar(fluxo('W'));
  const acimaDaAntiga = await entrar(fluxo('I'));
  for (const f of ['J', 'K', 'Y']) await entrar(fluxo(f));
  const tokensAntiga = await lerTokensDoCookie(maisAntiga.cookies, `ffcm-auth-${maisAntiga.fluxo}`);
  const tokensAcima = await lerTokensDoCookie(
    acimaDaAntiga.cookies,
    `ffcm-auth-${acimaDaAntiga.fluxo}`,
  );
  assert.ok(tokensAntiga && tokensAcima);
  const antigos = [
    ...cookieDeProva(
      maisAntiga.fluxo,
      tokensAntiga.accessToken,
      tokensAntiga.refreshToken,
      agora + 300,
    ),
    ...cookieDeProva(
      acimaDaAntiga.fluxo,
      tokensAcima.accessToken,
      tokensAcima.refreshToken,
      agora + 180,
    ),
  ];
  const sexta = await entrarNoJar(fluxo('U'), antigos);
  assert.equal(sexta.status, 200);
  assert.deepEqual(
    sexta.fluxos,
    new Set([`ffcm-auth-${acimaDaAntiga.fluxo}`, `ffcm-auth-${fluxo('U')}`]),
  );
  assert.equal(vigentes(usuario), 5);
  assert.equal(
    sql(
      `select count(*) from auditoria.evento where acao='encerrar_sessao_excedente' and objeto_id='${maisAntiga.sessionId}'`,
    ),
    '1',
  );
  console.log(
    '9. sexta admissão libera o lugar do cookie encerrado pelo teto antes de descartar outro',
  );
} finally {
  await navegador.close();
}
console.log('varias-sessoes: ok');
