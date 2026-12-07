import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_PILHA_PROJETO: projeto,
  FFCM_SERVIDOR_LOCAL_PORTA: porta,
  FFCM_E2E_EVIDENCIAS: evidencias = 'test-results/cadastro-guiado',
} = process.env;
assert.ok(supabaseUrl && anon && segredoJwt && projeto && porta);
assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1');
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);
const origem = `http://localhost:${porta}`;
const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const cm = pessoa(2);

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
const literal = (valor) => `'${valor.replaceAll("'", "''")}'`;
const json = (valor) => literal(JSON.stringify(valor));
const chave = (nome) =>
  new Uint8Array(
    Buffer.from(
      sql(`select decrypted_secret from vault.decrypted_secrets where name=${literal(nome)}`),
      'base64',
    ),
  );
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
  chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
});
const campo = (registro_id, nome, texto) =>
  cifra.cifrar(texto, { tabela: 'cadastro.paciente', registro_id, campo: nome, formato: 1 });
const [nome, outroNome] = await Promise.all([
  campo(caso, 'nome', 'Lara Fictícia'),
  campo(outroCaso, 'nome', 'Rosa Fictícia'),
]);
const operacao = crypto.randomUUID();
const concessao = '30000000-0000-4000-8000-000000000002';
const registro = crypto.randomUUID();
const documento = crypto.randomUUID();
const termo = await cifra.cifrar(
  JSON.stringify({ nome_visivel: 'termo-de-teste.pdf', drive_file_id: 'arquivo-ficticio' }),
  {
    tabela: 'cadastro.documento_caso_versao',
    registro_id: registro,
    paciente_id: caso,
    campo: 'conteudo',
    versao: 1,
    formato: 1,
  },
);
const ev = crypto.randomUUID();

// A fixture usa um caso e um vínculo já existentes. O repasse do novo cadastro é uma
// prova adicional, depois de definido o fluxo de concessão inicial.
sql(`
begin;
set local session_replication_role = replica;
update cadastro.paciente set nome_cifrado=${json(nome)} where id='${caso}';
update cadastro.paciente set nome_cifrado=${json(outroNome)} where id='${outroCaso}';
insert into identidade.acesso_gerenciado
 (operacao_id,usuario_id,concessao_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,subject_google,funcao,metodo,estado,
  criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
values ('${operacao}','${cm}','${concessao}','{}','{}','{}',identidade.email_auth_hmac_nativo('${cm}'),
        'google-${cm}','case_manager','google_workspace','ativo',
        '${pessoa(1)}','f2-local-${operacao}',repeat('a',43));
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
values ('${ev}','${pessoa(1)}','fixture.cadastro_guiado','paciente','${caso}','permitido',gen_random_uuid());
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
values (gen_random_uuid(),'${caso}',1,'entrada','${cm}','${ev}','${pessoa(1)}');
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(), chave, 'true', 'booleano', 'Fixture F2', 'servidor' from unnest(
 array['ffcm.documentos.ativo','ffcm.anamnese.ativa','ffcm.rede_cuidado.ativa','ffcm.saude.ativa','ffcm.contexto_cuidado.ativo']
) chave on conflict (chave) do update set valor='true';
insert into cadastro.documento_caso(id,paciente_id,criado_por_usuario_id) values ('${documento}','${caso}','${cm}');
insert into cadastro.documento_caso_versao(id,documento_id,paciente_id,versao,categoria,audiencia,estado,conteudo_cifrado,criado_por_usuario_id)
values ('${registro}','${documento}','${caso}',1,'Termo','equipe','disponivel',${json(termo)},'${cm}');
commit;
`);

mkdirSync(evidencias, { recursive: true });
const navegador = await chromium.launch();
async function abrir(n, width) {
  const fluxo = `${'a'.repeat(20)}${String(n).padStart(2, '0')}`;
  const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n, { fluxo });
  const resposta = await fetch(`${origem}/api/sessao`, {
    headers: { Cookie: conta.cabecalhoCookie, 'X-Sessao': sessao(n), 'X-Fluxo': fluxo },
  });
  const sessaoAtiva = await resposta.json().catch(() => null);
  assert.equal(
    resposta.status,
    200,
    `sessão fictícia ${n}: ${sessaoAtiva?.erro?.codigo ?? 'resposta inválida'}`,
  );
  if (n === 2) assert.equal(sessaoAtiva.dados.usuario.funcao, 'case_manager');
  const contexto = await navegador.newContext({
    locale: 'pt-BR',
    viewport: { width, height: width === 390 ? 844 : 900 },
    serviceWorkers: 'block',
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  await contexto.addCookies(
    [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
  );
  await contexto.addInitScript(
    ({ fluxo, sid }) => {
      sessionStorage.setItem('modo-acesso', 'google');
      sessionStorage.setItem('fluxo-google', fluxo);
      sessionStorage.setItem('sessao-google', sid);
    },
    { fluxo, sid: sessao(n) },
  );
  return contexto;
}

const passo = (casoId, nome) => `${origem}/#paciente/${casoId}/cadastro-guiado/${nome}`;
try {
  for (const largura of [390, 1440]) {
    const contexto = await abrir(2, largura);
    const pagina = await contexto.newPage();
    await pagina.goto(passo(caso, 'responsaveis'));
    await expect(
      pagina.getByRole('heading', { name: 'Responsáveis e rede próxima', exact: true }),
    ).toBeVisible();
    await expect(
      pagina.getByRole('progressbar', { name: 'Passos obrigatórios concluídos' }),
    ).toHaveAttribute('value', '2');
    assert.equal(
      await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      `sem rolagem horizontal em ${largura}px`,
    );
    await expect(pagina.getByRole('button', { name: 'Adicionar pessoa' })).toBeVisible();
    await pagina.screenshot({
      path: join(evidencias, `cadastro-guiado-${largura}.png`),
      fullPage: true,
    });

    await pagina.getByRole('button', { name: 'Pular por agora' }).click();
    await expect(
      pagina.getByRole('heading', { name: 'Consentimentos e autorizações', exact: true }),
    ).toBeVisible();
    await expect(pagina.getByText('termo-de-teste.pdf')).toBeVisible();
    await pagina.getByRole('button', { name: 'Sair e continuar depois' }).click();
    await expect(pagina.getByRole('link', { name: 'Continuar cadastro' })).toHaveAttribute(
      'href',
      `#paciente/${caso}/cadastro-guiado/responsaveis`,
    );
    await pagina.goto(passo(outroCaso, 'responsaveis'));
    await expect(pagina.getByText('Você não tem acesso a esta seção.')).toBeVisible();
    await expect(
      pagina.getByRole('heading', { name: 'Responsáveis e rede próxima', exact: true }),
    ).toHaveCount(0);
    await contexto.close();
  }
  const admin = await abrir(1, 1440);
  const pagina = await admin.newPage();
  await pagina.goto(passo(caso, 'consentimentos'));
  await expect(pagina.getByText('Você não tem acesso a esta seção.')).toBeVisible();
  await expect(
    pagina.getByRole('heading', { name: 'Consentimentos e autorizações', exact: true }),
  ).toHaveCount(0);
  await admin.close();
  sql(`
    update cadastro.acesso_paciente
       set revogada_em = clock_timestamp(), revogado_por_usuario_id = '${pessoa(1)}',
           motivo_revogacao_cifrado = motivo_concessao_cifrado, versao = versao + 1
     where paciente_id = '${caso}' and usuario_id = '${cm}' and revogada_em is null;
  `);
  const cmRevogado = await abrir(2, 390);
  const negada = await cmRevogado.newPage();
  await negada.goto(passo(caso, 'responsaveis'));
  await expect(negada.getByText('Você não tem acesso a esta seção.')).toBeVisible();
  await cmRevogado.close();
  console.log(
    'F2: CM titular retoma pela Visão e lê termo interno; casos alheios, Administração e vínculo revogado são recusados.',
  );
} finally {
  await navegador.close();
}
