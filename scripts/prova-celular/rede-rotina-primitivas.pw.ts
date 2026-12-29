import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

const caso = PACIENTE_IDS[0];
const detalhe = `/api/pacientes/${caso}`;
const pessoa = {
  id: 'pessoa-ficticia',
  nome: 'Pessoa Fictícia',
  contato: 'contato@exemplo.test',
  observacao: null,
  vinculos: ['familiar'],
};
const elemento = {
  id: 'rotina-ficticia',
  categoria: 'rotina',
  descricao: 'Leitura em conjunto depois do almoço.',
  objetivos: [id(61, 2)],
};
let servidor: ViteDevServer | undefined;
let origem: string;

test.use({
  viewport: { width: 320, height: 844 },
  serviceWorkers: 'block',
  reducedMotion: 'reduce',
});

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

async function abrir(page: Page, secao: 'rede' | 'contexto', familia = false) {
  const modo = familia ? 'familiar' : 'tecnica';
  await page.addInitScript(
    ({ id, modo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(
        modo === 'familiar' ? 'fluxo-familiar' : 'fluxo-tecnico',
        'AAAAAAAAAAAAAAAAAAAAAA',
      );
      sessionStorage.setItem(`sessao-${modo}`, id);
    },
    { id: sessaoAdministrador.session_id, modo },
  );
  const consultas: string[] = [];
  await page.route('**/*', (rota) => {
    const req = rota.request();
    const url = new URL(req.url());
    if (url.origin !== origem) return rota.abort();
    const caminho = url.pathname;
    if (!caminho.startsWith('/api/')) return rota.continue();
    consultas.push(caminho);
    if (['/api/sessao', '/api/familiar/sessao'].includes(caminho))
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil: familia ? 'familia' : 'profissional' },
          capacidades: [],
        }),
      });
    if (caminho === detalhe || caminho === `/api/familiar/pacientes/${caso}`)
      return rota.fulfill({
        json: envelope({ ...pacientes.itens[0], data_nascimento: null, contatos: [] }),
      });
    if (caminho === '/api/familiar/pacientes') return rota.fulfill({ json: envelope(pacientes) });
    if (caminho === `${detalhe}/rede-cuidado`)
      return rota.fulfill({
        json: envelope(
          req.method() === 'PATCH'
            ? { versao: 3, conteudo: req.postDataJSON().pessoas }
            : { versao: 2, conteudo: [pessoa] },
        ),
      });
    if (caminho === `${detalhe}/contexto-cuidado`)
      return rota.fulfill({
        json: envelope(
          req.method() === 'PATCH'
            ? { versao: 3, conteudo: req.postDataJSON().elementos }
            : { versao: 2, conteudo: [elemento] },
        ),
      });
    if (caminho === `${detalhe}/plano`)
      return rota.fulfill({ json: envelope({ itens: [], proximo_cursor: null }) });
    const json = responder(url.href);
    return json ? rota.fulfill({ json }) : rota.fulfill({ status: 404, json: {} });
  });
  await page.goto(`${origem}/#paciente/${caso}/${secao}`);
  return consultas;
}

test('Rede cabe a 320 px e envia vínculos visíveis sem campo de acesso', async ({ page }) => {
  await abrir(page, 'rede');
  const painel = page.locator('[data-secao=rede]');
  const nome = painel.getByRole('textbox', { name: 'Nome', exact: true });
  await expect(nome).toHaveValue(pessoa.nome);
  const medida = await painel.evaluate((no) => ({
    conteudo: no.scrollWidth,
    largura: no.clientWidth,
  }));
  expect(medida.conteudo, 'o formulário da Rede cabe no painel').toBe(medida.largura);
  await expect(nome).toHaveCSS('border-radius', '8px');
  await expect(
    painel.getByRole('button', { name: /^Remover pessoa.*Pessoa Fictícia/ }),
  ).toBeVisible();
  await expect(painel.getByText(/marcar aqui não dá acesso à ficha/)).toBeVisible();
  await painel.getByRole('checkbox', { name: 'Cuidador', exact: true }).check();
  expect((await conferirAxe(page, 'Rede de cuidado — 320 px')).toleradas).toEqual([]);
  const pedido = page.waitForRequest(
    (req) => req.method() === 'PATCH' && new URL(req.url()).pathname === `${detalhe}/rede-cuidado`,
  );
  await painel.getByRole('button', { name: 'Salvar rede de cuidado' }).click();
  expect((await pedido).postDataJSON()).toEqual({
    versao_esperada: 2,
    pessoas: [{ ...pessoa, vinculos: ['familiar', 'cuidador'] }],
  });
  await expect(painel.getByRole('checkbox', { name: 'Cuidador', exact: true })).toBeChecked();
});

test('Rotina mantém o vínculo com objetivo que ficou fora da lista editável', async ({ page }) => {
  await abrir(page, 'contexto');
  const painel = page.locator('[data-secao=contexto]');
  await painel.getByRole('button', { name: 'Editar rotina e recursos' }).click();
  const rotina = painel.getByRole('group', { name: 'Rotina', exact: true });
  const descricao = rotina.getByRole('textbox', { name: 'Descrição', exact: true });
  await expect(descricao).toHaveValue(elemento.descricao);
  await expect(rotina.getByText(/objetivo\(s\) vinculado\(s\) fora desta lista/)).toBeVisible();
  const medida = await painel.evaluate((no) => ({
    conteudo: no.scrollWidth,
    largura: no.clientWidth,
  }));
  expect(medida.conteudo, 'os blocos de Rotina cabem no painel').toBe(medida.largura);
  expect((await conferirAxe(page, 'Rotina e recursos — 320 px')).toleradas).toEqual([]);
  await descricao.fill('Rotina fictícia atualizada.');
  const pedido = page.waitForRequest(
    (req) =>
      req.method() === 'PATCH' && new URL(req.url()).pathname === `${detalhe}/contexto-cuidado`,
  );
  await painel.getByRole('button', { name: 'Salvar contexto' }).click();
  expect((await pedido).postDataJSON()).toEqual({
    versao_esperada: 2,
    elementos: [{ ...elemento, descricao: 'Rotina fictícia atualizada.' }],
  });
  await expect(descricao).toHaveValue('Rotina fictícia atualizada.');
});

for (const secao of ['rede', 'contexto'] as const) {
  test(`Família não consulta ${secao} por link direto`, async ({ page }) => {
    const consultas = await abrir(page, secao, true);
    await expect(page.getByRole('tab', { name: 'Dados da pessoa acompanhada' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.locator(`[data-secao=${secao}]`)).toHaveCount(0);
    expect(
      consultas.some((url) => url.endsWith('/rede-cuidado') || url.endsWith('/contexto-cuidado')),
    ).toBe(false);
  });
}
