import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { type Locator, expect, test } from '@playwright/test';
import type { Acesso } from '../../packages/contracts/src/acessos.js';
import { createServer, type ViteDevServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { CONCESSOES, sessaoAdministrador } from '../../web/fixtures/sessao.js';

const capturas = process.env.CAPTURAS_MENUS_CASCA;

const acessos: Acesso[] = (
  ['ativo', 'aguardando_google', 'falha_confirmada', 'revogado'] as const
).map((estado, indice) => ({
  estado,
  operacao_id: id(52, indice + 1),
  usuario_id: null,
  nome: `Pessoa fictícia ${indice + 1}`,
  email: `pessoa${indice + 1}@exemplo.test`,
  funcao: 'profissional',
  metodo: 'google_workspace',
  criado_em: '2026-12-10T09:00:00-03:00',
  criado_por_usuario_id: sessaoAdministrador.usuario.id,
}));

let servidor: ViteDevServer | undefined;
let origem: string;

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

test.beforeAll(async () => {
  servidor = await createServer({
    root: resolve('web'),
    configFile: resolve('web/vite.config.ts'),
    server: { host: '127.0.0.1', port: 0 },
  });
  await servidor.listen();
  const endereco = servidor.httpServer?.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Vite sem porta local.');
  origem = `http://127.0.0.1:${endereco.port}`;
});

test.afterAll(async () => {
  await servidor?.close();
});

function medir(alvo: Locator) {
  return alvo.evaluate((no) => {
    const estilo = getComputedStyle(no);
    let fundo = estilo.backgroundColor;
    for (let pai = no.parentElement; pai && fundo === 'rgba(0, 0, 0, 0)'; pai = pai.parentElement) {
      fundo = getComputedStyle(pai).backgroundColor;
    }
    const luminancia = (rgb: string) => {
      const canais = rgb
        .match(/[\d.]+/g)
        ?.slice(0, 3)
        .map(Number);
      const normalizada = rgb.startsWith('color(srgb ');
      if ((!normalizada && !rgb.startsWith('rgb')) || !canais || canais.length !== 3) {
        throw new Error(`Cor RGB esperada: ${rgb}`);
      }
      const [r, g, b] = canais.map((canal) => {
        const c = normalizada ? canal : canal / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return r * 0.2126 + g * 0.7152 + b * 0.0722;
    };
    const texto = luminancia(estilo.color);
    const superficie = luminancia(fundo);
    return {
      altura: no.getBoundingClientRect().height,
      contraste: (Math.max(texto, superficie) + 0.05) / (Math.min(texto, superficie) + 0.05),
      fundo,
    };
  });
}

async function focoVisivel(alvo: Locator) {
  await expect(alvo).toBeFocused();
  await expect(alvo).toHaveCSS('outline-style', 'solid');
  const espessura = await alvo.evaluate((no) =>
    Number.parseFloat(getComputedStyle(no).outlineWidth),
  );
  expect(espessura).toBeGreaterThanOrEqual(2);
}

async function setaVisivel(resumo: Locator) {
  const seta = await resumo.evaluate((no) => {
    const estilo = getComputedStyle(no, '::after');
    return {
      espessuras: [estilo.borderRightWidth, estilo.borderBottomWidth].map(Number.parseFloat),
      estilos: [estilo.borderRightStyle, estilo.borderBottomStyle],
      cor: estilo.borderRightColor,
      visibilidade: estilo.visibility,
      transformacao: estilo.transform,
    };
  });
  for (const espessura of seta.espessuras) expect(espessura).toBeGreaterThan(0);
  expect(seta.estilos).toEqual(['solid', 'solid']);
  expect(seta.cor).toMatch(/^rgb\(/);
  expect(seta.visibilidade).toBe('visible');
  return seta.transformacao;
}

async function conferirSelecao(comum: Locator, atual: Locator, altura: number, compacta: boolean) {
  const normal = await medir(comum);
  const selecionado = await medir(atual);
  for (const dados of [normal, selecionado]) {
    if (compacta) expect(dados.altura).toBe(altura);
    else expect(dados.altura).toBeGreaterThanOrEqual(altura);
    expect(dados.contraste).toBeGreaterThanOrEqual(4.5);
  }
  expect(selecionado.fundo).not.toBe(normal.fundo);
  await expect(comum).toHaveCSS('font-weight', '400');
  await expect(atual).toHaveCSS(
    'font-weight',
    (await atual.evaluate((el) => el.classList.contains('casca-destino'))) ? '600' : '500',
  );
  return { normal, selecionado };
}

for (const [largura, toque] of [
  [1440, false],
  [1024, true],
  [390, false],
  [390, true],
] as const) {
  const chave = `${largura}-${toque ? 'toque' : 'mouse'}`;
  test.describe(`Navegação em ${chave}`, () => {
    test.use({
      viewport: { width: largura, height: largura === 390 ? 844 : 900 },
      hasTouch: toque,
    });

    test('preserva altura, seleção e anel dos menus', async ({ page }) => {
      const estreita = largura < 1024;
      const compacta = !estreita && !toque;
      const fotografar = async (nome: string) => {
        if (capturas && (compacta || (estreita && toque))) {
          await page.screenshot({ path: join(capturas, `${nome}-${chave}.png`), fullPage: true });
        }
      };
      await page.addInitScript((id) => {
        sessionStorage.setItem('modo-acesso', 'tecnica');
        sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
        sessionStorage.setItem('sessao-tecnica', id);
      }, sessaoAdministrador.session_id);
      await page.route('**/*', (rota) => {
        const url = new URL(rota.request().url());
        if (url.origin !== origem) return rota.abort();
        if (!url.pathname.startsWith('/api/')) return rota.continue();
        if (url.pathname === '/api/admin/concessoes-equipe' || url.pathname === '/api/acessos') {
          const itens = url.pathname === '/api/acessos' ? acessos : CONCESSOES;
          return rota.fulfill({ json: envelope({ itens, proximo_cursor: null }) });
        }
        const json = responder(url.href);
        return json
          ? rota.fulfill({ json })
          : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
      });
      await page.addLocatorHandler(page.getByRole('button', { name: 'Pular o tour' }), (botao) =>
        botao.click(),
      );
      await page.goto(`${origem}/#administracao/equipe`);

      await expect(page.locator('[data-situacao=pendente]:visible').first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(toque);
      expect(
        await page.evaluate(() => matchMedia('(min-width: 64rem) and (pointer: fine)').matches),
      ).toBe(compacta);

      const caminho = page.locator('.administracao-caminho');
      await expect(caminho).toBeHidden();
      if (compacta) {
        const cabecalho = page.getByRole('columnheader', { name: 'Pessoa' });
        await expect(cabecalho).toHaveCSS('font-size', '12px');
        await expect(cabecalho).toHaveCSS('line-height', '16px');
        await expect(cabecalho).toHaveCSS('font-weight', '500');
      }
      const pessoa = page.locator('.administracao-pessoa-email:visible').first();
      await expect(pessoa).toHaveCSS('font-weight', '500');
      const selo = page.locator('[data-situacao=pendente]:visible').first();
      await expect(selo).toHaveCSS('font-size', '12px');
      await expect(selo).toHaveCSS('font-weight', '500');
      const encerrado = page.locator('[data-situacao=revogada]:visible').first();
      const desativada = page.locator('[data-situacao=desativada]:visible').first();
      const neutro = await desativada.evaluate((no) => {
        const estilo = getComputedStyle(no);
        return { borda: estilo.borderTopColor, fundo: estilo.backgroundColor, cor: estilo.color };
      });
      await expect(encerrado).toHaveCSS('border-top-color', neutro.borda);
      await expect(encerrado).toHaveCSS('background-color', neutro.fundo);
      await expect(encerrado).toHaveCSS('color', neutro.cor);
      await fotografar('equipe');

      const indice = page.getByRole('navigation', { name: 'Áreas da administração' });
      await expect(indice).toHaveAttribute('data-modo', /^(amplo|compacto)$/);
      const resumo = indice.locator('summary');
      await page.keyboard.press('Tab');
      if (await resumo.isVisible()) {
        expect((await medir(resumo)).altura).toBeGreaterThanOrEqual(44);
        await resumo.focus();
        await focoVisivel(resumo);
        const setaFechada = await setaVisivel(resumo);
        await resumo.press('Enter');
        await expect(resumo.locator('xpath=..')).toHaveAttribute('open', '');
        expect(await setaVisivel(resumo)).not.toBe(setaFechada);
        await fotografar('indice-aberto');
      }
      const equipe = indice.getByRole('link', { name: 'Contas e permissões', exact: true });
      const camposPlano = indice.getByRole('link', {
        name: 'Campos do plano de cuidado',
        exact: true,
      });
      await expect(equipe).toHaveAttribute('aria-current', 'location');
      await conferirSelecao(camposPlano, equipe, compacta ? 34 : 44, compacta);
      await expect(equipe).toHaveCSS('border-inline-start-width', '2px');
      await expect(equipe).toHaveCSS('border-inline-start-color', /rgb\([^)]*\)/);
      const auditoria = indice.getByRole('link', { name: 'Histórico de ações', exact: true });
      await auditoria.focus();
      await focoVisivel(auditoria);
      await auditoria.press('Enter');
      const titulo = page.getByRole('heading', { name: 'Histórico de ações', exact: true });
      await expect(titulo).toBeFocused();
      await expect(titulo).toHaveCSS('outline-style', 'none');
      if (compacta) await expect(caminho).toBeVisible();
      await fotografar('auditoria-caminho');

      if (estreita) {
        const barra = page.getByRole('navigation', { name: 'Área de trabalho', exact: true });
        const casos = barra.getByRole('link', { name: 'Casos', exact: true });
        const mais = barra.getByRole('button', { name: 'Mais', exact: true });
        await expect(mais).toHaveAttribute('data-ativo', 'true');
        const medidas = await conferirSelecao(casos, mais, 44, false);
        await expect(casos).toHaveCSS('font-size', '12px');
        await expect(mais).toHaveCSS('font-size', '12px');
        await expect(mais.getByText('Mais', { exact: true })).toHaveCSS(
          'text-decoration-line',
          'underline',
        );
        await fotografar('barra-movel');
        if (capturas && toque) {
          await writeFile(join(capturas, `barra-movel-${chave}.json`), JSON.stringify(medidas));
        }
        await mais.focus();
        await focoVisivel(mais);
        await mais.press('Enter');
        const gaveta = page.getByRole('dialog', { name: 'Mais' });
        const administracao = gaveta.getByRole('link', { name: 'Administração', exact: true });
        const equipeNaGaveta = gaveta.getByRole('link', { name: 'Equipe', exact: true });
        await expect(administracao).toHaveAttribute('aria-current', 'page');
        await conferirSelecao(equipeNaGaveta, administracao, 44, false);
        await expect(administracao).toHaveCSS('box-shadow', /2px.*inset/);
        for (const item of await gaveta.getByRole('link').all()) {
          expect((await medir(item)).altura).toBeGreaterThanOrEqual(44);
        }
        await administracao.focus();
        await focoVisivel(administracao);
        await fotografar('menu-movel');
        await page.keyboard.press('Escape');
        await focoVisivel(mais);
      } else {
        const lateral = page.getByRole('navigation', { name: 'Navegação principal' });
        const casos = lateral.getByRole('link', { name: 'Casos', exact: true });
        const atual = lateral.locator('.casca-destino[aria-current=page]:visible');
        await conferirSelecao(casos, atual, compacta ? 40 : 44, compacta);
        await expect(atual).toHaveCSS('box-shadow', /2px.*inset/);
        await casos.focus();
        await focoVisivel(casos);
        const recolher = page.getByRole('button', { name: 'Compactar navegação', exact: true });
        await recolher.focus();
        await recolher.press('Enter');
        await focoVisivel(page.getByRole('button', { name: 'Expandir navegação', exact: true }));
        await fotografar('lateral-recolhida');
        for (let vezes = 0; vezes < 8; vezes++) {
          await page.keyboard.press('Tab');
          if (await casos.evaluate((no) => no === document.activeElement)) break;
        }
        await focoVisivel(casos);
        expect((await medir(casos)).altura).toBeGreaterThanOrEqual(compacta ? 40 : 44);
        await fotografar('lateral-recolhida-foco');
      }

      await page.goto(`${origem}/#administracao/acessos`);
      const marcas = page.locator('[data-tela=acessos] [data-situacao]:visible');
      await expect(marcas).toHaveCount(acessos.length);
      const fundos = new Set<string>();
      for (const marca of await marcas.all()) {
        await expect(marca).toHaveCSS('font-size', '12px');
        await expect(marca).toHaveCSS('font-weight', '500');
        const medida = await medir(marca);
        expect(medida.altura).toBeGreaterThanOrEqual(22);
        expect(medida.contraste).toBeGreaterThanOrEqual(4.5);
        fundos.add(medida.fundo);
      }
      expect(fundos.size).toBe(4);
      const revogado = page.locator('[data-tela=acessos] [data-situacao=revogado]:visible');
      await expect(revogado).toHaveCSS('border-top-color', neutro.borda);
      await expect(revogado).toHaveCSS('background-color', neutro.fundo);
      await expect(revogado).toHaveCSS('color', neutro.cor);
      if (compacta) await expect(caminho).toBeVisible();
      await fotografar('acessos-com-registros');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        largura,
      );
    });
  });
}
