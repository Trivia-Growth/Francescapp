/** Prova de Auth, Edge, PostgREST e PostgreSQL com a fixture plano da pilha local. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium, expect } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const supabaseUrl = 'http://127.0.0.1:55421';
const origem = 'http://localhost:55427';
assert.equal(process.env.FFCM_SUPABASE_URL, supabaseUrl);
assert.equal(process.env.FFCM_PILHA_PROVA_ACOMPANHAMENTO, '1');
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
assert.ok(anon && segredoJwt);
const credenciais = { supabaseUrl, anon, segredoJwt };
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const caso = '40000000-0000-4000-8000-000000000031';
const outro = '40000000-0000-4000-8000-000000000032';
const banco = 'supabase_db_ffcmapp';

const sql = (entrada: string) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      banco,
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
const nascimento = await cifra.cifrar('2018-10-18', {
  tabela: 'cadastro.paciente',
  registro_id: caso,
  campo: 'data_nascimento',
  formato: 1,
});

const nomes = ['Gabriel fictício', 'Marina fictícia'] as const;
const [nomeA, nomeB] = await Promise.all(
  [caso, outro].map((registro_id, indice) =>
    cifra.cifrar(nomes[indice] ?? '', {
      tabela: 'cadastro.paciente',
      registro_id,
      campo: 'nome',
      formato: 1,
    }),
  ),
);

sql(`
begin;
set local session_replication_role = replica;
delete from identidade.acesso_gerenciado where usuario_id = '${pessoa(7)}';
update auth.users set raw_app_meta_data = raw_app_meta_data - 'ffcm_provisionamento_id' where id = '${pessoa(7)}';
update identidade.sessao set metodo = 'familia' where session_id = '${sessao(7)}';
update cadastro.paciente set nome_cifrado=${literal(JSON.stringify(nomeA))},
  data_nascimento_cifrada=${literal(JSON.stringify(nascimento))} where id='${caso}';
update cadastro.paciente set nome_cifrado=${literal(JSON.stringify(nomeB))} where id='${outro}';
set local session_replication_role = origin;
commit;
`);

const [admin, profissional, gerenciada, dedicada] = await Promise.all([
  criarSessaoFicticia(credenciais, 1, { fluxo }),
  criarSessaoFicticia(credenciais, 2, { fluxo }),
  criarSessaoFicticia(credenciais, 6, { fluxo, metodoAuth: 'password' }),
  criarSessaoFicticia(credenciais, 7, { fluxo, metodoAuth: 'password' }),
]);
type Conta = Awaited<ReturnType<typeof criarSessaoFicticia>>;
const ler = (alvo: string) => `/api/familiar/pacientes/${alvo}/acompanhamento`;
const escrever = (alvo: string) => `/api/pacientes/${alvo}/publicacoes-familia`;

async function pedir(n: number, conta: Conta, caminho: string, status: number, corpo?: unknown) {
  const resposta = await fetch(origem + caminho, {
    method: corpo ? 'PUT' : 'GET',
    headers: {
      'x-fluxo': fluxo,
      'x-sessao': sessao(n),
      cookie: conta.cabecalhoCookie,
      ...(corpo ? { 'content-type': 'application/json', origin: origem } : {}),
    },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    redirect: 'error',
  });
  const resultado = await resposta.json();
  assert.equal(
    resposta.status,
    status,
    `${caminho.replace(/[a-f\d-]{36}/gi, ':id')} ${resultado.erro?.codigo ?? ''}`,
  );
  assert.match(resposta.headers.get('cache-control') ?? '', /no-store/);
  if (status !== 200) {
    assert.equal(resultado.dados, undefined);
    return resultado.erro;
  }
  return resultado.dados;
}

await pedir(6, gerenciada, ler(caso), 404);
sql(
  "update identidade.configuracao_sistema set valor='true' where chave='ffcm.portal_familia.ativo';",
);
assert.deepEqual(await pedir(6, gerenciada, ler(caso), 200), {
  paciente_id: caso,
  identidade: null,
  compromissos: [],
  recados: [],
  retorno: null,
});
assert.deepEqual(await pedir(7, dedicada, ler(outro), 200), {
  paciente_id: outro,
  identidade: null,
  compromissos: [],
  recados: [],
  retorno: null,
});

// Cada envio é um comando com versão esperada. O reenvio usa o mesmo comando_id.
const comando = <T extends object>(corpo: T, versao_esperada: number) => ({
  ...corpo,
  comando_id: crypto.randomUUID(),
  versao_esperada,
});
const retrato = process.env.FFCM_FOTO_FIXTURE;
const identidade = {
  id: caso,
  tipo: 'identidade',
  visivel: true,
  dados: {
    foto: retrato ? readFileSync(retrato).toString('base64') : null,
    exibir_idade: true,
    condicao: 'Condição fictícia',
    modalidade: 'Domiciliar',
  },
};
const compromisso = {
  id: crypto.randomUUID(),
  tipo: 'compromisso',
  dados: {
    inicio: new Date(Date.now() + 86_400_000).toISOString(),
    fim: null,
    titulo: 'Visita fictícia',
    profissional: 'Profissional fictício',
  },
};
const recado = {
  id: crypto.randomUUID(),
  tipo: 'recado',
  visivel: true,
  dados: { texto: 'Recado fictício.' },
};
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString('base64');
const foto = identidade.dados.foto ? Buffer.from(identidade.dados.foto, 'base64') : undefined;
// WebP com anexo depois do bloco VP8 (metadado oculto) também é recusado.
const comAnexo = foto
  ? (() => {
      const anexo = Buffer.concat([
        Buffer.from('EXIF'),
        Buffer.from([6, 0, 0, 0]),
        Buffer.from('oculto'),
      ]);
      const total = Buffer.concat([foto, anexo]);
      total.writeUInt32LE(total.length - 8, 4);
      return total.toString('base64');
    })()
  : svg;
for (const invalida of [svg, comAnexo])
  await pedir(
    1,
    admin,
    escrever(caso),
    422,
    comando({ ...identidade, dados: { ...identidade.dados, foto: invalida } }, 0),
  );
assert.deepEqual(await pedir(1, admin, escrever(caso), 200, comando(identidade, 0)), {
  id: caso,
  versao: 1,
});
await pedir(2, profissional, escrever(caso), 403, comando(identidade, 1));
await pedir(2, profissional, escrever(outro), 403, comando(compromisso, 0));
await pedir(2, profissional, escrever(caso), 200, comando(compromisso, 0));
assert.equal((await pedir(6, gerenciada, ler(caso), 200)).compromissos.length, 0);
const publicarCompromisso = comando({ ...compromisso, visivel: true }, 1);
await pedir(2, profissional, escrever(caso), 200, publicarCompromisso);
// Reenvio do mesmo comando: recibo com a mesma versão, sem nova gravação.
assert.deepEqual(await pedir(2, profissional, escrever(caso), 200, publicarCompromisso), {
  id: compromisso.id,
  versao: 2,
});
// O 409 traz a versão vigente para quem tem alçada sobre a publicação.
assert.equal(
  (await pedir(2, profissional, escrever(caso), 409, comando({ ...compromisso, visivel: true }, 1)))
    .versao_atual,
  2,
);
await pedir(1, admin, escrever(outro), 200, comando(recado, 0));
await pedir(6, gerenciada, escrever(caso), 403, comando({ ...recado, id: crypto.randomUUID() }, 0));
await pedir(6, gerenciada, ler(outro), 403);
await pedir(7, dedicada, ler(caso), 403);
await pedir(1, admin, ler(caso), 403);
const publicado = await pedir(6, gerenciada, ler(caso), 200);
assert.deepEqual(
  publicado.compromissos.map(({ id }: { id: string }) => id),
  [compromisso.id],
);
assert.equal(publicado.identidade.foto, identidade.dados.foto);
assert.equal(publicado.identidade.condicao, identidade.dados.condicao);
assert.equal(
  publicado.identidade.idade,
  Number(
    sql(
      "select extract(year from age((now() at time zone 'America/Sao_Paulo')::date, date '2018-10-18'))",
    ),
  ),
);
assert.equal(publicado.nascimento, undefined);
assert.deepEqual(
  (await pedir(7, dedicada, ler(outro), 200)).recados.map(({ texto }: { texto: string }) => texto),
  [recado.dados.texto],
);
assert.equal(
  sql(
    "select string_agg(acao || ':' || versao_objeto, ',' order by instante) from auditoria.evento where tipo_objeto='publicacao_familia' and resultado='permitido'",
  ),
  'api.criar_publicacao_familia:1,api.criar_publicacao_familia:1,api.editar_publicacao_familia:2,api.criar_publicacao_familia:1',
);
assert.equal(
  sql(
    "select count(*) from cadastro.portal_familia_publicacao where conteudo::text like '%Visita fictícia%'",
  ),
  '0',
);

// Prova SC-VIS-032-D: retorno publicado ao relato do próprio familiar, cifrado com o AAD
// do Diário, vence o recado e chega como trecho, com o registro para localizar no histórico.
const relato = crypto.randomUUID();
const versaoRelato = crypto.randomUUID();
const retornoDiario = crypto.randomUUID();
const versaoRetorno = crypto.randomUUID();
const textoRetorno = 'Retorno fictício: seguimos com pausas curtas na leitura.';
const textoRelato = 'Relato fictício: a rotina da tarde ficou mais tranquila.';
const envelopeRelato = await cifra.cifrar(
  JSON.stringify({ dataAcontecimento: '2026-12-03', descricao: textoRelato }),
  {
    tabela: 'cadastro.diario_registro_versao',
    paciente_id: caso,
    diario_registro_id: relato,
    registro_id: versaoRelato,
    versao: 1,
    campo: 'conteudo',
    formato: 1,
  },
);
const envelopeRetorno = await cifra.cifrar(
  JSON.stringify({ data: '2026-12-03', area: 'Rotina', observacoesCompartilhaveis: textoRetorno }),
  {
    tabela: 'cadastro.diario_registro_versao',
    paciente_id: caso,
    diario_registro_id: retornoDiario,
    registro_id: versaoRetorno,
    versao: 1,
    campo: 'conteudo',
    formato: 1,
  },
);
sql(`
begin;
set local session_replication_role = replica;
insert into cadastro.diario_registro(id,paciente_id,tipo,autor_usuario_id) values
  ('${relato}','${caso}','relato_familiar','${pessoa(6)}'),
  ('${retornoDiario}','${caso}','evolucao_profissional','${pessoa(2)}');
insert into cadastro.diario_registro_versao
  (id,diario_registro_id,versao,estado,audiencia,responde_registro_id,conteudo_cifrado,criado_por_usuario_id) values
  ('${versaoRelato}','${relato}',1,'publicado','equipe',null,${literal(JSON.stringify(envelopeRelato))},'${pessoa(6)}'),
  ('${versaoRetorno}','${retornoDiario}',1,'publicado','equipe_e_familia','${relato}',${literal(JSON.stringify(envelopeRetorno))},'${pessoa(2)}');
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
  values(gen_random_uuid(),'ffcm.diario.ativo','true','booleano','Diário da fixture','servidor')
  on conflict(chave) do update set valor='true';
commit;
`);
const comRetorno = await pedir(6, gerenciada, ler(caso), 200);
assert.equal(comRetorno.retorno?.diario_registro_id, retornoDiario);
assert.equal(comRetorno.retorno?.trecho, textoRetorno);

const provarFichaEquipe = process.env.FFCM_PROVAR_FICHA_EQUIPE === '1';
const rotaInterna = (alvo: string, secao: string) => `/api/pacientes/${alvo}/${secao}`;
if (process.env.FFCM_PROVAR_EQUIPE_REDESIGN === '1') {
  const evento = crypto.randomUUID();
  sql(`
    begin;
    update identidade.sessao set encerrada_em=null where session_id='${sessao(4)}';
    insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
      select gen_random_uuid(),paciente_id,'${pessoa(4)}','${pessoa(1)}',motivo_concessao_cifrado
      from cadastro.acesso_paciente where paciente_id='${caso}' and usuario_id='${pessoa(2)}';
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
      values('${evento}','${pessoa(1)}','api.editar_paciente','paciente','${caso}','permitido',gen_random_uuid());
    insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
      values(gen_random_uuid(),'${caso}',1,'ativo','${pessoa(4)}','${evento}','${pessoa(1)}');
    update identidade.configuracao_sistema set valor='true' where chave='ffcm.etapas_caso.ativo';
    commit;
  `);
  const caseManager = await criarSessaoFicticia(credenciais, 4, { fluxo });
  const etapa = (alvo: string) => `/api/casos/${alvo}/etapa`;
  assert.equal((await pedir(4, caseManager, etapa(caso), 200)).pode_alterar, true);
  assert.equal((await pedir(2, profissional, etapa(caso), 200)).pode_alterar, false);
  assert.equal((await pedir(1, admin, etapa(caso), 200)).pode_alterar, true);
  await pedir(4, caseManager, etapa(outro), 403);
  const browser = await chromium.launch();
  try {
    for (const [n, conta] of [
      [1, admin],
      [2, profissional],
      [4, caseManager],
    ] as const) {
      const contexto = await browser.newContext({ serviceWorkers: 'block' });
      try {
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
          { sid: sessao(n), fluxo },
        );
        const pagina = await contexto.newPage();
        await pagina.goto(`${origem}/#paciente/${caso}/visao`);
        await expect(pagina.locator('#ficha-title')).toHaveText(nomes[0]);
        await expect(pagina.getByRole('region', { name: 'Etapa atual' })).toBeVisible();
        const alterar = pagina.getByRole('button', { name: 'Alterar etapa' });
        if (n === 2) await expect(alterar).toHaveCount(0);
        else await expect(alterar).toBeVisible();
      } finally {
        await contexto.close();
      }
    }
  } finally {
    await browser.close();
  }
  console.log(
    'Equipe em Chromium, Auth e Edge locais: Administrador e Case Manager podem editar a etapa; Profissional lê; outro caso do Case Manager é negado.',
  );
}
if (provarFichaEquipe) {
  const semNome = await pedir(1, admin, rotaInterna(caso, 'previa-relatos'), 200);
  assert.deepEqual(semNome[0].autor, { id: pessoa(6), nome: null });
  const nomeAutor = 'Família fictícia';
  const operacaoAutor = sql(
    `select operacao_id from identidade.acesso_gerenciado where usuario_id='${pessoa(6)}'`,
  );
  assert.match(operacaoAutor, /^[a-f\d-]{36}$/i);
  const nomeCifrado = await cifra.cifrar(nomeAutor, {
    tabela: 'identidade.acesso_gerenciado',
    registro_id: operacaoAutor,
    campo: 'nome',
    formato: 1,
  });
  sql(`update identidade.acesso_gerenciado set nome_cifrado=${literal(JSON.stringify(nomeCifrado))}
    where usuario_id='${pessoa(6)}'`);
  for (const [n, conta] of [
    [1, admin],
    [2, profissional],
  ] as const) {
    const fotoInterna = await pedir(n, conta, rotaInterna(caso, 'retrato-equipe'), 200);
    assert.deepEqual(fotoInterna, { foto: identidade.dados.foto });
    const relatos = await pedir(n, conta, rotaInterna(caso, 'previa-relatos'), 200);
    assert.equal(relatos.length, 1);
    assert.equal(relatos[0].trecho, textoRelato);
    assert.equal(relatos[0].diario_registro_id, relato);
    assert.equal(relatos[0].autor.id, pessoa(6));
    assert.equal(relatos[0].autor.nome, nomeAutor);
  }
  for (const secao of ['retrato-equipe', 'previa-relatos']) {
    await pedir(2, profissional, rotaInterna(outro, secao), 403);
    await pedir(6, gerenciada, rotaInterna(caso, secao), 403);
    await pedir(7, dedicada, rotaInterna(outro, secao), 401);
  }
  assert.equal(
    sql(`select count(*) from cadastro.diario_consulta where diario_registro_id='${relato}'`),
    '0',
  );
  console.log(
    'Ficha R5 na Edge e PostgREST reais: retrato, relato, autor, outro caso e família negados, sem marca de consulta.',
  );
}

const direita = await fetch(`${supabaseUrl}/rest/v1/rpc/acompanhamento_familia`, {
  method: 'POST',
  headers: {
    apikey: anon,
    authorization: `Bearer ${gerenciada.token}`,
    'content-profile': 'api',
    'content-type': 'application/json',
  },
  body: JSON.stringify({
    p_paciente_id: caso,
    p_request_id: crypto.randomUUID(),
    p_sessao_id: sessao(6),
  }),
});
assert.equal(direita.status, 200);
const negativaDireta = await direita.json();
assert.deepEqual(negativaDireta, { erro: { codigo: 'sem_permissao' } });
// service_role não executa a RPC nem lê a tabela pela API de dados.
const servico = process.env.FFCM_SUPABASE_SERVICE_ROLE_KEY;
if (servico) {
  const comServico = await fetch(`${supabaseUrl}/rest/v1/rpc/acompanhamento_familia`, {
    method: 'POST',
    headers: {
      apikey: servico,
      authorization: `Bearer ${servico}`,
      'content-profile': 'api',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      p_paciente_id: caso,
      p_request_id: crypto.randomUUID(),
      p_sessao_id: sessao(6),
    }),
  });
  assert.notEqual(comServico.status, 200);
}
assert.equal(
  sql(
    "select has_function_privilege('service_role','api.acompanhamento_familia(uuid,uuid,uuid,jsonb)','execute') or has_table_privilege('service_role','cadastro.portal_familia_publicacao','select')",
  ),
  'f',
);

const rotaTurno = (alvo: string) => `/api/pacientes/${alvo}/ultimo-turno-compartilhado`;
const provarTurno = process.env.FFCM_PROVAR_TURNO_FAMILIA === '1';
if (provarTurno) {
  const turno = crypto.randomUUID();
  const descricao = 'Observação compartilhada fictícia.';
  sql(`
    begin;
    set local session_replication_role=replica;
    insert into cadastro.turno (id,paciente_id,profissional_usuario_id,aberto_em,situacao,parametros) values
      ('${turno}','${caso}','${pessoa(2)}',clock_timestamp(),'aberto','{}');
    set local session_replication_role=origin;
    insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
      values(gen_random_uuid(),'ffcm.turno.ativo','true','booleano','Turno da fixture','servidor')
      on conflict(chave) do update set valor='true';
    commit;
  `);
  assert.equal(await pedir(6, gerenciada, rotaTurno(caso), 200), null);
  assert.equal(await pedir(7, dedicada, rotaTurno(outro), 200), null);
  await pedir(2, profissional, `/api/pacientes/${caso}/turnos/${turno}/registro`, 200, {
    comando_id: crypto.randomUUID(),
    versao_esperada: 0,
    tipo_atividade: 'atendimento',
    descricao,
    compartilhar_com_familia: true,
  });
  await pedir(7, dedicada, rotaTurno(caso), 403);
  await pedir(6, gerenciada, rotaTurno(outro), 403);
  const publicado = await pedir(6, gerenciada, rotaTurno(caso), 200);
  assert.equal(publicado.descricao, descricao);
  await pedir(1, admin, escrever(caso), 200, comando({ ...recado, id: crypto.randomUUID() }, 0));
  // O retorno ao relato da conta gerenciada passa a ser o item mais recente dela.
  sql(`begin; set local session_replication_role=replica;
    update cadastro.diario_registro_versao set criado_em=clock_timestamp() where id='${versaoRetorno}';
    commit;`);
  sql(`begin; set local session_replication_role=replica;
    insert into cadastro.acesso_paciente (id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
      select gen_random_uuid(), '${caso}', '${pessoa(7)}', '${pessoa(1)}', motivo_concessao_cifrado
      from cadastro.acesso_paciente where paciente_id='${caso}' and usuario_id='${pessoa(6)}';
    commit;`);
  assert.deepEqual(await pedir(7, dedicada, rotaTurno(caso), 200), publicado);
  // Mesma publicação nos dois modos; o retorno só chega ao autor do relato.
  const { retorno: semRetorno, ...dedicadaLida } = await pedir(7, dedicada, ler(caso), 200);
  const { retorno: retornoProprio, ...gerenciadaLida } = await pedir(6, gerenciada, ler(caso), 200);
  assert.deepEqual(dedicadaLida, gerenciadaLida);
  assert.equal(semRetorno, null);
  assert.equal(retornoProprio?.trecho, textoRetorno);

  const browser = await chromium.launch();
  try {
    for (const [indice, conta] of [gerenciada, dedicada].entries()) {
      const contexto = await browser.newContext({
        serviceWorkers: 'block',
        viewport: {
          width: indice === 0 ? 1440 : 390,
          height: indice === 0 ? 900 : 844,
        },
      });
      try {
        await contexto.route('**/*', (rota) =>
          new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
        );
        await contexto.addCookies(
          [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
        );
        const modo = indice === 0 ? 'interno' : 'familiar';
        await contexto.addInitScript(
          ({ modo, fluxo, sid }) => {
            sessionStorage.setItem('modo-acesso', modo);
            sessionStorage.setItem(`fluxo-${modo}`, fluxo);
            sessionStorage.setItem(`sessao-${modo}`, sid);
          },
          { modo, fluxo, sid: sessao(indice + 6) },
        );
        const pagina = await contexto.newPage();
        const violacoes: string[] = [];
        pagina.on('console', (mensagem) => {
          if (
            mensagem.type() === 'error' &&
            /Content Security Policy|Trusted Types/.test(mensagem.text())
          )
            violacoes.push(mensagem.text());
        });
        await pagina.goto(`${origem}/#paciente/${caso}/dados`);
        await expect(pagina.locator('#ficha-title')).toHaveText(nomes[0]);
        await expect(
          pagina.getByRole('region', { name: 'Último relatório do cuidado compartilhado' }),
        ).toContainText(descricao);
        await expect(pagina.getByRole('region', { name: 'Próximos compromissos' })).toContainText(
          'Visita fictícia',
        );
        await expect(pagina.locator('[data-portal-foto] img')).toBeVisible();
        await expect(pagina.getByRole('region', { name: 'Mensagens da equipe' })).toContainText(
          indice === 0 ? textoRetorno : recado.dados.texto,
        );
        assert.deepEqual(violacoes, []);
      } finally {
        await contexto.close();
      }
    }
  } finally {
    await browser.close();
  }
  console.log(
    'Chromium, Auth e Edge reais: último turno publicado nos dois modos de família e outro caso recusado.',
  );
}

await pedir(
  2,
  profissional,
  escrever(caso),
  200,
  comando({ id: compromisso.id, tipo: 'retirar' }, 2),
);
assert.equal((await pedir(6, gerenciada, ler(caso), 200)).compromissos.length, 0);
// Retry tardio da publicação depois da retirada: recibo antigo, compromisso continua retirado.
assert.deepEqual(await pedir(2, profissional, escrever(caso), 200, publicarCompromisso), {
  id: compromisso.id,
  versao: 2,
});
assert.equal((await pedir(6, gerenciada, ler(caso), 200)).compromissos.length, 0);
assert.equal(
  sql(
    `select count(*) from auditoria.evento where tipo_objeto='publicacao_familia' and objeto_id='${compromisso.id}' and acao='api.retirar_publicacao_familia' and versao_objeto=3`,
  ),
  '1',
);
sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(),versao=versao+1,
  revogado_por_usuario_id='${pessoa(1)}',motivo_revogacao_cifrado=motivo_concessao_cifrado
  where usuario_id='${pessoa(6)}' and paciente_id='${caso}';`);
await pedir(6, gerenciada, ler(caso), 403);
if (provarTurno) await pedir(6, gerenciada, rotaTurno(caso), 403);
sql(`update identidade.sessao set encerrada_em=clock_timestamp() where session_id='${sessao(7)}';`);
await pedir(7, dedicada, ler(outro), 401);
if (provarTurno) await pedir(7, dedicada, rotaTurno(caso), 401);
if (provarFichaEquipe) {
  sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(), versao=versao+1,
    revogado_por_usuario_id='${pessoa(1)}',motivo_revogacao_cifrado=motivo_concessao_cifrado
    where usuario_id='${pessoa(2)}' and paciente_id='${caso}';`);
  for (const secao of ['retrato-equipe', 'previa-relatos']) {
    await pedir(2, profissional, rotaInterna(caso, secao), 403);
  }
  console.log('Ficha R5: ambas as leituras negadas na mesma sessão após revogar o vínculo.');
}
console.log(
  'Edge e PostgREST locais: legado, leitura dedicada e gerenciada, alçadas, cifra, auditoria, retirada, vínculo e sessão revogados passaram.',
);
