import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { type Browser, chromium, expect, type Page } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

/** Prova J11 na pilha local (Auth, PostgREST, Deno, Vault e stub do provedor). Pessoas da
 * fixture `plano`: U1 Administradora, U2 profissional (CM do P31 nesta prova), U6 família do
 * P31, U7 família só do P32. Dados fictícios. */

const supabaseUrl = process.env.FFCM_SUPABASE_URL;
const porta = process.env.FFCM_SERVIDOR_LOCAL_PORTA;
const projeto = process.env.FFCM_PILHA_PROJETO;
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const portaStub = process.env.FFCM_STUB_PORTA;
const saida = process.env.FFCM_J11_CAPTURAS;
assert.ok(supabaseUrl && porta && projeto && anon && segredoJwt && saida && portaStub);
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);
const origem = `http://localhost:${porta}`;
const ambiente = { supabaseUrl, anon, segredoJwt };
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const nomeCaso = 'Gabriel Fictício';
const apiEquipe = `/api/relatorios-mensais/${caso}`;
const apiFamilia = `/api/relatorios-mensais/${caso}/familia`;
const TEXTO_EQUIPE = 'Conteúdo interno fictício só da equipe';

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
const literal = (valor: string) => `'${valor.replaceAll("'", "''")}'`;
const chave = (referencia: string) =>
  new Uint8Array(
    Buffer.from(
      sql(
        `select decrypted_secret from vault.decrypted_secrets where name = ${literal(referencia)}`,
      ),
      'base64',
    ),
  );
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
  chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
});
const json = async (valor: unknown, aad: Parameters<typeof cifra.cifrar>[1]) =>
  literal(JSON.stringify(await cifra.cifrar(JSON.stringify(valor), aad)));
const nome = async (id: string, valor: string) =>
  literal(
    JSON.stringify(
      await cifra.cifrar(valor, {
        tabela: 'cadastro.paciente',
        registro_id: id,
        campo: 'nome',
        formato: 1,
      }),
    ),
  );

const ids = {
  evoFamilia: '62000000-0000-4000-8000-000000000031',
  evoFamiliaVersao: '63000000-0000-4000-8000-000000000031',
  evoEquipe: '62000000-0000-4000-8000-000000000032',
  evoEquipeVersao: '63000000-0000-4000-8000-000000000032',
  recado: '65000000-0000-4000-8000-000000000031',
  recadoRevisao: '66000000-0000-4000-8000-000000000031',
  objetivo: '60000000-0000-4000-8000-000000000041',
  objetivoVersao: '61000000-0000-4000-8000-000000000041',
  // Publicado no mês corrente: não pode entrar no relatório do mês anterior (produção, 05/12).
  objetivoPosterior: '60000000-0000-4000-8000-000000000042',
  objetivoPosteriorVersao: '61000000-0000-4000-8000-000000000042',
};
const OBJETIVO_POSTERIOR = 'Objetivo fictício publicado depois do mês';
const evolucao = (texto: string) => ({
  data: new Date().toISOString().slice(0, 10),
  area: 'Rotina',
  atividade: texto,
});
const aadDiario = (registro: string, versao: string) =>
  ({
    tabela: 'cadastro.diario_registro_versao',
    paciente_id: caso,
    diario_registro_id: registro,
    registro_id: versao,
    versao: 1,
    campo: 'conteudo',
    formato: 1,
  }) as const;
const conteudoObjetivo = (
  descricao: string,
  objetivo_id: string,
  registro_id: string,
  data: string,
) =>
  json(
    {
      objetivo: {
        descricao,
        area: 'Rotina',
        responsavel: 'Equipe fictícia',
        situacaoInicial: 'Realiza parte da rotina com apoio.',
        observacaoProgresso: 'Já prepara os materiais em dois dias da semana.',
        dataRevisao: '2027-01-09',
        estado: 'em andamento',
      },
      ator_usuario_id: pessoa(2),
      data,
    },
    {
      tabela: 'cadastro.objetivo_cuidado_versao',
      paciente_id: caso,
      objetivo_id,
      registro_id,
      versao: 1,
      campo: 'conteudo',
      formato: 1,
    },
  );
const [nomeA, nomeB, conteudoFamilia, conteudoEquipe, recado, objetivo, objetivoPosterior] =
  await Promise.all([
    nome(caso, nomeCaso),
    nome(outroCaso, 'Marina Fictícia'),
    json(
      evolucao('Caminhou no jardim com apoio e escolheu a música da tarde.'),
      aadDiario(ids.evoFamilia, ids.evoFamiliaVersao),
    ),
    json(evolucao(TEXTO_EQUIPE), aadDiario(ids.evoEquipe, ids.evoEquipeVersao)),
    json(
      { texto: 'Lembrete: a reunião com a família será na próxima semana.' },
      {
        tabela: 'cadastro.portal_familia_publicacao',
        registro_id: ids.recadoRevisao,
        campo: 'conteudo',
        formato: 1,
      },
    ),
    conteudoObjetivo(
      'Ampliar a autonomia na rotina da manhã',
      ids.objetivo,
      ids.objetivoVersao,
      '2026-10-01T12:00:00.000Z',
    ),
    conteudoObjetivo(
      OBJETIVO_POSTERIOR,
      ids.objetivoPosterior,
      ids.objetivoPosteriorVersao,
      new Date().toISOString(),
    ),
  ]);
// Os registros caem no mês anterior: é o mês que o lembrete do início do mês oferece.
const mesAnterior = `(date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '15 days') at time zone 'America/Sao_Paulo'`;

sql(`
begin;
set local session_replication_role = replica;
update cadastro.paciente set nome_cifrado=${nomeA} where id='${caso}';
update cadastro.paciente set nome_cifrado=${nomeB} where id='${outroCaso}';
set local session_replication_role = origin;
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
 values ('45000000-0000-4000-8000-000000000041','${pessoa(1)}','fixture.j11','paciente','${caso}','permitido',gen_random_uuid());
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
 values (gen_random_uuid(),'${caso}',coalesce((select max(versao) from cadastro.acompanhamento_caso where paciente_id='${caso}'),0)+1,
   'ativo','${pessoa(2)}','45000000-0000-4000-8000-000000000041','${pessoa(1)}');
insert into cadastro.diario_registro(id,paciente_id,tipo,autor_usuario_id,criado_em) values
 ('${ids.evoFamilia}','${caso}','evolucao_profissional','${pessoa(2)}',${mesAnterior}),
 ('${ids.evoEquipe}','${caso}','evolucao_profissional','${pessoa(2)}',${mesAnterior});
insert into cadastro.diario_registro_versao(id,diario_registro_id,versao,estado,audiencia,conteudo_cifrado,criado_por_usuario_id) values
 ('${ids.evoFamiliaVersao}','${ids.evoFamilia}',1,'publicado','equipe_e_familia',${conteudoFamilia},'${pessoa(2)}'),
 ('${ids.evoEquipeVersao}','${ids.evoEquipe}',1,'publicado','equipe',${conteudoEquipe},'${pessoa(2)}');
insert into cadastro.portal_familia_publicacao(id,paciente_id,revisao_id,versao,autor_id,tipo,visivel,publicado_em,conteudo)
 values ('${ids.recado}','${caso}','${ids.recadoRevisao}',1,'${pessoa(2)}','recado',true,${mesAnterior},${recado});
insert into cadastro.objetivo_cuidado(id,paciente_id) values ('${ids.objetivo}','${caso}'),
 ('${ids.objetivoPosterior}','${caso}');
insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,conteudo_cifrado,criado_por_usuario_id,visibilidade,criado_em)
 values ('${ids.objetivoVersao}','${ids.objetivo}',1,${objetivo},'${pessoa(2)}','publica',${mesAnterior}),
 ('${ids.objetivoPosteriorVersao}','${ids.objetivoPosterior}',1,${objetivoPosterior},'${pessoa(2)}','publica',now());
insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
 values (gen_random_uuid(),'ffcm.plano.ativo','true','booleano','Plano fictício','servidor')
 on conflict (chave) do update set valor = excluded.valor;
insert into identidade.referencias_integracao_vault (referencia, formato)
 values ('ffcmapp.integracao.openrouter', 'token') on conflict (referencia) do update set ativa = true;
select vault.create_secret('chave-ficticia-local-openrouter', 'ffcmapp.integracao.openrouter', 'fixture local fictícia')
 where not exists (select from vault.secrets where name = 'ffcmapp.integracao.openrouter');
-- A pilha parte do esquema de produção sem as linhas do catálogo: as chaves são garantidas aqui.
insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(), chave, 'true', 'booleano', 'Fixture J11', 'servidor'
from unnest(array['ffcm.pacientes.ativo','ffcm.portal_familia.ativo','ffcm.diario.ativo',
  'ffcm.relatorio_mensal.ativo','ffcm.relatorio_mensal.ia_ativa']) chave
on conflict (chave) do update set valor = 'true';
commit;
`);

async function capturar(pagina: Page, nomeArquivo: string) {
  const fontes = await pagina.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
  });
  assert.match(fontes.join(', '), /Cormorant Garamond/);
  assert.match(fontes.join(', '), /DM Sans/);
  assert.equal(
    await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
    `rolagem horizontal em ${nomeArquivo}`,
  );
  await pagina.screenshot({
    path: join(saida as string, `${nomeArquivo}.png`),
    fullPage: true,
    animations: 'disabled',
  });
}

async function contextoDaPessoa(
  navegador: Browser,
  n: number,
  largura: number,
  modo: 'google' | 'interno',
) {
  const conta = await criarSessaoFicticia(ambiente, n, {
    fluxo,
    ...(modo === 'interno' ? { metodoAuth: 'password' } : {}),
  });
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: largura === 390 ? 844 : 900 },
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
    ({ sid, fluxo, modo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(`fluxo-${modo}`, fluxo);
      sessionStorage.setItem(`sessao-${modo}`, sid);
    },
    { sid: sessao(n), fluxo, modo },
  );
  const erros: string[] = [];
  // O script de início da prova também roda em about:blank, onde o sessionStorage é negado;
  // esse erro é da prova, não da aplicação. Os demais erros de página reprovam.
  contexto.on('page', (pagina) =>
    pagina.on('pageerror', (erro) => {
      if (/sessionStorage.*Access is denied for this document/.test(erro.message)) return;
      erros.push(erro.message);
    }),
  );
  return { contexto, erros, headers: { 'x-sessao': sessao(n), 'x-fluxo': fluxo } };
}

const competencia = sql(
  "select to_char(date_trunc('month', now() at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD')",
);
const navegador = await chromium.launch();
try {
  // HTTP: positivos e negativos de audiência antes da interface.
  const cm = await contextoDaPessoa(navegador, 2, 1440, 'google');
  const admin = await contextoDaPessoa(navegador, 1, 1440, 'google');
  const familia = await contextoDaPessoa(navegador, 6, 390, 'interno');
  const outraFamilia = await contextoDaPessoa(navegador, 7, 390, 'interno');
  const get = (c: typeof cm, caminho: string) =>
    c.contexto.request.get(origem + caminho, { headers: c.headers });
  const lista = await get(cm, apiEquipe);
  assert.equal(lista.status(), 200, await lista.text());
  assert.match(lista.headers()['cache-control'] ?? '', /no-store/);
  assert.equal((await lista.json()).dados.pode_gerar, true);
  assert.equal((await get(cm, `/api/relatorios-mensais/${outroCaso}`)).status(), 403);
  assert.equal((await get(cm, apiFamilia)).status(), 403);
  const adminLista = await get(admin, apiEquipe);
  assert.equal(adminLista.status(), 200, await adminLista.text());
  assert.equal((await adminLista.json()).dados.pode_gerar, false);
  const adminGera = await admin.contexto.request.post(origem + apiEquipe, {
    headers: { ...admin.headers, origin: origem },
    data: { acao: 'gerar', competencia, versao: 0 },
  });
  assert.equal(adminGera.status(), 403, await adminGera.text());
  const semOrigem = await cm.contexto.request.post(origem + apiEquipe, {
    headers: cm.headers,
    data: { acao: 'gerar', competencia, versao: 0 },
  });
  assert.equal(semOrigem.status(), 422);
  const familiaAntes = await get(familia, apiFamilia);
  assert.equal(familiaAntes.status(), 200, await familiaAntes.text());
  assert.deepEqual((await familiaAntes.json()).dados, []);
  assert.equal((await get(familia, apiEquipe)).status(), 403);
  assert.equal((await get(outraFamilia, apiFamilia)).status(), 403);
  const lembretesCm = await get(cm, '/api/relatorios-mensais/lembretes');
  assert.equal(lembretesCm.status(), 200, await lembretesCm.text());
  assert.deepEqual(
    (await lembretesCm.json()).dados.map((l: { paciente_id: string; estado: null }) => [
      l.paciente_id,
      l.estado,
    ]),
    [[caso, null]],
  );
  const lembretesAdmin = await get(admin, '/api/relatorios-mensais/lembretes');
  assert.equal(lembretesAdmin.status(), 200, await lembretesAdmin.text());
  assert.deepEqual((await lembretesAdmin.json()).dados, []);
  assert.equal((await get(familia, '/api/relatorios-mensais/lembretes')).status(), 403);

  // Seu dia e Meus casos do CM, nas duas larguras.
  for (const largura of [390, 1440]) {
    const c = largura === 1440 ? cm : await contextoDaPessoa(navegador, 2, largura, 'google');
    const inicio = await c.contexto.newPage();
    await inicio.goto(`${origem}/#home`);
    const lembrete = inicio.getByRole('region', { name: 'Relatórios do mês' });
    await expect(lembrete.getByText(/pronto para gerar/)).toBeVisible();
    await expect(lembrete.getByText(nomeCaso)).toBeVisible();
    await capturar(inicio, `build-seu-dia-lembrete-${largura}`);
    await inicio.goto(`${origem}/#carteira`);
    await expect(lembrete.getByText(/pronto para gerar/)).toBeVisible();
    await capturar(inicio, `build-meus-casos-lembrete-${largura}`);
    await inicio.close();
  }

  // Equipe (CM) a 1440: um clique no lembrete gera; revisar e publicar na Ficha.
  await fetch(`http://127.0.0.1:${portaStub}/__chamadas`, { method: 'DELETE' });
  const pagina = await cm.contexto.newPage();
  await pagina.goto(`${origem}/#paciente/${caso}/relatorio-mensal`);
  const painel = pagina.getByRole('region', { name: 'Relatório mensal à família' });
  await expect(painel.getByText(/Ainda não há relatório de/)).toBeVisible();
  await capturar(pagina, 'build-equipe-vazio-1440');
  const gravacao = () =>
    pagina.waitForResponse(
      (r) => new URL(r.url()).pathname === apiEquipe && r.request().method() === 'POST',
    );
  await pagina.goto(`${origem}/#home`);
  const [gerado] = await Promise.all([
    gravacao(),
    pagina
      .getByRole('region', { name: 'Relatórios do mês' })
      .getByRole('button', { name: /Gerar o relatório de/ })
      .click(),
  ]);
  assert.equal(gerado.status(), 200, await gerado.text());
  await pagina.waitForURL(`**/#paciente/${caso}/relatorio-mensal`);
  const campo = painel.getByLabel(/Texto do relatório de/);
  await expect(campo).toHaveValue(/Rascunho fictício do relatório do mês/);
  // As notas do modelo para quem revisa nunca chegam ao texto salvo (produção, 05/12).
  expect(await campo.inputValue()).not.toMatch(/Notas para revisão|Nota fictícia|---/);
  await expect(painel.getByText(/escrito por IA a partir de 3 itens publicados/)).toBeVisible();
  await expect(painel.getByRole('button', { name: /Publicar para a família/ })).toHaveCount(0);
  const chamadas = (await (await fetch(`http://127.0.0.1:${portaStub}/__chamadas`)).json()) as {
    caminho: string;
  }[];
  assert.ok(chamadas.some((c) => c.caminho.endsWith('/api/v1/chat/completions')));
  const rascunho = (await (await get(cm, apiEquipe)).json()).dados.relatorios[0];
  assert.equal(rascunho.estado, 'rascunho');
  assert.ok(!rascunho.texto.includes(TEXTO_EQUIPE));
  assert.ok(!/Notas para revisão|Nota fictícia/.test(rascunho.texto));
  // 3 itens do mês anterior; o objetivo publicado neste mês ficou fora.
  assert.equal(rascunho.itens, 3);
  await capturar(pagina, 'build-equipe-rascunho-1440');
  await campo.fill(
    'Em dezembro, Gabriel caminhou no jardim com apoio e escolheu a música da tarde.\n\nA equipe lembra que a reunião com a família será na próxima semana.',
  );
  const [revisado] = await Promise.all([
    gravacao(),
    painel.getByRole('button', { name: 'Marcar como revisado', exact: true }).click(),
  ]);
  assert.equal(revisado.status(), 200, await revisado.text());
  const publicar = painel.getByRole('button', { name: /Publicar para a família/ });
  await expect(publicar).toBeVisible();
  const [publicado] = await Promise.all([gravacao(), publicar.click()]);
  assert.equal(publicado.status(), 200, await publicado.text());
  await expect(painel.getByText('Publicado no Portal', { exact: true })).toBeVisible();
  await capturar(pagina, 'build-equipe-publicado-1440');
  assert.deepEqual(cm.erros, []);

  const cm390 = await contextoDaPessoa(navegador, 2, 390, 'google');
  const pagina390 = await cm390.contexto.newPage();
  await pagina390.goto(`${origem}/#paciente/${caso}/relatorio-mensal`);
  await expect(pagina390.getByText('Publicado no Portal', { exact: true })).toBeVisible();
  await capturar(pagina390, 'build-equipe-publicado-390');

  const adminPagina = await admin.contexto.newPage();
  await adminPagina.goto(`${origem}/#paciente/${caso}/relatorio-mensal`);
  await expect(adminPagina.getByText(/Gabriel caminhou no jardim/)).toBeVisible();
  await expect(adminPagina.getByRole('button', { name: /Gerar|Publicar|revis/ })).toHaveCount(0);
  await capturar(adminPagina, 'build-administradora-leitura-1440');

  // Família: aviso no sino e leitura do publicado, nas duas larguras.
  const depois = (await (await get(familia, apiFamilia)).json()).dados;
  assert.equal(depois.length, 1);
  assert.match(depois[0].texto, /Gabriel caminhou no jardim/);
  assert.equal((await get(outraFamilia, apiFamilia)).status(), 403);
  for (const largura of [390, 1440]) {
    const f = largura === 390 ? familia : await contextoDaPessoa(navegador, 6, largura, 'interno');
    const portal = await f.contexto.newPage();
    await portal.goto(`${origem}/#paciente/${caso}/dados`);
    await portal.getByRole('button', { name: /Avisos 1 não lido/ }).click();
    const sino = portal.getByRole('region', { name: 'Central de avisos' });
    await expect(sino.getByText('O relatório do mês chegou')).toBeVisible();
    await capturar(portal, `build-portal-aviso-${largura}`);
    await sino.getByRole('link', { name: 'Ler relatório' }).click();
    const leitura = portal.getByRole('region', { name: 'Relatório do mês' });
    await expect(leitura.getByText(/Gabriel caminhou no jardim/)).toBeVisible();
    await capturar(portal, `build-familia-relatorio-${largura}`);
    assert.deepEqual(f.erros, []);
  }
} finally {
  await navegador.close();
}
console.log(
  'J11: CM gerou (IA via stub), revisou e publicou; Administradora só leu; família vinculada recebeu aviso e leu; outro caso, outra família e publicação sem origem recusados; 390/1440 px.',
);
