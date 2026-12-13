import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_SERVIDOR_LOCAL_PORTA: porta,
  FFCM_PILHA_PROJETO: projeto,
  FFCM_PRIMEIRO_PLANO_EVIDENCIAS: evidencias,
} = process.env;
assert.ok(supabaseUrl && anon && segredoJwt && porta && projeto);
assert.match(supabaseUrl, /^http:\/\/127\.0\.0\.1:554\d\d\/$|^http:\/\/127\.0\.0\.1:554\d\d$/);
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);
const origem = `http://localhost:${porta}`;
const caso = '40000000-0000-4000-8000-000000000031';
const legado = '40000000-0000-4000-8000-000000000032';
const vinculo = '50000000-0000-4000-8000-000000000036';
const vinculoCm = '50000000-0000-4000-8000-000000000032';
const novoVinculoCm = '50000000-0000-4000-8000-000000000044';
const objetivoId = '60000000-0000-4000-8000-000000000041';
const registroId = '61000000-0000-4000-8000-000000000041';
const outroObjetivo = '60000000-0000-4000-8000-000000000042';
const outroRegistro = '61000000-0000-4000-8000-000000000042';
const registroRevisto = '61000000-0000-4000-8000-000000000043';
const plano = (id = caso) => `/api/pacientes/${id}/plano`;
const adocao = (id = caso) => `${plano(id)}/primeiro-compartilhamento`;
const sino = (id = caso) => `/api/familiar/pacientes/${id}/avisos`;
const portal = `/api/familiar/pacientes/${caso}/portal`;
const nomeCaso = 'Gabriel Fictício';
const objetivo = {
  descricao: 'Organizar os materiais da manhã',
  area: 'Rotina',
  responsavel: 'Equipe fictícia',
  situacaoInicial: 'Já separa dois materiais com apoio.',
  observacaoProgresso: 'A família informou uma preferência.',
  dataRevisao: '2026-12-20',
  estado: 'em andamento',
};
const clienteBanco = [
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
];
const banco = (entrada: string) =>
  execFileSync('docker', clienteBanco, { input: entrada, encoding: 'utf8' }).trim();
const literal = (valor: string) => `'${valor.replaceAll("'", "''")}'`;
const chave = (ref: string) =>
  new Uint8Array(
    Buffer.from(
      banco(`select decrypted_secret from vault.decrypted_secrets where name = ${literal(ref)}`),
      'base64',
    ),
  );
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
  chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
});
async function cifrar(paciente_id: string, objetivo_id: string, registro_id: string, versao = 1) {
  return literal(
    JSON.stringify(
      await cifra.cifrar(
        JSON.stringify({
          objetivo,
          ator_usuario_id: pessoa(2),
          data: '2026-12-10T12:00:00.000Z',
          ...(versao > 1 && { motivo: 'Ajuste concorrente fictício' }),
        }),
        {
          tabela: 'cadastro.objetivo_cuidado_versao',
          paciente_id,
          objetivo_id,
          registro_id,
          versao,
          campo: 'conteudo',
          formato: 1,
        },
      ),
    ),
  );
}
banco(`
  begin;
  delete from identidade.configuracao_sistema where chave = 'ffcm.plano.ativo';
  update identidade.configuracao_sistema set valor = 'true'
    where chave in ('ffcm.portal_familia.ativo', 'ffcm.campo_extra_plano.ativo',
      'ffcm.plano.aprovacao_objetivo_ativa', 'ffcm.pacientes.ativo');
  set local session_replication_role = replica;
  update cadastro.paciente set nome_cifrado = ${literal(
    JSON.stringify(
      await cifra.cifrar(nomeCaso, {
        tabela: 'cadastro.paciente',
        registro_id: caso,
        campo: 'nome',
        formato: 1,
      }),
    ),
  )} where id = '${caso}';
  set local session_replication_role = origin;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values ('45000000-0000-4000-8000-000000000041', '${pessoa(1)}', 'fixture.primeiro_plano',
      'paciente', '${caso}', 'permitido', gen_random_uuid());
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id,criado_em)
    values (gen_random_uuid(),'${caso}',1,'ativo','${pessoa(2)}','45000000-0000-4000-8000-000000000041','${pessoa(1)}',now());
  insert into cadastro.objetivo_cuidado(id,paciente_id) values ('${objetivoId}','${caso}'), ('${outroObjetivo}','${legado}');
  insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,conteudo_cifrado,criado_por_usuario_id,visibilidade)
    values ('${registroId}','${objetivoId}',1,${await cifrar(caso, objetivoId, registroId)},'${pessoa(2)}','interna'),
      ('${outroRegistro}','${outroObjetivo}',1,${await cifrar(legado, outroObjetivo, outroRegistro)},'${pessoa(2)}','publica');
  commit;
`);

const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const contas = new Map(
  await Promise.all(
    [1, 2, 6, 7, 8].map(
      async (n) =>
        [
          n,
          await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n, {
            fluxo,
            metodoAuth: n >= 6 ? 'password' : 'oauth',
          }),
        ] as const,
    ),
  ),
);

async function chamar(
  n: number,
  caminho: string,
  metodo = 'GET',
  corpo?: object,
  chave = crypto.randomUUID(),
  novoSino = true,
) {
  assert.ok(caminho.startsWith('/api/'));
  const conta = contas.get(n);
  assert.ok(conta);
  const resposta = await fetch(origem + caminho, {
    method: metodo,
    headers: {
      cookie: conta.cabecalhoCookie,
      origin: origem,
      'x-sessao': sessao(n),
      'x-fluxo': fluxo,
      ...(novoSino ? { 'x-ffcm-avisos-plano': '1' } : {}),
      ...(corpo ? { 'content-type': 'application/json', 'x-chave-idempotencia': chave } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });
  return { status: resposta.status, dados: await resposta.json() };
}
async function confirmar(status: number, ...args: Parameters<typeof chamar>) {
  const resposta = await chamar(...args);
  assert.equal(
    resposta.status,
    status,
    `${args[0]} ${args[2] ?? 'GET'} ${args[1]} ${JSON.stringify(resposta.dados.erro ?? {})}`,
  );
  return resposta.dados.dados;
}

const patch = `${plano()}/${objetivoId}`;
const legadoPatch = `${plano(legado)}/${outroObjetivo}`;
assert.equal((await confirmar(200, 7, plano(legado))).itens.length, 1);
await confirmar(403, 1, adocao(legado), 'POST', {});
banco(`insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
  values (gen_random_uuid(),'ffcm.plano.ativo','true','booleano','Plano fictício','servidor');`);
assert.equal((await confirmar(200, 1, adocao(legado), 'POST', {})).estado, 'legado');
assert.equal(
  (
    await confirmar(200, 1, legadoPatch, 'PATCH', {
      versao_esperada: 1,
      objetivo,
      motivo: 'Ajuste legado',
      visibilidade: 'publica',
    })
  ).versao,
  2,
);
assert.equal((await confirmar(200, 7, sino(legado))).itens.length, 0);
assert.equal((await confirmar(200, 6, plano())).itens.length, 0);
assert.equal((await confirmar(200, 6, sino())).itens.length, 0);
await confirmar(403, 6, adocao(), 'POST', {});
assert.equal((await confirmar(200, 2, adocao())).pode_publicar, false);
await confirmar(403, 2, adocao(), 'POST', {});
banco(`insert into identidade.aprovador_plano_cuidado (usuario_id, ativo, versao, criado_por_usuario_id)
  values ('${pessoa(2)}', true, 1, '${pessoa(1)}');`);
assert.equal((await confirmar(200, 2, adocao())).pode_publicar, true);
assert.equal((await confirmar(200, 2, adocao(), 'POST', {})).estado, 'preparando');
await confirmar(403, 1, patch, 'PATCH', {
  versao_esperada: 1,
  objetivo,
  motivo: 'Tentativa sem aprovação',
  visibilidade: 'publica',
});
await confirmar(409, 1, patch, 'PATCH', { versao_esperada: 1, registro_aprovado_id: registroId });
const aprovar = (ator: number, registro_id: string) =>
  confirmar(200, ator, '/api/plano/aprovar-objetivo', 'POST', { registro_id });
assert.equal((await aprovar(2, registroId)).aprovador_usuario_id, pessoa(2));
// A publicação lê a versão aprovada e então espera o lock da escrita. O caso ganha
// uma nova versão enquanto a operação está bloqueada na outra conexão.
const cifraRevista = await cifrar(caso, objetivoId, registroRevisto, 2);
const editor = spawn('docker', clienteBanco, { stdio: ['pipe', 'pipe', 'inherit'] });
const terminouEditor = once(editor, 'exit');
try {
  const bloqueou = once(editor.stdout, 'data', { signal: AbortSignal.timeout(8_000) });
  editor.stdin.write(`begin; set local application_name = 'primeiro_plano_editor';
    select id from cadastro.paciente where id = '${caso}' for update;\n`);
  assert.equal(String((await bloqueou)[0]).trim(), caso);
  const publicacaoEmEspera = chamar(2, patch, 'PATCH', {
    versao_esperada: 1,
    registro_aprovado_id: registroId,
  });
  let escritaBloqueada = false;
  for (let tentativa = 0; tentativa < 30 && !escritaBloqueada; tentativa++) {
    escritaBloqueada =
      banco(`select exists (
      select 1 from pg_stat_activity a join pg_stat_activity b on b.pid = any(pg_blocking_pids(a.pid))
      where a.wait_event_type = 'Lock' and a.query like '%plano_cuidado_privado%'
        and b.application_name = 'primeiro_plano_editor');`) === 't';
    if (!escritaBloqueada) await setTimeout(25);
  }
  if (escritaBloqueada)
    editor.stdin.end(`insert into cadastro.objetivo_cuidado_versao
      (id,objetivo_id,versao,versao_esperada,conteudo_cifrado,criado_por_usuario_id,visibilidade)
      values ('${registroRevisto}','${objetivoId}',2,1,${cifraRevista},'${pessoa(2)}','interna'); commit;\n`);
  else editor.stdin.end('rollback;\n');
  const resultado = await publicacaoEmEspera;
  assert.ok(escritaBloqueada, 'A publicação não aguardou a edição concorrente');
  assert.equal((await terminouEditor)[0], 0);
  assert.equal(resultado.status, 409, 'A aprovação obsoleta não pode ser publicada');
  assert.equal(resultado.dados.erro.codigo, 'conflito_versao');
} finally {
  if (!editor.stdin.writableEnded) editor.stdin.end();
  await terminouEditor.catch(() => undefined);
}
await aprovar(1, registroRevisto);
await confirmar(403, 1, legadoPatch, 'PATCH', {
  versao_esperada: 2,
  registro_aprovado_id: registroRevisto,
});
assert.equal((await confirmar(200, 6, sino())).itens.length, 0);
const comando = { versao_esperada: 2, registro_aprovado_id: registroRevisto };
const comandoObsoleto = { versao_esperada: 1, registro_aprovado_id: registroId };
banco(`update identidade.aprovador_plano_cuidado set ativo = false, versao = versao + 1
  where usuario_id = '${pessoa(2)}';`);
await confirmar(403, 2, patch, 'PATCH', comando);
await confirmar(403, 2, patch, 'PATCH', comandoObsoleto);
assert.equal((await confirmar(200, 2, plano())).itens[0].registro_id, registroRevisto);
assert.equal((await confirmar(200, 2, adocao())).pode_publicar, false);
banco(`update identidade.aprovador_plano_cuidado set ativo = true, versao = versao + 1
  where usuario_id = '${pessoa(2)}';`);
function revogar(id: string) {
  banco(`begin;
    set local session_replication_role = replica;
    update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = '${pessoa(1)}',
      motivo_revogacao_cifrado = motivo_concessao_cifrado, versao = versao + 1 where id = '${id}';
    commit;`);
}
revogar(vinculoCm);
await confirmar(403, 2, patch, 'PATCH', comando);
await confirmar(403, 2, plano());
banco(`begin;
  set local session_replication_role = replica;
  insert into cadastro.acesso_paciente (id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    select '${novoVinculoCm}',paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado
    from cadastro.acesso_paciente where id = '${vinculoCm}';
  commit;`);
assert.equal((await confirmar(200, 2, adocao())).pode_publicar, true);
const chaves = [crypto.randomUUID(), crypto.randomUUID()];
const concorrentes = await Promise.all(
  chaves.map((chave) => chamar(2, patch, 'PATCH', comando, chave)),
);
assert.deepEqual(concorrentes.map((x) => x.status).sort(), [200, 409]);
assert.equal(concorrentes.find((x) => x.status === 409)?.dados.erro.codigo, 'conflito_versao');
const vitoriosa = concorrentes.findIndex((x) => x.status === 200);
const publicado = concorrentes[vitoriosa].dados.dados;
const replay = await confirmar(200, 2, patch, 'PATCH', comando, chaves[vitoriosa]);
assert.equal(replay.registro_id, publicado.registro_id);
assert.equal(publicado.versao, 3);
assert.equal(
  banco(`select a.aprovador_usuario_id::text || '|' || p.publicado_por::text
  from cadastro.primeiro_plano_familiar p join cadastro.objetivo_cuidado_aprovacao a on a.id = p.aprovacao_id
  where p.paciente_id = '${caso}' and p.registro_publicado_id = '${publicado.registro_id}';`),
  `${pessoa(1)}|${pessoa(2)}`,
);
for (const familia of [6, 8]) {
  const lidos = await confirmar(200, familia, plano());
  assert.equal(lidos.itens.length, 1);
  assert.deepEqual(lidos.itens[0].objetivo, objetivo);
  assert.equal(lidos.itens[0].registro_id, publicado.registro_id);
  const avisos = await confirmar(200, familia, sino());
  assert.deepEqual(
    avisos.itens.map((item: { tipo: string }) => item.tipo),
    ['plano_compartilhado'],
  );
}
assert.equal((await confirmar(200, 6, sino(), 'GET', undefined, undefined, false)).itens.length, 0);
assert.equal((await confirmar(200, 8, sino(legado))).itens.length, 0);
await confirmar(403, 7, sino());
await confirmar(403, 7, plano());
const { tipo, origem_id, versao } = (await confirmar(200, 6, sino())).itens[0];
const marca = { tipo, origem_id, versao };
assert.equal((await confirmar(200, 6, sino(), 'POST', marca)).itens[0].lido, true);
assert.equal((await confirmar(200, 8, sino())).itens[0].lido, false);
await confirmar(200, 6, portal);
if (evidencias) await provarAvisoNoChromium(evidencias);
banco(
  "update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.portal_familia.ativo';",
);
await confirmar(404, 6, portal);
await confirmar(404, 6, sino());
await confirmar(404, 6, sino(), 'POST', marca);
assert.deepEqual(
  (await confirmar(200, 6, plano())).itens.map((x: { registro_id: string }) => x.registro_id),
  [publicado.registro_id],
);
await confirmar(403, 7, plano());
if (evidencias) await provarAvisoNoChromium(evidencias, false);
banco(
  "update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.portal_familia.ativo';",
);
await confirmar(200, 2, `/api/revisoes-plano/${caso}`, 'POST', { acao: 'registrar', versao: 0 });
assert.deepEqual(
  (await confirmar(200, 6, sino())).itens.map((x: { tipo: string }) => x.tipo).sort(),
  ['plano_compartilhado', 'plano_revisado'],
);
assert.deepEqual(
  (await confirmar(200, 6, sino(), 'GET', undefined, undefined, false)).itens.map(
    (x: { tipo: string }) => x.tipo,
  ),
  ['plano_revisado'],
);

revogar(vinculo);
await confirmar(403, 6, sino());
await confirmar(403, 6, plano());
await confirmar(403, 6, sino(), 'POST', marca);
await confirmar(200, 1, patch, 'PATCH', {
  versao_esperada: 3,
  objetivo,
  motivo: 'Retirada do compartilhamento',
  visibilidade: 'interna',
});
assert.equal((await confirmar(200, 8, plano())).itens.length, 0);
assert.equal((await confirmar(200, 8, sino())).itens.length, 0);
await confirmar(403, 8, sino(), 'POST', marca);
console.log('PRIMEIRO_PLANO_HTTP_OK');

async function provarAvisoNoChromium(saida: string, portalAtivo = true) {
  const { chromium, expect } = await import('@playwright/test');
  const conta = contas.get(6);
  assert.ok(conta);
  mkdirSync(saida, { recursive: true });
  const navegador = await chromium.launch();
  try {
    for (const largura of portalAtivo ? [390, 1440] : [390]) {
      const contexto = await navegador.newContext({
        viewport: { width: largura, height: largura === 390 ? 844 : 900 },
        locale: 'pt-BR',
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      try {
        await contexto.route('**/*', (rota) =>
          new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
        );
        await contexto.addCookies(
          [...conta.cookies].map(([name, value]) => ({
            name,
            value,
            url: origem,
          })),
        );
        await contexto.addInitScript(
          ({ sessaoId, fluxoId }) => {
            sessionStorage.setItem('modo-acesso', 'interno');
            sessionStorage.setItem('sessao-interno', sessaoId);
            sessionStorage.setItem('fluxo-interno', fluxoId);
          },
          { sessaoId: sessao(6), fluxoId: fluxo },
        );
        const pagina = await contexto.newPage();
        await pagina.goto(`${origem}/#paciente/${caso}/dados`);
        if (!portalAtivo) {
          await expect(
            pagina.getByRole('heading', { name: 'Dados da pessoa acompanhada' }),
          ).toBeVisible();
          await expect(pagina.getByRole('button', { name: /^Avisos/ })).toHaveCount(0);
          await pagina.goto(`${origem}/#paciente/${caso}/plano`);
          await expect(pagina.getByText(objetivo.descricao, { exact: true })).toBeVisible();
          await pagina.screenshot({
            path: join(saida, 'plano-com-portal-desativado-390.png'),
            animations: 'disabled',
          });
          continue;
        }
        const abrirSino = pagina.getByRole('button', { name: 'Avisos', exact: true });
        await abrirSino.focus();
        await expect(abrirSino).toBeFocused();
        await abrirSino.press('Enter');
        const central = pagina.getByRole('region', { name: 'Central de avisos' });
        await expect(central.getByText('A equipe compartilhou o plano de cuidado')).toBeVisible();
        const link = central.getByRole('link', { name: 'Ver plano' });
        for (
          let passo = 0;
          passo < 8 && !(await link.evaluate((el) => el === document.activeElement));
          passo++
        )
          await pagina.keyboard.press('Tab');
        await expect(link).toBeFocused();
        await pagina.screenshot({
          path: join(saida, `aviso-${largura}.png`),
          animations: 'disabled',
        });
        await link.click();
        await expect(pagina).toHaveURL(`${origem}/#paciente/${caso}/plano`);
        await expect(pagina.getByRole('heading', { name: 'Plano de cuidado' })).toBeVisible();
        await expect(pagina.getByText(objetivo.descricao, { exact: true })).toBeVisible();
        assert.ok(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await pagina.screenshot({
          path: join(saida, `plano-${largura}.png`),
          animations: 'disabled',
        });
      } finally {
        await contexto.close();
      }
    }
  } finally {
    await navegador.close();
  }
  console.log(
    portalAtivo
      ? 'PRIMEIRO_PLANO_CHROMIUM_390_1440_OK'
      : 'PRIMEIRO_PLANO_CHROMIUM_PORTAL_FECHADO_OK',
  );
}
