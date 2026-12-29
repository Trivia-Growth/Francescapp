import { expect, type Page, test } from '@playwright/test';
import { envelope } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

async function abrirComoFunciona(page: Page, baseURL: string, perfil: 'administrador' | 'familia') {
  const pedidos: string[] = [];
  const modo = perfil === 'familia' ? 'familiar' : 'tecnica';
  await page.addInitScript(
    ({ modo, sessao }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(
        modo === 'tecnica' ? 'fluxo-tecnico' : 'fluxo-familiar',
        'AAAAAAAAAAAAAAAAAAAAAA',
      );
      sessionStorage.setItem(`sessao-${modo}`, sessao);
    },
    { modo, sessao: sessaoAdministrador.session_id },
  );
  await page.route('**/*', (rota) => {
    const { origin, pathname } = new URL(rota.request().url());
    if (origin !== baseURL) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    pedidos.push(pathname);
    if (pathname === '/api/sessao' || pathname === '/api/familiar/sessao') {
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil },
          capacidades: perfil === 'familia' ? [] : sessaoAdministrador.capacidades,
        }),
      });
    }
    if (pathname === '/api/familiar/pacientes') {
      return rota.fulfill({ json: envelope({ itens: [], proximo_cursor: null }) });
    }
    if (pathname === '/api/tour') {
      return rota.fulfill({ json: envelope({ ativo: true, tour: perfil, estado: 'concluido' }) });
    }
    const json = responder(rota.request().url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await page.goto('/web/index.html#regras');
  await expect(page.getByRole('heading', { name: 'Canais de retorno' })).toBeVisible();
  return pedidos;
}

test('Manual de uso no desktop permite consulta, retorno, tour e instalação pelo teclado', async ({
  page,
  baseURL,
}, prova) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  await page.setViewportSize({ width: 1440, height: 900 });
  const pedidos = await abrirComoFunciona(page, baseURL, 'administrador');
  const entrada = page.locator('summary').filter({ hasText: /^Manual de uso$/ });
  await entrada.focus();
  await entrada.press('Enter');
  const busca = page.getByRole('searchbox', { name: 'Buscar tarefa' });
  await busca.fill('configuracao do sistema');
  await page
    .getByRole('combobox', { name: 'Categoria' })
    .selectOption({ label: 'Administrar acessos e configuração' });
  const tarefa = page.getByRole('button', { name: 'Ajustar a Configuração do sistema' });
  await expect(tarefa).toBeVisible();
  await tarefa.focus();
  await tarefa.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Ajustar a Configuração do sistema' }),
  ).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Passo a passo' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Tarefas relacionadas' })).toBeVisible();
  await page.screenshot({ path: prova.outputPath('manual-artigo-1440.png') });
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Voltar ao índice' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(busca).toHaveValue('configuracao do sistema');
  await expect(busca).toBeFocused();
  expect(pedidos.filter((caminho) => caminho.startsWith('/api/pacientes'))).toEqual([]);
  await expect(page).toHaveURL(/#regras$/);

  await page.getByRole('button', { name: 'Rever o tour' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/#regras$/);
  await page.getByRole('link', { name: 'Instalar o app', exact: true }).click();
  await expect(page).toHaveURL(/#regras\/instalar$/);
  await expect(page.getByRole('heading', { name: 'Instalar o app' })).toBeVisible();
  await page.getByRole('link', { name: 'Voltar para Como funciona' }).click();
  await expect(page.getByRole('heading', { name: 'Canais de retorno' })).toBeVisible();
});

test('Manual de uso a 390 px filtra tarefas da família e mantém acessos da conta', async ({
  page,
  baseURL,
}, prova) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  await page.setViewportSize({ width: 390, height: 844 });
  const pedidos = await abrirComoFunciona(page, baseURL, 'familia');
  await page
    .locator('summary')
    .filter({ hasText: /^Manual de uso$/ })
    .click();
  const perfil = page.getByRole('combobox', { name: 'Quem usa' });
  await perfil.selectOption({ label: 'Família' });
  await expect(page.getByRole('button', { name: 'Navegar no portal da família' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Cadastrar novo caso e conferir as etapas' }),
  ).toHaveCount(0);
  const busca = page.getByRole('searchbox', { name: 'Buscar tarefa' });
  await busca.fill('relato familiar');
  await expect(page.getByRole('button', { name: 'Enviar relato familiar' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await conferirAxe(page, 'manual de uso com filtro Família', '#regras-conteudo');
  await page.screenshot({ path: prova.outputPath('manual-indice-390.png') });
  await busca.fill('acesso da familia');
  const vincular = page.getByRole('button', { name: 'Vincular ou revisar o acesso da família' });
  await vincular.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Vincular ou revisar o acesso da família' }),
  ).toBeFocused();
  await expect(
    page.getByText(/O aceite vincula a conta ao caso autorizado e o link não pode ser reutilizado/),
  ).toBeVisible();
  await expect(
    page.getByText(
      /Se a família já usa o portal, inclusive após um convite, escolha Vincular uma conta existente/,
    ),
  ).toBeVisible();
  await expect(page.getByText(/O convite familiar por e-mail está desativado/)).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Voltar ao índice' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(busca).toBeFocused();
  await expect(busca).toHaveValue('acesso da familia');
  await expect(perfil).toHaveValue('familia');
  await busca.fill('sem resposta para esta consulta fictícia');
  await expect(page.getByText(/Nenhuma tarefa encontrada/)).toBeVisible();
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(busca).toBeFocused();
  await expect(busca).toHaveValue('');
  await expect(perfil).toHaveValue('');
  await expect(page.getByRole('heading', { name: 'Canais de retorno' })).toBeVisible();
  expect(pedidos.filter((caminho) => /^\/api\/(?:admin|pacientes)(?:\/|$)/.test(caminho))).toEqual(
    [],
  );

  await page.goto('/web/index.html#administracao/configuracao');
  await expect(page.getByText('Você não tem acesso a esta área da Administração.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Configuração do sistema' })).toHaveCount(0);
  expect(pedidos.filter((caminho) => caminho.startsWith('/api/admin/'))).toEqual([]);
});
