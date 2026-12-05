import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, expect, type Page } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const supabaseUrl = 'http://127.0.0.1:55421';
const origem = 'http://localhost:55427';
assert.equal(process.env.FFCM_SUPABASE_URL, supabaseUrl);
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const saida = process.env.FFCM_J9_CAPTURAS;
assert.ok(anon && segredoJwt && saida);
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
      'supabase_db_ffcmapp',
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
update identidade.configuracao_sistema set valor='true' where chave in ('ffcm.pacientes.ativo','ffcm.campo_extra_plano.ativo');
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
  await pagina.evaluate(() => document.fonts.ready.then(() => undefined));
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

const navegador = await chromium.launch();
try {
  const conta = await criarSessaoFicticia(ambiente, 2, { fluxo });
  for (const largura of [390, 1440]) {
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
      ({ sid, fluxo }) => {
        sessionStorage.setItem('modo-acesso', 'google');
        sessionStorage.setItem('fluxo-google', fluxo);
        sessionStorage.setItem('sessao-google', sid);
      },
      { sid: sessao(2), fluxo },
    );
    const headers = { 'x-sessao': sessao(2), 'x-fluxo': fluxo };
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
    await capturar(pagina, saida, `build-plano-${largura}`);
    if (largura === 1440) {
      await plano.getByLabel('Intervalo em dias').fill('31');
      await plano.getByRole('button', { name: 'Salvar cadência' }).click();
      await expect(plano.getByText('Cadência atualizada.')).toBeVisible();
      await plano.getByRole('button', { name: 'Registrar revisão' }).click();
      const confirmar = plano.getByRole('button', { name: 'Confirmar revisão' });
      await expect(confirmar).toBeFocused();
      await confirmar.press('Enter');
      await expect(plano.getByText('Revisão registrada.')).toBeVisible();
      await expect(plano.getByText(/Próxima revisão em/)).toBeVisible();
      await capturar(pagina, saida, 'build-plano-registrado-1440');
      await pagina.goto(`${origem}/#home`);
      const atual = await contexto.request.get(origem + apiLembretes, { headers });
      assert.equal(atual.status(), 200, await atual.text());
      assert.deepEqual((await atual.json()).dados, []);
      await expect(lembretes).toHaveCount(0);
      if (integradaCentral) assert.equal(centralTemVencida(), 'f');
      if (integradoPortal) {
        assert.equal(avisosDaFamilia(8), '1');
        assert.equal(avisosDaFamilia(7), '0');
      }
    }
    await contexto.close();
  }
} finally {
  await navegador.close();
}
console.log(
  'J9: caminho conectado a 390/1440 px, outro caso recusado e lembrete limpo após gravar.',
);

if (integradaCentral && integradoPortal)
  console.log('J3/J8: motivo removido e aviso restrito à família vinculada.');
