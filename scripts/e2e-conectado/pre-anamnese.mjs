import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as esperar } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { abrirAnamnese } from '../../netlify/functions/_shared/anamnese-nativa.ts';
import {
  caminhoPreAnamneseCm,
  caminhoPreAnamnesePublica,
  destinoIncorporacaoPreAnamnese,
  rotulosPreAnamnese,
  secaoRelatoFamiliar,
  secaoRelatoPaciente,
} from '../../packages/contracts/src/pre-anamnese.ts';
import { chaveRoteiroAnamnese } from '../../packages/contracts/src/roteiro-anamnese.ts';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';
import { provarAnamneseOrientada } from './anamnese-orientada.mjs';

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
const orientada146 = process.env.FFCM_PROVA_ANAMNESE_ORIENTADA === '1';
if (orientada146) {
  assert.match(process.env.TMPDIR ?? '', /\/rodar\.[^/]+$/);
  assert.equal(
    process.env.FFCM_PILHA_DIR,
    `${process.env.TMPDIR}/pilha`,
    'use um slot descartável',
  );
}
const referenciasRotina = ['Organização', 'Autonomia', 'Suporte necessário'];
const rotinaFamiliar146 = '[TESTE] A família descreve a manhã acompanhada.';
const rotinaPaciente146 = '[TESTE] O paciente descreve o deslocamento diário.';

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

function configurarRoteiro(linhas) {
  const tabela = 'identidade.configuracao_sistema';
  const filtro = `chave='${chaveRoteiroAnamnese}'`;
  const colunas = 'chave, tipo, exposicao';
  const metadados = { chave: chaveRoteiroAnamnese, tipo: 'lista', exposicao: 'servidor' };
  const consultar = (comando) =>
    JSON.parse(
      sql(`with roteiro as (${comando})
      select coalesce(jsonb_agg(to_jsonb(roteiro)), '[]'::jsonb) from roteiro;`),
    );
  const existentes = consultar(`select ${colunas} from ${tabela} where ${filtro}`);
  assert.ok(
    existentes.length === 0 || isDeepStrictEqual(existentes, [metadados]),
    `roteiro fictício: metadados inesperados antes da escrita (${existentes.length} linhas)`,
  );

  const valor = `'${JSON.stringify(linhas).replaceAll("'", "''")}'::jsonb`;
  const retorno = `returning ${colunas}, valor`;
  const gravadas = consultar(
    existentes.length === 0
      ? `insert into ${tabela} (id, chave, valor, tipo, rotulo, exposicao)
         values (gen_random_uuid(), '${chaveRoteiroAnamnese}', ${valor}, 'lista', 'Roteiro fictício', 'servidor')
         on conflict (chave) do nothing ${retorno}`
      : `update ${tabela} set valor=${valor}
         where ${filtro} and tipo='lista' and exposicao='servidor' ${retorno}`,
  );
  const conferirLinha = (registros, etapa) => {
    assert.equal(registros.length, 1, `roteiro fictício: quantidade de linhas (${etapa})`);
    assert.ok(
      isDeepStrictEqual(registros[0], { ...metadados, valor: linhas }),
      `roteiro fictício: metadados ou conteúdo divergente (${etapa})`,
    );
  };
  conferirLinha(gravadas, 'retorno da escrita');
  // Cada chamada a sql abre uma conexão neste slot. Esta leitura já vê o commit da escrita.
  const confirmadas = consultar(`select ${colunas}, valor from ${tabela} where ${filtro}`);
  conferirLinha(confirmadas, 'leitura após o commit');
}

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
const cifrarNome = (registro_id, texto) =>
  cifra.cifrar(texto, { tabela: 'cadastro.paciente', registro_id, campo: 'nome', formato: 1 });
const [nome, outroNome] = await Promise.all([
  cifrarNome(caso, 'Lara Exemplo'),
  cifrarNome(outro, 'Rosa Fictícia'),
]);
const nascimento = (data) =>
  cifra.cifrar(data, {
    tabela: 'cadastro.paciente',
    registro_id: caso,
    campo: 'data_nascimento',
    formato: 1,
  });
async function definirNascimento(data) {
  const registro = data ? `'${JSON.stringify(await nascimento(data))}'` : 'null';
  sql(`begin;
    set local session_replication_role=replica;
    update cadastro.paciente set data_nascimento_cifrada=${registro} where id='${caso}';
    commit;`);
}
const acessoCm = crypto.randomUUID();
const aadCm = { tabela: 'identidade.acesso_gerenciado', registro_id: acessoCm, formato: 1 };
const [nomeCm, emailCm] = await Promise.all([
  cifra.cifrar('CM Exemplo', { ...aadCm, campo: 'nome' }),
  cifra.cifrar('pessoa-ficticia-2@example.test', { ...aadCm, campo: 'email' }),
]);
const idAnamnese = '40000000-0000-4000-8000-000000000131';
const registroProfissional = 'A equipe já acompanha a transição para a rotina em casa.';
const tratamentoProfissional = 'A equipe registrou acompanhamento de fisioterapia.';
const vinculosProfissionais = 'A tia participa de parte dos encontros.';
const vinculosSemCorrespondencia = 'Este campo trata da equipe contratada.';
const respostaProfissional = (campo, valor) => ({
  campo,
  valor,
  estado: 'informado',
  fonte: 'Entrevista inicial da equipe',
  data: '2026-12-07',
});
const rotinaOrientada = {
  ...respostaProfissional('Rotina', 'Com apoio'),
  pergunta: { versao: 1, tipo: 'unica', opcoes: ['Com apoio', 'Sem apoio'] },
  escolhas: [0],
};
const secoesOrientadas = [
  {
    id: 'Funcionalidade',
    camposEsperados: referenciasRotina,
    respostas: referenciasRotina.map((rotulo) => respostaProfissional(rotulo, `[TESTE] ${rotulo}`)),
  },
  ...[secaoRelatoFamiliar, secaoRelatoPaciente].map((id) => ({
    id,
    camposEsperados: ['Rotina'],
    respostas: [rotinaOrientada],
  })),
];
const anamneseInicial = await cifra.cifrar(
  JSON.stringify([
    ...(orientada146 ? secoesOrientadas : []),
    // A mesma palavra em outra seção não deve aparecer como vínculo familiar.
    {
      id: 'Organização do atendimento',
      camposEsperados: ['Vínculos'],
      respostas: [respostaProfissional('Vínculos', vinculosSemCorrespondencia)],
    },
    {
      id: 'Motivo e expectativa',
      camposEsperados: ['O que trouxe a família'],
      respostas: [respostaProfissional('O que trouxe a família', registroProfissional)],
    },
    {
      id: 'História clínica',
      camposEsperados: ['Tratamentos'],
      respostas: [respostaProfissional('Tratamentos', tratamentoProfissional)],
    },
    {
      id: 'Família e ambiente',
      camposEsperados: ['Vínculos'],
      respostas: [respostaProfissional('Vínculos', vinculosProfissionais)],
    },
  ]),
  {
    tabela: 'cadastro.anamnese_versao',
    paciente_id: caso,
    registro_id: idAnamnese,
    campo: 'conteudo',
    formato: 1,
    versao: 1,
  },
);
sql(`
  begin;
  set local session_replication_role = replica;
  update cadastro.paciente set nome_cifrado='${JSON.stringify(nome)}' where id='${caso}';
  update cadastro.paciente set nome_cifrado='${JSON.stringify(outroNome)}' where id='${outro}';
  -- Conta profissional ativa, sem vínculo com este caso, para a recusa do passo P16.
  update identidade.sessao set encerrada_em=null where session_id='${sessao(4)}';
  insert into identidade.acesso_gerenciado
    (operacao_id,usuario_id,concessao_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,subject_google,
     funcao,metodo,estado,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
    values ('${acessoCm}','${pessoa(cm)}','30000000-0000-4000-8000-000000000002',
      '${JSON.stringify(nomeCm)}','${JSON.stringify(emailCm)}','{}',identidade.email_auth_hmac_nativo('${pessoa(cm)}'),
      'google-${pessoa(cm)}','case_manager','google_workspace','ativo','${pessoa(1)}',
      'pa-local-${acessoCm}',repeat('a',43));
  set local session_replication_role = origin;
  insert into cadastro.anamnese_versao(id,paciente_id,versao,conteudo_cifrado,criado_por_usuario_id)
    values('${idAnamnese}','${caso}',1,'${JSON.stringify(anamneseInicial)}','${pessoa(cm)}');
  with ev as (
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values(gen_random_uuid(),'${pessoa(cm)}','fixture','acompanhamento_caso','${caso}','permitido',gen_random_uuid())
    returning id
  )
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
    select gen_random_uuid(),'${caso}',1,'ativo','${pessoa(cm)}',id,'${pessoa(cm)}' from ev;
  insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
    values(gen_random_uuid(),'ffcm.anamnese.ativa','true','booleano','Prova da Anamnese','servidor'),
      (gen_random_uuid(),'ffcm.anamnese.historico_ativo','true','booleano','Prova do histórico','servidor')
    on conflict(chave) do update set valor='true';
  commit;
`);

// A extensão percorre quatro aberturas e as janelas de cache. A sessão é só da fixture local.
const sessaoDaProva = {
  fluxo,
  ...(orientada146 ? { exp: Math.floor(Date.now() / 1000) + 30 * 60 } : {}),
};
const contaCm = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, cm, sessaoDaProva);
const contaAdm = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, 1, sessaoDaProva);
const rotaCm = (id) => caminhoPreAnamneseCm.replace(':paciente_id', id);
const rotaAnamnese = `${origem}/api/pacientes/${caso}/anamnese`;
const headersDaConta = (conta, n) => ({
  Cookie: conta.cabecalhoCookie,
  'X-Sessao': sessao(n),
  'X-Fluxo': fluxo,
});
const sessaoCm = headersDaConta(contaCm, cm);
const requisitar = (caminho, entrada, conta = contaCm, n = cm) =>
  fetch(`${origem}${caminho}`, {
    method: entrada ? 'PATCH' : 'GET',
    headers: {
      ...headersDaConta(conta, n),
      ...(entrada
        ? {
            Origin: origem,
            'Content-Type': 'application/json',
            'X-Chave-Idempotencia': crypto.randomUUID(),
          }
        : {}),
    },
    ...(entrada ? { body: JSON.stringify(entrada) } : {}),
    signal: AbortSignal.timeout(20_000),
  });
const consultarAnamnese = (sufixo = '') =>
  fetch(`${rotaAnamnese}${sufixo}`, { headers: sessaoCm, signal: AbortSignal.timeout(5000) });
const editarAnamnese = (versao_esperada, secoes, chave = crypto.randomUUID()) =>
  fetch(rotaAnamnese, {
    method: 'PATCH',
    headers: {
      ...sessaoCm,
      Origin: origem,
      'Content-Type': 'application/json',
      'X-Chave-Idempotencia': chave,
    },
    body: JSON.stringify({ versao_esperada, secoes }),
    signal: AbortSignal.timeout(20_000),
  });
const campoFamiliar = (anamnese, campo) =>
  anamnese.secoes
    .find((secao) => secao.id === secaoRelatoFamiliar)
    ?.respostas.find((resposta) => resposta.campo === rotulosPreAnamnese[campo]);

async function aguardarAnamnese(status) {
  // O catálogo de configuração é compartilhado entre as rotas, com janela de 30 s por isolate.
  await expect
    .poll(
      async () => {
        const resposta = await consultarAnamnese();
        await resposta.body?.cancel();
        return resposta.status;
      },
      { timeout: 36_000, intervals: [1000, 2000, 4000] },
    )
    .toBe(status);
}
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
      ...(acao === 'revisar' ? { 'X-Chave-Idempotencia': crypto.randomUUID() } : {}),
    },
  );
async function sucesso(resposta, rotulo) {
  const json = await resposta.json();
  assert.equal(resposta.status, 200, `${rotulo}: ${json.erro?.codigo ?? resposta.status}`);
  return json.dados;
}
const corpoFormulario = (token, motivo = 'Apoio para a adaptação em casa.') => ({
  acao: 'enviar',
  token,
  relato: {
    informante: { nome: 'Marta Exemplo', vinculo: 'familiar' },
    respostas: { identificacao: 'Lara Exemplo', motivo },
  },
});

async function negarLeituraConcorrente(id, alteracao) {
  const gravador = spawn(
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
    { stdio: ['pipe', 'pipe', 'inherit'] },
  );
  const fim = once(gravador, 'close');
  const linhas = createInterface({ input: gravador.stdout });
  gravador.stdin.write(`begin; ${alteracao}\nselect pg_backend_pid();\n`);
  try {
    const linha = await Promise.race([
      once(linhas, 'line').then(([valor]) => valor),
      fim.then(() => null),
      esperar(5000, null, { ref: false }),
    ]);
    assert.match(linha ?? '', /^\d+$/, 'transação de revogação pronta');
    const leitura = agir('ler', { id });
    try {
      let esperou = false;
      for (let tentativa = 0; tentativa < 30; tentativa++) {
        if (
          sql(
            `select exists(select 1 from pg_stat_activity where ${linha} = any(pg_blocking_pids(pid)))`,
          ) === 't'
        ) {
          esperou = true;
          break;
        }
        await esperar(50);
      }
      assert.equal(esperou, true, 'a leitura aguarda a transação que revoga a permissão');
      gravador.stdin.end('commit;\n');
      assert.equal((await fim)[0], 0);
      const resposta = await leitura;
      assert.equal(resposta.status, 403);
      const json = await resposta.json();
      assert.equal(json.erro.codigo, 'sem_permissao');
      assert.equal(json.dados, undefined);
    } finally {
      if (!gravador.stdin.destroyed && !gravador.stdin.writableEnded)
        gravador.stdin.end('rollback;\n');
      await leitura.catch(() => undefined);
    }
  } finally {
    linhas.close();
    if (!gravador.stdin.destroyed && !gravador.stdin.writableEnded)
      gravador.stdin.end('rollback;\n');
    await fim;
  }
}

const descartado = await sucesso(await agir('emitir'), 'emissão para revogação');
assert.equal((await agir('revogar', { id: descartado.id })).status, 200);
const revogado = await post(caminhoPreAnamnesePublica, {
  acao: 'validar',
  token: descartado.token,
});
assert.equal(revogado.status, 404);
assert.equal((await agir('listar', {}, outro)).status, 403);
await sucesso(
  await agir('listar', {}, caso, contaAdm, 1),
  'Administradora ativa lista sem vínculo',
);
assert.equal((await post(rotaCm(caso), { acao: 'listar' })).status, 401);

const navegador = await chromium.launch();
async function contexto(width, conta, n = cm) {
  const resultado = await navegador.newContext({
    locale: 'pt-BR',
    viewport: { width, height: width === 390 ? 844 : 1000 },
    serviceWorkers: 'block',
    ...(orientada146 && width === 390 ? { hasTouch: true } : {}),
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
      { fluxo, sid: sessao(n) },
    );
  }
  return resultado;
}
async function abrirRelatos(pagina) {
  const painel = pagina.locator('details').filter({
    has: pagina.locator('summary').filter({ hasText: /^Pré-anamnese ·/ }),
  });
  await painel.locator('summary').click();
  await expect(painel).toHaveAttribute('open', '');
  return painel;
}

try {
  const telaCm = await contexto(1440, contaCm);
  const anamnese = await telaCm.newPage();
  await anamnese.goto(`${origem}/#paciente/${caso}/anamnese`);
  const painel = await abrirRelatos(anamnese);
  const gerarLinkFamiliar = painel.getByRole('button', {
    name: 'Gerar link para a família',
    exact: true,
  });
  await expect(gerarLinkFamiliar).toBeVisible({ timeout: 15_000 });
  await gerarLinkFamiliar.click();
  const endereco = await painel
    .getByRole('textbox', { name: 'Link para compartilhar com a família' })
    .inputValue({ timeout: 12_000 });
  const token = new URL(endereco).hash.slice(1);
  assert.match(token, /^[0-9a-f]{64}$/);
  const validacao = await post(caminhoPreAnamnesePublica, { acao: 'validar', token });
  assert.equal(validacao.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await sucesso(validacao, 'validação pública'), { disponivel: true });
  const adultoComLinkFamiliar = corpoFormulario(token);
  adultoComLinkFamiliar.relato.informante.vinculo = 'paciente';
  assert.equal((await post(caminhoPreAnamnesePublica, adultoComLinkFamiliar)).status, 422);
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
    await expect(formulario.getByText(tratamentoProfissional)).toHaveCount(0);
    await expect(formulario.getByText(vinculosProfissionais)).toHaveCount(0);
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
      for (let passo = 0; passo < 9; passo++) {
        if (passo === 4 && orientada146)
          await formulario.getByRole('textbox').fill(rotinaFamiliar146);
        if (passo === 5) await formulario.getByRole('textbox').fill('Faz fisioterapia.');
        if (passo === 6) await formulario.getByRole('textbox').fill('A avó participa do cuidado.');
        await continuar.click();
      }
      await expect(
        formulario.getByRole('heading', { name: 'Confira suas respostas' }),
      ).toBeVisible();
      await formulario.getByRole('button', { name: 'Enviar respostas' }).click();
      await expect(formulario.getByRole('heading', { name: 'Respostas enviadas' })).toBeVisible({
        timeout: 15_000,
      });
      await formulario.reload();
      await expect(formulario.getByText(/^Este link não está disponível/)).toBeVisible();
      const reaberto = await familia.newPage();
      await reaberto.goto(endereco);
      await expect(reaberto.getByText(/^Este link não está disponível/)).toBeVisible();
      await expect(reaberto.getByRole('textbox')).toHaveCount(0);
      await expect(reaberto.getByText('Lara Exemplo')).toHaveCount(0);
      await expect(reaberto.getByText(tratamentoProfissional)).toHaveCount(0);
    }
    await familia.close();
  }
  assert.equal((await post(caminhoPreAnamnesePublica, corpoFormulario(token))).status, 404);
  const [primeiro] = (await sucesso(await agir('listar'), 'lista dos relatos')).links;
  assert.ok(primeiro?.recebido_em);
  const envelopeOriginal = sql(
    `select relato_cifrado from cadastro.pre_anamnese_link where id='${primeiro.id}'`,
  );
  assert.ok(envelopeOriginal);
  await painel.getByRole('button', { name: 'Atualizar relatos' }).click();
  await painel.getByRole('button', { name: /^Relato de/ }).click();
  await expect(painel.getByText('Apoio para a adaptação em casa.')).toHaveCount(0);
  await painel.getByLabel('Resposta para revisar').selectOption('saude');
  await expect(painel.getByText(tratamentoProfissional, { exact: true })).toBeVisible();
  await painel.getByLabel('Resposta para revisar').selectOption('relacoes');
  await expect(painel.getByText(vinculosProfissionais, { exact: true })).toBeVisible();
  await expect(painel.getByText(vinculosSemCorrespondencia, { exact: true })).toHaveCount(0);
  await painel.getByLabel('Resposta para revisar').selectOption('motivo');
  const relatoOriginal = painel
    .getByRole('paragraph')
    .filter({ hasText: 'Apoio para a adaptação em casa.' });
  await expect(relatoOriginal).toBeVisible();
  await expect(painel.getByText(registroProfissional, { exact: true })).toBeVisible();
  await painel.getByLabel('Texto a incorporar').fill('Apoio para organizar a adaptação em casa.');
  await anamnese.screenshot({ path: join(evidencias, 'cm-1440.png') });

  const cmCelular = await contexto(390, contaCm);
  const anamneseCelular = await cmCelular.newPage();
  await anamneseCelular.goto(`${origem}/#paciente/${caso}/anamnese`);
  const painelCelular = await abrirRelatos(anamneseCelular);
  await painelCelular.getByRole('button', { name: /^Relato de/ }).click();
  await painelCelular.getByLabel('Resposta para revisar').selectOption('saude');
  await expect(painelCelular.getByText(tratamentoProfissional, { exact: true })).toBeVisible();
  await anamneseCelular.screenshot({ path: join(evidencias, 'cm-390.png') });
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

  const esperada = { relato_id: primeiro.id, versao: 1 };
  const versaoRevisada = await sucesso(await consultarAnamnese(), 'recarga após revisão');
  assert.equal(versaoRevisada.versao, 3);
  const incorporacao = campoFamiliar(versaoRevisada, 'motivo');
  const identificacao = campoFamiliar(versaoRevisada, 'identificacao');
  assert.deepEqual(incorporacao.origem_pre_anamnese, esperada);
  assert.deepEqual(identificacao.origem_pre_anamnese, esperada);
  assert.equal(campoFamiliar(versaoRevisada, 'saude'), undefined);
  const relatoPreservado = await sucesso(
    await agir('ler', { id: primeiro.id }),
    'original após revisão',
  );
  assert.equal(relatoPreservado.relato.respostas.saude, 'Faz fisioterapia.');
  assert.deepEqual(relatoPreservado.campos_revisados.sort(), ['identificacao', 'motivo']);
  assert.equal(
    sql(`select relato_cifrado from cadastro.pre_anamnese_link where id='${primeiro.id}'`),
    envelopeOriginal,
  );

  // O PATCH pode gravar texto livre, mas só a revisão explícita pode atribuí-lo a um relato.
  const secoesEditadas = structuredClone(versaoRevisada.secoes);
  const motivoEditavel = campoFamiliar({ secoes: secoesEditadas }, 'motivo');
  motivoEditavel.origem_pre_anamnese = { relato_id: descartado.id, versao: 1 };
  campoFamiliar({ secoes: secoesEditadas }, 'identificacao').origem_pre_anamnese = undefined;
  const novoCampo = {
    estado: 'informado',
    fonte: identificacao.fonte,
    data: identificacao.data,
    campo: rotulosPreAnamnese.saude,
    valor: 'Nota fictícia registrada na edição comum.',
  };
  secoesEditadas
    .find((secao) => secao.id === secaoRelatoFamiliar)
    .respostas.push({ ...novoCampo, origem_pre_anamnese: esperada });
  const chave = crypto.randomUUID();
  const preservada = await sucesso(
    await editarAnamnese(versaoRevisada.versao, secoesEditadas, chave),
    'edição sem alteração da resposta incorporada',
  );
  assert.equal(preservada.versao, 4);
  assert.deepEqual(campoFamiliar(preservada, 'motivo'), incorporacao);
  assert.deepEqual(campoFamiliar(preservada, 'identificacao'), identificacao);
  assert.deepEqual(campoFamiliar(preservada, 'saude'), novoCampo);
  assert.deepEqual(
    await sucesso(
      await editarAnamnese(versaoRevisada.versao, secoesEditadas, chave),
      'repetição da edição na versão anterior',
    ),
    preservada,
  );

  const alteracoes = structuredClone(preservada.secoes);
  const substituida = 'Anotação profissional que substitui a incorporação anterior.';
  campoFamiliar({ secoes: alteracoes }, 'motivo').valor = substituida;
  const alterada = await sucesso(
    await editarAnamnese(preservada.versao, alteracoes),
    'resposta incorporada alterada com origem antiga no corpo',
  );
  assert.equal(alterada.versao, 5);
  assert.equal(campoFamiliar(alterada, 'motivo').valor, substituida);
  assert.equal(campoFamiliar(alterada, 'motivo').origem_pre_anamnese, undefined);
  assert.deepEqual(campoFamiliar(alterada, 'identificacao'), identificacao);
  const desatualizada = await editarAnamnese(versaoRevisada.versao, secoesEditadas);
  assert.equal(desatualizada.status, 409);
  assert.equal((await desatualizada.json()).erro.codigo, 'conflito_versao');
  assert.deepEqual(await sucesso(await consultarAnamnese(), 'recarga da edição comum'), alterada);
  // A migration 20261219900000 concede o wrapper de histórico a authenticated (a autorização é do corpo).
  // Confira o histórico cifrado sob a fixture, com a mesma validação da leitura clínica.
  assert.equal(
    sql(
      "select has_function_privilege('authenticated','api.historico_anamnese_privada(jsonb)','execute')",
    ),
    't',
  );
  for (const anterior of [preservada, versaoRevisada]) {
    const registro = JSON.parse(
      sql(`select jsonb_build_object('paciente_id',paciente_id,'registro_id',id,
        'versao',versao,'conteudo',conteudo_cifrado) from cadastro.anamnese_versao
        where paciente_id='${caso}' and versao=${anterior.versao}`),
    );
    assert.deepEqual(await abrirAnamnese(caso, registro, cifra), anterior);
  }
  const historicoReal = await sucesso(
    await consultarAnamnese('/historico?antes_versao=5'),
    'CM lê o histórico pelo cursor HTTP',
  );
  assert.equal(historicoReal.versao, preservada.versao);
  assert.deepEqual(historicoReal.secoes, preservada.secoes);
  assert.equal(historicoReal.criado_por_usuario_id, pessoa(cm));

  await anamnese.reload();
  await abrirRelatos(anamnese);
  await painel.getByRole('button', { name: /^Relato de/ }).click();
  await painel.getByLabel('Resposta para revisar').selectOption('motivo');
  await expect(
    painel.getByText('A incorporação deste relato foi substituída na Anamnese.'),
  ).toBeVisible();
  await expect(painel.getByText(substituida, { exact: true })).toHaveCount(0);
  await expect(relatoOriginal).toBeVisible();
  await painel.getByLabel('Resposta para revisar').selectOption('identificacao');
  await expect(painel.getByText('Incorporação deste relato', { exact: true })).toBeVisible();
  await painel.getByLabel('Resposta para revisar').selectOption('saude');
  await expect(painel.getByRole('button', { name: 'Aceitar resposta' })).toBeVisible();

  sql("update identidade.configuracao_sistema set valor='false' where chave='ffcm.anamnese.ativa'");
  await aguardarAnamnese(503);
  await sucesso(await agir('listar'), 'lista de links após propagação do interruptor');
  const cancelar = await sucesso(await agir('emitir'), 'emissão com Anamnese desligada');
  assert.deepEqual(
    await sucesso(
      await post(caminhoPreAnamnesePublica, { acao: 'validar', token: cancelar.token }),
      'link público disponível com Anamnese desligada',
    ),
    { disponivel: true },
  );
  assert.deepEqual(
    await sucesso(await agir('revogar', { id: cancelar.id }), 'revogação com Anamnese desligada'),
    { revogado: true },
  );
  assert.equal(
    (await post(caminhoPreAnamnesePublica, corpoFormulario(cancelar.token))).status,
    404,
  );
  const segundo = await sucesso(await agir('emitir'), 'nova emissão com Anamnese desligada');
  const segundoTexto = 'Apoio para retomar as atividades na escola.';
  const duplicatas = await Promise.all([
    post(caminhoPreAnamnesePublica, corpoFormulario(segundo.token, segundoTexto)),
    post(caminhoPreAnamnesePublica, corpoFormulario(segundo.token, segundoTexto)),
  ]);
  assert.deepEqual(duplicatas.map((item) => item.status).sort(), [200, 404]);
  for (const acao of ['ler', 'revisar']) {
    const bloqueada = await agir(
      acao,
      acao === 'ler'
        ? { id: primeiro.id }
        : {
            id: segundo.id,
            campo: 'motivo',
            versao_esperada: alterada.versao,
          },
    );
    const json = await bloqueada.json();
    assert.equal(bloqueada.status, 503, acao);
    assert.equal(json.erro.codigo, 'servico_indisponivel', acao);
    assert.equal(json.dados, undefined, acao);
  }
  assert.equal(
    sql(`select count(*) from cadastro.anamnese_versao where paciente_id='${caso}'`),
    String(alterada.versao),
  );
  sql("update identidade.configuracao_sistema set valor='true' where chave='ffcm.anamnese.ativa'");
  await aguardarAnamnese(200);
  await painel.getByRole('button', { name: 'Atualizar relatos' }).click();
  const relatosRecebidos = painel.getByRole('button', { name: /^Relato de/ });
  await expect(relatosRecebidos).toHaveCount(2);
  await relatosRecebidos.first().click();
  await painel.getByLabel('Resposta para revisar').selectOption('motivo');
  await expect(painel.getByText(registroProfissional, { exact: true })).toBeVisible();
  await expect(painel.getByRole('paragraph').filter({ hasText: segundoTexto })).toBeVisible();
  await painel.getByRole('button', { name: 'Aceitar resposta' }).click();
  await expect(painel.getByText('Incorporação deste relato', { exact: true })).toBeVisible();
  await expect(painel.getByText(segundoTexto, { exact: true })).toHaveCount(2);
  const revisadaNovamente = await sucesso(await consultarAnamnese(), 'recarga do segundo relato');
  assert.equal(revisadaNovamente.versao, alterada.versao + 1);
  assert.deepEqual(campoFamiliar(revisadaNovamente, 'motivo').origem_pre_anamnese, {
    relato_id: segundo.id,
    versao: 1,
  });
  await relatosRecebidos.last().click();
  await painel.getByLabel('Resposta para revisar').selectOption('motivo');
  await expect(
    painel.getByText('A incorporação deste relato foi substituída na Anamnese.'),
  ).toBeVisible();
  await expect(painel.getByText(segundoTexto, { exact: true })).toHaveCount(0);
  await expect(relatoOriginal).toBeVisible();
  await expect(painel.getByText(registroProfissional, { exact: true })).toBeVisible();

  await definirNascimento(null);
  assert.equal((await agir('emitir_paciente', { autorizar: true })).status, 422);
  await definirNascimento('2014-04-12');
  assert.equal((await agir('emitir_paciente', { autorizar: true })).status, 422);
  const dataAdulto = '1990-04-12';
  await definirNascimento(dataAdulto);
  assert.equal((await agir('emitir_paciente')).status, 422);
  assert.equal((await agir('emitir_paciente', { autorizar: true }, outro)).status, 403);
  const emissaoAdm = await sucesso(
    await agir('emitir_paciente', { autorizar: true }, caso, contaAdm, 1),
    'Administradora ativa emite para paciente adulto sem vínculo',
  );
  await sucesso(
    await agir('revogar', { id: emissaoAdm.id }, caso, contaAdm, 1),
    'Administradora revoga',
  );

  const guia = await telaCm.newPage();
  await guia.goto(`${origem}/#paciente/${caso}/cadastro-guiado/consentimentos`);
  await expect(
    guia.getByRole('heading', { name: 'Consentimentos e autorizações', exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await guia.getByRole('button', { name: /^(Pular por agora|Continuar)$/ }).click();
  await expect(guia.getByRole('heading', { name: 'Pré-anamnese (opcional)' })).toBeVisible();
  assert.match(new URL(guia.url()).hash, /\/cadastro-guiado\/pre-anamnese$/);
  const gestaoGuiada = guia.getByRole('region', { name: 'Pré-anamnese', exact: true });
  await expect(gestaoGuiada.getByText('Há relatos recebidos.', { exact: false })).toBeVisible();
  await expect(gestaoGuiada.getByRole('button', { name: /^Relato/ })).toHaveCount(0);
  await gestaoGuiada.getByRole('button', { name: 'Gerar link para paciente adulto' }).click();
  await expect(gestaoGuiada.getByText(/Confirme que autoriza o paciente adulto/)).toBeVisible();
  await gestaoGuiada.getByRole('button', { name: 'Autorizar e gerar link' }).click();
  const enderecoAdulto = await gestaoGuiada
    .getByRole('textbox', { name: 'Link para entregar diretamente ao paciente' })
    .inputValue({ timeout: 15_000 });
  const tokenAdulto = new URL(enderecoAdulto).hash.slice(1);
  assert.match(tokenAdulto, /^[0-9a-f]{64}$/);
  assert.deepEqual(
    await sucesso(
      await post(caminhoPreAnamnesePublica, { acao: 'validar', token: tokenAdulto }),
      'disponibilidade para o adulto sem dados do caso',
    ),
    { disponivel: true, destinatario: 'paciente' },
  );
  assert.equal((await post(caminhoPreAnamnesePublica, corpoFormulario(tokenAdulto))).status, 422);
  const [adulto] = (await sucesso(await agir('listar'), 'lista após emissão adulta')).links;
  assert.equal(adulto.destinatario, 'paciente');
  assert.equal(
    sql(`select count(*) from auditoria.evento where objeto_id='${adulto.id}' and paciente_id='${caso}'
      and ator_usuario_id='${pessoa(cm)}' and acao='pre_anamnese.emitir_paciente' and resultado='permitido'`),
    '1',
  );

  const navegadorPaciente = await contexto(390);
  const formularioPaciente = await navegadorPaciente.newPage();
  await formularioPaciente.goto(enderecoAdulto);
  await expect(formularioPaciente.getByText(/sobre seu próprio acompanhamento/)).toBeVisible();
  await expect(formularioPaciente.getByRole('combobox')).toHaveCount(0);
  await expect(formularioPaciente.getByText(dataAdulto)).toHaveCount(0);
  await expect(formularioPaciente.getByText('Lara Exemplo')).toHaveCount(0);
  assert.equal(new URL(formularioPaciente.url()).hash, '');
  await formularioPaciente.getByLabel('Seu nome').fill('Lara Exemplo');
  const avancarPaciente = formularioPaciente.getByRole('button', {
    name: 'Continuar',
    exact: true,
  });
  await avancarPaciente.click();
  await expect(formularioPaciente.getByLabel('Como você prefere ser chamado?')).toBeVisible();
  await formularioPaciente.getByRole('textbox').fill('Lara');
  await avancarPaciente.click();
  const motivoPaciente = 'Quero conversar sobre minha rotina de trabalho.';
  await formularioPaciente.getByRole('textbox').fill(motivoPaciente);
  await formularioPaciente.screenshot({ path: join(evidencias, 'paciente-390.png') });
  for (let passo = 0; passo < 9; passo++) {
    if (passo === 4 && orientada146)
      await formularioPaciente.getByRole('textbox').fill(rotinaPaciente146);
    await avancarPaciente.click();
  }
  await formularioPaciente.getByRole('button', { name: 'Enviar respostas' }).click();
  await expect(
    formularioPaciente.getByRole('heading', { name: 'Respostas enviadas' }),
  ).toBeVisible();
  await navegadorPaciente.close();
  const corpoAdulto = corpoFormulario(tokenAdulto, motivoPaciente);
  corpoAdulto.relato.informante.vinculo = 'paciente';
  assert.equal((await post(caminhoPreAnamnesePublica, corpoAdulto)).status, 404);
  assert.equal(
    (await sucesso(await consultarAnamnese(), 'envio adulto sem incorporação')).versao,
    revisadaNovamente.versao,
  );

  await guia.getByRole('button', { name: 'Continuar para Anamnese' }).click();
  await expect(
    guia.getByRole('heading', { name: 'Anamnese — Contexto e história clínica', exact: true }),
  ).toBeVisible();
  const revisaoGuiada = guia.getByRole('region', { name: 'Pré-anamnese', exact: true });
  await revisaoGuiada.getByRole('button', { name: /^Relato do paciente de/ }).click();
  await revisaoGuiada.getByLabel('Resposta para revisar').selectOption('motivo');
  await expect(revisaoGuiada.getByText(/Fonte Paciente.*Autodeclaração/)).toBeVisible();
  const textoPaciente = revisaoGuiada.getByRole('paragraph').filter({ hasText: motivoPaciente });
  await expect(textoPaciente).toBeVisible();
  await expect(revisaoGuiada.getByText(registroProfissional, { exact: true })).toBeVisible();
  await textoPaciente.scrollIntoViewIfNeeded();
  await guia.screenshot({ path: join(evidencias, 'guia-1440.png') });
  await revisaoGuiada.getByRole('button', { name: 'Aceitar resposta' }).click();
  await expect(revisaoGuiada.getByText('Incorporação deste relato', { exact: true })).toBeVisible();
  const comAdulto = await sucesso(await consultarAnamnese(), 'recarga da revisão adulta pelo CM');
  const respostaDoPaciente = comAdulto.secoes
    .find(({ id }) => id === secaoRelatoPaciente)
    ?.respostas.find(({ campo }) => campo === rotulosPreAnamnese.motivo);
  assert.equal(respostaDoPaciente?.valor, motivoPaciente);
  assert.match(respostaDoPaciente.fonte, /^Paciente .*\(autodeclaração\)/);
  assert.deepEqual(respostaDoPaciente.origem_pre_anamnese, { relato_id: adulto.id, versao: 1 });
  assert.deepEqual(campoFamiliar(comAdulto, 'motivo'), campoFamiliar(revisadaNovamente, 'motivo'));
  const outroProfissional = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, 4, {
    fluxo,
  });
  assert.equal((await agir('listar', {}, caso, outroProfissional, 4)).status, 403);
  let ultimaAnamnese = comAdulto;
  const caminhoProfissional = `/api/pacientes/${caso}/anamnese`;
  const provarRecusas = async (conta, n, paciente, estados = [403]) => {
    const caminho = `/api/pacientes/${paciente}/anamnese`;
    for (const [url, entrada] of [
      [caminho],
      [`${caminho}/historico`],
      [caminho, { versao_esperada: ultimaAnamnese.versao, secoes: ultimaAnamnese.secoes }],
    ]) {
      const resposta = await requisitar(url, entrada, conta, n);
      assert.ok(
        estados.includes(resposta.status),
        `acesso indevido (${n}) em ${url}: ${resposta.status}`,
      );
      assert.equal((await resposta.json()).dados, undefined);
    }
  };
  if (orientada146) {
    const antesDasCopias = ultimaAnamnese;
    for (const [tipo, idRelato, textoRotina, grupo, conta, n] of [
      ['família', primeiro.id, rotinaFamiliar146, secaoRelatoFamiliar, contaCm, cm],
      ['paciente', adulto.id, rotinaPaciente146, secaoRelatoPaciente, contaAdm, 1],
    ]) {
      const original = await sucesso(
        await agir('ler', { id: idRelato }, caso, conta, n),
        `original ${tipo}`,
      );
      assert.equal(original.relato.respostas.rotina, textoRotina);
      for (const largura of [390, 1440]) {
        const t = await contexto(largura, contaCm);
        try {
          const pagina = await t.newPage();
          await pagina.goto(`${origem}/#paciente/${caso}/anamnese`);
          const painel146 = await abrirRelatos(pagina);
          const relatos = painel146.getByRole('button', {
            name: tipo === 'paciente' ? /^Relato do paciente de/ : /^Relato de/,
          });
          // Lista cronológica inversa. A família é o primeiro relato enviado, depois vieram
          // outro relato familiar e o relato do paciente.
          await relatos.last().click();
          await painel146.getByLabel('Resposta para revisar').selectOption('rotina');
          await expect(
            painel146.getByRole('paragraph').filter({ hasText: textoRotina }),
          ).toBeVisible();
          await expect(painel146.getByText('Com apoio', { exact: true })).toBeVisible();
          for (const rotulo of referenciasRotina)
            await expect(painel146.getByText(`[TESTE] ${rotulo}`, { exact: true })).toBeVisible();
          await pagina.screenshot({ path: join(evidencias, `revisao-${tipo}-${largura}.png`) });
        } finally {
          await t.close();
        }
      }
      const revisao = await sucesso(
        await agir(
          'revisar',
          {
            id: idRelato,
            campo: 'rotina',
            versao_esperada: ultimaAnamnese.versao,
          },
          caso,
          conta,
          n,
        ),
        `incorporação ${tipo}`,
      );
      ultimaAnamnese = await sucesso(await consultarAnamnese(), 'recarga da incorporação');
      assert.deepEqual(revisao.anamnese, ultimaAnamnese);
      const secao = ultimaAnamnese.secoes.find(({ id }) => id === grupo);
      assert.deepEqual(
        secao?.respostas.find(({ campo }) => campo === 'Rotina'),
        rotinaOrientada,
      );
      const { vigente } = destinoIncorporacaoPreAnamnese(secao, 'rotina');
      assert.equal(vigente?.valor, textoRotina);
      assert.deepEqual(vigente?.origem_pre_anamnese, { relato_id: idRelato, versao: 1 });
      assert.equal(
        sql(`select criado_por_usuario_id::text from cadastro.anamnese_versao
          where paciente_id='${caso}' and versao=${ultimaAnamnese.versao}`),
        pessoa(n),
      );
      const reaberto = await sucesso(
        await agir('ler', { id: idRelato }, caso, conta, n),
        'original após incorporação',
      );
      assert.deepEqual(reaberto.relato, original.relato);
    }
    const historico = await sucesso(
      await consultarAnamnese(`/historico?antes_versao=${antesDasCopias.versao + 1}`),
      'histórico antes da coexistência',
    );
    assert.deepEqual(historico.secoes, antesDasCopias.secoes);

    assert.equal(
      sql(`select count(*) from cadastro.acesso_paciente
      where paciente_id='${caso}' and usuario_id='${pessoa(1)}' and revogada_em is null`),
      '0',
    );
    const leituraAdm = await sucesso(
      await requisitar(caminhoProfissional, undefined, contaAdm, 1),
      'Administradora lê sem vínculo',
    );
    assert.deepEqual(leituraAdm, ultimaAnamnese);
    const secoesAdm = structuredClone(leituraAdm.secoes);
    const organizacao = secoesAdm
      .find(({ id }) => id === 'Funcionalidade')
      .respostas.find(({ campo }) => campo === 'Organização');
    organizacao.valor = '[TESTE] Organização revisada pela Administradora.';
    ultimaAnamnese = await sucesso(
      await requisitar(
        caminhoProfissional,
        {
          versao_esperada: leituraAdm.versao,
          secoes: secoesAdm,
        },
        contaAdm,
        1,
      ),
      'Administradora edita sem vínculo',
    );
    assert.equal(ultimaAnamnese.versao, leituraAdm.versao + 1);
    assert.deepEqual(ultimaAnamnese.secoes, secoesAdm);
    const historicoAdm = await sucesso(
      await requisitar(`${caminhoProfissional}/historico`, undefined, contaAdm, 1),
      'Administradora lê histórico sem vínculo',
    );
    assert.deepEqual(historicoAdm.secoes, ultimaAnamnese.secoes);
    assert.equal(historicoAdm.criado_por_usuario_id, pessoa(1));
    assert.equal(
      sql(`select count(*) from cadastro.acesso_paciente
      where paciente_id='${caso}' and usuario_id='${pessoa(1)}' and revogada_em is null`),
      '0',
    );
    await provarRecusas(outroProfissional, 4, caso);
    await provarRecusas(contaCm, cm, outro);
    const familiar = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, 8, {
      metodoAuth: 'password',
      fluxo,
    });
    const carteiraFamiliar = await sucesso(
      await requisitar('/api/familiar/pacientes', undefined, familiar, 8),
      'família ativa com vínculo no mesmo caso',
    );
    assert.ok(carteiraFamiliar.itens.some(({ id }) => id === caso));
    await provarRecusas(familiar, 8, caso, [401, 403]);
    // O EXECUTE no wrapper não aceita um transporte sem atestado. O teste direto é
    // só com o JWT fictício comum; as provas SQL conferem os papéis e grants.
    for (const rpc of ['anamnese_privada', 'historico_anamnese_privada']) {
      const direta = await fetch(`${supabaseUrl}/rest/v1/rpc/${rpc}`, {
        method: 'POST',
        headers: {
          apikey: anon,
          Authorization: `Bearer ${contaCm.token}`,
          'Content-Profile': 'api',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_transporte: {} }),
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(direta.status, 403, `transporte não atestado em ${rpc}`);
      assert.equal((await direta.json()).code, '42501');
    }
    // Guardamos a fixture intacta para a etapa de revogação e para os logs de auditoria.
    try {
      sql(`begin;
        set local session_replication_role=replica;
        update public.usuario set ativo=false where id='${pessoa(1)}';
        commit;`);
      await provarRecusas(contaAdm, 1, caso, [401, 403]);
      sql(`begin;
        set local session_replication_role=replica;
        update public.usuario set ativo=true, perfil='profissional' where id='${pessoa(1)}';
        update identidade.concessao_equipe set perfil='profissional' where usuario_id='${pessoa(1)}';
        commit;`);
      const profissionalRebaixada = await sucesso(
        await requisitar('/api/sessao', undefined, contaAdm, 1),
        'sessão segue ativa como profissional após rebaixamento',
      );
      assert.equal(profissionalRebaixada.usuario.perfil, 'profissional');
      await provarRecusas(contaAdm, 1, caso);
    } finally {
      sql(`begin;
        set local session_replication_role=replica;
        update public.usuario set ativo=true, perfil='administrador' where id='${pessoa(1)}';
        update identidade.concessao_equipe set perfil='administrador' where usuario_id='${pessoa(1)}';
        commit;`);
    }
    ultimaAnamnese = await provarAnamneseOrientada({
      origem,
      caso,
      contextoCm: (largura) => contexto(largura, contaCm),
      evidencias,
      requisitar,
      sucesso,
      configurarRoteiro,
    });
  }
  const equipeSemAlcada = await contexto(1440, outroProfissional, 4);
  const guiaSemAlcada = await equipeSemAlcada.newPage();
  await guiaSemAlcada.goto(`${origem}/#paciente/${caso}/cadastro-guiado/pre-anamnese`);
  await expect(
    guiaSemAlcada.getByText('Você não tem acesso a esta seção.', { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    guiaSemAlcada.getByRole('button', { name: 'Gerar link para paciente adulto' }),
  ).toHaveCount(0);
  await equipeSemAlcada.close();
  await telaCm.close();

  const transferirTitularidade = (novo, versao) => `
    do $$ begin perform 1 from cadastro.paciente where id='${caso}' for update; end $$;
    with ev as (
      insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
      values(gen_random_uuid(),'${pessoa(1)}','fixture','acompanhamento_caso','${caso}','permitido',gen_random_uuid())
      returning id
    )
    insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
      select gen_random_uuid(),'${caso}',${versao},'ativo','${pessoa(novo)}',id,'${pessoa(1)}' from ev;
  `;
  await negarLeituraConcorrente(segundo.id, transferirTitularidade(6, 2));
  sql(`begin; ${transferirTitularidade(cm, 3)} commit;`);
  await sucesso(await agir('ler', { id: segundo.id }), 'titularidade restabelecida');
  await negarLeituraConcorrente(
    segundo.id,
    `
    update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
      revogado_por_usuario_id='${pessoa(1)}', motivo_revogacao_cifrado=motivo_concessao_cifrado
      where paciente_id='${caso}' and usuario_id='${pessoa(cm)}' and revogada_em is null;
  `,
  );
  if (orientada146) {
    await provarRecusas(contaCm, cm, caso);
    console.log('ANAMNESE_146_LINK_E_ALCADAS_OK');
  }
  assert.equal(
    sql(
      `select count(*) from cadastro.pre_anamnese_link where paciente_id='${caso}' and recebido_em is not null`,
    ),
    '3',
  );
  assert.equal(
    sql(`select count(*) from cadastro.anamnese_versao where paciente_id='${caso}'`),
    String(ultimaAnamnese.versao),
  );
  assert.equal(
    sql(
      `select count(*) from auditoria.evento where acao='pre_anamnese.enviar' and resultado='permitido'`,
    ),
    '3',
  );
  assert.equal(
    sql(
      `select count(*) from cadastro.pre_anamnese_link where relato_cifrado::text like '%Marta%' or token_digest='${token}'`,
    ),
    '0',
  );
  console.log(
    'PRE_ANAMNESE_CONECTADA_OK: autorização HTTP, F1, P16, paciente adulto, histórico, revogação e capturas 390/1440',
  );
} finally {
  await navegador.close();
}
