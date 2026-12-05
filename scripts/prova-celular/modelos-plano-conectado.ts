import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const supabaseUrl = process.env.FFCM_SUPABASE_URL;
const porta = process.env.FFCM_SERVIDOR_LOCAL_PORTA;
const projeto = process.env.FFCM_PILHA_PROJETO;
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const saida = process.env.FFCM_B6_CAPTURAS;
assert.ok(supabaseUrl && porta && projeto && anon && segredoJwt && saida);
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);
const origem = `http://localhost:${porta}`;
const ambiente = { supabaseUrl, anon, segredoJwt };
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const nomeCaso = 'Gabriel Fictício';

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
const nomes = await Promise.all(
  (
    [
      [caso, nomeCaso],
      [outroCaso, 'Marina Fictícia'],
    ] as const
  ).map(async ([id, nome]) =>
    literal(
      JSON.stringify(
        await cifra.cifrar(nome, {
          tabela: 'cadastro.paciente',
          registro_id: id,
          campo: 'nome',
          formato: 1,
        }),
      ),
    ),
  ),
);
const objetivoId = '60000000-0000-4000-8000-000000000031';
const registroId = '61000000-0000-4000-8000-000000000031';
const objetivo = literal(
  JSON.stringify(
    await cifra.cifrar(
      JSON.stringify({
        objetivo: {
          descricao: 'Ampliar a autonomia na rotina da manhã',
          area: 'Rotina',
          responsavel: 'Equipe fictícia',
          situacaoInicial: 'Realiza parte da rotina com apoio.',
          observacaoProgresso: 'Já prepara os materiais em dois dias da semana.',
          dataRevisao: '2026-12-09',
          estado: 'em andamento',
        },
        ator_usuario_id: pessoa(2),
        data: '2026-12-01T12:00:00.000Z',
      }),
      {
        tabela: 'cadastro.objetivo_cuidado_versao',
        paciente_id: caso,
        objetivo_id: objetivoId,
        registro_id: registroId,
        versao: 1,
        campo: 'conteudo',
        formato: 1,
      },
    ),
  ),
);
sql(`
begin;
set local session_replication_role = replica;
update cadastro.paciente set nome_cifrado=${nomes[0]} where id='${caso}';
update cadastro.paciente set nome_cifrado=${nomes[1]} where id='${outroCaso}';
-- A fixture base deixa a pessoa 3 sem concessão. Para o cenário de
-- leitura, admitimos a mesma conta fictícia como Profissional deste caso.
insert into public.usuario (id, perfil, ativo) values ('${pessoa(3)}', 'profissional', true);
insert into identidade.concessao_equipe
  (id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
select '30000000-0000-4000-8000-000000000003', email_cifrado,'hmac-ficticio-b6',perfil,metodo,estado,
  '${pessoa(3)}','google-${pessoa(3)}',motivo_cifrado,criada_em,vinculada_em
from identidade.concessao_equipe where usuario_id='${pessoa(2)}';
insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
select '${sessao(3)}','${pessoa(3)}',id,versao,metodo from identidade.concessao_equipe where usuario_id='${pessoa(3)}';
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
select gen_random_uuid(),paciente_id,'${pessoa(3)}','${pessoa(1)}',motivo_concessao_cifrado
from cadastro.acesso_paciente where paciente_id='${caso}' and usuario_id='${pessoa(2)}';
set local session_replication_role = origin;
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
 values ('45000000-0000-4000-8000-000000000031','${pessoa(1)}','fixture.j9','paciente','${caso}','permitido',gen_random_uuid());
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id,criado_em)
 values (gen_random_uuid(),'${caso}',1,'ativo','${pessoa(2)}','45000000-0000-4000-8000-000000000031','${pessoa(1)}',
   ((now() at time zone 'America/Sao_Paulo')::date - 32 + time '12:00') at time zone 'America/Sao_Paulo');
insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
 values (gen_random_uuid(),'ffcm.plano.ativo','true','booleano','Plano fictício','servidor')
 on conflict (chave) do update set valor = excluded.valor;
insert into cadastro.objetivo_cuidado(id,paciente_id) values ('${objetivoId}','${caso}');
insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,conteudo_cifrado,criado_por_usuario_id,visibilidade)
 values ('${registroId}','${objetivoId}',1,${objetivo},'${pessoa(2)}','publica');
-- O dump de esquema da bancada não traz as linhas do catálogo de produção.
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(), chave, 'true'::jsonb, 'booleano', 'Chave da prova B6', 'servidor'
from unnest(array['ffcm.tarefas.ativas','ffcm.tarefas.escrita_ativa','ffcm.tarefas.barreira_ativa']) chave
on conflict (chave) do update set valor = excluded.valor;
update identidade.configuracao_sistema set valor='true' where chave in
  ('ffcm.pacientes.ativo','ffcm.campo_extra_plano.ativo','ffcm.portal_familia.ativo');
commit;
`);

async function capturar(pagina: Page, diretorio: string, nome: string) {
  const fontes = await pagina.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter((fonte) => fonte.status === 'loaded')
      .map((fonte) => fonte.family);
  });
  assert.match(fontes.join(', '), /Cormorant Garamond/);
  assert.match(fontes.join(', '), /DM Sans/);
  assert.equal(
    await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  );
  await pagina.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await pagina.waitForFunction(() => window.scrollY === 0);
  await pagina.screenshot({
    path: join(diretorio, `${nome}.png`),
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
  return { contexto, headers: { 'x-sessao': sessao(n), 'x-fluxo': fluxo } };
}

const caminhoBiblioteca = '/api/modelos-plano';
const caminhoRascunho = `${caminhoBiblioteca}/rascunho/${caso}`;
const caminhoPlano = `${origem}/#paciente/${caso}/plano`;
const nomeModelo = 'Acompanhamento de idoso com demência';
const objetivosCaso = () =>
  Number(sql(`select count(*) from cadastro.objetivo_cuidado where paciente_id='${caso}'`));
const tarefasCaso = () =>
  Number(sql(`select count(*) from cadastro.tarefa_cuidado where paciente_id='${caso}'`));
async function perderRespostaDaCriacao(pagina: Page, caminho: string) {
  const filtro = (url: URL) => url.pathname === caminho;
  let interceptouCriacao = false;
  const interceptar: Parameters<Page['route']>[1] = async (rota) => {
    if (interceptouCriacao || rota.request().method() !== 'POST') {
      await rota.continue();
      return;
    }
    // Remover a rota durante o callback liberaria a requisição antes do abort.
    interceptouCriacao = true;
    const resposta = await rota.fetch();
    if (!resposta.ok()) {
      await rota.fulfill({ response: resposta });
      return;
    }
    await rota.abort('failed');
  };
  await pagina.route(filtro, interceptar);
}

const navegador = await chromium.launch();
try {
  const anonimo = await navegador.newContext();
  const respostaAnonima = await anonimo.request.get(origem + caminhoBiblioteca);
  assert.equal(respostaAnonima.status(), 401);
  await anonimo.close();

  for (const largura of [390, 1440]) {
    const admin = await contextoDaPessoa(navegador, 1, largura, 'google');
    const papeis = [
      { nome: 'cm', ...(await contextoDaPessoa(navegador, 2, largura, 'google')) },
      { nome: 'profissional', ...(await contextoDaPessoa(navegador, 3, largura, 'google')) },
      { nome: 'familia', ...(await contextoDaPessoa(navegador, 6, largura, 'interno')) },
    ];
    const [cm, profissional, familia] = papeis;
    assert.ok(cm && profissional && familia);
    const painelAdmin = await admin.contexto.newPage();
    await painelAdmin.goto(`${origem}/#administracao/configuracao`);
    await painelAdmin.getByRole('button', { name: 'Abrir biblioteca' }).click();
    for (const nome of [
      nomeModelo,
      'Acompanhamento de pessoa com TEA',
      'Acompanhamento em saúde mental',
    ]) {
      await expect(painelAdmin.getByText(nome, { exact: true })).toBeVisible();
    }
    await expect(painelAdmin.getByText('Para revisão da Edilaine', { exact: true })).toHaveCount(
      largura === 390 ? 3 : 2,
    );
    if (largura === 390) {
      for (const membro of [cm, profissional]) {
        const bibliotecaPendente = await membro.contexto.request.get(origem + caminhoBiblioteca, {
          headers: membro.headers,
        });
        assert.equal(bibliotecaPendente.status(), 200);
        assert.deepEqual((await bibliotecaPendente.json()).dados, []);
      }
    }
    const editorAdmin = painelAdmin.getByRole('button', { name: `Editar ${nomeModelo}` });
    await editorAdmin.click();
    await expect(painelAdmin.getByLabel('Nome do programa')).toHaveValue(nomeModelo);
    await capturar(painelAdmin, saida, `build-administradora-${largura}`);
    await painelAdmin.getByLabel('Revisei o conteúdo e autorizo o uso no Plano').check();
    await painelAdmin.getByRole('button', { name: 'Salvar modelo' }).click();
    await expect(painelAdmin.getByText('Modelo salvo.', { exact: true })).toBeVisible();

    const modelo = (
      await (
        await cm.contexto.request.get(origem + caminhoBiblioteca, {
          headers: cm.headers,
        })
      ).json()
    ).dados.find((item: { nome: string }) => item.nome === nomeModelo);
    assert.ok(modelo.revisado);
    const bibliotecaProfissional = await profissional.contexto.request.get(
      origem + caminhoBiblioteca,
      {
        headers: profissional.headers,
      },
    );
    assert.equal(bibliotecaProfissional.status(), 200);
    assert.deepEqual((await bibliotecaProfissional.json()).dados, [modelo]);
    const dados = { id: modelo.id, versao: modelo.versao };
    for (const perfil of [admin, profissional, familia]) {
      const proibido = await perfil.contexto.request.post(origem + caminhoRascunho, {
        headers: { ...perfil.headers, origin: origem },
        data: dados,
      });
      assert.equal(proibido.status(), 403, await proibido.text());
    }
    const outro = await cm.contexto.request.post(
      `${origem}${caminhoBiblioteca}/rascunho/${outroCaso}`,
      {
        headers: { ...cm.headers, origin: origem },
        data: dados,
      },
    );
    assert.equal(outro.status(), 403, await outro.text());
    const semOrigem = await cm.contexto.request.post(origem + caminhoRascunho, {
      headers: cm.headers,
      data: dados,
    });
    assert.equal(semOrigem.status(), 422);
    const proibidoEditar = await cm.contexto.request.post(origem + caminhoBiblioteca, {
      headers: { ...cm.headers, origin: origem },
      data: { acao: 'arquivar', ...dados },
    });
    assert.equal(proibidoEditar.status(), 403, await proibidoEditar.text());
    const retornoFamilia = await familia.contexto.request.get(origem + caminhoBiblioteca, {
      headers: familia.headers,
    });
    assert.equal(retornoFamilia.status(), 403, await retornoFamilia.text());

    const pagina = await cm.contexto.newPage();
    await pagina.goto(caminhoPlano);
    const errosPagina: string[] = [];
    pagina.on('pageerror', (erro) => errosPagina.push(erro.message));
    await pagina.getByRole('button', { name: 'Aplicar modelo' }).click();
    const antesObjetivos = objetivosCaso();
    const antesTarefas = tarefasCaso();
    await pagina.getByRole('button', { name: `Rascunhar ${nomeModelo}` }).click();
    await expect(pagina.getByRole('heading', { name: 'Rascunho do modelo' })).toBeVisible();
    await capturar(pagina, saida, `build-cm-${largura}`);
    assert.equal(objetivosCaso(), antesObjetivos);
    assert.equal(tarefasCaso(), antesTarefas);

    if (largura === 1440) {
      await pagina.getByRole('button', { name: 'Conferir e liberar', exact: true }).click();
      await expect(
        pagina.getByRole('button', { name: 'Adicionar objetivo', exact: true }),
      ).toBeEnabled();
      await pagina.getByRole('button', { name: 'Editar objetivo', exact: true }).click();
      const formulario = pagina
        .getByRole('heading', { name: 'Novo objetivo', exact: true })
        .locator('..');
      await expect(formulario.getByLabel('Objetivo', { exact: true })).toHaveValue(
        modelo.objetivos[0].descricao,
      );
      await expect(formulario.getByLabel('Como observar o progresso')).toHaveValue(
        modelo.objetivos[0].indicador,
      );
      await expect(formulario.getByLabel('Resultado esperado')).toHaveValue(
        modelo.objetivos[0].medida.resultadoEsperado,
      );
      const resultadoEsperado = 'Rotina adaptada pactuada com a equipe.';
      const objetivoAdaptado = 'Objetivo adaptado para o caso fictício';
      await formulario.getByLabel('Resultado esperado').fill(resultadoEsperado);
      await formulario.getByLabel('Objetivo', { exact: true }).fill(objetivoAdaptado);
      await formulario.getByLabel('Responsável', { exact: true }).fill('Equipe fictícia');
      await formulario.getByLabel('Situação inicial').fill('Conferência inicial da rotina.');
      await formulario.getByLabel('Data de revisão').fill('20/12/2026');
      await perderRespostaDaCriacao(pagina, `/api/pacientes/${caso}/plano`);
      await formulario.getByRole('button', { name: 'Salvar objetivo' }).click();
      const descartar = formulario.getByRole('button', {
        name: 'Descartar rascunho e confirmar criação',
      });
      await expect(descartar).toBeVisible();
      await expect(pagina.getByText('Salvo no caso', { exact: true })).toHaveCount(0);
      await descartar.click();
      await pagina.getByRole('button', { name: 'Conferir e liberar', exact: true }).click();
      await expect(pagina.getByText('Salvo no caso', { exact: true })).toBeVisible();
      await pagina.getByRole('button', { name: 'Entendi, liberar novo objetivo' }).click();
      const objetivoSalvo = pagina.getByRole('article').filter({
        has: pagina.getByRole('heading', { name: objetivoAdaptado, exact: true }),
      });
      await expect(objetivoSalvo.getByText(resultadoEsperado, { exact: true })).toBeVisible();
      assert.equal(objetivosCaso(), antesObjetivos + 1);
      assert.equal(
        sql(
          `select count(*) from cadastro.objetivo_cuidado_versao where objetivo_id='${objetivoId}'`,
        ),
        '1',
      );

      const disponibilidade = await cm.contexto.request.get(
        `${origem}/api/pacientes/${caso}/tarefas/disponibilidade`,
        { headers: cm.headers },
      );
      assert.equal(disponibilidade.status(), 200, await disponibilidade.text());
      assert.equal((await disponibilidade.json()).dados.escrita_disponivel, true);
      await pagina.getByRole('button', { name: 'Editar tarefa', exact: true }).click();
      await expect(pagina.getByRole('heading', { name: 'Tarefa do modelo' })).toBeVisible();
      const tarefa = pagina
        .getByRole('heading', { name: 'Tarefa do modelo' })
        .locator('xpath=ancestor::section[1]');
      await tarefa.getByRole('button', { name: 'Conferir e liberar', exact: true }).click();
      await expect(tarefa.getByLabel('Descrição', { exact: true })).toHaveValue(
        modelo.tarefas[0].descricao,
      );
      await tarefa
        .getByLabel('Descrição', { exact: true })
        .fill('Tarefa adaptada para o caso fictício');
      await tarefa.getByLabel('Responsável', { exact: true }).fill('Equipe fictícia');
      await tarefa.getByLabel('Prazo', { exact: true }).fill('20/12/2026');
      await perderRespostaDaCriacao(pagina, `/api/pacientes/${caso}/tarefas`);
      await tarefa.getByRole('button', { name: 'Criar tarefa' }).click();
      const consultar = tarefa.getByRole('button', { name: 'Consultar tarefas novamente' });
      await expect(consultar).toBeVisible();
      await expect(tarefa.getByRole('button', { name: 'Fechar tarefa' })).toBeDisabled();
      await consultar.click();
      await pagina.getByRole('button', { name: 'Consultar de novo', exact: true }).click();
      await expect(pagina.getByText('Salva no caso', { exact: true })).toBeVisible();
      assert.equal(tarefasCaso(), antesTarefas + 1);
    }
    assert.deepEqual(errosPagina, []);
    for (const perfil of [profissional, familia]) {
      const leitura = await perfil.contexto.newPage();
      await leitura.goto(caminhoPlano);
      await expect(
        leitura.getByRole('heading', {
          name: 'Ampliar a autonomia na rotina da manhã',
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        leitura.getByRole('button', { name: 'Aplicar modelo', exact: true }),
      ).toHaveCount(0);
      if (perfil === familia && largura === 1440) {
        await expect(
          leitura.getByText('Objetivo adaptado para o caso fictício', { exact: true }),
        ).toHaveCount(0);
      }
      await capturar(leitura, saida, `build-${perfil.nome}-${largura}`);
    }
    await admin.contexto.close();
    for (const perfil of papeis) await perfil.contexto.close();
  }
} finally {
  await navegador.close();
}
console.log('MODELOS_PLANO_CONECTADOS_OK');
