// Prova do item 46 no lote plano descartável. Invoke pelo roteiro medir-telas.sh.
// FFCM_MEDIDA_ROTEIRO=visao-caso.mjs FFCM_VIS_AUDITORIA=<pasta absoluta de evidências>
// FFCM_VIS_MODO=ligado ou desligado executa só o modo informado, em uma fixture nova.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_PILHA_PROJETO: projeto,
  FFCM_PILHA_DIR: pilha,
  FFCM_PILHA_SLOT: slot,
  FFCM_SERVIDOR_LOCAL_PORTA: porta,
  FFCM_VIS_AUDITORIA: saida,
  FFCM_VIS_MODO: selecao = 'ambos',
} = process.env;
assert.ok(supabaseUrl && anon && segredoJwt && pilha && saida && isAbsolute(saida));
assert.match(projeto ?? '', /^ffcmapp(?:-[a-z0-9-]+)?$/);
assert.match(slot ?? '', /^[1-4]$/);
assert.match(selecao, /^(ambos|ligado|desligado)$/);
const deslocamento = (Number(slot) - 1) * 20;
assert.equal(supabaseUrl, `http://127.0.0.1:${55421 + deslocamento}`);
assert.equal(Number(porta), 55427 + deslocamento);
const origem = `http://localhost:${porta}`;
const cm = pessoa(2);
const administradora = pessoa(1);
const casos = [
  { id: '40000000-0000-4000-8000-000000000031', largura: 390, bff: false },
  { id: '40000000-0000-4000-8000-000000000032', largura: 1440, bff: true },
];
const motivo = 'Organizar a rotina de chegada à escola — motivo fictício do item 46.';
const foco = 'Experimentar cartões no começo da rotina — objetivo fictício do item 46.';
const data = '2026-12-10';
const dataHora = `${data}T12:00:00.000Z`;
const log = [];
mkdirSync(saida, { recursive: true });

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
const cifrar = (tabela, registro_id, campo, texto, resto = {}) =>
  cifra.cifrar(texto, { tabela, registro_id, campo, formato: 1, ...resto });

async function prepararCasos() {
  const operacao = crypto.randomUUID();
  const concessao = cm.replace('10000000-', '30000000-');
  const email = 'pessoa-ficticia-2@example.test';
  const [nomeCm, emailCm, emailConcessao] = await Promise.all([
    cifrar('identidade.acesso_gerenciado', operacao, 'nome', 'CM fictício item 46'),
    cifrar('identidade.acesso_gerenciado', operacao, 'email', email),
    cifrar('identidade.concessao_equipe', concessao, 'email', email),
  ]);
  const lote = crypto.randomUUID();
  const comandos = [
    `insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id)
      values ('${lote}','fixture-visao-caso','${administradora}');`,
    `insert into operacao.configuracao_lote_teste(singleton,lote_teste_id)
      values (true,'${lote}') on conflict (singleton) do update set lote_teste_id=excluded.lote_teste_id;`,
    'set local session_replication_role = replica;',
    `update identidade.concessao_equipe set email_cifrado=${json(emailConcessao)} where id='${concessao}';`,
    `insert into identidade.acesso_gerenciado
      (operacao_id,usuario_id,concessao_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,subject_google,
      funcao,metodo,estado,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
      values ('${operacao}','${cm}','${concessao}',${json(nomeCm)},${json(emailCm)},'{}',
      identidade.email_auth_hmac_nativo('${cm}'),'google-${cm}','case_manager','google_workspace',
      'ativo','${administradora}','visao-${operacao}',repeat('a',43));`,
  ];
  for (const { id: paciente_id, bff } of casos) {
    const acesso = crypto.randomUUID();
    const registroAnamnese = crypto.randomUUID();
    const objetivo_id = crypto.randomUUID();
    const registroObjetivo = crypto.randomUUID();
    const evento = crypto.randomUUID();
    const secoes = [
      {
        id: 'Identificação e contexto',
        camposEsperados: ['Demanda'],
        respostas: [{ campo: 'Demanda', estado: 'pendente' }],
      },
      {
        id: 'Motivo e expectativa',
        camposEsperados: ['O que trouxe a família'],
        respostas: [
          {
            campo: 'O que trouxe a família',
            estado: 'informado',
            fonte: 'Entrevista fictícia',
            data,
            valor: motivo,
          },
        ],
      },
    ];
    const objetivo = {
      descricao: foco,
      area: 'Rotina',
      responsavel: 'Equipe fictícia',
      situacaoInicial: 'Rotina em construção',
      observacaoProgresso: 'Registrar chegadas',
      dataRevisao: '2027-01-12',
      estado: 'em andamento',
    };
    const [nome, motivoAcesso, anamnese, plano] = await Promise.all([
      cifrar('cadastro.paciente', paciente_id, 'nome', bff ? 'Rosa Fictícia' : 'Lara Fictícia'),
      cifrar('cadastro.acesso_paciente', acesso, 'motivo_concessao', 'Vínculo da prova local'),
      cifrar('cadastro.anamnese_versao', registroAnamnese, 'conteudo', JSON.stringify(secoes), {
        paciente_id,
        versao: 1,
      }),
      cifrar(
        'cadastro.objetivo_cuidado_versao',
        registroObjetivo,
        'conteudo',
        JSON.stringify({ objetivo, ator_usuario_id: cm, data: dataHora }),
        { paciente_id, objetivo_id, versao: 1 },
      ),
    ]);
    comandos.push(
      `update cadastro.paciente set nome_cifrado=${json(nome)},data_nascimento_cifrada=null where id='${paciente_id}';`,
      `insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
        select '${acesso}','${paciente_id}','${cm}','${administradora}',${json(motivoAcesso)}::jsonb
        where not exists (select from cadastro.acesso_paciente
          where paciente_id='${paciente_id}' and usuario_id='${cm}' and revogada_em is null);`,
      `insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
        values ('${evento}','${administradora}','fixture.visao_caso','paciente','${paciente_id}','permitido',gen_random_uuid());`,
      `insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
        select gen_random_uuid(),'${paciente_id}',coalesce(max(versao),0)+1,'entrada','${cm}','${evento}','${administradora}'
        from cadastro.acompanhamento_caso where paciente_id='${paciente_id}';`,
      `insert into cadastro.anamnese_versao(id,paciente_id,versao,conteudo_cifrado,criado_por_usuario_id)
        values ('${registroAnamnese}','${paciente_id}',1,${json(anamnese)},'${cm}');`,
      `insert into cadastro.objetivo_cuidado(id,paciente_id) values ('${objetivo_id}','${paciente_id}');`,
      `insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,conteudo_cifrado,criado_por_usuario_id,visibilidade)
        values ('${registroObjetivo}','${objetivo_id}',1,${json(plano)},'${cm}','interna');`,
    );
  }
  sql(`begin; ${comandos.join('\n')} commit;`);
}

const fluxo = (n) => `${'v'.repeat(20)}${String(n).padStart(2, '0')}`;
const caminhoCaso = (caso, recurso) => `/api/pacientes/${caso}/${recurso}`;
const rotaVisao = (id) => `${origem}/#paciente/${id}/visao`;
const modo = (bff) => (bff ? 'bff-ligado' : 'bff-desligado');

async function abrir(navegador, n, largura) {
  const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n, {
    fluxo: fluxo(n),
  });
  const contexto = await navegador.newContext({
    locale: 'pt-BR',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    viewport: { width: largura, height: largura === 390 ? 844 : 900 },
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  await contexto.addCookies(
    [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
  );
  await contexto.addInitScript(
    ({ f, sid }) => {
      sessionStorage.setItem('modo-acesso', 'google');
      sessionStorage.setItem('fluxo-google', f);
      sessionStorage.setItem('sessao-google', sid);
    },
    { f: fluxo(n), sid: sessao(n) },
  );
  return contexto.newPage();
}

async function pedir(pagina, n, caminho, rotulo, dados) {
  const resposta = await pagina.request.fetch(`${origem}${caminho}`, {
    method: dados === undefined ? 'GET' : 'POST',
    headers: {
      Origin: origem,
      'X-Fluxo': fluxo(n),
      'X-Sessao': sessao(n),
      ...(dados === undefined ? {} : { 'X-Chave-Idempotencia': crypto.randomUUID() }),
    },
    ...(dados === undefined ? {} : { data: dados }),
  });
  const corpo = await resposta.json().catch(() => null);
  const resultado = {
    status: resposta.status(),
    codigo: corpo?.erro?.codigo,
    temDados: Boolean(corpo && Object.hasOwn(corpo, 'dados')),
    edicao: resposta.headers()['x-ffcm-anamnese-edicao'],
  };
  log.push({ etapa: rotulo, ...resultado });
  return { ...resultado, dados: corpo?.dados };
}

function esperarStatus(result, status, etapa) {
  assert.equal(result.status, status, `${etapa}: ${result.codigo ?? 'sem código'}`);
  if (status === 403) {
    assert.equal(result.codigo, 'sem_permissao');
    assert.equal(result.temDados, false);
  }
}

async function revogar(admin, id) {
  const acesso = sql(`select id from cadastro.acesso_paciente
    where paciente_id='${id}' and usuario_id='${cm}' and revogada_em is null;`);
  assert.match(acesso, /^[0-9a-f-]{36}$/);
  const barreira = '/api/acessos/barreira';
  const consultar = async () => {
    const retorno = await pedir(admin, 1, barreira, 'estado da barreira');
    esperarStatus(retorno, 200, 'barreira');
    return retorno.dados;
  };
  let corrente = await consultar();
  const reconhecer = async () => {
    if (!corrente.resultado_pendente) return;
    esperarStatus(
      await pedir(admin, 1, `${barreira}/reconhecer`, 'reconhecer revogação anterior', {
        comando_id: corrente.resultado_pendente.recibo_id,
      }),
      200,
      'reconhecimento',
    );
    corrente = await consultar();
  };
  await reconhecer();
  if (corrente.reserva) {
    esperarStatus(
      await pedir(admin, 1, `${barreira}/encerrar`, 'encerrar reserva anterior', {
        epoca: corrente.epoca,
        reserva_id: corrente.reserva.id,
        comando_id: crypto.randomUUID(),
      }),
      200,
      'encerramento da reserva anterior',
    );
    corrente = await consultar();
    await reconhecer();
  }
  assert.ok(!corrente.reserva, 'A barreira conservou uma reserva após a reconciliação.');
  const reserva_id = crypto.randomUUID();
  esperarStatus(
    await pedir(admin, 1, `${barreira}/reservar`, 'reserva de revogação', {
      acao: 'revogar',
      paciente_id: id,
      acesso_id: acesso,
      versao_esperada: 1,
      reserva_id,
      epoca: corrente.epoca,
    }),
    200,
    'reserva de revogação',
  );
  esperarStatus(
    await pedir(admin, 1, caminhoCaso(id, `acessos/${acesso}/revogar`), 'gravar revogação', {
      reserva_id,
      geracao_reserva: corrente.epoca,
      entrada: { versao_esperada: 1, motivo: 'Prova local fictícia da Visão' },
    }),
    200,
    'gravar revogação',
  );
  const revogados = Number(
    sql(`select count(*) from cadastro.acesso_paciente
    where id='${acesso}' and revogada_em is not null;`),
  );
  assert.equal(revogados, 1);
  log.push({ etapa: 'vínculos revogados', quantidade: revogados });
}

async function capturar(pagina, nome) {
  const cabe = await pagina.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  assert.equal(cabe, true, 'rolagem horizontal');
  await pagina.screenshot({ path: join(saida, `${nome}.png`), animations: 'disabled' });
}

async function dispensarTour(pagina) {
  const tour = pagina.getByRole('button', { name: 'Pular o tour' });
  if (
    await tour.waitFor({ state: 'visible', timeout: 2500 }).then(
      () => true,
      () => false,
    )
  )
    await tour.click();
}

function acompanharPlano(pagina, id) {
  const pedidos = { tela: [], agregado: [], direto: [] };
  pagina.on('response', (resposta) => {
    const url = new URL(resposta.url());
    const tela = `/api/telas/ficha/${id}`;
    if (url.pathname === tela) pedidos.tela.push(resposta.status());
    if (
      url.pathname === `${tela}/blocos` &&
      url.searchParams.get('nomes')?.split(',').includes('plano')
    )
      pedidos.agregado.push(resposta.status());
    if (url.pathname === caminhoCaso(id, 'plano')) pedidos.direto.push(resposta.status());
  });
  return pedidos;
}

// Adia a releitura do Plano para confirmar que o bloco inferior está mostrando
// o guardado. A reconfirmação do vínculo usa o transporte normal do navegador.
async function pausarPlanoDaVisao(pagina, id) {
  let liberar;
  let recebeu = false;
  const pausa = new Promise((resolver) => {
    liberar = resolver;
  });
  await pagina.route(
    `${origem}${caminhoCaso(id, 'plano')}*`,
    async (rota) => {
      recebeu = true;
      await pausa;
      await rota.continue().catch(() => {});
    },
    { times: 1 },
  );
  return { recebeu: () => recebeu, liberar };
}

async function visibilidade(pagina, oculta) {
  return pagina.evaluate((oculta) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => oculta });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (oculta ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
    return document.getElementById('patients-view')?.hidden;
  }, oculta);
}

await prepararCasos();
const navegador = await chromium.launch();
try {
  const selecionados = casos.filter(
    ({ bff }) => selecao === 'ambos' || bff === (selecao === 'ligado'),
  );
  for (const { id, largura, bff } of selecionados) {
    const faixa = modo(bff);
    const apos = log.length;
    sql(`update identidade.configuracao_sistema
      set valor=${json(bff ? ['administrador', 'profissional'] : [])}
      where chave='ffcm.telas.ficha.perfis';`);
    const admin = await abrir(navegador, 1, largura);
    const pagina = await abrir(navegador, 2, largura);
    const pedidos = acompanharPlano(pagina, id);
    let pausaPlano;
    try {
      const d5 = await pedir(admin, 1, caminhoCaso(id, 'anamnese'), 'Anamnese D5');
      esperarStatus(d5, 200, 'Anamnese D5');
      assert.equal(d5.edicao, 'false');
      assert.equal(d5.dados?.secoes.length, 2);
      assert.equal(
        Number(
          sql(`select count(*) from cadastro.acesso_paciente
        where paciente_id='${id}' and usuario_id='${administradora}' and revogada_em is null;`),
        ),
        0,
      );
      await admin.goto(rotaVisao(id));
      await dispensarTour(admin);
      const topoAdmin = admin.locator('.visao-caso-abertura');
      await expect(topoAdmin.getByText(motivo, { exact: true })).toBeVisible();
      await expect(topoAdmin.getByText(foco, { exact: true })).toBeVisible();
      await expect(admin.getByRole('link', { name: 'Continuar cadastro' })).toHaveCount(0);
      await capturar(admin, `d5-${faixa}-${largura}`);

      const sessaoCm = await pedir(pagina, 2, '/api/sessao', 'sessão CM');
      esperarStatus(sessaoCm, 200, 'sessão CM');
      assert.equal(sessaoCm.dados.usuario.funcao, 'case_manager');
      await pagina.bringToFront();
      await pagina.goto(rotaVisao(id));
      await dispensarTour(pagina);
      const topo = pagina.locator('.visao-caso-abertura');
      const inferior = pagina.locator('[data-bloco="objetivos"]');
      const continuar = pagina.getByRole('link', { name: 'Continuar cadastro' });
      await expect(topo.getByText(motivo, { exact: true })).toBeInViewport({ ratio: 1 });
      await expect(topo.getByText(foco, { exact: true })).toBeInViewport({ ratio: 1 });
      await expect(continuar).toHaveAttribute('href', /\/cadastro-guiado\/responsaveis$/);
      await capturar(pagina, `cm-${faixa}-${largura}`);
      await inferior.scrollIntoViewIfNeeded();
      await expect(inferior.getByText(foco, { exact: true })).toBeVisible();
      assert.deepEqual(pedidos.tela, [bff ? 200 : 404]);
      assert.deepEqual(pedidos.agregado, bff ? [200] : []);
      assert.deepEqual(pedidos.direto, bff ? [] : [200]);
      log.push({
        etapa: 'consultas do Plano na abertura',
        tela: [...pedidos.tela],
        agregado: [...pedidos.agregado],
        direto: [...pedidos.direto],
      });
      await continuar.click();
      await expect(
        pagina.getByRole('heading', { name: 'Responsáveis e rede próxima', exact: true }),
      ).toBeVisible();
      pausaPlano = await pausarPlanoDaVisao(pagina, id);
      await pagina.getByRole('button', { name: 'Sair e continuar depois' }).click();
      await expect(continuar).toHaveAttribute('href', /\/cadastro-guiado\/responsaveis$/);
      await inferior.scrollIntoViewIfNeeded();
      await expect.poll(pausaPlano.recebeu).toBe(true);
      log.push({
        etapa: 'enquanto Plano relê com vínculo válido',
        inferiorVisivel: await inferior.getByText(foco, { exact: true }).isVisible(),
      });

      // O vínculo deixa de valer com a Visão aberta e os dois pontos já preenchidos.
      await revogar(admin, id);
      for (const recurso of ['vinculo', 'anamnese', 'plano']) {
        esperarStatus(
          await pedir(pagina, 2, caminhoCaso(id, recurso), `CM revogado: ${recurso}`),
          403,
          recurso,
        );
      }

      pagina.on('requestfailed', (pedido) => {
        if (new URL(pedido.url()).pathname === caminhoCaso(id, 'vinculo'))
          log.push({
            etapa: 'falha no transporte do vínculo',
            codigo: pedido.failure()?.errorText?.match(/net::[A-Z_]+/)?.[0] ?? 'abortado',
          });
      });
      assert.equal(await visibilidade(pagina, true), true);
      await expect(topo.getByText(motivo, { exact: true })).not.toBeVisible();
      await expect(topo.getByText(foco, { exact: true })).not.toBeVisible();
      await expect(inferior.getByText(foco, { exact: true })).not.toBeVisible();

      const respostaVinculo = pagina.waitForResponse(
        (resposta) => new URL(resposta.url()).pathname === caminhoCaso(id, 'vinculo'),
        { timeout: 15000 },
      );
      assert.equal(
        await visibilidade(pagina, false),
        true,
        'a ficha aguarda a confirmação ao voltar',
      );
      log.push({
        etapa: 'retorno antes de confirmar o vínculo',
        fichaOculta: true,
        inferiorVisivel: false,
      });
      const recusa = await respostaVinculo;
      const corpo = await recusa.json();
      esperarStatus(
        {
          status: recusa.status(),
          codigo: corpo.erro?.codigo,
          temDados: Object.hasOwn(corpo, 'dados'),
        },
        403,
        'revalidação da Visão com o Plano ainda pendente',
      );
      log.push({
        etapa: 'revalidação da Visão',
        status: 403,
        codigo: corpo.erro.codigo,
        temDados: false,
      });
      await expect(
        pagina.getByText('Não foi possível confirmar acesso à ficha. Confira a lista.'),
      ).toBeVisible({ timeout: 15000 });
      await expect(pagina.locator('.visao-caso')).toHaveCount(0);
      await expect(pagina.getByText(foco, { exact: true })).toHaveCount(0);
      await expect(pagina.getByText(motivo, { exact: true })).toHaveCount(0);
      pausaPlano.liberar();
      await pagina.waitForLoadState('networkidle');
      await expect(pagina).toHaveURL(/#carteira$/);
      await expect(pagina.locator('.visao-caso')).toHaveCount(0);
      await expect(pagina.getByText(foco, { exact: true })).toHaveCount(0);
      await expect(pagina.getByText(motivo, { exact: true })).toHaveCount(0);
      log.push({
        etapa: 'após vínculo 403 e soltura do Plano',
        visaoRemovida: true,
        temDados: false,
      });
      await capturar(pagina, `revogado-${faixa}-${largura}`);
    } finally {
      pausaPlano?.liberar();
      for (const linha of log.slice(apos)) linha.modo = faixa;
      await pagina.context().close();
      await admin.context().close();
    }
  }
  console.log(
    `VISÃO CONECTADA OK · BFF ${selecao}, CM e D5, retomada e revogação na ficha aberta.`,
  );
} finally {
  writeFileSync(join(saida, 'respostas.json'), `${JSON.stringify(log, null, 2)}\n`);
  await navegador.close();
}
