import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, expect, type Locator, type Page } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import {
  cabecalhoAssinaturaProxy,
  derivarSegredoDoPadrao,
  variavelAssinaturaProxy,
} from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { assinarComoNetlify } from '../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SERVIDOR_LOCAL_PORTA: porta,
  FFCM_PILHA_PROJETO: projeto,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_SUPERVISAO_CAPTURAS: saida,
} = process.env;
assert.ok(supabaseUrl && porta && projeto && anon && segredoJwt && saida);
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);
assert.equal(process.env.FFCM_PILHA_DIR, join(process.env.TMPDIR ?? '', 'pilha'));
const origem = `http://localhost:${porta}`;
const ambiente = { supabaseUrl, anon, segredoJwt };
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const caso = '60000000-0000-4000-8000-000000000001';
const outro = '60000000-0000-4000-8000-000000000002';
const nome = 'Gabriel Fictício';
const contato = `/api/contatos-coordenacao/${caso}`;
const complexidade = `/api/complexidade-caso/${caso}`;
const caminhoConfiguracao = '/api/admin/configuracao-sistema';

// A tabela ainda aponta este caminho para a Netlify. A pilha serve a mesma composição
// pela agregadora, com o rewrite local assinado como na prova conectada da Central.
async function encaminharConfiguracaoLocal(pagina: Page) {
  const edge = process.env.FFCM_PROVA_EDGE_BASE;
  const segredo = process.env[variavelAssinaturaProxy];
  assert.ok(edge && segredo);
  assert.equal(edge, `http://127.0.0.1:${Number(porta) - 1}`);
  const regra = await derivarSegredoDoPadrao(segredo, 'api', caminhoConfiguracao);
  await pagina.route(origem + caminhoConfiguracao, async (rota) => {
    const pedido = rota.request();
    const headers = new Headers(await pedido.allHeaders());
    headers.delete('host');
    headers.set(
      cabecalhoAssinaturaProxy,
      await assinarComoNetlify({ site_url: origem }, { segredo: regra }),
    );
    headers.set('x-region', 'sa-east-1');
    const corpo = pedido.postDataBuffer();
    const resposta = await fetch(`${edge}/api${caminhoConfiguracao}`, {
      method: pedido.method(),
      headers,
      ...(corpo ? { body: corpo } : {}),
    });
    await rota.fulfill({
      status: resposta.status,
      headers: Object.fromEntries(resposta.headers),
      body: Buffer.from(await resposta.arrayBuffer()),
    });
  });
}

const sql = (entrada: string) =>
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

const chave = (referencia: string) =>
  new Uint8Array(
    Buffer.from(
      sql(`select decrypted_secret from vault.decrypted_secrets where name = '${referencia}'`),
      'base64',
    ),
  );
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
  chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
});
const envelope = await cifra.cifrar(nome, {
  tabela: 'cadastro.paciente',
  registro_id: caso,
  campo: 'nome',
  formato: 1,
});
const concessaoCm = sql(
  `select id from identidade.concessao_equipe where usuario_id = '${pessoa(2)}'`,
);
assert.match(concessaoCm, /^[0-9a-f-]{36}$/);
const emailCm = await cifra.cifrar('lia.coordenacao@example.test', {
  tabela: 'identidade.concessao_equipe',
  registro_id: concessaoCm,
  campo: 'email',
  formato: 1,
});
const nomes = await Promise.all(
  [outro, `${caso.slice(0, -1)}3`, `${caso.slice(0, -1)}4`].map(async (id, indice) => {
    const dado = await cifra.cifrar(`Caso fictício ${indice + 2}`, {
      tabela: 'cadastro.paciente',
      registro_id: id,
      campo: 'nome',
      formato: 1,
    });
    return `update cadastro.paciente set nome_cifrado='${JSON.stringify(dado)}' where id='${id}';`;
  }),
);
sql(`
begin;
set local session_replication_role = replica;
update identidade.concessao_equipe set email_cifrado='${JSON.stringify(emailCm)}' where id='${concessaoCm}';
update cadastro.paciente set nome_cifrado='${JSON.stringify(envelope)}',
  criado_em=statement_timestamp()-interval '20 days' where id='${caso}';
${nomes.join('\n')}
update identidade.sessao set encerrada_em = null where session_id = '${sessao(4)}';
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(), paciente_id, '${pessoa(4)}', concedido_por_usuario_id, motivo_concessao_cifrado
  from cadastro.acesso_paciente where paciente_id='${caso}' and usuario_id='${pessoa(2)}' and revogada_em is null;
set local session_replication_role = origin;
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
 values ('45000000-0000-4000-8000-000000000031','${pessoa(1)}','fixture.supervisao','paciente','${caso}','permitido',gen_random_uuid());
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
 values (gen_random_uuid(),'${caso}',1,'ativo','${pessoa(2)}','45000000-0000-4000-8000-000000000031','${pessoa(1)}');
insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(), chave, 'true', 'booleano', 'Fixture de supervisão', 'servidor'
from unnest(array['ffcm.pacientes.ativo','ffcm.diario.ativo','ffcm.tarefas.ativas',
 'ffcm.tarefas.escrita_ativa','ffcm.tarefas.barreira_ativa','ffcm.linha_tempo.ativo',
 'ffcm.portal_familia.ativo']) chave
on conflict (chave) do update set valor=excluded.valor;
commit;
`);

const navegador = await chromium.launch();
async function entrar(numero: number, largura: number) {
  const conta = await criarSessaoFicticia(ambiente, numero, { fluxo });
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: largura === 390 ? 844 : 940 },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'block',
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  await contexto.addCookies(
    [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
  );
  await contexto.addInitScript(
    ({ sid, fluxo }) => {
      sessionStorage.setItem('modo-acesso', 'google');
      sessionStorage.setItem('fluxo-google', fluxo);
      sessionStorage.setItem('sessao-google', sid);
    },
    { sid: sessao(numero), fluxo },
  );
  return { contexto, headers: { 'x-sessao': sessao(numero), 'x-fluxo': fluxo } };
}

async function capturar(
  pagina: Page,
  arquivo: string,
  { destaque, dialogo = false }: { destaque?: Locator; dialogo?: boolean } = {},
) {
  const familias = await pagina.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter(({ status }) => status === 'loaded')
      .map(({ family }) => family.replaceAll('"', '').replaceAll("'", ''));
  });
  assert.ok(familias.includes('Cormorant Garamond'));
  assert.ok(familias.includes('DM Sans'));
  assert.ok(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  if (!dialogo) await pagina.evaluate(() => window.scrollTo(0, 0));
  await pagina.screenshot({
    path: join(saida ?? '', `${arquivo}.png`),
    fullPage: !dialogo,
    animations: 'disabled',
  });
  if (destaque) {
    await destaque.evaluate((elemento) =>
      elemento.scrollIntoView({ block: 'center', behavior: 'instant' }),
    );
    await pagina.screenshot({
      path: join(saida ?? '', `${arquivo}-destaque.png`),
      animations: 'disabled',
    });
  }
}

function semRegistroNoBanco() {
  return (
    sql(`
    begin;
    set local "request.jwt.claims" = '{"sub":"${pessoa(1)}","role":"authenticated"}';
    set local role ffcmapp_central_atencao_owner;
    select jsonb_path_exists(operacao.motivos_atencao(array['${caso}'::uuid]),
      '$[*].motivos[*] ? (@.motivo == "sem_registro")');
    rollback;`) === 't'
  );
}

async function provarPacoteMensalSeIntegrado(registroId: string) {
  if (
    sql("select to_regprocedure('operacao.pacote_relatorio_mensal(uuid,date)') is not null") !== 't'
  ) {
    console.log('FR-109: função de J11 ausente na base da prova.');
    return;
  }
  assert.match(registroId, /^[0-9a-f-]{36}$/i);
  const compartilhado = crypto.randomUUID();
  const versao = crypto.randomUUID();
  const conteudo = await cifra.cifrar(
    JSON.stringify({
      data: '2026-12-05',
      area: 'Psicologia',
      atividade: 'Evolução fictícia compartilhada',
    }),
    {
      tabela: 'cadastro.diario_registro_versao',
      paciente_id: caso,
      diario_registro_id: compartilhado,
      registro_id: versao,
      versao: 1,
      campo: 'conteudo',
      formato: 1,
    },
  );
  assert.equal(
    sql(`
    begin;
    insert into cadastro.diario_registro(id,paciente_id,tipo,autor_usuario_id,criado_em)
      select '${compartilhado}',paciente_id,'evolucao_profissional','${pessoa(2)}',criado_em
      from cadastro.diario_registro where id='${registroId}';
    insert into cadastro.diario_registro_versao(id,diario_registro_id,versao,estado,audiencia,conteudo_cifrado,criado_por_usuario_id)
      values ('${versao}','${compartilhado}',1,'publicado','equipe_e_familia','${JSON.stringify(conteudo)}','${pessoa(2)}');
    set local "request.jwt.claims" = '{"sub":"${pessoa(2)}","role":"authenticated"}';
    set local role ffcmapp_relatorio_mensal_owner;
    with pacote as (
      select jsonb_array_elements(operacao.pacote_relatorio_mensal(
        '${caso}', (select date_trunc('month', criado_em at time zone 'America/Sao_Paulo')::date
          from cadastro.diario_registro where id='${compartilhado}')
      )->'evolucoes') as item
    )
    select exists (select 1 from pacote where item->>'diario_registro_id' = '${compartilhado}')
      and not exists (select 1 from pacote where item->>'diario_registro_id' = '${registroId}');
    rollback;`),
    't',
  );
  console.log('FR-109: o pacote mensal excluiu o contato interno.');
}

async function abrirSecao(pagina: Page, secao: string) {
  await pagina.goto(`${origem}/#paciente/${caso}/${secao}`);
}

try {
  for (const largura of [390, 1440]) {
    const admin = await entrar(1, largura);
    const equipe = await entrar(2, largura);
    const pagina = await equipe.contexto.newPage();
    const central = await admin.contexto.newPage();
    const gestao = await equipe.contexto.request.get(
      `${origem}/api/meus-casos?paciente_id=${caso}`,
      {
        headers: equipe.headers,
      },
    );
    assert.equal(gestao.status(), 200, await gestao.text());
    assert.equal((await gestao.json()).dados.casos[0]?.papel, 'titular');
    const classificacao = await equipe.contexto.request.get(origem + complexidade, {
      headers: equipe.headers,
    });
    assert.equal(classificacao.status(), 200, await classificacao.text());
    await abrirSecao(pagina, 'gestao-caso');
    await expect(pagina.getByRole('heading', { name: 'Complexidade operacional' })).toBeVisible();
    if (largura === 390) {
      await expect(pagina.getByText('Sem classificação', { exact: true })).toBeVisible();
      await capturar(pagina, 'cm-sem-classificacao-390');
      await pagina.getByLabel('Complexidade', { exact: true }).selectOption('intensiva');
      await pagina
        .getByLabel('Justificativa')
        .fill('A equipe precisa de alinhamento semanal com a escola.');
      const resposta = pagina.waitForResponse(
        (r) => r.url().endsWith(complexidade) && r.request().method() === 'POST',
      );
      await pagina.getByRole('button', { name: 'Salvar classificação' }).click();
      const classificado = await resposta;
      assert.equal(classificado.status(), 200, await classificado.text());
      await expect(pagina.getByText('Classificação salva.')).toBeVisible();
    }
    await expect(pagina.getByText('Nível atual: Intensiva')).toBeVisible();
    await capturar(pagina, `cm-classificacao-${largura}`, {
      destaque: pagina.getByRole('heading', { name: 'Complexidade operacional' }),
    });
    await central.goto(origem);
    await expect(central.getByRole('columnheader', { name: 'Carga ponderada' })).toBeAttached();
    const legenda = central.getByText(/A carga de trabalho soma os pesos dos casos ativos/);
    await expect(legenda).toHaveText(
      /Baixa 1, moderada 2 e intensiva 3. Casos sem classificação usam o peso de baixa/,
    );
    await capturar(central, `administradora-carga-${largura}`, {
      destaque: central.getByRole('heading', { name: 'Carga por Case Manager' }),
    });
    const indicadores = await admin.contexto.request.get(`${origem}/api/operacao/indicadores`, {
      headers: admin.headers,
    });
    assert.equal(indicadores.status(), 200);
    const carga = (await indicadores.json()).dados.carteira.responsaveis.find(
      ({ responsavel_id }: { responsavel_id: string }) => responsavel_id === pessoa(2),
    );
    assert.equal(carga.carga_ponderada, 3);
    const lerAtencao = async () => {
      const resposta = await admin.contexto.request.get(
        `${origem}/api/operacao/atencao?paciente_id=${caso}`,
        {
          headers: admin.headers,
        },
      );
      assert.equal(resposta.status(), 200);
      const { dados } = await resposta.json();
      return dados.casos.some(({ motivos }: { motivos: { motivo: string }[] }) =>
        motivos.some(({ motivo }) => motivo === 'sem_registro'),
      );
    };
    assert.equal(await lerAtencao(), largura === 390);
    assert.equal(semRegistroNoBanco(), largura === 390);
    const proibido = await equipe.contexto.request.get(`${origem}/api/complexidade-caso/${outro}`, {
      headers: equipe.headers,
    });
    assert.equal(proibido.status(), 403);

    await abrirSecao(pagina, 'diario');
    await pagina.getByRole('button', { name: 'Registrar contato' }).click();
    const formulario = pagina.getByRole('dialog', { name: 'Contato de coordenação' });
    await formulario.getByLabel('Com quem').fill('Escola fictícia');
    await formulario.getByLabel('Meio', { exact: true }).selectOption('ligacao');
    await formulario.getByLabel('Resumo').fill('A escola confirmou o envio do material de apoio.');
    await capturar(pagina, `equipe-contato-${largura}`, { dialogo: true });
    await formulario.getByText('Duração e próximo passo').click();
    await formulario.getByLabel('Duração em minutos').fill('15');
    await formulario.getByLabel('Próximo passo', { exact: true }).fill('Enviar relatório à escola');
    await formulario.getByLabel('Criar tarefa para o próximo passo').check();
    await formulario.getByLabel('Prazo').fill('2027-01-10');
    await capturar(pagina, `equipe-proximo-passo-${largura}`, { dialogo: true });
    if (largura === 390) {
      const resposta = pagina.waitForResponse(
        (r) => r.url().endsWith(contato) && r.request().method() === 'POST',
      );
      await formulario.getByRole('button', { name: 'Registrar contato' }).click();
      const salvo = await resposta;
      assert.equal(salvo.status(), 200, await salvo.text());
      const recibo = (await salvo.json()).dados;
      assert.ok(recibo.tarefa_id);
      assert.equal(
        sql(`select tarefa_id from cadastro.diario_registro_versao
        where diario_registro_id='${recibo.diario_registro_id}'`),
        recibo.tarefa_id,
      );
      assert.equal(await lerAtencao(), false);
      assert.equal(semRegistroNoBanco(), false);
      await provarPacoteMensalSeIntegrado(recibo.diario_registro_id);
      await expect(formulario).toBeHidden({ timeout: 20_000 });
      await expect(pagina.getByRole('heading', { name: 'Contato de coordenação' })).toBeVisible();
      await pagina.getByRole('tab', { name: 'Linha do tempo' }).click();
      await expect(pagina.getByRole('heading', { name: 'Linha do tempo' })).toBeVisible();
      await pagina.getByRole('combobox', { name: 'Área' }).click();
      await pagina.getByRole('option', { name: 'Contatos', exact: true }).click();
      await expect(pagina.getByText('Contato de coordenação', { exact: true })).toBeVisible();
      await abrirSecao(pagina, 'tarefas');
      const tarefa = pagina.getByRole('article').filter({
        has: pagina.getByRole('heading', { name: 'Enviar relatório à escola' }),
      });
      await expect(tarefa.getByText('Estado: Pendente')).toBeVisible();
    }
    const profissional = await entrar(4, largura);
    assert.equal(
      (
        await profissional.contexto.request.get(origem + complexidade, {
          headers: profissional.headers,
        })
      ).status(),
      403,
    );
    const hoje = await profissional.contexto.newPage();
    await hoje.goto(`${origem}/#home`);
    await hoje
      .locator('.hoje-profissional')
      .getByRole('button', { name: 'Registrar atendimento' })
      .press('Enter');
    const editor = hoje.getByRole('dialog', { name: 'Registro rápido' });
    await editor.getByRole('combobox', { name: 'Pessoa acompanhada' }).click();
    await editor.getByRole('option', { name: nome, exact: true }).click();
    await editor.getByRole('combobox', { name: 'Tipo de atendimento' }).click();
    await editor.getByRole('option', { name: 'Contato de coordenação' }).click();
    const registroRapido = hoje.getByRole('dialog', { name: 'Contato de coordenação' });
    await expect(registroRapido.getByLabel('Com quem')).toBeVisible();
    await capturar(hoje, `profissional-j10-contato-${largura}`, { dialogo: true });
    const contatoSemTarefa = {
      quando: new Date().toISOString(),
      comQuem: 'Escola fictícia',
      meio: 'ligacao',
      resumo: 'Contato fictício',
    };
    const cabecalhosContato = (headers: typeof profissional.headers) => ({
      ...headers,
      origin: origem,
      'x-chave-idempotencia': crypto.randomUUID(),
    });
    if (largura === 390) {
      const permitido = await profissional.contexto.request.post(origem + contato, {
        headers: cabecalhosContato(profissional.headers),
        data: contatoSemTarefa,
      });
      assert.equal(permitido.status(), 200, await permitido.text());
      assert.equal((await permitido.json()).dados.tarefa_id, null);
      const outroCaso = await profissional.contexto.request.post(
        `${origem}/api/contatos-coordenacao/${outro}`,
        { headers: cabecalhosContato(profissional.headers), data: contatoSemTarefa },
      );
      assert.equal(outroCaso.status(), 403, await outroCaso.text());
    }
    await profissional.contexto.close();
    await equipe.contexto.close();

    const familia = await entrar(6, largura);
    const familiaPagina = await familia.contexto.newPage();
    await abrirSecao(familiaPagina, 'diario');
    await expect(familiaPagina.getByText(nome, { exact: true }).first()).toBeVisible();
    await expect(
      familiaPagina.getByText('Nenhum registro no diário deste paciente ainda.'),
    ).toBeVisible();
    await expect(
      familiaPagina.getByText('A escola confirmou o envio do material de apoio.'),
    ).toHaveCount(0);
    await expect(familiaPagina.getByRole('button', { name: 'Registrar contato' })).toHaveCount(0);
    assert.equal(
      (
        await familia.contexto.request.get(origem + complexidade, { headers: familia.headers })
      ).status(),
      403,
    );
    const recusado = await familia.contexto.request.post(origem + contato, {
      headers: cabecalhosContato(familia.headers),
      data: contatoSemTarefa,
    });
    // O Diário devolve entrada_invalida quando uma conta familiar tenta gravar evolução.
    assert.equal(recusado.status(), 422, await recusado.text());
    assert.equal((await recusado.json()).erro.codigo, 'entrada_invalida');
    assert.equal(
      sql(`select count(*) from cadastro.diario_registro
        where paciente_id='${caso}' and autor_usuario_id='${pessoa(6)}'`),
      '0',
    );
    await capturar(familiaPagina, `familia-audiencia-${largura}`);
    await familia.contexto.close();
    if (largura === 1440) {
      await encaminharConfiguracaoLocal(central);
      const listar = central.waitForResponse(
        (r) => r.url().endsWith(caminhoConfiguracao) && r.request().method() === 'GET',
      );
      await central.goto(`${origem}/#administracao/configuracao`);
      const resposta = await listar;
      assert.equal(resposta.status(), 200, await resposta.text());
      const peso = central.getByLabel('Peso da complexidade intensiva');
      await expect(peso).toHaveValue('3');
      await peso.fill('5');
      const ajuste = central.locator('form', { has: peso });
      await ajuste.getByRole('button', { name: 'Salvar', exact: true }).click();
      await expect(ajuste.getByText('Salvo.', { exact: true })).toBeVisible();
      await central.goto(`${origem}/#home`);
      const linha = central
        .getByRole('table', { name: 'Carga por Case Manager' })
        .getByRole('row', { name: /lia coordenacao/i });
      await expect(linha.locator('[data-rotulo="Carga ponderada"]')).toHaveText('5');
      await expect(legenda).toHaveText(/Baixa 1, moderada 2 e intensiva 5/);
    }
    await admin.contexto.close();
  }
  console.log('CONTATOS_COMPLEXIDADE_CONECTADOS_OK');
} finally {
  await navegador.close();
}
