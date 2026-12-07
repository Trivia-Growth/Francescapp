import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, expect, type Browser, type BrowserContext } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_PILHA_PROJETO: projeto,
  FFCM_PILHA_SLOT: slot,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_J10_CAPTURAS: saida,
  FFCM_SERVIDOR_LOCAL_PORTA: porta,
} = process.env;
assert.ok(slot && /^[1-4]$/.test(slot));
assert.ok(
  projeto &&
    (slot === '1'
      ? projeto === 'ffcmapp'
      : /^ffcmapp-[a-z0-9-]+-s[2-4]$/.test(projeto) && projeto.endsWith(`-s${slot}`)) &&
    process.env.FFCM_PILHA_DIR === join(process.env.TMPDIR ?? '', 'pilha'),
  'A prova exige o slot descartável da J10.',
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
const escala = (id: string, dia: string, hora: string, fim: string) =>
  `(gen_random_uuid(), 1, '${id}', '${pro}', '${dia} ${hora}-03', '${dia} ${fim}-03', 'previsto', '${admin}')`;
sql(`
begin;
set local session_replication_role = replica;
${nomes.join('\n')}
set local session_replication_role = origin;
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
select gen_random_uuid(), chave, valor::jsonb, tipo, 'Fixture J10', 'servidor'
from (values
 ('ffcm.pacientes.ativo','true','booleano'),
 ('ffcm.turno.ativo','true','booleano'),
 ('ffcm.diario.ativo','true','booleano'),
 ('ffcm.transcricao.ativa','true','booleano'),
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
insert into identidade.referencias_integracao_vault(referencia, formato)
  values ('ffcmapp.integracao.openrouter', 'token') on conflict(referencia) do update set ativa=true;
select vault.create_secret(
  'chave-ficticia-local-openrouter', 'ffcmapp.integracao.openrouter', 'fixture local fictícia'
);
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

async function provarCatalogo(navegador: Browser) {
  const chave = 'ffcm.registro.modelos';
  const modelo = {
    tipo: 'Modelo administrativo fictício',
    area: 'Psicologia',
    orientacao: 'Orientação fictícia para o registro.',
  };
  const admin = await navegador.newContext();
  const profissional = await navegador.newContext();
  try {
    await entrar(admin, 1);
    await entrar(profissional, 2);
    const gravar = (contexto: BrowserContext, ator: number) =>
      contexto.request.post(`${origem}/api/admin/configuracao-sistema`, {
        headers: {
          origin: origem,
          'x-sessao': sessao(ator),
          'x-fluxo': fluxo,
          'x-chave-idempotencia': crypto.randomUUID(),
        },
        data: {
          configuracao_chave: chave,
          valor: [`${modelo.tipo} | ${modelo.area} | ${modelo.orientacao}`],
          versao_esperada: 1,
        },
      });
    assert.equal((await gravar(profissional, 2)).status(), 403, 'Profissional não altera modelos');
    assert.equal((await gravar(admin, 1)).status(), 200, 'Administradora altera modelos');
    await expect
      .poll(
        async () => {
          const disponibilidade = await profissional.request.get(
            `${origem}/api/diario/disponibilidade`,
          );
          assert.equal(disponibilidade.status(), 200);
          return (await disponibilidade.json()).dados.modelos;
        },
        { timeout: 35_000, intervals: [500, 1_000, 2_000] },
      )
      .toEqual([modelo]);
  } finally {
    await Promise.all([admin.close(), profissional.close()]);
  }
}

const falhasDeVoz: unknown[] = [];
const navegador = await chromium.launch({
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
try {
  for (const largura of [390, 1440]) {
    for (const ator of [1, 6, 2]) {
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
        await entrar(contexto, ator);
        if (ator === 2) await contexto.grantPermissions(['microphone'], { origin: origem });
        const pagina = await contexto.newPage();
        await pagina.goto(origem);
        await expect(pagina.locator('#patients-view')).toBeVisible();
        const home = pagina.locator('.hoje-profissional');
        if (ator !== 2) {
          await expect(home).toHaveCount(0);
          await pagina.waitForLoadState('networkidle');
          await pagina.evaluate(() => document.fonts.ready.then(() => {}));
          await pagina.screenshot({ path: join(saida, `perfil-${ator}-${largura}.png`) });
          continue;
        }
        const turno = home.getByRole('button', {
          name: largura === 390 ? 'Abrir turno' : 'Retomar turno',
        });
        await expect(turno).toBeVisible();
        await expect(home.getByText('Caso reservado fictício')).toHaveCount(0);
        assert.ok(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await pagina.evaluate(() => document.fonts.ready.then(() => {}));
        await pagina.screenshot({ path: join(saida, `hoje-${largura}.png`) });
        const headers = { 'x-sessao': sessao(2), 'x-fluxo': fluxo };
        if (largura === 390) {
          await turno.press('Enter');
          const confirmar = pagina.getByRole('button', { name: 'Confirmar abertura do turno' });
          await expect(confirmar).toBeEnabled();
          const abertura = pagina.waitForResponse(
            (r) => r.url().endsWith('/turnos/abrir') && r.request().method() === 'POST',
          );
          await confirmar.press('Enter');
          assert.equal((await abertura).status(), 200);
          const aberto = pagina
            .locator('[data-turno-proprio]')
            .getByText('Aberto', { exact: true });
          // A resposta de abertura é seguida pela reconciliação obrigatória da reserva.
          await expect(aberto).toBeVisible({ timeout: 20_000 });
          await pagina.goto(origem);
          await home.getByRole('button', { name: 'Retomar turno' }).click();
          await expect(aberto).toBeVisible({ timeout: 20_000 });
          await pagina.goto(origem);
        }
        await home.getByRole('button', { name: 'Registrar atendimento' }).click();
        const editor = pagina.getByRole('dialog', { name: 'Registro rápido' });
        await expect(editor).toBeVisible();
        const escolher = async (campo: string, opcao: string) => {
          await editor.getByRole('combobox', { name: campo, exact: true }).click();
          await editor.getByRole('option', { name: opcao, exact: true }).click();
        };
        const escolherCaso = (indice: number) =>
          escolher('Pessoa acompanhada', rotulos[indice] ?? '');
        const escolherModelo = () => escolher('Tipo de atendimento', 'Psicologia');
        const familia = editor.getByLabel('Compartilhar este registro com a família');
        await escolherCaso(0);
        await familia.check();
        await escolherCaso(2);
        await expect(familia).not.toBeChecked();
        await escolherCaso(0);
        await escolherModelo();
        const atividade = editor.getByLabel('Atividade realizada');
        await atividade.fill('Atividade fictícia registrada pela manhã.');
        await expect(
          editor.getByLabel('Compartilhar este registro com a família'),
        ).not.toBeChecked();
        assert.match(await editor.ariaSnapshot(), /Atividade realizada/);
        const salvar = editor.getByRole('button', { name: 'Registrar atendimento' });
        await expect(salvar).toBeEnabled();
        await expect(salvar).toBeInViewport();
        await pagina.screenshot({
          path: join(saida, `registro-${largura}.png`),
          animations: 'disabled',
        });
        if (largura === 390) {
          const diario = `**/api/pacientes/${hoje}/diario`;
          let chaveUsada: string | undefined;
          let corpoUsado: string | null = null;
          await pagina.route(diario, async (rota) => {
            if (rota.request().method() !== 'POST') return rota.continue();
            const chave = rota.request().headers()['x-chave-idempotencia'];
            assert.ok(chave);
            if (chaveUsada) {
              assert.equal(chave, chaveUsada);
              assert.equal(rota.request().postData(), corpoUsado);
              return rota.continue();
            }
            chaveUsada = chave;
            corpoUsado = rota.request().postData();
            const real = await rota.fetch();
            assert.equal(real.status(), 200);
            await rota.fulfill({ status: 504, body: 'Resposta omitida pela prova.' });
          });
          await salvar.click();
          await expect(
            editor.getByText('O registro ficou sem confirmação.', { exact: false }),
          ).toBeVisible();
          await editor.getByRole('button', { name: 'Confirmar envio' }).click();
          await expect(home.getByText('Atendimento registrado para a equipe.')).toBeVisible();
          await pagina.unroute(diario);
          const leitura = await contexto.request.get(`${origem}/api/pacientes/${hoje}/diario`, {
            headers,
          });
          assert.equal(leitura.status(), 200);
          const registros = (await leitura.json()).dados as {
            audiencia: string;
            conteudo: { atividade: string };
          }[];
          assert.equal(
            registros.filter(
              (r) =>
                r.audiencia === 'equipe' &&
                r.conteudo.atividade === 'Atividade fictícia registrada pela manhã.',
            ).length,
            1,
          );

          const novoRascunho = async () => {
            await home.getByRole('button', { name: 'Registrar atendimento' }).click();
            await escolherCaso(0);
            await escolherModelo();
          };
          const ditar = async () => {
            await editor.getByRole('button', { name: 'Ditar registro', exact: true }).click();
            await editor.getByRole('button', { name: 'Gravar áudio' }).click();
            await expect(editor.getByText(/Gravando… [1-9]s de 15s/)).toBeVisible();
            await editor.getByRole('button', { name: 'Parar gravação' }).click();
          };
          try {
            await novoRascunho();
            await ditar();
            const rascunho = editor.getByLabel('Texto do relato');
            await expect(rascunho).toHaveValue('transcrição fictícia', { timeout: 30_000 });
            await pagina.screenshot({ path: join(saida, 'voz-390.png') });
            await expect(salvar).toBeDisabled();
            await rascunho.fill('Transcrição fictícia conferida.');
            await editor.getByRole('button', { name: 'Confirmar revisão' }).click();
            await expect(atividade).toHaveValue('Transcrição fictícia conferida.');
            await expect(
              editor.getByText('Revisão confirmada e áudio original excluído.', { exact: false }),
            ).toBeVisible();
            await familia.check();
            await salvar.click();
            await expect(
              home.getByText('Atendimento registrado para a equipe e a família.'),
            ).toBeVisible();
            const publicado = await contexto.request.get(`${origem}/api/pacientes/${hoje}/diario`, {
              headers,
            });
            assert.equal(publicado.status(), 200);
            const relatos = (await publicado.json()).dados as typeof registros;
            assert.equal(
              relatos.filter(
                ({ audiencia, conteudo }) =>
                  audiencia === 'equipe_e_familia' &&
                  conteudo.atividade === 'Transcrição fictícia conferida.',
              ).length,
              1,
            );

            await novoRascunho();
            const rascunhoManual = 'Texto fictício digitado antes da gravação.';
            await atividade.fill(rascunhoManual);
            const transcricoes = `**/api/pacientes/${hoje}/transcricoes`;
            await pagina.route(transcricoes, (rota) => rota.abort('timedout'), { times: 1 });
            await ditar();
            await expect(
              editor.getByText('A transcrição não ficou pronta a tempo.', { exact: false }),
            ).toBeVisible();
            await expect(atividade).toHaveValue(rascunhoManual);
            await expect(salvar).toBeEnabled();
            await salvar.click();
            await expect(editor).toBeHidden();
            await expect(home.getByText('Atendimento registrado para a equipe.')).toBeVisible();
          } catch (erro) {
            falhasDeVoz.push(erro);
            await pagina.screenshot({ path: join(saida, 'falha-voz-390.png') });
            await pagina.goto(origem);
          }

          await home.getByRole('button', { name: 'Registrar atendimento' }).click();
          await escolherCaso(0);
          await editor.getByRole('button', { name: 'Abrir formulário completo' }).click();
          await expect(
            pagina.getByRole('heading', { name: 'Registrar evolução profissional' }),
          ).toBeVisible();
          await pagina.screenshot({ path: join(saida, 'completo-390.png') });
        } else {
          sql(`update cadastro.acesso_paciente
            set revogada_em=clock_timestamp(), revogado_por_usuario_id='${admin}',
              motivo_revogacao_cifrado=motivo_concessao_cifrado, versao=versao+1
            where paciente_id='${hoje}' and usuario_id='${pro}' and revogada_em is null;`);
          const negada = pagina.waitForResponse(
            (r) => r.url().endsWith('/diario') && r.request().method() === 'POST',
          );
          await salvar.click();
          assert.equal((await negada).status(), 403);
          await expect(editor.getByLabel('Seu rascunho')).toHaveValue(
            'Atividade fictícia registrada pela manhã.',
          );
          await expect(
            editor.getByText('O acesso a este caso foi recusado.', { exact: false }),
          ).toBeVisible();
        }
      } finally {
        await contexto.close();
      }
    }
  }
  if (falhasDeVoz.length) throw new AggregateError(falhasDeVoz, 'A prova local de voz falhou.');
  console.log(
    'J10 conectada: Agenda por vínculo, turno em dois toques, retomada, Diário, reenvio idempotente, transcrição simulada revisada, audiência deliberada e negativa após revogação.',
  );
  await provarCatalogo(navegador);
  console.log('Catálogo: Administradora altera, Profissional recebe o modelo e não pode editar.');
} finally {
  await navegador.close();
}
