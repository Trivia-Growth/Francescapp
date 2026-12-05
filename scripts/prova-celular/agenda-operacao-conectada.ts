import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const supabaseUrl = 'http://127.0.0.1:55421';
const origem = 'http://localhost:55427';
assert.equal(process.env.FFCM_SUPABASE_URL, supabaseUrl);
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const saida = process.env.FFCM_AGENDA_CAPTURAS;
assert.ok(anon && segredoJwt && saida);
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const p31 = '40000000-0000-4000-8000-000000000031';
const p32 = '40000000-0000-4000-8000-000000000032';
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
const nome = (registro_id: string, valor: string) =>
  cifra.cifrar(valor, { tabela: 'cadastro.paciente', registro_id, campo: 'nome', formato: 1 });
const [nomeA, nomeB] = await Promise.all([
  nome(p31, 'Gabriel fictício'),
  nome(p32, 'Marina fictícia'),
]);
const equipe = await Promise.all(
  [
    { n: 2, email: 'ana.cuidado@example.test' },
    { n: 4, email: 'bea.coordenacao@example.test' },
    { n: 5, email: 'caio.financeiro@example.test' },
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
const agora = new Date();
const dia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(agora);
const deslocar = (base: string, dias: number) =>
  new Date(Date.parse(base) + dias * 86_400_000).toISOString().slice(0, 10);
const segunda = deslocar(dia, -((new Date(dia).getUTCDay() + 6) % 7));
const inicio = `${segunda}T03:00:00Z`;
const fim = `${deslocar(segunda, 7)}T03:00:00Z`;
const ontem = deslocar(dia, -1);
const abertoOntem = `${ontem}T22:00:00-03:00`;
const abertoParaVerificar = new Date(agora.getTime() - 49 * 3_600_000).toISOString();
const turnoNoturno = crypto.randomUUID();
const turnoParaVerificar = crypto.randomUUID();
const aindaEmCurso = agora.getTime() - Date.parse(abertoOntem) < 24 * 3_600_000;

sql(`
begin;
set local session_replication_role = replica;
update cadastro.paciente set nome_cifrado=${literal(JSON.stringify(nomeA))}, nome_preferencia_cifrado=null where id='${p31}';
update cadastro.paciente set nome_cifrado=${literal(JSON.stringify(nomeB))}, nome_preferencia_cifrado=null where id='${p32}';
${equipe.join('\n')}
set local session_replication_role = origin;
update identidade.configuracao_sistema set valor='true', exposicao='servidor'
  where chave in ('ffcm.portal_familia.ativo', 'ffcm.pacientes.ativo');
update identidade.sessao set encerrada_em=null where session_id in ('${sessao(4)}','${sessao(5)}');
update public.usuario set ativo=true, perfil='profissional' where id='${pessoa(5)}';
update identidade.concessao_equipe set habilitado_financeiro=true, habilitacao_financeira_versao=1,
  habilitacao_financeira_por_usuario_id='${pessoa(1)}', habilitacao_financeira_em=now()
  where usuario_id='${pessoa(5)}';
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(),paciente_id,u,'${pessoa(1)}',motivo_concessao_cifrado
  from cadastro.acesso_paciente cross join unnest(array['${pessoa(4)}'::uuid,'${pessoa(5)}'::uuid]) u
  where paciente_id='${p31}' and usuario_id='${pessoa(2)}';
with registro as (
  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values(gen_random_uuid(),'${pessoa(1)}','api.editar_paciente','paciente','${p31}','permitido',gen_random_uuid())
    returning id
)
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
  select gen_random_uuid(), '${p31}', 1, 'ativo', '${pessoa(4)}', id, '${pessoa(1)}' from registro;
insert into cadastro.turno_escala_versao(escala_id,versao,paciente_id,profissional_previsto_usuario_id,
  inicio_previsto,fim_previsto,tipo,autor_usuario_id) values
  (gen_random_uuid(),1,'${p31}','${pessoa(2)}','${deslocar(segunda, 1)} 09:00-03','${deslocar(segunda, 1)} 11:00-03','previsto','${pessoa(1)}'),
  (gen_random_uuid(),1,'${p32}','${pessoa(4)}','${deslocar(segunda, 3)} 14:00-03','${deslocar(segunda, 3)} 16:00-03','previsto','${pessoa(1)}'),
  (gen_random_uuid(),1,'${p31}','${pessoa(4)}','${deslocar(segunda, 5)} 09:00-03','${deslocar(segunda, 5)} 10:30-03','previsto','${pessoa(1)}'),
  (gen_random_uuid(),1,'${p32}','${pessoa(5)}','${deslocar(segunda, 4)} 09:00-03','${deslocar(segunda, 4)} 10:30-03','previsto','${pessoa(1)}');
insert into cadastro.turno(id,paciente_id,profissional_usuario_id,aberto_em,encerrado_em,situacao,parametros)
  values ('${turnoNoturno}','${p31}','${pessoa(2)}','${abertoOntem}',null,'aberto','{}'),
         ('${turnoParaVerificar}','${p31}','${pessoa(4)}','${abertoParaVerificar}',null,'aberto','{}'),
         (gen_random_uuid(),'${p32}','${pessoa(4)}','${deslocar(segunda, 2)} 12:00-03','${deslocar(segunda, 2)} 14:00-03','encerrado','{}');
commit;
`);

const consulta = `/api/agenda?${new URLSearchParams({ inicio, fim })}`;
const perfis = [
  { id: 'administradora', n: 1, modo: 'google', casos: [p31, p32] },
  { id: 'case-manager', n: 4, modo: 'google', casos: [p31] },
  { id: 'financeiro', n: 5, modo: 'google', casos: [p31] },
  { id: 'familia', n: 6, modo: 'interno', casos: [] },
  { id: 'profissional', n: 2, modo: 'google', casos: [p31] },
] as const;
const navegador = await chromium.launch();
const falhasDaMatriz: string[] = [];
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
      try {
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
        pagina.setDefaultTimeout(10_000);
        const falhas: string[] = [];
        pagina.on('pageerror', (erro) => falhas.push(erro.message));
        await pagina.clock.setFixedTime(agora);
        const direto = (url: string) =>
          contexto.request.get(`${origem}${url}`, {
            headers: { 'x-sessao': sessao(perfil.n), 'x-fluxo': fluxo },
          });
        const resposta = await direto(consulta);
        const corpo = await resposta.json();
        if (perfil.id === 'familia') {
          assert.ok([401, 403].includes(resposta.status()), JSON.stringify(corpo));
          await pagina.goto(`${origem}/#agenda`);
          await expect(pagina).not.toHaveURL(/#agenda$/);
          await expect(
            pagina.getByRole('heading', { name: 'Agenda', level: 2, exact: true }),
          ).toHaveCount(0);
          await expect(pagina.locator('#patients-view')).toBeVisible();
          await expect(pagina.getByText('Gabriel fictício', { exact: true }).first()).toBeVisible();
        } else {
          assert.equal(resposta.status(), 200, JSON.stringify(corpo));
          assert.match(resposta.headers()['cache-control'] ?? '', /no-store/);
          assert.deepEqual(
            [
              ...new Set(corpo.dados.map((item: { paciente_id: string }) => item.paciente_id)),
            ].sort(),
            perfil.casos,
          );
          if (perfil.n === 2) {
            const outroNoMesmoCaso = corpo.dados.find(
              (item: { profissional_id: string }) => item.profissional_id === pessoa(4),
            );
            // A leitura de outro profissional do mesmo caso contém somente metadados operacionais.
            assert.equal(outroNoMesmoCaso?.paciente_id, p31);
            assert.deepEqual(Object.keys(outroNoMesmoCaso).sort(), [
              'fim',
              'id',
              'inicio',
              'observado_em',
              'paciente_id',
              'paciente_nome',
              'profissional_id',
              'profissional_nome',
              'tipo',
            ]);
            const excluido = await direto(`${consulta}&profissional_id=${pessoa(5)}`);
            assert.equal(excluido.status(), 200);
            assert.deepEqual((await excluido.json()).dados, []);
          }
          if (perfil.n !== 1)
            assert.equal((await direto(`${consulta}&paciente_id=${p32}`)).status(), 403);
          const ler = pagina.waitForResponse((r) => new URL(r.url()).pathname === '/api/agenda');
          await pagina.goto(`${origem}/#agenda`);
          assert.equal((await ler).status(), 200);
          await expect(
            pagina.getByRole('link', { name: 'Gabriel fictício' }).first(),
          ).toBeVisible();
          if (perfil.n === 1) {
            await expect(
              pagina.getByRole('link', { name: 'Marina fictícia' }).first(),
            ).toBeVisible();
            assert.equal((await direto(`${consulta}&profissional_id=${pessoa(4)}`)).status(), 200);
          }
          await expect(
            pagina.getByRole('heading', { name: 'Agenda', level: 2, exact: true }),
          ).toBeFocused();
          assert.ok(
            await pagina.evaluate(async () => {
              await document.fonts.ready;
              return (
                document.fonts.check('600 32px "Cormorant Garamond"') &&
                document.fonts.check('400 16px "DM Sans"')
              );
            }),
          );
        }
        assert.equal(
          await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
        );
        await pagina.screenshot({
          path: join(saida, `depois-${perfil.id}-${largura}.png`),
          animations: 'disabled',
        });
        if (perfil.n === 1) {
          await pagina.getByLabel('Caso', { exact: true }).selectOption(p32);
          await expect(pagina.getByRole('link', { name: 'Gabriel fictício' })).toHaveCount(0);
          await pagina.getByLabel('Profissional', { exact: true }).selectOption(pessoa(2));
          await expect(pagina.getByText('Nenhum turno com esses filtros')).toBeVisible();
          await pagina.getByLabel('Caso', { exact: true }).selectOption('');
          await pagina.getByLabel('Profissional', { exact: true }).selectOption('');
          await pagina.getByRole('button', { name: 'Lista' }).click();
          await expect(pagina.getByRole('link', { name: 'Marina fictícia' }).first()).toBeVisible();
          await pagina.getByRole('button', { name: 'Dia' }).click();
          const madrugada = pagina.locator(`[data-turno-id="${turnoNoturno}"]`);
          const esquecido = pagina.locator(`[data-turno-id="${turnoParaVerificar}"]`);
          await expect(madrugada).toContainText(/Desde.*22:00/);
          await expect(madrugada).toContainText(
            aindaEmCurso ? 'Turno aberto' : /Aberto há \d+ h, verificar/,
          );
          await expect(esquecido).toContainText(/Aberto há \d+ h, verificar/);
          await expect(esquecido).toHaveAttribute('data-verificar', 'true');
          await pagina.getByRole('button', { name: 'Semana' }).click();
          const hoje = pagina.locator('.agenda-operacao-dia').filter({
            has: pagina.locator(`time[datetime="${dia}"]`),
          });
          await expect(hoje.locator(`[data-turno-id="${turnoNoturno}"]`)).toBeVisible();
          if (ontem >= segunda) {
            await expect(madrugada).toHaveCount(2);
          }
          await pagina.getByRole('button', { name: 'Próximo período' }).click();
          await expect(pagina.getByText('Sem turnos neste período')).toBeVisible();
          await pagina.route('**/api/agenda?**', (rota) => rota.abort(), { times: 1 });
          await pagina.getByRole('button', { name: 'Período anterior' }).click();
          await expect(pagina.getByRole('alert')).toContainText(
            'Não foi possível carregar a Agenda',
          );
          await pagina.getByRole('button', { name: 'Tentar novamente' }).click();
          await expect(
            pagina.getByRole('link', { name: 'Gabriel fictício' }).first(),
          ).toBeVisible();
        }
        if (perfil.n === 4 && largura === 1440) {
          sql(`delete from auth.sessions where id='${sessao(4)}'`);
          assert.equal((await direto(consulta)).status(), 401);
        }
        if (perfil.n === 2 && largura === 1440) {
          sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
          revogado_por_usuario_id='${pessoa(1)}', motivo_revogacao_cifrado=motivo_concessao_cifrado
          where paciente_id='${p31}' and usuario_id='${pessoa(2)}'`);
          const revogado = await direto(consulta);
          assert.equal(revogado.status(), 200);
          assert.deepEqual((await revogado.json()).dados, []);
          assert.equal((await direto(`${consulta}&paciente_id=${p31}`)).status(), 403);
          await pagina.getByRole('button', { name: 'Próximo período' }).click();
          await pagina.getByRole('button', { name: 'Período anterior' }).click();
          await expect(pagina.getByText('Sem turnos neste período')).toBeVisible();
          sql(
            `update identidade.sessao set encerrada_em=clock_timestamp() where session_id='${sessao(2)}'`,
          );
          assert.equal((await direto(consulta)).status(), 401);
        }
        assert.deepEqual(falhas, []);
        console.log(`${perfil.id} ${largura}px: OK`);
      } catch (erro) {
        falhasDaMatriz.push(`${perfil.id} ${largura}px: ${String(erro)}`);
      } finally {
        await contexto.close();
      }
    }
  }
} finally {
  await navegador.close();
}
assert.deepEqual(falhasDaMatriz, []);
