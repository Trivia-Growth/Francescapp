import { generateKeyPairSync } from 'node:crypto';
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
  FFCM_PILHA_PROJETO: projeto,
  FFCM_SERVIDOR_LOCAL_PORTA: porta,
  FFCM_E2E_EVIDENCIAS: evidencias = 'test-results/cadastro-guiado',
} = process.env;
assert.ok(supabaseUrl && anon && segredoJwt && projeto && porta);
assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1');
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);
const origem = `http://localhost:${porta}`;
const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const cm = pessoa(2);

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
const literal = (valor) => `'${valor.replaceAll("'", "''")}'`;
const json = (valor) => literal(JSON.stringify(valor));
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
const campo = (registro_id, nome, texto) =>
  cifra.cifrar(texto, { tabela: 'cadastro.paciente', registro_id, campo: nome, formato: 1 });
const [nome, outroNome] = await Promise.all([
  campo(caso, 'nome', 'Lara Fictícia'),
  campo(outroCaso, 'nome', 'Rosa Fictícia'),
]);
const operacao = crypto.randomUUID();
const concessao = '30000000-0000-4000-8000-000000000002';
const registro = crypto.randomUUID();
const documento = crypto.randomUUID();
const termo = await cifra.cifrar(
  JSON.stringify({ nome_visivel: 'termo-de-teste.pdf', drive_file_id: 'arquivo-ficticio' }),
  {
    tabela: 'cadastro.documento_caso_versao',
    registro_id: registro,
    paciente_id: caso,
    campo: 'conteudo',
    versao: 1,
    formato: 1,
  },
);
const ev = crypto.randomUUID();
const lote = crypto.randomUUID();

// Contas Google da fixture com e-mails cifrados pelo mesmo domínio do catálogo de equipe.
const gerenciado = await Promise.all([
  cifra.cifrar('CM Fictício', {
    tabela: 'identidade.acesso_gerenciado',
    registro_id: operacao,
    campo: 'nome',
    formato: 1,
  }),
  cifra.cifrar('pessoa-ficticia-2@example.test', {
    tabela: 'identidade.acesso_gerenciado',
    registro_id: operacao,
    campo: 'email',
    formato: 1,
  }),
]);
const familias = await Promise.all(
  [6, 7].map(async (n) => {
    const id = `31000000-0000-4000-8000-00000000000${n}`;
    const aad = { tabela: 'identidade.acesso_gerenciado', registro_id: id, formato: 1 };
    const nome = await cifra.cifrar(`Família fictícia ${n}`, { ...aad, campo: 'nome' });
    const email = await cifra.cifrar(`pessoa-ficticia-${n}@example.test`, {
      ...aad,
      campo: 'email',
    });
    return `update identidade.acesso_gerenciado set nome_cifrado=${json(nome)},email_cifrado=${json(email)} where operacao_id='${id}';`;
  }),
);
const emails = await Promise.all(
  [1, 2, 4, 5].map(async (n) => {
    const id = `30000000-0000-4000-8000-00000000000${n}`;
    const email = await cifra.cifrar(`pessoa-ficticia-${n}@example.test`, {
      tabela: 'identidade.concessao_equipe',
      registro_id: id,
      campo: 'email',
      formato: 1,
    });
    return `update identidade.concessao_equipe set email_cifrado=${json(email)} where id='${id}';`;
  }),
);
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const credencialDrive = {
  client_email: 'guia-ficticio@example.test',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
};
sql(`
begin;
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id)
values ('${lote}','fixture-cadastro-guiado','${pessoa(1)}');
insert into operacao.configuracao_lote_teste(singleton,lote_teste_id)
values (true,'${lote}') on conflict (singleton) do update set lote_teste_id=excluded.lote_teste_id;
set local session_replication_role = replica;
${emails.join('\n')}
${familias.join('\n')}
update cadastro.paciente set nome_cifrado=${json(nome)} where id='${caso}';
update cadastro.paciente set nome_cifrado=${json(outroNome)} where id='${outroCaso}';
insert into identidade.acesso_gerenciado
 (operacao_id,usuario_id,concessao_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,subject_google,funcao,metodo,estado,
  criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
values ('${operacao}','${cm}','${concessao}',${json(gerenciado[0])},${json(gerenciado[1])},'{}',identidade.email_auth_hmac_nativo('${cm}'),
        'google-${cm}','case_manager','google_workspace','ativo',
        '${pessoa(1)}','f2-local-${operacao}',repeat('a',43));
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
values ('${ev}','${pessoa(1)}','fixture.cadastro_guiado','paciente','${caso}','permitido',gen_random_uuid());
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
values (gen_random_uuid(),'${caso}',1,'entrada','${cm}','${ev}','${pessoa(1)}');
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(), chave, 'true', 'booleano', 'Fixture F2', 'servidor' from unnest(
 array['ffcm.pacientes.ativo','ffcm.acessos.ativo','ffcm.documentos.ativo','ffcm.anamnese.ativa','ffcm.rede_cuidado.ativa','ffcm.saude.ativa','ffcm.contexto_cuidado.ativo','ffcm.tarefas.ativas']
) chave on conflict (chave) do update set valor='true';
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
values
 (gen_random_uuid(),'ffcm.documentos.drive_pasta_raiz','"raiz-ficticia-cadastro"','texto','Fixture F2','servidor'),
 (gen_random_uuid(),'ffcm.documentos.categorias','["Termo"]','lista','Fixture F2','servidor')
on conflict (chave) do update set valor=excluded.valor, exposicao='servidor';
insert into identidade.referencias_integracao_vault(referencia,formato)
values ('ffcmapp.integracao.google_drive','json') on conflict (referencia) do nothing;
select vault.create_secret(${json(credencialDrive)},'ffcmapp.integracao.google_drive','Fixture F2');
insert into cadastro.documento_caso(id,paciente_id,criado_por_usuario_id) values ('${documento}','${caso}','${cm}');
insert into cadastro.documento_caso_versao(id,documento_id,paciente_id,versao,categoria,audiencia,estado,conteudo_cifrado,criado_por_usuario_id)
values ('${registro}','${documento}','${caso}',1,'Termo','equipe','disponivel',${json(termo)},'${cm}');
commit;
`);

mkdirSync(evidencias, { recursive: true });
const navegador = await chromium.launch();
async function abrir(n, width) {
  const fluxo = `${'a'.repeat(20)}${String(n).padStart(2, '0')}`;
  const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n, { fluxo });
  const resposta = await fetch(`${origem}/api/sessao`, {
    headers: { Cookie: conta.cabecalhoCookie, 'X-Sessao': sessao(n), 'X-Fluxo': fluxo },
  });
  const sessaoAtiva = await resposta.json().catch(() => null);
  assert.equal(
    resposta.status,
    200,
    `sessão fictícia ${n}: ${sessaoAtiva?.erro?.codigo ?? 'resposta inválida'}`,
  );
  if (n === 2) assert.equal(sessaoAtiva.dados.usuario.funcao, 'case_manager');
  const contexto = await navegador.newContext({
    locale: 'pt-BR',
    viewport: { width, height: width === 390 ? 844 : 900 },
    serviceWorkers: 'block',
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  await contexto.addCookies(
    [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
  );
  await contexto.addInitScript(
    ({ fluxo, sid }) => {
      sessionStorage.setItem('modo-acesso', 'google');
      sessionStorage.setItem('fluxo-google', fluxo);
      sessionStorage.setItem('sessao-google', sid);
    },
    { fluxo, sid: sessao(n) },
  );
  return contexto;
}

const passo = (casoId, nome) => `${origem}/#paciente/${casoId}/cadastro-guiado/${nome}`;
try {
  for (const largura of [390, 1440]) {
    const contexto = await abrir(2, largura);
    const pagina = await contexto.newPage();
    await pagina.goto(passo(caso, 'responsaveis'));
    await expect(
      pagina.getByRole('heading', { name: 'Responsáveis e rede próxima', exact: true }),
    ).toBeVisible();
    await expect(
      pagina.getByRole('progressbar', { name: 'Passos obrigatórios concluídos' }),
    ).toHaveAttribute('value', '1');
    assert.equal(
      await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      `sem rolagem horizontal em ${largura}px`,
    );
    await expect(pagina.getByRole('button', { name: 'Adicionar pessoa' })).toBeVisible();
    await pagina.screenshot({
      path: join(evidencias, `cadastro-guiado-${largura}.png`),
      fullPage: true,
    });

    await pagina.getByRole('button', { name: 'Pular por agora' }).click();
    await expect(
      pagina.getByRole('heading', { name: 'Consentimentos e autorizações', exact: true }),
    ).toBeVisible();
    await expect(pagina.getByText('termo-de-teste.pdf')).toBeVisible();
    await pagina.getByRole('button', { name: 'Sair e continuar depois' }).click();
    await expect(pagina.getByRole('link', { name: 'Continuar cadastro' })).toHaveAttribute(
      'href',
      `#paciente/${caso}/cadastro-guiado/responsaveis`,
    );
    await pagina.goto(passo(outroCaso, 'responsaveis'));
    await expect(pagina.getByText('Você não tem acesso a esta seção.')).toBeVisible();
    await expect(
      pagina.getByRole('heading', { name: 'Responsáveis e rede próxima', exact: true }),
    ).toHaveCount(0);
    await contexto.close();
  }
  const admin = await abrir(1, 1440);
  const pagina = await admin.newPage();
  await pagina.goto(passo(caso, 'consentimentos'));
  await expect(pagina.getByText('Você não tem acesso a esta seção.')).toBeVisible();
  await expect(
    pagina.getByRole('heading', { name: 'Consentimentos e autorizações', exact: true }),
  ).toHaveCount(0);
  const nova = 'Marta Cadastro Fictícia';
  let pacienteCriado;
  let verificouReplay = false;
  await pagina.route('**/api/pacientes', async (rota) => {
    if (rota.request().method() !== 'POST') return rota.fallback();
    const entrada = rota.request().postDataJSON();
    const negada = await rota.fetch({
      postData: { ...entrada, entrada: { ...entrada.entrada, responsavel_id: pessoa(4) } },
    });
    assert.equal((await negada.json()).erro.codigo, 'responsavel_invalido');
    const contagem = () =>
      sql(`
      select (select count(*) from cadastro.paciente),
             (select count(*) from cadastro.acesso_paciente),
             (select count(*) from cadastro.tarefa_cuidado_versao),
             (select count(*) from cadastro.tarefa_atribuicao);
    `);
    const antesDaFalha = contagem();
    sql(`
      create function cadastro.prova_f2_falhar_atribuicao() returns trigger language plpgsql as
      $$ begin raise exception 'FALHA_FICTICIA_F2'; end $$;
      create trigger prova_f2_falhar_atribuicao before insert on cadastro.tarefa_atribuicao
        for each row execute function cadastro.prova_f2_falhar_atribuicao();
    `);
    try {
      const falhou = await rota.fetch();
      assert.ok(!falhou.ok() || falhou.status() === 202, 'Falha na atribuição é sinalizada');
      assert.equal(
        contagem(),
        antesDaFalha,
        'Nenhuma linha de cadastro, vínculo, tarefa ou atribuição sobrou',
      );
    } finally {
      sql(`
        drop trigger prova_f2_falhar_atribuicao on cadastro.tarefa_atribuicao;
        drop function cadastro.prova_f2_falhar_atribuicao();
      `);
    }
    const original = await rota.fetch();
    const retorno = await original.json().catch(() => null);
    if (!original.ok()) console.error('Cadastro guiado:', original.status(), retorno?.erro?.codigo);
    if (original.ok()) {
      const primeira = retorno;
      const repetida = await rota.fetch();
      assert.equal(repetida.status(), original.status(), 'Replay mantém o resultado do cadastro');
      const segunda = await repetida.json();
      assert.equal(segunda.dados.id, primeira.dados.id, 'Replay aponta para o mesmo novo caso');
      pacienteCriado = primeira.dados.id;
      verificouReplay = true;
    }
    await rota.fulfill({ response: original });
  });
  await pagina.goto(`${origem}/#carteira`);
  await pagina.locator('#lista-view').getByRole('button', { name: 'Novo caso' }).click();
  const dialogo = pagina.locator('#cadastro-dialogo');
  await dialogo.getByRole('button', { name: 'Continuar', exact: true }).click();
  await dialogo.locator('#patient-name').fill(nova);
  await dialogo.locator('#preferred-name').fill('Marta');
  await dialogo.locator('#birth-date-texto').fill('31/01/2000');
  await dialogo.locator('#contact-value-1').fill('marta-ficticia@example.test');
  await dialogo.locator('#case-status').selectOption('entrada');
  await dialogo.locator('#cadastro-guia-acesso').check();
  await dialogo.locator('#case-manager').selectOption(cm);
  await dialogo.locator('#cadastro-guia-prazo').fill('2026-12-20');
  await dialogo.getByRole('button', { name: 'Cadastrar caso' }).click();
  await expect(
    pagina.getByText('Caso cadastrado. O acesso foi concedido e a tarefa foi enviada ao CM.'),
  ).toBeVisible({ timeout: 20000 });
  assert.ok(verificouReplay && pacienteCriado);
  assert.match(pacienteCriado, /^[0-9a-f-]{36}$/);
  assert.equal(
    sql(`
    select
      (select count(*) from cadastro.acesso_paciente where paciente_id='${pacienteCriado}' and usuario_id='${cm}' and revogada_em is null),
      (select count(*) from cadastro.tarefa_cuidado_versao where tarefa_id='${pacienteCriado}'),
      (select count(*) from cadastro.tarefa_atribuicao where tarefa_id='${pacienteCriado}' and responsavel_usuario_id='${cm}');
  `),
    '1|1|1',
  );
  await admin.close();

  const cmLancamento = await abrir(2, 390);
  const hoje = await cmLancamento.newPage();
  hoje.on('response', async (resposta) => {
    const { pathname } = new URL(resposta.url());
    if (resposta.ok() || !/\/(meus-casos\/tarefas|documentos|anamnese)(\/|$)/.test(pathname))
      return;
    const dados = await resposta.json().catch(() => null);
    console.error('F2 API:', pathname, resposta.status(), dados?.erro?.codigo);
  });
  await hoje.goto(`${origem}/#home`);
  const tarefa = hoje.getByRole('link', { name: 'Completar o cadastro do caso' });
  await expect(tarefa).toHaveAttribute('href', `#paciente/${pacienteCriado}/cadastro-guiado`, {
    timeout: 20000,
  });
  await tarefa.click();
  await hoje.getByRole('button', { name: 'Continuar cadastro' }).click();
  await expect(
    hoje.getByRole('heading', { name: 'Responsáveis e rede próxima', exact: true }),
  ).toBeVisible();
  await hoje.getByRole('button', { name: 'Pular por agora' }).click();
  await expect(
    hoje.getByRole('heading', { name: 'Consentimentos e autorizações', exact: true }),
  ).toBeVisible();
  const catalogo = await hoje.request.get(`${origem}/api/documentos/disponibilidade`);
  assert.equal(catalogo.status(), 200);
  assert.ok((await catalogo.json()).dados.categorias.includes('Termo'));
  await hoje.locator('#documento-arquivo').setInputFiles({
    name: 'termo-assinado-ficticio.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7\n% Termo fictício\n%%EOF\n'),
  });
  await hoje.getByRole('button', { name: 'Anexar e continuar' }).click();
  await expect(
    hoje.getByRole('heading', { name: 'Anamnese — Contexto e história clínica', exact: true }),
  ).toBeVisible({ timeout: 20000 });
  assert.equal(
    sql(`
    select count(*) from cadastro.documento_caso_versao
    where paciente_id='${pacienteCriado}' and categoria='Termo' and audiencia='equipe' and estado='disponivel';
  `),
    '1',
  );
  for (const titulo of [
    'Anamnese — Emoções, funcionalidade e família',
    'Saúde',
    'Rotina e recursos',
    'Síntese e prioridades',
  ]) {
    await hoje.getByRole('button', { name: 'Pular por agora' }).click();
    await expect(hoje.getByRole('heading', { name: titulo, level: 2, exact: true })).toBeVisible();
  }
  await hoje.getByRole('button', { name: 'Sair e continuar depois' }).click();
  await expect(
    hoje.getByRole('progressbar', { name: 'Passos obrigatórios concluídos' }),
  ).toHaveAttribute('value', '2');
  await expect(hoje.getByRole('link', { name: 'Continuar cadastro' })).toHaveAttribute(
    'href',
    `#paciente/${pacienteCriado}/cadastro-guiado/responsaveis`,
  );
  await cmLancamento.close();
  sql(`
    update cadastro.acesso_paciente
       set revogada_em = clock_timestamp(), revogado_por_usuario_id = '${pessoa(1)}',
           motivo_revogacao_cifrado = motivo_concessao_cifrado, versao = versao + 1
     where paciente_id = '${pacienteCriado}' and usuario_id = '${cm}' and revogada_em is null;
  `);
  const cmRevogado = await abrir(2, 390);
  const negada = await cmRevogado.newPage();
  await negada.goto(passo(pacienteCriado, 'responsaveis'));
  await expect(negada.getByText('Você não tem acesso a esta seção.')).toBeVisible();
  await negada.goto(`${origem}/#home`);
  await expect(negada.getByText('Nenhuma tarefa em aberto atribuída a você.')).toBeVisible();
  await cmRevogado.close();
  console.log(
    'F2: novo cadastro repassado ao CM sem duplicar no replay; retomada, termo interno e recusas conferidos.',
  );
} finally {
  await navegador.close();
}
