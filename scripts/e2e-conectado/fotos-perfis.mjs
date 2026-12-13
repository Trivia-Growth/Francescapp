import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { caminhosFotoPerfil } from '../../packages/contracts/src/foto-perfil.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_APP_ORIGIN: origem,
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_PILHA_PROJETO: projeto,
} = process.env;
assert.ok(origem && supabaseUrl && anon && segredoJwt && projeto);
assert.equal(new URL(origem).hostname, 'localhost');
assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1');
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);

const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const foto = readFileSync(
  new URL('../prova-celular/fixtures/retrato-familia-ficticio.webp', import.meta.url),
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
  values (gen_random_uuid(),'ffcm.cadastro.edicao_ativa','true','booleano','Fixture de foto','servidor')
  on conflict (chave) do update set valor='true';`);

const fluxo = 'A'.repeat(22);
const contas = new Map();
const ambiente = { supabaseUrl, anon, segredoJwt };
for (const n of [1, 2]) {
  const conta = await criarSessaoFicticia(ambiente, n, { fluxo });
  contas.set(n, { Cookie: conta.cabecalhoCookie, 'X-Sessao': sessao(n), 'X-Fluxo': fluxo });
}
const familia = await criarSessaoFicticia(ambiente, 8, { fluxo, metodoAuth: 'password' });
contas.set(8, { Cookie: familia.cabecalhoCookie, 'X-Sessao': sessao(8), 'X-Fluxo': fluxo });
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
    headers: { ...contas.get(n), Origin: origem, 'Content-Type': 'application/json' },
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
await pedir(1, paciente(caso), 422, comando(doCaso.operacao_id, 'PHN2Zz4='));
assert.equal((await pedir(1, paciente(caso), 200)).foto, foto);

sql(`update identidade.sessao s set revogada_em=clock_timestamp(),
  revogada_por_usuario_id='${pessoa(1)}', motivo_revogacao_cifrado=c.motivo_cifrado
  from identidade.concessao_equipe c
  where s.session_id='${sessao(1)}' and s.concessao_id=c.id;`);
await pedir(1, paciente(caso), 401);
await pedir(1, paciente(caso), 401, comando(doCaso.operacao_id, null));
console.log(
  'PASS foto própria e administrativa, Cadastro, conflito, tipo recusado, conta alheia, caso sem vínculo, Família e revogação.',
);
