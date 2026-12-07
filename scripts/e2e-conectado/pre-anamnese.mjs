import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import {
  caminhoPreAnamneseCm,
  caminhoPreAnamnesePublica,
} from '../../packages/contracts/src/pre-anamnese.ts';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_APP_ORIGIN: origem,
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_PILHA_PROJETO: projeto,
  FFCM_PRE_ANAMNESE_EVIDENCIAS: evidencias,
} = process.env;
assert.ok(origem && supabaseUrl && anon && segredoJwt && projeto && evidencias);
assert.equal(new URL(origem).hostname, 'localhost');
assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1');
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);
mkdirSync(evidencias, { recursive: true });

const caso = '40000000-0000-4000-8000-000000000031';
const outro = '40000000-0000-4000-8000-000000000032';
const cm = 2;
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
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

const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: {
    'fixture-v1': new Uint8Array(
      Buffer.from(
        sql(
          "select decrypted_secret from vault.decrypted_secrets where name='ffcmapp.cifra.fixture-v1'",
        ),
        'base64',
      ),
    ),
  },
  chaveHmac: new Uint8Array(32).fill(42),
});
const nome = await cifra.cifrar('Lara Exemplo', {
  tabela: 'cadastro.paciente',
  registro_id: caso,
  campo: 'nome',
  formato: 1,
});
sql(`
  begin;
  set local session_replication_role = replica;
  update cadastro.paciente set nome_cifrado='${JSON.stringify(nome)}' where id='${caso}';
  set local session_replication_role = origin;
  with ev as (
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values(gen_random_uuid(),'${pessoa(cm)}','fixture','acompanhamento_caso','${caso}','permitido',gen_random_uuid())
    returning id
  )
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
    select gen_random_uuid(),'${caso}',1,'ativo','${pessoa(cm)}',id,'${pessoa(cm)}' from ev;
  insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
    values(gen_random_uuid(),'ffcm.anamnese.ativa','true','booleano','Prova da Anamnese','servidor')
    on conflict(chave) do update set valor='true';
  commit;
`);

const contaCm = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, cm, { fluxo });
const contaAdm = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, 1, { fluxo });
const rotaCm = (id) => caminhoPreAnamneseCm.replace(':paciente_id', id);
const post = (caminho, corpo, headers = {}) =>
  fetch(`${origem}${caminho}`, {
    method: 'POST',
    headers: { Origin: origem, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(20_000),
  });
const agir = (acao, atributos = {}, id = caso, conta = contaCm, n = cm) =>
  post(
    rotaCm(id),
    { acao, ...atributos },
    {
      Cookie: conta.cabecalhoCookie,
      'X-Sessao': sessao(n),
      'X-Fluxo': fluxo,
    },
  );
async function sucesso(resposta, rotulo) {
  const json = await resposta.json();
  assert.equal(resposta.status, 200, `${rotulo}: ${json.erro?.codigo ?? resposta.status}`);
  return json.dados;
}
const corpoFormulario = (token) => ({
  acao: 'enviar',
  token,
  relato: {
    informante: { nome: 'Marta Exemplo', vinculo: 'familiar' },
    respostas: { identificacao: 'Lara Exemplo', motivo: 'Apoio para a adaptação em casa.' },
  },
});

const descartado = await sucesso(await agir('emitir'), 'emissão para revogação');
assert.equal((await agir('revogar', { id: descartado.id })).status, 200);
const revogado = await post(caminhoPreAnamnesePublica, {
  acao: 'validar',
  token: descartado.token,
});
assert.equal(revogado.status, 404);
assert.equal((await agir('listar', {}, outro)).status, 403);
assert.equal((await agir('listar', {}, caso, contaAdm, 1)).status, 403);
assert.equal((await post(rotaCm(caso), { acao: 'listar' })).status, 401);

const navegador = await chromium.launch();
async function contexto(width, conta) {
  const resultado = await navegador.newContext({
    locale: 'pt-BR',
    viewport: { width, height: width === 390 ? 844 : 1000 },
    serviceWorkers: 'block',
  });
  await resultado.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  if (conta) {
    await resultado.addCookies(
      [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
    );
    await resultado.addInitScript(
      ({ fluxo, sid }) => {
        sessionStorage.setItem('modo-acesso', 'google');
        sessionStorage.setItem('fluxo-google', fluxo);
        sessionStorage.setItem('sessao-google', sid);
      },
      { fluxo, sid: sessao(cm) },
    );
  }
  return resultado;
}
try {
  const telaCm = await contexto(1440, contaCm);
  const anamnese = await telaCm.newPage();
  await anamnese.goto(`${origem}/#paciente/${caso}/anamnese`);
  const painel = anamnese.getByRole('region', { name: 'Pré-anamnese', exact: true });
  await expect(painel.getByRole('button', { name: 'Gerar link' })).toBeVisible({ timeout: 15_000 });
  await painel.getByRole('button', { name: 'Gerar link' }).click();
  const endereco = await painel
    .getByRole('textbox', { name: 'Link para compartilhar com a família' })
    .inputValue({ timeout: 12_000 });
  const token = new URL(endereco).hash.slice(1);
  assert.match(token, /^[0-9a-f]{64}$/);
  const validacao = await post(caminhoPreAnamnesePublica, { acao: 'validar', token });
  assert.equal(validacao.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await sucesso(validacao, 'validação pública'), { disponivel: true });
  const cruzado = await post(caminhoPreAnamnesePublica, {
    ...corpoFormulario(token),
    paciente_id: outro,
  });
  assert.equal(cruzado.status, 422);

  for (const width of [1440, 390]) {
    const familia = await contexto(width);
    const formulario = await familia.newPage();
    await formulario.goto(endereco);
    await expect(formulario.getByRole('heading', { name: 'Quem está respondendo?' })).toBeVisible();
    assert.equal(new URL(formulario.url()).hash, '');
    await expect(formulario.getByText('Lara Exemplo')).toHaveCount(0);
    await formulario.getByLabel('Seu nome').fill('Marta Exemplo');
    await formulario.getByLabel('Sua relação com a pessoa atendida').selectOption('familiar');
    const continuar = formulario.getByRole('button', { name: 'Continuar', exact: true });
    await continuar.click();
    await expect(formulario.getByRole('heading', { name: 'Identificação' })).toBeFocused();
    await formulario.getByRole('textbox').fill('Lara Exemplo');
    await continuar.click();
    await expect(formulario.getByRole('heading', { name: 'Motivo da procura' })).toBeVisible();
    await formulario.screenshot({ path: join(evidencias, `familia-${width}.png`) });
    if (width === 390) {
      await formulario.getByRole('textbox').fill('Apoio para a adaptação em casa.');
      for (let passo = 0; passo < 9; passo++) await continuar.click();
      await expect(
        formulario.getByRole('heading', { name: 'Confira suas respostas' }),
      ).toBeVisible();
      await formulario.getByRole('button', { name: 'Enviar respostas' }).click();
      await expect(formulario.getByRole('heading', { name: 'Respostas enviadas' })).toBeVisible({
        timeout: 15_000,
      });
    }
    await familia.close();
  }
  assert.equal((await post(caminhoPreAnamnesePublica, corpoFormulario(token))).status, 404);
  await painel.getByRole('button', { name: 'Atualizar relatos' }).click();
  await painel.getByRole('button', { name: /^Relato de/ }).click();
  await expect(painel.getByText('Apoio para a adaptação em casa.')).toHaveCount(0);
  await painel.getByLabel('Resposta para revisar').selectOption('motivo');
  const relatoOriginal = painel
    .getByRole('paragraph')
    .filter({ hasText: 'Apoio para a adaptação em casa.' });
  await expect(relatoOriginal).toBeVisible();
  await painel.getByLabel('Texto a incorporar').fill('Apoio para organizar a adaptação em casa.');
  await painel.screenshot({ path: join(evidencias, 'cm-1440.png') });

  const cmCelular = await contexto(390, contaCm);
  const anamneseCelular = await cmCelular.newPage();
  await anamneseCelular.goto(`${origem}/#paciente/${caso}/anamnese`);
  const painelCelular = anamneseCelular.getByRole('region', { name: 'Pré-anamnese', exact: true });
  await painelCelular.getByRole('button', { name: /^Relato de/ }).click();
  await painelCelular.getByLabel('Resposta para revisar').selectOption('motivo');
  await painelCelular.screenshot({ path: join(evidencias, 'cm-390.png') });
  await cmCelular.close();

  await painel.getByRole('button', { name: 'Salvar edição na Anamnese' }).click();
  await expect(painel.getByText('Resposta incorporada à Anamnese.')).toBeVisible({
    timeout: 15_000,
  });
  await expect(relatoOriginal).toBeVisible();
  await expect(
    painel.getByText('Apoio para organizar a adaptação em casa.', { exact: true }),
  ).toBeVisible();
  await painel.getByLabel('Resposta para revisar').selectOption('identificacao');
  await painel.getByRole('button', { name: 'Aceitar resposta' }).click();
  await expect(painel.getByRole('option', { name: 'Identificação (incorporada)' })).toHaveCount(1);
  await telaCm.close();

  const segundo = await sucesso(await agir('emitir'), 'nova emissão');
  const duplicatas = await Promise.all([
    post(caminhoPreAnamnesePublica, corpoFormulario(segundo.token)),
    post(caminhoPreAnamnesePublica, corpoFormulario(segundo.token)),
  ]);
  assert.deepEqual(duplicatas.map((item) => item.status).sort(), [200, 404]);
  assert.equal(
    sql(
      `select count(*) from cadastro.pre_anamnese_link where paciente_id='${caso}' and recebido_em is not null`,
    ),
    '2',
  );
  assert.equal(
    sql(`select count(*) from cadastro.anamnese_versao where paciente_id='${caso}'`),
    '2',
  );
  assert.equal(
    sql(
      `select count(*) from auditoria.evento where acao='pre_anamnese.enviar' and resultado='permitido'`,
    ),
    '2',
  );
  assert.equal(
    sql(
      `select count(*) from cadastro.pre_anamnese_link where relato_cifrado::text like '%Marta%' or token_digest='${token}'`,
    ),
    '0',
  );
  console.log(
    'PRE_ANAMNESE_CONECTADA_OK: autorização HTTP, consumo concorrente, revisão e capturas 390/1440',
  );
} finally {
  await navegador.close();
}
