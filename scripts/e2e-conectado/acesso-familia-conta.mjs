// Orca 27 · prova conectada: conta interna (GoTrue real) e Acesso da família pela equipe.
// Rodar só pela pilha descartável (scripts/e2e-conectado/acesso-familia-conta.sh). Dados fictícios.
//
// 1. Administradora cria a conta Família interna com senha (rota real /api/acessos → GoTrue).
// 2. Antes do código, a senha NÃO entra (o código continua sendo a prova de posse).
// 3. Código (OTP do próprio GoTrue) confirma; a MESMA senha entra (antes: o GoTrue apagava).
// 4. Contraprova do defeito: conta criada sem e-mail confirmado perde a senha ao usar o código.
// 5. Administradora vincula a conta ao caso pelo e-mail; a família passa a ver o caso.
// 6. Negativos: família, profissional sem alçada e CM de outro caso recebem 403, sem efeito.
// 7. CM responsável encerra o acesso; a família deixa de ver o caso na hora.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { derivarSegredoDoPadrao } from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { assinarComoNetlify } from '../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';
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
const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const fluxo = 'BBBBBBBBBBBBBBBBBBBBBB';
const fluxoFamilia = 'CCCCCCCCCCCCCCCCCCCCCC';
const email = 'familia-e2e@example.test';
const senha = 'senha-ficticia-familia-e2e!';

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

// Nome do caso cifrado com a chave fictícia do cofre da pilha (a Ficha mostra o nome).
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
const nome = await cifra.cifrar('Gabriel Fictício', {
  tabela: 'cadastro.paciente',
  registro_id: caso,
  campo: 'nome',
  formato: 1,
});
const outroNome = await cifra.cifrar('Marina Fictícia', {
  tabela: 'cadastro.paciente',
  registro_id: outroCaso,
  campo: 'nome',
  formato: 1,
});
// Pessoa 2 (profissional com vínculo no caso) passa a ser a CM responsável; pessoa 5 não tem
// vínculo nem responsabilidade.
sql(`
begin;
set local session_replication_role=replica;
update cadastro.paciente set nome_cifrado=${textoSql(JSON.stringify(nome))} where id='${caso}';
update cadastro.paciente set nome_cifrado=${textoSql(JSON.stringify(outroNome))} where id='${outroCaso}';
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(),chave,'true','booleano','Prova Orca 27','servidor'
from unnest(array['ffcm.acessos.ativo','ffcm.pacientes.ativo']) chave
on conflict (chave) do update set valor='true';
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
values ('60000000-0000-4000-8000-000000000001','${pessoa(1)}','api.editar_paciente','paciente','${caso}','permitido',gen_random_uuid());
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
values (gen_random_uuid(),'${caso}',1,'ativo','${pessoa(2)}','60000000-0000-4000-8000-000000000001','${pessoa(1)}');
commit;`);

// ── Pedidos HTTP pela origem do servidor local (o mesmo rewrite assinado da produção) ──
async function equipe(n, f = fluxo) {
  const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n, { fluxo: f });
  return {
    conta,
    headers: { Cookie: conta.cabecalhoCookie, 'X-Sessao': sessao(n), 'X-Fluxo': f, Origin: origem },
  };
}
const pedir = async (caminho, headers, corpo, extra = {}) => {
  const resposta = await fetch(`${origem}${caminho}`, {
    method: corpo === undefined ? 'GET' : 'POST',
    headers: {
      ...headers,
      ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...extra,
    },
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
const codigoDe = async (alvo) => {
  const link = await gotrue('/admin/generate_link', { type: 'magiclink', email: alvo });
  assert.equal(link.status, 200, JSON.stringify(link.json));
  const codigo = link.json.email_otp ?? link.json.properties?.email_otp;
  assert.match(codigo, /^[0-9]{6,10}$/);
  return codigo;
};
// /api/auth/* vai à função `auth` (destino `edge`), com o rewrite assinado como a Netlify faz.
const portaAuth = process.env.FFCM_E2E_AUTH_PORTA;
const mestra = process.env.FFCM_PROXY_ASSINATURA_MESTRA;
assert.ok(portaAuth && mestra);
const pedirAuth = async (caminho, headers, corpo) => {
  const assinatura = await assinarComoNetlify(
    { site_url: origem },
    { segredo: await derivarSegredoDoPadrao(mestra, 'auth', caminho) },
  );
  const resposta = await fetch(`http://127.0.0.1:${portaAuth}/auth${caminho}`, {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
      'x-nf-sign': assinatura,
      'x-region': 'sa-east-1',
    },
    body: JSON.stringify(corpo),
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
const entrarComSenha = (alvo, senhaAlvo, f) =>
  pedirAuth(
    '/api/auth/interno',
    { Origin: origem, 'X-Fluxo': f },
    { email: alvo, senha: senhaAlvo },
  );

const admin = await equipe(1);

// 1. Criação pela rota real.
const operacao = crypto.randomUUID();
const criado = await pedir(
  '/api/acessos',
  admin.headers,
  {
    operacao_id: operacao,
    nome: 'Helena Família Fictícia',
    email,
    funcao: 'familia',
    metodo: 'interno',
    senha,
    motivo: 'Prova conectada Orca 27',
  },
  { 'x-chave-idempotencia': crypto.randomUUID() },
);
if (criado.status !== 200) {
  console.error('auth.users:', sql(`select count(*) from auth.users where email='${email}'`));
  const teste = await gotrue('/admin/users', {
    email: 'diag-e2e@example.test',
    password: senha,
    email_confirm: true,
  });
  console.error('admin direto:', teste.status, JSON.stringify(teste.json));
}
assert.equal(criado.status, 200, JSON.stringify(criado.json));
assert.equal(criado.json.dados.estado, 'aguardando_confirmacao_email');
const usuarioFamilia = criado.json.dados.usuario_id;
assert.equal(
  sql(`select email_confirmed_at is not null from auth.users where id='${usuarioFamilia}'`),
  't',
);
console.log(
  '1. conta Família interna criada pela rota (Auth já com e-mail confirmado; reserva aguarda o código)',
);

// 2. Senha antes do código: recusada pela aplicação.
const cedo = await entrarComSenha(email, senha, fluxoFamilia);
assert.equal(cedo.status, 401, JSON.stringify(cedo.json));
assert.equal(
  sql(`select count(*) from identidade.sessao where usuario_id='${usuarioFamilia}'`),
  '0',
);
console.log('2. senha antes do código: 401, nenhuma sessão de aplicação');
// 2b. Mesmo direto no GoTrue (fora da rota), a sessão de senha antes do código não vale para a
// aplicação e cai quando o código é confirmado.
const direto = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: anon, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password: senha }),
});
assert.equal(direto.status, 200, 'GoTrue aceita a senha (e-mail confirmado pela Administradora)');
const tokensCedo = await direto.json();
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
const admissaoCedo = await rpcCom(tokensCedo.access_token, 'admitir_sessao_interna_nativa', {
  p_request_id: crypto.randomUUID(),
});
assert.equal(
  admissaoCedo.json,
  null,
  `admissão com JWT pré-código: ${JSON.stringify(admissaoCedo)}`,
);
const sessaoCedo = await rpcCom(tokensCedo.access_token, 'consultar_sessao_nativa', {
  p_request_id: crypto.randomUUID(),
});
assert.equal(
  sessaoCedo.json,
  null,
  `sessão de aplicação com JWT pré-código: ${JSON.stringify(sessaoCedo)}`,
);
assert.equal(
  sql(`select count(*) from identidade.sessao where usuario_id='${usuarioFamilia}'`),
  '0',
);
console.log('2b. JWT do GoTrue antes do código: admissão nula, nenhuma sessão de aplicação');

// 3. Código pela rota real e entrada com a MESMA senha.
const verificado = await pedirAuth(
  '/api/auth/interno/confirmacao/verificar',
  { Origin: origem },
  { email, codigo: await codigoDe(email) },
);
assert.equal(verificado.status, 200, JSON.stringify(verificado.json));
assert.equal(
  sql(`select estado from identidade.acesso_gerenciado where operacao_id='${operacao}'`),
  'ativo',
);
const login = await entrarComSenha(email, senha, fluxoFamilia);
assert.equal(login.status, 200, `senha depois do código: ${JSON.stringify(login.json)}`);
const sessaoFamilia = login.json.dados.session_id;
const cookiesFamilia = login.resposta.headers
  .getSetCookie()
  .map((c) => c.split(';')[0])
  .filter((c) => !c.endsWith('='))
  .join('; ');
const familia = {
  Cookie: cookiesFamilia,
  'X-Sessao': sessaoFamilia,
  'X-Fluxo': fluxoFamilia,
  Origin: origem,
};
console.log('3. código confirmado pela rota; a mesma senha entra (200, sessão admitida)');
const renovar = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
  method: 'POST',
  headers: { apikey: anon, 'Content-Type': 'application/json' },
  body: JSON.stringify({ refresh_token: tokensCedo.refresh_token }),
});
assert.notEqual(
  renovar.status,
  200,
  'a sessão Auth de antes do código precisa cair na confirmação',
);
assert.equal(
  sql(
    `select count(*) from auth.sessions where id='${JSON.parse(Buffer.from(tokensCedo.access_token.split('.')[1], 'base64url')).session_id}'`,
  ),
  '0',
);
console.log(
  '3b. a sessão Auth emitida antes do código foi encerrada na confirmação (renovação recusada)',
);

// 4. Contraprova: o defeito existe no GoTrue local quando a conta nasce sem confirmação.
const contraprova = 'contraprova-e2e@example.test';
const senhaContraprova = 'senha-ficticia-contraprova!';
const semConfirmar = await gotrue('/admin/users', {
  email: contraprova,
  password: senhaContraprova,
  email_confirm: false,
});
assert.equal(semConfirmar.status, 200, JSON.stringify(semConfirmar.json));
const verificaDireto = await fetch(`${supabaseUrl}/auth/v1/verify`, {
  method: 'POST',
  headers: { apikey: anon, 'Content-Type': 'application/json' },
  body: JSON.stringify({ type: 'email', email: contraprova, token: await codigoDe(contraprova) }),
});
assert.equal(verificaDireto.status, 200);
const senhaDireta = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: anon, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: contraprova, password: senhaContraprova }),
});
const contraprovaReproduziu = senhaDireta.status !== 200;
console.log(
  contraprovaReproduziu
    ? `4. contraprova: conta nascida sem confirmação perdeu a senha ao usar o código (${senhaDireta.status})`
    : '4. contraprova: o GoTrue local NÃO apagou a senha (defeito não reproduzido nesta versão)',
);
await gotrue(`/admin/users/${semConfirmar.json.id}`, null, 'DELETE');

// 5. Administradora vincula a conta ao caso pelo e-mail.
const pacientesDaFamilia = async () => {
  const r = await pedir('/api/familiar/pacientes', familia);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return JSON.stringify(r.json).includes(caso);
};
assert.equal(await pacientesDaFamilia(), false);
const acesso = crypto.randomUUID();
const vinculo = await pedir('/api/vinculo-familia', admin.headers, {
  paciente_id: caso,
  acesso_id: acesso,
  email: email.toUpperCase(),
  motivo: 'Filha responsável pelo acompanhamento (fictício)',
});
assert.equal(vinculo.status, 200, JSON.stringify(vinculo.json));
assert.deepEqual(vinculo.json.dados, { acesso_id: acesso, repeticao: false });
const req = vinculo.json.request_id;
assert.equal(
  sql(
    `select count(*) from auditoria.evento where request_id='${req}' and acao='api.vincular_familia' and resultado='permitido' and ator_usuario_id='${pessoa(1)}' and paciente_id='${caso}'`,
  ),
  '1',
);
assert.equal(await pacientesDaFamilia(), true);
const lista = await pedir(`/api/vinculo-familia?paciente_id=${caso}`, admin.headers);
assert.equal(lista.status, 200);
const item = lista.json.dados.itens.find((i) => i.acesso_id === acesso);
assert.equal(item.nome, 'Helena Família Fictícia');
assert.equal(item.email, email);
assert.equal(JSON.stringify(lista.json).includes('ciphertext'), false);
console.log(
  '5. Administradora vinculou pelo e-mail (200, auditado); a família vê o caso; lista sem envelope cifrado',
);

// 6. Negativos pela rota real.
const negar = async (rotulo, headers, caminho, corpo, esperado = 403) => {
  const r = await pedir(caminho, headers, corpo);
  assert.equal(r.status, esperado, `${rotulo}: ${JSON.stringify(r.json)}`);
};
await negar('família lista', familia, `/api/vinculo-familia?paciente_id=${caso}`);
await negar('família revoga', familia, '/api/vinculo-familia/revogacao', {
  paciente_id: caso,
  acesso_id: acesso,
  motivo: 'x',
});
// Profissional comum com vínculo e sem responsabilidade: coberto em vinculo_familia_local.sql
// (a pessoa 5 da fixture `plano` não tem sessão vigente).
const cm = await equipe(2);
await negar('CM em outro caso', cm.headers, '/api/vinculo-familia', {
  paciente_id: outroCaso,
  acesso_id: crypto.randomUUID(),
  email,
  motivo: 'x',
});
await negar(
  'sem sessão',
  { Origin: origem },
  `/api/vinculo-familia?paciente_id=${caso}`,
  undefined,
  401,
);
await negar(
  'origem alheia',
  { ...cm.headers, Origin: 'https://exemplo.invalid' },
  '/api/vinculo-familia/revogacao',
  {
    paciente_id: caso,
    acesso_id: acesso,
    motivo: 'x',
  },
);
const naoEncontrada = await pedir('/api/vinculo-familia', cm.headers, {
  paciente_id: caso,
  acesso_id: crypto.randomUUID(),
  email: 'ninguem-e2e@example.test',
  motivo: 'x',
});
assert.equal(naoEncontrada.status, 404);
assert.equal(
  sql(`select revogada_em is null from cadastro.acesso_paciente where id='${acesso}'`),
  't',
);
console.log(
  '6. negativos: família 403, CM em outro caso 403, sem sessão 401, origem alheia 403, e-mail sem conta 404; nada mudou',
);

// Capturas da Ficha (Administradora) a 390 e 1440 px, com a conta vinculada.
if (evidencias) {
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
      await pagina.goto(`${origem}/#paciente/${caso}/acesso-familia`);
      try {
        await expect(
          pagina.getByRole('heading', { name: 'Acesso da família', level: 2 }),
        ).toBeVisible({ timeout: 20_000 });
        await expect(pagina.getByText('Helena Família Fictícia')).toBeVisible();
      } catch (erro) {
        await pagina.screenshot({ path: join(evidencias, `falha-${width}.png`), fullPage: true });
        console.error('URL na falha:', pagina.url(), erros);
        for (const c of [`/api/pacientes/${caso}`, '/api/pacientes', '/api/sessao']) {
          const r = await pedir(c, sessaoAdmin.headers);
          console.error('diagnostico', c, r.status, JSON.stringify(r.json).slice(0, 200));
        }
        throw erro;
      }
      await pagina.evaluate(() => document.fonts.ready);
      assert.ok(
        await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      );
      await pagina.screenshot({
        path: join(evidencias, `acesso-familia-${width}.png`),
        fullPage: true,
      });
      assert.deepEqual(erros, []);
      await contexto.close();
    }
  } finally {
    await navegador.close();
  }
  console.log('   capturas da Ficha · Acesso da família a 390 e 1440 px');
}

// 7. CM responsável encerra; efeito imediato.
const revogado = await pedir('/api/vinculo-familia/revogacao', cm.headers, {
  paciente_id: caso,
  acesso_id: acesso,
  motivo: 'Acompanhamento encerrado pela família (fictício)',
});
assert.equal(revogado.status, 200, JSON.stringify(revogado.json));
assert.equal(
  sql(`select revogado_por_usuario_id from cadastro.acesso_paciente where id='${acesso}'`),
  pessoa(2),
);
assert.equal(await pacientesDaFamilia(), false);
const repetido = await pedir('/api/vinculo-familia/revogacao', cm.headers, {
  paciente_id: caso,
  acesso_id: acesso,
  motivo: 'Repetição',
});
assert.equal(repetido.json.dados?.repeticao, true);
console.log(
  '7. CM responsável encerrou (200, auditado); a família deixou de ver o caso; repetição idempotente',
);

if (!contraprovaReproduziu)
  console.log(
    'AVISO: a contraprova do GoTrue não reproduziu o apagamento da senha nesta versão local.',
  );
console.log('ORCA27_E2E_OK');
