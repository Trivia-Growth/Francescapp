import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { idLinhaFichaPlantao } from '../../netlify/functions/_shared/ficha-plantao-nativa.ts';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
} = process.env;
assert.ok(supabaseUrl && anon && segredoJwt);
assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1');
const origem = 'http://localhost:55427';
const evidencias = process.env.FFCM_D5_EVIDENCIAS;
assert.ok(evidencias);
mkdirSync(evidencias, { recursive: true });

const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const secao = [
  {
    aba: 'anamnese',
    path: 'anamnese',
    acao: 'api.ler_anamnese',
    marcador: 'Rotina de leitura no fim da tarde.',
  },
  {
    aba: 'escala-turnos',
    path: 'turnos/escala',
    acao: 'api.consultar_escala_turno',
    marcador: /Previsto originalmente: /,
  },
  {
    aba: 'pendencias',
    path: 'ficha-plantao/pendencias',
    acao: 'api.consultar_ficha_plantao',
    marcador: 'Confirmar horário do próximo retorno.',
  },
  {
    aba: 'execucao-cuidado',
    path: 'execucao-turno/catalogo',
    acao: 'api.consultar_catalogo_turno',
    marcador: 'Catálogo de medidas e observações',
  },
];
const sql = (entrada) =>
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
const textoSql = (valor) => `'${valor.replaceAll("'", "''")}'`;
const envelope = (valor) => textoSql(JSON.stringify(valor));

const chave = (nome) =>
  new Uint8Array(
    Buffer.from(
      sql(`select decrypted_secret from vault.decrypted_secrets where name=${textoSql(nome)}`),
      'base64',
    ),
  );
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
  chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
});
const anamnese = crypto.randomUUID();
const pendencia = crypto.randomUUID();
const turno = crypto.randomUUID();
const linha = await idLinhaFichaPlantao('cadastro.turno_plantao_pendencia_versao', pendencia, 1);
const [nome, outroNome, historico, registro, email] = await Promise.all([
  cifra.cifrar('Gabriel fictício', {
    tabela: 'cadastro.paciente',
    registro_id: caso,
    campo: 'nome',
    formato: 1,
  }),
  cifra.cifrar('Marina fictícia', {
    tabela: 'cadastro.paciente',
    registro_id: outroCaso,
    campo: 'nome',
    formato: 1,
  }),
  cifra.cifrar(
    JSON.stringify([
      {
        id: 'Rotina',
        camposEsperados: ['Atividades preferidas'],
        respostas: [
          {
            campo: 'Atividades preferidas',
            estado: 'informado',
            valor: secao[0].marcador,
            fonte: 'Relato fictício da família',
            data: '2026-12-04',
          },
        ],
      },
    ]),
    {
      tabela: 'cadastro.anamnese_versao',
      paciente_id: caso,
      registro_id: anamnese,
      versao: 1,
      campo: 'conteudo',
      formato: 1,
    },
  ),
  cifra.cifrar(secao[2].marcador, {
    tabela: 'cadastro.turno_plantao_pendencia_versao',
    registro_id: linha,
    campo: 'conteudo',
    formato: 1,
  }),
  cifra.cifrar('profissional-ficticio@example.test', {
    tabela: 'identidade.concessao_equipe',
    registro_id: '30000000-0000-4000-8000-000000000002',
    campo: 'email',
    formato: 1,
  }),
]);
sql(`
begin;
set local session_replication_role=replica;
update cadastro.paciente set nome_cifrado=${envelope(nome)} where id='${caso}';
update cadastro.paciente set nome_cifrado=${envelope(outroNome)} where id='${outroCaso}';
update identidade.concessao_equipe set email_cifrado=${envelope(email)} where usuario_id='${pessoa(2)}';
insert into cadastro.anamnese_versao(id,paciente_id,versao,conteudo_cifrado,criado_por_usuario_id)
values ('${anamnese}','${caso}',1,${envelope(historico)},'${pessoa(2)}');
insert into cadastro.turno_escala_versao(escala_id,paciente_id,versao,profissional_previsto_usuario_id,
  inicio_previsto,fim_previsto,tipo,autor_usuario_id)
values (gen_random_uuid(),'${caso}',1,'${pessoa(2)}','2026-12-05T09:00:00-03','2026-12-05T13:00:00-03','previsto','${pessoa(2)}');
insert into cadastro.turno(id,paciente_id,profissional_usuario_id,parametros)
values ('${turno}','${caso}','${pessoa(2)}','{}');
insert into cadastro.turno_plantao_pendencia_versao(id,registro_id,versao,paciente_id,turno_id,conteudo,fonte,
  visibilidade,situacao,declarado_por_usuario_id,autor_usuario_id)
values ('${linha}','${pendencia}',1,'${caso}','${turno}',${envelope(registro)},'observacao_direta',
  'interna','aberta','${pessoa(2)}','${pessoa(2)}');
insert into cadastro.turno_catalogo_medida(tipo,classe,unidade,referencia_informativa)
values ('temperatura','afericao','°C','Termômetro digital do plantão.')
on conflict (tipo) do update set ativo=true,referencia_informativa=excluded.referencia_informativa;
commit;`);

const endereco = (id, caminho) => `/api/pacientes/${id}/${caminho}`;
const navegador = await chromium.launch();
try {
  for (const [n, perfil] of [
    [1, 'administradora'],
    [2, 'profissional'],
  ]) {
    for (const width of [390, 1440]) {
      const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n, { fluxo });
      const cabecalhos = { Cookie: conta.cabecalhoCookie, 'X-Sessao': sessao(n), 'X-Fluxo': fluxo };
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
      const pagina = await contexto.newPage();

      for (const { aba, path, acao, marcador } of secao) {
        if (n === 2) {
          const resposta = await fetch(`${origem}${endereco(outroCaso, path)}`, {
            headers: cabecalhos,
          });
          assert.equal(resposta.status, 403, `Profissional sem vínculo · ${path}`);
          assert.equal((await resposta.json()).dados, undefined);
          continue;
        }
        const pedido = pagina.waitForResponse(
          (r) => new URL(r.url()).pathname === endereco(caso, path),
        );
        await pagina.goto(`${origem}/#paciente/${caso}/${aba}`);
        if (aba === 'execucao-cuidado')
          await pagina
            .getByText('Fundamento familiar, medicação e catálogo', { exact: true })
            .click();
        const resposta = await pedido;
        assert.equal(resposta.status(), 200, `Administradora sem vínculo · ${path}`);
        const { request_id: req } = await resposta.json();
        assert.match(req, /^[0-9a-f-]{36}$/i);
        assert.equal(
          sql(`select count(*) from auditoria.evento where request_id='${req}'
          and ator_usuario_id='${pessoa(n)}' and objeto_id='${caso}' and acao='${acao}'
          and resultado='permitido' and instante is not null`),
          '1',
          acao,
        );
        const item = pagina.getByText(marcador, { exact: typeof marcador === 'string' }).first();
        await expect(item).toBeVisible();
        await item.scrollIntoViewIfNeeded();
        if (aba === 'anamnese')
          await expect(pagina.getByRole('button', { name: 'Salvar anamnese' })).toHaveCount(0);
        if (aba === 'escala-turnos') {
          await expect(pagina.getByText('Planejar turno', { exact: true })).toHaveCount(0);
        }
        if (aba === 'execucao-cuidado') {
          await expect(pagina.getByText('Termômetro digital do plantão.')).toBeVisible();
          await expect(
            pagina.getByRole('button', { name: 'Salvar configuração do tipo' }),
          ).toHaveCount(0);
        }
        await pagina.evaluate(() => document.fonts.ready);
        assert.ok(
          await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        );
        await pagina.screenshot({ path: join(evidencias, `${perfil}-${aba}-${width}.png`) });
        console.log(`${perfil} ${width}px · ${aba} · 200, conteúdo e auditoria`);
      }
      if (n === 2) {
        await pagina.goto(`${origem}/#paciente/${outroCaso}/anamnese`);
        await expect(pagina).toHaveURL(/#carteira$/);
        await expect(
          pagina.getByText(/Não foi possível reabrir a ficha|Este caso não aparece na sua lista/),
        ).toBeVisible();
        await expect(pagina.getByText('Marina fictícia')).toHaveCount(0);
        await pagina.screenshot({ path: join(evidencias, `${perfil}-caso-negado-${width}.png`) });
        console.log(
          `${perfil} ${width}px · outro caso · quatro consultas 403 e Ficha indisponível`,
        );
      }
      if (n === 1 && width === 390) {
        // 14/12/2026 (dono): a Administradora edita a anamnese sem vínculo; turno, escala,
        // catálogo e ficha de plantão seguem só em leitura (D5 mantida).
        const escritas = [
          [
            'POST',
            'turnos/escala',
            {
              escala_id: crypto.randomUUID(),
              profissional_previsto_usuario_id: pessoa(2),
              inicio_previsto: '2026-12-05T09:00:00-03:00',
              fim_previsto: '2026-12-05T13:00:00-03:00',
            },
          ],
          [
            'POST',
            'ficha-plantao/pendencias/resolucao',
            {
              pendencia_id: pendencia,
              versao_esperada: 1,
              motivo: 'Justificativa fictícia.',
            },
          ],
          [
            'POST',
            'execucao-turno/catalogo',
            {
              tipo: 'temperatura',
              ativo: false,
              referencia_informativa: null,
            },
          ],
        ];
        for (const [method, path, corpo] of escritas) {
          const resposta = await fetch(`${origem}${endereco(caso, path)}`, {
            method,
            headers: {
              ...cabecalhos,
              Origin: origem,
              'Content-Type': 'application/json',
              'X-Chave-Idempotencia': crypto.randomUUID(),
            },
            body: JSON.stringify(corpo),
          });
          assert.equal(resposta.status, 403, `Escrita administrativa sem vínculo · ${path}`);
          assert.equal((await resposta.json()).erro?.codigo, 'sem_permissao');
        }
        console.log('administradora · três escritas de turno recusadas com HTTP 403');
      }
      await contexto.close();
    }
  }
} finally {
  await navegador.close();
}
