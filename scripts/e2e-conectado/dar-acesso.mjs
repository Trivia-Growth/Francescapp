// FR-125 · prova conectada do assistente "Dar acesso a alguém", por perfil, na pilha DESCARTÁVEL
// (scripts/e2e-conectado/dar-acesso.sh). GoTrue, PostgREST, Vault e Deno locais; dados fictícios.
//
// Pela TELA (Chromium real, sessão de cada perfil):
//   A. Administradora: Profissional novo por e-mail e senha, com o caso Marina → conta + vínculo.
//   B. Administradora: Família nova → conta criada, casos explicados para depois do código.
//      Depois do código, o assistente reconhece o e-mail e liga a família à Marina.
//   C. Administradora: Profissional por Google → conta criada, casos para depois da 1ª entrada;
//      o mesmo e-mail de novo explica que ainda não dá.
//   D. Administradora: Financeiro novo por e-mail e senha → conta, sem casos.
//   E. CM responsável pelo Gabriel (pessoa 2), em "Meus casos": dá à Ana (equipe) e à família
//      acesso ao Gabriel. A área da Administração não aparece para ele.
// Pela API, com a sessão real de cada perfil (o servidor é o controle; a tela é conforto):
//   F. Profissional comum (Ana), Financeiro e Família: 403 no catálogo da equipe, no acesso da
//      família e na lista de Acessos; CM no caso alheio (Marina): 403. Nada muda.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { derivarSegredoDaRegra } from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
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
const gabriel = '40000000-0000-4000-8000-000000000031';
const marina = '40000000-0000-4000-8000-000000000032';
const senha = 'senha-ficticia-dar-acesso!';
const ana = { nome: 'Ana Profissional Fictícia', email: 'ana-dar-acesso@example.test' };
const helena = { nome: 'Helena Família Fictícia', email: 'helena-dar-acesso@example.test' };
const gui = { nome: 'Gui Google Fictício', email: 'gui-dar-acesso@example.test' };
const fabio = { nome: 'Fábio Financeiro Fictício', email: 'fabio-dar-acesso@example.test' };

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
const nomeCifrado = async (id, valor) =>
  textoSql(
    JSON.stringify(
      await cifra.cifrar(valor, {
        tabela: 'cadastro.paciente',
        registro_id: id,
        campo: 'nome',
        formato: 1,
      }),
    ),
  );

// A semente `plano` grava as contas Família 6 e 7 em Acessos com cifra vazia ('{}'): uma linha
// que não decifra derruba a lista inteira (503, a limitação vista na avaliação de usabilidade).
// Aqui elas recebem nome e e-mail cifrados de verdade, com a chave fictícia da pilha.
const recifrar = [];
for (const n of [6, 7]) {
  const op = sql(
    `select operacao_id from identidade.acesso_gerenciado where usuario_id='${pessoa(n)}'`,
  );
  assert.match(op, /^[0-9a-f-]{36}$/);
  const aad = { tabela: 'identidade.acesso_gerenciado', registro_id: op, formato: 1 };
  const nome = await cifra.cifrar(`Família Semente ${n}`, { ...aad, campo: 'nome' });
  const email = await cifra.cifrar(`pessoa-ficticia-${n}@example.test`, { ...aad, campo: 'email' });
  const motivo = await cifra.cifrar('Semente fictícia', { ...aad, campo: 'motivo' });
  recifrar.push(
    `update identidade.acesso_gerenciado set nome_cifrado=${textoSql(JSON.stringify(nome))}, email_cifrado=${textoSql(JSON.stringify(email))}, motivo_cifrado=${textoSql(JSON.stringify(motivo))} where operacao_id='${op}';`,
  );
}
// O mesmo para os e-mails das concessões de equipe da semente (pessoas 1, 2, 4 e 5).
for (const n of [1, 2, 4, 5]) {
  const id = `30000000-0000-4000-8000-00000000000${n}`;
  const email = await cifra.cifrar(`pessoa-ficticia-${n}@example.test`, {
    tabela: 'identidade.concessao_equipe',
    registro_id: id,
    campo: 'email',
    formato: 1,
  });
  recifrar.push(
    `update identidade.concessao_equipe set email_cifrado=${textoSql(JSON.stringify(email))} where id='${id}';`,
  );
}
sql(`begin; set local session_replication_role=replica; ${recifrar.join('\n')} commit;`);

// Pessoa 2 (profissional com vínculo no Gabriel) é a CM responsável pelo Gabriel; a Marina é de
// outro responsável (pessoa 4). Flags das rotas reaproveitadas ligadas só nesta pilha.
sql(`
begin;
set local session_replication_role=replica;
update cadastro.paciente set nome_cifrado=${await nomeCifrado(gabriel, 'Gabriel Fictício')} where id='${gabriel}';
update cadastro.paciente set nome_cifrado=${await nomeCifrado(marina, 'Marina Fictícia')} where id='${marina}';
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(),chave,'true','booleano','Prova FR-125','servidor'
from unnest(array['ffcm.acessos.ativo','ffcm.pacientes.ativo','ffcm.acesso_paciente.ativo',
  'ffcm.acesso_paciente.barreira_ativa','ffcm.equipe.vinculos_ativa','ffcm.equipe.consulta_ativa',
  'ffcm.equipe.criacao_ativa','ffcm.equipe.barreira_ativa']) chave
on conflict (chave) do update set valor='true';
create temp table ev on commit drop as select gen_random_uuid() id, p from unnest(array['${gabriel}','${marina}']::uuid[]) p;
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
select id,'${pessoa(1)}','fixture.dar_acesso','paciente',p,'permitido',gen_random_uuid() from ev;
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
select gen_random_uuid(),p,1,'ativo',case when p='${gabriel}' then '${pessoa(2)}' else '${pessoa(4)}' end::uuid,id,'${pessoa(1)}' from ev;
commit;`);

// ── HTTP pela origem do servidor local ──
async function equipe(n, f) {
  const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n, { fluxo: f });
  return {
    conta,
    f,
    n,
    headers: { Cookie: conta.cabecalhoCookie, 'X-Sessao': sessao(n), 'X-Fluxo': f, Origin: origem },
  };
}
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
const gotrue = async (caminho, corpo) => {
  const resposta = await fetch(`${supabaseUrl}/auth/v1${caminho}`, {
    method: 'POST',
    headers: {
      apikey: chaveServico,
      Authorization: `Bearer ${chaveServico}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(corpo),
  });
  return { status: resposta.status, json: await resposta.json().catch(() => null) };
};
const portaAuth = process.env.FFCM_E2E_AUTH_PORTA;
const mestra = process.env.FFCM_PROXY_ASSINATURA_MESTRA;
assert.ok(portaAuth && mestra);
const pedirAuth = async (caminho, headers, corpo) => {
  const assinatura = await assinarComoNetlify(
    { site_url: origem },
    { segredo: await derivarSegredoDaRegra(mestra, 'auth', caminho) },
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
/** Primeiro acesso de conta interna: código do GoTrue pela rota real, depois a senha. */
async function primeiroAcesso(email, fluxo) {
  const link = await gotrue('/admin/generate_link', { type: 'magiclink', email });
  assert.equal(link.status, 200, JSON.stringify(link.json));
  const codigo = link.json.email_otp ?? link.json.properties?.email_otp;
  const verificado = await pedirAuth(
    '/api/auth/interno/confirmacao/verificar',
    { Origin: origem },
    { email, codigo },
  );
  assert.equal(verificado.status, 200, JSON.stringify(verificado.json));
  const login = await pedirAuth(
    '/api/auth/interno',
    { Origin: origem, 'X-Fluxo': fluxo },
    { email, senha },
  );
  assert.equal(login.status, 200, `entrada de ${email}: ${JSON.stringify(login.json)}`);
  const cookies = login.resposta.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .filter((c) => !c.endsWith('='))
    .join('; ');
  return {
    Cookie: cookies,
    'X-Sessao': login.json.dados.session_id,
    'X-Fluxo': fluxo,
    Origin: origem,
  };
}

// Pré-condição: as listas que o assistente lê respondem à Administradora nesta pilha.
{
  const admin = await equipe(1, 'D'.repeat(22));
  for (const caminho of [
    '/api/acessos',
    '/api/admin/concessoes-equipe',
    '/api/pacientes?limite=25',
  ]) {
    const r = await pedir(caminho, admin.headers);
    assert.equal(r.status, 200, `${caminho}: ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
  }
}

// ── Navegador ──
mkdirSync(evidencias ?? 'test-results/dar-acesso', { recursive: true });
const pasta = evidencias ?? 'test-results/dar-acesso';
const navegador = await chromium.launch();
let fluxoN = 0;
async function abrir(n, largura = 1440) {
  fluxoN += 1;
  const f = `${'E'.repeat(20)}${String(fluxoN).padStart(2, '0')}`;
  const sessaoConta = await equipe(n, f);
  const contexto = await navegador.newContext({
    locale: 'pt-BR',
    viewport: { width: largura, height: largura === 390 ? 844 : 900 },
    serviceWorkers: 'block',
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  await contexto.addCookies(
    [...sessaoConta.conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
  );
  await contexto.addInitScript(
    ({ f: fluxo, sid }) => {
      sessionStorage.setItem('modo-acesso', 'google');
      sessionStorage.setItem('fluxo-google', fluxo);
      sessionStorage.setItem('sessao-google', sid);
    },
    { f, sid: sessao(n) },
  );
  const pagina = await contexto.newPage();
  // O tour de primeiro acesso cobre a tela quando aparece: é dispensado como uma pessoa faria.
  await pagina.addLocatorHandler(pagina.getByRole('button', { name: 'Pular o tour' }), (botao) =>
    botao.click(),
  );
  const erros = [];
  pagina.on('pageerror', (e) => erros.push(String(e)));
  return { pagina, contexto, erros, sessaoConta };
}
const semRolagemLateral = async (pagina) =>
  assert.ok(
    await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    'rolagem lateral',
  );
async function capturar(pagina, nome) {
  await pagina.evaluate(() => document.fonts.ready);
  await semRolagemLateral(pagina);
  await pagina.screenshot({ path: join(pasta, `${nome}.png`), fullPage: true });
}
async function assistenteAdmin(largura = 1440) {
  const aberto = await abrir(1, largura);
  await aberto.pagina.goto(`${origem}/#administracao/dar-acesso`);
  await expect(
    aberto.pagina.getByRole('heading', { name: 'Dar acesso a alguém', level: 2 }),
  ).toBeVisible({
    timeout: 30_000,
  });
  return aberto;
}
const continuar = (pagina) => pagina.getByRole('button', { name: 'Continuar' }).click();

async function confirmarAcesso(pagina, escopo = pagina) {
  await escopo.getByRole('button', { name: 'Continuar para confirmar', exact: true }).click();
  const confirmacao = pagina.getByRole('dialog', { name: /^Dar acesso a .+\?$/ });
  await confirmacao.getByRole('button', { name: 'Confirmar acesso' }).click();
}

async function passo1(pagina, pessoaNova) {
  await pagina.getByRole('textbox', { name: /^Nome/ }).fill(pessoaNova.nome);
  await pagina.getByRole('textbox', { name: /^E-mail/ }).fill(pessoaNova.email);
  await continuar(pagina);
}

try {
  // ── A. Profissional novo por e-mail e senha, com a Marina ──
  for (const largura of [390, 1440]) {
    const { pagina, contexto, erros } = await assistenteAdmin(largura);
    // Passo 1 vazio: erro no campo, foco no primeiro, nada enviado.
    await continuar(pagina);
    await expect(pagina.getByRole('textbox', { name: /^Nome/ })).toBeFocused();
    await expect(pagina.getByRole('textbox', { name: /^Nome/ })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await capturar(pagina, `a-passo1-erro-${largura}`);
    if (largura === 390) {
      // Só capturas a 390: o percurso completo roda a 1440.
      await passo1(pagina, ana);
      await expect(pagina.getByRole('radio', { name: /Profissional/ })).toBeVisible();
      await capturar(pagina, `a-passo2-${largura}`);
      await contexto.close();
      continue;
    }
    await passo1(pagina, ana);
    // Escopo na lista do assistente: o diálogo estático "Novo caso" (web/index.html) também tem
    // um passo com aria-current="step" no DOM.
    await expect(
      pagina.getByRole('list', { name: 'Passos', exact: true }).locator('[aria-current="step"]'),
    ).toContainText('O que vai fazer');
    await pagina.getByRole('radio', { name: /Profissional/ }).check();
    await capturar(pagina, `a-passo2-${largura}`);
    await continuar(pagina);
    await pagina.getByRole('radio', { name: /E-mail e senha/ }).check();
    await pagina.getByLabel(/^Senha inicial/).fill(senha);
    // Continuar sem caso: erro concreto.
    await continuar(pagina);
    await expect(pagina.getByText('Escolha pelo menos um caso.')).toBeVisible();
    await pagina.getByRole('checkbox', { name: 'Marina Fictícia' }).check();
    await capturar(pagina, `a-passo3-${largura}`);
    // Voltar não perde o preenchido.
    await pagina.getByRole('button', { name: 'Voltar' }).click();
    await expect(pagina.getByRole('radio', { name: /Profissional/ })).toBeChecked();
    await continuar(pagina);
    await expect(pagina.getByRole('checkbox', { name: 'Marina Fictícia' })).toBeChecked();
    await continuar(pagina);
    await expect(pagina.getByText('Dar acesso ao caso Marina Fictícia')).toBeVisible();
    await pagina
      .getByRole('textbox', { name: /Por que esta pessoa precisa de acesso/ })
      .fill('Plantões da Marina (fictício)');
    await capturar(pagina, `a-passo4-${largura}`);
    await confirmarAcesso(pagina);
    await expect(pagina.getByRole('heading', { name: 'Acesso dado' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(pagina.getByText(/Entregue a senha inicial pessoalmente/)).toBeVisible();
    await expect(pagina.getByText(/já tem acesso a Marina Fictícia/)).toBeVisible();
    await capturar(pagina, `a-final-${largura}`);
    assert.deepEqual(erros, []);
    await contexto.close();
  }
  const anaId = sql(
    `select usuario_id from identidade.acesso_gerenciado where email_hmac is not null and estado='aguardando_confirmacao_email' and funcao='profissional' order by criado_em desc limit 1`,
  );
  assert.match(anaId, /^[0-9a-f-]{36}$/);
  assert.equal(
    sql(
      `select count(*) from cadastro.acesso_paciente where usuario_id='${anaId}' and paciente_id='${marina}' and revogada_em is null and motivo_concessao_cifrado is not null`,
    ),
    '1',
  );
  assert.equal(
    sql(
      `select count(*) from cadastro.acesso_paciente where usuario_id='${anaId}' and paciente_id='${gabriel}'`,
    ),
    '0',
  );
  console.log(
    'A. Profissional novo (e-mail e senha) com a Marina: conta + vínculo com motivo; Gabriel não',
  );

  // ── B. Família nova: casos depois do código; o assistente reconhece o e-mail ──
  {
    const { pagina, contexto, erros } = await assistenteAdmin();
    await passo1(pagina, helena);
    await pagina.getByRole('radio', { name: /Família/ }).check();
    await continuar(pagina);
    await expect(pagina.getByText('Os casos ficam para depois')).toBeVisible();
    await pagina.getByLabel(/^Senha inicial/).fill(senha);
    await continuar(pagina);
    await pagina
      .getByRole('textbox', { name: /Por que esta pessoa precisa de acesso/ })
      .fill('Filha da Marina (fictício)');
    await confirmarAcesso(pagina);
    await expect(pagina.getByRole('heading', { name: 'Acesso dado' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      pagina.getByText(/só é possível depois que a pessoa confirmar o código/),
    ).toBeVisible();
    // Mesmo e-mail antes do código: o assistente explica e não cria outra conta.
    await pagina.getByRole('button', { name: 'Dar acesso a outra pessoa' }).click();
    await passo1(pagina, helena);
    await expect(pagina.getByText(/ainda não foi confirmada/)).toBeVisible();
    assert.deepEqual(erros, []);
    await contexto.close();
  }
  const familia = await primeiroAcesso(helena.email, 'F'.repeat(22));
  {
    const { pagina, contexto, erros } = await assistenteAdmin();
    await passo1(pagina, helena);
    await expect(pagina.locator('[data-conta-existente="familia"]')).toBeVisible();
    await continuar(pagina);
    await pagina.getByRole('checkbox', { name: 'Marina Fictícia' }).check();
    await continuar(pagina);
    await pagina
      .getByRole('textbox', { name: /Por que esta pessoa precisa de acesso/ })
      .fill('Filha da Marina (fictício)');
    await confirmarAcesso(pagina);
    await expect(pagina.getByRole('heading', { name: 'Acesso dado' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(pagina.getByText(/já vê Marina Fictícia no aplicativo da família/)).toBeVisible();
    assert.deepEqual(erros, []);
    await contexto.close();
  }
  const pacientesFamilia = await pedir('/api/familiar/pacientes', familia);
  assert.equal(pacientesFamilia.status, 200, JSON.stringify(pacientesFamilia.json));
  assert.ok(JSON.stringify(pacientesFamilia.json).includes(marina));
  assert.ok(!JSON.stringify(pacientesFamilia.json).includes(gabriel));
  console.log(
    'B. Família nova: conta; casos explicados para depois; após o código, reconhecida e ligada à Marina',
  );

  // ── C. Profissional por Google: casos depois da primeira entrada ──
  {
    const { pagina, contexto, erros } = await assistenteAdmin();
    await passo1(pagina, gui);
    await pagina.getByRole('radio', { name: /Profissional/ }).check();
    await continuar(pagina);
    await pagina.getByRole('radio', { name: /Google da empresa/ }).check();
    await expect(pagina.getByText('Os casos ficam para depois')).toBeVisible();
    await continuar(pagina);
    await pagina
      .getByRole('textbox', { name: /Por que esta pessoa precisa de acesso/ })
      .fill('Equipe de fim de semana (fictício)');
    await confirmarAcesso(pagina);
    await expect(pagina.getByRole('heading', { name: 'Acesso dado' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(pagina.getByText(/entra com a conta Google da empresa/)).toBeVisible();
    await pagina.getByRole('button', { name: 'Dar acesso a outra pessoa' }).click();
    await passo1(pagina, gui);
    await expect(pagina.getByText(/ainda não entrou pela primeira vez/)).toBeVisible();
    assert.deepEqual(erros, []);
    await contexto.close();
  }
  assert.equal(
    sql(
      `select estado from identidade.acesso_gerenciado where metodo='google_workspace' and funcao='profissional' order by criado_em desc limit 1`,
    ),
    'aguardando_google',
  );
  console.log(
    'C. Profissional por Google: conta aguardando a primeira entrada; mesmo e-mail explica que ainda não dá',
  );

  // ── D. Financeiro por e-mail e senha: sem casos ──
  {
    const { pagina, contexto, erros } = await assistenteAdmin();
    await passo1(pagina, fabio);
    await pagina.getByRole('radio', { name: /Financeiro/ }).check();
    await continuar(pagina);
    await expect(pagina.getByText(/não há casos a escolher/)).toBeVisible();
    await pagina.getByRole('radio', { name: /E-mail e senha/ }).check();
    await pagina.getByLabel(/^Senha inicial/).fill(senha);
    await continuar(pagina);
    await pagina
      .getByRole('textbox', { name: /Por que esta pessoa precisa de acesso/ })
      .fill('Fechamento do mês (fictício)');
    await confirmarAcesso(pagina);
    await expect(pagina.getByRole('heading', { name: 'Acesso dado' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(pagina.getByText(/vê só o financeiro/)).toBeVisible();
    assert.deepEqual(erros, []);
    await contexto.close();
  }
  const fabioId = sql(
    `select usuario_id from identidade.acesso_gerenciado where funcao='financeiro' and estado='aguardando_confirmacao_email' order by criado_em desc limit 1`,
  );
  assert.match(fabioId, /^[0-9a-f-]{36}$/);
  assert.equal(sql(`select perfil from public.usuario where id='${fabioId}'`), 'financeiro');
  assert.equal(
    sql(`select count(*) from cadastro.acesso_paciente where usuario_id='${fabioId}'`),
    '0',
  );
  console.log(
    'D. Financeiro novo (e-mail e senha): conta Financeiro criada no banco, nenhum vínculo de caso',
  );

  // A Ana faz o primeiro acesso (código + senha): o catálogo passa a mostrar o nome dela.
  const anaSessao = await primeiroAcesso(ana.email, 'G'.repeat(22));

  // ── E. CM responsável pelo Gabriel, em "Meus casos" ──
  for (const largura of [390, 1440]) {
    const { pagina, contexto, erros } = await abrir(2, largura);
    await pagina.goto(`${origem}/#home`);
    const botao = pagina.getByRole('button', { name: 'Dar acesso a alguém' });
    await expect(botao).toBeVisible({ timeout: 30_000 });
    await botao.click();
    const dialogo = pagina.getByRole('dialog', { name: 'Dar acesso a alguém' });
    await expect(dialogo).toBeVisible();
    await dialogo.getByRole('radio', { name: /Alguém da equipe/ }).check();
    await expect(dialogo.getByRole('combobox', { name: /Pessoa da equipe/ })).toBeVisible({
      timeout: 15_000,
    });
    await capturar(pagina, `e-cm-passo1-${largura}`);
    if (largura === 390) {
      await contexto.close();
      continue;
    }
    await dialogo.getByRole('combobox', { name: /Pessoa da equipe/ }).click();
    await pagina.getByRole('option', { name: ana.nome }).click();
    await expect(dialogo.getByRole('combobox', { name: /Pessoa da equipe/ })).toContainText(
      ana.nome,
    );
    await dialogo.getByRole('button', { name: 'Continuar' }).click();
    // Só o caso que ele gere aparece.
    await expect(dialogo.getByRole('checkbox', { name: 'Gabriel Fictício' })).toBeVisible();
    await expect(dialogo.getByRole('checkbox', { name: 'Marina Fictícia' })).toHaveCount(0);
    await dialogo.getByRole('checkbox', { name: 'Gabriel Fictício' }).check();
    await dialogo.getByRole('button', { name: 'Continuar' }).click();
    await dialogo
      .getByRole('textbox', { name: /Por que esta pessoa precisa de acesso/ })
      .fill('Cobrir as férias (fictício)');
    await confirmarAcesso(pagina, dialogo);
    await expect(dialogo.getByRole('heading', { name: 'Acesso dado' })).toBeVisible({
      timeout: 30_000,
    });
    await capturar(pagina, `e-cm-final-${largura}`);
    // Família pelo e-mail, no mesmo caso.
    await dialogo.getByRole('button', { name: 'Dar acesso a outra pessoa' }).click();
    await dialogo.getByRole('radio', { name: /Um familiar/ }).check();
    await dialogo.getByRole('textbox', { name: /E-mail da conta da família/ }).fill(helena.email);
    await dialogo.getByRole('button', { name: 'Continuar' }).click();
    await dialogo.getByRole('checkbox', { name: 'Gabriel Fictício' }).check();
    await dialogo.getByRole('button', { name: 'Continuar' }).click();
    await dialogo
      .getByRole('textbox', { name: /Por que esta pessoa precisa de acesso/ })
      .fill('Avó também acompanha (fictício)');
    await confirmarAcesso(pagina, dialogo);
    await expect(dialogo.getByRole('heading', { name: 'Acesso dado' })).toBeVisible({
      timeout: 30_000,
    });
    await dialogo.getByRole('button', { name: 'Fechar' }).first().click();
    await expect(dialogo).toHaveCount(0);
    // A área da Administração não existe para o CM: o endereço direto não monta a tela.
    await pagina.goto(`${origem}/#administracao/dar-acesso`);
    await expect(pagina.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(pagina.locator('[data-tela="dar-acesso"]')).toHaveCount(0);
    assert.deepEqual(erros, []);
    await contexto.close();
  }
  assert.equal(
    sql(
      `select count(*) from cadastro.acesso_paciente where usuario_id='${anaId}' and paciente_id='${gabriel}' and revogada_em is null and concedido_por_usuario_id='${pessoa(2)}'`,
    ),
    '1',
  );
  const familiaAgora = await pedir('/api/familiar/pacientes', familia);
  assert.ok(JSON.stringify(familiaAgora.json).includes(gabriel));
  console.log(
    'E. CM responsável: equipe (Ana) e família (Helena) ligadas ao Gabriel pela tela; Marina não é oferecida; sem área administrativa',
  );

  // ── F. Negativas pela API com sessões reais ──
  const fabioSessao = await primeiroAcesso(fabio.email, 'H'.repeat(22));
  const cm = await equipe(2, 'I'.repeat(22));
  const contar = () =>
    sql(
      "select (select count(*) from cadastro.acesso_paciente)::text || '/' || (select count(*) from identidade.acesso_gerenciado) || '/' || (select count(*) from identidade.concessao_equipe)",
    );
  const antes = contar();
  // 403 exato: a sessão foi reconhecida e a operação recusada (sessão quebrada daria 401).
  const negar = async (rotulo, headers, caminho, corpo, extra) => {
    const r = await pedir(caminho, { ...headers, ...(extra ?? {}) }, corpo);
    assert.equal(r.status, 403, `${rotulo}: ${r.status} ${JSON.stringify(r.json)}`);
  };
  // Escritas que o assistente usa: corpo bem formado; o servidor recusa e nada muda no banco.
  const escritas = async (rotulo, headers, paciente) => {
    const chave = { 'x-chave-idempotencia': crypto.randomUUID() };
    await negar(
      `${rotulo} · criar conta`,
      headers,
      '/api/acessos',
      {
        operacao_id: crypto.randomUUID(),
        nome: 'Intrusa Fictícia',
        email: 'intrusa-dar-acesso@example.test',
        funcao: 'profissional',
        metodo: 'interno',
        senha,
        motivo: 'x',
      },
      chave,
    );
    const convite = await pedir(
      '/api/admin/concessoes-equipe',
      { ...headers, ...chave },
      {
        entrada: {
          email: 'intrusa2-dar-acesso@example.test',
          perfil: 'profissional',
          metodo: 'google_workspace',
          motivo: 'x',
        },
        reserva_id: crypto.randomUUID(),
        geracao_reserva: 1,
      },
    );
    assert.notEqual(convite.status, 200, `${rotulo} · convite: ${JSON.stringify(convite.json)}`);
    const vinculoEquipe = await pedir(
      `/api/pacientes/${paciente}/acessos`,
      { ...headers, ...chave },
      {
        entrada: { usuario_id: pessoa(4), motivo: 'x', acesso_id: crypto.randomUUID() },
        reserva_id: crypto.randomUUID(),
        geracao_reserva: 1,
      },
    );
    assert.notEqual(
      vinculoEquipe.status,
      200,
      `${rotulo} · vínculo: ${JSON.stringify(vinculoEquipe.json)}`,
    );
    return `${rotulo}: convite ${convite.status}, vínculo ${vinculoEquipe.status}`;
  };
  const vinculo = (paciente) => ({
    paciente_id: paciente,
    acesso_id: crypto.randomUUID(),
    email: helena.email,
    motivo: 'x',
  });
  // Controles positivos: as mesmas sessões leem o que lhes cabe.
  assert.equal((await pedir('/api/pacientes?limite=25', anaSessao)).status, 200, 'controle Ana');
  assert.equal((await pedir('/api/familiar/pacientes', familia)).status, 200, 'controle família');
  assert.equal(
    (await pedir(`/api/pacientes/${gabriel}/equipe-catalogo`, cm.headers)).status,
    200,
    'controle CM',
  );
  const estados = [];
  for (const [rotulo, headers] of [
    ['profissional comum', anaSessao],
    ['financeiro', fabioSessao],
    ['família', familia],
  ]) {
    await negar(
      `${rotulo} · catálogo da equipe`,
      headers,
      `/api/pacientes/${gabriel}/equipe-catalogo`,
    );
    await negar(`${rotulo} · acesso da família`, headers, '/api/vinculo-familia', vinculo(gabriel));
    await negar(`${rotulo} · lista de Acessos`, headers, '/api/acessos');
    estados.push(await escritas(rotulo, headers, gabriel));
  }
  await negar(
    'CM no caso alheio · catálogo',
    cm.headers,
    `/api/pacientes/${marina}/equipe-catalogo`,
  );
  await negar('CM no caso alheio · família', cm.headers, '/api/vinculo-familia', vinculo(marina));
  await negar('CM · lista de Acessos', cm.headers, '/api/acessos');
  estados.push(await escritas('CM no caso alheio', cm.headers, marina));
  assert.equal(contar(), antes, 'acesso_paciente/acesso_gerenciado/concessao_equipe mudaram');
  console.log(`   escritas recusadas (status): ${estados.join('; ')}`);
  console.log(
    'F. negativas (403 exato, com controles positivos): profissional comum, Financeiro e Família recusados no catálogo, no acesso da família, em Acessos, na criação de conta e no vínculo de equipe; CM recusado no caso alheio e em Acessos; contas, convites e vínculos inalterados. O convite de equipe fica indisponível nesta pilha (503: sem idempotência no Vault) e NÃO conta como prova de autorização aqui',
  );
} finally {
  await navegador.close();
}
console.log('DAR_ACESSO_E2E_OK');
