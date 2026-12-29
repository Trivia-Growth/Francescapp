import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { type ViteDevServer, createServer } from 'vite';
import { caminhosEtapasCaso, etapaCasoSchema } from '../../packages/contracts/src/etapas-caso.js';
import {
  type ItemListaCasos,
  caminhoListaCasos,
  itemListaCasosSchema,
} from '../../packages/contracts/src/lista-casos.js';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';

const referencia = process.env.FFCM54_BASE_RAIZ;
const capturas = process.env.CAPTURAS_DENSIDADE_54;
const nome = 'Lia Ficcional Amaral do Vale das Nogueiras e Jardim das Oliveiras';
const civil = 'Pessoa Inventada de Albuquerque Monte das Acácias e Palmeiras';
const responsavel = 'Profissional Ficcional Souza do Campo das Flores e dos Pinheiros';
const motivo =
  'Tarefa fictícia vencida no acompanhamento da equipe de demonstração, com atualização operacional a combinar no próximo encontro.';
const caso = pacientes.itens[0];
const ausencia = pacientes.itens[1];
const itens = itemListaCasosSchema.array().parse([
  {
    ...caso,
    nome: civil,
    nome_preferencia: nome,
    codigo: 'CASO-0001',
    responsavel_nome: responsavel,
    sinal: { estado: 'atencao_operacional', motivos: [motivo] },
    etapa: 'planejamento',
    proxima_acao: { tipo: 'revisao_objetivo', data: '2026-12-17' },
    ultimo_contato: { tipo: 'diario', em: '2026-12-04T13:00:00Z' },
    prazo: '2026-12-21',
  },
  {
    ...ausencia,
    codigo: 'CASO-0002',
    situacao: null,
    responsavel_nome: null,
    sinal: { estado: 'informacao_insuficiente', motivos: ['Frequência por combinar.'] },
    etapa: null,
    proxima_acao: null,
    ultimo_contato: null,
    prazo: null,
  },
  ...Array.from({ length: 7 }, (_, i) => ({
    ...ausencia,
    id: id(54, i + 3),
    nome: `${['Bela', 'Rui', 'Lena', 'Davi', 'Elis', 'Nilo', 'Teodora'][i]} Pessoa Ficcional`,
    codigo: `CASO-000${i + 3}`,
    responsavel_nome: i % 2 === 0 ? null : 'Equipe Ficcional',
    sinal: { estado: 'em_dia', motivos: ['Registros fictícios em dia.'] },
    etapa: i % 2 === 0 ? null : 'coordenacao',
    proxima_acao: { tipo: 'tarefa', data: '2026-12-18' },
    ultimo_contato: null,
    prazo: null,
  })),
]);
const outraConta = {
  ...sessaoAdministrador,
  session_id: id(54, 19),
  usuario: { ...sessaoAdministrador.usuario, id: id(54, 20) },
};
const outroCaso = itemListaCasosSchema.parse({
  ...ausencia,
  id: id(54, 21),
  nome: 'Novo Caso Ficcional da Outra Conta',
});
let servidor: ViteDevServer | undefined;
let origem: string;

test.use({ deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block' });

test.beforeAll(async () => {
  const raiz = referencia ?? process.cwd();
  process.env.VITE_FFCM_LISTA_CASOS_RICA = 'true';
  servidor = await createServer({
    root: resolve(raiz, 'web'),
    configFile: resolve(raiz, 'web/vite.config.ts'),
    cacheDir: resolve('test-results/54-vite'),
    server: { host: '127.0.0.1', port: 0 },
  });
  await servidor.listen();
  const endereco = servidor.httpServer?.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Vite sem porta local.');
  origem = `http://127.0.0.1:${endereco.port}`;
});

test.afterAll(async () => servidor?.close());

async function abrirCarteira(
  page: Page,
  perfil: 'administrador' | 'profissional' = 'administrador',
  basica = false,
) {
  const portoes = new Map<string, { espera: Promise<void>; liberar: () => void }>();
  let contaTrocada = false;
  await page.addInitScript((sessao) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessao);
  }, sessaoAdministrador.session_id);
  await page.route('**/*', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    const caminho = url.pathname;
    if (!caminho.startsWith('/api/')) return rota.continue();
    await portoes.get(caminho)?.espera;
    if (caminho === '/api/sessao') {
      const sessao = contaTrocada ? outraConta : sessaoAdministrador;
      return rota.fulfill({
        json: envelope(
          perfil === 'administrador'
            ? sessao
            : {
                ...sessao,
                usuario: { ...sessao.usuario, perfil },
                capacidades: [],
              },
        ),
      });
    }
    if (caminho === '/api/auth/tecnica' && contaTrocada)
      return rota.fulfill({ json: envelope(outraConta) });
    if (caminho === caminhoListaCasos || caminho === '/api/pacientes') {
      if (basica && caminho === caminhoListaCasos)
        return rota.fulfill({ status: 404, json: { erro: { codigo: 'nao_encontrado' } } });
      const pagina = contaTrocada ? [outroCaso] : itens;
      const autorizada = pagina.map(
        ({ responsavel_nome, situacao, responsavel_usuario_id, ...item }: ItemListaCasos) => {
          const { id, nome, nome_preferencia, versao, sinal } = item;
          const projecao =
            caminho === caminhoListaCasos ? item : { id, nome, nome_preferencia, versao, sinal };
          return perfil === 'administrador'
            ? {
                ...projecao,
                situacao,
                responsavel_usuario_id,
                ...(caminho === caminhoListaCasos ? { responsavel_nome } : {}),
              }
            : projecao;
        },
      );
      return rota.fulfill({ json: envelope({ itens: autorizada, proximo_cursor: null }) });
    }
    if (caminho === caminhosEtapasCaso.distribuicao)
      return rota.fulfill({
        json: envelope({
          total: 9,
          sem_etapa: 5,
          etapas: etapaCasoSchema.options.map((etapa) => ({
            etapa,
            quantidade: etapa === 'planejamento' ? 1 : etapa === 'coordenacao' ? 3 : 0,
          })),
        }),
      });
    if (caminho === `/api/pacientes/${caso.id}/vinculo`)
      return rota.fulfill({ json: envelope({ paciente_id: caso.id }) });
    if (caminho === `/api/pacientes/${caso.id}`)
      return rota.fulfill({
        json: envelope({
          ...caso,
          nome: civil,
          nome_preferencia: nome,
          data_nascimento: null,
          contatos: [],
        }),
      });
    if (caminho === `/api/pacientes/${caso.id}/pendencias`)
      return rota.fulfill({
        json: envelope({
          paciente_id: caso.id,
          estado: 'informacao_insuficiente',
          acordo: null,
          ultima_atualizacao_em: null,
          pendencias: [],
          perfil_escrita_acordo: false,
        }),
      });
    if (perfil === 'profissional' && caminho === '/api/financeiro/audiencia')
      return rota.fulfill({ json: envelope({ permitida: false }) });
    const fixture = responder(url.href);
    return fixture
      ? rota.fulfill({ json: fixture })
      : rota.fulfill({ status: 404, json: { erro: { codigo: 'nao_encontrado' } } });
  });
  await page.goto(`${origem}/index.html#carteira`);
  await expect(page.getByRole('table', { name: 'Casos em acompanhamento' })).toBeVisible();
  return {
    trocarConta: () => {
      contaTrocada = true;
    },
    segurar(caminho: string) {
      let liberar = () => {};
      const espera = new Promise<void>((resolve) => {
        liberar = resolve;
      });
      portoes.set(caminho, { espera, liberar });
      return () => {
        portoes.delete(caminho);
        liberar();
      };
    },
  };
}

const painel = (page: Page) => page.getByRole('dialog', { name: 'Texto completo da linha' });
const ler = (page: Page) => page.getByRole('button', { name: `Ler linha de ${nome}` });
const tabela = (page: Page) => page.getByRole('table', { name: 'Casos em acompanhamento' });

async function conferirLargura(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    (page.viewportSize()?.width ?? 0) + 1,
  );
}

for (const [width, height] of [
  [1440, 900],
  [1366, 768],
  [390, 844],
  [320, 844],
]) {
  test(`mede a carteira rica a ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await abrirCarteira(page);
    await expect(page.locator('.francescato-casos')).toHaveAttribute('data-modo-rico', 'true');
    await expect(tabela(page).getByText('Sem responsável indicado').first()).toBeVisible();
    await expect(tabela(page).getByText('Sem etapa definida').first()).toBeVisible();
    await expect(tabela(page).getByText('21/12/2026')).toBeVisible();
    const distribuicao = page.getByRole('region', { name: 'Distribuição por etapa' });
    await expect(distribuicao.getByText('Casos disponíveis para sua conta')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await conferirLargura(page);
    if (!referencia) {
      const primeira = tabela(page).locator('tbody tr').first();
      for (const valor of [nome, civil]) {
        const texto = primeira.getByText(valor, { exact: true });
        await expect(texto).toBeInViewport({ ratio: 1 });
        expect(
          await texto.evaluate(
            (no) => no.scrollWidth <= no.clientWidth + 1 && no.scrollHeight <= no.clientHeight + 1,
          ),
        ).toBe(true);
      }
      if (width >= 1366) {
        await expect(tabela(page).locator('tbody tr').nth(1)).toBeInViewport({ ratio: 1 });
      }
    }
    await tabela(page).evaluate((no) => window.scrollBy(0, no.getBoundingClientRect().top - 88));
    const medidas = await tabela(page).evaluate((no) => {
      const linhas = [...no.querySelectorAll('tbody tr')].map((tr) => tr.getBoundingClientRect());
      const barra = document.querySelector('.casca-barra-movel')?.getBoundingClientRect();
      const fim = barra?.height ? barra.top : innerHeight;
      return {
        viewport: {
          largura: innerWidth,
          altura: innerHeight,
          dpr: devicePixelRatio,
          escala: visualViewport?.scale,
        },
        colunaCaso: no.querySelector('tbody td')?.getBoundingClientRect().width,
        alturaLinhas: linhas.map(({ height }) => height),
        linhasInteiras: linhas.filter(({ top, bottom }) => top >= 88 && bottom <= fim).length,
        nome: no.querySelector('.francescato-caso-pessoa strong')?.getBoundingClientRect().width,
        dataInteira: [...no.querySelectorAll('time')].every((data) => {
          const celula = data.closest('td')?.getBoundingClientRect();
          return !celula || data.getBoundingClientRect().right <= celula.right + 1;
        }),
      };
    });
    if (!referencia) {
      expect(medidas.dataInteira).toBe(true);
      const grade = tabela(page);
      const primeira = grade.locator('tbody tr').first();
      const ficha = primeira.getByRole('button', { name: /^Abrir ficha de/ });
      const situacao = primeira.getByText('Ativo', { exact: true });
      const responsavelNaLinha = primeira.getByText(responsavel, { exact: true });
      const fichaCaixa = await ficha.boundingBox();
      const situacaoCaixa = await situacao.boundingBox();
      if (!fichaCaixa || !situacaoCaixa) throw new Error('Identidade ou situação sem caixa.');
      await expect(grade).toHaveCSS('display', width >= 1366 ? 'table' : 'block');
      await expect(situacao).toHaveCSS('overflow-wrap', 'normal');
      await expect(responsavelNaLinha).toHaveCSS('overflow-wrap', 'normal');
      if (width >= 1366) {
        const gradeCaixa = await grade.boundingBox();
        const distribuicaoCaixa = await distribuicao.boundingBox();
        if (!gradeCaixa || !distribuicaoCaixa) throw new Error('Tabela ou distribuição sem caixa.');
        expect(situacaoCaixa.x).toBeGreaterThanOrEqual(fichaCaixa.x + fichaCaixa.width);
        expect(distribuicaoCaixa.y).toBeGreaterThanOrEqual(gradeCaixa.y + gradeCaixa.height);
      } else {
        expect(situacaoCaixa.y).toBeGreaterThanOrEqual(fichaCaixa.y + fichaCaixa.height - 1);
        expect(situacaoCaixa.y - fichaCaixa.y - fichaCaixa.height).toBeLessThan(12);
      }
      if (width >= 1366) {
        for (const campo of [
          tabela(page).getByRole('columnheader', { name: 'Responsável' }),
          tabela(page).getByText('Planejamento', { exact: true }).first(),
        ]) {
          expect(
            await campo.evaluate((no) => {
              const texto = document.createRange();
              texto.selectNodeContents(no);
              return texto.getClientRects().length;
            }),
          ).toBe(1);
        }
      }
    }
    if (capturas) {
      await page.screenshot({ path: join(capturas, `carteira-${width}.png`) });
      await writeFile(join(capturas, `medidas-${width}.json`), JSON.stringify(medidas, null, 2));
    }
    if (!referencia && width >= 1366) {
      const etiqueta = tabela(page).getByText('Frequência a combinar', { exact: true });
      expect(
        await etiqueta.evaluate((no) => {
          const texto = no.firstChild;
          const intervalo = document.createRange();
          return (
            texto instanceof Text &&
            [...texto.data.matchAll(/\S+/g)].every((palavra) => {
              const inicio = palavra.index ?? 0;
              intervalo.setStart(texto, inicio);
              intervalo.setEnd(texto, inicio + palavra[0].length);
              return intervalo.getClientRects().length === 1;
            })
          );
        }),
      ).toBe(true);
      const ajuda = tabela(page).getByRole('button', {
        name: /^Ajuda sobre Frequência de atualização/,
      });
      await ajuda.focus();
      await expect(ajuda).toBeFocused();
      await page.keyboard.press('Enter');
      const painelAjuda = page.getByRole('dialog', {
        name: /^Ajuda sobre Frequência de atualização/,
      });
      await expect(painelAjuda).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(painelAjuda).toHaveCount(0);
    }
  });
}

test('hover, Tab e Escape abrem e dispensam o texto integral sem deslocar a linha', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrirCarteira(page);
  const primeira = tabela(page).locator('tbody tr').first();
  await primeira.scrollIntoViewIfNeeded();
  const campo = primeira.getByText(nome, { exact: true });
  await campo.hover();
  await expect(painel(page)).toHaveCount(0);
  const antes = (await primeira.boundingBox())?.height;
  await ler(page).hover();
  await expect(painel(page)).toContainText(nome);
  await expect(painel(page)).toContainText(civil);
  await expect(painel(page)).toContainText(motivo);
  await expect(painel(page)).toContainText(responsavel);
  expect((await primeira.boundingBox())?.height).toBe(antes);
  await painel(page).hover();
  await expect(painel(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(painel(page)).toHaveCount(0);

  const recorte = primeira.getByText(responsavel, { exact: true });
  for (const alvo of [recorte, ler(page)]) {
    await alvo.hover({ position: { x: 4, y: 8 } });
    await expect(painel(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(painel(page)).toHaveCount(0);
    await alvo.hover({ position: { x: 14, y: 8 } });
    await expect(painel(page)).toHaveCount(0);
    await page.mouse.move(8, 80);
    await alvo.hover({ position: { x: 4, y: 8 } });
    await expect(painel(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(painel(page)).toHaveCount(0);
  }
  await ler(page).click();
  await expect(painel(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(painel(page)).toHaveCount(0);
  await page.mouse.move(8, 80);

  const ficha = primeira.getByRole('button', { name: /^Abrir ficha de/ });
  await ficha.focus();
  await page.keyboard.press('Tab');
  await expect(ler(page)).toBeFocused();
  await expect(painel(page)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(painel(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(painel(page)).toHaveCount(0);
  await expect(ler(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(painel(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(painel(page)).toHaveCount(0);
  await expect(primeira.getByRole('link', { name: /^Abrir pendências de/ })).toBeFocused();
  await ficha.click();
  await expect(page.locator('#ficha-view')).toBeVisible();
  await expect(painel(page)).toHaveCount(0);
});

test.describe('toque', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('Ler tem alvo próprio, respeita audiência e mantém o caminho a Pendências', async ({
    page,
  }) => {
    await abrirCarteira(page, 'profissional');
    await expect(tabela(page).getByRole('columnheader', { name: 'Responsável' })).toHaveCount(0);
    await expect(ler(page)).toHaveText('Ler');
    const alvo = await ler(page).boundingBox();
    expect(alvo?.width).toBeGreaterThanOrEqual(44);
    expect(alvo?.height).toBeGreaterThanOrEqual(44);
    await test.step('lê somente os valores do perfil', async () => {
      await ler(page).tap({ timeout: 5_000 });
      await expect(painel(page)).toContainText(motivo);
      await expect(painel(page).getByText('Responsável')).toHaveCount(0);
      await expect(painel(page).getByText(responsavel, { exact: true })).toHaveCount(0);
      if (capturas) await page.screenshot({ path: join(capturas, 'leitura-toque-390.png') });
    });
    await test.step('dispensa tocando na data visível, fora do painel', async () => {
      const fora = tabela(page).getByText('04/12/2026', { exact: true });
      await expect(fora).toBeVisible();
      await fora.tap({ timeout: 5_000 });
      await expect(painel(page)).toHaveCount(0);
    });
    await test.step('navega até Pendências do próprio caso', async () => {
      await tabela(page)
        .getByRole('link', { name: /^Abrir pendências de/ })
        .first()
        .tap({ timeout: 5_000 });
      await expect(page).toHaveURL(/\/pendencias$/);
      await expect(page.locator('#ficha-view')).toBeVisible();
    });
  });
});

test('fallback conserva os controles e exibe somente os campos da lista básica', async ({
  page,
}) => {
  await abrirCarteira(page, 'profissional', true);
  await expect(tabela(page).getByRole('columnheader', { name: 'Próxima ação' })).toHaveCount(0);
  await expect(tabela(page).getByText('CASO-0001')).toHaveCount(0);
  await expect(ler(page)).toBeVisible();
  await conferirLargura(page);
});

async function visibilidade(page: Page, oculta: boolean) {
  await page.evaluate((oculta) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => oculta });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (oculta ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, oculta);
}

test('fecha a leitura ao ocultar a carteira, durante a revalidação e na troca de conta', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const api = await abrirCarteira(page);
  await ler(page).click();
  await expect(painel(page)).toContainText(nome);
  await page.locator('#lista-view').evaluate((no: HTMLElement) => {
    no.hidden = true;
  });
  await expect(painel(page)).toHaveCount(0);
  await page.locator('#lista-view').evaluate((no: HTMLElement) => {
    no.hidden = false;
  });
  await expect(ler(page)).toHaveAttribute('aria-expanded', 'false');

  for (const trocar of [false, true]) {
    await ler(page).click();
    await expect(painel(page)).toContainText(nome);
    await visibilidade(page, true);
    await expect(page.locator('#patients-view')).toBeHidden();
    await expect(painel(page)).toHaveCount(0);
    if (trocar) api.trocarConta();
    const liberar = api.segurar('/api/sessao');
    const chamada = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/sessao');
    try {
      await visibilidade(page, false);
      await chamada;
      await expect(page.locator('#patients-view')).toBeHidden();
      await expect(painel(page)).toHaveCount(0);
    } finally {
      liberar();
    }
    if (!trocar) {
      await expect(ler(page)).toBeVisible();
      await expect(ler(page)).toHaveAttribute('aria-expanded', 'false');
      await page.mouse.move(8, 80);
      await ler(page).hover();
      await expect(painel(page)).toContainText(nome);
      await page.keyboard.press('Escape');
      await expect(painel(page)).toHaveCount(0);
    }
  }
  await expect(page.locator('#login-view')).toBeVisible();
  await expect(page.getByText(civil, { exact: true })).toHaveCount(0);
  await page.locator('#acesso-tecnico > summary').click();
  await page.locator('#email').fill('tecnica@example.test');
  await page.locator('#password').fill('senha-ficticia');
  await page.locator('#login-form').evaluate((form: HTMLFormElement) => form.requestSubmit());
  await expect(page.getByText(outroCaso.nome, { exact: true })).toBeVisible();
  await expect(page.getByText(civil, { exact: true })).toHaveCount(0);
  await expect(painel(page)).toHaveCount(0);
});
