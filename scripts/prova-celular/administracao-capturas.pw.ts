import { join, resolve } from 'node:path';
import { type Page, expect, test } from '@playwright/test';
import { type PreviewServer, preview } from 'vite';
import { envelope, id, instante } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { sessaoAdministrador } from '../../web/fixtures/sessao.js';

/* Capturas comparativas da Administração (tarefas 3.1–3.4 do redesign). Só roda com
 * `CAPTURAS_ADMINISTRACAO` definido: é evidência para o aceite visual, não regressão. */

const CAPTURAS = process.env.CAPTURAS_ADMINISTRACAO;
const AREAS = (
  process.env.AREAS_ADMINISTRACAO ?? 'equipe,acessos,configuracao,auditoria,financeiro'
)
  .split(',')
  .filter(Boolean);
const LARGURAS = (process.env.LARGURAS_ADMINISTRACAO ?? '390,1440').split(',').map(Number);
const CONTEUDO: Readonly<Record<string, string>> = {
  equipe: 'bruno.ficticio@exemplo.test',
  acessos: 'Ana Ficticia',
  configuracao: 'Pasta raiz dos documentos',
  auditoria: 'consultar_auditoria',
  financeiro: 'Valores combinados',
};
/* Acessos não tem fixture no despachante (as provas existentes forçam lista vazia). Aqui
 * três contas fictícias mostram estados distintos de criação. */
const acessos = {
  itens: [
    ['Ana Ficticia', 'ana.ficticia@exemplo.test', 'profissional', 'interno', 'ativo'],
    [
      'Bruno Ficticio',
      'bruno.ficticio@exemplo.test',
      'case_manager',
      'google_workspace',
      'aguardando_google',
    ],
    [
      'Elisa Ficticia',
      'elisa.ficticia@exemplo.test',
      'administrador',
      'interno',
      'aguardando_confirmacao_email',
    ],
    // Conta interna do Financeiro (Orca 27). Só fica na lista quando a captura a pede: a base
    // anterior não conhece a função e recusaria a linha.
    ...(process.env.ACESSOS_COM_FINANCEIRO
      ? [['Fabia Ficticia', 'fabia.ficticia@exemplo.test', 'financeiro', 'interno', 'ativo']]
      : []),
  ].map(([nome, email, funcao, metodo, estado], n) => ({
    operacao_id: id(31, n + 1),
    usuario_id: estado === 'ativo' ? id(12, n + 1) : null,
    nome,
    email,
    funcao,
    metodo,
    estado,
    criado_em: instante(20 + n, 9 + n),
    criado_por_usuario_id: id(12, 9),
  })),
  proximo_cursor: null,
};
let servidor: PreviewServer | undefined;
let origem: string;

test.skip(!CAPTURAS, 'Defina CAPTURAS_ADMINISTRACAO para gerar as capturas.');
test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

test.beforeAll(async () => {
  servidor = await preview({
    root: resolve('web'),
    configFile: resolve('web/vite.config.ts'),
    preview: { host: '127.0.0.1', port: 0 },
  });
  const endereco = servidor.httpServer?.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Vite sem porta local.');
  origem = `http://127.0.0.1:${endereco.port}`;
});

test.afterAll(async () => {
  await servidor?.close();
});

async function abrir(pagina: Page, area: string) {
  await pagina.addInitScript((sessao) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessao);
  }, sessaoAdministrador.session_id);
  await pagina.route('**/*', (rota) => {
    const { origin, pathname } = new URL(rota.request().url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    if (pathname === '/api/acessos') return rota.fulfill({ json: envelope(acessos) });
    const json = responder(rota.request().url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await pagina.goto(`${origem}/#administracao/${area}`);
  await expect(pagina).toHaveURL(`${origem}/#administracao/${area}`);
  await expect(pagina.locator('#administracao-conteudo')).not.toHaveAttribute('aria-busy', 'true');
  const painel = pagina.locator('#administracao-conteudo');
  await expect(painel.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await expect(painel.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(
    painel.getByText(/^(Carregando ajustes|Carregando registros|Carregando a equipe)/),
  ).toHaveCount(0);
  const esperado = CONTEUDO[area];
  if (esperado)
    await expect(
      painel.getByText(esperado, { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible();
  const fontes = await pagina.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts)
      .filter((fonte) => fonte.status === 'loaded')
      .map((fonte) => fonte.family.replaceAll('"', ''));
  });
  expect(fontes).toEqual(expect.arrayContaining(['Cormorant Garamond', 'DM Sans']));
  await expect
    .poll(() => pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
}

// Formulário com a função Financeiro escolhida: a dica de escopo aparece no campo (Orca 27).
for (const largura of process.env.ACESSOS_COM_FINANCEIRO ? LARGURAS : [])
  test(`captura acessos-financeiro a ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: largura < 600 ? 844 : 900 });
    await abrir(page, 'acessos');
    await page.getByRole('combobox', { name: /^Função/ }).click();
    await page.getByRole('option', { name: 'Financeiro', exact: true }).click();
    await expect(page.getByText(/^Acesso só ao financeiro de todos os casos/)).toBeVisible();
    await page.screenshot({
      path: join(CAPTURAS ?? '', `acessos-financeiro-${largura}.png`),
      fullPage: true,
    });
  });

for (const largura of LARGURAS)
  for (const area of AREAS)
    test(`captura ${area} a ${largura} px`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: largura < 600 ? 844 : 900 });
      await abrir(page, area);
      await page.screenshot({
        path: join(CAPTURAS ?? '', `${area}-${largura}.png`),
        fullPage: true,
      });
    });
