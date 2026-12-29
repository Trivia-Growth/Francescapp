import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { configuracaoSistema } from '../../web/fixtures/administracao.js';
import { envelope } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { simularSemFieldSizing } from './area-texto-sem-field-sizing.js';

const capturas = process.env.CAPTURAS_DENSIDADE_52;
const caso = pacientes.itens[0];
const detalhe = `/api/pacientes/${caso.id}`;
const casos = `/api/casos/${caso.id}`;
const roteiro = 'Roteiro sugerido da anamnese';
const sugestoes = ['Identificação e contexto :: Demanda', 'Família e ambiente :: Rede de apoio'];
const ajustes = [
  {
    ...configuracaoSistema[0],
    chave: 'ffcm.anamnese.roteiro',
    rotulo: roteiro,
    descricao:
      'Perguntas oferecidas no preenchimento gradual. A equipe registra fonte e data por resposta e pode incluir campos livres conforme o acompanhamento do caso fictício.',
    tipo: 'lista',
    valor: sugestoes,
  },
  ...configuracaoSistema,
];
const demanda = 'Organizar horários da rotina após mudança de atividades.';
const leiturasDoCaso = new Map<string, unknown>([
  [
    `${casos}/etapa`,
    { etapa: 'planejamento', versao: 1, pode_alterar: false, motivos_atencao: [] },
  ],
  [`${casos}/andamento`, { andamento: { concluidos: 2, total: 5 } }],
  [
    `${detalhe}/pendencias`,
    {
      paciente_id: caso.id,
      estado: 'informacao_insuficiente',
      acordo: null,
      ultima_atualizacao_em: null,
      pendencias: [],
      perfil_escrita_acordo: false,
    },
  ],
  [
    `${detalhe}/anamnese`,
    {
      versao: 1,
      secoes: [
        {
          id: 'Identificação e contexto',
          camposEsperados: ['Demanda'],
          respostas: [
            {
              campo: 'Demanda',
              estado: 'informado',
              valor: demanda,
              fonte: 'Entrevista fictícia',
              data: '2026-12-10',
            },
          ],
        },
      ],
    },
  ],
  ['/api/anamnese/historico/disponibilidade', { disponivel: false, roteiro: sugestoes }],
]);

test.use({ deviceScaleFactor: 1, serviceWorkers: 'block', reducedMotion: 'reduce' });

test.beforeEach(async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('Origem local da prova deve ser fornecida pelo Playwright.');
  await page.addInitScript((sessao) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessao);
  }, sessaoAdministrador.session_id);
  await page.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== new URL(baseURL).origin) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    if (rota.request().method() !== 'GET')
      return rota.fulfill({ status: 405, json: { codigo: 'metodo_nao_permitido' } });
    if (url.pathname === '/api/admin/configuracao-sistema')
      return rota.fulfill({ json: envelope(ajustes) });
    if (url.pathname === detalhe)
      return rota.fulfill({ json: envelope({ ...caso, data_nascimento: null, contatos: [] }) });
    if (leiturasDoCaso.has(url.pathname))
      return rota.fulfill({ json: envelope(leiturasDoCaso.get(url.pathname)) });
    const resposta = responder(url.href);
    return resposta
      ? rota.fulfill({ json: resposta })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
});

function medir(alvo: Locator) {
  return alvo.evaluate((elemento) => {
    const estilo = getComputedStyle(elemento);
    const { width, height, left, top } = elemento.getBoundingClientRect();
    return {
      width,
      height,
      left,
      top,
      fonte: estilo.fontSize,
      peso: estilo.fontWeight,
      cor: estilo.color,
      redimensionamento: estilo.resize,
      entrelinha: estilo.lineHeight,
      padding: estilo.padding,
      raio: estilo.borderRadius,
      borda: estilo.borderTopWidth,
      sombra: estilo.boxShadow,
      mistura: estilo.mixBlendMode,
      filtro: estilo.filter,
    };
  });
}

async function caber(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
}

async function limitesDeTexto(alvo: Locator) {
  return alvo.evaluate((elemento) => {
    const intervalo = document.createRange();
    intervalo.selectNodeContents(elemento);
    const { left, right, top, bottom } = intervalo.getBoundingClientRect();
    return { left, right, top, bottom };
  });
}

async function limitesDeFoco(alvo: Locator) {
  await alvo.focus();
  await expect(alvo).toBeFocused();
  await expect(alvo).toHaveCSS('outline-style', 'solid');
  return alvo.evaluate((elemento) => {
    const estilo = getComputedStyle(elemento);
    const margem = Math.max(
      0,
      Number.parseFloat(estilo.outlineWidth) + Number.parseFloat(estilo.outlineOffset),
    );
    const { left, right, top, bottom } = elemento.getBoundingClientRect();
    return {
      left: left - margem,
      right: right + margem,
      top: top - margem,
      bottom: bottom + margem,
    };
  });
}

const testeDeToque = test.extend({ hasTouch: true });

async function abrirFormatoAvancado(linha: Locator) {
  await expect(linha.getByRole('textbox', { name: 'Pergunta', exact: true })).toHaveValue(
    'Demanda',
  );
  const campo = linha.locator('textarea[name="valor"]');
  await expect(campo).toBeHidden();
  await linha.getByText('Formato avançado', { exact: true }).click();
  await expect(campo).toHaveAccessibleName('Roteiro em formato avançado');
  await expect(campo).toHaveValue(sugestoes.join('\n'));
  return campo;
}

for (const largura of [390, 1440]) {
  const toque = largura === 390;
  const provar = toque ? testeDeToque : test;
  provar(`casca, Configuração e continuidade da Ficha em ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 900 });
    await page.goto('/web/index.html#administracao/configuracao');
    const linha = page.locator('.configuracao-ajuste').filter({ hasText: roteiro });
    const campo = await abrirFormatoAvancado(linha);
    await expect(campo).toBeVisible();
    await expect.poll(async () => (await medir(campo)).height).toBeGreaterThanOrEqual(84);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(toque);
    await expect(campo).toHaveCSS('font-size', toque ? '16px' : '14px');
    await expect(campo).toHaveCSS('font-weight', '400');
    await expect(campo).toHaveCSS('resize', 'vertical');
    await page.evaluate(() => document.fonts.ready);
    await caber(page);
    const botao = linha.getByRole('button', { name: 'Salvar', exact: true });
    await expect
      .poll(async () => (await medir(botao)).height)
      .toBeGreaterThanOrEqual(toque ? 44 : 38);
    const marca = page.locator('.casca-assinatura:visible').first();
    await expect(marca).toBeVisible();
    await expect
      .poll(() => marca.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await expect(marca).toHaveCSS('mix-blend-mode', 'normal');
    await expect(marca).toHaveCSS(
      'filter',
      'brightness(0) saturate(1) invert(0.36) sepia(0.13) saturate(7.37) hue-rotate(69deg)',
    );
    const proporcao = await medir(marca);
    expect(proporcao.width / proporcao.height).toBeCloseTo(1980 / 575, 2);

    if (capturas) {
      const alvos = {
        barra: page.locator('.casca-topbar'),
        marca,
        titulo: page.getByRole('heading', { name: 'Configuração do sistema' }),
        lista: page.locator('.configuracao-ajustes'),
        linha,
        rotulo: linha.locator('.configuracao-ajuste-contexto > label'),
        descricao: linha.locator('.configuracao-ajuste-contexto p'),
        campo,
        botao,
        numero: page.getByRole('textbox', { name: 'Antecedência do aviso de revisão (dias)' }),
      };
      const medidas = Object.fromEntries(
        await Promise.all(
          Object.entries(alvos).map(async ([nome, alvo]) => [nome, await medir(alvo)]),
        ),
      );
      const viewport = await page.evaluate(() => ({
        largura: innerWidth,
        altura: innerHeight,
        dpr: devicePixelRatio,
        escalaVisual: visualViewport?.scale,
        raiz: getComputedStyle(document.documentElement).fontSize,
      }));
      await writeFile(
        join(capturas, `medidas-${largura}.json`),
        JSON.stringify({ ...viewport, medidas }, null, 2),
      );
      await page.screenshot({ path: join(capturas, `configuracao-${largura}.png`) });
      await campo.evaluate((elemento) => elemento.scrollIntoView({ block: 'center' }));
      await page.screenshot({ path: join(capturas, `roteiro-${toque ? 16 : 14}-${largura}.png`) });
      if (!toque) {
        // A/B do campo com mouse. Em toque, 16 px é a medida mínima.
        await campo.evaluate((elemento: HTMLElement) => {
          elemento.style.fontSize = '1rem';
        });
        await expect(campo).toHaveCSS('font-size', '16px');
        await page.screenshot({ path: join(capturas, `roteiro-16-${largura}.png`) });
        await campo.evaluate((elemento: HTMLElement) => {
          elemento.style.removeProperty('font-size');
          window.scrollTo(0, 0);
        });
      }
    }

    await page.goto('/web/index.html#carteira');
    const lista = page.locator('#lista-view');
    await lista.getByRole('button', { name: 'Novo caso', exact: true }).click();
    const dialogo = page.getByRole('dialog', { name: 'Novo caso' });
    await expect(dialogo.locator('#patient-name')).toBeVisible();
    await caber(page);
    if (capturas) await page.screenshot({ path: join(capturas, `novo-caso-${largura}.png`) });
    await page.keyboard.press('Escape');
    await expect(dialogo).toBeHidden();
    await lista.locator(`[data-paciente-id="${caso.id}"]`).click();
    const ficha = page.locator('#ficha-view');
    await expect(
      ficha.getByRole('heading', { name: 'Visão do caso', exact: true, level: 2 }),
    ).toBeVisible();
    await expect(ficha.getByText('Planejamento', { exact: true }).first()).toBeVisible();
    await caber(page);
    if (capturas) await page.screenshot({ path: join(capturas, `visao-${largura}.png`) });
    await ficha.getByRole('tab', { name: 'Anamnese', exact: true }).click();
    await expect(ficha.getByRole('heading', { name: 'Anamnese de coordenação' })).toBeVisible();
    await ficha
      .getByRole('button', { name: 'Editar esta seção · Identificação e contexto', exact: true })
      .click();
    await expect(ficha.locator('textarea').filter({ visible: true }).first()).toHaveValue(demanda);
    await caber(page);
    if (capturas) await page.screenshot({ path: join(capturas, `anamnese-${largura}.png`) });

    await page.goto('/web/index.html#administracao/configuracao');
    await abrirFormatoAvancado(linha);
    await expect(campo).toBeVisible();
    await campo.focus();
    await expect(campo).toBeFocused();
    await expect(campo).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Tab');
    await campo.press('Tab');
    await botao.focus();
    await expect(botao).toBeFocused();
    await expect(botao).toHaveCSS('outline-style', 'solid');
    await page.setViewportSize({ width: 320, height: 844 });
    await caber(page);
  });

  test(`assinatura mantém contraste e alternativa textual em ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 844 });
    await page.goto('/web/index.html#administracao/configuracao');
    const marca = page.locator('.casca-assinatura:visible').first();
    await expect(marca).toBeVisible();
    if (largura === 1440) {
      const compactar = page.getByRole('button', { name: 'Compactar navegação' });
      await compactar.click();
      await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();
      const trilho = await medir(marca);
      expect(trilho.width / trilho.height).toBeCloseTo(1980 / 575, 2);
      await page.getByRole('button', { name: 'Expandir navegação' }).click();
    }
    await page.emulateMedia({ forcedColors: 'active' });
    await expect(marca).toHaveCSS('background-color', 'rgb(80, 103, 78)');
    await page.emulateMedia({ forcedColors: 'none' });
    await page.route(
      (url) => url.searchParams.has('falha-marca-52'),
      (rota) => rota.abort(),
    );
    await marca.evaluate((img: HTMLImageElement) => {
      const invalida = new URL(img.src);
      invalida.searchParams.set('falha-marca-52', 'sim');
      img.src = invalida.href;
    });
    const alternativa = page.locator('.casca-marca-texto:visible').first();
    await expect(alternativa).toHaveText('Francescato');
    await expect(alternativa).toHaveCSS('color', 'rgb(80, 103, 78)');
    await caber(page);
    const tamanho = await medir(alternativa);
    // Ampliação apenas de texto nesta prova, sem alterar viewport, DPR ou zoom do navegador.
    await page.locator('html').evaluate((raiz: HTMLElement) => {
      raiz.style.fontSize = '200%';
    });
    await expect(alternativa).toHaveCSS('font-size', `${2 * Number.parseFloat(tamanho.fonte)}px`);
    await page.keyboard.press('Tab');
    if (largura === 390) {
      const menu = await limitesDeFoco(page.locator('.casca-menu-movel'));
      const acoes = await page.locator('.casca-acoes').boundingBox();
      const texto = await limitesDeTexto(alternativa);
      expect(acoes).not.toBeNull();
      expect(texto.left).toBeGreaterThanOrEqual(menu.right);
      expect(texto.right).toBeLessThanOrEqual(acoes?.x ?? 0);
      if (capturas) await page.screenshot({ path: join(capturas, 'fallback-movel-390.png') });
      return;
    }

    const lateral = page.locator('.casca-lateral');
    const primeiroDestino = lateral.locator('.casca-destino').first();
    for (const [rotulo, estado] of [
      ['Compactar navegação', 'aberta'],
      ['Expandir navegação', 'recolhida'],
    ]) {
      const alternar = page.getByRole('button', { name: rotulo });
      const acima = await limitesDeFoco(alternar);
      const abaixo = await limitesDeFoco(primeiroDestino);
      const texto = await limitesDeTexto(alternativa);
      const moldura = await lateral.boundingBox();
      expect(moldura).not.toBeNull();
      expect(texto.top).toBeGreaterThanOrEqual(acima.bottom);
      expect(texto.bottom).toBeLessThanOrEqual(abaixo.top);
      expect(texto.left).toBeGreaterThanOrEqual(moldura?.x ?? 0);
      expect(texto.right).toBeLessThanOrEqual((moldura?.x ?? 0) + (moldura?.width ?? 0));
      for (const foco of [acima, abaixo]) {
        expect(foco.left).toBeGreaterThanOrEqual(moldura?.x ?? 0);
        expect(foco.right).toBeLessThanOrEqual((moldura?.x ?? 0) + (moldura?.width ?? 0));
        expect(foco.bottom).toBeLessThanOrEqual((moldura?.y ?? 0) + (moldura?.height ?? 0));
      }
      if (capturas) await page.screenshot({ path: join(capturas, `fallback-${estado}-1440.png`) });
      if (estado === 'aberta') await alternar.press('Enter');
    }
  });
}

test.describe('roteiro em tela de toque', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('mantém fonte de digitação do Sistema e permite ler linha longa', async ({ page }) => {
    await page.goto('/web/index.html#administracao/configuracao');
    const linha = page.locator('.configuracao-ajuste').filter({ hasText: roteiro });
    const campo = await abrirFormatoAvancado(linha);
    await expect(campo).toBeVisible();
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    await expect(campo).toHaveCSS('font-size', '16px');
    await expect(campo).toHaveCSS('font-weight', '400');
    await expect.poll(async () => (await medir(campo)).height).toBeGreaterThanOrEqual(84);
    const linhaLonga = `Identificação e contexto :: ${'Descrição fictícia com detalhes de rotina e rede de apoio. '.repeat(9)}`;
    await campo.fill('Família :: Rede de apoio\nAdulto | :: Sem seção');
    await linha.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(campo).toHaveAttribute('aria-invalid', 'true');
    await expect(linha.getByText(/Confira a pergunta na linha 2/)).toBeVisible();
    await campo.fill(linhaLonga);
    await expect(campo).toHaveValue(linhaLonga);
    expect(await campo.evaluate((elemento) => elemento.scrollWidth <= elemento.clientWidth)).toBe(
      true,
    );
    await caber(page);
  });

  test('Turnos do dia a 390 px exibe o exemplo e cresce com cada linha digitada', async ({
    page,
  }) => {
    await page.goto('/web/index.html#administracao/configuracao');
    const campo = page.getByRole('textbox', { name: 'Turnos do dia' });
    await expect(campo).toHaveCSS('font-size', '16px');
    await expect(campo).toHaveCSS('min-height', '84px');
    const linha = campo.locator('xpath=ancestor::form');
    await campo.fill('');
    await expect(campo).toHaveAttribute('placeholder', 'Uma opção por linha');
    expect(await campo.evaluate((no) => getComputedStyle(no, '::placeholder').fontStyle)).toBe(
      'italic',
    );
    if (capturas) await linha.screenshot({ path: join(capturas, 'turnos-exemplo-390.png') });
    await campo.fill('Manhã\nTarde\nNoite\nEquipe de apoio\nPlantão');
    await expect(campo).toHaveValue('Manhã\nTarde\nNoite\nEquipe de apoio\nPlantão');
    expect((await medir(campo)).height).toBeGreaterThan(84);
    expect(await campo.evaluate((no) => no.scrollHeight)).toBeLessThanOrEqual(
      await campo.evaluate((no) => no.clientHeight),
    );
    if (capturas) await linha.screenshot({ path: join(capturas, 'turnos-digitado-390.png') });
  });

  test('Turnos do dia a 390 px cresce também sem field-sizing', async ({ page }) => {
    await simularSemFieldSizing(page);
    await page.goto('/web/index.html#administracao/configuracao');
    const campo = page.getByRole('textbox', { name: 'Turnos do dia' });
    await expect(campo).toHaveCSS('field-sizing', 'fixed');
    await expect(campo).toHaveCSS('font-size', '16px');
    await campo.fill('');
    const alturaVazia = (await medir(campo)).height;
    const linhas = 'Manhã\nTarde\nNoite\nEquipe de apoio\nPlantão\nRetaguarda\nRevisão';
    await campo.fill(linhas);
    await expect(campo).toHaveValue(linhas);
    expect((await medir(campo)).height).toBeGreaterThan(alturaVazia);
    expect(await campo.evaluate((no) => no.scrollHeight <= no.clientHeight)).toBe(true);
    if (capturas) {
      await campo.locator('xpath=ancestor::form').screenshot({
        path: join(capturas, 'turnos-digitado-sem-field-sizing-390.png'),
      });
    }
    await campo.fill('');
    expect((await medir(campo)).height).toBe(84);
    expect(alturaVazia).toBe(84);
    await expect(campo).toBeFocused();
    await expect(campo).toHaveCSS('outline-style', 'solid');
  });
});
