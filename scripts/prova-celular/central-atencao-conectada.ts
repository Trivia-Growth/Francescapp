import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, expect, type Page } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import {
  cabecalhoAssinaturaProxy,
  derivarSegredoDoPadrao,
  variavelAssinaturaProxy,
} from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { assinarComoNetlify } from '../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

// J3 (FR-100, FR-101): Central da Administradora na pilha local real, com Profissional e
// Família recusados na API, X alterado pela tela de Configuração e falha isolada de um bloco.
const supabaseUrl = 'http://127.0.0.1:55421';
const origem = 'http://localhost:55427';
assert.equal(process.env.FFCM_SUPABASE_URL, supabaseUrl);
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const saida = process.env.FFCM_CENTRAL_CAPTURAS;
assert.ok(anon && segredoJwt && saida);
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const edgeBase = process.env.FFCM_PROVA_EDGE_BASE ?? 'http://127.0.0.1:55426';
const segredoProxy = process.env[variavelAssinaturaProxy];
assert.ok(segredoProxy);
const caminhoConfiguracao = '/api/admin/configuracao-sistema';
/** A Configuração ainda é `netlify` na tabela, e a função Node exige pool com DNS e CA, que a
 * pilha local não tem. A tela é provada contra o domínio `configuracao-sistema` da agregadora
 * `api` (o mesmo código de composição), com o rewrite assinado que o servidor local faria. */
async function viaAgregadora(metodo: string, headers: Record<string, string>, corpo?: Buffer) {
  const assinados = new Headers(headers);
  assinados.delete('host');
  assinados.set(
    cabecalhoAssinaturaProxy,
    await assinarComoNetlify(
      { site_url: origem },
      { segredo: await derivarSegredoDoPadrao(segredoProxy ?? '', 'api', caminhoConfiguracao) },
    ),
  );
  assinados.set('x-region', 'sa-east-1');
  return fetch(`${edgeBase}/api${caminhoConfiguracao}`, {
    method: metodo,
    headers: assinados,
    ...(corpo ? { body: corpo } : {}),
  });
}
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
// Nome dos Case Managers: e-mail fictício cifrado na concessão Google (mesma regra da Agenda).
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
    return `update identidade.concessao_equipe set email_cifrado=${literal(JSON.stringify(envelope))}
    where id='${id}';`;
  }),
);
// Instante ao meio-dia de São Paulo, `d` dias antes de hoje.
const dia = (d: number) =>
  `((((now() at time zone 'America/Sao_Paulo')::date - ${d})::timestamp + time '12:00') at time zone 'America/Sao_Paulo')`;
const admin = pessoa(1);

sql(`
begin;
set local session_replication_role = replica;
${equipe.join('\n')}
update cadastro.paciente set nome_cifrado=${n31}, nome_preferencia_cifrado=null, criado_em=${dia(40)} where id='${p31}';
update cadastro.paciente set nome_cifrado=${n32}, nome_preferencia_cifrado=null, criado_em=${dia(40)} where id='${p32}';
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id,criado_em) values
  ('${p33}',${n33},'${admin}',${dia(20)}), ('${p34}',${n34},'${admin}',${dia(30)});
create temp table ev on commit drop as
  select gen_random_uuid() as id, p from unnest(array['${p31}','${p32}','${p33}','${p34}']::uuid[]) p;
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
  select id,'${admin}'::uuid,'fixture.central','paciente',p,'permitido',gen_random_uuid() from ev;
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
  select gen_random_uuid(),p,1,case when p='${p33}' then 'entrada' else 'ativo' end,
    case when p='${p33}' then '${pessoa(2)}' else '${pessoa(4)}' end::uuid,id,'${admin}'::uuid from ev;
insert into cadastro.etapa_caso_transicao(id,paciente_id,versao,etapa,ator_usuario_id,chave_idempotencia,digest_entrada,auditoria_id)
  select gen_random_uuid(),p,1,case p when '${p31}' then 'implementacao' when '${p32}' then 'monitoramento'
    when '${p33}' then 'diagnostico' else 'planejamento' end,'${admin}'::uuid,'central-'||p,'fixture',id from ev;
-- Gabriel: evolução da equipe há 9 dias e relato da família com retorno pedido há 2 dias.
create temp table dr on commit drop as select gen_random_uuid() as evolucao, gen_random_uuid() as relato,
  gen_random_uuid() as recente, gen_random_uuid() as relato34;
insert into cadastro.diario_registro(id,paciente_id,tipo,autor_usuario_id,criado_em)
  select evolucao,'${p31}'::uuid,'evolucao_profissional','${pessoa(2)}'::uuid,${dia(9)} from dr
  union all select relato,'${p31}'::uuid,'relato_familiar','${pessoa(6)}'::uuid,${dia(2)} from dr
  union all select recente,'${p34}'::uuid,'evolucao_profissional','${pessoa(2)}'::uuid,${dia(2)} from dr
  union all select relato34,'${p34}'::uuid,'relato_familiar','${pessoa(6)}'::uuid,${dia(3)} from dr;
insert into cadastro.diario_registro_versao(id,diario_registro_id,versao,estado,audiencia,retorno_solicitado,responde_registro_id,conteudo_cifrado,criado_por_usuario_id,criado_em)
  select gen_random_uuid(),evolucao,1,'publicado','equipe',false,null::uuid,${n31}::jsonb,'${pessoa(2)}'::uuid,${dia(9)} from dr
  union all select gen_random_uuid(),relato,1,'publicado','equipe_e_familia',true,null,${n31},'${pessoa(6)}',${dia(2)} from dr
  union all select gen_random_uuid(),relato34,1,'publicado','equipe_e_familia',true,null,${n34},'${pessoa(6)}',${dia(3)} from dr
  union all select gen_random_uuid(),recente,1,'publicado','equipe_e_familia',false,relato34,${n34},'${pessoa(2)}',${dia(2)} from dr;
-- Marina: revisão acordada há 4 dias e turno encerrado ontem.
insert into cadastro.acordo_acompanhamento(id,paciente_id,versao,dias_entre_atualizacoes,dias_antecedencia_revisao,
  dias_retorno_encaminhamento,proxima_revisao_em,ator_usuario_id)
  values (gen_random_uuid(),'${p32}',1,null,5,30,(now() at time zone 'America/Sao_Paulo')::date - 4,'${admin}');
insert into cadastro.turno(id,paciente_id,profissional_usuario_id,aberto_em,encerrado_em,situacao,parametros) values
  (gen_random_uuid(),'${p32}','${pessoa(4)}',${dia(1)} - interval '3 hours',${dia(1)},'encerrado','{}'),
  (gen_random_uuid(),'${p31}','${pessoa(2)}',${dia(0)} - interval '4 hours',null,'aberto','{}'),
  (gen_random_uuid(),'${p34}','${pessoa(4)}',${dia(2)},null,'aberto','{}');
insert into cadastro.turno_escala_versao(escala_id,versao,paciente_id,profissional_previsto_usuario_id,
  inicio_previsto,fim_previsto,tipo,autor_usuario_id) values
  (gen_random_uuid(),1,'${p31}','${pessoa(2)}',${dia(0)} - interval '4 hours',${dia(0)} + interval '2 hours','previsto','${admin}'),
  (gen_random_uuid(),1,'${p32}','${pessoa(4)}',${dia(0)} + interval '3 hours',${dia(0)} + interval '6 hours','previsto','${admin}'),
  (gen_random_uuid(),1,'${p34}','${pessoa(4)}',${dia(0)} + interval '7 hours',${dia(0)} + interval '9 hours','previsto','${admin}');
set local session_replication_role = origin;
update identidade.configuracao_sistema set valor='true'
  where chave in ('ffcm.etapas_caso.ativo', 'ffcm.portal_familia.ativo', 'ffcm.pacientes.ativo');
update identidade.configuracao_sistema set valor='7' where chave='ffcm.atencao.dias_sem_registro';
commit;
`);

const perfis = [
  { id: 'administradora', n: 1, modo: 'google' },
  { id: 'profissional', n: 2, modo: 'google' },
  { id: 'familia', n: 6, modo: 'interno' },
] as const;
const nomesAtencao = ['Gabriel Fictício', 'Helena Fictícia', 'Marina Fictícia'];

async function semRolagemLateral(pagina: Page) {
  assert.equal(
    await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  );
}

const navegador = await chromium.launch();
try {
  for (const perfil of perfis) {
    const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, perfil.n, {
      fluxo,
      ...(perfil.modo === 'interno' ? { metodoAuth: 'password' } : {}),
    });
    for (const largura of [390, 1440]) {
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

      if (perfil.id === 'administradora') {
        const atencao = await direto('/api/operacao/atencao');
        const corpo = await atencao.json();
        assert.equal(atencao.status(), 200, JSON.stringify(corpo));
        assert.match(atencao.headers()['cache-control'] ?? '', /no-store/);
        assert.deepEqual(
          corpo.dados.casos.map((c: { paciente_nome: string }) => c.paciente_nome),
          nomesAtencao,
        );
        const indicadores = await direto('/api/operacao/indicadores');
        const dados = (await indicadores.json()).dados;
        assert.equal(indicadores.status(), 200);
        assert.deepEqual(dados.turnos, {
          previstos_hoje: 3,
          em_andamento: 1,
          encerrados_hoje: 0,
          nao_encerrados: 1,
        });
        assert.deepEqual(dados.familia, {
          aguardando: 1,
          mais_antigo: corpo.dados.casos[0].motivos[0].desde,
          respondidos_30d: 1,
          mediana_dias_30d: 1,
        });
        assert.deepEqual(
          dados.carteira.responsaveis.map(
            (r: { responsavel_id: string; casos: number; em_atencao: number }) => [
              r.responsavel_id,
              r.casos,
              r.em_atencao,
            ],
          ),
          [
            [pessoa(4), 3, 2],
            [pessoa(2), 1, 1],
          ],
        );
        assert.doesNotMatch(JSON.stringify(dados), /valor|recebid|repasse|despesa|ciphertext/);

        await pagina.goto(`${origem}/#home`);
        await expect(pagina.getByRole('heading', { name: /Pedem atenção/ })).toBeVisible();
        for (const pessoaAtencao of nomesAtencao)
          await expect(pagina.getByText(pessoaAtencao, { exact: true })).toBeVisible();
        await expect(pagina.getByText('Otávio Fictício', { exact: true })).toHaveCount(0);
        await expect(pagina.getByText('Turnos não encerrados')).toBeVisible();
        await expect(pagina.getByText('Casos por etapa')).toBeVisible();
        await expect(pagina.getByText('Aguardando retorno', { exact: true })).toBeVisible();
        await expect(pagina.getByRole('heading', { name: 'Carga por Case Manager' })).toBeVisible();
        await expect(pagina.getByRole('button', { name: /Bea Coordenacao/ })).toBeVisible();
        assert.doesNotMatch((await pagina.textContent('#home-view')) ?? '', /R\$/);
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
          path: join(saida, `depois-administradora-${largura}.png`),
          fullPage: true,
          animations: 'disabled',
        });

        if (largura === 1440) {
          // Cada motivo abre o ponto exato da ficha.
          await pagina
            .getByRole('list', { name: 'Motivos de atenção de Marina Fictícia' })
            .getByRole('link')
            .click();
          await expect(pagina).toHaveURL(new RegExp(`#paciente/${p32}/pendencias$`));

          // B1: a linha do Case Manager abre a carteira filtrada por ele (Helena é de outro CM).
          await pagina.goto(`${origem}/#home`);
          const linhaCm = pagina
            .getByRole('table', { name: 'Carga por Case Manager' })
            .getByRole('button')
            .first();
          await linhaCm.click();
          await expect(pagina).toHaveURL(/#carteira$/);
          await expect(pagina.getByText('Gabriel Fictício').first()).toBeVisible();
          await expect(pagina.getByText('Helena Fictícia')).toHaveCount(0);
          await pagina.screenshot({
            path: join(saida, 'depois-carteira-do-cm-1440.png'),
            animations: 'disabled',
          });

          // Falha de um bloco não apaga o outro.
          const derrubar = (rota: { abort: () => Promise<void> }) => rota.abort();
          await pagina.route('**/api/operacao/indicadores', derrubar);
          await pagina.goto(`${origem}/#home`);
          await pagina.reload();
          await expect(
            pagina.getByText('Os indicadores de operação estão indisponíveis.'),
          ).toBeVisible();
          await expect(pagina.getByText('Gabriel Fictício', { exact: true })).toBeVisible();
          await pagina.screenshot({
            path: join(saida, 'depois-administradora-falha-indicadores-1440.png'),
            animations: 'disabled',
          });
          await pagina.unroute('**/api/operacao/indicadores', derrubar);
          await pagina.getByRole('button', { name: 'Tentar novamente' }).click();
          await expect(pagina.getByText('Casos cadastrados')).toBeVisible();

          // X alterado pela tela de Configuração, com versão e auditoria do catálogo.
          await pagina.route(`**${caminhoConfiguracao}`, async (rota) => {
            const pedido = rota.request();
            const resposta = await viaAgregadora(
              pedido.method(),
              await pedido.allHeaders(),
              pedido.postDataBuffer() ?? undefined,
            );
            await rota.fulfill({
              status: resposta.status,
              headers: Object.fromEntries(resposta.headers),
              body: Buffer.from(await resposta.arrayBuffer()),
            });
          });
          await pagina.goto(`${origem}/#administracao/configuracao`);
          const campo = pagina.getByLabel('Dias sem registro para pedir atenção');
          await expect(campo).toBeVisible();
          await campo.fill('10');
          const ajuste = pagina.locator('form', { has: campo });
          await ajuste.getByRole('button', { name: 'Salvar' }).click();
          await expect
            .poll(() =>
              sql(
                `select valor::text || ':' || versao from identidade.configuracao_sistema where chave='ffcm.atencao.dias_sem_registro'`,
              ),
            )
            .toMatch(/^10:\d+$/);
          await ajuste.scrollIntoViewIfNeeded();
          await pagina.screenshot({
            path: join(saida, 'depois-configuracao-x-1440.png'),
            animations: 'disabled',
          });
          await pagina.goto(`${origem}/#home`);
          const gabriel = pagina.getByRole('list', {
            name: 'Motivos de atenção de Gabriel Fictício',
          });
          await expect(gabriel.getByText('Família aguardando retorno')).toBeVisible();
          await expect(gabriel.getByText('Sem registro recente')).toHaveCount(0);
          sql(`update identidade.configuracao_sistema set valor='7'
            where chave='ffcm.atencao.dias_sem_registro'`);
        }
      } else if (perfil.id === 'profissional') {
        const atencao = await direto('/api/operacao/atencao');
        const corpo = await atencao.json();
        assert.equal(atencao.status(), 200, JSON.stringify(corpo));
        assert.ok(
          corpo.dados.casos.every((c: { paciente_id: string }) => c.paciente_id === p31),
          JSON.stringify(corpo),
        );
        assert.equal((await direto(`/api/operacao/atencao?paciente_id=${p32}`)).status(), 403);
        assert.equal((await direto('/api/operacao/indicadores')).status(), 403);
        await pagina.goto(`${origem}/#home`);
        await expect(pagina.locator('#home-saudacao')).toBeVisible();
        await expect(pagina.getByRole('heading', { name: /Pedem atenção/ })).toHaveCount(0);
        await semRolagemLateral(pagina);
        await pagina.screenshot({
          path: join(saida, `depois-profissional-${largura}.png`),
          animations: 'disabled',
        });
      } else {
        assert.ok([401, 403].includes((await direto('/api/operacao/atencao')).status()));
        assert.ok([401, 403].includes((await direto('/api/operacao/indicadores')).status()));
        await pagina.goto(`${origem}/#home`);
        await expect(pagina.getByRole('heading', { name: /Pedem atenção/ })).toHaveCount(0);
        await expect(pagina.locator('#patients-view')).toBeVisible();
        await semRolagemLateral(pagina);
        await pagina.screenshot({
          path: join(saida, `depois-familia-${largura}.png`),
          animations: 'disabled',
        });
      }
      assert.deepEqual(falhas, []);
      await contexto.close();
    }
  }
  // Revogação: sem vínculo o Profissional não lê mais a atenção do caso.
  sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
    revogado_por_usuario_id='${admin}', motivo_revogacao_cifrado=motivo_concessao_cifrado
    where paciente_id='${p31}' and usuario_id='${pessoa(2)}' and revogada_em is null`);
  const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, 2, { fluxo });
  const contexto = await navegador.newContext();
  await contexto.addCookies(
    [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
  );
  const revogado = await contexto.request.get(`${origem}/api/operacao/atencao?paciente_id=${p31}`, {
    headers: { 'x-sessao': sessao(2), 'x-fluxo': fluxo },
  });
  assert.equal(revogado.status(), 403);
  await contexto.close();
  console.log('CENTRAL_CONECTADA_OK');
} finally {
  await navegador.close();
}
