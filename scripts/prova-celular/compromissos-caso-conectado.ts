// J5 e J6 (FR-104, FR-105): prova conectada na pilha local, com contas e dados fictícios.
// Cria compromissos pela rota real, confere o alcance por perfil (positivo e negativo),
// pede e decide remarcação e captura a Agenda da equipe e a Agenda da família.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { type APIRequestContext, chromium, expect } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const supabaseUrl = 'http://127.0.0.1:55421';
const origem = 'http://localhost:55427';
assert.equal(process.env.FFCM_SUPABASE_URL, supabaseUrl);
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const saida = process.env.FFCM_COMPROMISSOS_CAPTURAS;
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

sql(`
begin;
set local session_replication_role = replica;
update cadastro.paciente set nome_cifrado=${literal(JSON.stringify(nomeA))}, nome_preferencia_cifrado=null where id='${p31}';
update cadastro.paciente set nome_cifrado=${literal(JSON.stringify(nomeB))}, nome_preferencia_cifrado=null where id='${p32}';
${equipe.join('\n')}
set local session_replication_role = origin;
update identidade.configuracao_sistema set valor='true', exposicao='servidor'
  where chave in ('ffcm.portal_familia.ativo', 'ffcm.pacientes.ativo', 'ffcm.agenda_caso.ativo');
update identidade.sessao set encerrada_em=null where session_id='${sessao(4)}';
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(),paciente_id,'${pessoa(4)}','${pessoa(1)}',motivo_concessao_cifrado
  from cadastro.acesso_paciente where paciente_id='${p31}' and usuario_id='${pessoa(2)}' and revogada_em is null;
with registro as (
  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values(gen_random_uuid(),'${pessoa(1)}','api.editar_paciente','paciente','${p31}','permitido',gen_random_uuid())
    returning id
)
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
  select gen_random_uuid(), '${p31}', 1, 'ativo', '${pessoa(4)}', id, '${pessoa(1)}' from registro;
commit;
`);

// Datas: semana seguinte à atual, para que tudo fique a mais de 24 h.
const agora = new Date();
const fuso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });
const hoje = fuso.format(agora);
const deslocar = (base: string, dias: number) =>
  new Date(Date.parse(base) + dias * 86_400_000).toISOString().slice(0, 10);
const proximaSegunda = deslocar(hoje, 7 - ((new Date(hoje).getUTCDay() + 6) % 7));
const em = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`).toISOString();
const terca = deslocar(proximaSegunda, 1);
const quinta = deslocar(proximaSegunda, 3);
const consulta = (n: string) =>
  `/api/agenda/compromissos?${new URLSearchParams({ inicio: em(proximaSegunda, '00:00'), fim: em(deslocar(proximaSegunda, 7), '00:00') })}${n}`;

const navegador = await chromium.launch();
const contas = new Map<number, Awaited<ReturnType<typeof criarSessaoFicticia>>>();
async function conta(n: number, modo: 'google' | 'interno') {
  if (!contas.has(n))
    contas.set(
      n,
      await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n, {
        fluxo,
        ...(modo === 'interno' ? { metodoAuth: 'password' } : {}),
      }),
    );
  return contas.get(n) as Awaited<ReturnType<typeof criarSessaoFicticia>>;
}
async function abrir(n: number, modo: 'google' | 'interno', largura: number) {
  const c = await conta(n, modo);
  const contexto = await navegador.newContext({
    serviceWorkers: 'block',
    viewport: { width: largura, height: largura === 390 ? 844 : 900 },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  await contexto.addCookies([...c.cookies].map(([name, value]) => ({ name, value, url: origem })));
  await contexto.addInitScript(
    ({ modo, sid, fluxo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(`fluxo-${modo}`, fluxo);
      sessionStorage.setItem(`sessao-${modo}`, sid);
    },
    { modo, sid: sessao(n), fluxo },
  );
  return contexto;
}
const cabecalhos = (n: number) => ({ 'x-sessao': sessao(n), 'x-fluxo': fluxo, origin: origem });
const post = (req: APIRequestContext, n: number, caminho: string, data: unknown) =>
  req.post(`${origem}${caminho}`, { headers: cabecalhos(n), data });
const get = (req: APIRequestContext, n: number, caminho: string) =>
  req.get(`${origem}${caminho}`, { headers: cabecalhos(n) });

const A = crypto.randomUUID();
const B = crypto.randomUUID();
const C = crypto.randomUUID();
const D = crypto.randomUUID();
const pedido = crypto.randomUUID();
const resultados: string[] = [];
const registrar = (texto: string) => {
  resultados.push(texto);
  console.log(texto);
};

try {
  // 1. Escritas pela rota real (CM, profissional) e recusas.
  const cm = await abrir(4, 'google', 1440);
  const prof = await abrir(2, 'google', 1440);
  const fam = await abrir(6, 'interno', 390);
  const novo = (id: string, extra: Record<string, unknown>) => ({
    id,
    versao_id: crypto.randomUUID(),
    paciente_id: p31,
    tipo: 'sessao',
    modalidade: 'presencial',
    local: null,
    audiencia: 'equipe_e_familia',
    ...extra,
  });
  const criados = [
    await post(
      cm.request,
      4,
      '/api/agenda/compromissos',
      novo(A, {
        profissional_id: pessoa(2),
        inicio: em(terca, '10:00'),
        fim: em(terca, '11:00'),
        local: 'Consultório fictício',
      }),
    ),
    await post(
      cm.request,
      4,
      '/api/agenda/compromissos',
      novo(B, {
        tipo: 'reuniao',
        profissional_id: pessoa(4),
        inicio: em(terca, '14:00'),
        fim: em(terca, '15:00'),
        audiencia: 'equipe',
        modalidade: 'online',
      }),
    ),
    await post(
      prof.request,
      2,
      '/api/agenda/compromissos',
      novo(C, {
        tipo: 'visita',
        profissional_id: pessoa(2),
        inicio: em(quinta, '09:00'),
        fim: em(quinta, '10:30'),
        local: 'Casa da família',
      }),
    ),
    await post(
      cm.request,
      4,
      '/api/agenda/compromissos',
      novo(D, {
        tipo: 'consulta',
        profissional_id: pessoa(2),
        inicio: new Date(agora.getTime() + 20 * 3_600_000).toISOString(),
        fim: new Date(agora.getTime() + 21 * 3_600_000).toISOString(),
      }),
    ),
  ];
  for (const r of criados) assert.equal(r.status(), 200, await r.text());
  registrar(
    'Criação: CM para outro profissional, CM para si (só equipe), profissional para si: 200.',
  );

  const negativas = {
    'profissional cria em caso sem vínculo': await post(
      prof.request,
      2,
      '/api/agenda/compromissos',
      novo(crypto.randomUUID(), {
        paciente_id: p32,
        profissional_id: pessoa(2),
        inicio: em(terca, '08:00'),
        fim: em(terca, '09:00'),
      }),
    ),
    'profissional cria para colega': await post(
      prof.request,
      2,
      '/api/agenda/compromissos',
      novo(crypto.randomUUID(), {
        profissional_id: pessoa(4),
        inicio: em(terca, '08:00'),
        fim: em(terca, '09:00'),
      }),
    ),
    'profissional altera compromisso do colega': await post(
      prof.request,
      2,
      `/api/agenda/compromissos/${B}`,
      {
        versao_id: crypto.randomUUID(),
        versao_esperada: 1,
        situacao: 'previsto',
        tipo: 'reuniao',
        profissional_id: pessoa(4),
        inicio: em(terca, '15:00'),
        fim: em(terca, '16:00'),
        modalidade: 'online',
        local: null,
        audiencia: 'equipe',
      },
    ),
    'família lê a Agenda da equipe': await get(fam.request, 6, consulta('')),
    'família pede remarcação de compromisso da equipe': await post(
      fam.request,
      6,
      `/api/familiar/pacientes/${p31}/compromissos/${B}/remarcacao`,
      { pedido_id: crypto.randomUUID(), versao: 1, motivo: 'Teste.', sugestao_inicio: null },
    ),
    'família pede com menos de 24 h': await post(
      fam.request,
      6,
      `/api/familiar/pacientes/${p31}/compromissos/${D}/remarcacao`,
      { pedido_id: crypto.randomUUID(), versao: 1, motivo: 'Teste.', sugestao_inicio: null },
    ),
    'família de outro caso': await post(
      fam.request,
      6,
      `/api/familiar/pacientes/${p32}/compromissos/${A}/remarcacao`,
      { pedido_id: crypto.randomUUID(), versao: 1, motivo: 'Teste.', sugestao_inicio: null },
    ),
  };
  const esperado: Record<string, number[]> = {
    'profissional cria em caso sem vínculo': [403],
    'profissional cria para colega': [422],
    'profissional altera compromisso do colega': [403],
    'família lê a Agenda da equipe': [403],
    'família pede remarcação de compromisso da equipe': [403],
    'família pede com menos de 24 h': [409],
    'família de outro caso': [403],
  };
  for (const [caso, r] of Object.entries(negativas)) {
    assert.ok(esperado[caso]?.includes(r.status()), `${caso}: ${r.status()} ${await r.text()}`);
    registrar(`Negativa: ${caso}: ${r.status()}.`);
  }

  // Colega do caso: só horário, tipo e situação.
  const lidoProf = await (await get(prof.request, 2, consulta(''))).json();
  const alheio = lidoProf.dados.itens.find((i: { id: string }) => i.id === B);
  assert.deepEqual(Object.keys(alheio).sort(), [
    'completo',
    'fim',
    'id',
    'inicio',
    'paciente_id',
    'paciente_nome',
    'situacao',
    'tipo',
    'versao',
  ]);
  assert.equal(
    lidoProf.dados.itens.find((i: { id: string }) => i.id === A)?.local,
    'Consultório fictício',
  );
  registrar('Projeção do colega: só id, caso, horário, tipo, situação e versão.');

  const pedir = await post(
    fam.request,
    6,
    `/api/familiar/pacientes/${p31}/compromissos/${A}/remarcacao`,
    {
      pedido_id: pedido,
      versao: 1,
      motivo: 'Consulta médica no mesmo horário.',
      sugestao_inicio: em(terca, '16:00'),
    },
  );
  assert.equal(pedir.status(), 200, await pedir.text());
  registrar('Família pede remarcação com mais de 24 h: 200 e pedido aberto.');
  const filaProf = await (await get(prof.request, 2, '/api/agenda/remarcacoes')).json();
  assert.deepEqual(filaProf.dados.itens, []);
  const filaCm = await (await get(cm.request, 4, '/api/agenda/remarcacoes')).json();
  assert.equal(filaCm.dados.itens[0]?.motivo, 'Consulta médica no mesmo horário.');
  registrar(
    'Fila de remarcação: CM vê o pedido com o motivo; profissional sem gestão vê fila vazia.',
  );
  await Promise.all([cm.close(), prof.close(), fam.close()]);

  // 2. Capturas por perfil.
  const perfis = [
    { id: 'administradora', n: 1, modo: 'google' },
    { id: 'case-manager', n: 4, modo: 'google' },
    { id: 'profissional', n: 2, modo: 'google' },
    { id: 'familia', n: 6, modo: 'interno' },
  ] as const;
  for (const perfil of perfis) {
    for (const largura of [390, 1440]) {
      const contexto = await abrir(perfil.n, perfil.modo, largura);
      const pagina = await contexto.newPage();
      pagina.setDefaultTimeout(15_000);
      const falhas: string[] = [];
      pagina.on('pageerror', (erro) => falhas.push(erro.message));
      try {
        if (perfil.id === 'familia') {
          await pagina.goto(`${origem}/#paciente/${p31}/agenda-familiar`);
          await expect(
            pagina.getByText('Pedido de remarcação enviado', { exact: false }),
          ).toBeVisible();
          await expect(pagina.getByText(/Casa da família/)).toBeVisible();
          await expect(pagina.getByRole('button', { name: 'Pedir remarcação' })).toHaveCount(1);
          await expect(pagina.getByText(/Online/)).toHaveCount(0);
          await expect(pagina.getByText(/Faltam menos de 24 horas/)).toBeVisible();
        } else {
          await pagina.goto(`${origem}/#agenda`);
          await pagina.getByRole('button', { name: 'Próximo período' }).click();
          await expect(pagina.locator(`[data-compromisso-id="${A}"]`)).toBeVisible();
          if (perfil.n === 2) {
            await expect(pagina.locator(`[data-compromisso-id="${B}"]`)).toContainText(
              'Compromisso de colega',
            );
            await expect(pagina.getByText('Pedidos de remarcação')).toHaveCount(0);
          } else {
            await expect(pagina.getByText('Pedidos de remarcação')).toBeVisible();
            await expect(pagina.locator(`[data-compromisso-id="${A}"]`)).toContainText(
              'Remarcação pedida',
            );
          }
        }
        assert.ok(
          await pagina.evaluate(async () => {
            await document.fonts.ready;
            return (
              document.fonts.check('600 32px "Cormorant Garamond"') &&
              document.fonts.check('400 16px "DM Sans"')
            );
          }),
        );
        assert.equal(
          await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
        );
        await pagina.screenshot({
          path: join(saida, `depois-${perfil.id}-${largura}.png`),
          animations: 'disabled',
        });
        if (perfil.n === 4) {
          await pagina.getByRole('button', { name: /Novo compromisso/ }).click();
          await expect(pagina.getByRole('dialog')).toBeVisible();
          await pagina.screenshot({
            path: join(saida, `depois-novo-compromisso-${largura}.png`),
            animations: 'disabled',
          });
          await pagina.getByRole('button', { name: 'Voltar' }).click();
          await pagina.getByRole('button', { name: 'Remarcar' }).click();
          await pagina.screenshot({
            path: join(saida, `depois-remarcar-${largura}.png`),
            animations: 'disabled',
          });
          await pagina.getByRole('button', { name: 'Voltar' }).click();
        }
        if (perfil.id === 'familia') {
          await pagina.getByRole('button', { name: 'Pedir remarcação' }).click();
          await expect(pagina.getByRole('dialog')).toBeVisible();
          await pagina.screenshot({
            path: join(saida, `depois-familia-pedido-${largura}.png`),
            animations: 'disabled',
          });
          await pagina.getByRole('button', { name: 'Voltar' }).click();
        }
        assert.deepEqual(falhas, []);
        registrar(`Tela ${perfil.id} ${largura}px: OK.`);
      } finally {
        await contexto.close();
      }
    }
  }

  // 3. CM aceita: nova versão; a família vê o novo horário.
  const cm2 = await abrir(4, 'google', 1440);
  const aceite = await post(cm2.request, 4, `/api/agenda/remarcacoes/${pedido}`, {
    decisao: 'aceitar',
    versao_id: crypto.randomUUID(),
    inicio: em(terca, '16:00'),
    fim: em(terca, '17:00'),
  });
  assert.equal(aceite.status(), 200, await aceite.text());
  assert.equal((await aceite.json()).dados.versao, 2);
  assert.equal(
    sql(`select count(*) from cadastro.compromisso_caso_versao where compromisso_id='${A}'`),
    '2',
  );
  const depoisDoAceite = await (await get(cm2.request, 4, consulta(''))).json();
  assert.equal(
    depoisDoAceite.dados.itens.find((i: { id: string }) => i.id === A)?.local,
    'Consultório fictício',
  );
  await cm2.close();
  const fam2 = await abrir(6, 'interno', 390);
  const pagina = await fam2.newPage();
  await pagina.goto(`${origem}/#paciente/${p31}/agenda-familiar`);
  await expect(pagina.getByText('Remarcação aceita', { exact: false })).toBeVisible();
  await expect(pagina.getByText(/Consultório fictício/)).toBeVisible();
  await pagina.screenshot({
    path: join(saida, 'depois-familia-aceita-390.png'),
    animations: 'disabled',
  });
  await fam2.close();
  registrar(
    'Aceite do CM: versão 2, anterior preservada, local mantido, família vê o novo horário.',
  );

  // 5. Decisão de 07/12/2026: pedido aberto que chega ao início do compromisso expira sem
  // resposta. Só quem pediu recebe o aviso (sino e aparelho); quem gere o caso vê na fila.
  const E = crypto.randomUUID();
  const pedidoE = crypto.randomUUID();
  const motivoE = await cifra.cifrar('Motivo fictício', {
    tabela: 'cadastro.pedido_remarcacao',
    registro_id: pedidoE,
    campo: 'motivo',
    formato: 1,
  });
  const aparelho = (n: number) =>
    `insert into identidade.inscricao_aparelho(usuario_id,sessao_id,endpoint,p256dh,segredo)
      values('${pessoa(n)}','${sessao(n)}','https://fcm.googleapis.com/fcm/send/prova-${n}','B${'A'.repeat(86)}','${'Q'.repeat(22)}')
      on conflict (endpoint) do nothing;`;
  sql(`
begin;
update identidade.configuracao_sistema set valor='true' where chave='ffcm.avisos_aparelho.ativo';
${[2, 4, 6, 7].map(aparelho).join('\n')}
insert into cadastro.compromisso_caso(id,paciente_id,criado_por_usuario_id) values('${E}','${p31}','${pessoa(4)}');
insert into cadastro.compromisso_caso_versao(id,compromisso_id,paciente_id,versao,tipo,profissional_usuario_id,
  inicio,fim,modalidade,audiencia,situacao,autor_usuario_id)
  values(gen_random_uuid(),'${E}','${p31}',1,'consulta','${pessoa(2)}',now()-interval '30 minutes',
    now()+interval '30 minutes','online','equipe_e_familia','previsto','${pessoa(4)}');
insert into cadastro.pedido_remarcacao(id,compromisso_id,paciente_id,versao_compromisso,solicitante_usuario_id,motivo_cifrado,criado_em)
  values('${pedidoE}','${E}','${p31}',1,'${pessoa(6)}',${literal(JSON.stringify(motivoE))},now()-interval '2 days');
delete from operacao.aviso_aparelho_fila;
commit;`);
  assert.equal(sql('select operacao.remarcacoes_expirar()'), '1');
  assert.equal(
    sql(`select estado from cadastro.pedido_remarcacao where id='${pedidoE}'`),
    'sem_resposta',
  );
  assert.equal(
    sql(
      `select string_agg(usuario_id || ' ' || tipo || ' ' || rota, ',') from operacao.aviso_aparelho_fila`,
    ),
    `${pessoa(6)} remarcacao_expirada #paciente/${p31}/agenda-familiar/${E}`,
  );
  assert.equal(sql('select operacao.remarcacoes_expirar()'), '0');
  registrar(
    'Expiração sem resposta: pedido vira sem_resposta; só a família que pediu entra na fila do aparelho.',
  );

  const famE = await abrir(6, 'interno', 1440);
  const sinoE = await (await get(famE.request, 6, `/api/familiar/pacientes/${p31}/avisos`)).json();
  assert.ok(
    sinoE.dados.itens.some(
      (i: { tipo: string; origem_id: string; lido: boolean }) =>
        i.tipo === 'remarcacao_expirada' && i.origem_id === pedidoE && !i.lido,
    ),
    JSON.stringify(sinoE),
  );
  await famE.close();
  const outraFamilia = await abrir(7, 'interno', 1440);
  const sinoAlheio = await get(outraFamilia.request, 7, `/api/familiar/pacientes/${p31}/avisos`);
  assert.equal(sinoAlheio.status(), 403);
  await outraFamilia.close();
  const profE = await abrir(2, 'google', 1440);
  const filaProfE = await (await get(profE.request, 2, '/api/agenda/remarcacoes')).json();
  assert.deepEqual(filaProfE.dados.expirados, []);
  await profE.close();
  registrar(
    'Sino: a família que pediu vê o aviso; família de outro caso 403; profissional sem gestão não vê.',
  );

  for (const largura of [390, 1440]) {
    const fam = await abrir(6, 'interno', largura);
    const pagina = await fam.newPage();
    pagina.setDefaultTimeout(20_000);
    await pagina.goto(`${origem}/#paciente/${p31}/agenda-familiar`);
    await expect(
      pagina.getByText('Seu pedido de remarcação expirou sem resposta da equipe.'),
    ).toBeVisible();
    await pagina.screenshot({
      path: join(saida, `sem-resposta-familia-agenda-${largura}.png`),
      animations: 'disabled',
    });
    // O sino fica no Portal da família (seção "Dados da pessoa acompanhada").
    await pagina.goto(`${origem}/#paciente/${p31}/dados`);
    await pagina.getByRole('button', { name: /^Avisos \d+ não lidos?$/ }).click();
    const sino = pagina.getByRole('region', { name: 'Central de avisos' });
    await expect(
      sino.getByText('Seu pedido de remarcação expirou sem resposta', { exact: true }),
    ).toBeVisible();
    await expect(sino.getByRole('link', { name: 'Ver agenda' }).first()).toBeVisible();
    await pagina.screenshot({
      path: join(saida, `sem-resposta-familia-sino-${largura}.png`),
      animations: 'disabled',
    });
    await fam.close();

    const cm = await abrir(4, 'google', largura);
    const paginaCm = await cm.newPage();
    paginaCm.setDefaultTimeout(20_000);
    await paginaCm.goto(`${origem}/#agenda`);
    const expiradosCm = paginaCm.getByRole('list', {
      name: 'Expiraram sem resposta (últimos 7 dias)',
    });
    await expect(expiradosCm.locator(`[data-pedido-id="${pedidoE}"]`)).toContainText(
      'Gabriel fictício',
    );
    await expiradosCm.scrollIntoViewIfNeeded();
    await paginaCm.screenshot({
      path: join(saida, `sem-resposta-cm-agenda-${largura}.png`),
      animations: 'disabled',
    });
    assert.equal(
      await paginaCm.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await cm.close();
  }
  registrar('Telas sem resposta: agenda e sino da família, fila do CM, a 390 e 1440 px.');

  // 4. Revogação: o profissional perde a leitura do caso.
  sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(), revogado_por_usuario_id='${pessoa(1)}',
    motivo_revogacao_cifrado=motivo_concessao_cifrado where paciente_id='${p31}' and usuario_id='${pessoa(2)}'`);
  const prof2 = await abrir(2, 'google', 1440);
  const revogado = await get(prof2.request, 2, consulta(`&paciente_id=${p31}`));
  assert.equal(revogado.status(), 403);
  await prof2.close();
  registrar('Revogação: profissional recebe 403 no caso.');
} finally {
  await navegador.close();
}
console.log(`\n${resultados.length} verificações registradas.`);
