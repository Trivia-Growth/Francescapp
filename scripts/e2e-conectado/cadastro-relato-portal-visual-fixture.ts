import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServerClient } from '@supabase/ssr';
import { sucessoRespostaSchema, uuidSchema } from '../../packages/contracts/src/comum.ts';
import { sessaoNativaSchema } from '../../packages/contracts/src/identidade.ts';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { jws } from '../paridade-edge/sessao-ficticia.ts';

export const origem = 'http://localhost:55467';
const supabase = 'http://127.0.0.1:55461';
const {
  FFCM_PILHA_PROJETO: projeto,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredo,
  FFCM_PILHA_DIR: pasta,
  FFCM_PORTAL_VISUAL_EVIDENCIAS: evidencias = '',
} = process.env;
assert.equal(process.env.FFCM_PILHA_SLOT, '3');
assert.equal(process.env.FFCM_APP_ORIGIN, origem);
assert.equal(process.env.FFCM_SUPABASE_URL, supabase);
assert.ok(projeto && /^ffcmapp-[a-z0-9-]+-s3$/.test(projeto) && anon && segredo);
assert.equal(pasta, `${process.env.TMPDIR}/pilha`);
assert.ok(existsSync(`${pasta}/portal-146-visual`));
assert.ok(evidencias.startsWith(`${process.cwd()}/test-results/portal-146-visual.`));
export const pastaEvidencias = evidencias;

export const casos = {
  primeiro: {
    id: '7f300000-0000-4000-8000-000000000001',
    nome: '[TESTE] Lara Exemplo',
    preferencia: 'Lara',
  },
  segundo: {
    id: '7f300000-0000-4000-8000-000000000002',
    nome: '[TESTE] Rosa Fictícia',
    preferencia: 'Rosa',
  },
};
export type Caso = (typeof casos)[keyof typeof casos];
export const atores = {
  familia_a: { sufixo: 'e1', perfil: 'familia' },
  familia_b: { sufixo: 'e2', perfil: 'familia' },
  cm: { sufixo: '0c', perfil: 'profissional' },
  administradora: { sufixo: '0a', perfil: 'administrador' },
  profissional: { sufixo: '0b', perfil: 'profissional' },
} as const;
export type Ator = keyof typeof atores;
type Perfil = (typeof atores)[Ator]['perfil'];

export type Credencial = {
  ator: Ator;
  perfil: Perfil;
  usuario: string;
  sid: string;
  modo: 'familiar' | 'google';
  caminhoSessao: '/api/familiar/sessao' | '/api/sessao';
  fluxo: string;
  cookies: { name: string; value: string; url: string }[];
};

const uid = (sufixo: string) => `7f000000-0000-4000-8000-0000000000${sufixo}`;
const lit = (valor: string) => `'${valor.replaceAll("'", "''")}'`;
const jsonb = (valor: unknown) => `${lit(JSON.stringify(valor))}::jsonb`;
const sql = (input: string) =>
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
      '-v',
      'cadastro_relato_portal_http=1',
    ],
    { input, encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'ignore'] },
  ).trim();
const chave = (nome: string) =>
  Buffer.from(
    sql(`select decrypted_secret from vault.decrypted_secrets where name=${lit(nome)};`),
    'base64',
  );

function cofreFicticio() {
  return criarCifraAutenticada({
    keyIdAtiva: 'fixture-v1',
    chavesDeCifra: { 'fixture-v1': new Uint8Array(chave('ffcmapp.cifra.fixture-v1')) },
    chaveHmac: new Uint8Array(chave('ffcmapp.cifra.fixture-hmac')),
  });
}

export async function prepararFixture() {
  const cifra = cofreFicticio();
  const nomes = await Promise.all(
    Object.values(casos).map(async ({ id, nome, preferencia }) => {
      const aad = { tabela: 'cadastro.paciente', registro_id: id, formato: 1 } as const;
      const [nomeCifrado, preferenciaCifrada, nascimento] = await Promise.all([
        cifra.cifrar(nome, { ...aad, campo: 'nome' }),
        cifra.cifrar(preferencia, { ...aad, campo: 'nome_preferencia' }),
        cifra.cifrar('2015-05-12', { ...aad, campo: 'data_nascimento' }),
      ]);
      return `update cadastro.paciente set nome_cifrado=${jsonb(nomeCifrado)}, nome_preferencia_cifrado=${jsonb(preferenciaCifrada)}, data_nascimento_cifrada=${jsonb(nascimento)} where id=${lit(id)};`;
    }),
  );
  const primeiro = lit(casos.primeiro.id);
  const segundo = lit(casos.segundo.id);
  const cm = uid(atores.cm.sufixo);
  const acessoCm = crypto.randomUUID();
  const aadCm = {
    tabela: 'identidade.acesso_gerenciado',
    registro_id: acessoCm,
    formato: 1,
  } as const;
  const [nomeCm, emailCm] = await Promise.all([
    cifra.cifrar('[TESTE] CM do Portal', { ...aadCm, campo: 'nome' }),
    cifra.cifrar(`${cm}@example.test`, { ...aadCm, campo: 'email' }),
  ]);
  const idAnamnese = crypto.randomUUID();
  const registro = await cifra.cifrar(
    JSON.stringify([
      {
        id: 'Motivo e expectativa',
        camposEsperados: ['O que trouxe a família'],
        respostas: [
          {
            campo: 'O que trouxe a família',
            valor: '[TESTE] Resposta clínica inicial.',
            estado: 'informado',
            fonte: '[TESTE] Entrevista',
            data: '2026-12-07',
          },
        ],
      },
    ]),
    {
      tabela: 'cadastro.anamnese_versao',
      paciente_id: casos.primeiro.id,
      registro_id: idAnamnese,
      campo: 'conteudo',
      formato: 1,
      versao: 1,
    },
  );
  sql(
    [
      'begin;',
      "set local statement_timeout='15s';",
      readFileSync('supabase/tests/tela_ficha_fixture.sql', 'utf8'),
      readFileSync('supabase/tests/cadastro_relato_portal_http_fixture.sql', 'utf8'),
      'set local session_replication_role=replica;',
      ...nomes,
      `insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado) select gen_random_uuid(),${segundo},id,${lit(uid('0a'))},pg_temp.tf_env() from tf_ator where rotulo in ('C','M2');`,
      `insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id) values(gen_random_uuid(),${segundo},1,'ativo',${lit(uid('0c'))},gen_random_uuid(),${lit(uid('0a'))});`,
      'set local session_replication_role=origin;',
      // A função da sessão vem do acesso gerenciado, com a concessão Google já semeada.
      `insert into identidade.acesso_gerenciado
        (operacao_id, usuario_id, concessao_id, nome_cifrado, email_cifrado, motivo_cifrado,
         email_hmac, subject_google, funcao, metodo, estado, criado_por_usuario_id,
         chave_idempotencia, digest_idempotencia)
        select ${lit(acessoCm)}, c.usuario_id, c.id, ${jsonb(nomeCm)}, ${jsonb(emailCm)}, '{}'::jsonb,
          identidade.email_auth_hmac_nativo(c.usuario_id), c.subject_google, 'case_manager',
          c.metodo, 'ativo', ${lit(uid(atores.administradora.sufixo))},
          ${lit(`portal-visual-${acessoCm}`)}, repeat('a',43)
        from identidade.concessao_equipe c
        where c.usuario_id=${lit(cm)} and c.perfil='profissional'
          and c.metodo='google_workspace' and c.estado='vinculada';`,
      `insert into cadastro.anamnese_versao(id,paciente_id,versao,conteudo_cifrado,criado_por_usuario_id) values (${lit(idAnamnese)},${primeiro},1,${jsonb(registro)},${lit(uid('0c'))});`,
      'insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao) values' +
        "(gen_random_uuid(),'ffcm.pacientes.ativo','true','booleano','[TESTE] Portal 146','servidor')" +
        " on conflict(chave) do update set valor='true';",
      'commit;',
    ].join('\n'),
  );
  console.log('FIXTURE_VISUAL_OK');
}

export function conferirPapeisNaFixture() {
  const caso = lit(casos.primeiro.id);
  const contagem = (ator: Ator) =>
    sql(
      `select count(*) from cadastro.acesso_paciente where paciente_id=${caso} and usuario_id=${lit(uid(atores[ator].sufixo))} and revogada_em is null;`,
    );
  assert.equal(
    contagem('administradora'),
    '0',
    'A Administradora precisa estar sem vínculo no caso de controle.',
  );
  assert.equal(contagem('profissional'), '1', 'A negativa precisa usar um profissional vinculado.');
  assert.equal(
    contagem('cm'),
    '1',
    'O controle do CM precisa usar o mesmo caso e vínculo vigente.',
  );
  assert.equal(
    sql(
      `select count(*) from cadastro.acompanhamento_caso where paciente_id=${caso} and responsavel_usuario_id=${lit(uid(atores.cm.sufixo))} and versao=1 and situacao='ativo';`,
    ),
    '1',
    'O controle precisa usar o CM titular do caso.',
  );
  console.log('FIXTURE_PAPEIS_OK caso=primeiro');
}

export function versoesDaAnamneseNaFixture(caso: Caso): number[] {
  const versoes = sql(
    `select versao from cadastro.anamnese_versao where paciente_id=${lit(caso.id)} order by versao;`,
  );
  return versoes ? versoes.split('\n').map(Number) : [];
}

export async function conta(ator: Ator): Promise<Credencial> {
  const { sufixo, perfil } = atores[ator];
  const modo = perfil === 'familia' ? 'familiar' : 'google';
  const usuario = uid(sufixo);
  const sid = `7f100000-0000-4000-8000-0000000000${sufixo}`;
  const fluxo = randomBytes(16).toString('base64url');
  const nomeCookie = `ffcm-auth-${fluxo}`;
  const agora = Math.floor(Date.now() / 1000);
  assert.ok(anon && segredo);
  const token = jws(
    {
      iss: `${supabase}/auth/v1`,
      aud: 'authenticated',
      role: 'authenticated',
      sub: usuario,
      session_id: sid,
      email: `${usuario}@example.test`,
      aal: 'aal1',
      iat: agora,
      exp: agora + 1200,
      amr: [{ method: modo === 'familiar' ? 'password' : 'oauth', timestamp: agora }],
    },
    segredo,
  );
  const cookies = new Map<string, string>();
  const auth = createServerClient(supabase, anon, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false },
    cookieOptions: { name: nomeCookie, httpOnly: true, secure: false, sameSite: 'lax' },
    cookies: {
      getAll: () => [],
      setAll: (gravados) => {
        for (const { name, value } of gravados) cookies.set(name, value);
      },
    },
    global: {
      fetch: (url, opcoes) => fetch(url, { ...opcoes, signal: AbortSignal.timeout(10000) }),
    },
  });
  const { data, error } = await auth.auth.setSession({ access_token: token, refresh_token: 'x' });
  const identidadeConfere = data.user?.id === usuario;
  const cookieDoFluxo = [...cookies].some(
    ([nome, valor]) => Boolean(valor) && (nome === nomeCookie || nome === `${nomeCookie}.0`),
  );
  console.log(
    'AUTH_FIXTURE ator=%s aceita=%s identidade_confere=%s cookie_fluxo=%s',
    ator,
    !error,
    identidadeConfere,
    cookieDoFluxo,
  );
  assert.ok(
    !error && identidadeConfere && cookieDoFluxo,
    'O Auth local não admitiu a fixture com cookie de fluxo.',
  );
  return {
    ator,
    perfil,
    usuario,
    sid,
    modo,
    fluxo,
    caminhoSessao: modo === 'familiar' ? '/api/familiar/sessao' : '/api/sessao',
    cookies: [...cookies].map(([name, value]) => ({ name, value, url: origem })),
  };
}

export async function chamar(credencial: Credencial, caminho: string, metodo = 'GET') {
  const url = new URL(caminho, origem);
  assert.ok(caminho.startsWith('/api/') && url.origin === origem);
  const headers = {
    Cookie: credencial.cookies.map(({ name, value }) => `${name}=${value}`).join('; '),
    'X-Fluxo': credencial.fluxo,
    'X-Sessao': credencial.sid,
    ...(metodo === 'POST' ? { Origin: origem, 'Content-Type': 'application/json' } : {}),
  };
  return fetch(url, {
    headers,
    method: metodo,
    body: metodo === 'POST' ? '{}' : undefined,
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(16000),
  });
}

export function erroPublico(corpo: unknown) {
  if (typeof corpo !== 'object' || corpo === null || !('erro' in corpo)) return 'ausente';
  const erro = corpo.erro;
  const codigo = typeof erro === 'object' && erro !== null && 'codigo' in erro ? erro.codigo : null;
  return (
    [
      'nao_autenticado',
      'sem_permissao',
      'nao_encontrado',
      'servico_indisponivel',
      'entrada_invalida',
      'conflito_versao',
    ].find((conhecido) => conhecido === codigo) ?? 'outro'
  );
}

export function conferirSessao(
  credencial: Credencial,
  canal: 'HTTP' | 'ABA',
  status: number,
  cabecalhos: Headers,
  corpo: unknown,
  fluxoConfere: boolean,
) {
  const resultado = sucessoRespostaSchema(sessaoNativaSchema).safeParse(corpo);
  const dados = resultado.success ? resultado.data.dados : undefined;
  const privado = cabecalhos.get('cache-control') === 'private, no-store';
  const semRotacao = !cabecalhos.has('set-cookie');
  const idConfere = dados?.usuario.id === credencial.usuario;
  const perfilConfere = dados?.usuario.perfil === credencial.perfil;
  const funcaoCmConfere =
    credencial.ator === 'cm' ? dados?.usuario.funcao === 'case_manager' : undefined;
  const ativa = dados?.usuario.ativo === true;
  const sidConfere = dados?.session_id === credencial.sid;
  const reqId = uuidSchema.safeParse(
    typeof corpo === 'object' && corpo && 'request_id' in corpo ? corpo.request_id : undefined,
  );
  console.log(
    JSON.stringify({
      etapa: `SESSAO_${canal}`,
      ator: credencial.ator,
      rota: credencial.caminhoSessao,
      destino: credencial.modo === 'familiar' ? 'auth' : 'api',
      status,
      privado,
      semRotacao,
      fluxoConfere,
      idConfere,
      perfilConfere,
      funcaoCmConfere,
      ativa,
      sidConfere,
      codigo: erroPublico(corpo),
      request_id: reqId.success ? reqId.data : undefined,
    }),
  );
  assert.ok(
    status === 200 &&
      privado &&
      semRotacao &&
      fluxoConfere &&
      idConfere &&
      perfilConfere &&
      ativa &&
      sidConfere,
    `A sessão do aplicativo diverge da fixture por ${canal}.`,
  );
  if (credencial.ator === 'cm') {
    assert.equal(funcaoCmConfere, true, 'A sessão do CM precisa da função case_manager.');
  }
}

export async function inserirNarrativo(credencial: Credencial, texto: string) {
  const caso = casos.primeiro.id;
  const id = crypto.randomUUID();
  const vinculo = sql(
    `select id from cadastro.acesso_paciente where paciente_id=${lit(caso)} and usuario_id=${lit(credencial.usuario)} and revogada_em is null;`,
  );
  assert.ok(uuidSchema.safeParse(vinculo).success, 'A fixture narrativa exige um vínculo próprio.');
  const conteudo = await cofreFicticio().cifrar(JSON.stringify(texto), {
    tabela: 'cadastro.cadastro_relato_portal_rascunho',
    paciente_id: caso,
    autor_id: credencial.usuario,
    registro_id: id,
    vinculo_id: vinculo,
    campo: 'conteudo',
    formato: 1,
    versao: 1,
  });
  sql(
    `insert into cadastro.cadastro_relato_portal_rascunho(id,paciente_id,autor_id,vinculo_id,versao,comando_salvar,conteudo) values (${[id, caso, credencial.usuario, vinculo].map(lit).join(',')},1,gen_random_uuid(),${jsonb(conteudo)});`,
  );
  return id;
}
