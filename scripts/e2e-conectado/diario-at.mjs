import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const { FFCM_PILHA_PROJETO: projeto, FFCM_SERVIDOR_LOCAL_PORTA: porta } = process.env;
const origem = `http://localhost:${porta}`;
const supabaseUrl = process.env.FFCM_SUPABASE_URL;
assert.match(supabaseUrl ?? '', /^http:\/\/127\.0\.0\.1:554\d{2}$/);
assert.match(porta ?? '', /^554\d{2}$/);
assert.match(projeto ?? '', /^ffcmapp(?:-[a-z0-9-]+)?$/);
assert.equal(
  execFileSync(
    'docker',
    [
      'inspect',
      '--format',
      '{{ index .Config.Labels "com.supabase.cli.workdir" }}',
      `supabase_db_${projeto}`,
    ],
    { encoding: 'utf8' },
  ).trim(),
  process.env.FFCM_PILHA_DIR,
);

const sql = (entrada) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      `supabase_db_${projeto}`,
      'psql',
      '-XqAt',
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
const chave = Buffer.from(
  sql(
    "select decrypted_secret from vault.decrypted_secrets where name='ffcmapp.cifra.fixture-v1';",
  ),
  'base64',
);
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave },
  chaveHmac: new Uint8Array(32),
});
const caso = crypto.randomUUID();
const outro = crypto.randomUUID();
const nomeCifrado = async (id) =>
  literal(
    JSON.stringify(
      await cifra.cifrar('Caso fictício F3', {
        tabela: 'cadastro.paciente',
        registro_id: id,
        campo: 'nome',
        formato: 1,
      }),
    ),
  );
const operacaoAutora = crypto.randomUUID();
const nomeAutora = 'Profissional fictícia da AT';
const concessaoAutora = pessoa(2).replace('10000000-', '30000000-');
const [nome, nomeOutro, nomeGerenciado, emailConcessao] = await Promise.all([
  nomeCifrado(caso),
  nomeCifrado(outro),
  cifra.cifrar(nomeAutora, {
    tabela: 'identidade.acesso_gerenciado',
    registro_id: operacaoAutora,
    campo: 'nome',
    formato: 1,
  }),
  cifra.cifrar('pessoa-ficticia-2@example.test', {
    tabela: 'identidade.concessao_equipe',
    registro_id: concessaoAutora,
    campo: 'email',
    formato: 1,
  }),
]);
const catalogo = [
  'Estado emocional observado',
  'Rotina',
  'Atividades',
  'Alimentação',
  'Medicação',
  'Intercorrências',
  'Observações',
  'Pendências',
].map(
  (
    rotulo,
    indice,
  ) => `('7f1c0001-0000-4000-8000-00000000000${indice + 1}','ficha_plantao',${literal(rotulo)},
  '${indice === 0 ? 'texto' : 'texto_longo'}',${indice + 1},true,
  '${[1, 2, 3].includes(indice) ? 'compartilhavel' : 'interna'}')`,
);
sql(`
begin;
set local session_replication_role=replica;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id)
values ('${caso}',${nome},'${pessoa(1)}'), ('${outro}',${nomeOutro},'${pessoa(1)}');
set local session_replication_role=origin;
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
select gen_random_uuid(),'${caso}',usuario,'${pessoa(1)}',${nome}::jsonb
from (values ('${pessoa(1)}'::uuid),('${pessoa(2)}'::uuid)) vinculo(usuario);
-- A passagem de plantão consulta também o rótulo cifrado da concessão.
update identidade.concessao_equipe set email_cifrado=${literal(JSON.stringify(emailConcessao))}
where id='${concessaoAutora}';
set local request.jwt.claim.sub = '${pessoa(2)}';
set local request.jwt.claims = '{"sub":"${pessoa(2)}","role":"authenticated"}';
insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,
  email_hmac,funcao,metodo,estado,subject_google,concessao_id,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
select '${operacaoAutora}',usuario_id,${literal(JSON.stringify(nomeGerenciado))},email_cifrado,motivo_cifrado,
  identidade.email_google_hmac_nativo(),'profissional',metodo,'ativo',subject_google,id,'${pessoa(1)}',
  '${operacaoAutora}',repeat('x',43)
from identidade.concessao_equipe where usuario_id='${pessoa(2)}' and estado='vinculada';
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(),chave,valor::jsonb,tipo,'Prova fictícia do Diário','servidor' from (values
  ('ffcm.turno.ativo','true','booleano'),
  ('ffcm.ficha_plantao.ativo','false','booleano'),
  ('ffcm.diario.ativo','true','booleano'),
  ('ffcm.diario.areas_sintese','["Área fictícia"]','lista'),
  ('ffcm.turno.area_passagem','"Área fictícia"','texto'),
  ('ffcm.turno.duracao_padrao_minutos','"480"','texto'),
  ('ffcm.turno.tolerancia_atraso_minutos','"15"','texto'),
  ('ffcm.turno.tratamento_nao_encerrado','"sinalizar_pendencia"','texto')
) v(chave,valor,tipo)
on conflict (chave) do update set valor=excluded.valor;
insert into cadastro.campo_extra_plano_catalogo(id,escopo,nome,tipo,ordem,de_fabrica,visibilidade)
values ${catalogo.join(',')} on conflict (id) do nothing;
update cadastro.campo_extra_plano_catalogo set obrigatorio=true,versao=versao+1
where id in ('7f1c0001-0000-4000-8000-000000000001','7f1c0001-0000-4000-8000-000000000002');
insert into cadastro.turno_estado_emocional_catalogo(estado,ordem,de_fabrica)
values ('tranquilo',1,true),('comunicativo',2,true) on conflict (estado) do nothing;
insert into cadastro.turno_catalogo_medida(tipo,classe,unidade)
values ('estado_emocional','rotina',null) on conflict (tipo) do nothing;
insert into cadastro.turno_periodo_catalogo(periodo)
values ('diurno'),('noturno') on conflict (periodo) do nothing;
insert into cadastro.papel_declarado_catalogo(id,nome,ativo,de_fabrica,versao)
values ('55000000-0000-4000-8000-000000000010','Acompanhante terapêutico',true,true,1)
on conflict (id) do nothing;
commit;
`);

const fluxo = 'E2eConectadoFluxoLocal';
const ambiente = {
  supabaseUrl,
  anon: process.env.FFCM_SUPABASE_ANON_KEY,
  segredoJwt: process.env.FFCM_PROVA_JWT_SECRET,
};
const [{ cookies }, { cabecalhoCookie: cookieAdmin }] = await Promise.all([
  criarSessaoFicticia(ambiente, 2, { fluxo }),
  criarSessaoFicticia(ambiente, 1, { fluxo }),
]);

const browser = await chromium.launch();
const pastaCapturas = process.argv[2];
assert.ok(pastaCapturas, 'Informe o diretório de evidências');
mkdirSync(pastaCapturas, { recursive: true });
try {
  const contexto = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  await contexto.addCookies(
    [...cookies].map(([name, value]) => ({ name, value, domain: 'localhost', path: '/' })),
  );
  await contexto.addInitScript((f) => {
    sessionStorage.setItem('modo-acesso', 'google');
    sessionStorage.setItem('fluxo-google', f);
  }, fluxo);
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(18_000);
  pagina.on('response', (resposta) => {
    const caminho = new URL(resposta.url()).pathname;
    if (resposta.status() >= 400 && caminho.startsWith('/api/'))
      console.error(
        resposta.request().method(),
        resposta.status(),
        caminho.replace(/[\da-f-]{36}/gi, ':id'),
      );
  });
  const rota = `${origem}/#paciente/${caso}/meu-turno`;
  await pagina.goto(origem);
  await pagina.getByRole('link', { name: 'Escolher caso para abrir plantão' }).click();
  await pagina.locator(`#lista-view [data-paciente-id="${caso}"]:visible`).first().click();
  await expect(pagina).toHaveURL(rota);
  const abrir = pagina.getByRole('button', { name: 'Abrir meu turno', exact: true });
  try {
    await pagina.getByRole('checkbox', { name: /Confirmo que desejo abrir/ }).check();
  } catch (erro) {
    const mensagens = await pagina.getByRole('status').allTextContents();
    throw new Error(`Meu turno não ofereceu abertura. Estados visíveis: ${mensagens.join(' | ')}`, {
      cause: erro,
    });
  }
  await abrir.click();
  const diario = pagina.getByRole('button', { name: 'Preencher diário do plantão' });
  await expect(diario).toBeVisible();
  const turnoId = sql(`select id from cadastro.turno where paciente_id='${caso}';`);
  const cabecalhos = {
    origin: origem,
    'x-fluxo': fluxo,
    'x-sessao': sessao(2),
  };
  const fichaHttp = `${origem}/api/pacientes/${caso}/turnos/${turnoId}/ficha-plantao`;
  const rascunhoHttp = `${fichaHttp}/rascunho`;
  await diario.click();
  await expect(pagina.getByText(/serviço (temporariamente )?indisponível/i)).toBeVisible();
  assert.equal((await contexto.request.get(fichaHttp, { headers: cabecalhos })).status(), 503);
  await pagina.getByRole('button', { name: 'Registrar turno', exact: true }).click();
  const registroLegado = pagina.getByRole('region', { name: 'Registro de turno' });
  await registroLegado.getByLabel('Tipo de atividade').selectOption('atendimento');
  const textoLegado = 'Descrição fictícia compartilhada pelo registro legado.';
  await registroLegado.getByRole('textbox', { name: 'Descrição' }).fill(textoLegado);
  await registroLegado.getByRole('checkbox', { name: 'Compartilhar com a família' }).check();
  await registroLegado.getByRole('button', { name: 'Salvar registro' }).click();
  await expect(
    registroLegado.getByText('Registro salvo e compartilhado com a família.'),
  ).toBeVisible();
  const versaoAntesDaFicha = Number(
    sql(`select versao from cadastro.turno where id='${turnoId}';`),
  );
  sql(
    "update identidade.configuracao_sistema set valor='true' where chave='ffcm.ficha_plantao.ativo';",
  );
  await expect
    .poll(async () => (await contexto.request.get(fichaHttp, { headers: cabecalhos })).status(), {
      timeout: 45_000,
      intervals: [1000, 2500, 5000],
    })
    .toBe(200);
  await pagina.getByRole('button', { name: 'Recarregar a ficha' }).click();
  const secaoDiario = pagina.getByRole('region', { name: 'Diário do plantão' });
  await expect(secaoDiario.getByText('Aberto sem escala')).toBeVisible();
  const fichaLida = await contexto.request.get(fichaHttp, { headers: cabecalhos });
  assert.equal(fichaLida.status(), 200);
  assert.equal((await fichaLida.json()).dados.autor_nome, nomeAutora);
  await expect(secaoDiario.getByText(nomeAutora, { exact: true })).toBeVisible();

  const admin = { ...cabecalhos, cookie: cookieAdmin, 'x-sessao': sessao(1) };
  const sessaoAdmin = await fetch(`${origem}/api/sessao`, { headers: admin });
  assert.equal(sessaoAdmin.status, 200);
  assert.equal((await sessaoAdmin.json()).dados.usuario.perfil, 'administrador');
  const entradaAbertura = () => ({
    turno_id: crypto.randomUUID(),
    reserva_id: crypto.randomUUID(),
    geracao_reserva: 1,
  });
  const abrirAdmin = await fetch(`${origem}/api/pacientes/${caso}/turnos/abrir`, {
    method: 'POST',
    headers: {
      ...admin,
      'content-type': 'application/json',
      'x-chave-idempotencia': crypto.randomUUID(),
    },
    body: JSON.stringify(entradaAbertura()),
  });
  assert.equal(abrirAdmin.status, 403);
  const rascunhoAdmin = await fetch(rascunhoHttp, {
    method: 'PUT',
    headers: {
      ...admin,
      'content-type': 'application/json',
      'x-chave-idempotencia': crypto.randomUUID(),
    },
    body: JSON.stringify({
      turno_id: turnoId,
      rascunho_esperado: null,
      versao_ficha_esperada: 0,
      conteudo: {},
    }),
  });
  assert.equal(rascunhoAdmin.status, 403);
  const abrirAlheio = await contexto.request.post(`${origem}/api/pacientes/${outro}/turnos/abrir`, {
    headers: { ...cabecalhos, 'x-chave-idempotencia': crypto.randomUUID() },
    data: entradaAbertura(),
  });
  assert.equal(abrirAlheio.status(), 403);

  assert.equal(sql(`select sem_escala from cadastro.turno where paciente_id='${caso}';`), 't');
  const enderecoPublicar = `${origem}/api/pacientes/${caso}/ficha-plantao`;
  const modeloVigente = JSON.parse(
    sql(
      "select jsonb_object_agg(id,versao) from cadastro.campo_extra_plano_catalogo where escopo='ficha_plantao'",
    ),
  );
  const publicacaoIncompleta = await contexto.request.post(enderecoPublicar, {
    headers: { ...cabecalhos, 'x-chave-idempotencia': crypto.randomUUID() },
    data: {
      turno_id: turnoId,
      registro_id: turnoId,
      versao_esperada: 0,
      rascunho_esperado: null,
      campos_extras_catalogo: modeloVigente,
      conteudo: {},
    },
  });
  assert.equal(publicacaoIncompleta.status(), 422);
  assert.equal(
    sql(`select count(*) from cadastro.turno_plantao_versao where turno_id='${turnoId}'`),
    '0',
  );
  await expect(pagina.getByText(/4.000 caracteres por texto e 64 KiB/)).toBeVisible();
  await pagina.getByRole('combobox', { name: 'Seu papel neste plantão', exact: true }).click();
  await pagina.getByRole('option', { name: 'Acompanhante terapêutico', exact: true }).click();
  await pagina.getByRole('combobox', { name: 'Plantão', exact: true }).click();
  await pagina.getByRole('option', { name: 'Diurno', exact: true }).click();
  const textoLongo = (frase) => frase.repeat(Math.floor(3_990 / frase.length)).trim();
  const sentinelas = {
    Rotina: textoLongo('Acordou às oito e se vestiu com ajuda. '),
    Alimentação: textoLongo('Almoçou bem e bebeu água. '),
    Medicação: textoLongo('Relatou ter tomado a medicação habitual. '),
    Intercorrências: textoLongo('Relatou desconforto depois do almoço. '),
  };
  const pendenciasLongas = [
    textoLongo('Conferir a visita de amanhã. '),
    textoLongo('Checar o horário da atividade. '),
  ];
  for (const [rotulo, texto] of Object.entries(sentinelas)) {
    await pagina.getByRole('textbox', { name: rotulo, exact: true }).fill(texto);
  }
  await pagina.getByRole('radio', { name: /tranquilo/i }).check();
  for (const [n, texto] of pendenciasLongas.entries()) {
    await pagina.getByRole('button', { name: 'Adicionar pendência' }).click();
    await pagina.getByRole('textbox', { name: `Pendência ${n + 1}` }).fill(texto);
  }
  const aberturaMs =
    Number(
      sql(
        `select extract(epoch from aberto_em)::bigint from cadastro.turno where id='${turnoId}';`,
      ),
    ) * 1000;
  const formatoLocal = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const janelaLocal = (minutos) =>
    formatoLocal.format(new Date(aberturaMs - minutos * 60_000)).replace(' ', 'T');
  const inicioDeclarado = janelaLocal(3);
  const fimDeclarado = janelaLocal(1);
  await pagina.getByText('Preenchimento fora do horário', { exact: true }).click();
  await pagina.getByRole('combobox', { name: 'Preenchi fora do horário do plantão' }).click();
  await pagina.getByRole('option', { name: 'Sim — declarar a janela real que cumpri' }).click();
  await pagina.getByLabel('Início real do plantão').fill(inicioDeclarado);
  await pagina.getByLabel('Fim real do plantão').fill(fimDeclarado);

  const textosLongos = [
    ...Object.entries(sentinelas),
    ...pendenciasLongas.map((texto, indice) => [`Pendência ${indice + 1}`, texto]),
  ];
  for (const [rotulo] of textosLongos)
    await pagina.getByRole('textbox', { name: rotulo, exact: true }).fill('界'.repeat(3_990));
  await expect(pagina.getByText(/A ficha excedeu o limite total de 64 KiB/)).toBeVisible();
  for (const [rotulo, texto] of textosLongos)
    await pagina.getByRole('textbox', { name: rotulo, exact: true }).fill(texto);
  await expect(pagina.getByText('Rascunho salvo.', { exact: true })).toBeVisible();
  const antesDaOutraAba = (
    await (await contexto.request.get(rascunhoHttp, { headers: cabecalhos })).json()
  ).dados;
  assert.ok(antesDaOutraAba.revisao);
  assert.ok(Buffer.byteLength(JSON.stringify(antesDaOutraAba.conteudo)) > 20_000);
  const textoOutraAba = 'Observação diferente salva pela outra aba.';
  const outraAba = await contexto.newPage();
  await outraAba.goto(rota);
  await outraAba.getByRole('button', { name: 'Preencher diário do plantão' }).click();
  await expect(outraAba.getByText(/Rascunho não publicado recuperado/)).toBeVisible();
  await outraAba.getByRole('textbox', { name: 'Observações', exact: true }).fill(textoOutraAba);
  await expect(outraAba.getByText('Rascunho salvo.', { exact: true })).toBeVisible();
  await outraAba.close();
  await pagina
    .getByRole('textbox', { name: 'Observações', exact: true })
    .fill('Edição local depois da outra aba.');
  await expect(pagina.getByText(/O rascunho mudou em outra aba/)).toBeVisible();
  await pagina.getByRole('button', { name: 'Recarregar a ficha' }).click();
  const comparacao = pagina.getByRole('group', { name: 'Comparar edições da ficha' });
  await expect(comparacao.getByText(textoOutraAba, { exact: false })).toBeVisible();
  await expect(
    comparacao.getByText('Edição local depois da outra aba.', { exact: false }),
  ).toBeVisible();
  const rascunhoEmComparacao = await contexto.request.get(rascunhoHttp, { headers: cabecalhos });
  assert.equal((await rascunhoEmComparacao.json()).dados.conteudo.observacoes.texto, textoOutraAba);
  await comparacao.getByRole('button', { name: 'Manter minha edição' }).click();
  await expect(pagina.getByText(/Versão e modelo atualizados/)).toBeVisible();
  await expect(pagina.getByRole('textbox', { name: 'Observações', exact: true })).toHaveValue(
    'Edição local depois da outra aba.',
  );
  await pagina.getByRole('button', { name: 'Guardar rascunho' }).click();
  await expect(pagina.getByText('Rascunho salvo.', { exact: true })).toBeVisible();
  await pagina.reload();
  await diario.click();
  await expect(pagina.getByText(/Rascunho não publicado recuperado/)).toBeVisible();
  await expect(pagina.getByRole('textbox', { name: 'Pendência 2' })).toHaveValue(
    pendenciasLongas[1],
  );
  await expect(pagina.getByRole('radio', { name: /tranquilo/i })).toBeChecked();
  await expect(pagina.getByRole('combobox', { name: 'Plantão', exact: true })).toHaveText('Diurno');
  for (const largura of [390, 1440]) {
    await pagina.setViewportSize({ width: largura, height: 900 });
    await pagina.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    expect(await pagina.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      largura,
    );
    // Na imagem de página inteira, a barra fixa cobriria o status do rascunho.
    const barra = pagina.locator('.casca-barra-movel');
    if (largura === 390) await barra.evaluate((nav) => nav.setAttribute('hidden', ''));
    await pagina.screenshot({
      fullPage: true,
      path: join(pastaCapturas, `diario-at-${largura}.png`),
    });
    if (largura === 390) await barra.evaluate((nav) => nav.removeAttribute('hidden'));
  }
  await pagina.setViewportSize({ width: 390, height: 844 });
  await expect(pagina.getByRole('textbox', { name: 'Encaminhamentos', exact: true })).toHaveValue(
    '',
  );
  const publicarAlheio = await contexto.request.post(
    `${origem}/api/pacientes/${outro}/ficha-plantao`,
    {
      headers: { ...cabecalhos, 'x-chave-idempotencia': crypto.randomUUID() },
      data: {
        turno_id: turnoId,
        registro_id: turnoId,
        versao_esperada: 0,
        conteudo: {},
        campos_extras_catalogo: {},
        rascunho_esperado: null,
      },
    },
  );
  assert.equal(publicarAlheio.status(), 403);
  console.log(
    'HTTP 403: abertura e rascunho pela conta administrativa vinculada, abertura e publicação no caso sem vínculo.',
  );
  const abaQuePublica = await contexto.newPage();
  await abaQuePublica.goto(rota);
  await abaQuePublica.getByRole('button', { name: 'Preencher diário do plantão' }).click();
  await expect(abaQuePublica.getByText(/Rascunho não publicado recuperado/)).toBeVisible();
  let primeiraTentativa;
  await abaQuePublica.route(
    enderecoPublicar,
    async (interceptada) => {
      const pedido = interceptada.request();
      primeiraTentativa = {
        chave: pedido.headers()['x-chave-idempotencia'],
        dados: pedido.postDataJSON(),
      };
      assert.equal((await interceptada.fetch()).status(), 200);
      await interceptada.abort();
    },
    { times: 1 },
  );
  await abaQuePublica.getByRole('button', { name: 'Publicar ficha do plantão' }).click();
  await abaQuePublica.getByRole('button', { name: 'Confirmar publicação' }).click();
  await expect(abaQuePublica.getByText(/Ficha publicada carregada/)).toBeVisible();
  await expect(
    abaQuePublica.getByRole('textbox', { name: 'Observações', exact: true }),
  ).toHaveValue('Edição local depois da outra aba.');
  for (const [rotulo, texto] of Object.entries(sentinelas)) {
    await expect(abaQuePublica.getByRole('textbox', { name: rotulo, exact: true })).toHaveValue(
      texto,
    );
  }
  await abaQuePublica.close();
  assert.equal(
    sql(`select count(*) from cadastro.turno_plantao_resposta_versao where paciente_id='${caso}';`),
    '4',
  );
  assert.equal(
    sql(
      `select count(*) from cadastro.turno_plantao_pendencia_versao where paciente_id='${caso}';`,
    ),
    '2',
  );
  assert.equal(
    sql(`select count(*) from cadastro.ficha_plantao_rascunho where paciente_id='${caso}';`),
    '0',
  );
  const negada = await contexto.request.get(
    `${origem}/api/pacientes/${outro}/turnos/${turnoId}/ficha-plantao?versao=1`,
    {
      headers: { 'x-fluxo': fluxo, 'x-sessao': sessao(2) },
    },
  );
  assert.equal(negada.status(), 403);
  const salvarTardio = await contexto.request.put(rascunhoHttp, {
    headers: { ...cabecalhos, 'x-chave-idempotencia': crypto.randomUUID() },
    data: { turno_id: turnoId, rascunho_esperado: null, versao_ficha_esperada: 0, conteudo: {} },
  });
  assert.equal(salvarTardio.status(), 409);
  assert.equal(
    sql(`select count(*) from cadastro.turno_plantao_versao where turno_id='${turnoId}';`),
    '1',
  );

  const observacoes = pagina.getByRole('textbox', { name: 'Observações', exact: true });
  await observacoes.fill('Observação da segunda versão.');
  const complemento = 'Complemento da primeira pendência após a publicação pela outra aba.';
  await pagina.getByRole('textbox', { name: 'Pendência 1', exact: true }).fill(complemento);
  await expect(pagina.getByText(/O rascunho mudou em outra aba/)).toBeVisible();
  const consultaPapeis = `${origem}/api/admin/papel-declarado`;
  await pagina.route(consultaPapeis, (interceptada) => interceptada.fulfill({ status: 503 }));
  await pagina.getByRole('button', { name: 'Recarregar a ficha' }).click();
  await expect(comparacao.getByText(pendenciasLongas[0], { exact: false })).toBeVisible();
  await expect(comparacao.getByText(complemento, { exact: false })).toBeVisible();
  await comparacao.getByRole('button', { name: 'Manter minha edição' }).click();
  await expect(pagina.getByText(/Catálogo de papéis indisponível/)).toBeVisible();
  await expect(pagina.getByRole('textbox', { name: 'Pendência 1', exact: true })).toHaveValue(
    complemento,
  );
  await expect(pagina.getByRole('textbox', { name: 'Pendência 2', exact: true })).toHaveCount(0);
  await pagina.getByRole('combobox', { name: 'Plantão', exact: true }).click();
  await pagina.getByRole('option', { name: 'Noturno', exact: true }).click();
  await pagina.getByRole('textbox', { name: 'Motivo da correção' }).fill('Correção fictícia.');
  await pagina.getByRole('button', { name: 'Publicar correção' }).click();
  await expect(pagina.getByText(/Versão vigente: 2/)).toBeVisible();
  await pagina.unroute(consultaPapeis);
  assert.equal(
    sql(
      `select papel_declarado from cadastro.turno_plantao_versao where turno_id='${turnoId}' and versao=2;`,
    ),
    'Acompanhante terapêutico',
  );
  assert.equal(
    sql(
      `select count(*) from cadastro.turno_plantao_pendencia_versao where turno_id='${turnoId}' and versao=1;`,
    ),
    '3',
  );
  sql(
    "update cadastro.campo_extra_plano_catalogo set ativo=false,versao=versao+1 where id='7f1c0001-0000-4000-8000-000000000001'",
  );
  sql(
    "update cadastro.papel_declarado_catalogo set ativo=false,versao=versao+1 where id='55000000-0000-4000-8000-000000000010'",
  );
  await observacoes.fill('Rascunho ainda inédito no encerramento.');
  await expect(pagina.getByText('Rascunho salvo.', { exact: true })).toBeVisible();

  await pagina.getByRole('button', { name: 'Passagem e encerramento', exact: true }).click();
  await pagina
    .getByRole('textbox', { name: /Atividade \(obrigatória/ })
    .fill('Resumo fictício após o diário da AT.');
  await pagina
    .getByRole('textbox', { name: /Data do atendimento/ })
    .fill(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date()));
  const resumo = pagina.waitForResponse(
    (resposta) =>
      resposta.request().method() === 'POST' &&
      new URL(resposta.url()).pathname.endsWith('/passagem'),
  );
  await pagina.getByRole('button', { name: 'Publicar resumo para o próximo turno' }).click();
  assert.equal((await resumo).status(), 200);
  await pagina.getByRole('checkbox', { name: /Confirmo o encerramento/ }).check();
  const turnoPai = pagina.waitForResponse(
    (resposta) =>
      resposta.request().method() === 'GET' &&
      new URL(resposta.url()).pathname === `/api/pacientes/${caso}/turnos/${turnoId}`,
  );
  await pagina.getByRole('button', { name: 'Encerrar meu turno' }).click();
  const turnoRevalidado = await turnoPai;
  assert.equal(turnoRevalidado.status(), 200);
  assert.equal((await turnoRevalidado.json()).dados.versao, versaoAntesDaFicha + 2);
  await expect(
    pagina.getByRole('button', { name: 'Ver registro do turno', exact: true }),
  ).toBeVisible();
  await pagina.reload();
  await pagina.getByRole('button', { name: 'Ver registro do turno', exact: true }).click();
  await expect(registroLegado.getByRole('textbox', { name: 'Descrição' })).toHaveValue(textoLegado);
  await expect(
    registroLegado.getByRole('checkbox', { name: 'Compartilhar com a família' }),
  ).toBeChecked();
  await pagina.getByRole('button', { name: 'Ver ficha do plantão', exact: true }).click();
  await expect(observacoes).toHaveValue('Rascunho ainda inédito no encerramento.');
  await expect(pagina.getByText(/Rascunho não publicado recuperado/)).toBeVisible();
  await pagina.getByRole('button', { name: 'Ver versão 1', exact: true }).click();
  await expect(
    pagina.getByText('Papel declarado: Acompanhante terapêutico', { exact: true }),
  ).toBeVisible();
  await expect(pagina.getByRole('combobox', { name: 'Plantão', exact: true })).toHaveText('Diurno');
  await expect(observacoes).toHaveValue('Edição local depois da outra aba.');
  const desativados = pagina.getByRole('group', { name: 'Campos desativados' });
  await expect(desativados.getByText('tranquilo', { exact: true })).toBeVisible();
  const janelaHistorica = pagina.getByRole('group', { name: 'Janela do plantão' });
  await expect(janelaHistorica.getByText('Abertura retroativa registrada.')).toBeVisible();
  const janelaPublicada = await janelaHistorica
    .locator('time')
    .evaluateAll((itens) => itens.map((item) => item.getAttribute('datetime')));
  assert.equal(janelaPublicada.length, 3);
  assert.deepEqual(
    janelaPublicada
      .slice(1)
      .map((instante) => formatoLocal.format(new Date(instante)).replace(' ', 'T')),
    [inicioDeclarado, fimDeclarado],
  );
  const rascunhoAlheioEncerrado = await contexto.request.get(
    `${origem}/api/pacientes/${outro}/turnos/${turnoId}/ficha-plantao/rascunho`,
    { headers: cabecalhos },
  );
  assert.equal(rascunhoAlheioEncerrado.status(), 403);
  const historicoAlheioEncerrado = await contexto.request.get(
    `${origem}/api/pacientes/${outro}/turnos/${turnoId}/ficha-plantao?versao=1`,
    { headers: cabecalhos },
  );
  assert.equal(historicoAlheioEncerrado.status(), 403);
  assert.ok(primeiraTentativa?.chave);
  const reciboEncerrado = await contexto.request.post(enderecoPublicar, {
    headers: { ...cabecalhos, 'x-chave-idempotencia': primeiraTentativa.chave },
    data: primeiraTentativa.dados,
  });
  assert.equal(reciboEncerrado.status(), 200);
  assert.equal(
    sql(`select count(*) from cadastro.turno_plantao_versao where turno_id='${turnoId}';`),
    '2',
  );
  const pendenciaParaResolver = sql(`select registro_id from cadastro.turno_plantao_pendencia_versao
    where turno_id='${turnoId}' and versao=1 order by registrado_em,registro_id limit 1;`);
  const resolucaoAdmin = await fetch(`${enderecoPublicar}/pendencias/resolucao`, {
    method: 'POST',
    headers: {
      ...admin,
      'content-type': 'application/json',
      'x-chave-idempotencia': crypto.randomUUID(),
    },
    body: JSON.stringify({
      pendencia_id: pendenciaParaResolver,
      versao_esperada: 1,
      motivo: 'Teste sem permissão.',
    }),
  });
  assert.equal(resolucaoAdmin.status, 403);
  const resolver = pagina.getByRole('group', { name: 'Resolver esta pendência' }).first();
  await resolver
    .getByRole('textbox', { name: 'O que foi feito' })
    .fill('Resolução fictícia após encerrar.');
  await resolver.getByRole('button', { name: 'Registrar a resolução' }).click();
  await expect(pagina.getByText('Pendência resolvida', { exact: true })).toBeVisible();
  await expect(pagina.getByRole('textbox', { name: 'Medicação', exact: true })).toHaveValue(
    sentinelas.Medicação,
  );
  assert.equal(sql(`select situacao from cadastro.turno where id='${turnoId}';`), 'encerrado');
  assert.equal(
    Number(sql(`select versao from cadastro.turno where id='${turnoId}';`)),
    versaoAntesDaFicha + 3,
  );
  console.log(
    'DIARIO_AT_CONECTADO_OK: abertura sem escala, duas abas, publicação reconciliada, encerramento, ficha histórica e outro caso negado.',
  );
} finally {
  await browser.close();
}
