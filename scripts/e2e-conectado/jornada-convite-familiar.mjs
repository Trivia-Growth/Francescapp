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

const origem = 'http://localhost:55427';
const caixa = 'http://127.0.0.1:55424';
const convites = '/api/admin/convites-familiares';
const authBase = 'http://127.0.0.1:55429/auth';
const evidencias = process.env.FFCM_E2E_EVIDENCIAS ?? 'test-results/item-59';
const supabaseUrl = process.env.FFCM_SUPABASE_URL;
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const mestra = process.env.FFCM_PROXY_ASSINATURA_MESTRA;
assert.equal(supabaseUrl, 'http://127.0.0.1:55421');
assert.equal(process.env.FFCM_PILHA_PROJETO, 'ffcmapp');
assert.ok(anon && segredoJwt && mestra);
const fluxo = 'DDDDDDDDDDDDDDDDDDDDDD';
const painel = 'Responsável por convite';
const senha = 'senha-ficticia-59-alfa!';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const ativacao = '/api/auth/familiar/ativar';
const portal = (caso) => `${origem}${caminhoPortalFamilia.replace(':paciente_id', caso)}`;

const sql = (comando) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_ffcmapp',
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
const nomeCorrigido = 'Caso fictício do endereço corrigido';
const nomeCifrado = await cifra.cifrar(nomeCorrigido, {
  tabela: 'cadastro.paciente',
  registro_id: outroCaso,
  campo: 'nome',
  formato: 1,
});
const casoIndependente = crypto.randomUUID();
const nomeIndependente = await cifra.cifrar('Caso fictício de vínculo independente', {
  tabela: 'cadastro.paciente',
  registro_id: casoIndependente,
  campo: 'nome',
  formato: 1,
});
const lote = crypto.randomUUID();
const cm = '10000000-0000-4000-8000-000000000002';
const operacaoCm = crypto.randomUUID();
const cifraConta = (registro_id, campo, texto) =>
  cifra.cifrar(texto, { tabela: 'identidade.acesso_gerenciado', registro_id, campo, formato: 1 });
const emailCm = 'pessoa-ficticia-2@example.test';
const [nomeCm, emailCmCifrado] = await Promise.all([
  cifraConta(operacaoCm, 'nome', 'CM Fictício'),
  cifraConta(operacaoCm, 'email', emailCm),
]);
const equipeFicticia = await Promise.all(
  [1, 2, 4, 5].map(async (n) => {
    const id = `30000000-0000-4000-8000-00000000000${n}`;
    const email = await cifra.cifrar(`pessoa-ficticia-${n}@example.test`, {
      tabela: 'identidade.concessao_equipe',
      registro_id: id,
      campo: 'email',
      formato: 1,
    });
    return `update identidade.concessao_equipe set email_cifrado=${literal(JSON.stringify(email))} where id='${id}';`;
  }),
);
const familiasFicticias = await Promise.all(
  [6, 7].map(async (n) => {
    const id = `31000000-0000-4000-8000-00000000000${n}`;
    const [nome, email] = await Promise.all([
      cifraConta(id, 'nome', `Família fictícia ${n}`),
      cifraConta(id, 'email', `pessoa-ficticia-${n}@example.test`),
    ]);
    return `update identidade.acesso_gerenciado set nome_cifrado=${literal(JSON.stringify(nome))},
    email_cifrado=${literal(JSON.stringify(email))} where operacao_id='${id}';`;
  }),
);
sql(`
  insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id)
    values ('${lote}','fixture-convite59-browser','10000000-0000-4000-8000-000000000001');
  insert into operacao.configuracao_lote_teste(singleton,lote_teste_id)
    values (true,'${lote}') on conflict (singleton) do update set lote_teste_id=excluded.lote_teste_id;
  begin;
  set local session_replication_role = replica;
  update cadastro.paciente set nome_cifrado=${literal(JSON.stringify(nomeCifrado))}
    where id='${outroCaso}';
  ${equipeFicticia.join('\n')}
  ${familiasFicticias.join('\n')}
  insert into identidade.acesso_gerenciado (operacao_id,usuario_id,concessao_id,nome_cifrado,
    email_cifrado,motivo_cifrado,email_hmac,subject_google,funcao,metodo,estado,
    criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
  values('${operacaoCm}','${cm}','30000000-0000-4000-8000-000000000002',
    ${literal(JSON.stringify(nomeCm))},${literal(JSON.stringify(emailCmCifrado))},'{}',
    identidade.email_auth_hmac_nativo('${cm}'),'google-${cm}','case_manager','google_workspace','ativo',
    '10000000-0000-4000-8000-000000000001','fixture59-${operacaoCm}',repeat('a',43));
  commit;
  insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id)
    values('${casoIndependente}',${literal(JSON.stringify(nomeIndependente))},
      '10000000-0000-4000-8000-000000000001');
  insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
    select gen_random_uuid(), chave,'true','booleano','Prova fictícia','servidor'
    from unnest(array[
      'ffcm.acessos.ativo','ffcm.pacientes.ativo','ffcm.cadastro.edicao_ativa','ffcm.tarefas.escrita_ativa','ffcm.acesso_paciente.ativo',
      'ffcm.acesso_paciente.barreira_ativa','ffcm.tarefas.ativas','ffcm.tarefas.barreira_ativa',
      'ffcm.portal_familia.ativo'
    ]) chave
    on conflict(chave) do update set valor='true';
`);

const navegavel = new Set([
  '/api/sessao',
  '/api/auth/familiar',
  '/api/auth/interno',
  ativacao,
  '/api/familiar/sessao',
]);
async function assinatura(caminho) {
  return assinarComoNetlify(
    { site_url: origem },
    {
      segredo: await derivarSegredoDaRegra(mestra, 'auth', caminho),
    },
  );
}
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
async function pedir(caminho, cabecalhos, dados, chave = crypto.randomUUID()) {
  const resposta = await fetch(`${origem}${caminho}`, {
    method: dados === undefined ? 'GET' : 'POST',
    headers: {
      ...cabecalhos,
      Origin: origem,
      ...(dados === undefined
        ? {}
        : { 'Content-Type': 'application/json', 'X-Chave-Idempotencia': chave }),
    },
    ...(dados === undefined ? {} : { body: JSON.stringify(dados) }),
    redirect: 'error',
  });
  return { status: resposta.status, retorno: await resposta.json() };
}
async function mensagens(email) {
  const resposta = await fetch(`${caixa}/api/v1/messages`);
  assert.equal(resposta.status, 200);
  const dados = await resposta.json();
  return dados.messages.filter((m) => m.To.some((d) => d.Address === email));
}
async function linkNaCaixa(email, numero) {
  let lista;
  await expect
    .poll(async () => {
      lista = await mensagens(email);
      return lista.length;
    })
    .toBe(numero);
  const resposta = await fetch(`${caixa}/api/v1/message/${lista[0].ID}`);
  assert.equal(resposta.status, 200);
  const mensagem = await resposta.json();
  assert.equal(mensagem.Subject, 'Seu convite para o FFCMApp');
  assert.ok(
    !mensagem.Text.includes(painel) && !mensagem.Text.includes(senha),
    'Mensagem contém apenas a orientação e o ticket',
  );
  const link = mensagem.Text.split('\n').find((linha) =>
    linha.startsWith(`${origem}/convite-familiar/#prova=`),
  );
  assert.ok(link, 'Ticket emitido para a origem local');
  assert.equal(new URL(link).search, '');
  return link;
}
async function abrirTicket(pagina, link) {
  try {
    await pagina.goto(link);
  } catch {
    throw new Error('Falhou ao abrir o ticket na origem de bancada.');
  }
  await expect
    .poll(() => new URL(pagina.url()).hash.length, {
      message: 'A página retirou o ticket do endereço.',
    })
    .toBe(0);
}

async function entrarPeloConvite(pagina, email) {
  await pagina.getByRole('link', { name: 'Ir para a entrada da família' }).click();
  const login = pagina.locator('#familiar-login-form');
  await login.getByLabel('E-mail').fill(email);
  await login.getByLabel('Senha').fill(senha);
  await login.getByRole('button', { name: 'Entrar', exact: true }).click();
}
async function confirmarPortalDoConvite(pagina, pacienteId, nome, modo) {
  await expect(pagina).toHaveURL(`${origem}/#paciente/${pacienteId}/dados`);
  const ficha = pagina.getByRole('region', { name: 'Ficha do caso' });
  await expect(ficha.getByRole('heading', { name: nome, exact: true })).toBeVisible();
  const headers = await pagina.evaluate(
    (entrada) => ({
      'X-Fluxo': sessionStorage.getItem(`fluxo-${entrada}`),
      'X-Sessao': sessionStorage.getItem(`sessao-${entrada}`),
    }),
    modo,
  );
  assert.ok(headers['X-Fluxo'] && headers['X-Sessao'], 'Sessão da conta que aceitou o convite.');
  const resposta = await pagina.request.get(portal(pacienteId), { headers });
  assert.equal(resposta.status(), 200, 'A conta que aceitou pode ler o portal deste caso.');
  assert.equal((await resposta.json()).dados?.paciente_id, pacienteId);
}
const camposConvite = (caso, email) => ({
  paciente_id: caso,
  email,
  autorizar_acesso: true,
  convite_id: crypto.randomUUID(),
  acesso_id: crypto.randomUUID(),
  tentativa_id: crypto.randomUUID(),
  motivo: 'Prova fictícia de autorização individual',
});
const navegador = await chromium.launch();
mkdirSync(evidencias, { recursive: true });
try {
  for (const width of [390, 1440]) {
    const viewport = { width, height: width === 390 ? 844 : 900 };
    const equipe = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, 1, { fluxo });
    const cabecalhos = { Cookie: equipe.cabecalhoCookie, 'X-Sessao': sessao(1), 'X-Fluxo': fluxo };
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
    const pagina = await admin.newPage();
    const email = `responsavel-${width}@example.test`;
    let paciente;
    let primeiroPedido;
    let casoCadastrado;
    await pagina.route('**/api/pacientes', async (rota) => {
      if (rota.request().method() !== 'POST') return rota.fallback();
      const [primeiro, repetido] = await Promise.all([rota.fetch(), rota.fetch()]);
      assert.ok(primeiro.ok(), (await primeiro.json())?.erro?.codigo);
      assert.ok(repetido.ok(), (await repetido.json())?.erro?.codigo);
      casoCadastrado = (await primeiro.json()).dados.id;
      assert.equal((await repetido.json()).dados.id, casoCadastrado);
      if (width === 1440) await rota.abort('failed');
      else await rota.fulfill({ response: primeiro });
    });
    await pagina.route('**/api/admin/convites-familiares', async (rota) => {
      if (rota.request().method() !== 'POST') return rota.fallback();
      primeiroPedido = rota.request().postDataJSON();
      paciente = primeiroPedido.paciente_id;
      const resposta = await rota.fetch();
      assert.equal(resposta.status(), 200, (await resposta.json())?.erro?.codigo);
      await rota.fulfill({ response: resposta });
    });
    await pagina.goto(`${origem}/#carteira`);
    await pagina.locator('#lista-view').getByRole('button', { name: 'Novo caso' }).click();
    const dialogo = pagina.locator('#cadastro-dialogo');
    const nome = dialogo.locator('#patient-name');
    const continuar = dialogo.getByRole('button', { name: 'Continuar', exact: true });
    async function resolverBarreira(acao, estado) {
      const [resposta] = await Promise.all([
        pagina.waitForResponse(
          (r) =>
            r.request().method() === 'POST' &&
            new URL(r.url()).pathname === `/api/cadastro/barreira/${acao}`,
        ),
        continuar.and(dialogo.locator(`[data-acao="${acao}"]`)).click(),
      ]);
      assert.equal(resposta.status(), 200, `${width}px: HTTP da barreira ao ${acao}.`);
      assert.equal((await resposta.json()).dados?.estado, estado, `${width}px: ${acao}.`);
    }
    await resolverBarreira('encerrar', width === 390 ? 'vazia' : 'confirmada');
    if (width === 1440) {
      // A barreira fica no banco por Administradora. O contexto novo ainda vê o cadastro de 390 px.
      await expect(dialogo.getByText(/O cadastro enviado antes foi salvo/)).toBeVisible();
      await expect(nome).toBeDisabled();
      await resolverBarreira('reconhecer', 'reconhecido');
      assert.equal(primeiroPedido, undefined, 'Reconhecer o cadastro anterior não envia convite.');
      console.log('1440px: recibo anterior reconhecido antes de preencher o próximo caso.');
    }
    await expect(nome).toBeEditable();
    await nome.fill(`${painel} ${width}`);
    await dialogo.locator('#preferred-name').fill(`Caso de prova ${width}`);
    await dialogo.locator('#birth-date-texto').fill('31/01/2000');
    await dialogo.locator('#contact-value-1').fill(email);
    await dialogo.locator('#case-status').selectOption('entrada');
    if (width === 1440) {
      await dialogo.locator('#cadastro-guia-acesso').check();
      await dialogo.locator('#cadastro-guia-prazo').fill('2026-12-31');
    }
    await dialogo.locator('#case-manager').selectOption(cm);
    await dialogo.locator('#cadastro-convite-autorizar').check();
    await dialogo.locator('#cadastro-convite-email').fill('invalido');
    await dialogo.getByRole('button', { name: 'Cadastrar caso' }).click();
    await expect(
      dialogo.getByText('Informe um e-mail válido para enviar o convite.'),
    ).toBeVisible();
    assert.equal(primeiroPedido, undefined);
    await dialogo.locator('#cadastro-convite-email').fill(email);
    await pagina.screenshot({ path: join(evidencias, `novo-caso-${width}.png`) });
    await dialogo.getByRole('button', { name: 'Cadastrar caso' }).click();
    if (width === 1440) {
      // O servidor confirmou a reserva e o navegador perdeu o POST. Encerrar produz o recibo.
      await resolverBarreira('encerrar', 'confirmada');
      await expect(dialogo.getByText(/cadastro enviado antes foi salvo/)).toBeVisible();
      assert.equal((await mensagens(email)).length, 0);
      assert.equal(primeiroPedido, undefined, 'A reserva confirmada ainda não autoriza o envio.');
      await resolverBarreira('reconhecer', 'reconhecido');
      await expect(dialogo.getByText(/O caso foi salvo.*Convite enviado/)).toBeVisible();
      // Na retomada o diálogo mostra o resultado até a Administradora fechá-lo.
      await dialogo.getByRole('button', { name: 'Fechar', exact: true }).click();
      await expect(dialogo).toBeHidden();
    } else
      await expect(pagina.getByText(/Caso cadastrado.*Convite enviado/)).toBeVisible({
        timeout: 40_000,
      });
    assert.match(paciente, /^[0-9a-f-]{36}$/);
    assert.equal(paciente, casoCadastrado, 'O convite pertence ao caso deste cadastro.');
    if (width === 1440) {
      assert.equal(
        sql(`select count(*) from cadastro.tarefa_atribuicao where tarefa_id='${paciente}'`),
        '1',
      );
      assert.equal(
        sql(
          `select count(*) from cadastro.acesso_paciente where paciente_id='${paciente}' and usuario_id='${cm}' and revogada_em is null`,
        ),
        '1',
      );
    }
    const repetido = await pedir(convites, cabecalhos, primeiroPedido, primeiroPedido.tentativa_id);
    assert.equal(repetido.retorno.dados?.envio, 'enviado', repetido.retorno?.erro?.codigo);
    const foraDaCaixa = await pedir(
      convites,
      cabecalhos,
      camposConvite(paciente, 'sem-envio@example.invalid'),
    );
    assert.equal(foraDaCaixa.status, 422);
    const link = await linkNaCaixa(email, 1);
    const listagem = await pedir(`${convites}?paciente_id=${paciente}`, cabecalhos);
    assert.equal(listagem.status, 200, listagem.retorno?.erro?.codigo);
    assert.equal(listagem.retorno.dados.itens.length, 1);
    assert.equal(listagem.retorno.dados.itens[0].email, email);
    assert.equal(
      sql(`select count(*) from identidade.convite_familiar where paciente_id='${paciente}'`),
      '1',
    );
    assert.equal(
      sql(
        `select (email_confirmed_at is null)::text from auth.users where email=${literal(email)}`,
      ),
      'true',
    );

    const familia = await navegador.newContext({
      locale: 'pt-BR',
      viewport,
      serviceWorkers: 'block',
    });
    await configurarNavegador(familia);
    const entrada = await familia.newPage();
    await abrirTicket(entrada, link);
    await expect(entrada.getByRole('heading', { name: 'Confirme seu convite' })).toBeVisible();
    await entrada.screenshot({ path: join(evidencias, `confirmar-convite-${width}.png`) });
    await entrada.getByLabel('Crie sua senha').fill(senha);
    const ativando = entrada.waitForResponse((r) => new URL(r.url()).pathname === ativacao);
    await entrada.getByRole('button', { name: 'Confirmar convite' }).click();
    const ativado = await ativando;
    const corpoAtivado = await ativado.json().catch(() => null);
    assert.equal(ativado.status(), 200, corpoAtivado?.erro?.codigo ?? 'Resposta da ativação');
    await expect(entrada.getByText(/Senha definida/)).toBeVisible();
    assert.equal(
      sql(`select count(*) from cadastro.acesso_paciente where id='${primeiroPedido.acesso_id}'`),
      '0',
    );
    await entrada.getByRole('link', { name: 'Ir para a entrada da família' }).click();
    const formulario = entrada.locator('#familiar-login-form');
    await formulario.getByLabel('E-mail').fill(email);
    await formulario.getByLabel('Senha').fill(senha);
    await formulario.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(entrada).toHaveURL(`${origem}/#paciente/${paciente}/dados`, { timeout: 20_000 });
    await expect(entrada.getByText(`Caso de prova ${width}`).first()).toBeVisible();
    await entrada.screenshot({ path: join(evidencias, `portal-familia-${width}.png`) });
    assert.equal(
      sql(`select count(*) from cadastro.acesso_paciente where id='${primeiroPedido.acesso_id}'`),
      '1',
    );
    const s = await entrada.evaluate(() => ({
      'X-Fluxo': sessionStorage.getItem('fluxo-familiar'),
      'X-Sessao': sessionStorage.getItem('sessao-familiar'),
    }));
    assert.ok(s['X-Fluxo'] && s['X-Sessao']);
    const minhaFicha = await entrada.request.get(portal(paciente), { headers: s });
    assert.equal(minhaFicha.status(), 200, 'A mesma sessão lê o portal concedido.');
    assert.equal((await minhaFicha.json()).dados.paciente_id, paciente);
    const negado = await entrada.request.get(portal(outroCaso), { headers: s });
    assert.equal(negado.status(), 403, 'A sessão vigente não lê o portal alheio.');
    const recusa = await negado.json();
    assert.equal(recusa.erro?.codigo, 'sem_permissao');
    assert.equal(recusa.dados, undefined);
    const semAlcada = await entrada.request.get(`${origem}${convites}?paciente_id=${paciente}`, {
      headers: s,
    });
    assert.ok([401, 403].includes(semAlcada.status()));
    console.log(
      `${width}px: Novo caso real, validação de e-mail, replay sem nova mensagem, caixa descartável, confirmação Auth, primeiro portal, vínculo único e caso alheio negado.`,
    );

    const replay = await familia.newPage();
    await abrirTicket(replay, link);
    await replay.getByLabel('Crie sua senha').fill(senha);
    await replay.getByRole('button', { name: 'Confirmar convite' }).click();
    await expect(replay.getByText(/Não foi possível concluir/)).toBeVisible();
    await replay.close();
    const acessoIndependente = crypto.randomUUID();
    const motivoIndependente = await cifra.cifrar('Concessão independente fictícia', {
      tabela: 'cadastro.acesso_paciente',
      registro_id: acessoIndependente,
      campo: 'motivo_concessao',
      formato: 1,
    });
    sql(`insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
      select '${acessoIndependente}','${casoIndependente}',u.id,'10000000-0000-4000-8000-000000000001',
        ${literal(JSON.stringify(motivoIndependente))}
      from auth.users u where u.email=${literal(email)}`);
    const outroPortal = await entrada.request.get(portal(casoIndependente), { headers: s });
    assert.equal(
      outroPortal.status(),
      200,
      'A ficha do vínculo independente também está acessível.',
    );
    const fechar = await pedir(`${convites}/cancelamento`, cabecalhos, {
      convite_id: primeiroPedido.convite_id,
      acesso_id: primeiroPedido.acesso_id,
      motivo: 'Revogação fictícia',
    });
    assert.equal(fechar.status, 200, fechar.retorno?.erro?.codigo);
    const motivoCifrado = JSON.parse(
      sql(`select motivo_revogacao_cifrado
      from cadastro.acesso_paciente where id='${primeiroPedido.acesso_id}'`),
    );
    const aad = {
      tabela: 'cadastro.acesso_paciente',
      registro_id: primeiroPedido.acesso_id,
      campo: 'motivo_revogacao',
      formato: 1,
    };
    assert.equal(await cifra.decifrar(motivoCifrado, aad), 'Revogação fictícia');
    await assert.rejects(cifra.decifrar(motivoCifrado, { ...aad, registro_id: outroCaso }));
    const revogado = await entrada.request.get(portal(paciente), { headers: s });
    assert.ok(
      [401, 403, 404].includes(revogado.status()),
      `Portal revogado devolveu HTTP ${revogado.status()}.`,
    );
    assert.equal((await revogado.json()).dados, undefined);
    const preservado = await entrada.request.get(portal(casoIndependente), { headers: s });
    assert.equal(
      preservado.status(),
      200,
      'A revogação deixa o outro portal acessível na mesma sessão.',
    );
    assert.equal((await preservado.json()).dados.paciente_id, casoIndependente);
    console.log(
      `${width}px: cancelamento encerrou o próprio vínculo e preservou outro acesso vigente.`,
    );
    await familia.close();

    if (width === 1440) {
      const emailAntigo = 'corrigir-destinatario@example.test';
      const original = camposConvite(outroCaso, emailAntigo);
      const primeiraEntrega = await pedir(convites, cabecalhos, original);
      assert.equal(
        primeiraEntrega.retorno.dados?.envio,
        'enviado',
        primeiraEntrega.retorno?.erro?.codigo,
      );
      const cancelado = await linkNaCaixa(emailAntigo, 1);
      const rotaDaGestao = `${origem}/#paciente/${outroCaso}/acesso-familia`;
      // A mesma Administradora abre o link da ficha em outra aba, sem a carteira em memória.
      const gestao = await admin.newPage();
      const [ficha] = await Promise.all([
        gestao.waitForResponse(
          (r) =>
            r.request().method() === 'GET' &&
            new URL(r.url()).pathname === `/api/pacientes/${outroCaso}`,
        ),
        gestao.goto(rotaDaGestao),
      ]);
      assert.equal(ficha.status(), 200, 'A Administradora abre a ficha pela rota autorizada.');
      assert.equal((await ficha.json()).dados?.id, outroCaso);
      const painelConvites = gestao.getByRole('region', { name: 'Convites da família' });
      await expect(painelConvites).toBeVisible();
      await expect(gestao).toHaveURL(rotaDaGestao);
      const item = painelConvites.getByRole('listitem').filter({ hasText: emailAntigo });
      await item.getByLabel('Motivo').fill('Correção fictícia de endereço');
      await item.getByRole('button', { name: 'Cancelar convite' }).click();
      await expect(item.getByText('Acesso encerrado')).toBeVisible();
      await gestao.screenshot({ path: join(evidencias, 'administracao-convite-1440.png') });
      await gestao.close();
      const visitante = await navegador.newContext({ viewport, serviceWorkers: 'block' });
      await configurarNavegador(visitante);
      const antiga = await visitante.newPage();
      await abrirTicket(antiga, cancelado);
      await antiga.getByLabel('Crie sua senha').fill(senha);
      await antiga.getByRole('button', { name: 'Confirmar convite' }).click();
      await expect(antiga.getByText(/Não foi possível concluir/)).toBeVisible();
      assert.equal(
        sql(
          `select (email_confirmed_at is null)::text from auth.users where email=${literal(emailAntigo)}`,
        ),
        'true',
      );
      await visitante.close();
      console.log(
        'Correção autorizada encerrou o primeiro endereço sem confirmar a conta no Auth.',
      );

      // Conta confirmada reaproveita a mesma senha e ignora tickets substituídos.
      const novo = camposConvite(outroCaso, email);
      const envio = await pedir(convites, cabecalhos, novo);
      assert.equal(envio.retorno.dados?.envio, 'enviado', envio.retorno?.erro?.codigo);
      const inicial = await linkNaCaixa(email, 2);
      const repeticao = await pedir(convites, cabecalhos, {
        reenviar: true,
        convite_id: novo.convite_id,
        tentativa_id: crypto.randomUUID(),
      });
      assert.equal(repeticao.retorno.dados?.envio, 'enviado', repeticao.retorno?.erro?.codigo);
      const vigente = await linkNaCaixa(email, 3);
      assert.equal(
        sql(
          `select (nullif(recovery_token,'') is null)::text from auth.users where email=${literal(email)}`,
        ),
        'true',
        'O envio para a conta confirmada não emitiu credencial de recuperação no Auth.',
      );
      const existente = await navegador.newContext({ viewport, serviceWorkers: 'block' });
      await configurarNavegador(existente);
      const confirmar = await existente.newPage();
      const idConta = sql(`select id from auth.users where email=${literal(email)}`);
      const acessoManual = crypto.randomUUID();
      const motivoManual = await cifra.cifrar('Vínculo manual fictício', {
        tabela: 'cadastro.acesso_paciente',
        registro_id: acessoManual,
        campo: 'motivo_concessao',
        formato: 1,
      });
      sql(`
        insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,
          motivo_concessao_cifrado,revogada_em,revogado_por_usuario_id,motivo_revogacao_cifrado)
          values(gen_random_uuid(),'${outroCaso}','${idConta}','10000000-0000-4000-8000-000000000001',
            ${literal(JSON.stringify(motivoManual))},clock_timestamp(),
            '10000000-0000-4000-8000-000000000001',${literal(JSON.stringify(motivoManual))});
        insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
        values('${acessoManual}','${outroCaso}','${idConta}','10000000-0000-4000-8000-000000000001',
          ${literal(JSON.stringify(motivoManual))})`);
      await abrirTicket(confirmar, inicial);
      await expect(confirmar.getByLabel('Crie sua senha')).toBeHidden();
      await entrarPeloConvite(confirmar, email);
      await expect(confirmar.getByText(/Entrada não autorizada/)).toBeVisible();
      await abrirTicket(confirmar, vigente);
      await entrarPeloConvite(confirmar, email);
      await confirmarPortalDoConvite(confirmar, outroCaso, nomeCorrigido, 'familiar');
      await confirmar.screenshot({ path: join(evidencias, 'portal-endereco-corrigido-1440.png') });
      assert.equal(
        sql(`select count(*) from cadastro.acesso_paciente where id='${novo.acesso_id}'`),
        '0',
      );
      const cancelamentoCruzado = await pedir(`${convites}/cancelamento`, cabecalhos, {
        convite_id: novo.convite_id,
        acesso_id: acessoManual,
        motivo: 'Cruzamento fictício',
      });
      assert.equal(cancelamentoCruzado.status, 403);
      const semRetirarManual = await pedir(`${convites}/cancelamento`, cabecalhos, {
        convite_id: novo.convite_id,
        acesso_id: novo.acesso_id,
        motivo: 'Só encerrar o convite',
      });
      assert.equal(semRetirarManual.status, 200, semRetirarManual.retorno?.erro?.codigo);
      assert.equal(
        sql(
          `select (revogada_em is null)::text from cadastro.acesso_paciente where id='${acessoManual}'`,
        ),
        'true',
      );
      console.log(
        'Conta Família existente: o ticket substituído é recusado, a senha original abre o portal, e o cancelamento preserva o vínculo manual.',
      );
      await existente.close();

      // Conta confirmada já administrada pela rota Acessos tem admissão por e-mail e senha interna.
      const emailGerenciado = 'acesso-familia-confirmado@example.test';
      const chaveServico = process.env.FFCM_SUPABASE_AUTH_SECRET_KEY;
      assert.ok(chaveServico);
      const operacao = crypto.randomUUID();
      const criada = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: chaveServico,
          Authorization: `Bearer ${chaveServico}`,
        },
        body: JSON.stringify({
          email: emailGerenciado,
          password: senha,
          email_confirm: true,
          app_metadata: { ffcm_provisionamento_id: operacao },
        }),
      });
      assert.equal(criada.status, 200);
      const gerenciada = (await criada.json()).id;
      assert.match(gerenciada, /^[a-f0-9-]{36}$/);
      sql(`
        insert into public.usuario(id,perfil) values('${gerenciada}','familia');
        insert into identidade.acesso_gerenciado (operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,
          email_hmac,funcao,metodo,estado,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
        values('${operacao}','${gerenciada}','{}','{}','{}',identidade.email_auth_hmac_nativo('${gerenciada}'),
          'familia','interno','ativo','10000000-0000-4000-8000-000000000001','fixture59-${operacao}',repeat('f',43));
      `);
      const conviteGerenciado = camposConvite(outroCaso, emailGerenciado);
      const paraGerenciada = await pedir(convites, cabecalhos, conviteGerenciado);
      assert.equal(
        paraGerenciada.retorno.dados?.envio,
        'enviado',
        paraGerenciada.retorno?.erro?.codigo,
      );
      const contextoGerenciado = await navegador.newContext({ viewport, serviceWorkers: 'block' });
      await configurarNavegador(contextoGerenciado);
      const contaGerenciada = await contextoGerenciado.newPage();
      await abrirTicket(contaGerenciada, await linkNaCaixa(emailGerenciado, 1));
      await entrarPeloConvite(contaGerenciada, emailGerenciado);
      await confirmarPortalDoConvite(contaGerenciada, outroCaso, nomeCorrigido, 'interno');
      assert.equal(
        sql(
          `select count(*) from cadastro.acesso_paciente where id='${conviteGerenciado.acesso_id}'`,
        ),
        '1',
      );
      assert.equal(
        await contaGerenciada.evaluate(() => sessionStorage.getItem('modo-acesso')),
        'interno',
      );
      console.log(
        'Conta Família confirmada de Acessos materializa o vínculo após admissão interna com a senha original.',
      );
      await contextoGerenciado.close();

      const emailRetomada = 'retomada-convite@example.test';
      const conviteRetomada = camposConvite(outroCaso, emailRetomada);
      const primeiroEnvio = await pedir(convites, cabecalhos, conviteRetomada);
      assert.equal(primeiroEnvio.retorno.dados?.envio, 'enviado');
      const primeiroLink = await linkNaCaixa(emailRetomada, 1);
      const ticket = JSON.parse(
        new URLSearchParams(new URL(primeiroLink).hash.slice(1)).get('prova'),
      );
      const dadosTicket = JSON.parse(
        await cifra.decifrar(ticket.selo, {
          tabela: 'identidade.convite_familiar',
          registro_id: ticket.convite_id,
          campo: 'prova',
          formato: 1,
        }),
      );
      const otpConsumido = await fetch(`${supabaseUrl}/auth/v1/verify`, {
        method: 'POST',
        headers: { apikey: anon, 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'invite', token_hash: dadosTicket.token_hash }),
      });
      assert.equal(otpConsumido.status, 200);
      await otpConsumido.body?.cancel();
      const contaPendente = sql(`select id from auth.users where email=${literal(emailRetomada)}`);
      assert.match(contaPendente, /^[a-f0-9-]{36}$/);
      const contextoRetomada = await navegador.newContext({ viewport, serviceWorkers: 'block' });
      await configurarNavegador(contextoRetomada);
      const pessoa = await contextoRetomada.newPage();
      await abrirTicket(pessoa, primeiroLink);
      await pessoa.getByLabel('Crie sua senha').fill(senha);
      await pessoa.getByRole('button', { name: 'Confirmar convite' }).click();
      await expect(pessoa.getByText(/peça um novo convite/)).toBeVisible();
      const reenvioRetomada = await pedir(convites, cabecalhos, {
        reenviar: true,
        convite_id: conviteRetomada.convite_id,
        tentativa_id: crypto.randomUUID(),
      });
      assert.equal(reenvioRetomada.retorno.dados?.envio, 'enviado');
      await abrirTicket(pessoa, await linkNaCaixa(emailRetomada, 2));
      await pessoa.getByLabel('Crie sua senha').fill(senha);
      await pessoa.getByRole('button', { name: 'Confirmar convite' }).click();
      await expect(pessoa.getByText(/Senha definida/)).toBeVisible();
      await entrarPeloConvite(pessoa, emailRetomada);
      await confirmarPortalDoConvite(pessoa, outroCaso, nomeCorrigido, 'familiar');
      assert.equal(
        sql(`select id from auth.users where email=${literal(emailRetomada)}`),
        contaPendente,
      );
      assert.equal(
        sql(
          `select count(*) from cadastro.acesso_paciente where id='${conviteRetomada.acesso_id}'`,
        ),
        '1',
      );
      await pessoa.screenshot({ path: join(evidencias, 'portal-reenvio-1440.png') });
      console.log(
        'OTP consumido antes de definir a senha: reenvio explícito retoma a mesma conta e materializa um único acesso.',
      );
      await contextoRetomada.close();
    }
    await admin.close();
  }
} finally {
  await navegador.close();
}
