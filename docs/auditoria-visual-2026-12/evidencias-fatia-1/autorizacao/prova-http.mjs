import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';

const raiz = process.cwd();
const origem = 'http://127.0.0.1:56830';
assert.equal(process.env.FFCM_APP_ORIGIN, origem);
assert.equal(process.env.FFCM_SUPABASE_URL, 'http://127.0.0.1:56821');
assert.equal(process.env.FFCM_VAULT_DB_PORT, '56822');
const { createServer: viteServer } = await import(
  pathToFileURL(`${raiz}/node_modules/vite/dist/node/index.js`)
);
const { criarCifraAutenticada } = await import(
  pathToFileURL(`${raiz}/supabase/functions/_shared/cifra-autenticada.ts`)
);
const banco = 'supabase_db_ffcmprobeauthw26ce';
const sql = (input) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      banco,
      'psql',
      '-X',
      '-qAt',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  ).trim();
const literal = (s) => `'${s.replaceAll("'", "''")}'`;
const usuario = (n) => `70000000-0000-4000-8000-00000000000${n}`;
const operacao = (n) => `71000000-0000-4000-8000-00000000000${n}`;
const caso = (n) => `72000000-0000-4000-8000-00000000000${n}`;
const senha = randomBytes(24).toString('base64url');
const envelope =
  '\'{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}\'::jsonb';
const atores = ['administrador', 'case_manager', 'profissional', 'familia', 'familia', 'familia'];
const chave = Buffer.from(
  sql(
    "select decrypted_secret from vault.decrypted_secrets where name='ffcmapp.cifra.fixture-v1';",
  ),
  'base64',
);
assert.equal(chave.length, 32);
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave },
  chaveHmac: new Uint8Array(32),
});
const nomes = await Promise.all(
  [1, 2, 3].map((n) =>
    cifra.cifrar(`Caso Fictício ${n}`, {
      tabela: 'cadastro.paciente',
      registro_id: caso(n),
      campo: 'nome',
      formato: 1,
    }),
  ),
);
const semente = ['begin;'];
for (const [i, funcao] of atores.entries()) {
  const n = i + 1;
  const email = literal(`prova-autorizacao-${n}@example.test`);
  const uid = literal(usuario(n));
  const op = literal(operacao(n));
  const perfil = literal(funcao === 'case_manager' ? 'profissional' : funcao);
  semente.push(`insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change,email_change_token_current,phone_change,phone_change_token,reauthentication_token)
 values('00000000-0000-0000-0000-000000000000',${uid},'authenticated','authenticated',${email},extensions.crypt(${literal(senha)},extensions.gen_salt('bf')),now(),jsonb_build_object('provider','email','providers',jsonb_build_array('email'),'ffcm_provisionamento_id',${op}),'{}',now(),now(),'','','','','','','','');`);
  semente.push(`insert into public.usuario(id,perfil) values(${uid},${perfil});`);
  const hmac = `rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:hmac:v1:email-concessao:'||${email},'UTF8'),decode((select decrypted_secret from vault.decrypted_secrets where name=(select referencia_hmac_email from identidade.configuracao_auth_nativo)),'base64'),'sha256'),'base64'),'+/','-_'),'=')`;
  if (funcao !== 'familia')
    semente.push(`insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,motivo_cifrado,criada_em,vinculada_em)
 values(${op},${envelope},${hmac},${perfil},'interno','vinculada',${uid},${envelope},now()-interval '1 minute',now());`);
  semente.push(`insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,funcao,metodo,estado,concessao_id,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
 values(${op},${uid},${envelope},${envelope},${envelope},${hmac},${literal(funcao)},'interno','ativo',${funcao === 'familia' ? 'null' : op},${literal(usuario(1))},${op},repeat('a',43));`);
}
semente.push(`insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values ('74000000-0000-4000-8000-000000000001','prova-autorizacao',${literal(usuario(1))});
 insert into operacao.configuracao_lote_teste(lote_teste_id) values ('74000000-0000-4000-8000-000000000001');`);
for (const [i, nome] of nomes.entries())
  semente.push(
    `insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values (${literal(caso(i + 1))},${literal(JSON.stringify(nome))}::jsonb,${literal(usuario(1))});`,
  );
for (const [n, c] of [
  [2, 1],
  [3, 1],
  [5, 1],
  [6, 1],
  [6, 2],
])
  semente.push(`insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 values(gen_random_uuid(),${literal(caso(c))},${literal(usuario(n))},${literal(usuario(1))},${envelope});`);
semente.push(
  "update identidade.configuracao_sistema set valor='true' where chave in ('ffcm.pacientes.ativo','ffcm.anamnese.ativa');",
  "notify pgrst, 'reload schema';",
  'commit;',
);
try {
  sql(semente.join('\n'));
} catch (e) {
  console.error(
    String(e.stderr)
      .split('\n')
      .filter((l) => l.startsWith('ERROR:'))
      .map((l) => l.replace(/'[^']*'/g, "'[omitido]'"))
      .join('\n'),
  );
  process.exit(1);
}

const vite = await viteServer({
  root: raiz,
  configFile: false,
  server: { middlewareMode: true, hmr: false },
});
const rotas = [];
for (const arquivo of ['auth', 'pacientes', 'anamnese']) {
  const funcao = await vite.ssrLoadModule(`/netlify/functions/${arquivo}.ts`);
  for (const caminho of [funcao.config.path].flat())
    rotas.push({
      padrao: new RegExp(`^${caminho.replace(/:\w+/g, '[^/]+').replaceAll('*', '.*')}$`),
      handler: funcao.default,
    });
}
const servidor = createServer(async (req, res) => {
  const url = new URL(req.url, origem);
  const rota = rotas.find((r) => r.padrao.test(url.pathname));
  if (!rota) {
    res.writeHead(404).end();
    return;
  }
  try {
    const resposta = await rota.handler(
      new Request(url, {
        method: req.method,
        headers: req.headers,
        ...(req.method === 'GET' ? {} : { body: Readable.toWeb(req), duplex: 'half' }),
      }),
    );
    for (const [nome, valor] of resposta.headers)
      if (nome !== 'set-cookie') res.setHeader(nome, valor);
    res.setHeader('set-cookie', resposta.headers.getSetCookie());
    res.statusCode = resposta.status;
    if (resposta.body) await pipeline(Readable.fromWeb(resposta.body), res);
    else res.end();
  } catch (e) {
    console.error('adaptador:', e.name);
    res.destroy();
  }
});
await new Promise((resolve) => servidor.listen(56830, '127.0.0.1', resolve));
let falhas = 0;
const conferir = (condicao) => {
  if (!condicao) falhas++;
};
const registro = (perfil, passo, status, detalhe = '') =>
  console.log([perfil, passo, status, detalhe].filter((x) => x !== '').join(' | '));
async function login(n) {
  const fluxo = randomBytes(16).toString('base64url');
  const resp = await fetch(`${origem}/api/auth/interno`, {
    method: 'POST',
    headers: { origin: origem, 'content-type': 'application/json', 'x-fluxo': fluxo },
    body: JSON.stringify({ email: `prova-autorizacao-${n}@example.test`, senha }),
  });
  const corpo = await resp.json();
  const perfil = atores[n - 1] + (n >= 4 ? `-${['zero', 'um', 'varios'][n - 4]}` : '');
  registro(
    perfil,
    'POST login interno',
    resp.status,
    corpo.dados?.usuario?.perfil ?? corpo.erro?.codigo,
  );
  conferir(resp.status === 200 && corpo.dados?.usuario?.funcao === atores[n - 1]);
  if (resp.status !== 200) return null;
  const cookie = resp.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  return { n, perfil, h: { 'x-fluxo': fluxo, 'x-sessao': corpo.dados.session_id, cookie } };
}
async function ler(a, passo, caminho, status, itens) {
  if (!a) return;
  const resp = await fetch(origem + caminho, { headers: a.h });
  const { dados, erro } = await resp.json();
  const ids = dados?.itens?.map((p) => [1, 2, 3].find((i) => p.id === caso(i)));
  const proj = dados?.itens?.some(
    (p) => Object.hasOwn(p, 'situacao') || Object.hasOwn(p, 'responsavel_usuario_id'),
  );
  const detalhe = ids
    ? `casos=${ids.join(',')}; situação/responsável=${Boolean(proj)}`
    : erro?.codigo;
  registro(a.perfil, passo, resp.status, detalhe);
  conferir(resp.status === status);
  if (itens)
    conferir(JSON.stringify(ids) === JSON.stringify(itens) && Boolean(proj) === (a.n === 1));
  if (status >= 400) conferir(!dados);
}
try {
  const usuarios = [];
  for (let i = 1; i <= 6; i++) usuarios.push(await login(i));
  const [admin, cm, prof, fzero, fum, fvarios] = usuarios;
  await ler(admin, 'Carteira', '/api/pacientes', 200, [1, 2, 3]);
  for (const ator of [cm, prof]) {
    await ler(ator, 'Carteira', '/api/pacientes', 200, [1]);
    await ler(ator, 'Anamnese do vínculo', `/api/pacientes/${caso(1)}/anamnese`, 200);
    await ler(ator, 'Anamnese de outro caso', `/api/pacientes/${caso(3)}/anamnese`, 403);
  }
  for (const [ator, ids] of [
    [fzero, []],
    [fum, [1]],
    [fvarios, [1, 2]],
  ]) {
    await ler(ator, 'Carteira familiar', '/api/familiar/pacientes', 200, ids);
    await ler(ator, 'Carteira da equipe', '/api/pacientes', 403);
    await ler(ator, 'Ficha familiar de outro caso', `/api/familiar/pacientes/${caso(3)}`, 403);
  }
  await ler(fum, 'Ficha familiar vinculada', `/api/familiar/pacientes/${caso(1)}`, 200);
  await ler(fvarios, 'Segunda ficha familiar vinculada', `/api/familiar/pacientes/${caso(2)}`, 200);
  sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id=${literal(usuario(1))},motivo_revogacao_cifrado=${envelope},versao=versao+1
 where paciente_id=${literal(caso(1))} and usuario_id in (${[2, 3, 5, 6].map((n) => literal(usuario(n))).join(',')});`);
  for (const ator of [cm, prof]) {
    await ler(ator, 'Carteira após revogação', '/api/pacientes', 200, []);
    await ler(ator, 'Anamnese após revogação', `/api/pacientes/${caso(1)}/anamnese`, 403);
  }
  for (const [ator, ids] of [
    [fum, []],
    [fvarios, [2]],
  ]) {
    await ler(ator, 'Carteira familiar após revogação', '/api/familiar/pacientes', 200, ids);
    await ler(ator, 'Ficha familiar após revogação', `/api/familiar/pacientes/${caso(1)}`, 403);
  }
  console.log(`Divergências de asserção: ${falhas}`);
} finally {
  await new Promise((resolve) => servidor.close(resolve));
  await vite.close();
}
process.exitCode = falhas ? 1 : 0;
