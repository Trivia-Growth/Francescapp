// [TESTE] Chromium parte da mesma fixture Auth da prova HTTP da 2A.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServerClient } from '@supabase/ssr';
import { sucessoRespostaSchema } from '../../packages/contracts/src/comum.ts';
import { sessaoNativaSchema } from '../../packages/contracts/src/identidade.ts';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { jws } from '../paridade-edge/sessao-ficticia.ts';

const slot = Number(process.env.FFCM_PILHA_SLOT);
const deslocamento = 20 * (slot - 1);
const projeto = process.env.FFCM_PILHA_PROJETO;
const pasta = process.env.FFCM_PILHA_DIR;
export const origem = `http://localhost:${55427 + deslocamento}`;
const supabase = `http://127.0.0.1:${55421 + deslocamento}`;
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const jwt = process.env.FFCM_PROVA_JWT_SECRET;
assert.ok([2, 3, 4].includes(slot) && new RegExp(`^ffcmapp-[a-z0-9-]+-s${slot}$`).test(projeto));
assert.ok(pasta && existsSync(`${pasta}/2a-chromium`));
assert.ok(
  anon &&
    jwt &&
    process.env.FFCM_APP_ORIGIN === origem &&
    process.env.FFCM_SUPABASE_URL === supabase,
);

export const casos = [
  { id: '7f300000-0000-4000-8000-000000000001', nome: '[TESTE] Pessoa Um' },
  { id: '7f300000-0000-4000-8000-000000000002', nome: '[TESTE] Pessoa Dois' },
];
export const atores = {
  familia: 'e1',
  outraFamilia: 'e2',
  admin: '0a',
  cm: '0c',
  outroCm: '0b',
  profissional: '0d',
};
export const novaSessaoFamiliar = 'e3';
const perfis = {
  [atores.familia]: { perfil: 'familia' },
  [atores.outraFamilia]: { perfil: 'familia' },
  [atores.admin]: { perfil: 'administrador' },
  [atores.cm]: { perfil: 'profissional', funcao: 'case_manager' },
  [atores.outroCm]: { perfil: 'profissional', funcao: 'case_manager' },
  [atores.profissional]: { perfil: 'profissional', funcao: 'profissional' },
};
export const usuario = (sufixo) => `7f000000-0000-4000-8000-0000000000${sufixo}`;
const sessao = (sufixo) => `7f100000-0000-4000-8000-0000000000${sufixo}`;
const literal = (valor) => `'${valor.replaceAll("'", "''")}'`;
const json = (valor) => `${literal(JSON.stringify(valor))}::jsonb`;

function sql(input, variaveis = []) {
  return execFileSync(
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
      ...variaveis,
    ],
    { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] },
  ).trim();
}

export async function conta(ator, sessaoAtual = ator) {
  const esperado = perfis[ator];
  assert.ok(
    esperado &&
      (sessaoAtual === ator || (ator === atores.familia && sessaoAtual === novaSessaoFamiliar)),
    'Sessão ausente na fixture da 2A.',
  );
  const familiar = esperado.perfil === 'familia';
  const modo = familiar ? 'familiar' : 'google';
  const fluxo = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url');
  const sid = sessao(sessaoAtual);
  const agora = Math.floor(Date.now() / 1000);
  const token = jws(
    {
      iss: `${supabase}/auth/v1`,
      aud: 'authenticated',
      role: 'authenticated',
      sub: usuario(ator),
      session_id: sid,
      email: `${usuario(ator)}@example.test`,
      aal: 'aal1',
      iat: agora,
      exp: agora + 1_200,
      amr: [{ method: familiar ? 'password' : 'oauth', timestamp: agora }],
    },
    jwt,
  );
  // A preparação exige que o GoTrue aceite o token e que o SDK realmente grave o cookie do fluxo.
  const cookies = new Map();
  const auth = createServerClient(supabase, anon, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false },
    cookieOptions: { name: `ffcm-auth-${fluxo}` },
    cookies: {
      getAll: () => [],
      setAll: (gravados) => {
        for (const { name, value } of gravados) cookies.set(name, value);
      },
    },
    global: {
      fetch: (entrada, opcoes) =>
        fetch(entrada, { ...opcoes, signal: AbortSignal.timeout(10_000) }),
    },
  });
  const { data, error } = await auth.auth.setSession({ access_token: token, refresh_token: 'x' });
  assert.ok(
    !error && data.user?.id === usuario(ator) && cookies.size > 0,
    'GoTrue recusou a credencial fictícia.',
  );
  const resposta = await fetch(`${origem}${familiar ? '/api/familiar/sessao' : '/api/sessao'}`, {
    headers: {
      Cookie: [...cookies].map(([nome, valor]) => `${nome}=${valor}`).join('; '),
      'X-Fluxo': fluxo,
      'X-Sessao': sid,
    },
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  assert.equal(resposta.status, 200, 'O proxy não confirmou a sessão de prova.');
  assert.ok(
    resposta.headers.get('cache-control') === 'private, no-store' &&
      !resposta.headers.has('set-cookie'),
    'A confirmação da sessão precisa ser privada e sem rotação de cookie.',
  );
  const validado = sucessoRespostaSchema(sessaoNativaSchema).safeParse(await resposta.json());
  assert.ok(validado.success, 'Envelope de sessão inválido.');
  const { session_id, usuario: admitido } = validado.data.dados;
  assert.ok(
    session_id === sid &&
      admitido.id === usuario(ator) &&
      admitido.ativo &&
      admitido.perfil === esperado.perfil &&
      (!esperado.funcao || admitido.funcao === esperado.funcao),
    'A sessão, a identidade ou o perfil admitido diverge da fixture.',
  );
  return {
    fluxo,
    sid,
    modo,
    cookies: [...cookies].map(([name, value]) => ({ name, value, url: origem })),
  };
}

export async function preparar() {
  const chave = (nome) =>
    new Uint8Array(
      Buffer.from(
        sql(`select decrypted_secret from vault.decrypted_secrets where name=${literal(nome)};`),
        'base64',
      ),
    );
  const cifra = criarCifraAutenticada({
    keyIdAtiva: 'fixture-v1',
    chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
    chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
  });
  const nomes = await Promise.all(
    casos.map(({ id, nome }) =>
      cifra.cifrar(nome, {
        tabela: 'cadastro.paciente',
        registro_id: id,
        campo: 'nome',
        formato: 1,
      }),
    ),
  );
  const [primeiro, segundo] = casos.map(({ id }) => id);
  const equipe = await Promise.all(
    [atores.cm, atores.outroCm, atores.profissional].map(async (ator) => {
      const id = crypto.randomUUID();
      const aad = { tabela: 'identidade.acesso_gerenciado', registro_id: id, formato: 1 };
      const nome = await cifra.cifrar(`[TESTE] Equipe ${ator}`, { ...aad, campo: 'nome' });
      const email = await cifra.cifrar(`${usuario(ator)}@example.test`, { ...aad, campo: 'email' });
      return `insert into identidade.acesso_gerenciado
      (operacao_id,usuario_id,concessao_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,
       subject_google,funcao,metodo,estado,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
      select '${id}',t.id,c.id,${json(nome)},${json(email)},c.motivo_cifrado,
      identidade.email_auth_hmac_nativo(t.id),c.subject_google,
      '${perfis[ator].funcao}','google_workspace','ativo',
      '${usuario(atores.admin)}','${id}',repeat('a',43)
      from tf_ator t join identidade.concessao_equipe c on c.usuario_id=t.id where t.id='${usuario(ator)}';`;
    }),
  );
  const idAnamnese = crypto.randomUUID();
  const atual = await cifra.cifrar(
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
      paciente_id: primeiro,
      registro_id: idAnamnese,
      campo: 'conteudo',
      formato: 1,
      versao: 1,
    },
  );

  // O sentinela desta pilha foi conferido pelo runner. Reusar o opt-in da fixture HTTP
  // mantém os atores e sessões idênticos aos do candidato 2A, em bancos descartáveis distintos.
  sql(
    `begin;
  set local statement_timeout='15s';
  ${readFileSync('supabase/tests/tela_ficha_fixture.sql', 'utf8')}
  ${readFileSync('supabase/tests/cadastro_relato_portal_http_fixture.sql', 'utf8')}

  set local session_replication_role=replica;
  update cadastro.paciente set nome_cifrado=${json(nomes[0])} where id='${primeiro}';
  update cadastro.paciente set nome_cifrado=${json(nomes[1])} where id='${segundo}';
  set local session_replication_role=origin;
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
   select gen_random_uuid(),v.paciente,t.id,'${usuario(atores.admin)}',pg_temp.tf_env()
   from (values ('${primeiro}'::uuid,'A'), ('${primeiro}','S'),
     ('${segundo}','M'), ('${segundo}','C')) v(paciente,rotulo) join tf_ator t using (rotulo);
  ${equipe.join('\n')}
  insert into cadastro.anamnese_versao(id,paciente_id,versao,conteudo_cifrado,criado_por_usuario_id)
  values ('${idAnamnese}','${primeiro}',1,${json(atual)},'${usuario(atores.cm)}');
  insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
    select gen_random_uuid(), c, 'true','booleano','[TESTE] Chromium 2A','servidor'
    from unnest(array['ffcm.pacientes.ativo','ffcm.anamnese.ativa','ffcm.anamnese.historico_ativo',
      'ffcm.diario.ativo','ffcm.portal_familia.ativo']) c
    on conflict (chave) do update set valor=excluded.valor;
  commit;`,
    ['-v', 'cadastro_relato_portal_http=1'],
  );
}

export function trocarTitular() {
  const [{ id }] = casos;
  sql(`with evento as (
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values(gen_random_uuid(),'${usuario(atores.admin)}','fixture','acompanhamento_caso','${id}','permitido',gen_random_uuid()) returning id
  ) insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
  select gen_random_uuid(),'${id}',2,'ativo','${usuario(atores.outroCm)}',id,'${usuario(atores.admin)}' from evento;`);
}

export function revogarPrimeiroVinculo() {
  const [{ id }] = casos;
  sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
    revogado_por_usuario_id='${usuario(atores.admin)}',motivo_revogacao_cifrado=motivo_concessao_cifrado
    where paciente_id='${id}' and usuario_id='${usuario(atores.familia)}' and revogada_em is null;`);
}
