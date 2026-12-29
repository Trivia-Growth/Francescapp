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
const saida = process.env.FFCM_J9_CAPTURAS;
assert.ok(supabaseUrl && porta && projeto && anon && segredoJwt && saida);
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);
const origem = `http://localhost:${porta}`;
const ambiente = { supabaseUrl, anon, segredoJwt };
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const nomeCaso = 'Gabriel Fictício';
const apiPlano = `/api/revisoes-plano/${caso}`;
const apiLembretes = '/api/revisoes-plano/lembretes';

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
update identidade.configuracao_sistema set valor='true' where chave in ('ffcm.pacientes.ativo','ffcm.campo_extra_plano.ativo','ffcm.portal_familia.ativo');
commit;
`);

// Quando os PRs consumidores estão na mesma base, a prova valida também as duas projeções reais.
const integradaCentral =
  sql("select to_regprocedure('operacao.motivos_atencao(uuid[])') is not null") === 't';
const integradoPortal =
  sql("select to_regprocedure('api.origens_avisos_familia(uuid,text[])') is not null") === 't';
function papeisJornada(
  papel: 'ffcmapp_central_atencao_owner' | 'ffcmapp_portal_familia_owner',
  n: number,
  consulta: string,
) {
  return sql(`
    begin;
    set local role ${papel};
    set local request.jwt.claims = '${JSON.stringify({ sub: pessoa(n), session_id: sessao(n) })}';
    ${consulta}
    rollback;
  `);
}

function centralTemVencida() {
  return papeisJornada(
    'ffcmapp_central_atencao_owner',
    1,
    `select jsonb_path_exists(operacao.motivos_atencao(array['${caso}'::uuid]),
      '$[*].motivos[*] ? (@.motivo == "plano_vencido")');`,
  );
}

function avisosDaFamilia(n: number) {
  return papeisJornada(
    'ffcmapp_portal_familia_owner',
    n,
    `select count(*) from api.origens_avisos_familia('${caso}', array['ffcm.plano.ativo'])
      where tipo = 'plano_revisado';`,
  );
}

if (integradaCentral) assert.equal(centralTemVencida(), 't');
if (integradoPortal) assert.equal(avisosDaFamilia(8), '0');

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

const navegador = await chromium.launch();
try {
  const admin = integradaCentral ? await contextoDaPessoa(navegador, 1, 1440, 'google') : null;
  const caminhoCentral = `${origem}/api/operacao/atencao`;
  const centralHttpTemVencida = async () => {
    if (!admin) return false;
    const resposta = await admin.contexto.request.get(caminhoCentral, { headers: admin.headers });
    assert.equal(resposta.status(), 200, await resposta.text());
    const dados = (await resposta.json()).dados;
    return dados.casos.some(
      (item: { paciente_id: string; motivos: { motivo: string }[] }) =>
        item.paciente_id === caso &&
        item.motivos.some((motivo) => motivo.motivo === 'plano_vencido'),
    );
  };
  if (admin) {
    assert.equal(await centralHttpTemVencida(), true);
    const central = await admin.contexto.newPage();
    await central.goto(`${origem}/#home`);
    const motivos = central.getByRole('list', { name: `Motivos de atenção de ${nomeCaso}` });
    await expect(motivos.getByText('Revisão do plano vencida', { exact: true })).toBeVisible();
    await capturar(central, saida, 'build-central-plano-vencido-1440');
    await central.close();
  }
  for (const largura of [390, 1440]) {
    const { contexto, headers } = await contextoDaPessoa(navegador, 2, largura, 'google');
    const direta = await contexto.request.get(origem + apiLembretes, { headers });
    assert.equal(direta.status(), 200, await direta.text());
    assert.match(direta.headers()['cache-control'] ?? '', /no-store/);
    assert.deepEqual(
      (await direta.json()).dados.map((i: { estado: string }) => i.estado),
      ['vencida'],
    );
    const outro = await contexto.request.get(`${origem}/api/revisoes-plano/${outroCaso}`, {
      headers,
    });
    assert.equal(outro.status(), 403, await outro.text());
    const semOrigem = await contexto.request.post(origem + apiPlano, {
      headers,
      data: { acao: 'registrar', versao: 0 },
    });
    assert.equal(semOrigem.status(), 422);

    const objetivos = await contexto.request.get(`${origem}/api/pacientes/${caso}/plano`, {
      headers,
    });
    assert.equal(objetivos.status(), 200, await objetivos.text());
    const catalogo = await contexto.request.get(`${origem}/api/admin/campo-extra-plano`, {
      headers,
    });
    assert.ok([200, 403].includes(catalogo.status()), await catalogo.text());

    const pagina = await contexto.newPage();
    await pagina.goto(`${origem}/#home`);
    const lembretes = pagina.getByRole('region', { name: 'Revisões do plano' });
    await expect(lembretes.getByRole('link', { name: /Gabriel Fictício.*Vencida/ })).toBeVisible();
    await capturar(pagina, saida, `build-seu-dia-${largura}`);
    await pagina.goto(`${origem}/#carteira`);
    await expect(lembretes.getByText(nomeCaso)).toBeVisible();
    await capturar(pagina, saida, `build-meus-casos-${largura}`);
    await lembretes.getByRole('link', { name: /Gabriel Fictício/ }).click();
    const plano = pagina.getByRole('region', { name: 'Revisão do plano', exact: true });
    await expect(plano.getByText(/Primeira revisão prevista/)).toBeVisible();
    await expect(plano.getByText(/Revisão vencida/)).toBeVisible();
    assert.ok(
      await plano.evaluate(
        (painel) => Number.parseFloat(getComputedStyle(painel).paddingInlineStart) >= 16,
      ),
    );
    await expect(
      pagina.getByText('Ampliar a autonomia na rotina da manhã', { exact: true }),
    ).toBeVisible();
    await capturar(pagina, saida, `build-plano-${largura}`);
    if (largura === 1440) {
      const aguardarGravacao = () =>
        pagina.waitForResponse(
          (resposta) =>
            new URL(resposta.url()).pathname === apiPlano && resposta.request().method() === 'POST',
        );
      await plano.getByRole('link', { name: 'Editar intervalo de revisão' }).click();
      const intervalo = pagina.getByRole('region', { name: 'Intervalo de revisão do plano' });
      await intervalo.getByLabel('Intervalo em dias').fill('31');
      const [ajuste] = await Promise.all([
        aguardarGravacao(),
        intervalo.getByRole('button', { name: 'Salvar intervalo' }).click(),
      ]);
      assert.equal(ajuste.status(), 200, await ajuste.text());
      await expect(intervalo.getByText('Cadência atualizada.')).toBeVisible();
      await pagina.goBack();
      await expect(plano.getByText('A cada 31 dias.')).toBeVisible();
      await plano.getByRole('button', { name: 'Registrar revisão' }).click();
      const confirmar = plano.getByRole('button', { name: 'Confirmar revisão' });
      await expect(confirmar).toBeFocused();
      await expect(confirmar).toBeEnabled();
      const [registro] = await Promise.all([
        aguardarGravacao(),
        integradaCentral ? confirmar.click() : confirmar.press('Enter'),
      ]);
      assert.equal(registro.status(), 200, await registro.text());
      await expect(plano.getByText('Revisão registrada.')).toBeVisible();
      await expect(plano.getByText(/Próxima revisão em/)).toBeVisible();
      await capturar(pagina, saida, 'build-plano-registrado-1440');
      await pagina.goto(`${origem}/#home`);
      const atual = await contexto.request.get(origem + apiLembretes, { headers });
      assert.equal(atual.status(), 200, await atual.text());
      assert.deepEqual((await atual.json()).dados, []);
      await expect(lembretes).toHaveCount(0);
      if (integradaCentral) {
        assert.equal(centralTemVencida(), 'f');
        assert.equal(await centralHttpTemVencida(), false);
        const centralProfissional = await contexto.request.get(caminhoCentral, { headers });
        assert.equal(centralProfissional.status(), 200, await centralProfissional.text());
        const casos = (await centralProfissional.json()).dados.casos;
        assert.ok(casos.every((item: { paciente_id: string }) => item.paciente_id === caso));
        const casoIndevido = await contexto.request.get(
          `${caminhoCentral}?paciente_id=${outroCaso}`,
          { headers },
        );
        assert.equal(casoIndevido.status(), 403, await casoIndevido.text());
      }
      if (integradoPortal) {
        assert.equal(avisosDaFamilia(8), '1');
        assert.equal(avisosDaFamilia(7), '0');
      }
    }
    await contexto.close();
  }
  await admin?.contexto.close();
  if (integradoPortal) {
    const caminho = `${origem}/api/familiar/pacientes/${caso}/avisos`;
    const familia = await contextoDaPessoa(navegador, 6, 390, 'interno');
    const outraFamilia = await contextoDaPessoa(navegador, 7, 390, 'interno');
    const proprio = await familia.contexto.request.get(caminho, { headers: familia.headers });
    assert.equal(proprio.status(), 200, await proprio.text());
    assert.ok(
      (await proprio.json()).dados.itens.some(
        (item: { tipo: string }) => item.tipo === 'plano_revisado',
      ),
    );
    const indevido = await outraFamilia.contexto.request.get(caminho, {
      headers: outraFamilia.headers,
    });
    assert.equal(indevido.status(), 403, await indevido.text());

    const portal = await familia.contexto.newPage();
    await portal.goto(`${origem}/#paciente/${caso}/dados`);
    await portal.getByRole('button', { name: /Avisos 1 não lido/ }).click();
    const sino = portal.getByRole('region', { name: 'Central de avisos' });
    await expect(sino.getByRole('link', { name: 'Ver plano' })).toBeVisible();
    await capturar(portal, saida, 'build-portal-plano-revisado-390');
    await familia.contexto.close();
    await outraFamilia.contexto.close();
  }

  const semChunk = await contextoDaPessoa(navegador, 2, 390, 'google');
  let tentativas = 0;
  await semChunk.contexto.route(/\/assets\/revisao-plano-[\w-]+\.js$/, (rota) => {
    tentativas += 1;
    return rota.abort();
  });
  const pagina = await semChunk.contexto.newPage();
  const erroLocal = pagina.getByText('Não foi possível mostrar a revisão do plano', {
    exact: true,
  });
  await pagina.goto(`${origem}/#home`);
  await expect(erroLocal).toBeVisible();
  await expect(pagina.getByRole('link', { name: /Abrir casos/ })).toBeVisible();
  await pagina.goto(`${origem}/#carteira`);
  await expect(erroLocal).toBeVisible();
  await expect(pagina.getByRole('heading', { name: 'Casos', exact: true })).toBeVisible();
  await pagina.goto(`${origem}/#paciente/${caso}/plano`);
  await expect(erroLocal).toBeVisible();
  await expect(
    pagina.getByText('Ampliar a autonomia na rotina da manhã', { exact: true }),
  ).toBeVisible();
  assert.ok(tentativas > 0);
  await semChunk.contexto.close();
} finally {
  await navegador.close();
}
console.log(
  'J9: caminho conectado a 390/1440 px, outro caso recusado, lembrete limpo após gravar e falha de chunk isolada.',
);

if (integradaCentral && integradoPortal)
  console.log('J3/J8: motivo removido e aviso restrito à família vinculada.');
