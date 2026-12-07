import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, expect, type BrowserContext } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_PILHA_PROJETO: projeto,
  FFCM_PILHA_SLOT: slot,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_ENCERRAMENTO_CAPTURAS: saida,
  FFCM_SERVIDOR_LOCAL_PORTA: porta,
} = process.env;
assert.ok(slot && /^[1-4]$/.test(slot));
assert.ok(
  projeto &&
    (slot === '1'
      ? projeto === 'ffcmapp'
      : /^ffcmapp-[a-z0-9-]+-s[2-4]$/.test(projeto) && projeto.endsWith(`-s${slot}`)) &&
    process.env.FFCM_PILHA_DIR === join(process.env.TMPDIR ?? '', 'pilha'),
  'A prova exige uma pilha descartável.',
);
assert.ok(anon && segredoJwt && saida && supabaseUrl && porta);
const deslocamento = (Number(slot) - 1) * 20;
assert.equal(supabaseUrl, `http://127.0.0.1:${55421 + deslocamento}`);
assert.equal(porta, String(55427 + deslocamento));
const origem = `http://localhost:${porta}`;
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const casos = Array.from({ length: 4 }, (_, i) => `60000000-0000-4000-8000-00000000000${i + 1}`);
const [hoje, outroCaso, amanha, quartoCaso] = casos as [string, string, string, string];
const sql = (entrada: string) =>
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
const chave = (nome: string) =>
  new Uint8Array(
    Buffer.from(
      sql(`select decrypted_secret from vault.decrypted_secrets where name = '${nome}';`),
      'base64',
    ),
  );
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
  chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
});
const rotulos = ['Gabriel fictício', 'Caso reservado fictício', 'Marina fictícia', 'Caio fictício'];
const nomes = await Promise.all(
  casos.map(async (id, i) => {
    const envelope = await cifra.cifrar(rotulos[i] ?? 'Caso fictício', {
      tabela: 'cadastro.paciente',
      registro_id: id,
      campo: 'nome',
      formato: 1,
    });
    return `update cadastro.paciente set nome_cifrado = '${JSON.stringify(envelope)}' where id = '${id}';`;
  }),
);
const data = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
const agora = new Date();
const dataDoTurno = data.format(agora);
const seguinte = new Date(`${dataDoTurno}T00:00:00Z`);
seguinte.setUTCDate(seguinte.getUTCDate() + 1);
const diaSeguinte = seguinte.toISOString().slice(0, 10);
const [pro, admin] = [pessoa(2), pessoa(1)];
const concessao = pro.replace('10000000-', '30000000-');
const emailProfissional = await cifra.cifrar('pessoa-ficticia-2@example.test', {
  tabela: 'identidade.concessao_equipe',
  registro_id: concessao,
  campo: 'email',
  formato: 1,
});
const escala = (id: string, dia: string, hora: string, fim: string) =>
  `(gen_random_uuid(), 1, '${id}', '${pro}', '${dia} ${hora}-03', '${dia} ${fim}-03', 'previsto', '${admin}')`;
sql(`
begin;
set local session_replication_role = replica;
${nomes.join('\n')}
-- A consulta pós-publicação decifra o rótulo do autor da passagem.
update identidade.concessao_equipe set email_cifrado='${JSON.stringify(emailProfissional)}'
  where id='${concessao}';
update identidade.sessao set encerrada_em=null where session_id='${sessao(4)}';
set local session_replication_role = origin;
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
select gen_random_uuid(), chave, valor::jsonb, tipo, 'Fixture encerramento', 'servidor'
from (values
 ('ffcm.pacientes.ativo','true','booleano'),
 ('ffcm.turno.ativo','true','booleano'),
 ('ffcm.diario.ativo','true','booleano'),
 ('ffcm.turno.duracao_padrao_minutos','480','numero'),
 ('ffcm.turno.tolerancia_atraso_minutos','15','numero'),
 ('ffcm.turno.tratamento_nao_encerrado','"sinalizar_pendencia"','texto'),
 ('ffcm.diario.areas_sintese','["Psicologia","Fisioterapia"]','lista'),
 ('ffcm.turno.area_passagem','"Psicologia"','texto')
) s(chave, valor, tipo)
on conflict (chave) do update set valor=excluded.valor, tipo=excluded.tipo, exposicao='servidor';
insert into cadastro.turno_escala_versao(escala_id, versao, paciente_id,
  profissional_previsto_usuario_id, inicio_previsto, fim_previsto, tipo, autor_usuario_id)
values ${[
  escala(hoje, dataDoTurno, '00:00', '23:59'),
  escala(outroCaso, diaSeguinte, '09:00', '12:00'),
  escala(amanha, diaSeguinte, '08:00', '12:00'),
  escala(quartoCaso, diaSeguinte, '16:00', '20:00'),
].join(',\n')};
commit;
`);

async function entrar(contexto: BrowserContext, ator: number) {
  assert.ok(anon && segredoJwt && supabaseUrl);
  const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, ator, { fluxo });
  await contexto.addCookies(
    [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
  );
  await contexto.addInitScript(
    ({ sid, fluxo }) => {
      sessionStorage.setItem('modo-acesso', 'google');
      sessionStorage.setItem('fluxo-google', fluxo);
      sessionStorage.setItem('sessao-google', sid);
    },
    { sid: sessao(ator), fluxo },
  );
}

const navegador = await chromium.launch();
try {
  const contexto = await navegador.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  try {
    await contexto.route('**/*', (rota) =>
      new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
    );
    await entrar(contexto, 2);
    const pagina = await contexto.newPage();
    await pagina.goto(origem);
    const home = pagina.locator('.hoje-profissional');
    await home.getByRole('button', { name: 'Abrir turno', exact: true }).click();
    const abertura = pagina.waitForResponse(
      (r) => r.url().endsWith('/turnos/abrir') && r.request().method() === 'POST',
    );
    await pagina.getByRole('button', { name: 'Confirmar abertura do turno' }).click();
    const respostaAbertura = await abertura;
    assert.equal(respostaAbertura.status(), 200, await respostaAbertura.text());
    const { dados: turno } = await respostaAbertura.json();
    await expect(
      pagina.locator('[data-turno-proprio]').getByText('Aberto', { exact: true }),
    ).toBeVisible();
    await pagina.goto(origem);
    const capturar = async (etapa: string) => {
      const alvo =
        etapa === 'hoje'
          ? home.getByRole('region', { name: 'Meu turno' })
          : etapa === 'encerrado'
            ? pagina.locator('.meu-turno-resumo')
            : pagina.locator('#meu-turno-passagem form');
      await pagina.evaluate(() => document.fonts.ready.then(() => undefined));
      for (const largura of [390, 1440]) {
        await pagina.setViewportSize({ width: largura, height: largura === 390 ? 844 : 900 });
        await alvo.evaluate((no) => no.scrollIntoView({ block: 'center' }));
        assert.ok(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await pagina.screenshot({ path: join(saida, `${etapa}-${largura}.png`) });
      }
      await pagina.setViewportSize({ width: 390, height: 844 });
    };
    const atalho = home.getByRole('button', { name: 'Encerrar turno', exact: true });
    await expect(atalho).toBeVisible();
    await capturar('hoje');
    await atalho.click();
    const resumo = pagina.getByRole('textbox', { name: 'O que quem assume precisa saber?' });
    await expect(resumo).toBeVisible();
    await capturar('resumo');
    const continuar = pagina.getByRole('button', { name: 'Continuar', exact: true });
    await continuar.click();
    await expect(pagina.getByText('Informe o resumo para quem assume.')).toBeVisible();
    await resumo.fill('Rotina do caso fictício concluída.');
    await continuar.click();
    await pagina
      .getByRole('textbox', { name: /O que ficou pendente/ })
      .fill('Conferir material fictício.');
    await capturar('pendencias');
    await continuar.click();
    await capturar('confirmacao');
    assert.equal(
      sql(
        `select count(*) from cadastro.diario_turno_passagem where turno_id='${turno.turno_id}';`,
      ),
      '0',
    );
    const publicacao = pagina.waitForResponse(
      (r) =>
        r.url().endsWith(`/turnos/${turno.turno_id}/passagem`) && r.request().method() === 'POST',
    );
    const releitura = pagina.waitForResponse(
      (r) =>
        r.url().endsWith(`/turnos/${turno.turno_id}/passagem`) && r.request().method() === 'GET',
    );
    void releitura.catch(() => undefined);
    const fechamento = pagina.waitForResponse(
      (r) => r.url().endsWith('/turnos/encerrar') && r.request().method() === 'POST',
    );
    void fechamento.catch(() => undefined);
    await pagina.getByRole('button', { name: 'Confirmar encerramento' }).click();
    const publicada = await publicacao;
    assert.equal(publicada.status(), 200, await publicada.text());
    const { dados: passagem } = await publicada.json();
    assert.equal(passagem.conteudo.atividade, 'Rotina do caso fictício concluída.');
    assert.equal(passagem.conteudo.proximoPasso, 'Conferir material fictício.');
    const consultada = await releitura;
    assert.equal(consultada.status(), 200, await consultada.text());
    const { dados: leitura } = await consultada.json();
    assert.equal(leitura.propria?.registro_id, passagem.registro_id);
    const encerrado = await fechamento;
    assert.equal(encerrado.status(), 200, await encerrado.text());
    await expect(pagina.getByText('Turno encerrado com síntese publicada.')).toBeVisible();
    await capturar('encerrado');
    assert.equal(
      sql(`select situacao from cadastro.turno where id='${turno.turno_id}';`),
      'encerrado',
    );
    const semVinculo = await navegador.newContext();
    try {
      await entrar(semVinculo, 4);
      const negada = await semVinculo.request.post(encerrado.url(), {
        headers: {
          origin: origem,
          'x-sessao': sessao(4),
          'x-fluxo': fluxo,
          'x-chave-idempotencia': crypto.randomUUID(),
        },
        data: encerrado.request().postDataJSON(),
      });
      assert.equal(negada.status(), 403, await negada.text());
      assert.equal((await negada.json()).erro?.codigo, 'sem_permissao');
    } finally {
      await semVinculo.close();
    }
    await pagina.goto(origem);
    await expect(home.getByRole('button', { name: 'Encerrar turno', exact: true })).toHaveCount(0);
    console.log(
      'Turno: publicação e encerramento 200, situação encerrada no banco, outra conta 403.',
    );
  } finally {
    await contexto.close();
  }
} finally {
  await navegador.close();
}
