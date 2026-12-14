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
const controlesRepasse = [
  'ffcm.tarefas.escrita_ativa',
  'ffcm.acesso_paciente.ativo',
  'ffcm.acesso_paciente.barreira_ativa',
  'ffcm.tarefas.ativas',
  'ffcm.tarefas.barreira_ativa',
];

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
update cadastro.paciente set nome_cifrado=${json(nome)}, data_nascimento_cifrada=null where id='${caso}';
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
 array['ffcm.pacientes.ativo','ffcm.acessos.ativo','ffcm.documentos.ativo','ffcm.anamnese.ativa','ffcm.rede_cuidado.ativa','ffcm.saude.ativa','ffcm.contexto_cuidado.ativo','ffcm.auditoria.consulta_ativa',${controlesRepasse.map(literal).join(',')}]
) chave on conflict (chave) do update set valor='true';
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
values
 (gen_random_uuid(),'ffcm.documentos.drive_pasta_raiz','"raiz-ficticia-cadastro"','texto','Fixture F2','servidor'),
 (gen_random_uuid(),'ffcm.documentos.categorias','["Termo"]','lista','Fixture F2','servidor'),
 (gen_random_uuid(),'ffcm.anamnese.roteiro','["Funcionalidade :: Rotina fictícia", "adolescente | Funcionalidade :: Escola fictícia", "adulto | :: Linha sem seção"]','lista','Roteiro comum fictício','servidor')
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
const fluxoFicticio = (n) => `${'a'.repeat(20)}${String(n).padStart(2, '0')}`;
async function abrir(n, width) {
  const fluxo = fluxoFicticio(n);
  const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n, {
    fluxo,
    ...(n === 8 ? { metodoAuth: 'password' } : {}),
  });
  const rotaSessao = n === 8 ? '/api/familiar/pacientes' : '/api/sessao';
  const resposta = await fetch(`${origem}${rotaSessao}`, {
    headers: { Cookie: conta.cabecalhoCookie, 'X-Sessao': sessao(n), 'X-Fluxo': fluxo },
  });
  const sessaoAtiva = await resposta.json().catch(() => null);
  assert.equal(
    resposta.status,
    200,
    `sessão fictícia ${n}: ${sessaoAtiva?.erro?.codigo ?? 'resposta inválida'}`,
  );
  if (n === 2) assert.equal(sessaoAtiva.dados.usuario.funcao, 'case_manager');
  if (n === 8) assert.ok(sessaoAtiva.dados.itens.some(({ id }) => id === caso));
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

async function pedir(
  pagina,
  n,
  caminho,
  dados,
  metodo = dados === undefined ? 'GET' : 'POST',
  cabecalhos = {},
) {
  const resposta = await pagina.request.fetch(`${origem}${caminho}`, {
    method: metodo,
    headers: {
      Origin: origem,
      'X-Fluxo': fluxoFicticio(n),
      'X-Sessao': sessao(n),
      ...(dados === undefined ? {} : { 'X-Chave-Idempotencia': crypto.randomUUID() }),
      ...cabecalhos,
    },
    ...(dados === undefined ? {} : { data: dados }),
  });
  const retorno = await resposta.json().catch(() => null);
  return {
    status: resposta.status(),
    faixaAnamnese: resposta.headers()['x-ffcm-anamnese-faixa'],
    edicaoAnamnese: resposta.headers()['x-ffcm-anamnese-edicao'],
    ...retorno,
  };
}

async function acionarBarreira(pagina, caminho, corpo) {
  const consultar = async () => {
    const resposta = await pedir(pagina, 1, caminho);
    assert.equal(resposta.status, 200, resposta.erro?.codigo);
    return resposta.dados;
  };
  let situacao = await consultar();
  const reconhecer = async () => {
    if (!situacao.resultado_pendente) return;
    const reconhecida = await pedir(pagina, 1, `${caminho}/reconhecer`, {
      comando_id: situacao.resultado_pendente.recibo_id,
    });
    assert.equal(reconhecida.status, 200, reconhecida.erro?.codigo);
    situacao = await consultar();
  };
  await reconhecer();
  if (situacao.reserva) {
    const encerrada = await pedir(pagina, 1, `${caminho}/encerrar`, {
      epoca: situacao.epoca,
      reserva_id: situacao.reserva.id,
      comando_id: crypto.randomUUID(),
    });
    assert.equal(encerrada.status, 200, encerrada.erro?.codigo);
    situacao = await consultar();
    await reconhecer();
  }
  const reserva_id = crypto.randomUUID();
  const geracao_reserva = situacao.epoca;
  const reserva = await pedir(pagina, 1, `${caminho}/reservar`, {
    ...corpo,
    reserva_id,
    epoca: geracao_reserva,
  });
  assert.equal(reserva.status, 200, reserva.erro?.codigo);
  return { reserva_id, geracao_reserva };
}

const passo = (casoId, nome) => `${origem}/#paciente/${casoId}/cadastro-guiado/${nome}`;
async function provarCadastroGuiado() {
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
    await pagina.goto(passo(caso, 'funcionalidade'));
    await expect(
      pagina.getByText('Nascimento indisponível. As sugestões seguem o roteiro comum.'),
    ).toBeVisible();
    await pagina.getByRole('combobox', { name: 'Perguntas sugeridas' }).click();
    await expect(
      pagina.getByRole('option', { name: 'Funcionalidade — Rotina fictícia' }),
    ).toBeVisible();
    await expect(
      pagina.getByRole('option', { name: 'Funcionalidade — Escola fictícia' }),
    ).toHaveCount(0);
    await expect(
      pagina.getByRole('option', { name: 'Funcionalidade — Trabalho e participação social' }),
    ).toHaveCount(0);
    await pagina.keyboard.press('Escape');
    const recusada = await pedir(pagina, 2, `/api/pacientes/${outroCaso}/anamnese`);
    assert.equal(recusada.status, 403);
    assert.equal(recusada.faixaAnamnese, undefined);
    assert.equal(recusada.dados, undefined);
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
  let entradaValida;
  const contagemRepasse = () =>
    sql(`
    select (select count(*) from cadastro.paciente),
           (select count(*) from cadastro.acesso_paciente),
           (select count(*) from cadastro.tarefa_cuidado_versao),
           (select count(*) from cadastro.tarefa_atribuicao),
           (select count(*) from auditoria.evento
            where acao in ('cadastro_guiado.conceder_acesso','cadastro_guiado.atribuir_tarefa'));
  `);
  await pagina.route('**/api/pacientes', async (rota) => {
    if (rota.request().method() !== 'POST') return rota.fallback();
    const entrada = rota.request().postDataJSON();
    entradaValida = entrada.entrada;
    const inicial = contagemRepasse();
    for (const chave of controlesRepasse) {
      sql(
        `update identidade.configuracao_sistema set valor='false' where chave=${literal(chave)};`,
      );
      try {
        const desligada = await rota.fetch();
        assert.equal(desligada.status(), 503, chave);
        assert.equal((await desligada.json()).erro.codigo, 'repasse_cadastro_indisponivel', chave);
        assert.equal(contagemRepasse(), inicial, `Nenhuma gravação com ${chave} desligado`);
      } finally {
        sql(
          `update identidade.configuracao_sistema set valor='true' where chave=${literal(chave)};`,
        );
      }
    }
    const negada = await rota.fetch({
      postData: { ...entrada, entrada: { ...entrada.entrada, responsavel_id: pessoa(4) } },
    });
    assert.equal((await negada.json()).erro.codigo, 'responsavel_invalido');
    const estadoCm = (estado) =>
      sql(
        `update identidade.acesso_gerenciado set estado=${literal(estado)} where operacao_id='${operacao}';`,
      );
    estadoCm('revogado');
    try {
      const inativo = await rota.fetch();
      assert.equal((await inativo.json()).erro.codigo, 'responsavel_invalido');
      assert.equal(contagemRepasse(), inicial);
    } finally {
      estadoCm('ativo');
    }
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
        contagemRepasse(),
        inicial,
        'Nenhuma linha de cadastro, vínculo, tarefa, atribuição ou auditoria de repasse sobrou',
      );
    } finally {
      sql(`
        drop trigger prova_f2_falhar_atribuicao on cadastro.tarefa_atribuicao;
        drop function cadastro.prova_f2_falhar_atribuicao();
      `);
    }
    const [original, repetida] = await Promise.all([rota.fetch(), rota.fetch()]);
    const retorno = await original.json().catch(() => null);
    if (!original.ok()) console.error('Cadastro guiado:', original.status(), retorno?.erro?.codigo);
    if (original.ok()) {
      const primeira = retorno;
      assert.equal(repetida.status(), original.status(), 'Replay concorrente mantém o resultado');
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
  ).toBeVisible({ timeout: 40000 });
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
  assert.equal(
    sql(`
    select count(*) from auditoria.evento e
      join cadastro.tarefa_atribuicao a on a.auditoria_id=e.id
    where e.paciente_id='${pacienteCriado}' and e.objeto_id=a.tarefa_id
      and e.acao='cadastro_guiado.atribuir_tarefa' and e.tipo_objeto='tarefa_cuidado';
  `),
    '1',
    'A auditoria por caso encontra a tarefa e a atribuição correspondente uma única vez',
  );
  assert.equal(
    sql(`
    select count(*) from auditoria.evento e
      join cadastro.acesso_paciente a on a.id=e.objeto_id and a.paciente_id=e.paciente_id
    where e.paciente_id='${pacienteCriado}' and e.acao='cadastro_guiado.conceder_acesso';
  `),
    '1',
  );

  const filtroAuditoria = `/api/admin/auditoria?limite=10&paciente_id=${pacienteCriado}&acao=cadastro_guiado.atribuir_tarefa`;
  const auditoria = await pedir(pagina, 1, filtroAuditoria);
  assert.equal(auditoria.status, 200, auditoria.erro?.codigo);
  assert.equal(auditoria.dados.itens.length, 1);
  assert.equal(auditoria.dados.itens[0].objeto_id, pacienteCriado);
  assert.equal(auditoria.dados.itens[0].paciente_id, pacienteCriado);

  sql(
    "update identidade.configuracao_sistema set valor='false' where chave='ffcm.tarefas.escrita_ativa';",
  );
  const cmLancamento = await abrir(2, 390);
  const hoje = await cmLancamento.newPage();
  const minhas = await pedir(hoje, 2, '/api/meus-casos/tarefas');
  assert.equal(minhas.status, 200, minhas.erro?.codigo);
  assert.ok(
    minhas.dados.tarefas.some(({ tarefa_id }) => tarefa_id === pacienteCriado),
    'O repasse continua disponível em Minhas tarefas no modo somente leitura',
  );
  const contagemAntesDaRecusa = contagemRepasse();
  const recusada = await pedir(hoje, 2, '/api/pacientes', {
    entrada: entradaValida,
    reserva_id: crypto.randomUUID(),
    geracao_reserva: 1,
  });
  assert.equal(recusada.status, 403);
  assert.equal(recusada.erro.codigo, 'sem_permissao');
  const familia = await abrir(8, 390);
  const semAlcada = await pedir(await familia.newPage(), 8, '/api/pacientes', {
    entrada: entradaValida,
    reserva_id: crypto.randomUUID(),
    geracao_reserva: 1,
  });
  assert.equal(semAlcada.status, 401);
  assert.equal(semAlcada.erro.codigo, 'nao_autenticado');
  await familia.close();
  const semSessao = await pedir(hoje, 3, '/api/pacientes', {
    entrada: entradaValida,
    reserva_id: crypto.randomUUID(),
    geracao_reserva: 1,
  });
  assert.equal(semSessao.status, 401);
  assert.equal(contagemRepasse(), contagemAntesDaRecusa);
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
    if (titulo === 'Anamnese — Emoções, funcionalidade e família') {
      const configurada = await pedir(hoje, 2, '/api/anamnese/historico/disponibilidade');
      assert.equal(configurada.status, 200);
      assert.ok(configurada.dados.roteiro.includes('Funcionalidade :: Rotina fictícia'));
      const leitura = await pedir(hoje, 2, `/api/pacientes/${pacienteCriado}/anamnese`);
      assert.equal(leitura.status, 200);
      assert.equal(leitura.faixaAnamnese, 'adulto');
      await hoje.getByRole('combobox', { name: 'Perguntas sugeridas' }).click();
      await expect(
        hoje.getByRole('option', {
          name: 'Funcionalidade — Trabalho e participação social',
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        hoje.getByRole('option', { name: 'Funcionalidade — Linguagem e brincadeira', exact: true }),
      ).toHaveCount(0);
      await hoje.keyboard.press('Escape');
    }
  }
  const leituraVinculada = await pedir(hoje, 2, `/api/pacientes/${pacienteCriado}/anamnese`);
  assert.equal(leituraVinculada.status, 200);
  assert.equal(leituraVinculada.faixaAnamnese, 'adulto');
  const secaoFuncional = {
    id: 'Funcionalidade',
    camposEsperados: ['Trabalho e participação social'],
    respostas: [
      {
        campo: 'Trabalho e participação social',
        estado: 'pendente',
        sugestao_etaria: true,
      },
    ],
  };
  const caminhoAnamnese = `/api/pacientes/${pacienteCriado}/anamnese`;
  const salvar = (versao, secoes) =>
    pedir(hoje, 2, caminhoAnamnese, { versao_esperada: versao, secoes }, 'PATCH');
  const primeiraVersao = await salvar(0, [secaoFuncional]);
  assert.equal(primeiraVersao.status, 200, primeiraVersao.erro?.codigo);
  const primeiraVersaoCifrada = () =>
    sql(`
    select md5(conteudo_cifrado::text), criado_por_usuario_id
    from cadastro.anamnese_versao where paciente_id='${pacienteCriado}' and versao=1;`);
  const original = primeiraVersaoCifrada();
  assert.match(original, new RegExp(cm));
  const civil = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
  }).format();
  const nascimentoAdolescente = `${Number(civil.slice(0, 4)) - 15}-01-01`;
  const envelopeNascimento = await campo(pacienteCriado, 'data_nascimento', nascimentoAdolescente);
  sql(
    `update cadastro.paciente set data_nascimento_cifrada=${json(envelopeNascimento)} where id='${pacienteCriado}';`,
  );
  const atualizada = await pedir(hoje, 2, caminhoAnamnese);
  assert.equal(atualizada.faixaAnamnese, 'adolescente');
  assert.deepEqual(atualizada.dados, primeiraVersao.dados);
  await hoje.goto(passo(pacienteCriado, 'funcionalidade'));
  await expect(
    hoje.getByRole('group', {
      name: 'Funcionalidade — Trabalho e participação social',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    hoje.getByRole('progressbar', { name: 'Passos obrigatórios concluídos' }),
  ).toHaveAttribute('value', '2');
  await hoje.getByRole('combobox', { name: 'Perguntas sugeridas' }).click();
  await expect(
    hoje.getByRole('option', { name: 'Funcionalidade — Escola fictícia' }),
  ).toBeVisible();
  await expect(
    hoje.getByRole('option', { name: 'Funcionalidade — Organização financeira' }),
  ).toHaveCount(0);
  await hoje.keyboard.press('Escape');
  const camposRespondidos = ['Rotina fictícia', 'Escola fictícia'];
  const segundaVersao = await salvar(1, [
    {
      ...secaoFuncional,
      camposEsperados: [...secaoFuncional.camposEsperados, ...camposRespondidos],
      respostas: [
        ...secaoFuncional.respostas,
        ...camposRespondidos.map((campo) => ({
          campo,
          estado: 'informado',
          valor: 'Informação fictícia',
          fonte: 'Informante fictício',
          data: '2026-01-01',
          ...(campo === 'Escola fictícia' ? { sugestao_etaria: true } : {}),
        })),
      ],
    },
  ]);
  assert.equal(segundaVersao.status, 200, segundaVersao.erro?.codigo);
  assert.equal(segundaVersao.dados.versao, 2);
  assert.equal(primeiraVersaoCifrada(), original);
  assert.equal(
    sql(
      "select has_column_privilege('authenticated','cadastro.paciente','data_nascimento_cifrada','select');",
    ),
    'f',
  );
  const leituraD5 = await pedir(pagina, 1, `/api/pacientes/${pacienteCriado}/anamnese`);
  assert.equal(leituraD5.status, 200);
  assert.equal(leituraD5.faixaAnamnese, undefined);
  assert.equal(leituraD5.edicaoAnamnese, 'false');
  assert.deepEqual(leituraD5.dados, segundaVersao.dados);
  await hoje.goto(`${origem}/#paciente/${pacienteCriado}/visao`);
  await expect(
    hoje.getByRole('progressbar', { name: 'Passos obrigatórios concluídos' }),
  ).toHaveAttribute('value', '3');
  await expect(hoje.getByRole('link', { name: 'Continuar cadastro' })).toHaveAttribute(
    'href',
    `#paciente/${pacienteCriado}/cadastro-guiado/responsaveis`,
  );
  await hoje.getByRole('link', { name: 'Continuar cadastro' }).click();
  await expect(
    hoje.getByRole('heading', { name: 'Responsáveis e rede próxima', exact: true }),
  ).toBeVisible();
  await hoje.getByRole('button', { name: 'Adicionar pessoa' }).click();
  const rede = hoje.getByRole('list', { name: 'Pessoas da rede de cuidado' });
  await rede.getByRole('textbox', { name: 'Nome', exact: true }).fill('Responsável fictício F2');
  await rede.getByRole('checkbox', { name: 'Responsável legal', exact: true }).check();
  await hoje.getByRole('button', { name: 'Salvar e continuar' }).click();
  await expect(
    hoje.getByRole('heading', { name: 'Consentimentos e autorizações', exact: true }),
  ).toBeVisible();
  await expect(
    hoje.getByRole('progressbar', { name: 'Passos obrigatórios concluídos' }),
  ).toHaveAttribute('value', '4');
  await hoje.getByRole('button', { name: 'Passo anterior' }).click();
  await expect(rede.getByRole('textbox', { name: 'Nome', exact: true })).toHaveValue(
    'Responsável fictício F2',
  );
  const acesso = sql(`
    select id from cadastro.acesso_paciente
    where paciente_id='${pacienteCriado}' and usuario_id='${cm}' and revogada_em is null;
  `);
  assert.match(acesso, /^[0-9a-f-]{36}$/);
  const caminhoAcesso = '/api/acessos/barreira';
  const motivo = 'Prova fictícia do acesso do cadastro guiado';
  const revogacao = await acionarBarreira(pagina, caminhoAcesso, {
    acao: 'revogar',
    paciente_id: pacienteCriado,
    acesso_id: acesso,
    versao_esperada: 1,
  });
  const revogado = await pedir(
    pagina,
    1,
    `/api/pacientes/${pacienteCriado}/acessos/${acesso}/revogar`,
    {
      entrada: { versao_esperada: 1, motivo },
      ...revogacao,
    },
  );
  assert.equal(revogado.status, 200, revogado.erro?.codigo);
  assert.equal(
    sql(
      `select count(*) from cadastro.acesso_paciente where id='${acesso}' and revogada_em is not null;`,
    ),
    '1',
  );
  const leituraRevogada = await pedir(hoje, 2, `/api/pacientes/${pacienteCriado}/anamnese`);
  assert.equal(leituraRevogada.status, 403);
  assert.equal(leituraRevogada.faixaAnamnese, undefined);
  assert.equal(leituraRevogada.dados, undefined);
  // Mesma página e sessão clínica já abertas quando a Administradora revoga pelo fluxo público.
  await hoje.bringToFront();
  await hoje.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(
    hoje.getByText('Não foi possível confirmar acesso à ficha. Confira a lista.'),
  ).toBeVisible({ timeout: 15000 });
  await expect(
    hoje.getByRole('heading', { name: 'Responsáveis e rede próxima', exact: true }),
  ).toHaveCount(0);
  await hoje.goto(passo(pacienteCriado, 'responsaveis'));
  await expect(hoje.getByText('Você não tem acesso a esta seção.')).toBeVisible();
  await hoje.goto(`${origem}/#home`);
  await expect(hoje.getByText('Nenhuma tarefa em aberto atribuída a você.')).toBeVisible();
  await cmLancamento.close();

  const { cadastro_guiado: _guia, ...comum } = entradaValida;
  const cadastroComum = await pedir(pagina, 1, '/api/pacientes', {
    entrada: {
      ...comum,
      nome: 'Admissão comum fictícia',
      responsavel_id: pessoa(4),
      contatos: [{ tipo: 'email', valor: 'comum-ficticio@example.test' }],
    },
    ...(await acionarBarreira(pagina, '/api/cadastro/barreira', {})),
  });
  assert.equal(cadastroComum.status, 200, cadastroComum.erro?.codigo);
  const idComum = cadastroComum.dados.id;
  assert.match(idComum, /^[0-9a-f-]{36}$/);
  assert.equal(
    sql(`select count(*) from cadastro.acesso_paciente where paciente_id='${idComum}';`),
    '0',
    'A indicação de responsável no cadastro comum não concede acesso',
  );
  assert.equal(
    sql(`select count(*) from cadastro.tarefa_cuidado where paciente_id='${idComum}';`),
    '0',
  );
  const acessoComum = crypto.randomUUID();
  const concedido = await pedir(pagina, 1, `/api/pacientes/${idComum}/acessos`, {
    entrada: { acesso_id: acessoComum, usuario_id: pessoa(4), motivo },
    ...(await acionarBarreira(pagina, caminhoAcesso, { acao: 'conceder', paciente_id: idComum })),
  });
  assert.equal(concedido.status, 200, concedido.erro?.codigo);
  assert.equal(
    sql(
      `select count(*) from cadastro.acesso_paciente where id='${acessoComum}' and revogada_em is null;`,
    ),
    '1',
  );

  const cmLeitura = await abrir(2, 390);
  const painelLeitura = await cmLeitura.newPage();
  assert.equal((await pedir(painelLeitura, 2, '/api/meus-casos/tarefas')).status, 200);
  sql(
    "update identidade.configuracao_sistema set valor='false' where chave='ffcm.tarefas.ativas';",
  );
  await expect
    .poll(async () => (await pedir(painelLeitura, 2, '/api/meus-casos/tarefas')).erro?.codigo, {
      timeout: 40000,
      intervals: [1000, 3000],
    })
    .toBe('servico_indisponivel');
  await cmLeitura.close();
  await admin.close();
  console.log(
    'F2: interruptores, cadastro comum, repasse concorrente, auditoria, termo interno, retomada e revogação em sessão aberta conferidos.',
  );
}

try {
  if (process.env.FFCM_PROVA_AVISO_VINCULO === '1') {
    const { provarAvisoVinculo } = await import('./aviso-vinculo-profissional.mjs');
    await provarAvisoVinculo({ abrir, pedir, acionarBarreira, sql, origem });
  } else {
    await provarCadastroGuiado();
  }
} finally {
  await navegador.close();
}
