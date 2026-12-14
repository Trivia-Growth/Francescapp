import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect as verificar } from '@playwright/test';
import { caminhoCadastroRelatoPortal } from '../../packages/contracts/src/cadastro-relato-portal.ts';
import { sucessoRespostaSchema, uuidSchema } from '../../packages/contracts/src/comum.ts';
import {
  caminhoPreAnamneseCm,
  caminhoPreAnamnesePublica,
  emissaoPreAnamneseSchema,
  listaPreAnamneseSchema,
  pedidoPreAnamnesePublicaSchema,
  relatoParaRevisaoSchema,
} from '../../packages/contracts/src/pre-anamnese.ts';
import {
  confirmarAbaDaDisputa,
  criarContexto,
  trocarSessao,
} from './cadastro-relato-portal-abas.mjs';
import {
  armarSondaDiario,
  inspecionarDiario,
  lerDiario,
} from './cadastro-relato-portal-diario.mjs';
import {
  atores,
  casos,
  conta,
  novaSessaoFamiliar,
  origem,
  preparar,
  revogarPrimeiroVinculo,
  trocarTitular,
  usuario,
} from './cadastro-relato-portal-fixture.mjs';
import { reterResposta } from './cadastro-relato-portal-resposta-retida.mjs';

const fase = process.argv[2];
const evidencias = process.env.FFCM_2A_EVIDENCIA;
const expect = verificar.configure({ timeout: 15_000 });
assert.ok(evidencias?.startsWith(`${process.cwd()}/test-results/59-2a-chromium.`));
assert.ok(['fixture', 'desligada', 'ligada'].includes(fase));
const saida = join(evidencias, `${fase}.jsonl`);
const marcar = (etapa, resultado, linha, observacao) => {
  appendFileSync(saida, `${JSON.stringify({ fase, etapa, resultado, linha, observacao })}\n`, {
    mode: 0o600,
  });
  console.log(`[TESTE] ${etapa} ${resultado}`);
};
async function provar(etapa, executar) {
  try {
    const retorno = await executar();
    marcar(etapa, 'OK');
    return retorno;
  } catch (erro) {
    // Erros de Playwright podem incluir o endereço do link de uso único ou o texto do DOM.
    const rastro = erro instanceof Error ? (erro.stack ?? '') : '';
    const linha = rastro
      .split('\n')
      .slice(1)
      .map(
        (quadro) =>
          quadro.match(
            /cadastro-relato-portal-(?:chromium|fixture|resposta-retida|abas|diario)\.mjs:\d+:\d+/,
          )?.[0],
      )
      .find(Boolean);
    marcar(etapa, 'FALHOU', linha);
    throw new Error(`[TESTE] Falha na asserção ${etapa}.`);
  }
}

if (fase === 'fixture') {
  await provar('FIXTURE_CHROMIUM', preparar);
  process.exit(0);
}

const [primeiro, segundo] = casos;
const caminho = (caso) => caminhoCadastroRelatoPortal.replace(':paciente_id', caso.id);
const salvoA = '[TESTE] Rascunho salvo pela família A.';
const salvoB = '[TESTE] Rascunho salvo pela família B.';
const concorrente = '[TESTE] Revisão concorrente no Portal.';
const textoLocal = '[TESTE] Edição da primeira aba.';
const enviado = '[TESTE] Original do Portal.\nSegunda linha.';
const textoLink = '[TESTE] Relato somente do link público.';
const textoDiario = '[TESTE] Evolução compartilhada do Diário.';
const textoPrivado = '[TESTE] Evolução interna do Diário.';
const negarClinica = 'Não foi possível abrir o relato com esta referência.';

const contexto = (navegador, largura, credencial) =>
  criarContexto(navegador, origem, largura, credencial);

const secao = (pagina, nome) => pagina.locator('summary').filter({ hasText: nome });
const familiar = (pagina) => secao(pagina, 'Cadastro e relato');
const clinica = (pagina) => secao(pagina, 'Relato do Portal da Família');
const anamnese = (pagina) => pagina.getByRole('heading', { name: 'Anamnese de coordenação' });
const campo = (pagina) => pagina.getByRole('textbox', { name: 'Seu relato', exact: true });
const salvar = (pagina) => pagina.getByRole('button', { name: 'Salvar rascunho', exact: true });
const conferir = (pagina) =>
  pagina.getByRole('button', { name: 'Conferi os dados e quero continuar' });
async function navegar(pagina, caso, subsecao = 'dados') {
  await pagina.goto(`${origem}/#paciente/${caso.id}/${subsecao}`, {
    waitUntil: 'domcontentloaded',
  });
  await expect(pagina.locator('#ficha-title')).toContainText(caso.nome);
}
async function gravar(pagina, texto) {
  await campo(pagina).fill(texto);
  await salvar(pagina).click();
  await expect(pagina.getByText('Rascunho salvo.', { exact: true })).toBeVisible();
}
async function abrirOriginal(pagina, id, status = 200) {
  await pagina.getByLabel('Referência do relato').fill(id);
  const resposta = pagina.waitForResponse(
    (r) =>
      r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith(`/relatos-portal/${id}`),
  );
  await pagina.getByRole('button', { name: 'Abrir original' }).click();
  assert.equal((await resposta).status(), status);
  if (status !== 200) {
    await expect(pagina.getByText(negarClinica, { exact: true })).toBeVisible();
    await expect(anamnese(pagina)).toBeVisible();
    await expect(pagina.getByText(enviado, { exact: true })).toHaveCount(0);
  } else {
    const painel = clinica(pagina).locator('..');
    await expect(painel.getByText(enviado, { exact: true })).toBeVisible();
    await expect(painel.getByText(usuario(atores.familia), { exact: true })).toBeVisible();
    await expect(painel.getByText('Portal da Família', { exact: true })).toBeVisible();
    await expect(painel.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d\d-\d\dT/);
    await expect(painel.getByRole('button', { name: /incorporar/i })).toHaveCount(0);
  }
}

const marcarRetencao = (contexto) => (etapa, resultado) =>
  marcar(`RETENCAO_${contexto}_${etapa}`, resultado);

async function perderConfirmacao(pagina, url, botao) {
  const confirmou = Promise.withResolvers();
  await pagina.route(
    url,
    async (rota) => {
      let resposta;
      try {
        resposta = await rota.fetch({ maxRedirects: 0, timeout: 12_000 });
        assert.equal(resposta.status(), 200);
        const corpo = rota.request().postDataJSON();
        const { dados } = await resposta.json();
        await rota.abort('timedout');
        confirmou.resolve({ corpo, dados });
      } catch {
        await rota.abort().catch(() => {});
        confirmou.resolve(null);
      } finally {
        await resposta?.dispose();
      }
    },
    { times: 1 },
  );
  const pedido = pagina.waitForRequest((r) => r.url() === url && r.method() === 'POST');
  await botao.click();
  await pedido;
  await expect(pagina.getByRole('alert')).toBeVisible();
  const perdida = await confirmou.promise;
  assert.ok(perdida);
  return perdida;
}

async function respostaPreAnamnese(pagina, caminhoApi, acao, atuar) {
  const [resposta] = await Promise.all([
    pagina.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === caminhoApi &&
        r.request().method() === 'POST' &&
        r.request().postDataJSON()?.acao === acao,
    ),
    atuar(),
  ]);
  return resposta;
}

async function propostaDeLink(pagina, navegador, referenciaPortal, controles) {
  const painel = pagina.getByRole('region', { name: 'Pré-anamnese', exact: true });
  const caminhoCm = caminhoPreAnamneseCm.replace(':paciente_id', primeiro.id);
  const emitida = await respostaPreAnamnese(pagina, caminhoCm, 'emitir', () =>
    painel.getByRole('button', { name: 'Gerar link para a família', exact: true }).click(),
  );
  assert.equal(emitida.status(), 200);
  const { dados: emissao } = sucessoRespostaSchema(emissaoPreAnamneseSchema).parse(
    await emitida.json(),
  );
  const endereco = await painel
    .getByRole('textbox', { name: 'Link para compartilhar com a família' })
    .inputValue();
  assert.ok(new URL(endereco).origin === origem);
  assert.ok(/^[0-9a-f]{64}$/.test(new URL(endereco).hash.slice(1)));
  assert.ok(
    new URL(endereco).hash.slice(1) === emissao.token && emissao.destinatario === 'familia',
  );
  const anonimo = await contexto(navegador, 390);
  try {
    const formulario = await anonimo.newPage();
    await formulario.goto(endereco);
    await expect(formulario.getByRole('heading', { name: 'Quem está respondendo?' })).toBeVisible();
    assert.equal(new URL(formulario.url()).hash, '');
    await formulario.getByLabel('Seu nome').fill('[TESTE] Informante do link');
    await formulario.getByLabel('Sua relação com a pessoa atendida').selectOption('familiar');
    const continuar = formulario.getByRole('button', { name: 'Continuar', exact: true });
    await continuar.click();
    await expect(formulario.getByRole('heading', { name: 'Identificação' })).toBeFocused();
    await formulario.getByRole('textbox').fill(primeiro.nome);
    await continuar.click();
    await expect(formulario.getByRole('heading', { name: 'Motivo da procura' })).toBeVisible();
    await formulario.getByRole('textbox').fill(textoLink);
    for (let passo = 0; passo < 9; passo++) await continuar.click();
    await expect(formulario.getByRole('heading', { name: 'Confira suas respostas' })).toBeVisible();
    const post = await respostaPreAnamnese(formulario, caminhoPreAnamnesePublica, 'enviar', () =>
      formulario.getByRole('button', { name: 'Enviar respostas' }).click(),
    );
    controles.envio_200 = post.status() === 200;
    controles.envio_no_store = post.headers()['cache-control'] === 'private, no-store';
    const pedido = pedidoPreAnamnesePublicaSchema.safeParse(post.request().postDataJSON());
    controles.motivo_enviado_confere =
      pedido.success &&
      pedido.data.acao === 'enviar' &&
      pedido.data.token === emissao.token &&
      pedido.data.relato.respostas.motivo === textoLink;
    assert.ok(controles.envio_200 && controles.envio_no_store && controles.motivo_enviado_confere);
    await expect(formulario.getByRole('heading', { name: 'Respostas enviadas' })).toBeVisible();
    const reaberto = await anonimo.newPage();
    await reaberto.goto(endereco);
    await expect(reaberto.getByText(/^Este link não está disponível/)).toBeVisible();
    await expect(reaberto.getByRole('textbox')).toHaveCount(0);
  } finally {
    await anonimo.close();
  }
  const listada = await respostaPreAnamnese(pagina, caminhoCm, 'listar', () =>
    painel.getByRole('button', { name: 'Atualizar relatos' }).click(),
  );
  assert.equal(listada.status(), 200);
  const {
    dados: { links },
  } = sucessoRespostaSchema(listaPreAnamneseSchema).parse(await listada.json());
  controles.relato_emitido_listado = links.some(
    (item) =>
      item.id === emissao.id && item.recebido_em !== null && item.destinatario === 'familia',
  );
  assert.ok(controles.relato_emitido_listado);

  const lida = await respostaPreAnamnese(pagina, caminhoCm, 'ler', () =>
    painel.getByRole('button', { name: /^Relato de/ }).click(),
  );
  assert.equal(lida.status(), 200);
  const { dados: relato } = sucessoRespostaSchema(relatoParaRevisaoSchema).parse(await lida.json());
  controles.motivo_lido_confere =
    lida.request().postDataJSON()?.id === emissao.id &&
    relato.id === emissao.id &&
    relato.relato.respostas.motivo === textoLink;
  assert.ok(controles.motivo_lido_confere);

  await painel.getByLabel('Resposta para revisar').selectOption('motivo');
  const origemFamiliar = painel
    .getByRole('paragraph')
    .and(painel.getByText('Família', { exact: true }))
    .locator('..');
  // O textarea da revisão também contém o motivo. A prova exige o parágrafo do original.
  await expect(
    origemFamiliar.getByRole('paragraph').and(origemFamiliar.getByText(textoLink, { exact: true })),
  ).toBeVisible();
  controles.original_visivel = true;
  assert.ok(links.every((item) => item.id !== referenciaPortal));
  assert.ok(Object.values(relato.relato.respostas).every((valor) => valor !== enviado));
  await expect(painel.getByText(enviado, { exact: true })).toHaveCount(0);
  await expect(pagina.getByText(enviado, { exact: true })).toHaveCount(0);
  controles.portal_nao_promovido = true;
  await expect(
    painel.getByText('[TESTE] Resposta clínica inicial.', { exact: true }),
  ).toBeVisible();
}

async function publicarEvolucao(pagina, atividade, audiencia) {
  await expect(
    pagina.getByRole('heading', { name: 'Registrar evolução profissional' }),
  ).toBeVisible();
  const area = pagina.getByRole('textbox', { name: 'Área (obrigatória)' });
  if (await area.count()) await area.fill('[TESTE] Área de cuidado');
  const hoje = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(
    new Date(),
  );
  await pagina.getByRole('textbox', { name: 'Data do atendimento (obrigatória)' }).fill(hoje);
  await pagina
    .getByRole('textbox', { name: 'Atividade (obrigatória para publicar)' })
    .fill(atividade);
  await pagina.getByRole('combobox', { name: 'Quem verá este registro' }).click();
  await pagina.getByRole('option', { name: audiencia, exact: true }).click();
  await pagina.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(pagina.getByText(atividade, { exact: true })).toBeVisible();
}

async function provarDiario(pagina, { etapa, metodo, credencial, esperado }, atuar) {
  const encerrar = armarSondaDiario(pagina, metodo, origem, primeiro.id);
  const observacao = { sonda_http_ok: false };
  let acaoConcluida = false;
  let referencia;
  let passou;
  try {
    await atuar();
    acaoConcluida = true;
  } finally {
    const captura = encerrar();
    // A falha de coleta não substitui o erro original da interface.
    const rede = await lerDiario(captura, credencial, esperado).catch(() => undefined);
    if (rede) {
      observacao.sonda_http_ok = true;
      Object.assign(observacao, rede.observacao);
      referencia = rede.referencia;
    }
    const transporteConfirmado =
      observacao.status === 200 &&
      observacao.no_store &&
      observacao.origem_confere &&
      observacao.sessao_confere &&
      observacao.fluxo_confere &&
      observacao.envelope_confere;
    if (metodo === 'GET') {
      const dom = await inspecionarDiario(pagina, esperado).catch(() => undefined);
      observacao.sonda_dom_ok = dom !== undefined;
      Object.assign(observacao, dom);
      passou =
        acaoConcluida &&
        transporteConfirmado &&
        observacao.permitido_no_retorno &&
        observacao.interno_ausente_no_retorno &&
        observacao.aba_visivel &&
        observacao.diario_montado &&
        observacao.seletor_unico &&
        observacao.permitido_no_artigo &&
        observacao.interno_ausente_no_dom;
    } else {
      passou =
        acaoConcluida &&
        transporteConfirmado &&
        observacao.pedido_publicacao_nova &&
        observacao.pedido_estado_publicado &&
        observacao.pedido_audiencia_confere &&
        observacao.pedido_atividade_confere &&
        observacao.publicado_confere;
    }
    marcar(etapa, passou ? 'OK' : 'FALHOU', undefined, observacao);
  }
  assert.ok(passou, '[TESTE] A sonda não confirmou a operação do Diário.');
  return referencia;
}

const familiaA = await provar('SESSAO_FAMILIA_A', () => conta(atores.familia));
const familiaNova = await provar('SESSAO_FAMILIA_A_NOVA', () =>
  conta(atores.familia, novaSessaoFamiliar),
);
const familiaB = await provar('SESSAO_FAMILIA_B', () => conta(atores.outraFamilia));
const cm = await provar('SESSAO_CM_TITULAR', () => conta(atores.cm));
const naoTitular = await provar('SESSAO_CM_NAO_TITULAR', () => conta(atores.outroCm));
const profissional = await provar('SESSAO_PROFISSIONAL', () => conta(atores.profissional));
const admin = await provar('SESSAO_ADMINISTRADORA', () => conta(atores.admin));

const navegador = await chromium.launch().catch(() => {
  marcar('ABRIR_CHROMIUM', 'FALHOU');
  throw new Error('[TESTE] Chromium de bancada indisponível.');
});
try {
  if (fase === 'desligada') {
    for (const largura of [1440, 390])
      await provar(`FLAG_OFF_${largura}`, async () => {
        const cx = await contexto(navegador, largura, familiaA);
        try {
          const pagina = await cx.newPage();
          await navegar(pagina, primeiro);
          await familiar(pagina).press('Enter');
          await expect(
            pagina.getByText('O cadastro e relato está indisponível neste momento.'),
          ).toBeVisible();
          await expect(conferir(pagina)).toHaveCount(0);
          await expect(campo(pagina)).toHaveCount(0);
        } finally {
          await cx.close();
        }
      });
    process.exitCode = 0;
  } else {
    const cxFamilia = await contexto(navegador, 1440, familiaA);
    const pagina = await cxFamilia.newPage();
    await provar('I3_FEED_E_CONFERENCIA_1440', async () => {
      const resposta = await reterResposta(
        pagina,
        `${origem}/api/familiar/pacientes/${primeiro.id}/portal`,
        {
          registrar: marcarRetencao('FEED'),
          enquantoRetida: async (esperar) => {
            await navegar(pagina, primeiro);
            await esperar();
            await expect(familiar(pagina)).toHaveCount(0);
          },
        },
      );
      assert.equal(resposta, 'LIBERADA');
      await expect(familiar(pagina)).toBeVisible();
      await familiar(pagina).press('Enter');
      await expect(pagina.getByRole('heading', { name: 'Confira os dados' })).toBeVisible();
      await expect(clinica(pagina)).toHaveCount(0);
      await expect(pagina.getByText('Nome de preferência', { exact: true })).toBeVisible();
      await conferir(pagina).press('Enter');
      await expect(pagina.getByRole('heading', { name: 'Escreva seu relato' })).toBeFocused();
      await gravar(pagina, salvoA);
    });

    const cxOutra = await contexto(navegador, 390, familiaB);
    const outra = await cxOutra.newPage();
    await provar('I3_OUTRA_FAMILIA_AUDIENCIA_390', async () => {
      await navegar(outra, primeiro);
      await familiar(outra).click();
      await expect(conferir(outra)).toBeVisible();
      await conferir(outra).click();
      await gravar(outra, salvoB);
    });

    await provar('I5_TROCA_DE_CASO_RESPOSTA_TARDIA', async () => {
      await familiar(pagina).click();
      await expect(campo(pagina)).toHaveCount(0);
      const resposta = await reterResposta(pagina, `${origem}${caminho(primeiro)}`, {
        registrar: marcarRetencao('CASO'),
        aceitarCancelamento: true,
        assercao: ({ dados }) => assert.ok(dados?.texto === salvoA),
        enquantoRetida: async (esperar) => {
          await familiar(pagina).click();
          await esperar();
          await navegar(pagina, segundo);
          await familiar(pagina).click();
          await expect(conferir(pagina)).toBeVisible();
        },
      });
      await expect(conferir(pagina)).toBeVisible();
      await expect(campo(pagina)).toHaveCount(0);
      marcar('RESPOSTA_DO_CASO_ANTERIOR', resposta);
      await pagina.goBack({ waitUntil: 'domcontentloaded' });
      await expect(pagina.locator('#ficha-title')).toContainText(primeiro.nome);
      await expect(campo(pagina)).toHaveCount(0);
    });

    await provar('I5_TROCA_DE_CONTA_NO_MESMO_CASO', async () => {
      const resposta = await reterResposta(pagina, `${origem}${caminho(primeiro)}`, {
        registrar: marcarRetencao('CONTA'),
        aceitarCancelamento: true,
        assercao: ({ dados }) => assert.ok(dados?.texto === salvoA),
        enquantoRetida: async (esperar) => {
          await familiar(pagina).click();
          await esperar();
          await trocarSessao(cxFamilia, pagina, familiaB);
          const leituraB = pagina.waitForRequest(
            (r) => r.url() === `${origem}${caminho(primeiro)}` && r.method() === 'GET',
          );
          await familiar(pagina).click();
          const cabecalhosB = (await leituraB).headers();
          assert.ok(
            cabecalhosB['x-sessao'] === familiaB.sid && cabecalhosB['x-fluxo'] === familiaB.fluxo,
          );
          await expect(campo(pagina)).toHaveValue(salvoB);
        },
      });
      marcar('RESPOSTA_DA_CONTA_ANTERIOR', resposta);
      await expect(campo(pagina)).toHaveValue(salvoB);
      await trocarSessao(cxFamilia, pagina, familiaNova);
      const leituraNova = pagina.waitForRequest(
        (r) => r.url() === `${origem}${caminho(primeiro)}` && r.method() === 'GET',
      );
      await familiar(pagina).click();
      const cabecalhosNova = (await leituraNova).headers();
      assert.ok(
        cabecalhosNova['x-sessao'] === familiaNova.sid &&
          cabecalhosNova['x-fluxo'] === familiaNova.fluxo,
      );
      await expect(campo(pagina)).toHaveValue(salvoA);
      await campo(pagina).fill(textoLocal);
      await familiar(pagina).click();
      await expect(campo(pagina)).toHaveCount(0);
      await familiar(pagina).click();
      await expect(campo(pagina)).toHaveValue(salvoA);
    });

    const cxTentativa = await contexto(navegador, 1440, familiaNova);
    const tentativa = await cxTentativa.newPage();
    const confirmarAba = (tela, etapa, abrirFicha) =>
      confirmarAbaDaDisputa(tela, {
        origem,
        idCaso: primeiro.id,
        titular: usuario(atores.familia),
        credencial: familiaNova,
        abrirFicha,
        abrirRelato: () => familiar(tela).click(),
        registrar: (resultado, resumo) => marcar(etapa, resultado, undefined, resumo),
      });
    await provar('ABAS_DA_DISPUTA_COM_SESSAO_ATUAL', async () => {
      await confirmarAba(pagina, 'DISPUTA_ABA_PRINCIPAL', async () => {
        await pagina.reload({ waitUntil: 'domcontentloaded' });
        await expect(pagina.locator('#ficha-title')).toContainText(primeiro.nome);
      });
      await confirmarAba(tentativa, 'DISPUTA_SEGUNDA_ABA', () => navegar(tentativa, primeiro));
    });
    await provar('CONFLITO_E_PERDA_DA_CONFIRMACAO', async () => {
      await expect(campo(tentativa)).toHaveValue(salvoA);
      await expect(campo(pagina)).toHaveValue(salvoA);
      await campo(pagina).fill(textoLocal);
      await gravar(tentativa, concorrente);
      await salvar(pagina).click();
      await pagina.getByRole('button', { name: 'Consultar revisão atual' }).click();
      await expect(pagina.getByText('Mantivemos seu texto aqui.', { exact: false })).toBeVisible();
      await expect(campo(pagina)).toHaveValue(textoLocal);
      const url = `${origem}${caminho(primeiro)}`;
      await campo(pagina).fill(enviado);
      const { corpo } = await perderConfirmacao(pagina, url, salvar(pagina));
      const repetir = pagina.waitForRequest((r) => r.url() === url && r.method() === 'POST');
      await salvar(pagina).click();
      assert.ok(JSON.stringify((await repetir).postDataJSON()) === JSON.stringify(corpo));
      await expect(pagina.getByText('Rascunho salvo.', { exact: true })).toBeVisible();
    });
    await cxTentativa.close();

    let referencia;
    await provar('ENVIO_E_RECIBO_PELA_INTERFACE', async () => {
      const url = `${origem}${caminho(primeiro)}`;
      const enviar = pagina.getByRole('button', { name: 'Enviar à coordenação' });
      const perdida = await perderConfirmacao(pagina, url, enviar);
      const recibo = pagina.waitForResponse(
        (r) =>
          r.url() === url &&
          r.request().method() === 'POST' &&
          r.request().postDataJSON()?.acao === 'enviar' &&
          r.status() === 200,
      );
      await enviar.click();
      await expect(pagina.getByRole('heading', { name: 'Relato recebido' })).toBeVisible();
      const confirmacao = await recibo;
      assert.deepEqual(confirmacao.request().postDataJSON(), perdida.corpo);
      const obtido = (await confirmacao.json()).dados.recibo;
      assert.deepEqual(obtido, perdida.dados.recibo);
      referencia = uuidSchema.parse(obtido.id);
    });

    const cxCm = await contexto(navegador, 1440, cm);
    const telaCm = await cxCm.newPage();
    await provar('I3_PERFIS_E_GUIA', async () => {
      for (const credencial of [admin, profissional]) {
        const cx = await contexto(navegador, 1440, credencial);
        try {
          const tela = await cx.newPage();
          await navegar(tela, primeiro, 'anamnese');
          await expect(anamnese(tela)).toBeVisible();
          await expect(familiar(tela)).toHaveCount(0);
          await expect(clinica(tela)).toHaveCount(0);
        } finally {
          await cx.close();
        }
      }
      await navegar(telaCm, primeiro, 'cadastro-guiado/historia');
      await expect(
        telaCm.getByRole('heading', {
          name: 'Anamnese — Contexto e história clínica',
          exact: true,
        }),
      ).toBeVisible();
      await expect(clinica(telaCm)).toHaveCount(0);
      await navegar(telaCm, primeiro, 'anamnese');
      await expect(anamnese(telaCm)).toBeVisible();
      await expect(familiar(telaCm)).toHaveCount(0);
    });

    const cxNaoTitular = await contexto(navegador, 390, naoTitular);
    const telaNaoTitular = await cxNaoTitular.newPage();
    await provar('LEITURA_ORIGINAL_E_RECUSA_CLINICA', async () => {
      await clinica(telaCm).click();
      await abrirOriginal(telaCm, referencia);
      await abrirOriginal(telaCm, crypto.randomUUID(), 404);
      await clinica(telaCm).click();
      await expect(telaCm.getByText(enviado, { exact: true })).toHaveCount(0);
      await navegar(telaNaoTitular, primeiro, 'anamnese');
      await clinica(telaNaoTitular).click();
      await abrirOriginal(telaNaoTitular, referencia, 403);
    });

    await provar('REGRESSAO_LINK_PUBLICO_USO_UNICO', async () => {
      const controles = {
        envio_200: false,
        envio_no_store: false,
        motivo_enviado_confere: false,
        relato_emitido_listado: false,
        motivo_lido_confere: false,
        original_visivel: false,
        portal_nao_promovido: false,
      };
      try {
        await propostaDeLink(telaCm, navegador, referencia, controles);
      } finally {
        marcar(
          'LINK_PUBLICO_CONTROLES',
          Object.values(controles).every(Boolean) ? 'OK' : 'FALHOU',
          undefined,
          controles,
        );
      }
    });
    await provar('REGRESSAO_DIARIO_PUBLICACAO_E_AUDIENCIA', async () => {
      await navegar(telaCm, primeiro, 'diario');
      await expect(telaCm.getByRole('heading', { name: 'Diário e evolução' })).toBeVisible();
      const permitido = await provarDiario(
        telaCm,
        {
          etapa: 'DIARIO_POST_COMPARTILHADO',
          metodo: 'POST',
          credencial: cm,
          esperado: { atividade: textoDiario, audiencia: 'equipe_e_familia' },
        },
        () => publicarEvolucao(telaCm, textoDiario, 'Equipe do caso e família'),
      );
      const interno = await provarDiario(
        telaCm,
        {
          etapa: 'DIARIO_POST_INTERNO',
          metodo: 'POST',
          credencial: cm,
          esperado: { atividade: textoPrivado, audiencia: 'equipe' },
        },
        () => publicarEvolucao(telaCm, textoPrivado, 'Equipe do caso'),
      );
      const distintos =
        permitido?.diario &&
        interno?.diario &&
        permitido.diario !== interno.diario &&
        permitido.versao !== interno.versao;
      marcar('DIARIO_PUBLICACOES_DISTINTAS', distintos ? 'OK' : 'FALHOU');
      assert.ok(distintos);
      await expect(telaCm.getByText(enviado, { exact: true })).toHaveCount(0);
      for (const [tela, credencial, etapa] of [
        [pagina, familiaNova, 'DIARIO_GET_FAMILIA_A'],
        [outra, familiaB, 'DIARIO_GET_FAMILIA_B'],
      ]) {
        await provarDiario(
          tela,
          {
            etapa,
            metodo: 'GET',
            credencial,
            esperado: {
              permitido,
              interno,
              atividade: textoDiario,
              atividadeInterna: textoPrivado,
            },
          },
          async () => {
            await navegar(tela, primeiro, 'diario');
            await expect(tela.getByText(textoDiario, { exact: true })).toBeVisible();
            await expect(tela.getByText(textoPrivado, { exact: true })).toHaveCount(0);
            await expect(tela.getByText(enviado, { exact: true })).toHaveCount(0);
          },
        );
      }
      await navegar(telaCm, primeiro, 'anamnese');
      await clinica(telaCm).click();
      await abrirOriginal(telaCm, referencia);
      await expect(
        clinica(telaCm).locator('..').getByText(textoDiario, { exact: true }),
      ).toHaveCount(0);
    });

    await provar('REVOGACAO_E_TROCA_DE_TITULAR', async () => {
      await navegar(pagina, primeiro);
      const url = `${origem}${caminho(primeiro)}`;
      revogarPrimeiroVinculo();
      const recusa = pagina.waitForResponse(
        (r) => r.url() === url && [401, 403].includes(r.status()),
      );
      await familiar(pagina).click();
      await recusa;
      await expect(pagina.getByRole('heading', { name: 'Relato recebido' })).toHaveCount(0);
      await expect(pagina.getByText(enviado, { exact: true })).toHaveCount(0);
      await expect(pagina.locator('#ficha-title').filter({ hasText: primeiro.nome })).toBeHidden();
      await clinica(telaCm).click();
      trocarTitular();
      await clinica(telaCm).click();
      await abrirOriginal(telaCm, referencia, 403);
      await abrirOriginal(telaNaoTitular, referencia);
    });
  }
} finally {
  await navegador.close();
}
