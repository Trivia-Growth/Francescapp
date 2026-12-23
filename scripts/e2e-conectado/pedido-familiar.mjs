// Item 117. Uma instância de Chromium, contextos isolados. Saída somente por etapas fixas.
// Usa o mesmo servidor, proxy assinado e Auth local de convite-familiar-link.mjs.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import {
  caminhoPedidos,
  caminhoFila,
  recibosSchema,
} from '../../packages/contracts/src/pedido-familiar.ts';
import { caminhoPortalFamilia } from '../../packages/contracts/src/portal-familia.ts';
import {
  cabecalhoAssinaturaProxy,
  derivarSegredoDaRegra,
} from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { assinarComoNetlify } from '../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';
import {
  ambiente,
  chamar,
  contar,
  entrarEquipe,
  entrarFamilia,
  familiaA,
  familiaB,
  gravar,
  ler,
  P1,
  P2,
  sql,
} from './familia-dedicada-apoio.mjs';
import { preparar } from './pedido-familiar-fixture.mjs';

const { origem, baseAuth, mestra } = ambiente;
const pedidos = (caso) => caminhoPedidos.replace(':paciente_id', caso);
const fila = caminhoFila.replace(':paciente_id', P1);
const portal = (caso) => caminhoPortalFamilia.replace(':paciente_id', caso);
const resgate = '/api/auth/familiar/convite-link';
const ativacao = '/api/auth/familiar/ativar';
const auth = new Set([
  '/api/sessao',
  '/api/auth/familiar',
  '/api/auth/interno',
  '/api/familiar/sessao',
  resgate,
  ativacao,
]);
const prazo = { timeout: 20000 };
const cartao = (p) => p.getByRole('region', { name: 'Pedir acesso para outra pessoa' });
const painel = (p) => p.getByRole('region', { name: 'Pedidos de acesso familiar' });
const convites = (p) => p.getByRole('region', { name: 'Convites da família' });
const linha = (regiao, email) => regiao.getByRole('listitem').filter({ hasText: email });
const pendentes = () =>
  contar(`identidade.pedido_familiar where paciente_id='${P1}' and estado='pendente'`);
const efeitos = () =>
  ['identidade.convite_familiar', 'cadastro.acesso_paciente', 'auth.users'].map(contar);
const endereco = (n) => `pedido-117-${n}@example.test`;
const status = (page, path, method = 'GET') =>
  page.waitForResponse(
    (r) => new URL(r.url()).pathname === path && r.request().method() === method,
    prazo,
  );
let etapa = 'FIXTURE';
let largura = 0;
function fase(nome) {
  etapa = nome;
}
function ok() {
  console.log(`PEDIDO_${largura}_${etapa}_OK`);
}
let vazou = false;
async function pagina(browser, headers, modo = 'google') {
  const celular = largura === 390;
  const ctx = await browser.newContext({
    viewport: { width: largura, height: celular ? 844 : 900 },
    isMobile: celular,
    hasTouch: celular,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'block',
  });
  await ctx.route('**/*', async (rota) => {
    const req = rota.request();
    const url = new URL(req.url());
    if (url.origin !== origem) return rota.abort();
    if (
      url.pathname.startsWith('/api/') &&
      decodeURIComponent(url.pathname + url.search).includes('@')
    )
      vazou = true;
    if (!auth.has(url.pathname)) return rota.continue();
    const assinatura = await assinarComoNetlify(
      { site_url: origem },
      { segredo: await derivarSegredoDaRegra(mestra, 'auth', url.pathname) },
    );
    const response = await rota.fetch({
      url: `${baseAuth}/auth${url.pathname}${url.search}`,
      headers: {
        ...(await req.allHeaders()),
        [cabecalhoAssinaturaProxy]: assinatura,
        'x-region': 'sa-east-1',
      },
      maxRedirects: 0,
    });
    await rota.fulfill({ response });
  });
  if (headers) {
    await ctx.addCookies(
      headers.cookie.split('; ').map((par) => {
        const i = par.indexOf('=');
        return { name: par.slice(0, i), value: par.slice(i + 1), url: origem, httpOnly: true };
      }),
    );
    await ctx.addInitScript(
      ({ modo: m, fluxo, sid }) => {
        sessionStorage.setItem('modo-acesso', m);
        sessionStorage.setItem(`fluxo-${m}`, fluxo);
        sessionStorage.setItem(`sessao-${m}`, sid);
      },
      { modo, fluxo: headers['x-fluxo'], sid: headers['x-sessao'] },
    );
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  return page;
}
async function abrir(p, familia, esperado = 200) {
  const caminho = familia ? pedidos(P1) : fila;
  const resposta = status(p, caminho);
  if (p.url() === 'about:blank')
    await p.goto(`${origem}/#paciente/${P1}/${familia ? 'dados' : 'acesso-familia'}`);
  else await p.reload();
  const r = await resposta;
  assert.equal(r.status(), esperado);
  const area = familia ? cartao(p) : painel(p);
  if (esperado === 404) {
    await expect(area).toHaveCount(0, prazo);
    await expect(p.getByText(/Não foi possível confirmar/)).toHaveCount(0);
    return;
  }
  await expect(area).toBeVisible(prazo);
  await expect(area.getByText('Consultando pedidos…')).toHaveCount(0, prazo);
  assert.ok(await area.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  return (await r.json()).dados;
}
async function pedir(p, email, codigo = 200) {
  const area = cartao(p);
  const campo = area.getByLabel('E-mail da pessoa');
  await campo.fill(email);
  await campo.press('Tab');
  const enviar = area.getByRole('button', { name: 'Enviar pedido' });
  await expect(enviar).toBeFocused();
  assert.ok(await enviar.evaluate((el) => el.matches(':focus-visible')));
  const resposta = status(p, pedidos(P1), 'POST');
  await enviar.press('Enter');
  const r = await resposta;
  assert.equal(r.status(), codigo);
  const corpo = await r.json();
  assert.ok(!JSON.stringify(corpo).includes('@'));
  assert.ok(!decodeURIComponent(p.url()).includes('@'));
  if (codigo === 429) {
    assert.equal(corpo.erro.codigo, 'limite_excedido');
    await expect(area.getByRole('alert')).toContainText('Limite de pedidos em análise atingido');
    return;
  }
  await expect(area.getByText(/Só você vê este recibo/)).toBeVisible(prazo);
  await expect(campo).toHaveValue('');
  await expect(area).not.toContainText('@');
  return recibosSchema.parse(corpo.dados).itens;
}
async function decidir(p, email, acao) {
  const item = linha(painel(p), email);
  await expect(item).toHaveCount(1);
  const resposta = status(p, fila, 'POST');
  await item.getByRole('button', { name: acao, exact: true }).click();
  const r = await resposta;
  assert.equal(r.status(), 200);
  assert.ok(!JSON.stringify(await r.json()).includes('/convite-familiar/'));
  await expect(
    painel(p).getByText(acao === 'Aprovar' ? /Pedido aprovado/ : /Nenhum aviso foi enviado/),
  ).toBeVisible(prazo);
  await expect(item).toHaveCount(0);
}
async function vetar(browser, h, recibo_id, substituto) {
  const p = await pagina(browser, h);
  const retrato = await ler(h, '/api/meus-casos');
  assert.equal(retrato.status, 200);
  assert.equal(
    retrato.json.dados.casos.find((c) => c.paciente_id === P1)?.papel,
    substituto ? 'substituto' : undefined,
  );
  await p.goto(`${origem}/#paciente/${P1}/acesso-familia`);
  await p.waitForLoadState('networkidle');
  if (substituto) await expect(p.locator('#acesso-familia-email')).toBeVisible(prazo);
  await expect(painel(p)).toHaveCount(0);
  await expect(convites(p)).toHaveCount(0);
  for (const r of [await ler(h, fila), await gravar(h, fila, { acao: 'aprovar', recibo_id })]) {
    assert.equal(r.status, 403);
    assert.equal(r.json.erro.codigo, 'sem_permissao');
    assert.ok(!JSON.stringify(r.json).includes('@'));
  }
  await p.context().close();
}
async function copiar(admin, email) {
  await admin.bringToFront();
  await admin.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: origem });
  const item = linha(convites(admin), email);
  await item.getByRole('button', { name: 'Copiar link de convite', exact: true }).click();
  const dialogo = admin.getByRole('dialog', { name: 'Link de convite pronto' });
  await expect(dialogo).toBeVisible(prazo);
  const exibido = await dialogo.getByLabel('Link de convite', { exact: true }).inputValue();
  await dialogo.getByRole('button', { name: 'Copiar link' }).click();
  await expect(dialogo.getByText(/Link copiado/)).toBeVisible();
  const link = await admin.evaluate(async () => {
    const valor = await navigator.clipboard.readText();
    await navigator.clipboard.writeText('');
    return valor;
  });
  assert.equal(link, exibido);
  const url = new URL(link);
  assert.equal(url.origin, origem);
  assert.equal(url.pathname, '/convite-familiar/');
  assert.equal(url.search, '');
  assert.match(url.hash, /^#c=[A-Za-z0-9_-]{43}$/);
  await dialogo.getByRole('button', { name: 'Pronto' }).click();
  await expect(dialogo).toBeHidden();
  await expect(item.getByText(/Link ativo, vale até/)).toBeVisible(prazo);
  return link;
}

async function aceitar(browser, link, email, convite) {
  const entrada = await pagina(browser);
  const senha = `Ficticia-${randomUUID()}!`;
  const semVinculo = () =>
    assert.equal(
      contar(
        `cadastro.acesso_paciente a where a.id=(select acesso_id from identidade.pedido_familiar where id='${convite}') or a.usuario_id in (select id from auth.users where email='${email}')`,
      ),
      0,
    );
  semVinculo();
  const abrindo = status(entrada, resgate, 'POST');
  await entrada.goto(link);
  const resposta = await abrindo;
  assert.equal(resposta.status(), 200);
  assert.equal(resposta.request().headers().referer, undefined);
  await expect.poll(() => new URL(entrada.url()).hash).toBe('');
  await expect(entrada.getByRole('heading', { name: 'Confirme seu convite' })).toBeVisible(prazo);
  semVinculo();
  await entrada.getByLabel('Crie sua senha').fill(senha);
  const ativando = status(entrada, ativacao, 'POST');
  await entrada.getByRole('button', { name: 'Confirmar convite' }).click();
  assert.equal((await ativando).status(), 200);
  await expect(entrada.getByText(/Senha definida/)).toBeVisible(prazo);
  semVinculo();
  await entrada.getByRole('link', { name: 'Ir para a entrada da família' }).click();
  await entrarPelaTela(entrada, email, senha, true);
  await expect(entrada).toHaveURL(`${origem}/#paciente/${P1}/dados`, prazo);
  await expect(cartao(entrada)).toBeVisible(prazo);
  const unico = () => {
    assert.equal(
      contar(
        `cadastro.acesso_paciente a join auth.users u on u.id=a.usuario_id where u.email='${email}'`,
      ),
      1,
    );
    assert.equal(
      contar(`cadastro.acesso_paciente a join auth.users u on u.id=a.usuario_id join identidade.convite_familiar c on a.id=c.acesso_preautorizado_id
 where u.email='${email}' and c.id='${convite}' and c.estado='ativado' and a.paciente_id='${P1}' and a.revogada_em is null and a.concedido_por_usuario_id='${pessoa(2)}'`),
      1,
    );
  };
  unico();
  const headers = await entrada.evaluate(() => ({
    'x-fluxo': sessionStorage.getItem('fluxo-familiar'),
    'x-sessao': sessionStorage.getItem('sessao-familiar'),
  }));
  for (const [id, esperado] of [
    [P1, 200],
    [P2, 403],
  ]) {
    const r = await entrada.request.get(origem + portal(id), { headers });
    if (esperado === 200) assert.equal(r.status(), 200);
    else assert.ok([403, 404].includes(r.status()));
  }
  // Segunda entrada real, sem reapresentar o convite. A materialização permanece única.
  const repetir = await pagina(browser);
  await repetir.goto(origem);
  await entrarPelaTela(repetir, email, senha, false);
  await repetir.goto(`${origem}/#paciente/${P1}/dados`);
  await expect(cartao(repetir).getByLabel('E-mail da pessoa')).toBeVisible(prazo);
  unico();
  const usado = await chamar('auth', resgate, {
    metodo: 'POST',
    headers: { Origin: origem },
    corpo: { token: new URLSearchParams(new URL(link).hash.slice(1)).get('c') },
  });
  assert.equal(usado.status, 403);
  assert.equal(usado.json.erro.codigo, 'sem_permissao');
  assert.equal(usado.json.dados, undefined);
  await entrada.context().close();
  return repetir;
}
async function entrarPelaTela(p, email, senha, veioDoConvite) {
  const bloco = p.locator('#acesso-familiar');
  const resumo = bloco.locator('summary');
  await expect(resumo).toHaveText('Sou da família');
  await expect(resumo).toBeVisible(prazo);
  await expect(bloco).toHaveJSProperty('open', veioDoConvite);
  if (!veioDoConvite) await resumo.click();
  const login = bloco.locator('#familiar-login-form');
  await login.getByLabel('Seu e-mail', { exact: true }).fill(email);
  await login.getByLabel('Sua senha', { exact: true }).fill(senha);
  const autenticando = status(p, '/api/auth/familiar', 'POST');
  await login.getByRole('button', { name: 'Entrar', exact: true }).click();
  assert.equal((await autenticando).status(), 200);
  await expect(login).toBeHidden(prazo);
}

async function limites(a, b, hA, hB, novo, hAdmin) {
  fase('TETO_AUTOR');
  for (let i = 1; i <= 5; i++) await pedir(a, endereco(i));
  const antes = (await ler(hA, pedidos(P1))).json.dados.itens;
  await pedir(a, endereco(6), 429);
  await cartao(a).getByRole('button', { name: 'Consultar novamente' }).click();
  await expect(cartao(a).getByLabel('E-mail da pessoa')).toHaveValue(endereco(6));
  assert.deepEqual(await pedir(a, endereco(1)), antes);
  assert.equal(pendentes(), 5);
  ok();
  fase('TETO_CASO');
  const autores = [hB];
  for (const n of [8, 9]) {
    const fluxo = randomBytes(16).toString('base64url');
    const conta = await criarSessaoFicticia(ambiente, n, { fluxo, metodoAuth: 'password' });
    autores.push({ 'x-fluxo': fluxo, 'x-sessao': sessao(n), cookie: conta.cabecalhoCookie });
  }
  for (const [indice, h] of autores.entries()) {
    for (let i = 1; i <= 5; i++)
      assert.equal(
        (await gravar(h, pedidos(P1), { email: endereco((indice + 1) * 5 + i) })).status,
        200,
      );
  }
  assert.equal(pendentes(), 20);
  assert.deepEqual(await pedir(a, endereco(1)), antes);
  await pedir(novo, endereco(21), 429);
  await cartao(novo).getByRole('button', { name: 'Consultar novamente' }).click();
  const adesao = await pedir(novo, endereco(1));
  assert.equal(adesao.length, 1);
  assert.ok(!antes.some((item) => item.id === adesao[0].id));
  assert.equal(pendentes(), 20);
  await abrir(b, true);
  await expect(cartao(b).getByText(/Em análise/)).toHaveCount(5);
  ok();
  fase('VAGA_SEQUENCIAL');
  const filaCheia = await ler(hAdmin, fila);
  const alvo = filaCheia.json.dados.itens.find((item) => item.email === endereco(2));
  assert.equal(
    (await gravar(hAdmin, fila, { acao: 'recusar', recibo_id: alvo.recibo_id })).status,
    200,
  );
  assert.equal(pendentes(), 19);
  await pedir(a, endereco(21));
  assert.equal(pendentes(), 20);
  ok();
}
async function roteiro(browser, hA, hB, hAdmin, hCm) {
  const a = await pagina(browser, hA, 'familiar');
  const b = await pagina(browser, hB, 'familiar');
  const admin = await pagina(browser, hAdmin);
  if (largura === 390) {
    fase('DESLIGADO');
    assert.equal(
      sql(
        "select valor from identidade.configuracao_sistema where chave='ffcm.pedido_familiar.ativo'",
      ),
      'false',
    );
    await abrir(a, true, 404);
    await abrir(admin, false, 404);
    assert.equal((await gravar(hA, pedidos(P1), { email: endereco('desligado') })).status, 404);
    assert.equal(pendentes(), 0);
    sql(
      "update identidade.configuracao_sistema set valor='true' where chave='ffcm.pedido_familiar.ativo'",
    );
    ok();
  }
  fase('RECUSA');
  await abrir(a, true);
  const recusado = endereco(`recusa-${largura}`);
  const antes = efeitos();
  const enviado = await pedir(a, recusado);
  const registro = enviado.find((item) => item.estado === 'pendente');
  await abrir(admin, false);
  await decidir(admin, recusado, 'Recusar');
  assert.deepEqual(efeitos(), antes);
  assert.equal(pendentes(), 0);
  await abrir(a, true);
  await expect(linha(cartao(a), registro.id.slice(0, 8))).toContainText('Pedido recusado');
  ok();
  fase('RECIBOS_PRIVADOS');
  const email = endereco(`aceite-${largura}`);
  const recibo = (itens) => itens.filter((i) => i.estado === 'pendente');
  const meus = recibo(await pedir(a, email.toUpperCase()));
  assert.equal(meus.length, 1);
  const [primeiro] = meus;
  const inicial = await abrir(b, true);
  assert.equal(recibo(inicial.itens).length, 0);
  const outros = recibo(await pedir(b, email));
  assert.equal(outros.length, 1);
  assert.notEqual(outros[0].id, primeiro.id);
  assert.equal(pendentes(), 1);
  for (const [p, h, proprio, alheio] of [
    [a, hA, primeiro, outros[0]],
    [b, hB, outros[0], primeiro],
  ]) {
    const resposta = await abrir(p, true);
    assert.deepEqual(recibo(recibosSchema.parse(resposta).itens), [proprio]);
    assert.ok(!JSON.stringify(resposta).includes(alheio.id));
    await expect(cartao(p)).toContainText(proprio.id.slice(0, 8));
    await expect(cartao(p)).not.toContainText(alheio.id.slice(0, 8));
    await expect(cartao(p).getByRole('button', { name: 'Aprovar' })).toHaveCount(0);
    // A sessão dedicada pode ser barrada na autenticação da rota de equipe.
    const negada = await ler(h, fila);
    assert.ok([401, 403].includes(negada.status));
    assert.equal(
      negada.json.erro.codigo,
      negada.status === 401 ? 'nao_autenticado' : 'sem_permissao',
    );
    assert.equal(negada.json.dados, undefined);
  }
  assert.equal((await ler(hA, pedidos(P2))).status, 403);
  assert.equal((await gravar(hA, pedidos(P2), { email })).status, 403);
  const outro = await ler(hB, pedidos(P2));
  assert.equal(outro.status, 200);
  assert.deepEqual(outro.json.dados.itens, []);
  ok();
  fase('ALCADAS');
  const cm = await pagina(browser, hCm);
  const lista = await abrir(cm, false);
  assert.equal(lista.itens.length, 1);
  assert.equal(lista.itens[0].email, email);
  const { recibo_id } = lista.itens[0];
  await vetar(browser, await entrarEquipe(3), recibo_id, true);
  await vetar(browser, await entrarEquipe(0), recibo_id, false);
  assert.equal(pendentes(), 1);
  await decidir(cm, email, 'Aprovar');
  for (const p of [a, b]) {
    const dados = await abrir(p, true);
    const proprio = p === a ? primeiro : outros[0];
    assert.equal(dados.itens.find((i) => i.id === proprio.id)?.estado, 'aprovado');
    await expect(linha(cartao(p), proprio.id.slice(0, 8))).toContainText('Pedido aprovado');
  }
  await expect(convites(cm)).toHaveCount(0);
  await expect(cm.getByRole('button', { name: /copiar link|criar link/i })).toHaveCount(0);
  const tentativa = await gravar(hCm, '/api/admin/convites-familiares', {
    paciente_id: P1,
    email: endereco('vedado'),
    autorizar_acesso: true,
    canal: 'link',
    convite_id: randomUUID(),
    acesso_id: randomUUID(),
    tentativa_id: randomUUID(),
    motivo: 'Prova fictícia de negativo',
  });
  assert.equal(tentativa.status, 403);
  assert.deepEqual(efeitos(), [antes[0] + 1, antes[1], antes[2]]);
  const convite =
    sql(`select c.id from identidade.convite_familiar c join identidade.pedido_familiar p using(id)
 where c.paciente_id='${P1}' and c.acesso_autorizado_por='${pessoa(2)}' and p.estado='aprovado' and c.estado='pendente'`);
  assert.match(convite, /^[a-f0-9-]{36}$/);
  assert.equal(contar(`identidade.convite_familiar_link where convite_id='${convite}'`), 0);
  assert.equal(
    contar(
      `auditoria.evento where tipo_objeto='pedido_familiar' and objeto_id='${convite}' and ator_usuario_id='${pessoa(2)}' and acao='pedido_familiar.aprovar' and resultado='permitido'`,
    ),
    1,
  );
  await cm.context().close();
  ok();
  fase('COPIA_LOCAL');
  await abrir(admin, false);
  await expect(linha(convites(admin), recusado)).toHaveCount(0);
  const link = await copiar(admin, email);
  assert.equal(contar(`identidade.convite_familiar_link where convite_id='${convite}'`), 1);
  await admin.context().close();
  ok();
  fase('ACEITE_UNICO');
  const novo = await aceitar(browser, link, email, convite);
  assert.equal(pendentes(), 0);
  assert.equal(
    contar(`auditoria.evento e where tipo_objeto='pedido_familiar' and position('@' in e::text)>0`),
    0,
  );
  ok();
  if (largura === 1440) await limites(a, b, hA, hB, novo, hAdmin);
  await novo.context().close();
  assert.ok(!vazou);
  await a.context().close();
  await b.context().close();
}

let browser;
try {
  await preparar();
  fase('SESSOES');
  const hA = await entrarFamilia(familiaA);
  const hB = await entrarFamilia(familiaB);
  const hAdmin = await entrarEquipe(1);
  const hCm = await entrarEquipe(2);
  const canais = await ler(hAdmin, '/api/admin/convites-familiares');
  assert.deepEqual(canais.json.dados.canais, ['link']);
  fase('CHROMIUM');
  browser = await chromium.launch();
  for (largura of [390, 1440]) await roteiro(browser, hA, hB, hAdmin, hCm);
  console.log('PEDIDO_PORTAL_LINK_CONECTADO_OK');
} catch {
  console.log(`PEDIDO_${largura}_${etapa}_FALHOU`);
  process.exitCode = 1;
} finally {
  await browser?.close();
}
