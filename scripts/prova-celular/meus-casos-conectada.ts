import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, expect, type Page } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

// J4a (FR-102, FR-103): "Meus casos" e a Gestão do caso na pilha local real (runner de slots).
// U2 (profissional) é responsável por P31 e P33 e só atua em P34; P32 é de outro responsável e
// U2 não tem vínculo. A família (U6) é recusada na API. Só dados fictícios.
const supabaseUrl = process.env.FFCM_SUPABASE_URL ?? '';
const origem = `http://localhost:${process.env.FFCM_SERVIDOR_LOCAL_PORTA}`;
const banco = `supabase_db_${process.env.FFCM_PILHA_PROJETO}`;
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const saida = process.env.FFCM_MEUS_CASOS_CAPTURAS;
assert.match(supabaseUrl, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(anon && segredoJwt && saida && process.env.FFCM_PILHA_PROJETO);
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const p31 = '40000000-0000-4000-8000-000000000031';
const p32 = '40000000-0000-4000-8000-000000000032';
const p33 = '40000000-0000-4000-8000-000000000033';
const p34 = '40000000-0000-4000-8000-000000000034';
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
const nome = async (registro_id: string, valor: string) =>
  literal(
    JSON.stringify(
      await cifra.cifrar(valor, {
        tabela: 'cadastro.paciente',
        registro_id,
        campo: 'nome',
        formato: 1,
      }),
    ),
  );
const [n31, n32, n33, n34] = await Promise.all([
  nome(p31, 'Gabriel Fictício'),
  nome(p32, 'Marina Fictícia'),
  nome(p33, 'Helena Fictícia'),
  nome(p34, 'Otávio Fictício'),
]);
// Nome da equipe: e-mail fictício cifrado na concessão Google (mesma regra da Agenda).
const equipe = await Promise.all(
  [
    { n: 2, email: 'ana.cuidado@example.test' },
    { n: 4, email: 'bea.coordenacao@example.test' },
  ].map(async ({ n, email }) => {
    const id = sql(`select id from identidade.concessao_equipe where usuario_id='${pessoa(n)}'`);
    assert.ok(id);
    const envelope = await cifra.cifrar(email, {
      tabela: 'identidade.concessao_equipe',
      registro_id: id,
      campo: 'email',
      formato: 1,
    });
    return `update identidade.concessao_equipe set email_cifrado=${literal(JSON.stringify(envelope))} where id='${id}';`;
  }),
);
const dia = (d: number) =>
  `((((now() at time zone 'America/Sao_Paulo')::date - ${d})::timestamp + time '12:00') at time zone 'America/Sao_Paulo')`;
const admin = pessoa(1);
const u2 = pessoa(2);
const u4 = pessoa(4);

sql(`
begin;
set local session_replication_role = replica;
-- Repetível na mesma pilha: limpa o que esta prova semeia nos quatro casos.
create temp table casos_prova on commit drop as
  select unnest(array['${p31}','${p32}','${p33}','${p34}']::uuid[]) as id;
delete from cadastro.diario_registro_versao where diario_registro_id in
  (select r.id from cadastro.diario_registro r join casos_prova c on c.id = r.paciente_id);
delete from cadastro.diario_registro where paciente_id in (select id from casos_prova);
delete from cadastro.turno where paciente_id in (select id from casos_prova);
delete from cadastro.turno_escala_versao where paciente_id in (select id from casos_prova);
delete from cadastro.acompanhamento_caso where paciente_id in (select id from casos_prova);
delete from cadastro.acesso_paciente where paciente_id in ('${p33}','${p34}');
delete from cadastro.paciente where id in ('${p33}','${p34}');
${equipe.join('\n')}
update cadastro.paciente set nome_cifrado=${n31}, nome_preferencia_cifrado=null, criado_em=${dia(40)} where id='${p31}';
update cadastro.paciente set nome_cifrado=${n32}, nome_preferencia_cifrado=null, criado_em=${dia(40)} where id='${p32}';
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id,criado_em) values
  ('${p33}',${n33},'${admin}',${dia(20)}), ('${p34}',${n34},'${admin}',${dia(30)});
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado) values
  ('50000000-0000-4000-8000-000000000331','${p33}','${u2}','${admin}','{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'),
  ('50000000-0000-4000-8000-000000000341','${p34}','${u2}','${admin}','{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}');
create temp table ev on commit drop as
  select gen_random_uuid() as id, p from unnest(array['${p31}','${p32}','${p33}','${p34}']::uuid[]) p;
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
  select id,'${admin}'::uuid,'fixture.meus_casos','paciente',p,'permitido',gen_random_uuid() from ev;
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
  select gen_random_uuid(),p,1,'ativo',
    case when p in ('${p31}','${p33}') then '${u2}' else '${u4}' end::uuid,id,'${admin}'::uuid from ev;
-- Gabriel: evolução da equipe há 2 dias (em dia). Helena: nada registrado em 20 dias e um relato
-- da família pedindo retorno há 3 dias. Otávio: evolução há 9 dias.
create temp table dr on commit drop as select gen_random_uuid() as g, gen_random_uuid() as h,
  gen_random_uuid() as o;
insert into cadastro.diario_registro(id,paciente_id,tipo,autor_usuario_id,criado_em)
  select g,'${p31}'::uuid,'evolucao_profissional','${u2}'::uuid,${dia(2)} from dr
  union all select h,'${p33}'::uuid,'relato_familiar','${pessoa(6)}'::uuid,${dia(3)} from dr
  union all select o,'${p34}'::uuid,'evolucao_profissional','${u4}'::uuid,${dia(9)} from dr;
insert into cadastro.diario_registro_versao(id,diario_registro_id,versao,estado,audiencia,retorno_solicitado,responde_registro_id,conteudo_cifrado,criado_por_usuario_id,criado_em)
  select gen_random_uuid(),g,1,'publicado','equipe',false,null::uuid,${n31}::jsonb,'${u2}'::uuid,${dia(2)} from dr
  union all select gen_random_uuid(),h,1,'publicado','equipe_e_familia',true,null,${n33},'${pessoa(6)}',${dia(3)} from dr
  union all select gen_random_uuid(),o,1,'publicado','equipe',false,null,${n34},'${u4}',${dia(9)} from dr;
insert into cadastro.turno(id,paciente_id,profissional_usuario_id,aberto_em,encerrado_em,situacao,parametros) values
  (gen_random_uuid(),'${p33}','${u2}',now() - interval '3 hours',null,'aberto','{}');
insert into cadastro.turno_escala_versao(escala_id,versao,paciente_id,profissional_previsto_usuario_id,
  inicio_previsto,fim_previsto,tipo,autor_usuario_id) values
  (gen_random_uuid(),1,'${p31}','${u4}',${dia(-1)} - interval '5 hours',${dia(-1)} - interval '1 hour','previsto','${admin}'),
  (gen_random_uuid(),1,'${p34}','${u2}',${dia(-2)},${dia(-2)} + interval '4 hours','previsto','${admin}');
set local session_replication_role = origin;
-- A pilha restaura só parte do catálogo: o Plano (e a revisão de J9) dependem desta chave.
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
  select gen_random_uuid(), 'ffcm.plano.ativo', 'true'::jsonb, 'booleano', 'Plano de cuidado',
    'Disponibiliza os objetivos do plano de cuidado.', 'servidor'
  where not exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.plano.ativo');
update identidade.configuracao_sistema set valor='true'
  where chave in ('ffcm.portal_familia.ativo', 'ffcm.pacientes.ativo', 'ffcm.plano.ativo', 'ffcm.exportacao.ativa');
commit;
`);
// Integrada = regra de atenção (J3) e cadência (J9) instaladas e concedidas pelas migrations.
const integrada =
  sql(`select has_function_privilege('ffcmapp_meus_casos_owner', 'operacao.motivos_atencao(uuid[])', 'execute')
    and has_function_privilege('ffcmapp_meus_casos_owner', 'operacao.proximas_revisoes_plano(uuid[])', 'execute')
    from (select to_regprocedure('operacao.motivos_atencao(uuid[])') m,
      to_regprocedure('operacao.proximas_revisoes_plano(uuid[])') r) f where m is not null and r is not null`) ===
  't';

const largurasCapturas = [390, 1440] as const;
async function semRolagemLateral(pagina: Page) {
  assert.equal(
    await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  );
}
const sufixo = integrada ? '-integrada' : '';

const navegador = await chromium.launch();
try {
  for (const perfil of [
    { id: 'case-manager', n: 2, modo: 'google' },
    { id: 'familia', n: 6, modo: 'interno' },
  ] as const) {
    const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, perfil.n, {
      fluxo,
      ...(perfil.modo === 'interno' ? { metodoAuth: 'password' } : {}),
    });
    for (const largura of largurasCapturas) {
      const contexto = await navegador.newContext({
        serviceWorkers: 'block',
        viewport: { width: largura, height: largura === 390 ? 844 : 900 },
        locale: 'pt-BR',
        timezoneId: 'America/Sao_Paulo',
      });
      await contexto.route('**/*', (rota) =>
        new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
      );
      await contexto.addCookies(
        [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
      );
      await contexto.addInitScript(
        ({ modo, sid, fluxo }) => {
          sessionStorage.setItem('modo-acesso', modo);
          sessionStorage.setItem(`fluxo-${modo}`, fluxo);
          sessionStorage.setItem(`sessao-${modo}`, sid);
        },
        { modo: perfil.modo, sid: sessao(perfil.n), fluxo },
      );
      const pagina = await contexto.newPage();
      const falhas: string[] = [];
      pagina.on('pageerror', (erro) => falhas.push(erro.message));
      const direto = (url: string) =>
        contexto.request.get(`${origem}${url}`, {
          headers: { 'x-sessao': sessao(perfil.n), 'x-fluxo': fluxo },
        });

      if (perfil.id === 'familia') {
        const recusa = await direto('/api/meus-casos');
        assert.equal(recusa.status(), 403, await recusa.text());
        await contexto.close();
        continue;
      }

      const resposta = await direto('/api/meus-casos');
      const corpo = await resposta.json();
      assert.equal(resposta.status(), 200, JSON.stringify(corpo));
      assert.match(resposta.headers()['cache-control'] ?? '', /no-store/);
      const casos = corpo.dados.casos as {
        paciente_nome: string;
        papel: string;
        motivos?: unknown[];
      }[];
      assert.deepEqual(
        casos.map((c) => [c.paciente_nome, c.papel]),
        integrada
          ? [
              ['Helena Fictícia', 'titular'],
              ['Gabriel Fictício', 'titular'],
              ['Otávio Fictício', 'atuo'],
            ]
          : [
              ['Gabriel Fictício', 'titular'],
              ['Helena Fictícia', 'titular'],
              ['Otávio Fictício', 'atuo'],
            ],
      );
      assert.equal(corpo.dados.motivos_disponiveis, integrada);
      if (integrada) assert.equal(casos[0]?.motivos?.length, 2);
      assert.doesNotMatch(JSON.stringify(corpo), /Marina|ciphertext/);
      // Caso de outro responsável, sem vínculo: nada volta, nem o papel.
      const alheio = await direto(`/api/meus-casos?paciente_id=${p32}`);
      assert.deepEqual((await alheio.json()).dados.casos, []);

      await pagina.goto(`${origem}/#home`);
      const painel = pagina.locator('section.meus-casos');
      await expect(painel.getByRole('heading', { name: /Meus casos/ })).toBeVisible();
      await expect(painel.getByText('Helena Fictícia', { exact: true })).toBeVisible();
      await expect(painel.getByText('Gabriel Fictício', { exact: true })).toBeVisible();
      await expect(painel.getByText('Marina Fictícia', { exact: true })).toHaveCount(0);
      assert.ok(
        await pagina.evaluate(async () => {
          await document.fonts.ready;
          return (
            document.fonts.check('600 32px "Cormorant Garamond"') &&
            document.fonts.check('400 16px "DM Sans"')
          );
        }),
      );
      await semRolagemLateral(pagina);
      await pagina.screenshot({
        path: join(saida, `build-home${sufixo}-${largura}.png`),
        fullPage: true,
        animations: 'disabled',
      });
      // FR-102: o caso em que só atua fica fora de "Meus casos" (segue na carteira).
      await expect(painel.getByText('Otávio Fictício', { exact: true })).toHaveCount(0);
      await expect(painel.getByText(/também atua em 1 caso de outro responsável/)).toBeVisible();
      await pagina.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      // No celular o cabeçalho é fixo: a página inteira mostra o painel sem sobreposição.
      if (largura === 390)
        await pagina.screenshot({
          path: join(saida, `build-meus-casos${sufixo}-${largura}.png`),
          fullPage: true,
          animations: 'disabled',
        });
      else
        await painel.screenshot({
          path: join(saida, `build-meus-casos${sufixo}-${largura}.png`),
          animations: 'disabled',
        });

      // Gestão do caso: a Ficha do caso sob responsabilidade oferece Acesso da família e
      // Exportação; a do caso em que só atua, não.
      await pagina.goto(`${origem}/#paciente/${p31}/visao`);
      await expect(pagina.locator('#ficha-aba-acesso-familia')).toHaveCount(1, { timeout: 15_000 });
      await expect(pagina.locator('#ficha-aba-exportacao')).toHaveCount(1);
      await pagina.goto(`${origem}/#paciente/${p31}/acesso-familia`);
      await expect(pagina.locator('[data-secao="acesso-familia"]')).toBeVisible({
        timeout: 15_000,
      });
      await semRolagemLateral(pagina);
      await pagina.screenshot({
        path: join(saida, `build-gestao-acesso-familia${sufixo}-${largura}.png`),
        fullPage: largura === 390,
        animations: 'disabled',
      });
      await pagina.goto(`${origem}/#paciente/${p34}/visao`);
      await expect(pagina.locator('#ficha-aba-visao, [data-secao="visao"]').first()).toBeVisible({
        timeout: 15_000,
      });
      await pagina.waitForTimeout(1500);
      await expect(pagina.locator('#ficha-aba-acesso-familia')).toHaveCount(0);
      await expect(pagina.locator('#ficha-aba-exportacao')).toHaveCount(0);

      assert.deepEqual(falhas, []);
      await contexto.close();
    }
  }
} finally {
  await navegador.close();
}
console.log(`Meus casos conectado${integrada ? ' (integrado com J3 e J9)' : ''}: ok`);
