import { resolve } from 'node:path';
import { type Page, expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { responder } from '../../web/fixtures/despachante.js';
import { sessaoAdministrador } from '../../web/fixtures/sessao.js';

/* Redesign 3.1 (SC-VIS-023-A, revisão do #203). Entrada geral abre o índice compacto e fica
 * no endereço exato da área; escolher uma área pelo índice leva o foco ao título dela. */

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

async function abrir(pagina: Page, hash: string) {
  await pagina.addInitScript((sessao) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessao);
  }, sessaoAdministrador.session_id);
  await pagina.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    const json = responder(rota.request().url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await pagina.goto(`${origem}/${hash}`);
  await expect(pagina.locator('#administracao-conteudo')).not.toHaveAttribute('aria-busy', 'true');
}

test('entrada geral a 390 px abre o índice compacto na área padrão, com URL exata', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrir(page, '#administracao');
  await expect(page).toHaveURL(/#administracao\/configuracao$/);
  const indice = page.getByRole('navigation', { name: 'Áreas da administração' });
  await expect(indice.locator('summary')).toHaveText(
    'Regras de funcionamentoConfiguração do sistema',
  );
  await expect(indice.getByRole('link', { name: 'Financeiro', exact: true })).toBeVisible();
  await expect(indice.locator('a[href="#administracao/equipe"]')).toHaveCount(0);
  await indice.getByRole('link', { name: 'Contas e permissões', exact: true }).click();
  await expect(page).toHaveURL(/#administracao\/acessos$/);
  const central = page.getByRole('navigation', { name: 'Pessoas e acessos', exact: true });
  for (const [nome, destino] of [
    ['Equipe', 'equipe'],
    ['Financeiro', 'financeiro-concessao'],
    ['Plano de crise', 'plano-de-crise'],
    ['Pessoas e contas', 'acessos'],
  ] as const) {
    const link = central.getByRole('link', { name: new RegExp(`^${nome}`) });
    await expect(link).toHaveAttribute('href', `#administracao/${destino}`);
    await link.click();
    await expect(page).toHaveURL(`${origem}/#administracao/${destino}`);
    await expect(link).toHaveAttribute('aria-current', 'page');
  }
});

for (const largura of [320, 390, 768, 1024, 1440]) {
  test(`escolher Auditoria no índice foca o título da área a ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 844 });
    await abrir(page, '#administracao/equipe');
    const indice = page.getByRole('navigation', { name: 'Áreas da administração' });
    await expect(indice.locator('summary')).toHaveText('Pessoas e acessosEquipe');
    if (await indice.locator('summary').isVisible()) {
      await indice.locator('summary').focus();
      await page.keyboard.press('Enter');
    }
    const auditoria = indice.getByRole('link', { name: 'Histórico de ações', exact: true });
    await expect(auditoria).toBeVisible();
    await auditoria.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#administracao\/auditoria$/);
    await expect(page.getByRole('heading', { name: 'Histórico de ações' })).toBeFocused();
    await expect(indice.locator('summary')).toHaveText('Registros e privacidadeHistórico de ações');
    await expect(
      page.getByRole('navigation', { name: 'Pessoas e acessos', exact: true }),
    ).toHaveCount(0);
  });
}

test('importação tardia respeita o foco já movido para o seletor', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let liberar = () => {};
  const espera = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  const moduloAuditoria = /\/auditoria\.tsx(?:\?|$)/;
  await page.route(moduloAuditoria, async (rota) => {
    await espera;
    await rota.continue();
  });
  await abrir(page, '#administracao/equipe');
  const indice = page.getByRole('navigation', { name: 'Áreas da administração' });
  const resumo = indice.locator('summary');
  await resumo.click();
  try {
    const pendente = page.waitForRequest(moduloAuditoria);
    await indice.getByRole('link', { name: 'Histórico de ações', exact: true }).click();
    await pendente;
    await resumo.focus();
  } finally {
    liberar();
  }
  await expect(page.getByRole('heading', { name: 'Histórico de ações' })).toBeVisible();
  await expect(resumo).toBeFocused();
});

test('a 1440 px o índice fica aberto ao lado, com a área atual marcada', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrir(page, '#administracao/convidar-equipe');
  const indice = page.getByRole('navigation', { name: 'Áreas da administração' });
  await expect(indice.locator('summary')).toBeHidden();
  await expect(indice.locator('a[aria-current="location"]')).toHaveAttribute(
    'href',
    '#administracao/acessos',
  );
  const central = page.getByRole('navigation', { name: 'Pessoas e acessos', exact: true });
  await expect(central.locator('a[aria-current="location"]')).toHaveAttribute(
    'href',
    '#administracao/equipe',
  );
  await expect(page.locator('#administracao-caminho')).toHaveText(
    'AdministraçãoPessoas e acessosEquipe',
  );
});
