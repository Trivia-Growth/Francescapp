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
const [nome, nomeOutro] = await Promise.all([nomeCifrado(caso), nomeCifrado(outro)]);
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
select gen_random_uuid(),'${caso}','${pessoa(2)}','${pessoa(1)}',${nome}::jsonb;
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(),chave,valor::jsonb,tipo,'Prova fictícia do Diário','servidor' from (values
  ('ffcm.turno.ativo','true','booleano'),
  ('ffcm.turno.duracao_padrao_minutos','"480"','texto'),
  ('ffcm.turno.tolerancia_atraso_minutos','"15"','texto'),
  ('ffcm.turno.tratamento_nao_encerrado','"sinalizar_pendencia"','texto')
) v(chave,valor,tipo)
on conflict (chave) do update set valor=excluded.valor;
insert into cadastro.campo_extra_plano_catalogo(id,escopo,nome,tipo,ordem,de_fabrica,visibilidade)
values ${catalogo.join(',')} on conflict (id) do nothing;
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
const { cookies } = await criarSessaoFicticia(
  {
    supabaseUrl,
    anon: process.env.FFCM_SUPABASE_ANON_KEY,
    segredoJwt: process.env.FFCM_PROVA_JWT_SECRET,
  },
  2,
  { fluxo },
);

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
      console.error(resposta.status(), caminho.replace(/[\da-f-]{36}/gi, ':id'));
  });
  const rota = `${origem}/#paciente/${caso}/meu-turno`;
  await pagina.goto(rota);
  const abrir = pagina.getByRole('button', { name: 'Abrir plantão', exact: true });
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
  await diario.click();
  await expect(pagina.getByText('Aberto sem escala')).toBeVisible();
  assert.equal(sql(`select sem_escala from cadastro.turno where paciente_id='${caso}';`), 't');
  await pagina.getByRole('combobox', { name: 'Seu papel neste plantão', exact: true }).click();
  await pagina.getByRole('option', { name: 'Acompanhante terapêutico', exact: true }).click();
  await pagina.getByRole('combobox', { name: 'Plantão', exact: true }).click();
  await pagina.getByRole('option', { name: 'Diurno', exact: true }).click();
  const sentinelas = {
    Rotina: 'Acordou às oito e se vestiu com ajuda.',
    Alimentação: 'Almoçou bem e bebeu água.',
    Medicação: 'Relatou ter tomado a medicação habitual.',
    Intercorrências: 'Relatou desconforto depois do almoço.',
    Encaminhamentos: 'Comuniquei à coordenação perto do almoço.',
  };
  for (const [rotulo, texto] of Object.entries(sentinelas)) {
    await pagina.getByRole('textbox', { name: rotulo, exact: true }).fill(texto);
  }
  await pagina.getByRole('radio', { name: /tranquilo/i }).check();
  for (const [n, texto] of [
    'Conferir a visita de amanhã.',
    'Checar o horário da atividade.',
  ].entries()) {
    await pagina.getByRole('button', { name: 'Adicionar pendência' }).click();
    await pagina.getByRole('textbox', { name: `Pendência ${n + 1}` }).fill(texto);
  }
  await expect(pagina.getByText('Rascunho salvo.', { exact: true })).toBeVisible();
  await pagina.reload();
  await diario.click();
  await expect(pagina.getByText(/Rascunho não publicado recuperado/)).toBeVisible();
  await expect(pagina.getByRole('textbox', { name: 'Pendência 2' })).toHaveValue(
    'Checar o horário da atividade.',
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
    await pagina.screenshot({
      fullPage: true,
      // A barra fixa da viewport cobriria o meio da imagem de página inteira.
      style: '.casca-barra-movel { visibility: hidden; }',
      path: join(pastaCapturas, `diario-at-${largura}.png`),
    });
  }
  await pagina.getByRole('button', { name: 'Publicar ficha do plantão' }).click();
  await expect(pagina.getByText(/Ficha publicada carregada/)).toBeVisible();
  for (const [rotulo, texto] of Object.entries(sentinelas)) {
    await expect(pagina.getByRole('textbox', { name: rotulo, exact: true })).toHaveValue(texto);
  }
  assert.equal(
    sql(`select count(*) from cadastro.turno_plantao_resposta_versao where paciente_id='${caso}';`),
    '5',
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
  const turnoId = sql(`select id from cadastro.turno where paciente_id='${caso}';`);
  const negada = await contexto.request.get(
    `${origem}/api/pacientes/${outro}/turnos/${turnoId}/ficha-plantao`,
    {
      headers: { 'x-fluxo': fluxo, 'x-sessao': sessao(2) },
    },
  );
  assert.equal(negada.status(), 403);
  console.log(
    'DIARIO_AT_CONECTADO_OK: abertura sem escala, rascunho, recuperação, duas pendências, publicação e outro caso negado.',
  );
} finally {
  await browser.close();
}
