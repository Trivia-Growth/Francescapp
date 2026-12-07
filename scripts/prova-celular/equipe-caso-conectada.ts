import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, expect, type Page } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

// J4b (FR-103): Equipe do caso gerida pelo CM responsável, na pilha local real (runner de
// slots). U2 (profissional) é responsável por P31 (com vínculo) e só atua em P34; P32 é de
// outro responsável (U4) e U2 não tem vínculo. Pela tela, U2 concede acesso a U4 em P31 e o
// revoga; a família (U6) e o caso alheio são recusados na API. Só dados fictícios.
const supabaseUrl = process.env.FFCM_SUPABASE_URL ?? '';
const origem = `http://localhost:${process.env.FFCM_SERVIDOR_LOCAL_PORTA}`;
const banco = `supabase_db_${process.env.FFCM_PILHA_PROJETO}`;
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const saida = process.env.FFCM_EQUIPE_CASO_CAPTURAS;
assert.match(supabaseUrl, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(anon && segredoJwt && saida && process.env.FFCM_PILHA_PROJETO);
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const p31 = '40000000-0000-4000-8000-000000000031';
const p32 = '40000000-0000-4000-8000-000000000032';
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
const [n31, n32, n34] = await Promise.all([
  nome(p31, 'Gabriel Fictício'),
  nome(p32, 'Marina Fictícia'),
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
const admin = pessoa(1);
const u2 = pessoa(2);
const u4 = pessoa(4);
const motivoFicticio =
  '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}';

sql(`
begin;
set local session_replication_role = replica;
-- Repetível na mesma pilha: limpa o que esta prova semeia nos três casos.
create temp table casos_prova on commit drop as
  select unnest(array['${p31}','${p32}','${p34}']::uuid[]) as id;
delete from cadastro.acompanhamento_caso where paciente_id in (select id from casos_prova);
delete from cadastro.acesso_paciente where paciente_id in (select id from casos_prova)
  and usuario_id in ('${u2}','${u4}');
delete from cadastro.acesso_paciente where paciente_id = '${p34}';
delete from cadastro.paciente where id = '${p34}';
${equipe.join('\n')}
update cadastro.paciente set nome_cifrado=${n31}, nome_preferencia_cifrado=null where id='${p31}';
update cadastro.paciente set nome_cifrado=${n32}, nome_preferencia_cifrado=null where id='${p32}';
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values ('${p34}',${n34},'${admin}');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado) values
  ('50000000-0000-4000-8000-000000000312','${p31}','${u2}','${admin}','${motivoFicticio}'),
  ('50000000-0000-4000-8000-000000000342','${p34}','${u2}','${admin}','${motivoFicticio}');
create temp table ev on commit drop as
  select gen_random_uuid() as id, p from unnest(array['${p31}','${p32}','${p34}']::uuid[]) p;
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
  select id,'${admin}'::uuid,'fixture.equipe_caso','paciente',p,'permitido',gen_random_uuid() from ev;
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
  select gen_random_uuid(),p,1,'ativo',
    case when p = '${p31}' then '${u2}' else '${u4}' end::uuid,id,'${admin}'::uuid from ev;
set local session_replication_role = origin;
update identidade.configuracao_sistema set valor='true'
  where chave in ('ffcm.pacientes.ativo', 'ffcm.acesso_paciente.ativo',
    'ffcm.acesso_paciente.barreira_ativa', 'ffcm.equipe.vinculos_ativa');
commit;
`);

async function semRolagemLateral(pagina: Page) {
  assert.equal(
    await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  );
}
/** Conclui a conferência da barreira como a pessoa faria: encerra a tentativa anterior e
 * reconhece o resultado quando a tela pergunta (protocolo existente, o mesmo da Administradora). */
async function conferir(pagina: Page) {
  const secao = pagina.locator('[data-secao="equipe"]');
  const pronto = secao.getByText('Tudo conferido. Você já pode conceder acesso.');
  const encerrar = pagina
    .getByRole('dialog', { name: 'Encerrar a tentativa em andamento?' })
    .getByRole('button', { name: 'Encerrar a tentativa' });
  const reconhecer = pagina
    .getByRole('dialog')
    .getByRole('button', { name: 'Confere, pode seguir' });
  for (let passo = 0; passo < 6; passo += 1) {
    await expect(pronto.or(encerrar).or(reconhecer)).toBeVisible({ timeout: 15_000 });
    if (await pronto.isVisible()) return;
    if (await encerrar.isVisible()) await encerrar.click();
    else await reconhecer.click();
  }
  await expect(pronto).toBeVisible();
}

const auditados = (acao: string, resultado: string) =>
  Number(
    sql(
      `select count(*) from auditoria.evento where ator_usuario_id='${u2}' and acao='${acao}' and resultado='${resultado}'`,
    ),
  );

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
    for (const largura of [1440, 390] as const) {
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
        // Família: o banco recusa e audita (catálogo e lista de vínculos).
        assert.equal((await direto(`/api/pacientes/${p31}/equipe-catalogo`)).status(), 403);
        assert.equal((await direto(`/api/pacientes/${p31}/vinculos-profissionais`)).status(), 403);
        assert.ok(
          Number(
            sql(
              `select count(*) from auditoria.evento where ator_usuario_id='${pessoa(6)}' and acao in ('api.equipe_caso_catalogo','api.listar_vinculos_profissionais') and resultado='negado'`,
            ),
          ) >= 2,
        );
        await contexto.close();
        continue;
      }

      // API: catálogo do próprio caso com nomes (sem envelope); caso alheio recusado e auditado.
      const recusasAntes = auditados('api.equipe_caso_catalogo', 'negado');
      const catalogo = await direto(`/api/pacientes/${p31}/equipe-catalogo`);
      const corpo = await catalogo.json();
      assert.equal(catalogo.status(), 200, JSON.stringify(corpo));
      assert.match(catalogo.headers()['cache-control'] ?? '', /no-store/);
      assert.ok(
        (corpo.dados.profissionais as { id: string; nome: string }[]).some(
          (p) => p.id === u4 && p.nome === 'Bea Coordenacao',
        ),
        JSON.stringify(corpo),
      );
      assert.doesNotMatch(JSON.stringify(corpo), /ciphertext/);
      assert.equal((await direto(`/api/pacientes/${p32}/equipe-catalogo`)).status(), 403);
      assert.equal((await direto(`/api/pacientes/${p32}/vinculos-profissionais`)).status(), 403);
      assert.equal(auditados('api.equipe_caso_catalogo', 'negado'), recusasAntes + 1);

      // Tela: Equipe com acesso no grupo Gestão do caso do caso sob responsabilidade.
      // O papel é confirmado pelo servidor ao abrir a Ficha; a seção aparece depois disso.
      await pagina.goto(`${origem}/#paciente/${p31}/visao`);
      await expect(pagina.locator('#ficha-aba-equipe')).toHaveCount(1, { timeout: 15_000 });
      await pagina.goto(`${origem}/#paciente/${p31}/equipe`);
      const secao = pagina.locator('[data-secao="equipe"]');
      await expect(secao).toBeVisible({ timeout: 15_000 });
      await conferir(pagina);
      // Caderno v2, CM-04: recarregar no endereço da Equipe abre a seção, sem "sem acesso".
      await pagina.reload();
      await expect(secao).toBeVisible({ timeout: 15_000 });
      await expect(pagina.getByText('Você não tem acesso a esta seção.')).toHaveCount(0);
      await conferir(pagina);
      await expect(secao.getByRole('listitem').filter({ hasText: 'Ana Cuidado' })).toBeVisible();
      const opcoes = await secao.locator('#profissional-selecionado option').allTextContents();
      assert.ok(opcoes.includes('Bea Coordenacao'), opcoes.join(','));
      assert.ok(!opcoes.includes('Ana Cuidado'), 'o próprio CM não é opção de concessão');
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
        path: join(saida, `build-equipe-${largura}.png`),
        fullPage: true,
        animations: 'disabled',
      });

      if (largura === 1440) {
        // Concede pela tela, com motivo, e revoga em seguida (ciclo da barreira inteiro).
        await secao.locator('#profissional-selecionado').selectOption(u4, { force: true });
        await secao
          .getByLabel('Por que esta pessoa precisa de acesso?')
          .fill('Cobertura fictícia da semana.');
        await secao.getByRole('button', { name: 'Conceder acesso' }).click();
        await expect(
          secao.getByRole('listitem').filter({ hasText: 'Bea Coordenacao' }),
        ).toContainText('Ativo', { timeout: 15_000 });
        assert.equal(
          sql(
            `select count(*) from cadastro.acesso_paciente where paciente_id='${p31}' and usuario_id='${u4}' and concedido_por_usuario_id='${u2}' and revogada_em is null`,
          ),
          '1',
        );
        // Caderno v2, CM-04: a conferência depois de conceder roda sozinha, sem diálogo.
        await expect(secao.getByText(/Acesso de Bea Coordenacao confirmado: ativo\./)).toBeVisible({
          timeout: 15_000,
        });
        await expect(pagina.getByRole('dialog')).toHaveCount(0);
        await conferir(pagina);
        await pagina.screenshot({
          path: join(saida, `build-equipe-concedido-${largura}.png`),
          fullPage: true,
          animations: 'disabled',
        });
        await secao
          .getByRole('button', { name: 'Selecionar para revogação: Bea Coordenacao' })
          .click();
        await secao.getByLabel(/Motivo da revogação/).fill('Fim da cobertura fictícia.');
        await secao.getByRole('button', { name: 'Revogar acesso' }).click();
        await pagina.getByRole('dialog').getByRole('button', { name: 'Revogar acesso' }).click();
        await expect(
          secao.getByRole('listitem').filter({ hasText: 'Bea Coordenacao' }),
        ).toContainText('Revogado', { timeout: 15_000 });
        assert.equal(
          sql(
            `select count(*) from cadastro.acesso_paciente where paciente_id='${p31}' and usuario_id='${u4}' and revogado_por_usuario_id='${u2}'`,
          ),
          '1',
        );
        assert.ok(auditados('api.conceder_acesso_paciente', 'permitido') >= 1);
        assert.ok(auditados('api.revogar_acesso_paciente', 'permitido') >= 1);
      }

      // Caso em que só atua: nenhuma seção de gestão.
      await pagina.goto(`${origem}/#paciente/${p34}/visao`);
      await expect(pagina.locator('#ficha-aba-visao, [data-secao="visao"]').first()).toBeVisible({
        timeout: 15_000,
      });
      await pagina.waitForTimeout(1500);
      await expect(pagina.locator('#ficha-aba-equipe')).toHaveCount(0);
      await expect(pagina.locator('#ficha-aba-acesso-familia')).toHaveCount(0);

      assert.deepEqual(falhas, []);
      await contexto.close();
    }
  }
} finally {
  await navegador.close();
}
console.log('Equipe do caso conectada: ok');
