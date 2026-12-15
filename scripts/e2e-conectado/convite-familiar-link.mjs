import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { caminhoPortalFamilia } from '../../packages/contracts/src/portal-familia.ts';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import {
  cabecalhoAssinaturaProxy,
  derivarSegredoDaRegra,
} from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { assinarComoNetlify } from '../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { sessao } from '../paridade-edge/tipos.ts';

// Convite da família por link copiável, conectado: Administradora gera o link na ficha (tela),
// a família abre o link, cria a senha e entra no portal do caso certo. Negativos por HTTP:
// CM não gera, link usado/regenerado/revogado/desconhecido responde igual, interruptor do banco
// fecha, token fora de auditoria. Dados fictícios.
const origem = process.env.FFCM_APP_ORIGIN;
const authBase = `http://127.0.0.1:${process.env.FFCM_E2E_AUTH_PORTA}/auth`;
const banco = `supabase_db_${process.env.FFCM_PILHA_PROJETO}`;
const evidencias = process.env.FFCM_E2E_EVIDENCIAS ?? 'test-results/convite-link';
const supabaseUrl = process.env.FFCM_SUPABASE_URL;
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const mestra = process.env.FFCM_PROXY_ASSINATURA_MESTRA;
assert.match(supabaseUrl ?? '', /^http:\/\/127\.0\.0\.1:554\d1$/);
assert.match(origem ?? '', /^http:\/\/localhost:554\d7$/);
assert.ok(anon && segredoJwt && mestra && process.env.FFCM_PILHA_PROJETO);
const fluxo = 'DDDDDDDDDDDDDDDDDDDDDD';
const senha = 'senha-ficticia-link-alfa!';
const convites = '/api/admin/convites-familiares';
const resgate = '/api/auth/familiar/convite-link';
const ativacao = '/api/auth/familiar/ativar';
const portal = (caso) => `${origem}${caminhoPortalFamilia.replace(':paciente_id', caso)}`;

const sql = (comando) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      banco,
      'psql',
      '-XAtq',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: comando, encoding: 'utf8' },
  ).trim();
const literal = (valor) => `'${valor.replaceAll("'", "''")}'`;
const chave = (nome) =>
  new Uint8Array(
    Buffer.from(
      sql(`select decrypted_secret from vault.decrypted_secrets where name=${literal(nome)}`),
      'base64',
    ),
  );
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
  chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
});
const admin1 = '10000000-0000-4000-8000-000000000001';
const cm = '10000000-0000-4000-8000-000000000002';
const caso = crypto.randomUUID();
const outroCaso = crypto.randomUUID();
const nomeCaso = 'Caso fictício do link [TESTE]';
const cifrarNome = (id, nome) =>
  cifra.cifrar(nome, { tabela: 'cadastro.paciente', registro_id: id, campo: 'nome', formato: 1 });
const [nomeCifrado, outroNome] = await Promise.all([
  cifrarNome(caso, nomeCaso),
  cifrarNome(outroCaso, 'Outro caso fictício [TESTE]'),
]);
const operacaoCm = crypto.randomUUID();
const cifraConta = (registro_id, campo, texto) =>
  cifra.cifrar(texto, { tabela: 'identidade.acesso_gerenciado', registro_id, campo, formato: 1 });
const [nomeCm, emailCm] = await Promise.all([
  cifraConta(operacaoCm, 'nome', 'CM Fictício'),
  cifraConta(operacaoCm, 'email', 'pessoa-ficticia-2@example.test'),
]);
const lote = crypto.randomUUID();
const chaves = [
  'ffcm.acessos.ativo',
  'ffcm.pacientes.ativo',
  'ffcm.cadastro.edicao_ativa',
  'ffcm.acesso_paciente.ativo',
  'ffcm.acesso_paciente.barreira_ativa',
  'ffcm.tarefas.ativas',
  'ffcm.tarefas.barreira_ativa',
  'ffcm.portal_familia.ativo',
];
sql(`
  insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id)
    values ('${lote}','fixture-convite-link','${admin1}');
  insert into operacao.configuracao_lote_teste(singleton,lote_teste_id)
    values (true,'${lote}') on conflict (singleton) do update set lote_teste_id=excluded.lote_teste_id;
  insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values
    ('${caso}',${literal(JSON.stringify(nomeCifrado))},'${admin1}'),
    ('${outroCaso}',${literal(JSON.stringify(outroNome))},'${admin1}');
  insert into identidade.acesso_gerenciado (operacao_id,usuario_id,concessao_id,nome_cifrado,
    email_cifrado,motivo_cifrado,email_hmac,subject_google,funcao,metodo,estado,
    criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
  select '${operacaoCm}','${cm}','30000000-0000-4000-8000-000000000002',
    ${literal(JSON.stringify(nomeCm))},${literal(JSON.stringify(emailCm))},'{}',
    identidade.email_auth_hmac_nativo('${cm}'),'google-${cm}','case_manager','google_workspace','ativo',
    '${admin1}','fixturelink-${operacaoCm}',repeat('a',43)
  where not exists (select 1 from identidade.acesso_gerenciado where usuario_id='${cm}');
  insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
    select gen_random_uuid(), chave,'true','booleano','Prova fictícia','servidor'
    from unnest(array[${chaves.map(literal).join(',')}]) chave
    on conflict(chave) do update set valor='true';
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.convite_familiar.link_ativo';
`);

const navegavel = new Set([
  '/api/sessao',
  '/api/auth/familiar',
  '/api/auth/interno',
  ativacao,
  resgate,
  '/api/familiar/sessao',
]);
const assinatura = async (caminho) =>
  assinarComoNetlify(
    { site_url: origem },
    { segredo: await derivarSegredoDaRegra(mestra, 'auth', caminho) },
  );
async function configurarNavegador(contexto) {
  await contexto.route('**/*', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    if (!navegavel.has(url.pathname)) return rota.continue();
    const resposta = await rota.fetch({
      url: `${authBase}${url.pathname}${url.search}`,
      headers: {
        ...(await rota.request().allHeaders()),
        [cabecalhoAssinaturaProxy]: await assinatura(url.pathname),
        'x-region': 'sa-east-1',
      },
      maxRedirects: 0,
    });
    await rota.fulfill({ response: resposta });
  });
}
async function pedir(cabecalhos, dados) {
  const resposta = await fetch(`${origem}${convites}`, {
    method: dados === undefined ? 'GET' : 'POST',
    headers: {
      ...cabecalhos,
      Origin: origem,
      ...(dados === undefined
        ? {}
        : { 'Content-Type': 'application/json', 'X-Chave-Idempotencia': crypto.randomUUID() }),
    },
    ...(dados === undefined ? {} : { body: JSON.stringify(dados) }),
    redirect: 'error',
  });
  return { status: resposta.status, retorno: await resposta.json() };
}
/** Resgate como a página faz: POST da mesma origem, passando pela assinatura do proxy. */
async function resgatar(token, extra = {}) {
  const resposta = await fetch(`${authBase}${resgate}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: origem,
      [cabecalhoAssinaturaProxy]: await assinatura(resgate),
      'x-region': 'sa-east-1',
      ...extra,
    },
    body: JSON.stringify({ token }),
    redirect: 'error',
  });
  const corpo = await resposta.json();
  return {
    status: resposta.status,
    codigo: corpo?.erro?.codigo,
    prova: corpo?.dados?.prova,
    referrer: resposta.headers.get('referrer-policy'),
    cache: resposta.headers.get('cache-control'),
  };
}
const tokenDe = (url) => new URLSearchParams(new URL(url).hash.slice(1)).get('c');
/** Ativação como a página faz (conta nova: ticket + senha). */
async function ativar(prova) {
  const resposta = await fetch(`${authBase}${ativacao}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: origem,
      'x-fluxo': fluxo,
      [cabecalhoAssinaturaProxy]: await assinatura(ativacao),
      'x-region': 'sa-east-1',
    },
    body: JSON.stringify({ prova, senha }),
  });
  return resposta.status;
}
const recusaUniforme = (r, rotulo) => {
  assert.equal(r.status, 403, `${rotulo}: status`);
  assert.equal(r.codigo, 'sem_permissao', `${rotulo}: código`);
  assert.equal(r.prova, undefined, `${rotulo}: sem ticket`);
};

const navegador = await chromium.launch();
mkdirSync(evidencias, { recursive: true });
try {
  const equipe = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, 1, { fluxo });
  const cabecalhos = { Cookie: equipe.cabecalhoCookie, 'X-Sessao': sessao(1), 'X-Fluxo': fluxo };
  const disponivel = await pedir(cabecalhos);
  assert.equal(disponivel.status, 200, disponivel.retorno?.erro?.codigo);
  assert.deepEqual(disponivel.retorno.dados.canais, ['link'], 'Sem caixa de e-mail: só o link.');

  // CM (profissional) não gera link: a regra é a mesma do convite atual (só Administradora).
  const sessaoCm = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, 2, { fluxo });
  const pedidoCm = await pedir(
    { Cookie: sessaoCm.cabecalhoCookie, 'X-Sessao': sessao(2), 'X-Fluxo': fluxo },
    {
      paciente_id: caso,
      email: 'familia-cm@example.test',
      autorizar_acesso: true,
      canal: 'link',
      convite_id: crypto.randomUUID(),
      acesso_id: crypto.randomUUID(),
      tentativa_id: crypto.randomUUID(),
      motivo: 'Prova fictícia de negativo',
    },
  );
  assert.equal(pedidoCm.status, 403, `CM gerou link: ${JSON.stringify(pedidoCm.retorno)}`);
  assert.equal(
    sql(`select count(*) from identidade.convite_familiar where paciente_id='${caso}'`),
    '0',
  );
  console.log('CONVITE_LINK_CM_NEGADO_OK');

  for (const width of [390, 1440]) {
    const viewport = { width, height: width === 390 ? 844 : 900 };
    const email = `familia-link-${width}@example.test`;
    const admin = await navegador.newContext({
      locale: 'pt-BR',
      viewport,
      serviceWorkers: 'block',
    });
    await configurarNavegador(admin);
    await admin.addCookies(
      [...equipe.cookies].map(([name, value]) => ({ name, value, url: origem })),
    );
    await admin.addInitScript(
      ({ f, sid }) => {
        sessionStorage.setItem('modo-acesso', 'google');
        sessionStorage.setItem('fluxo-google', f);
        sessionStorage.setItem('sessao-google', sid);
      },
      { f: fluxo, sid: sessao(1) },
    );
    await admin.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: origem });
    const gestao = await admin.newPage();
    await gestao.goto(`${origem}/#paciente/${caso}/acesso-familia`);
    const painel = gestao.getByRole('region', { name: 'Convites da família' });
    await expect(painel).toBeVisible({ timeout: 20_000 });
    await painel.getByLabel('E-mail da pessoa da família').fill(email);
    await painel.getByLabel('Autorizar este responsável a acompanhar o caso').check();
    await painel.getByRole('button', { name: 'Autorizar e criar link de convite' }).click();
    const dialogo = gestao.getByRole('dialog', { name: 'Link de convite pronto' });
    await expect(dialogo).toBeVisible({ timeout: 20_000 });
    await expect(
      dialogo.getByText('Quem tiver este link entra como a família deste caso.'),
    ).toBeVisible();
    await expect(dialogo.getByText(/O link vale até .* \(daqui a /)).toBeVisible();
    const link = await dialogo.getByLabel('Link de convite', { exact: true }).inputValue();
    assert.match(link, new RegExp(`^${origem}/convite-familiar/#c=[A-Za-z0-9_-]{43}$`));
    await dialogo.getByRole('button', { name: 'Copiar link' }).click();
    await expect(dialogo.getByText(/Link copiado|copie com o teclado/)).toBeVisible();
    await gestao.screenshot({ path: join(evidencias, `link-pronto-${width}.png`) });
    await dialogo.getByRole('button', { name: 'Pronto' }).click();
    await expect(dialogo).toBeHidden();
    await expect(painel.getByText(/Link ativo, vale até/)).toBeVisible();
    const token = tokenDe(link);
    // Banco: só o digest, nunca o token; auditoria sem token nem digest.
    const conviteId = sql(
      `select c.id from identidade.convite_familiar c where c.paciente_id='${caso}'
        and exists (select 1 from identidade.convite_familiar_link l where l.convite_id=c.id)
        order by c.criado_em desc limit 1`,
    );
    assert.equal(
      sql(`select count(*) from identidade.convite_familiar_link where convite_id='${conviteId}'
        and token_digest=encode(extensions.digest(convert_to(${literal(token)},'UTF8'),'sha256'),'hex')`),
      '1',
    );
    assert.equal(
      sql(
        `select count(*) from identidade.convite_familiar_link l where l::text like ${literal(`%${token}%`)}`,
      ),
      '0',
      'Token gravado no banco',
    );
    assert.equal(
      sql(`select count(*) from auditoria.evento e where e::text like ${literal(`%${token}%`)}
        or e::text like '%'||(select token_digest from identidade.convite_familiar_link where convite_id='${conviteId}')||'%'`),
      '0',
      'Token ou digest na auditoria',
    );

    // A família abre o link (tela): o token sai da barra e ela cria a senha.
    const familia = await navegador.newContext({
      locale: 'pt-BR',
      viewport,
      serviceWorkers: 'block',
    });
    await configurarNavegador(familia);
    const entrada = await familia.newPage();
    const resgatando = entrada.waitForResponse((r) => new URL(r.url()).pathname === resgate);
    await entrada.goto(link);
    const resgatado = await resgatando;
    assert.equal(resgatado.status(), 200);
    assert.equal(resgatado.request().headers().referer, undefined, 'Referer no resgate');
    await expect.poll(() => new URL(entrada.url()).hash).toBe('');
    await expect(entrada.getByRole('heading', { name: 'Confirme seu convite' })).toBeVisible();
    assert.equal(
      await entrada.evaluate(() => document.querySelector('meta[name="referrer"]')?.content),
      'no-referrer',
    );
    await entrada.screenshot({ path: join(evidencias, `familia-cria-senha-${width}.png`) });
    await entrada.getByLabel('Crie sua senha').fill(senha);
    const ativando = entrada.waitForResponse((r) => new URL(r.url()).pathname === ativacao);
    await entrada.getByRole('button', { name: 'Confirmar convite' }).click();
    const ativado = await ativando;
    assert.equal(ativado.status(), 200, (await ativado.json().catch(() => null))?.erro?.codigo);
    await expect(entrada.getByText(/Senha definida/)).toBeVisible();
    await entrada.getByRole('link', { name: 'Ir para a entrada da família' }).click();
    const login = entrada.locator('#familiar-login-form');
    await login.getByLabel('E-mail').fill(email);
    await login.getByLabel('Senha').fill(senha);
    await login.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(entrada).toHaveURL(`${origem}/#paciente/${caso}/dados`, { timeout: 20_000 });
    const sessaoFamilia = await entrada.evaluate(() => ({
      'X-Fluxo': sessionStorage.getItem('fluxo-familiar'),
      'X-Sessao': sessionStorage.getItem('sessao-familiar'),
    }));
    assert.equal(
      (await entrada.request.get(portal(caso), { headers: sessaoFamilia })).status(),
      200,
    );
    // Negativo de audiência: o mesmo acesso não abre o portal de outro caso.
    assert.notEqual(
      (await entrada.request.get(portal(outroCaso), { headers: sessaoFamilia })).status(),
      200,
    );
    await entrada.screenshot({ path: join(evidencias, `portal-familia-${width}.png`) });
    // Uso único: o mesmo link não abre mais.
    recusaUniforme(await resgatar(token), `${width}px link usado`);
    await familia.close();
    await admin.close();
  }
  console.log('CONVITE_LINK_TELA_ACEITE_PORTAL_USO_UNICO_OK');

  // Regenerar e revogar, por HTTP, num segundo convite.
  const email = 'familia-link-regenerar@example.test';
  const pedido = {
    paciente_id: outroCaso,
    email,
    autorizar_acesso: true,
    canal: 'link',
    convite_id: crypto.randomUUID(),
    acesso_id: crypto.randomUUID(),
    tentativa_id: crypto.randomUUID(),
    motivo: 'Prova fictícia de regeneração',
  };
  const primeiro = await pedir(cabecalhos, pedido);
  assert.equal(primeiro.status, 200, primeiro.retorno?.erro?.codigo);
  assert.equal(primeiro.retorno.dados.envio, 'enviado');
  const tokenA = tokenDe(primeiro.retorno.dados.link.url);
  const horas = (Date.parse(primeiro.retorno.dados.link.expira_em) - Date.now()) / 3_600_000;
  assert.ok(horas > 0.9 && horas <= 1, `Conta nova vence pelo OTP do Auth (1 h): ${horas}`);
  const a = await resgatar(tokenA);
  assert.equal(a.status, 200);
  assert.equal(a.referrer, 'no-referrer');
  assert.match(a.cache ?? '', /no-store/);
  const segundo = await pedir(cabecalhos, {
    reenviar: true,
    canal: 'link',
    convite_id: pedido.convite_id,
    tentativa_id: crypto.randomUUID(),
  });
  assert.equal(segundo.status, 200, segundo.retorno?.erro?.codigo);
  const tokenB = tokenDe(segundo.retorno.dados.link.url);
  assert.notEqual(tokenA, tokenB);
  recusaUniforme(await resgatar(tokenA), 'link anterior à regeneração');
  assert.equal((await resgatar(tokenB)).status, 200);
  // A prova do link anterior também não ativa mais (ticket de outra tentativa).
  const ativarAntiga = await fetch(`${authBase}${ativacao}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: origem,
      'x-fluxo': fluxo,
      [cabecalhoAssinaturaProxy]: await assinatura(ativacao),
      'x-region': 'sa-east-1',
    },
    body: JSON.stringify({ prova: a.prova, senha }),
  });
  assert.equal(ativarAntiga.status, 403, 'Ticket do link anterior ativou');
  const revogado = await pedir(cabecalhos, { revogar_link: true, convite_id: pedido.convite_id });
  assert.equal(revogado.status, 200, revogado.retorno?.erro?.codigo);
  assert.equal(revogado.retorno.dados.revogado, true);
  recusaUniforme(await resgatar(tokenB), 'link revogado');
  // Desconhecido e malformado: a mesma recusa.
  recusaUniforme(await resgatar('Z'.repeat(43)), 'token desconhecido');
  recusaUniforme(await resgatar('curto'), 'token malformado');
  // Outra origem não resgata.
  assert.equal((await resgatar(tokenB, { Origin: 'https://outra.example.test' })).status, 403);
  // Interruptor do banco desligado: gerar e resgatar fecham; revogar continua.
  const terceiro = await pedir(cabecalhos, {
    reenviar: true,
    canal: 'link',
    convite_id: pedido.convite_id,
    tentativa_id: crypto.randomUUID(),
  });
  assert.equal(terceiro.status, 200);
  const tokenC = tokenDe(terceiro.retorno.dados.link.url);
  // Achado 1 da revisão: o que fica no banco não serve sem o token. Lido direto da tabela e
  // reapresentado à ativação, é recusado; não há ticket em claro guardado.
  const guardado = sql(
    `select prova_cifrada::text from identidade.convite_familiar_link where convite_id='${pedido.convite_id}'`,
  );
  assert.ok(guardado && !guardado.includes('selo'), 'Ticket em claro no banco');
  assert.notEqual(await ativar(JSON.parse(guardado)), 200, 'Ativou com o que está no banco');
  const resgatadoC = await resgatar(tokenC);
  assert.equal(resgatadoC.status, 200);
  sql(
    `update identidade.configuracao_sistema set valor='false' where chave='ffcm.convite_familiar.link_ativo'`,
  );
  recusaUniforme(await resgatar(tokenC), 'interruptor do banco desligado');
  // Achado 3: o ticket já resgatado também não ativa com a chave do banco desligada.
  assert.equal(await ativar(resgatadoC.prova), 403, 'Ativou com a chave do banco desligada');
  const quarto = await pedir(cabecalhos, {
    reenviar: true,
    canal: 'link',
    convite_id: pedido.convite_id,
    tentativa_id: crypto.randomUUID(),
  });
  assert.equal(quarto.retorno?.dados?.link, undefined, 'Gerou link com o banco desligado');
  assert.equal(
    (await pedir(cabecalhos, { revogar_link: true, convite_id: pedido.convite_id })).status,
    200,
  );
  sql(
    `update identidade.configuracao_sistema set valor='true' where chave='ffcm.convite_familiar.link_ativo'`,
  );
  recusaUniforme(await resgatar(tokenC), 'link revogado com o banco desligado');
  assert.ok(
    Number(
      sql(`select count(distinct acao) from auditoria.evento where acao in
        ('convite_familiar.gerar_link','convite_familiar.revogar_link','convite_familiar.resgatar_link')`),
    ) === 3,
    'Geração, revogação e resgate auditados',
  );
  console.log('CONVITE_LINK_REGENERAR_REVOGAR_UNIFORME_INTERRUPTOR_OK');
} finally {
  await navegador.close();
}
