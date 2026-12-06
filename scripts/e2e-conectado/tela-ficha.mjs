// bff-ficha (fatia 1, front): prova conectada da Ficha/Visão pela tela agregada, por perfil.
// Roda dentro de `scripts/e2e-conectado/medir-telas.sh` com FFCM_MEDIDA_ROTEIRO=tela-ficha.mjs
// (pilha descartável, Edge `api` e servidor local com o build do web). Só a pilha LOCAL.
//
// Passos do caderno nos pontos alterados, com casos e contas fictícios:
// - Administradora, CM responsável e Profissional vinculado abrem a Visão de P31 em 390 e 1440
//   px, rolam (gradual, rápida, salto ao fim, tecla End e link) e voltam à aba: toda seção sai da espera; com a tela ligada, um pedido de tela e um de blocos, nenhuma rota de
//   bloco antiga e nenhum bloco em erro; com ela desligada (404), as rotas por bloco, e o mesmo
//   texto da Visão (sem regressão). Capturas de cada combinação em FFCM_MEDIDA_SAIDA.
// - Negativos: Profissional em P32 (sem vínculo) não vê o caso; vínculo revogado entre duas
//   aberturas também não.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_SERVIDOR_LOCAL_PORTA: portaServidor,
  FFCM_MEDIDA_SAIDA: saida,
} = process.env;
assert.ok(supabaseUrl && anon && segredoJwt && portaServidor && saida);
assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1');
const banco = `supabase_db_${process.env.FFCM_PILHA_PROJETO || 'ffcmapp'}`;
const origem = `http://localhost:${portaServidor}`;
mkdirSync(saida, { recursive: true });

const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const sql = (entrada) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      banco,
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
const aad = (id) => ({ tabela: 'cadastro.paciente', registro_id: id, campo: 'nome', formato: 1 });
const [nome, outroNome] = await Promise.all([
  cifra.cifrar('Gabriel fictício', aad(caso)),
  cifra.cifrar('Marina fictícia', aad(outroCaso)),
]);
sql(`begin; set local session_replication_role=replica;
update cadastro.paciente set nome_cifrado=${textoSql(JSON.stringify(nome))} where id='${caso}';
update cadastro.paciente set nome_cifrado=${textoSql(JSON.stringify(outroNome))} where id='${outroCaso}';
commit;`);
const ligarTela = (ligada) =>
  sql(`update identidade.configuracao_sistema set valor='${ligada ? '["administrador","profissional"]' : '[]'}'
    where chave='ffcm.telas.ficha.perfis';`);

// Rotas de bloco que a tela substitui (a leitura de edição e a confirmação de vínculo ficam).
const antigas = [
  /\/api\/pacientes\/[^/]+\/(retrato-equipe|pendencias|linha-tempo|documentos|plano|rede-cuidado|tarefas|anamnese|previa-relatos)$/,
  /\/api\/casos\/[^/]+\/(etapa|andamento)$/,
];
const ehAntiga = (caminho) => antigas.some((padrao) => padrao.test(caminho));

const navegador = await chromium.launch();
const resultado = { aberturas: [], negativos: [] };

async function abrir(n, largura, altura, hash) {
  const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n, { fluxo });
  const contexto = await navegador.newContext({
    locale: 'pt-BR',
    viewport: { width: largura, height: altura },
    serviceWorkers: 'block',
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  await contexto.addCookies(
    [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
  );
  await contexto.addInitScript(
    ({ fluxo: f, sid }) => {
      sessionStorage.setItem('modo-acesso', 'google');
      sessionStorage.setItem('fluxo-google', f);
      sessionStorage.setItem('sessao-google', sid);
    },
    { fluxo, sid: sessao(n) },
  );
  const pagina = await contexto.newPage();
  const pedidos = [];
  pagina.on('requestfinished', (pedido) => {
    const url = new URL(pedido.url());
    if (!url.pathname.startsWith('/api/')) return;
    // A resposta de um pedido concluído já existe; o contexto pode fechar logo depois.
    pedido.response().then(
      (resposta) => pedidos.push({ caminho: url.pathname, status: resposta?.status() }),
      () => {},
    );
  });
  await pagina.goto(`${origem}/${hash}`);
  await pagina.waitForLoadState('networkidle');
  return { contexto, pagina, pedidos };
}

const texto = (pagina) =>
  pagina
    .locator('#ficha-painel')
    .innerText()
    .then((t) => t.replace(/\s+/g, ''));

try {
  // CM: o Profissional vinculado como responsável do caso (versão nova do acompanhamento, que
  // a limpeza apaga pelo próprio id).
  const versaoCm = '7e000000-0000-4000-8000-0000000000c1';
  const tornarCm = (sim) =>
    sql(`begin; set local session_replication_role=replica;
      ${
        sim
          ? `insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
             select '${versaoCm}','${caso}',coalesce(max(versao),0)+1,'ativo','10000000-0000-4000-8000-000000000002',
               gen_random_uuid(),'10000000-0000-4000-8000-000000000001' from cadastro.acompanhamento_caso where paciente_id='${caso}';`
          : `delete from cadastro.acompanhamento_caso where id='${versaoCm}';`
      } commit;`);
  const rolar = async (pagina, modo) => {
    if (modo === 'gradual') {
      // Cada seção passa pela vista, como numa leitura da página.
      const regioes = pagina.locator('[data-bloco]');
      for (let i = 0; i < (await regioes.count()); i += 1) {
        await regioes.nth(i).scrollIntoViewIfNeeded();
        await pagina.waitForTimeout(40);
      }
    } else if (modo === 'rapida') {
      // Rolagem rápida: passos grandes num quadro cada, sem parar em nenhuma seção.
      await pagina.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 1500) {
          window.scrollTo(0, y);
          await new Promise((r) => requestAnimationFrame(r));
        }
        window.scrollTo(0, document.body.scrollHeight);
      });
    } else if (modo === 'end') {
      // Tecla End.
      // Foco fora de qualquer controle: na lista de seções, End vai à última aba (e não rola).
      await pagina.bringToFront();
      await pagina.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      });
      // Uma folha modal aberta (tour de primeiro acesso) prende o teclado: fecha antes.
      for (let i = 0; i < 3 && (await pagina.locator('[data-forma="folha"]').count()); i += 1) {
        await pagina.keyboard.press('Escape');
        await pagina.waitForTimeout(200);
      }
      // Um clique num texto da Visão, como quem lê, define a área que o teclado rola.
      await pagina.locator('#ficha-painel h3').first().click();
      const antes = await pagina.evaluate(() => window.scrollY);
      await pagina.keyboard.press('End');
      const rolou = await pagina
        .waitForFunction((y) => window.scrollY > y, antes, { timeout: 5000 })
        .then(
          () => true,
          () => false,
        );
      if (!rolou) {
        const info = await pagina.evaluate(() => {
          const a = document.activeElement;
          const cadeia = [];
          for (let e = a; e; e = e.parentElement) {
            const st = getComputedStyle(e);
            if (/(auto|scroll)/.test(st.overflowY))
              cadeia.push(
                `${e.tagName}#${e.id}.${e.className} ${e.scrollHeight}/${e.clientHeight}`,
              );
          }
          return {
            ativo: `${a?.tagName}#${a?.id}`,
            cadeia,
            doc: document.documentElement.scrollHeight,
          };
        });
        throw new Error(`End não rolou: ${JSON.stringify(info)}`);
      }
    } else if (modo === 'link') {
      // Link para a última seção (como uma âncora): salto sem passar pelas do meio.
      await pagina.evaluate(() => {
        const secoes = document.querySelectorAll('#ficha-painel [data-bloco]');
        secoes[secoes.length - 1]?.scrollIntoView({ block: 'start' });
      });
    } else {
      // Salto direto ao fim da página.
      await pagina.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    }
    // O observador do navegador avisa no quadro seguinte; só então a rede começa.
    await pagina.waitForTimeout(500);
    await pagina.waitForLoadState('networkidle');
  };
  const ocupadas = (pagina) =>
    pagina.evaluate(() =>
      [...document.querySelectorAll('#ficha-painel [data-bloco]')]
        .filter(
          (r) => r.querySelector('[aria-busy="true"]') || r.getAttribute('aria-busy') === 'true',
        )
        .map((r) => r.getAttribute('data-bloco')),
    );

  for (const [perfil, n, cm] of [
    ['administrador', 1, false],
    ['cm', 2, true],
    ['profissional', 2, false],
  ]) {
    tornarCm(cm);
    try {
      for (const [largura, altura] of [
        [390, 844],
        [1440, 900],
      ]) {
        const textos = {};
        const falhasDesligada = new Set();
        const errosPorModo = {};
        for (const [modo, rolagem] of [
          ['desligada', 'gradual'],
          ['ligada', 'gradual'],
          ['ligada', 'rapida'],
          ['ligada', 'salto'],
          ['ligada', 'end'],
          ['ligada', 'link'],
        ]) {
          ligarTela(modo === 'ligada');
          const { contexto, pagina, pedidos } = await abrir(
            n,
            largura,
            altura,
            `#paciente/${caso}/visao`,
          );
          await pagina.locator('.visao-caso').waitFor();
          await rolar(pagina, rolagem);
          await pagina.evaluate(() => {
            document.dispatchEvent(new Event('visibilitychange'));
            window.scrollTo(0, 0);
          });
          // Toda seção sai da espera (o tempo é o da leitura, não o de uma nova rolagem).
          const espera = await pagina
            .waitForFunction(
              () => !document.querySelector('#ficha-painel [aria-busy="true"]'),
              undefined,
              { timeout: 15_000 },
            )
            .then(
              () => null,
              async () => ocupadas(pagina),
            );
          await pagina.waitForTimeout(200);
          const caminhos = pedidos.map((p) => p.caminho);
          const tela = caminhos.filter((c) => c === `/api/telas/ficha/${caso}`).length;
          const blocos = caminhos.filter((c) => c === `/api/telas/ficha/${caso}/blocos`).length;
          const rotasAntigas = caminhos.filter(ehAntiga);
          const erros = await pagina
            .locator('[data-bloco]', { hasText: 'Este bloco não foi carregado.' })
            .evaluateAll((regioes) => regioes.map((r) => r.getAttribute('data-bloco')).sort());
          const secoes = await pagina.evaluate(() =>
            [...document.querySelectorAll('#ficha-painel [data-bloco]')].map((r) =>
              r.getAttribute('data-bloco'),
            ),
          );
          await pagina.screenshot({
            path: join(saida, `${perfil}-${largura}-${modo}-${rolagem}.png`),
            fullPage: true,
          });
          resultado.aberturas.push({
            perfil,
            largura,
            modo,
            rolagem,
            secoes: secoes.length,
            pedidos: pedidos.length,
            tela,
            blocos,
            rotasAntigas: rotasAntigas.length,
            naoOk: pedidos
              .filter((p) => !(p.status >= 200 && p.status < 300))
              .map((p) => `${p.status} ${p.caminho}`),
            blocosEmErro: erros,
          });
          assert.equal(
            espera,
            null,
            `${perfil} ${largura} ${modo} ${rolagem}: seções em espera ${espera}`,
          );
          if (modo === 'desligada') {
            textos.desligada = await texto(pagina);
            errosPorModo.desligada = erros;
            assert.ok(rotasAntigas.length > 0, `${perfil} ${largura}: reserva sem rotas antigas`);
            assert.equal(blocos, 0);
            for (const p of pedidos)
              if (ehAntiga(p.caminho) && !(p.status >= 200 && p.status < 300))
                falhasDesligada.add(p.caminho);
          } else {
            assert.equal(tela, 1, `${perfil} ${largura} ${rolagem}: pedidos de tela ${tela}`);
            assert.ok(
              blocos >= 1 && blocos <= 3,
              `${perfil} ${largura} ${rolagem}: pedidos de blocos ${blocos}`,
            );
            // As seções vêm da tela: rota de bloco antiga só onde ela própria falha nesta fixture.
            const reservaIndevida = rotasAntigas.filter((c) => !falhasDesligada.has(c));
            assert.deepEqual(
              reservaIndevida,
              [],
              `${perfil} ${largura} ${rolagem}: rotas antigas ${reservaIndevida}`,
            );
            const novos = erros.filter((b) => !errosPorModo.desligada.includes(b));
            assert.deepEqual(
              novos,
              [],
              `${perfil} ${largura} ${rolagem}: blocos em erro só com a tela`,
            );
            if (rolagem === 'gradual') {
              textos.ligada = await texto(pagina);
              writeFileSync(join(saida, `${perfil}-${largura}.txt`), textos.ligada);
              if (erros.join() === errosPorModo.desligada.join())
                assert.equal(
                  textos.ligada,
                  textos.desligada,
                  `${perfil} ${largura}: Visão diferente`,
                );
            }
          }
          await contexto.close();
        }
      }
    } finally {
      tornarCm(false);
    }
  }

  // Negativos com a tela ligada.
  ligarTela(true);
  {
    const { contexto, pagina, pedidos } = await abrir(2, 390, 844, `#paciente/${outroCaso}/visao`);
    // Estado observável da recusa: a ficha some e a carteira volta.
    await pagina.waitForFunction(() => location.hash === '#carteira');
    const caminhos = pedidos.filter((p) => p.caminho.startsWith('/api/telas/'));
    const visivel = await pagina.getByText('Marina fictícia').count();
    resultado.negativos.push({
      caso: 'Profissional sem vínculo (P32)',
      hash: await pagina.evaluate(() => location.hash),
      tela: caminhos,
      nomeVisivel: visivel,
    });
    assert.equal(visivel, 0, 'nome do caso sem vínculo visível');
    assert.ok(
      caminhos.every((p) => p.status === 403 || p.status === 404),
      'tela entregou caso sem vínculo',
    );
    await contexto.close();
  }
  sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
      revogado_por_usuario_id='10000000-0000-4000-8000-000000000001',
      motivo_revogacao_cifrado=motivo_concessao_cifrado
      where paciente_id='${caso}' and usuario_id='10000000-0000-4000-8000-000000000002';`);
  try {
    const { contexto, pagina, pedidos } = await abrir(2, 390, 844, `#paciente/${caso}/visao`);
    // Estado observável da recusa: a ficha some e a carteira volta.
    await pagina.waitForFunction(() => location.hash === '#carteira');
    const tela = pedidos.filter((p) => p.caminho.startsWith('/api/telas/'));
    const visivel = await pagina.locator('.visao-caso').count();
    resultado.negativos.push({
      caso: 'vínculo revogado',
      hash: await pagina.evaluate(() => location.hash),
      tela,
      visao: visivel,
    });
    assert.equal(visivel, 0, 'Visão aberta com vínculo revogado');
    assert.ok(
      tela.every((p) => p.status === 403),
      'tela entregou caso com vínculo revogado',
    );
    await contexto.close();
  } finally {
    sql(`update cadastro.acesso_paciente set revogada_em=null, revogado_por_usuario_id=null,
        motivo_revogacao_cifrado=null
        where paciente_id='${caso}' and usuario_id='10000000-0000-4000-8000-000000000002';`);
  }
} finally {
  ligarTela(false);
  await navegador.close();
}
writeFileSync(join(saida, 'tela-ficha.json'), JSON.stringify(resultado, null, 1));
const linhas = [
  '| Perfil | Largura | Tela | Rolagem | Seções | Pedidos /api | Tela | Blocos | Rotas de bloco antigas | Não-2xx |',
  '|---|---|---|---|---|---|---|---|---|---|',
  ...resultado.aberturas.map(
    (a) =>
      `| ${a.perfil} | ${a.largura} | ${a.modo} | ${a.rolagem} | ${a.secoes} | ${a.pedidos} | ${a.tela} | ${a.blocos} | ${a.rotasAntigas} | ${a.naoOk.join('; ') || '—'} |`,
  ),
];
writeFileSync(join(saida, 'tela-ficha.md'), `${linhas.join('\n')}\n`);
console.log(linhas.join('\n'));
console.log(JSON.stringify(resultado.negativos));
console.log('TELA_FICHA_CONECTADA_OK');
