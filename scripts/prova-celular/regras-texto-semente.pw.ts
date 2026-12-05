import { join, resolve } from 'node:path';
import { type Page, expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

/* Tarefa 7.3: as quatro chaves `ffcm.regras.*` nascem com "Preencha aqui…" (migration de
 * semente) e, conferido em produção em 01/12/2026, continuavam assim. Quem não administra
 * vê "A equipe ainda não publicou este texto."; quem administra vê também o caminho da
 * Configuração. Capturas em `CAPTURAS_REGRAS`, quando definido. */

const CAPTURAS = process.env.CAPTURAS_REGRAS;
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

const semente = (chave: string, rotulo: string, valor: string) => ({
  chave,
  rotulo,
  valor,
  versao: 1,
  atualizado_em: '2026-11-19T12:00:00.000Z',
});

/** Os quatro textos exatamente como a migration de semente os grava. */
const regrasDeSemente = [
  semente(
    'ffcm.regras.canais',
    'Onde pedir ajuda',
    'Preencha aqui por onde pedir ajuda: telefone, e-mail e horário de atendimento.',
  ),
  semente(
    'ffcm.regras.funcionamento',
    'Como o acompanhamento funciona',
    'Preencha aqui como o acompanhamento funciona: o que a equipe faz, o que a família pode esperar e o que não entra neste serviço.',
  ),
  semente(
    'ffcm.regras.periodos',
    'Períodos de acompanhamento',
    'Preencha aqui a periodicidade dos encontros e das revisões do plano de cuidado.',
  ),
  semente(
    'ffcm.regras.diario',
    'Uso do diário',
    'Preencha aqui para que serve o diário, quem lê o que é escrito nele e o que não deve ser registrado por ali.',
  ),
];

async function abrir(pagina: Page, perfil: 'profissional' | 'administrador') {
  await pagina.addInitScript((sessao) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessao);
  }, sessaoAdministrador.session_id);
  await pagina.route('**/*', (rota) => {
    const { origin, pathname } = new URL(rota.request().url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    if (pathname === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil },
        }),
      });
    if (pathname === '/api/regras-atendimento')
      return rota.fulfill({ json: envelope(regrasDeSemente) });
    const json = responder(rota.request().url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  await pagina.goto(`${origem}/#regras`);
  // `exact`: o título da tela ("Como funciona e onde pedir ajuda") também contém o nome. Sem
  // isso o teste dependia de o título ainda não estar na tela no primeiro instante.
  await expect(
    pagina.getByRole('heading', { name: 'Onde pedir ajuda', exact: true }),
  ).toBeVisible();
}

for (const perfil of ['profissional', 'administrador'] as const) {
  test(`${perfil}: Regras não mostra o texto de semente`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page, perfil);
    const conteudo = page.locator('#regras-conteudo');
    await expect(conteudo).not.toContainText('Preencha aqui');
    await expect(conteudo.getByText('A equipe ainda não publicou este texto.')).toHaveCount(4);
    const administrador = perfil === 'administrador';
    const atalho = conteudo.getByRole('link', { name: 'Administração → Configuração' });
    const avisoAcolhimento = conteudo.locator('p').filter({ hasText: 'Acolhimento a preencher.' });
    await expect(avisoAcolhimento).toHaveCount(administrador ? 1 : 0);
    await expect(
      avisoAcolhimento.getByRole('link', { name: 'Administração → Configuração' }),
    ).toHaveCount(administrador ? 1 : 0);
    await expect(atalho).toHaveCount(administrador ? 5 : 0);
    for (const largura of [320, 390, 1440]) {
      await page.setViewportSize({ width: largura, height: 900 });
      const medida = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.clientWidth,
      ]);
      expect(medida[0], 'sem rolagem horizontal').toBe(medida[1]);
      expect((await conferirAxe(page, `Regras · ${perfil} · ${largura} px`)).toleradas).toEqual([]);
      if (CAPTURAS && largura !== 320)
        await page.screenshot({
          path: join(CAPTURAS, `regras-${perfil}-${largura}.png`),
          fullPage: true,
        });
    }
  });
}
