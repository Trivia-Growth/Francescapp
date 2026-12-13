import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import { caminhosFotoPerfil } from '../../packages/contracts/src/foto-perfil.ts';
import { webpValido } from '../../packages/contracts/src/retrato-webp.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';
import { miniaturaVp8Incompleta } from '../prova-celular/fixtures/foto-perfil.ts';

const {
  FFCM_APP_ORIGIN: origem,
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_PILHA_PROJETO: projeto,
  FFCM_PROVA_EDGE_BASE: edge,
} = process.env;
assert.ok(origem && supabaseUrl && anon && segredoJwt && projeto && edge);
assert.equal(new URL(origem).hostname, 'localhost');
assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1');
assert.equal(new URL(edge).hostname, '127.0.0.1');
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);

const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const foto = readFileSync(
  new URL('../prova-celular/fixtures/retrato-familia-ficticio.webp', import.meta.url),
).toString('base64');
const fotoMaior = readFileSync(
  new URL('../prova-celular/fixtures/foto-perfil-ruido-144.webp', import.meta.url),
).toString('base64');
const sql = (entrada) =>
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

sql(`insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
  values (gen_random_uuid(),'ffcm.cadastro.edicao_ativa','true','booleano','Fixture de foto','servidor'),
         (gen_random_uuid(),'ffcm.equipe.consulta_ativa','true','booleano','Fixture de equipe','servidor')
  on conflict (chave) do update set valor='true';`);

const fluxo = 'A'.repeat(22);
const contas = new Map();
const ambiente = { supabaseUrl, anon, segredoJwt };
for (const n of [1, 2]) {
  const conta = await criarSessaoFicticia(ambiente, n, { fluxo });
  contas.set(n, conta);
}
const familia = await criarSessaoFicticia(ambiente, 8, { fluxo, metodoAuth: 'password' });
contas.set(8, familia);
const propria = caminhosFotoPerfil.propria;
const equipe = (n) => caminhosFotoPerfil.equipe.replace(':usuario_id', pessoa(n));
const paciente = (id) => caminhosFotoPerfil.paciente.replace(':paciente_id', id);
const comando = (revisao_esperada, foto) => ({
  operacao_id: crypto.randomUUID(),
  revisao_esperada,
  foto,
});

async function pedir(n, caminho, esperado, corpo) {
  const resposta = await fetch(`${origem}${caminho}`, {
    method: corpo === undefined ? 'GET' : 'PUT',
    headers: {
      Cookie: contas.get(n).cabecalhoCookie,
      'X-Sessao': sessao(n),
      'X-Fluxo': fluxo,
      Origin: origem,
      'Content-Type': 'application/json',
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    signal: AbortSignal.timeout(15_000),
  });
  const envelope = await resposta.json();
  assert.equal(
    resposta.status,
    esperado,
    `${caminho} papel ${n}, código ${envelope.erro?.codigo ?? 'ok'}`,
  );
  assert.equal(resposta.headers.get('cache-control'), 'private, no-store');
  if (esperado !== 200) assert.equal(envelope.dados, undefined);
  return envelope.dados;
}

assert.deepEqual(await pedir(2, propria, 200), { revisao: null, foto: null });
const semProxy = await fetch(`${edge}/api${propria}`, {
  headers: {
    Cookie: contas.get(2).cabecalhoCookie,
    'X-Sessao': sessao(2),
    'X-Fluxo': fluxo,
  },
  signal: AbortSignal.timeout(15_000),
});
assert.equal(semProxy.status, 404);
assert.equal((await semProxy.json()).erro?.codigo, 'nao_encontrado');
const primeira = comando(null, foto);
assert.equal((await pedir(2, propria, 200, primeira)).foto, foto);
assert.equal((await pedir(2, propria, 200, primeira)).revisao, primeira.operacao_id);
await pedir(2, equipe(1), 403);
assert.equal((await pedir(1, equipe(2), 200)).foto, foto);
const remover = comando(primeira.operacao_id, null);
assert.equal((await pedir(1, equipe(2), 200, remover)).foto, null);
await pedir(2, propria, 409, primeira);
assert.equal((await pedir(2, propria, 200)).foto, null);

assert.deepEqual(await pedir(1, paciente(caso), 200), { revisao: null, foto: null });
const doCaso = comando(null, foto);
assert.equal((await pedir(1, paciente(caso), 200, doCaso)).foto, foto);
assert.equal(webpValido(miniaturaVp8Incompleta), true);
await pedir(1, paciente(caso), 422, comando(doCaso.operacao_id, miniaturaVp8Incompleta));
assert.deepEqual(await pedir(1, paciente(caso), 200), { revisao: doCaso.operacao_id, foto });
const substituta = comando(doCaso.operacao_id, fotoMaior);
assert.equal((await pedir(1, paciente(caso), 200, substituta)).foto, fotoMaior);
await pedir(2, paciente(caso), 403);
await pedir(2, paciente(outroCaso), 403);
// A agregadora serve a foto. Confirme antes a sessão do Portal na RPC da função auth dedicada.
const sessaoFamiliar = await fetch(`${supabaseUrl}/rest/v1/rpc/consultar_sessao_familiar_nativa`, {
  method: 'POST',
  headers: {
    apikey: anon,
    Authorization: `Bearer ${familia.token}`,
    'Content-Type': 'application/json',
    'Content-Profile': 'api',
  },
  body: JSON.stringify({ p_request_id: crypto.randomUUID() }),
  signal: AbortSignal.timeout(15_000),
});
assert.equal(sessaoFamiliar.status, 200);
const ativa = await sessaoFamiliar.json();
assert.equal(ativa?.session_id, sessao(8));
assert.equal(ativa?.usuario.perfil, 'familia');
await pedir(8, paciente(caso), 401);
await pedir(1, paciente(caso), 422, comando(substituta.operacao_id, 'PHN2Zz4='));
assert.deepEqual(await pedir(1, paciente(caso), 200), {
  revisao: substituta.operacao_id,
  foto: fotoMaior,
});

sql(
  "update identidade.configuracao_sistema set valor='false' where chave='ffcm.equipe.consulta_ativa'",
);
const momentoDaDesativacao = Date.now();
assert.equal((await pedir(1, propria, 200, comando(null, foto))).foto, foto);
const navegador = await chromium.launch();
try {
  const contexto = await navegador.newContext({
    locale: 'pt-BR',
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  await contexto.addCookies(
    [...contas.get(1).cookies].map(([name, value]) => ({ name, value, url: origem })),
  );
  await contexto.addInitScript(
    ({ fluxo, sid }) => {
      sessionStorage.setItem('modo-acesso', 'google');
      sessionStorage.setItem('fluxo-google', fluxo);
      sessionStorage.setItem('sessao-google', sid);
    },
    { fluxo, sid: sessao(1) },
  );
  const pagina = await contexto.newPage();
  await pagina.clock.install();
  await pagina.goto(`${origem}/#regras`);
  await expect(
    pagina.getByRole('heading', { name: 'Como funciona e onde pedir ajuda' }),
  ).toBeVisible();
  await pagina.getByLabel('Conta', { exact: true }).click();
  await pagina.getByRole('button', { name: 'Minha foto' }).click();
  const modal = pagina.getByRole('dialog', { name: 'Minha foto' });
  const imagem = modal.locator('img');
  await expect(imagem).toBeVisible();
  const urlAntiga = await imagem.getAttribute('src');
  assert.ok(urlAntiga?.startsWith('blob:'));

  let liberarRecusa;
  const esperaRecusa = new Promise((resolver) => {
    liberarRecusa = resolver;
  });
  let informarStatus;
  const statusDaRechecagem = new Promise((resolver) => {
    informarStatus = resolver;
  });
  await pagina.route(`**${propria}`, async (rota) => {
    const resposta = await rota.fetch();
    informarStatus(resposta.status());
    await esperaRecusa;
    await rota.fulfill({ response: resposta });
  });
  sql(`update identidade.sessao s set revogada_em=clock_timestamp(),
  revogada_por_usuario_id='${pessoa(1)}', motivo_revogacao_cifrado=c.motivo_cifrado
  from identidade.concessao_equipe c
  where s.session_id='${sessao(1)}' and s.concessao_id=c.id;`);
  try {
    await pagina.clock.runFor(60_000);
    await expect(modal.getByText('Conferindo acesso à foto…')).toBeVisible();
    await expect(imagem).toHaveCount(0);
    await expect
      .poll(() =>
        pagina.evaluate(
          (url) =>
            fetch(url).then(
              () => true,
              () => false,
            ),
          urlAntiga,
        ),
      )
      .toBe(false);
    assert.equal(await Promise.race([statusDaRechecagem, esperar(10_000, 'sem resposta')]), 401);
  } finally {
    liberarRecusa();
  }
  await expect(modal.getByText('Foto indisponível.')).toBeVisible();
  await expect(imagem).toHaveCount(0);
} finally {
  await navegador.close();
}
await pedir(1, paciente(caso), 401);
await pedir(1, paciente(caso), 401, comando(substituta.operacao_id, null));

// A disponibilidade tem o mesmo cache de 30 s que a listagem. Não simulamos o banco.
await esperar(Math.max(0, 31_000 - (Date.now() - momentoDaDesativacao)));
await pedir(2, '/api/admin/concessoes-equipe', 503);
await pedir(2, equipe(1), 503);
await pedir(2, equipe(1), 503, comando(null, foto));
assert.deepEqual(await pedir(2, propria, 200), { revisao: remover.operacao_id, foto: null });
console.log(
  'PASS HTTP, WebP completo e truncado, revisão preservada, revogação na aba ativa, Família, caso sem vínculo e consulta de equipe desligada.',
);
