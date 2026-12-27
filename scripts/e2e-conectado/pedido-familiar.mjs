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
import { observarAberturaCm } from './pedido-familiar-abertura.mjs';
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
const endereco = (n) => `pedido-117-${largura}-${n}@example.test`;
const status = (page, path, method = 'GET') =>
  page.waitForResponse(
    (r) => new URL(r.url()).pathname === path && r.request().method() === method,
    prazo,
  );
let etapa = 'FIXTURE';
let largura = 0;
let assercao = 'INICIO';
function passo(codigo) {
  assercao = codigo;
  console.log(`PEDIDO_${largura}_${etapa}_ANTES_${codigo}`);
}
function fase(nome) {
  etapa = nome;
  passo('INICIO');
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
async function abrirComoTitular(p) {
  const monitor = observarAberturaCm(p, {
    origem,
    caso: P1,
    fila,
    registrar: (codigo) => console.log(`PEDIDO_${largura}_ALCADAS_EVENTO_${codigo}`),
  });
  const receber = async (nome) => {
    await expect.poll(() => monitor.resposta(nome) !== undefined, prazo).toBe(true);
    return monitor.resposta(nome);
  };
  try {
    passo('NAVEGAR_CM');
    await p.goto(`${origem}/#paciente/${P1}/acesso-familia`);
    passo('SESSAO_CM');
    const sessaoCm = await receber('SESSAO');
    assert.equal(sessaoCm.status(), 200);
    const { usuario } = (await sessaoCm.json()).dados;
    assert.equal(usuario.id, pessoa(2));
    assert.equal(usuario.perfil, 'profissional');
    assert.equal(usuario.funcao, 'case_manager');
    passo('CARTEIRA_CM');
    const carteira = await receber('CARTEIRA');
    assert.equal(carteira.status(), 200);
    assert.ok((await carteira.json()).dados.itens.some((item) => item.id === P1));
    passo('TITULAR_CM');
    const gestao = await receber('PAPEL');
    assert.equal(gestao.status(), 200);
    assert.equal(
      (await gestao.json()).dados.casos.find((c) => c.paciente_id === P1)?.papel,
      'titular',
    );
    passo('ABA_CM');
    await expect(p.locator('#ficha-aba-acesso-familia')).toHaveCount(1, prazo);
    passo('SECAO_CM');
    await expect(p.locator('#ficha-painel [data-secao="acesso-familia"]')).toBeVisible(prazo);
    passo('EMISSAO_GET_FILA');
    await expect.poll(monitor.emitiu, prazo).toBe(true);
    passo('RETORNO_GET_FILA');
    const resposta = await receber('FILA');
    passo('STATUS_FILA');
    assert.equal(resposta.status(), 200);
    passo('RENDERIZAR_FILA');
    const dados = (await resposta.json()).dados;
    await expect(painel(p)).toBeVisible(prazo);
    await expect(painel(p).getByRole('listitem')).toHaveCount(dados.itens.length, prazo);
    await conferirArea(p, painel(p));
    return dados;
  } finally {
    monitor.fechar();
  }
}
async function abrir(p, familia, esperado = 200) {
  passo(familia ? 'ABRIR_PORTAL' : 'ABRIR_FILA');
  const caminho = familia ? pedidos(P1) : fila;
  const [r] = await Promise.all([
    status(p, caminho),
    p.url() === 'about:blank'
      ? p.goto(`${origem}/#paciente/${P1}/${familia ? 'dados' : 'acesso-familia'}`)
      : p.reload(),
  ]);
  passo('RESPOSTA_ABERTURA');
  assert.equal(r.status(), esperado);
  const area = familia ? cartao(p) : painel(p);
  if (esperado === 404) {
    passo('CARTAO_AUSENTE');
    await expect(area).toHaveCount(0, prazo);
    await expect(p.getByText(/Não foi possível confirmar/)).toHaveCount(0);
    return;
  }
  passo('CARTAO_VISIVEL');
  await conferirArea(p, area);
  return (await r.json()).dados;
}
async function conferirArea(p, area) {
  await expect(area).toBeVisible(prazo);
  await expect(area.getByText('Consultando pedidos…')).toHaveCount(0, prazo);
  passo('LARGURA');
  assert.ok(await area.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}
async function pedir(p, email, codigo = 200) {
  const area = cartao(p);
  const campo = area.getByLabel('E-mail da pessoa');
  passo('EMAIL');
  await campo.fill(email);
  passo('FOCO');
  await campo.press('Tab');
  const enviar = area.getByRole('button', { name: 'Enviar pedido' });
  await expect(enviar).toBeFocused();
  assert.ok(await enviar.evaluate((el) => el.matches(':focus-visible')));
  passo('ENVIAR');
  const [r] = await Promise.all([status(p, pedidos(P1), 'POST'), enviar.press('Enter')]);
  passo('RESPOSTA_PEDIDO');
  assert.equal(r.status(), codigo);
  passo('SEM_ENDERECO');
  const corpo = await r.json();
  assert.ok(!JSON.stringify(corpo).includes('@'));
  assert.ok(!decodeURIComponent(p.url()).includes('@'));
  if (codigo === 429) {
    passo('ALERTA_LIMITE');
    assert.equal(corpo.erro.codigo, 'limite_excedido');
    await expect(area.getByRole('alert')).toContainText('Limite de pedidos em análise atingido');
    return;
  }
  passo('RECIBO_PRIVADO');
  await expect(area.getByText(/Só você vê este recibo/)).toBeVisible(prazo);
  await expect(campo).toHaveValue('');
  await expect(area).not.toContainText('@');
  return recibosSchema.parse(corpo.dados).itens;
}
async function decidir(p, email, acao) {
  passo('ALVO_DECISAO');
  const item = linha(painel(p), email);
  await expect(item).toHaveCount(1);
  passo('DECIDIR');
  const [r] = await Promise.all([
    status(p, fila, 'POST'),
    item.getByRole('button', { name: acao, exact: true }).click(),
  ]);
  passo('RETORNO_DECISAO');
  assert.equal(r.status(), 200);
  assert.ok(!JSON.stringify(await r.json()).includes('/convite-familiar/'));
  passo('CONFIRMACAO_DECISAO');
  await expect(
    painel(p).getByText(acao === 'Aprovar' ? /Pedido aprovado/ : /Nenhum aviso foi enviado/),
  ).toBeVisible(prazo);
  await expect(item).toHaveCount(0);
}
async function vetar(browser, h, recibo_id, substituto) {
  const p = await pagina(browser, h);
  passo('PAPEL_EQUIPE');
  const retrato = await ler(h, '/api/meus-casos');
  assert.equal(retrato.status, 200);
  assert.equal(
    retrato.json.dados.casos.find((c) => c.paciente_id === P1)?.papel,
    substituto ? 'substituto' : undefined,
  );
  passo('FICHA_NEGADA');
  await p.goto(`${origem}/#paciente/${P1}/acesso-familia`);
  await p.waitForLoadState('networkidle');
  if (substituto) await expect(p.locator('#acesso-familia-email')).toBeVisible(prazo);
  passo('FILA_OCULTA');
  await expect(painel(p)).toHaveCount(0);
  await expect(convites(p)).toHaveCount(0);
  for (const decidir of [false, true]) {
    passo(decidir ? 'NEGAR_DECISAO' : 'NEGAR_LEITURA');
    const r = decidir ? await gravar(h, fila, { acao: 'aprovar', recibo_id }) : await ler(h, fila);
    assert.equal(r.status, 403);
    assert.equal(r.json.erro.codigo, 'sem_permissao');
    assert.ok(!JSON.stringify(r.json).includes('@'));
  }
  await p.context().close();
}
async function copiar(admin, email) {
  passo('EMITIR_LINK');
  await admin.bringToFront();
  await admin.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: origem });
  const item = linha(convites(admin), email);
  await item.getByRole('button', { name: 'Copiar link de convite', exact: true }).click();
  passo('DIALOGO');
  const dialogo = admin.getByRole('dialog', { name: 'Link de convite pronto' });
  await expect(dialogo).toBeVisible(prazo);
  const exibido = await dialogo.getByLabel('Link de convite', { exact: true }).inputValue();
  passo('COPIAR');
  await dialogo.getByRole('button', { name: 'Copiar link' }).click();
  await expect(dialogo.getByText(/Link copiado/)).toBeVisible();
  passo('CLIPBOARD');
  const link = await admin.evaluate(async () => {
    const valor = await navigator.clipboard.readText();
    await navigator.clipboard.writeText('');
    return valor;
  });
  passo('FORMATO_LINK');
  assert.equal(link, exibido);
  const url = new URL(link);
  assert.equal(url.origin, origem);
  assert.equal(url.pathname, '/convite-familiar/');
  assert.equal(url.search, '');
  assert.match(url.hash, /^#c=[A-Za-z0-9_-]{43}$/);
  passo('FECHAR_DIALOGO');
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
        `cadastro.acesso_paciente a where a.id=(select acesso_preautorizado_id from identidade.convite_familiar where id='${convite}') or a.usuario_id in (select id from auth.users where email='${email}')`,
      ),
      0,
    );
  passo('ANTES_RESGATE');
  semVinculo();
  passo('RESGATAR');
  const [resposta] = await Promise.all([status(entrada, resgate, 'POST'), entrada.goto(link)]);
  passo('SEM_REFERENCIA');
  assert.equal(resposta.status(), 200);
  assert.equal(resposta.request().headers().referer, undefined);
  await expect.poll(() => new URL(entrada.url()).hash).toBe('');
  await expect(entrada.getByRole('heading', { name: 'Confirme seu convite' })).toBeVisible(prazo);
  passo('ANTES_CONFIRMACAO');
  semVinculo();
  passo('CONFIRMAR');
  await entrada.getByLabel('Crie sua senha').fill(senha);
  const [ativando] = await Promise.all([
    status(entrada, ativacao, 'POST'),
    entrada.getByRole('button', { name: 'Confirmar convite' }).click(),
  ]);
  passo('ATIVAR');
  assert.equal(ativando.status(), 200);
  await expect(entrada.getByText(/Senha definida/)).toBeVisible(prazo);
  passo('ANTES_LOGIN');
  semVinculo();
  passo('IR_LOGIN');
  await entrada.getByRole('link', { name: 'Ir para a entrada da família' }).click();
  await entrarPelaTela(entrada, email, senha, true);
  passo('DESTINO');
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
  passo('VINCULO_UNICO');
  unico();
  const headers = await entrada.evaluate(() => ({
    'x-fluxo': sessionStorage.getItem('fluxo-familiar'),
    'x-sessao': sessionStorage.getItem('sessao-familiar'),
  }));
  for (const [id, esperado] of [
    [P1, 200],
    [P2, 403],
  ]) {
    passo('AUDIENCIA_PORTAL');
    const r = await entrada.request.get(origem + portal(id), { headers });
    if (esperado === 200) assert.equal(r.status(), 200);
    else assert.ok([403, 404].includes(r.status()));
  }
  // Segunda entrada real, sem reapresentar o convite. A materialização permanece única.
  passo('NOVA_ABA');
  const repetir = await pagina(browser);
  await repetir.goto(origem);
  await entrarPelaTela(repetir, email, senha, false);
  passo('REABRIR_PORTAL');
  await repetir.goto(`${origem}/#paciente/${P1}/dados`);
  await expect(cartao(repetir).getByLabel('E-mail da pessoa')).toBeVisible(prazo);
  passo('VINCULO_UNICO');
  unico();
  passo('REUSO_NEGADO');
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
  passo(veioDoConvite ? 'LOGIN_CONVITE' : 'LOGIN_COMUM');
  const bloco = p.locator('#acesso-familiar');
  const resumo = bloco.locator('summary');
  await expect(resumo).toHaveText('Sou da família');
  await expect(resumo).toBeVisible(prazo);
  await expect(bloco).toHaveJSProperty('open', veioDoConvite);
  if (!veioDoConvite) await resumo.click();
  passo('LOGIN_CAMPOS');
  const login = bloco.locator('#familiar-login-form');
  await login.getByLabel('Seu e-mail', { exact: true }).fill(email);
  await login.getByLabel('Sua senha', { exact: true }).fill(senha);
  passo('LOGIN_POST');
  const [autenticando] = await Promise.all([
    status(p, '/api/auth/familiar', 'POST'),
    login.getByRole('button', { name: 'Entrar', exact: true }).click(),
  ]);
  assert.equal(autenticando.status(), 200);
  await expect(login).toBeHidden(prazo);
}

async function limites(a, b, hA, hB, novo, hAdmin) {
  fase('TETO_AUTOR');
  passo('CINCO');
  for (let i = 1; i <= 5; i++) await pedir(a, endereco(i));
  passo('LISTAR_AUTOR');
  const antes = (await ler(hA, pedidos(P1))).json.dados.itens;
  await pedir(a, endereco(6), 429);
  passo('RECUPERAR_CAMPO');
  await cartao(a).getByRole('button', { name: 'Consultar novamente' }).click();
  await expect(cartao(a).getByLabel('E-mail da pessoa')).toHaveValue(endereco(6));
  const retomadaAutor = await pedir(a, endereco(1));
  passo('RETOMAR_AUTOR');
  assert.deepEqual(retomadaAutor, antes);
  assert.equal(pendentes(), 5);
  ok();
  fase('TETO_CASO');
  const autores = [hB];
  for (const n of [8, 9]) {
    const fluxo = randomBytes(16).toString('base64url');
    const conta = await criarSessaoFicticia(ambiente, n, { fluxo, metodoAuth: 'password' });
    autores.push({ 'x-fluxo': fluxo, 'x-sessao': sessao(n), cookie: conta.cabecalhoCookie });
  }
  passo('PREENCHER_CASO');
  for (const [indice, h] of autores.entries()) {
    for (let i = 1; i <= 5; i++)
      assert.equal(
        (await gravar(h, pedidos(P1), { email: endereco((indice + 1) * 5 + i) })).status,
        200,
      );
  }
  passo('VINTE');
  assert.equal(pendentes(), 20);
  const retomadaCaso = await pedir(a, endereco(1));
  passo('RETOMAR_CASO');
  assert.deepEqual(retomadaCaso, antes);
  await pedir(novo, endereco(21), 429);
  passo('OUTRO_AUTOR');
  await cartao(novo).getByRole('button', { name: 'Consultar novamente' }).click();
  const adesao = await pedir(novo, endereco(1));
  passo('PROTOCOLO_DISTINTO');
  assert.equal(adesao.length, 1);
  assert.ok(!antes.some((item) => item.id === adesao[0].id));
  passo('VINTE');
  assert.equal(pendentes(), 20);
  await abrir(b, true);
  passo('CINCO_VISIVEIS');
  await expect(cartao(b).getByText(/Em análise/)).toHaveCount(5);
  ok();
  fase('VAGA_SEQUENCIAL');
  passo('LIBERAR');
  const filaCheia = await ler(hAdmin, fila);
  const alvo = filaCheia.json.dados.itens.find((item) => item.email === endereco(2));
  assert.equal(
    (await gravar(hAdmin, fila, { acao: 'recusar', recibo_id: alvo.recibo_id })).status,
    200,
  );
  passo('DEZENOVE');
  assert.equal(pendentes(), 19);
  await pedir(a, endereco(21));
  passo('VINTE');
  assert.equal(pendentes(), 20);
  ok();
}
async function desligado(browser, hA, hAdmin) {
  fase('DESLIGADO');
  const a = await pagina(browser, hA, 'familiar');
  const admin = await pagina(browser, hAdmin);
  passo('CHAVE_ORIGINAL');
  assert.equal(
    sql(
      "select valor from identidade.configuracao_sistema where chave='ffcm.pedido_familiar.ativo'",
    ),
    'false',
  );
  passo('ABRIR_PORTAL');
  let leituras = 0;
  a.on('request', (req) => {
    if (new URL(req.url()).pathname === pedidos(P1)) leituras++;
  });
  const [feed] = await Promise.all([
    status(a, portal(P1)),
    a.goto(`${origem}/#paciente/${P1}/dados`),
  ]);
  passo('RESPOSTA_ABERTURA');
  assert.equal(feed.status(), 200);
  assert.equal((await feed.json()).dados.pedidos_acesso_disponiveis, undefined);
  await expect(a.locator('#portal-equipe')).toBeVisible(prazo);
  passo('CARTAO_AUSENTE');
  await expect(cartao(a)).toHaveCount(0);
  await expect(a.getByText(/Não foi possível confirmar/)).toHaveCount(0);
  assert.equal((await ler(hA, pedidos(P1))).status, 404);
  await abrir(admin, false, 404);
  passo('POST_DESLIGADO');
  assert.equal((await gravar(hA, pedidos(P1), { email: endereco('desligado') })).status, 404);
  passo('FILA_VAZIA');
  assert.equal(pendentes(), 0);
  assert.equal(leituras, 0);
  await a.context().close();
  await admin.context().close();
  ok();
}

// Mesmo lote descartável. Apenas a Administradora encerra as pendências desta
// largura pela API normal. Não apagar histórico nem decidir pedidos alheios.
async function encerrarFila(hAdmin) {
  fase('ISOLAMENTO');
  passo('LOTE_EXCLUSIVO');
  const lista = await ler(hAdmin, fila);
  assert.equal(lista.status, 200);
  const esperados = new Set(Array.from({ length: 21 }, (_, i) => endereco(i + 1)));
  esperados.delete(endereco(2));
  assert.equal(lista.json.dados.itens.length, 20);
  assert.deepEqual(new Set(lista.json.dados.itens.map((item) => item.email)), esperados);
  const antes = efeitos();
  passo('ENCERRAR_PENDENCIAS');
  for (const { recibo_id } of lista.json.dados.itens) {
    const r = await gravar(hAdmin, fila, { acao: 'recusar', recibo_id });
    assert.equal(r.status, 200);
  }
  passo('CONFIRMAR_LIMPEZA');
  assert.equal(pendentes(), 0);
  passo('SEM_EFEITOS');
  assert.deepEqual(efeitos(), antes);
  ok();
}

async function roteiro(browser, hA, hB, hAdmin, hCm) {
  fase('RECUSA');
  passo('FILA_VAZIA');
  assert.equal(pendentes(), 0);
  const a = await pagina(browser, hA, 'familiar');
  const b = await pagina(browser, hB, 'familiar');
  const admin = await pagina(browser, hAdmin);
  await abrir(a, true);
  const recusado = endereco('recusa');
  const antes = efeitos();
  const enviado = await pedir(a, recusado);
  const registro = enviado.find((item) => item.estado === 'pendente');
  await abrir(admin, false);
  await decidir(admin, recusado, 'Recusar');
  passo('SEM_EFEITOS');
  assert.deepEqual(efeitos(), antes);
  passo('FILA_VAZIA');
  assert.equal(pendentes(), 0);
  await abrir(a, true);
  passo('ESTADO_RECUSADO');
  await expect(linha(cartao(a), registro.id.slice(0, 8))).toContainText('Pedido recusado');
  ok();
  fase('RECIBOS_PRIVADOS');
  const email = endereco('aceite');
  const recibo = (itens) => itens.filter((i) => i.estado === 'pendente');
  const meus = recibo(await pedir(a, email.toUpperCase()));
  passo('PRIMEIRO_RECIBO');
  assert.equal(meus.length, 1);
  const [primeiro] = meus;
  const inicial = await abrir(b, true);
  assert.equal(recibo(inicial.itens).length, 0);
  const outros = recibo(await pedir(b, email));
  passo('SEGUNDO_RECIBO');
  assert.equal(outros.length, 1);
  assert.notEqual(outros[0].id, primeiro.id);
  assert.equal(pendentes(), 1);
  for (const [p, h, proprio, alheio] of [
    [a, hA, primeiro, outros[0]],
    [b, hB, outros[0], primeiro],
  ]) {
    const resposta = await abrir(p, true);
    passo('PRIVACIDADE_HTTP');
    assert.deepEqual(recibo(recibosSchema.parse(resposta).itens), [proprio]);
    assert.ok(!JSON.stringify(resposta).includes(alheio.id));
    passo('PRIVACIDADE_TELA');
    await expect(cartao(p)).toContainText(proprio.id.slice(0, 8));
    await expect(cartao(p)).not.toContainText(alheio.id.slice(0, 8));
    await expect(cartao(p).getByRole('button', { name: 'Aprovar' })).toHaveCount(0);
    // A sessão dedicada pode ser barrada na autenticação da rota de equipe.
    passo('FAMILIAR_SEM_FILA');
    const negada = await ler(h, fila);
    assert.ok([401, 403].includes(negada.status));
    assert.equal(
      negada.json.erro.codigo,
      negada.status === 401 ? 'nao_autenticado' : 'sem_permissao',
    );
    assert.equal(negada.json.dados, undefined);
  }
  passo('OUTRO_CASO');
  assert.equal((await ler(hA, pedidos(P2))).status, 403);
  assert.equal((await gravar(hA, pedidos(P2), { email })).status, 403);
  const outro = await ler(hB, pedidos(P2));
  assert.equal(outro.status, 200);
  assert.deepEqual(outro.json.dados.itens, []);
  ok();
  fase('ALCADAS');
  const cm = await pagina(browser, hCm);
  const lista = await abrirComoTitular(cm);
  passo('FILA_CM');
  assert.equal(lista.itens.length, 1);
  assert.equal(lista.itens[0].email, email);
  const { recibo_id } = lista.itens[0];
  ok();
  fase('SUBSTITUTO');
  await vetar(browser, await entrarEquipe(3), recibo_id, true);
  ok();
  fase('SEM_VINCULO');
  await vetar(browser, await entrarEquipe(0), recibo_id, false);
  ok();
  fase('APROVACAO_CM');
  assert.equal(pendentes(), 1);
  await decidir(cm, email, 'Aprovar');
  for (const p of [a, b]) {
    const dados = await abrir(p, true);
    passo('ESTADO_APROVADO');
    const proprio = p === a ? primeiro : outros[0];
    assert.equal(dados.itens.find((i) => i.id === proprio.id)?.estado, 'aprovado');
    await expect(linha(cartao(p), proprio.id.slice(0, 8))).toContainText('Pedido aprovado');
  }
  passo('CM_SEM_EMISSOR');
  await expect(convites(cm)).toHaveCount(0);
  await expect(cm.getByRole('button', { name: /copiar link|criar link/i })).toHaveCount(0);
  passo('EMISSAO_NEGADA');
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
  passo('CONVITE_SEM_LINK');
  const convite =
    sql(`select c.id from identidade.convite_familiar c join identidade.pedido_familiar p using(id)
 where c.paciente_id='${P1}' and c.acesso_autorizado_por='${pessoa(2)}' and p.estado='aprovado' and c.estado='pendente'
 and c.acesso_preautorizado_id is not null and p.acesso_id is null and p.email_hmac is null and p.email_cifrado is null
 and p.motivo_cifrado is null and p.motivo_acesso is null and p.digest_entrada is null and p.digest_autorizacao is null`);
  assert.match(convite, /^[a-f0-9-]{36}$/);
  assert.equal(contar(`identidade.convite_familiar_link where convite_id='${convite}'`), 0);
  passo('AUDITORIA_CM');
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
  passo('CONVITE_RECUSADO_AUSENTE');
  await expect(linha(convites(admin), recusado)).toHaveCount(0);
  const link = await copiar(admin, email);
  passo('LINK_UNICO');
  assert.equal(contar(`identidade.convite_familiar_link where convite_id='${convite}'`), 1);
  await admin.context().close();
  ok();
  fase('ACEITE_UNICO');
  const novo = await aceitar(browser, link, email, convite);
  passo('FILA_VAZIA');
  assert.equal(pendentes(), 0);
  passo('AUDITORIA_MINIMA');
  assert.equal(
    contar(`auditoria.evento e where tipo_objeto='pedido_familiar' and position('@' in e::text)>0`),
    0,
  );
  ok();
  await limites(a, b, hA, hB, novo, hAdmin);
  await novo.context().close();
  passo('SEM_EMAIL_URL');
  assert.ok(!vazou);
  await a.context().close();
  await b.context().close();
  await encerrarFila(hAdmin);
}

let browser;
try {
  fase('FIXTURE');
  await preparar();
  ok();
  fase('SESSOES');
  passo('SESSAO_A');
  const hA = await entrarFamilia(familiaA);
  passo('SESSAO_B');
  const hB = await entrarFamilia(familiaB);
  passo('EQUIPE');
  const hAdmin = await entrarEquipe(1);
  const hCm = await entrarEquipe(2);
  passo('CANAL_LINK');
  const canais = await ler(hAdmin, '/api/admin/convites-familiares');
  assert.deepEqual(canais.json.dados.canais, ['link']);
  ok();
  fase('CHROMIUM');
  browser = await chromium.launch();
  ok();
  for (largura of [390, 1440]) await desligado(browser, hA, hAdmin);
  largura = 0;
  fase('HABILITAR');
  sql(
    "update identidade.configuracao_sistema set valor='true' where chave='ffcm.pedido_familiar.ativo'",
  );
  ok();
  for (largura of [390, 1440]) await roteiro(browser, hA, hB, hAdmin, hCm);
  largura = 0;
  fase('ENCERRAR');
  await browser.close();
  ok();
  console.log('PEDIDO_PORTAL_LINK_CONECTADO_OK');
} catch {
  console.log(`PEDIDO_${largura}_${etapa}_FALHOU_${assercao}`);
  process.exitCode = 1;
  await browser?.close().catch(() => {});
}
