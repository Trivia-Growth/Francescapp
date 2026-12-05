import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { createLocalFeedbackServer } from '../local-feedback-server.mjs';
import { conferirAxe } from './axe.js';

/* Prova da fatia 10t: a demonstração local passa às primitivas e aos tokens do Sistema.
 * Usa o servidor local de feedback de verdade, numa pasta temporária, com dados fictícios.
 * O servidor só aceita o Host da porta local atribuída ao proxy. */

const SENHA = 'senha-ficticia-da-prova';
const PORTA = Number(process.env.FFCM_PROVA_DEMONSTRACAO_PORTA ?? 5173);
const ORIGEM = `http://localhost:${PORTA}`;
const CAPTURAS = process.env.CAPTURAS_DEMONSTRACAO;
/** Classes do CSS legado que a demonstração usava; nenhuma pode sobrar no DOM. */
const LEGADAS = [
  'access-form-panel',
  'access-layout',
  'access-note',
  'access-rodape',
  'anamnese-field',
  'brand',
  'brand-name',
  'brand-organization',
  'button-primary',
  'button-quiet',
  'button-secondary',
  'editar-cadastro',
  'empty-state',
  'feedback',
  'field',
  'field-error',
  'footer',
  'full-width',
  'institutional-logo',
  'label-detail',
  'list-loading',
  'list-status',
  'logout-panel',
  'noscript-message',
  'page-heading',
  'pagination',
  'patient-register',
  'patients-layout',
  'registration-panel',
  'section-heading',
  'service-status',
  'session-actions',
  'skip-link',
  'small-text',
  'topbar',
  'workspace',
];
let vite: ViteDevServer | undefined;
let feedback: Server | undefined;
let pasta: string | undefined;

test.use({
  serviceWorkers: 'block',
  locale: 'pt-BR',
  // O formato do campo de data nativo segue o idioma do navegador, não o `locale` do contexto.
  launchOptions: {
    args: ['--lang=pt-BR'],
    env: { ...process.env, LANG: 'pt_BR.UTF-8', LANGUAGE: 'pt_BR' },
  },
  timezoneId: 'America/Sao_Paulo',
  reducedMotion: 'reduce',
});

test.beforeAll(async () => {
  pasta = await mkdtemp(join(tmpdir(), 'demonstracao-'));
  const servidor = createLocalFeedbackServer({
    password: SENHA,
    directory: pasta,
    vitePort: PORTA,
  });
  await new Promise<void>((pronto) => servidor.listen(0, '127.0.0.1', pronto));
  feedback = servidor;
  const endereco = servidor.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Feedback sem porta local.');
  vite = await createServer({
    root: resolve('web'),
    configFile: resolve('web/vite.config.ts'),
    server: {
      host: 'localhost',
      port: PORTA,
      strictPort: true,
      proxy: {
        '/api/local-feedback': { target: `http://127.0.0.1:${endereco.port}`, changeOrigin: false },
      },
    },
  });
  await vite.listen();
});

test.afterAll(async () => {
  await vite?.close();
  await new Promise((fim) => (feedback ? feedback.close(fim) : fim(undefined)));
  if (pasta) await rm(pasta, { recursive: true, force: true });
});

async function capturar(page: Page, nome: string) {
  if (!CAPTURAS) return;
  // A folha do Sistema precisa estar aplicada antes da captura: o botão principal é pílula.
  await expect(page.locator('#demo-login, #create-submit').first()).toHaveCSS(
    'border-top-left-radius',
    '999px',
  );
  await page.screenshot({ path: `${CAPTURAS}/${nome}.png`, fullPage: true });
}

async function conferirSemLegado(page: Page) {
  const sobras = await page.evaluate(
    (legadas) => legadas.filter((classe) => document.getElementsByClassName(classe).length > 0),
    LEGADAS,
  );
  expect(sobras).toEqual([]);
}

async function conferirLargura(page: Page) {
  const { documento, janela } = await page.evaluate(() => ({
    documento: document.documentElement.scrollWidth,
    janela: document.documentElement.clientWidth,
  }));
  expect(documento, 'Sem rolagem horizontal').toBeLessThanOrEqual(janela);
}

async function entrar(page: Page) {
  await page.goto(`${ORIGEM}/demonstracao.html`);
  await page.getByLabel('Senha da demonstração').fill(SENHA);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pacientes' })).toBeVisible();
}

async function cadastrar(page: Page, nome: string, preferencia: string) {
  const formulario = page.locator('#create-form');
  await formulario.getByLabel('Nome obrigatório').fill(nome);
  await formulario.getByLabel('Nome de preferência opcional').fill(preferencia);
  await formulario.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByRole('cell', { name: nome, exact: true })).toBeVisible();
  // O gancho de reativação era a classe legada `editar-cadastro`; agora é `data-acao`.
  await expect(page.getByRole('button', { name: `Editar cadastro de ${nome}` })).toBeEnabled();
}

test('demonstração segue o Sistema do acesso às tarefas, sem classe legada', async ({ page }) => {
  for (const largura of [390, 1440]) {
    await page.setViewportSize({ width: largura, height: 900 });
    await page.goto(`${ORIGEM}/demonstracao.html`);
    await expect(page.getByRole('heading', { level: 1, name: 'Acesso ao FFCMApp' })).toBeVisible();
    await capturar(page, `acesso-${largura}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrar(page);
  // O painel é contêiner de portal: o "carregando" é do portal e sai quando o vazio chega.
  const pendencias = page.locator('#pending-panel');
  await expect(pendencias).toContainText('Nenhuma tarefa em aberto registrada nesta prévia.');
  await expect(pendencias).not.toContainText('Carregando pendências');
  await cadastrar(page, 'Ângela Souza Ficcional', 'Ângela');
  await cadastrar(page, 'Bruno Teixeira Ficcional', '');

  await page.getByRole('button', { name: 'Abrir tarefas de Ângela Souza Ficcional' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tarefas do plano' })).toBeVisible();
  const novaTarefa = page.locator('#task-form');
  await novaTarefa.getByLabel('Tarefa', { exact: true }).fill('Ligar para a escola fictícia');
  await novaTarefa.getByLabel('Responsável', { exact: true }).fill('Equipe fictícia');
  await novaTarefa.getByLabel('Prazo', { exact: true }).fill('2026-12-15');
  await novaTarefa.getByLabel('Prioridade', { exact: true }).fill('Alta');
  await novaTarefa.getByRole('button', { name: 'Guardar tarefa nesta prévia' }).click();
  const tarefas = page.locator('#tasks-list');
  await expect(tarefas).toContainText('Prazo: 15/12/2026');

  for (const largura of [390, 1440]) {
    await page.setViewportSize({ width: largura, height: 900 });
    await conferirLargura(page);
    await capturar(page, `tarefas-${largura}`);
  }
  await page.getByRole('button', { name: 'Voltar à lista' }).filter({ visible: true }).click();
  await expect(pendencias).toContainText('Prazo: 15/12/2026');
  await expect(pendencias).not.toContainText('Carregando pendências');

  for (const largura of [320, 390, 1440]) {
    await page.setViewportSize({ width: largura, height: 900 });
    await expect(page.getByRole('heading', { level: 1, name: 'Pacientes' })).toBeVisible();
    await conferirSemLegado(page);
    await conferirLargura(page);
    const axe = await conferirAxe(page, `Demonstração · pacientes · ${largura} px`);
    expect(axe.toleradas).toEqual([]);
    if (largura !== 320) await capturar(page, `pacientes-${largura}`);
  }

  await page.getByRole('button', { name: 'Abrir resumo de Ângela Souza Ficcional' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Resumo do caso' })).toBeVisible();
  for (const largura of [320, 390, 1440]) {
    await page.setViewportSize({ width: largura, height: 900 });
    await conferirSemLegado(page);
    await conferirLargura(page);
    const axe = await conferirAxe(page, `Demonstração · resumo · ${largura} px`);
    expect(axe.toleradas).toEqual([]);
    if (largura !== 320) await capturar(page, `resumo-${largura}`);
  }
});
const TELAS = [
  ['Abrir anamnese de', 'Anamnese de coordenação'],
  ['Abrir documentos de', 'Documentos fictícios'],
  ['Abrir encaminhamentos de', 'Encaminhamentos fictícios'],
  ['Abrir orientações de', 'Orientações fictícias'],
  ['Abrir evoluções de', 'Evoluções fictícias'],
  ['Abrir pessoas de referência de', 'Pessoas de referência fictícias'],
  ['Abrir agenda de', 'Agenda do paciente'],
  ['Abrir plano de', 'Plano de cuidado'],
  ['Abrir relatos de', 'Relato fictício'],
] as const;

test('as telas de cada paciente seguem o Sistema a 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await entrar(page);
  await cadastrar(page, 'Davi Ficcional', '');
  for (const [botao, titulo] of TELAS) {
    await page.getByRole('button', { name: `${botao} Davi Ficcional` }).click();
    await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
    await conferirSemLegado(page);
    await conferirLargura(page);
    const axe = await conferirAxe(page, `Demonstração · ${titulo} · 320 px`);
    expect(axe.toleradas).toEqual([]);
    for (const largura of CAPTURAS ? [390, 1440] : []) {
      await page.setViewportSize({ width: largura, height: 900 });
      await capturar(page, `tela-${botao.split(' ')[1]}-${largura}`);
    }
    await page.setViewportSize({ width: 320, height: 900 });
    await page
      .getByRole('button', { name: /^Voltar à lista$/ })
      .filter({ visible: true })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Pacientes' })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Agenda geral' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Agenda geral' })).toBeVisible();
  await conferirSemLegado(page);
  await conferirLargura(page);
});
