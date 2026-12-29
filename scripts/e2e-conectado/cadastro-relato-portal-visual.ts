import assert from 'node:assert/strict';
import { join } from 'node:path';
import {
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  chromium,
  expect,
} from '@playwright/test';
import { pacienteBasicoSchema } from '../../packages/contracts/src/cadastro.ts';
import {
  caminhoCadastroRelatoPortal,
  caminhoDisponibilidadeRelatoPortal,
  caminhoIncorporacaoRelatoPortal,
  caminhoOriginalRelatoPortal,
  caminhoRelatosPortalCm,
  definicaoAtualRelatoPortal,
  fonteRelatoPortal,
  incorporacaoRelatoPortalSchema,
  listaRelatosPortalSchema,
  originalRelatoPortalSchema,
  relatoParaIncorporarSchema,
  secaoRelatoPortal,
} from '../../packages/contracts/src/cadastro-relato-portal.ts';
import { erroRespostaSchema, sucessoRespostaSchema } from '../../packages/contracts/src/comum.ts';
import {
  caminhoPreAnamneseCm,
  caminhoPreAnamnesePublica,
  paginaPreAnamnese,
  pedidoPreAnamnesePublicaSchema,
  revogacaoPreAnamneseSchema,
  rotulosPreAnamnese,
} from '../../packages/contracts/src/pre-anamnese.ts';
import { contratosRotas } from '../../packages/contracts/src/rotas.ts';
import {
  type Ator,
  type Caso,
  type Credencial,
  atores,
  casos,
  chamar,
  conferirPapeisNaFixture,
  conferirSessao,
  conta,
  erroPublico,
  inserirNarrativo,
  origem,
  pastaEvidencias,
  prepararFixture,
  versoesDaAnamneseNaFixture,
} from './cadastro-relato-portal-visual-fixture.ts';

const { primeiro, segundo } = casos;
const { apoio, momentos, observacao } = definicaoAtualRelatoPortal;
const escolha = 'ainda não consegui observar';
const opcoes = ['ao organizar os passos', 'em deslocamentos'];
const cartao = 'Relato para a equipe';
const recibo = 'Relato recebido';
const painelRelatos = 'Relatos enviados pela família';
const textoInicial = '[TESTE] Uma pausa antes da atividade.';
const textoFinal =
  '[TESTE] Avisar sobre a visita antes ajuda a Rosa.\nEla escolhe a ordem dos passos.';
const modoProva = process.env.FFCM_PORTAL_VISUAL_MODO;
type Modo = 'toque' | 'teclado';
type Largura = 390 | 1440;

const comCaso = (caminho: string, caso: Caso) => caminho.replace(':paciente_id', caso.id);
const comRelato = (caminho: string, caso: Caso, id: string) =>
  comCaso(caminho, caso).replace(':relato_id', id);
const h = (p: Page, name: string) => p.getByRole('heading', { name, exact: true });
const b = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const campo = (p: Page) => p.getByRole('textbox', { name: /O que costuma ajudar/ });
const ver = (l: Locator) => expect(l).toBeVisible({ timeout: 15000 });
const tirar = (p: Page, nome: string) =>
  p.screenshot({
    path: join(pastaEvidencias, `${nome}.png`),
    animations: 'disabled',
    timeout: 10000,
  });

async function rodar<T>(etapa: string, acao: () => Promise<T>, pagina?: Page) {
  try {
    const valor = await acao();
    console.log(`${etapa}_OK`);
    return valor;
  } catch (erro) {
    // A mensagem do Playwright pode conter o link público ou o conteúdo do DOM.
    const linha =
      erro instanceof Error
        ? erro.stack
            ?.split('\n')
            .slice(1)
            .map(
              (quadro) =>
                quadro.match(/cadastro-relato-portal-visual(?:-fixture)?\.ts:\d+:\d+/)?.[0],
            )
            .find(Boolean)
        : undefined;
    console.error(`${etapa}_FALHOU${linha ? ` ${linha}` : ''}`);
    if (pagina) await tirar(pagina, `falha-${etapa.toLowerCase()}`).catch(() => undefined);
    throw new Error(`Falha na etapa ${etapa}.`);
  }
}

async function contexto(browser: Browser, largura: Largura, credencial?: Credencial) {
  const mobile = largura === 390;
  const ctx = await browser.newContext({
    locale: 'pt-BR',
    viewport: { width: largura, height: mobile ? 844 : 1000 },
    hasTouch: mobile,
    isMobile: mobile,
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  });
  ctx.setDefaultTimeout(15000);
  ctx.setDefaultNavigationTimeout(25000);
  await ctx.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  if (credencial) {
    await ctx.addCookies(
      credencial.cookies.map((cookie) => ({
        ...cookie,
        httpOnly: true,
        secure: false,
        sameSite: 'Lax',
      })),
    );
    const { modo, fluxo, sid } = credencial;
    await ctx.addInitScript(
      ({ modo, fluxo, sid }) => {
        sessionStorage.setItem('modo-acesso', modo);
        sessionStorage.setItem(`fluxo-${modo}`, fluxo);
        sessionStorage.setItem(`sessao-${modo}`, sid);
      },
      { modo, fluxo, sid },
    );
  }
  return ctx;
}

async function confirmarAba(p: Page, c: Credencial) {
  await p.addLocatorHandler(b(p, 'Pular o tour'), (botao) => botao.click());
  // A própria abertura do aplicativo emite esse GET com X-Fluxo. Não preenchemos
  // cabeçalhos da navegação nem antecipamos a chamada por page.request.
  const [r] = await Promise.all([
    p.waitForResponse(
      (resposta) =>
        resposta.url() === origem + c.caminhoSessao && resposta.request().method() === 'GET',
      { timeout: 25000 },
    ),
    p.goto(`${origem}/`, { waitUntil: 'domcontentloaded', timeout: 25000 }),
  ]);
  conferirSessao(
    c,
    'ABA',
    r.status(),
    new Headers(await r.allHeaders()),
    await r.json().catch(() => null),
    (await r.request().headerValue('x-fluxo')) === c.fluxo,
  );
}

async function controleDaFamilia(c: Credencial, caso: Caso) {
  const carteira = await chamar(c, '/api/familiar/pacientes');
  const detalhe = await chamar(c, `/api/familiar/pacientes/${caso.id}`);
  const disponibilidade = await chamar(c, caminhoDisponibilidadeRelatoPortal);
  console.log(
    JSON.stringify({
      etapa: 'CONTROLE_FAMILIA',
      ator: c.ator,
      carteira: carteira.status,
      detalhe: detalhe.status,
      disponibilidade: disponibilidade.status,
    }),
  );
  assert.equal(carteira.status, 200);
  assert.equal(detalhe.status, 200);
  assert.equal(disponibilidade.status, 200);
  const lista = sucessoRespostaSchema(contratosRotas.listarPacientes.saida).parse(
    await carteira.json(),
  );
  assert.ok(lista.dados.itens.some((item) => item.id === caso.id));
  const { dados } = sucessoRespostaSchema(pacienteBasicoSchema).parse(await detalhe.json());
  assert.ok(
    dados.id === caso.id && dados.nome === caso.nome && dados.nome_preferencia === caso.preferencia,
  );
  assert.equal((await disponibilidade.json()).dados?.disponivel, true);
}

async function controleClinico(c: Credencial, caso: Caso, permitir: boolean) {
  const r = await chamar(c, comCaso(caminhoRelatosPortalCm, caso));
  const corpo = await r.json().catch(() => null);
  const codigo = erroPublico(corpo);
  console.log(
    JSON.stringify({
      etapa: 'CONTROLE_CLINICO',
      ator: c.ator,
      caso: caso.id === primeiro.id ? 'primeiro' : 'segundo',
      status: r.status,
      codigo,
    }),
  );
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  if (permitir) {
    assert.equal(r.status, 200);
    sucessoRespostaSchema(listaRelatosPortalSchema).parse(corpo);
  } else {
    assert.ok(
      (r.status === 403 && codigo === 'sem_permissao') ||
        (r.status === 404 && codigo === 'nao_encontrado'),
      'Esperada recusa de alçada com sessão válida.',
    );
    assert.equal(corpo?.dados, undefined);
  }
}

async function conferirHttp(credenciais: Record<Ator, Credencial>) {
  conferirPapeisNaFixture();
  for (const c of Object.values(credenciais)) {
    await confirmarHttp(c);
  }
  await controleDaFamilia(credenciais.familia_a, primeiro);
  await controleDaFamilia(credenciais.familia_b, segundo);
  await controleClinico(credenciais.cm, primeiro, true);
  await controleClinico(credenciais.administradora, primeiro, true);
  await controleClinico(credenciais.administradora, segundo, true);
  await controleClinico(credenciais.profissional, primeiro, false);
}

async function confirmarHttp(c: Credencial) {
  const r = await chamar(c, c.caminhoSessao);
  conferirSessao(c, 'HTTP', r.status, r.headers, await r.json().catch(() => null), true);
}

async function conferirAbas(browser: Browser, credenciais: Record<Ator, Credencial>) {
  const abrir = async (ator: Ator, largura: Largura) => {
    const c = credenciais[ator];
    const ctx = await contexto(browser, largura, c);
    const pagina = await ctx.newPage();
    await rodar(`SESSAO_ABA_${ator.toUpperCase()}`, () => confirmarAba(pagina, c));
    return { ctx, pagina };
  };
  const familia = await abrir('familia_a', 390);
  const outraFamilia = await abrir('familia_b', 1440);
  const cm = await abrir('cm', 1440);
  const administradora = await abrir('administradora', 1440);
  const profissional = await abrir('profissional', 1440);
  await profissional.ctx.close();
  console.log('SESSOES_E_PAPEIS_CONFIRMADOS');
  return { familia, outraFamilia, cm, administradora };
}

async function abrir(p: Page, caso: Caso, secao = 'dados') {
  await p.goto(`${origem}/#paciente/${caso.id}/${secao}`, { waitUntil: 'domcontentloaded' });
}

async function acionar(l: Locator, modo: Modo) {
  if (modo === 'toque') await l.tap();
  else {
    await l.focus();
    await l.press('Enter');
  }
}
const avancar = (p: Page, modo: Modo) => acionar(b(p, 'Continuar'), modo);
const voltar = (p: Page, modo: Modo) => acionar(b(p, 'Voltar'), modo);

async function conferir(p: Page, caso: Caso, modo: Modo) {
  await abrir(p, caso);
  const regiao = p.getByRole('region', { name: 'Dados do caso', exact: true });
  await ver(regiao.getByText(caso.nome, { exact: true }));
  await ver(regiao.getByText(caso.preferencia, { exact: true }));
  await acionar(b(p, 'Conferi os dados e quero continuar'), modo);
  await ver(h(p, cartao));
}

async function editor(p: Page, modo: Modo, comConteudo = false) {
  await acionar(b(p, comConteudo ? 'Continuar relato' : 'Responder'), modo);
  await expect(h(p, apoio.pergunta)).toBeFocused();
}

async function vazio(p: Page, modo: Modo) {
  await expect(p.locator('input[type=radio]:checked')).toHaveCount(0);
  await avancar(p, modo);
  await expect(h(p, momentos.pergunta)).toBeFocused();
  await expect(p.locator('input[type=checkbox]:checked')).toHaveCount(0);
  await avancar(p, modo);
  await expect(campo(p)).toHaveValue('');
  await expect(b(p, 'Enviar para revisão')).toHaveCount(0);
  await ver(b(p, 'Responder depois'));
  await expect(h(p, recibo)).toHaveCount(0);
}

async function contrastarExemplo(controle: Locator): Promise<number> {
  return controle.evaluate((no) => {
    function luminosidade(cor: string): number {
      // RGB computado no Chromium. Falha se um tema interpolar para outra família de cor.
      const rgb = /^rgba?\((\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)(?:,\s*1)?\)$/.exec(
        cor,
      );
      if (!rgb) throw new Error(`Esperada cor RGB opaca, obtida ${cor}`);
      const linear = (canal: string) => {
        const n = Number(canal) / 255;
        return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
      };
      return (
        0.2126 * linear(rgb[1] ?? '') +
        0.7152 * linear(rgb[2] ?? '') +
        0.0722 * linear(rgb[3] ?? '')
      );
    }
    const exemplo = getComputedStyle(no, '::placeholder');
    if (Number(exemplo.opacity) !== 1)
      throw new Error('O exemplo precisa manter opacidade computada 1.');
    const primeiro = luminosidade(exemplo.color);
    const segundo = luminosidade(getComputedStyle(no).backgroundColor);
    return (Math.max(primeiro, segundo) + 0.05) / (Math.min(primeiro, segundo) + 0.05);
  });
}

async function conferirExemplo(p: Page, largura: Largura) {
  await expect(campo(p)).toHaveAttribute('placeholder', `ex.: ${observacao.exemplo}`);
  const medicao = await campo(p).evaluate((el) => ({
    janela: innerWidth,
    pagina: document.documentElement.scrollWidth,
    descricao: document.getElementById(el.getAttribute('aria-describedby') ?? '')?.textContent,
    exemplo: getComputedStyle(el, '::placeholder').color,
    texto: getComputedStyle(el).color,
  }));
  assert.equal(medicao.janela, largura);
  assert.ok(medicao.pagina <= largura + 1 && medicao.descricao?.includes(observacao.exemplo));
  assert.notEqual(medicao.exemplo, medicao.texto);
  const contraste = await contrastarExemplo(campo(p));
  console.log('CONTRASTE_EXEMPLO largura=%s razao=%s', largura, contraste.toFixed(2));
  assert.ok(contraste >= 4.5, 'O exemplo precisa de contraste de pelo menos 4,5:1.');
}

async function salvar(p: Page, modo: Modo, remocao = false) {
  await acionar(b(p, remocao ? 'Salvar a remoção' : 'Salvar e continuar depois'), modo);
  await ver(p.getByText('Rascunho salvo.', { exact: true }));
  await ver(h(p, cartao));
  await expect(h(p, recibo)).toHaveCount(0);
}

async function reabrir(p: Page, modo: Modo, comConteudo = false) {
  await p.reload({ waitUntil: 'domcontentloaded' });
  await editor(p, modo, comConteudo);
}

async function enviar(p: Page, modo: Modo, nome: string) {
  await acionar(b(p, 'Enviar para revisão'), modo);
  await ver(h(p, recibo));
  const comprovante = p.getByRole('region', { name: recibo, exact: true });
  await ver(comprovante.locator('time'));
  await expect(comprovante.getByRole('textbox')).toHaveCount(0);
  await tirar(p, nome);
}

async function celular(p: Page) {
  const modo = 'toque';
  await conferir(p, primeiro, modo);
  await editor(p, modo);
  await vazio(p, modo);
  await conferirExemplo(p, 390);
  await tirar(p, '390-exemplo-vazio');
  await acionar(b(p, 'Responder depois'), modo);
  await ver(h(p, cartao));

  await editor(p, modo);
  const ajuda = b(p, 'Ajuda sobre o relato para a equipe');
  await acionar(ajuda, modo);
  const dica = p.getByText(/Responda só ao que quiser/);
  await ver(dica);
  const caixa = await dica.boundingBox();
  assert.ok(caixa && caixa.x >= 0 && caixa.x + caixa.width <= 391);
  await tirar(p, '390-radio-ajuda');
  await acionar(ajuda, modo);
  await acionar(p.getByText(escolha, { exact: true }), modo);
  await salvar(p, modo);
  await reabrir(p, modo, true);
  await expect(p.getByRole('radio', { name: escolha })).toBeChecked();
  await acionar(b(p, 'Limpar escolha'), modo);
  await salvar(p, modo, true);
  await reabrir(p, modo);
  await expect(p.locator('input[type=radio]:checked')).toHaveCount(0);
  await avancar(p, modo);
  for (const nome of opcoes) await acionar(p.getByText(nome, { exact: true }), modo);
  await salvar(p, modo);
  await reabrir(p, modo, true);
  await avancar(p, modo);
  for (const nome of opcoes) await expect(p.getByRole('checkbox', { name: nome })).toBeChecked();
  await tirar(p, '390-multipla-restaurada');
  for (const nome of opcoes) await acionar(p.getByText(nome, { exact: true }), modo);
  await salvar(p, modo, true);
  await reabrir(p, modo);
  await vazio(p, modo);
  await voltar(p, modo);
  await voltar(p, modo);
  await acionar(p.getByText(escolha, { exact: true }), modo);
  await avancar(p, modo);
  await avancar(p, modo);
  await enviar(p, modo, '390-recibo-escolha');
}

async function desktop(p: Page, ctx: BrowserContext) {
  const modo = 'teclado';
  await conferir(p, segundo, modo);
  await editor(p, modo);
  await p.keyboard.press('Tab');
  await expect(p.getByRole('radio').first()).toBeFocused();
  await p.keyboard.press('Space');
  await expect(p.getByRole('radio').first()).toBeChecked();
  await p.keyboard.press('ArrowDown');
  await expect(p.getByRole('radio').nth(1)).toBeChecked();
  await acionar(b(p, 'Limpar escolha'), modo);
  await vazio(p, modo);
  await conferirExemplo(p, 1440);
  await tirar(p, '1440-exemplo-vazio');
  await campo(p).fill(textoInicial);
  await salvar(p, modo);
  await reabrir(p, modo, true);
  await avancar(p, modo);
  await avancar(p, modo);
  await expect(campo(p)).toHaveValue(textoInicial);
  await campo(p).focus();
  await p.keyboard.press('Control+a');
  await p.keyboard.press('Backspace');
  await salvar(p, modo, true);
  await reabrir(p, modo);
  await vazio(p, modo);
  await tirar(p, '1440-texto-removido');
  await campo(p).fill(textoInicial);
  await salvar(p, modo);

  const aba = await ctx.newPage();
  await abrir(aba, segundo);
  await editor(aba, modo, true);
  await avancar(aba, modo);
  await avancar(aba, modo);
  await expect(campo(aba)).toHaveValue(textoInicial);
  await editor(p, modo, true);
  await avancar(p, modo);
  await avancar(p, modo);
  await campo(p).fill(textoFinal);
  await salvar(p, modo);
  const [conflito] = await Promise.all([
    aba.waitForResponse(
      (r) =>
        r.url() === origem + comCaso(caminhoCadastroRelatoPortal, segundo) &&
        r.request().method() === 'POST',
    ),
    acionar(b(aba, 'Enviar para revisão'), modo),
  ]);
  assert.equal(conflito.status(), 409);
  await ver(b(aba, 'Consultar revisão atual'));
  await expect(h(aba, recibo)).toHaveCount(0);
  await tirar(aba, '1440-conflito-duas-abas');
  await acionar(b(aba, 'Consultar revisão atual'), modo);
  await expect(campo(aba)).toHaveValue(textoFinal);
  await enviar(aba, modo, '1440-recibo-texto');
  await aba.close();
}

async function originalDoCm(cm: Credencial, caso: Caso, id: string) {
  assert.equal(cm.ator, 'cm');
  const r = await chamar(cm, comRelato(caminhoOriginalRelatoPortal, caso, id));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const lido = sucessoRespostaSchema(originalRelatoPortalSchema).parse(await r.json()).dados;
  assert.equal(lido.id, id);
  assert.equal(lido.paciente_id, caso.id);
  return lido;
}

async function abrirRelato(p: Page, c: Credencial, caso: Caso, esperado: string) {
  await abrir(p, caso, 'anamnese');
  await p.getByText(painelRelatos, { exact: true }).click();
  const r = await chamar(c, comCaso(caminhoRelatosPortalCm, caso));
  assert.equal(r.status, 200);
  const [item] = sucessoRespostaSchema(listaRelatosPortalSchema).parse(await r.json()).dados.itens;
  assert.ok(item);
  const caminho = comRelato(caminhoIncorporacaoRelatoPortal, caso, item.id);
  const [leitura] = await Promise.all([
    p.waitForResponse((r) => r.url() === origem + caminho && r.request().method() === 'GET'),
    b(p, 'Ler relato').click(),
  ]);
  assert.equal(leitura.status(), 200);
  assert.equal(await leitura.headerValue('cache-control'), 'private, no-store');
  const paraIncorporar = sucessoRespostaSchema(relatoParaIncorporarSchema).parse(
    await leitura.json(),
  ).dados;
  assert.equal(paraIncorporar.relato.id, item.id);
  assert.equal(paraIncorporar.relato.paciente_id, caso.id);
  assert.equal(paraIncorporar.relato.autor_id, item.autor_id);
  assert.equal(paraIncorporar.relato.recebido_em, item.recebido_em);
  assert.deepEqual(paraIncorporar.incorporacao, item.incorporacao);
  await ver(p.getByText(esperado, { exact: false }).first());
  return paraIncorporar.relato;
}

async function lerAnamnese(c: Credencial, caso: Caso) {
  const rota = contratosRotas.consultarAnamnese;
  const r = await chamar(c, comCaso(rota.caminho, caso));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const { dados } = sucessoRespostaSchema(rota.saida).parse(await r.json());
  assert.ok(dados, 'A fixture precisa ter uma Anamnese anterior à incorporação.');
  return dados;
}

async function incorporar(p: Page, cm: Credencial, familiar: Credencial) {
  const antes = await abrirRelato(p, cm, primeiro, escolha);
  assert.deepEqual(antes, await originalDoCm(cm, primeiro, antes.id));
  assert.equal(antes.autor_id, familiar.usuario);
  assert.equal(antes.texto, '');
  assert.equal(antes.orientacao?.definicao.apoio.pergunta, apoio.pergunta);
  const indice = antes.orientacao?.escolhas.apoio;
  assert.equal(
    typeof indice === 'number' && antes.orientacao?.definicao.apoio.opcoes[indice],
    escolha,
  );
  const anterior = await lerAnamnese(cm, primeiro);
  const versoesAntes = versoesDaAnamneseNaFixture(primeiro);
  assert.deepEqual(versoesAntes, [anterior.versao]);
  assert.ok(!anterior.secoes.some(({ id }) => id === secaoRelatoPortal));
  await tirar(p, '1440-cm-original');
  await b(p, 'Incorporar à Anamnese').click();
  await ver(h(p, 'Incorporar este relato?'));
  await tirar(p, '1440-cm-confirmacao');
  const versaoEsperada = anterior.versao + 1;
  const caminho = comRelato(caminhoIncorporacaoRelatoPortal, primeiro, antes.id);
  const [gravacao] = await Promise.all([
    p.waitForResponse((r) => r.url() === origem + caminho && r.request().method() === 'POST'),
    b(p, 'Incorporar').click(),
  ]);
  assert.equal(gravacao.status(), 200);
  assert.equal(await gravacao.headerValue('cache-control'), 'private, no-store');
  const resultado = sucessoRespostaSchema(incorporacaoRelatoPortalSchema).parse(
    await gravacao.json(),
  ).dados;
  assert.deepEqual(resultado, {
    incorporado: true,
    repeticao: false,
    anamnese_versao: versaoEsperada,
  });
  await ver(
    p.getByText(`Pronto. O relato agora faz parte da Anamnese (versão ${versaoEsperada}).`, {
      exact: true,
    }),
  );
  const incorporada = await lerAnamnese(cm, primeiro);
  const versoesEsperadas = [...versoesAntes, versaoEsperada];
  assert.equal(incorporada.versao, versaoEsperada);
  assert.deepEqual(versoesDaAnamneseNaFixture(primeiro), versoesEsperadas);
  assert.deepEqual(
    incorporada.secoes.filter(({ id }) => id !== secaoRelatoPortal),
    anterior.secoes,
  );
  const secoesPortal = incorporada.secoes.filter(({ id }) => id === secaoRelatoPortal);
  assert.equal(secoesPortal.length, 1);
  const respostas = secoesPortal[0]?.respostas;
  assert.equal(respostas?.length, 1);
  const entrada = respostas?.[0];
  assert.ok(entrada?.estado === 'informado');
  const dataEsperada = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(antes.recebido_em));
  assert.equal(entrada.valor, `${apoio.pergunta}\n${escolha}`);
  assert.equal(entrada.fonte, fonteRelatoPortal);
  assert.equal(entrada.data, dataEsperada);
  assert.deepEqual(entrada.origem_portal, { relato_id: antes.id, versao: antes.versao });
  await p.locator('summary').filter({ hasText: secaoRelatoPortal }).click();
  const grupo = p.getByRole('group', {
    name: `${secaoRelatoPortal} — ${entrada.campo}`,
    exact: true,
  });
  await expect(grupo.getByRole('textbox', { name: /^Resposta\b/ })).toHaveValue(entrada.valor);
  await expect(grupo.getByRole('textbox', { name: /^Fonte\b/ })).toHaveValue(fonteRelatoPortal);
  await expect(grupo.getByRole('textbox', { name: /^Data\b/ })).toHaveValue(
    dataEsperada.split('-').reverse().join('/'),
  );
  await tirar(p, '1440-cm-incorporado');
  const repeticao = await chamar(cm, caminho, 'POST');
  assert.equal(repeticao.status, 200);
  assert.equal(repeticao.headers.get('cache-control'), 'private, no-store');
  const reemitido = sucessoRespostaSchema(incorporacaoRelatoPortalSchema).parse(
    await repeticao.json(),
  ).dados;
  assert.equal(reemitido.repeticao, true);
  assert.equal(reemitido.anamnese_versao, versaoEsperada);
  assert.deepEqual(await originalDoCm(cm, primeiro, antes.id), antes);
  assert.deepEqual(await lerAnamnese(cm, primeiro), incorporada);
  assert.deepEqual(versoesDaAnamneseNaFixture(primeiro), versoesEsperadas);
  console.log('ANAMNESE_INCORPORACAO_VERSAO_FONTE_DATA_REFERENCIA_OK');
}

async function narrativo(p: Page, familia: Credencial, cm: Credencial) {
  const texto = '[TESTE] Rascunho narrativo anterior.';
  const id = await inserirNarrativo(familia, texto);
  await abrir(p, primeiro);
  const narracao = p.getByRole('textbox', { name: 'Seu relato', exact: true });
  await expect(narracao).toHaveValue(texto, { timeout: 15000 });
  await tirar(p, '1440-rascunho-narrativo');
  await b(p, 'Enviar à coordenação').click();
  await ver(h(p, recibo));
  const lido = await originalDoCm(cm, primeiro, id);
  assert.equal(lido.texto, texto);
  assert.equal(lido.orientacao, undefined);
}

const eJson = (tipo: string | null) =>
  tipo?.split(';')[0]?.trim().toLowerCase() === 'application/json';

async function conferirErroConviteRevogado(link: URL) {
  const pedido = pedidoPreAnamnesePublicaSchema.safeParse({
    acao: 'validar',
    token: link.hash.slice(1),
  });
  assert.ok(pedido.success, 'O convite fictício precisa ter um token válido.');
  // A tela usa só o status para erros. A prova do corpo usa o cliente HTTP,
  // pois o corpo observado pelo Playwright pode não estar disponível no Chromium.
  const resposta = await fetch(origem + caminhoPreAnamnesePublica, {
    method: 'POST',
    headers: { Origin: origem, 'Content-Type': 'application/json' },
    body: JSON.stringify(pedido.data),
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(16000),
  });
  assert.equal(resposta.status, 404);
  assert.ok(eJson(resposta.headers.get('content-type')), 'O 404 público deve ser JSON.');
  assert.equal(resposta.headers.get('cache-control'), 'private, no-store');
  const texto = await resposta.text();
  assert.ok(texto.trim(), 'O 404 público deve conter o envelope de erro.');
  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    assert.fail('O corpo do 404 público não é JSON válido.');
  }
  const erro = erroRespostaSchema.safeParse(corpo);
  assert.ok(
    erro.success && erro.data.erro.codigo === 'nao_encontrado',
    'O 404 público deve trazer só o erro nao_encontrado e seu request_id.',
  );
}

async function convite(browser: Browser, p: Page) {
  await abrir(p, primeiro, 'anamnese');
  const painel = p.locator('details').filter({
    has: p.locator('summary').filter({ hasText: /^Pré-anamnese ·/ }),
  });
  await painel.locator('summary').click();
  await painel.getByRole('button', { name: 'Gerar link para a família', exact: true }).click();
  const link = new URL(
    await painel
      .getByRole('textbox', { name: 'Link para compartilhar com a família' })
      .inputValue(),
  );
  assert.ok(link.origin === origem && link.pathname === paginaPreAnamnese);
  const anonimo = await contexto(browser, 390);
  try {
    const visitante = await anonimo.newPage();
    await visitante.goto(link.href, { waitUntil: 'domcontentloaded' });
    await ver(h(visitante, 'Quem está respondendo?'));
    assert.equal(new URL(visitante.url()).hash, '');
    await visitante.getByLabel('Seu nome').fill('[TESTE] Marta Exemplo');
    await visitante.getByLabel('Sua relação com a pessoa atendida').selectOption('familiar');
    await b(visitante, 'Continuar').click();
    await ver(h(visitante, rotulosPreAnamnese.identificacao));
    await visitante.getByRole('textbox').fill(primeiro.nome);
    await b(visitante, 'Continuar').click();
    await ver(h(visitante, rotulosPreAnamnese.motivo));
    await expect(visitante.getByRole('radio')).toHaveCount(0);
    await tirar(visitante, '390-convite-narrativo');

    const [revogacao] = await Promise.all([
      p.waitForResponse(
        (r) =>
          r.url() === origem + comCaso(caminhoPreAnamneseCm, primeiro) &&
          r.request().method() === 'POST',
      ),
      b(p, 'Revogar link').click(),
    ]);
    assert.equal(revogacao.status(), 200);
    sucessoRespostaSchema(revogacaoPreAnamneseSchema).parse(await revogacao.json());
    await ver(p.getByText('Link revogado.', { exact: true }));

    // Uma aba nova repete a validação ao abrir o convite. A aba anterior já leu e limpou o hash.
    const reaberto = await anonimo.newPage();
    const [validacao] = await Promise.all([
      reaberto.waitForResponse(
        (r) => r.url() === origem + caminhoPreAnamnesePublica && r.request().method() === 'POST',
      ),
      reaberto.goto(link.href, { waitUntil: 'domcontentloaded' }),
    ]);
    assert.equal(validacao.status(), 404);
    assert.ok(eJson(await validacao.headerValue('content-type')), 'O 404 da aba deve ser JSON.');
    await ver(reaberto.getByText(/^Este link não está disponível\./));
    assert.ok(new URL(reaberto.url()).hash === '', 'A aba pública precisa limpar o fragmento.');
    await tirar(reaberto, '390-convite-revogado');
    console.log('CONVITE_REVOGADO_404_ABA_OK');
    await conferirErroConviteRevogado(link);
    console.log('CONVITE_REVOGADO_OK');
  } finally {
    await anonimo.close();
  }
}

async function comChromium(executar: (browser: Browser) => Promise<void>) {
  const browser = await rodar('CHROMIUM_UNICO', () => chromium.launch());
  try {
    await executar(browser);
  } finally {
    await browser.close();
    console.log('CHROMIUM_BAIXADO');
  }
}

async function somenteConvite() {
  const cm = await rodar('ADMISSAO_FICTICIA_CM', () => conta('cm'));
  await rodar('SESSAO_HTTP_CM', () => confirmarHttp(cm));
  await comChromium(async (browser) => {
    const ctx = await contexto(browser, 1440, cm);
    const pagina = await ctx.newPage();
    await rodar('SESSAO_ABA_CM', () => confirmarAba(pagina, cm));
    await rodar('CONVITE_NARRATIVO', () => convite(browser, pagina));
    console.log('PORTAL_146_CONVITE_ISOLADO_OK');
  });
}

async function roteiroCompleto() {
  const chaves = Object.keys(atores) as Ator[];
  const credenciais = Object.fromEntries(
    await rodar('ADMISSOES_FICTICIAS', () =>
      Promise.all(chaves.map(async (ator) => [ator, await conta(ator)] as const)),
    ),
  ) as Record<Ator, Credencial>;
  await rodar('CONTROLES_HTTP', () => conferirHttp(credenciais));
  await comChromium(async (browser) => {
    const { familia, outraFamilia, cm, administradora } = await rodar('CONTROLES_ABAS', () =>
      conferirAbas(browser, credenciais),
    );
    await rodar(
      'PAINEL_RELATOS_CM',
      async () => {
        await abrir(cm.pagina, primeiro, 'anamnese');
        await ver(cm.pagina.getByText(painelRelatos, { exact: true }));
      },
      cm.pagina,
    );
    await rodar('FAMILIA_390', () => celular(familia.pagina), familia.pagina);
    await rodar(
      'FAMILIA_1440',
      () => desktop(outraFamilia.pagina, outraFamilia.ctx),
      outraFamilia.pagina,
    );
    await rodar(
      'EQUIPE_CM',
      () => incorporar(cm.pagina, credenciais.cm, credenciais.familia_a),
      cm.pagina,
    );
    await rodar(
      'EQUIPE_ADMINISTRADORA',
      async () => {
        const lido = await abrirRelato(
          administradora.pagina,
          credenciais.administradora,
          segundo,
          'Avisar sobre a visita',
        );
        // A leitura direta tem alçada mais restrita que o painel da equipe.
        const direto = await chamar(
          credenciais.administradora,
          comRelato(caminhoOriginalRelatoPortal, segundo, lido.id),
        );
        assert.equal(direto.status, 403);
        assert.equal(direto.headers.get('cache-control'), 'private, no-store');
        assert.equal(erroRespostaSchema.parse(await direto.json()).erro.codigo, 'sem_permissao');
        console.log('ORIGINAL_2A_ADMINISTRADORA_NEGADO_OK');
        assert.deepEqual(lido, await originalDoCm(credenciais.cm, segundo, lido.id));
        assert.equal(lido.autor_id, credenciais.familia_b.usuario);
        assert.equal(lido.texto, textoFinal);
        assert.deepEqual(lido.orientacao?.escolhas, { apoio: null, momentos: [] });
        await tirar(administradora.pagina, '1440-administradora-original');
      },
      administradora.pagina,
    );
    await rodar(
      'LEGADO_NARRATIVO',
      () => narrativo(outraFamilia.pagina, credenciais.familia_b, credenciais.cm),
      outraFamilia.pagina,
    );
    if (modoProva === 'portal') {
      console.log('PORTAL_146_AUTENTICADO_OK');
      return;
    }
    await rodar('CONVITE_NARRATIVO', () => convite(browser, cm.pagina));
    console.log('PORTAL_146_VISUAL_OK');
  });
}

try {
  assert.ok(
    modoProva === 'completo' || modoProva === 'portal' || modoProva === 'convite',
    'Modo da prova visual inválido.',
  );
  await rodar('FIXTURE_VISUAL', prepararFixture);
  if (modoProva === 'convite') await somenteConvite();
  else await roteiroCompleto();
} catch {
  process.exitCode = 1;
}
