import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { type Locator, type Page, expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

/* Prova da fatia 10 (limpeza final): `AreaTexto` segue o Sistema §3 — "Área de texto usa raio
 * 10 px, começa em 120 px e permite expansão vertical", com a borda, o texto 16/24, o recuo de
 * 16 px e o foco do `Campo` de uma linha da mesma tela. Mede nas três telas que mais usam a
 * primitiva (Diário, Anamnese, Plano) e, na galeria, o estado de erro. As capturas vão para
 * `CAPTURAS_AREA_TEXTO` quando definido, depois de confirmar que a folha do Sistema aplicou. */

const CAPTURAS = process.env.CAPTURAS_AREA_TEXTO;
let servidor: ViteDevServer | undefined;
let origem: string;

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce', timezoneId: 'America/Sao_Paulo' });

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
  if (CAPTURAS) await mkdir(CAPTURAS, { recursive: true });
});

test.afterAll(async () => {
  await servidor?.close();
});

const caso = PACIENTE_IDS[0];
const anamnese = `/api/pacientes/${caso}/anamnese`;
const secoes = [
  {
    id: 'Rotina',
    camposEsperados: ['Atividade preferida'],
    respostas: [
      {
        campo: 'Atividade preferida',
        estado: 'informado',
        valor: 'Leitura em conjunto.',
        fonte: 'Conversa fictícia',
        data: '2026-11-18',
      },
    ],
  },
];

const objetivo = {
  objetivo_id: id(52, 1),
  ator_usuario_id: sessaoAdministrador.usuario.id,
  data: '2026-11-18T12:00:00Z',
  versao: 1,
  visibilidade: 'publica',
  objetivo: {
    descricao: 'Organizar uma rotina de leitura',
    area: 'Cuidado',
    responsavel: 'Equipe do caso',
    situacaoInicial: 'Horário em definição',
    observacaoProgresso: 'Leitura semanal fictícia',
    dataRevisao: '2026-12-01',
    estado: 'em andamento',
  },
};

async function preparar(pagina: Page, tela: string) {
  await pagina.addInitScript((id) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', id);
  }, sessaoAdministrador.session_id);
  await pagina.route('**/*', (rota) => {
    const { origin, pathname } = new URL(rota.request().url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    if (pathname === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil: 'profissional' },
          capacidades: [],
        }),
      });
    if (pathname === `/api/pacientes/${caso}`)
      return rota.fulfill({
        json: envelope({ ...pacientes.itens[0], data_nascimento: null, contatos: [] }),
      });
    if (pathname === '/api/diario/disponibilidade')
      return rota.fulfill({ json: envelope({ disponivel: true, areas: [] }) });
    if (pathname === `/api/pacientes/${caso}/diario`) return rota.fulfill({ json: envelope([]) });
    if (pathname === `/api/pacientes/${caso}/plano`)
      return rota.fulfill({ json: envelope({ itens: [objetivo], proximo_cursor: null }) });
    if (pathname === '/api/anamnese/historico/disponibilidade')
      return rota.fulfill({ json: envelope({ disponivel: true, roteiro: [] }) });
    if (pathname === anamnese) return rota.fulfill({ json: envelope({ versao: 2, secoes }) });
    const json = responder(rota.request().url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await pagina.goto(`${origem}/#paciente/${caso}/${tela}`);
}

type Medida = Record<string, string>;

async function medir(controle: Locator): Promise<Medida> {
  return controle.evaluate((no) => {
    const e = getComputedStyle(no);
    return {
      raio: e.borderTopLeftRadius,
      alturaMinima: e.minHeight,
      altura: `${Math.round(no.getBoundingClientRect().height)}px`,
      borda: `${e.borderTopWidth} ${e.borderTopStyle} ${e.borderTopColor}`,
      fundo: e.backgroundColor,
      fonte: `${e.fontSize}/${e.lineHeight}`,
      recuo: `${e.paddingTop} ${e.paddingRight} ${e.paddingBottom} ${e.paddingLeft}`,
      redimensionar: e.resize,
    };
  });
}

async function focoPorTeclado(pagina: Page, controle: Locator) {
  /* Foco por teclado de verdade: clicar não acende `:focus-visible` num campo de texto em
     todos os navegadores, e o que se mede aqui é o anel que a pessoa de teclado vê. */
  await controle.focus();
  await pagina.keyboard.press('Shift+Tab');
  await pagina.keyboard.press('Tab');
  await expect(controle).toBeFocused();
  return controle.evaluate((no) => {
    const e = getComputedStyle(no);
    return `${e.outlineStyle} ${e.outlineWidth} ${e.outlineColor} recuo ${e.outlineOffset}`;
  });
}

async function confirmarFolha(pagina: Page) {
  /* Captura só vale com a folha do Sistema aplicada: o campo de uma linha da página tem de
     ter o raio do campo e a fonte do corpo, o que só acontece com as utilitárias carregadas. */
  const campo = pagina.getByRole('textbox').and(pagina.locator('input:visible')).first();
  await expect(campo).toHaveCSS('border-top-left-radius', '8px');
  await expect(campo).toHaveCSS('font-size', '16px');
}

async function capturar(pagina: Page, nome: string, alvo: Locator) {
  if (!CAPTURAS) return;
  await confirmarFolha(pagina);
  await alvo.scrollIntoViewIfNeeded();
  await pagina.screenshot({ path: join(CAPTURAS, `${nome}.png`) });
}

const telas = [
  { tela: 'diario', secao: 'diario', campo: 'Área (obrigatória)' },
  { tela: 'anamnese', secao: 'anamnese', campo: 'Fonte' },
  { tela: 'plano', secao: 'plano', campo: 'Responsável' },
] as const;

for (const { tela, secao, campo } of telas) {
  test(`${tela}: a área de texto segue o Sistema, com o foco e a borda do campo`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await preparar(page, tela);
    const painel = page.locator(`[data-secao=${secao}]`);
    if (tela === 'plano') {
      // Criar exige conferir a criação pendente; a revisão abre o mesmo formulário direto.
      await painel.getByRole('button', { name: 'Revisar objetivo' }).click();
    }
    if (tela === 'anamnese')
      await painel.getByRole('button', { name: 'Editar esta seção · Rotina', exact: true }).click();
    const area = painel.locator('textarea:visible').first();
    await expect(area).toBeVisible();
    await capturar(page, `${tela}-390`, area);
    await page.setViewportSize({ width: 1440, height: 900 });
    await capturar(page, `${tela}-1440`, area);
    await page.setViewportSize({ width: 390, height: 844 });

    const medida = await medir(area);
    const foco = await focoPorTeclado(page, area);
    await capturar(page, `${tela}-390-foco`, area);
    info.annotations.push({ type: 'medida', description: JSON.stringify({ medida, foco }) });

    expect(medida.raio).toBe('8px');
    expect(medida.alturaMinima).toBe('84px');
    expect(Number.parseFloat(medida.altura)).toBeGreaterThanOrEqual(84);
    expect(medida.fonte).toBe('16px/24px');
    expect(medida.recuo).toBe('6px 16px 6px 16px');
    expect(medida.fundo).toBe('rgb(255, 255, 255)');
    expect(medida.redimensionar).toBe('vertical');

    // A área de texto compartilha o desenho do campo de uma linha.
    {
      const linha = painel.getByRole('textbox', { name: campo }).first();
      const medidaLinha = await medir(linha);
      expect(medida.fundo).toBe(medidaLinha.fundo);
      expect(medida.raio).toBe(medidaLinha.raio);
      expect(medida.borda).toBe(medidaLinha.borda);
      expect(medida.fonte).toBe(medidaLinha.fonte);
      expect(medida.recuo).toBe(medidaLinha.recuo);
      expect(foco).toBe(await focoPorTeclado(page, linha));
    }

    await page.setViewportSize({ width: 320, height: 844 });
    const largura = await page.evaluate(() => ({
      conteudo: document.documentElement.scrollWidth,
      visivel: document.documentElement.clientWidth,
    }));
    expect(largura.conteudo, 'sem rolagem horizontal a 320 px').toBe(largura.visivel);
    for (const janela of [320, 390, 1440]) {
      await page.setViewportSize({ width: janela, height: 900 });
      expect((await conferirAxe(page, `Área de texto · ${tela} · ${janela} px`)).toleradas).toEqual(
        [],
      );
    }
  });
}

test('galeria: área de texto com erro tem a borda e a frase do campo com erro', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origem}/demonstracao-componentes.html`);
  const area = page.getByRole('textbox', { name: 'Observação do turno' });
  const campo = page.getByRole('textbox', { name: 'Telefone' });
  await expect(area).toHaveAttribute('aria-invalid', 'true');
  await expect(area).toHaveAccessibleDescription('Escreva a observação antes de salvar.');
  await capturar(page, 'galeria-erro-390', area);
  expect((await medir(area)).borda).toBe((await medir(campo)).borda);
  expect((await medir(area)).raio).toBe('8px');
  expect((await conferirAxe(page, 'Área de texto · galeria com erro · 390 px')).toleradas).toEqual(
    [],
  );
});
