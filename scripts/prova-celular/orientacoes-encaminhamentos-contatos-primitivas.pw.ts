import { resolve } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

const [caso] = pacientes.itens;
const caminho = `/api/pacientes/${caso.id}`;
const orientacao = {
  orientacao_id: id(91, 1),
  versao: 2,
  situacao: 'vigente',
  visibilidade: 'publica',
  texto: 'Orientação fictícia',
  autor: 'Equipe fictícia',
  data: '2026-10-15',
  destinatarios: 'Família fictícia',
  validade: '2026-10-25',
  registrado_em: '2026-10-15T12:00:00Z',
};
const encaminhamento = {
  encaminhamento_id: id(92, 1),
  versao: 1,
  etapa: 'retorno_pendente',
  destino: 'Serviço fictício',
  motivo: 'Motivo fictício',
  responsavel: 'Pessoa fictícia',
};
const paciente = {
  id: caso.id,
  nome: caso.nome,
  nome_preferencia: caso.nome_preferencia,
  versao: caso.versao,
  data_nascimento: null,
  contatos: [{ id: id(94, 1), versao: 1, tipo: 'email', valor: `${'a'.repeat(60)}@exemplo.test` }],
};
const novoContato = { id: id(94, 2), versao: 1, tipo: 'telefone', valor: '11900000000' };

let servidor: ViteDevServer;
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
    server: { host: 'localhost', port: 0 },
  });
  await servidor.listen();
  const endereco = servidor.httpServer?.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Vite sem porta local.');
  origem = `http://localhost:${endereco.port}`;
});

test.afterAll(async () => {
  await servidor?.close();
});

async function abrirFicha(page: Page, secao: string, permiteCadastro = true) {
  await page.addInitScript((sessao) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessao);
  }, sessaoAdministrador.session_id);
  await page.route('**/*', (rota) => {
    const req = rota.request();
    const url = new URL(req.url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    if (url.pathname === '/api/sessao' && !permiteCadastro)
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          capacidades: sessaoAdministrador.capacidades.filter(
            (capacidade) => capacidade !== 'administrar_cadastro',
          ),
        }),
      });
    if (url.pathname === caminho)
      return rota.fulfill({ json: envelope({ ...paciente, acompanhamento: [] }) });
    if (url.pathname === `${caminho}/contatos` && req.method() === 'POST')
      return rota.fulfill({
        json: envelope({ ...paciente, contatos: [...paciente.contatos, novoContato] }),
      });
    if (url.pathname === `${caminho}/orientacoes`) {
      if (req.method() === 'GET') return rota.fulfill({ json: envelope([orientacao]) });
      const { versao_esperada, ...campos } = req.postDataJSON();
      return rota.fulfill({
        json: envelope({
          ...orientacao,
          orientacao_id: id(91, 2),
          versao: versao_esperada + 1,
          ...campos,
        }),
      });
    }
    if (url.pathname === `${caminho}/encaminhamentos`) {
      if (req.method() === 'GET') return rota.fulfill({ json: envelope([encaminhamento]) });
      const { versao_esperada, ...campos } = req.postDataJSON();
      return rota.fulfill({
        json: envelope({ ...encaminhamento, versao: versao_esperada + 1, ...campos }),
      });
    }
    const json = responder(url.href);
    return rota.fulfill(json ? { json } : { status: 404, json: {} });
  });
  await page.goto(`${origem}/#paciente/${caso.id}/${secao}`);
  return page.locator(`[data-secao=${secao}]`);
}

async function conferirSuperficie(page: Page, painel: Locator, largura: number, rotulo: string) {
  const medidas = await painel.evaluate((no) => ({
    largura: no.clientWidth,
    conteudo: no.scrollWidth,
    documento: document.documentElement.scrollWidth,
    classesLegadas: [...no.querySelectorAll('[class]')]
      .flatMap((filho) => [...filho.classList])
      .filter((classe) =>
        /^(?:button-(?:primary|secondary|quiet)|(?:orientacoes?|encaminhamentos?|contatos?)(?:__|-)|ui-(?:campo|status|vazio))/.test(
          classe,
        ),
      ),
  }));
  expect(medidas.conteudo, 'conteúdo cabe no painel').toBe(medidas.largura);
  expect(medidas.documento).toBe(largura);
  expect(medidas.classesLegadas).toEqual([]);
  expect((await conferirAxe(page, `${rotulo} a ${largura} px`)).toleradas).toEqual([]);
}

test('Orientações exibem datas e audiência e preservam a substituição na ficha', async ({
  page,
}) => {
  const painel = await abrirFicha(page, 'orientacoes');
  const lista = painel.getByRole('list', { name: 'Orientações registradas' });
  await expect(lista.locator('time')).toHaveText(['15/10/2026', '25/10/2026']);
  await expect(lista.getByText('Pública', { exact: true })).toBeVisible();
  await expect(painel.locator('form')).toHaveCSS('border-radius', '24px');
  await lista.getByRole('button', { name: 'Substituir', exact: true }).click();
  const texto = painel.getByRole('textbox', { name: 'Orientação', exact: true });
  await expect(texto).toBeFocused();
  await expect(texto).toHaveValue(orientacao.texto);
  await expect(painel.getByRole('textbox', { name: 'Data', exact: true })).toHaveValue(
    '15/10/2026',
  );
  await conferirSuperficie(page, painel, 320, 'Orientações em substituição');
  await texto.fill('Orientação revisada');
  await painel.getByRole('button', { name: 'Salvar nova versão' }).click();
  await expect(lista.getByText('Orientação revisada', { exact: true })).toBeVisible();
  await expect(lista.getByText('Anterior', { exact: true })).toBeVisible();
  await expect(lista.getByRole('button', { name: 'Substituir', exact: true })).toHaveCount(1);
});

test('Encaminhamentos mantêm filtro, etapa e edição na ficha', async ({ page }) => {
  const painel = await abrirFicha(page, 'encaminhamentos');
  const lista = painel.getByRole('list', { name: 'Encaminhamentos registrados' });
  const filtro = painel.getByRole('checkbox', { name: 'Mostrar apenas retorno pendente' });
  await filtro.check();
  await expect(lista.getByText('retorno pendente', { exact: true })).toBeVisible();
  await painel.getByRole('button', { name: 'Editar encaminhamento para Serviço fictício' }).click();
  const destino = painel.getByRole('textbox', { name: 'Destino', exact: true });
  await expect(destino).toBeFocused();
  await expect(destino).toHaveValue(encaminhamento.destino);
  await expect(painel.getByRole('combobox', { name: 'Estado' })).toHaveText('retorno pendente');
  await conferirSuperficie(page, painel, 320, 'Encaminhamentos em edição');
  await destino.fill('Serviço revisado');
  await painel.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(lista.getByText('Serviço revisado', { exact: true })).toBeVisible();
  await expect(filtro).toBeChecked();
});

test('Contatos cabem a 320 px e recebem o telefone adicionado', async ({ page }) => {
  const painel = await abrirFicha(page, 'cadastro');
  const lista = painel.getByRole('list', { name: 'Contatos cadastrados' });
  await expect(lista.getByText(paciente.contatos[0].valor)).toBeVisible();
  const grupo = painel.getByRole('group', { name: 'Novo contato' });
  const titulo = grupo.getByRole('heading', { name: 'Novo contato' });
  await expect(titulo).toBeVisible();
  const caixa = grupo.locator('#contato-valor');
  await expect(caixa).toHaveCSS('border-radius', '999px');
  await conferirSuperficie(page, lista, 320, 'Contatos cadastrados');
  await caixa.fill(novoContato.valor);
  const enviar = painel.getByRole('button', { name: 'Adicionar contato' });
  await enviar.click();
  await expect(lista.getByText(novoContato.valor)).toBeVisible();
  await expect(enviar).toBeEnabled();
});

test('Link direto de Cadastro mantém Contatos fechado sem a capacidade', async ({ page }) => {
  await abrirFicha(page, 'cadastro', false);
  await expect(page.locator('[data-secao=visao]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Contatos cadastrados' })).toHaveCount(0);
});

test('Demonstração mantém datas e etapas nativas ao editar', async ({ page }) => {
  const previa = {
    revision: 1,
    anamnese: null,
    tarefas: [],
    orientacoes: [{ ...orientacao, id: orientacao.orientacao_id, anterior: false }],
    encaminhamentos: [
      { ...encaminhamento, id: encaminhamento.encaminhamento_id, estado: 'retorno pendente' },
    ],
  };
  await page.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    switch (url.pathname) {
      case '/api/local-feedback/session':
        return rota.fulfill({ json: { authenticated: true, csrfToken: 'fixture' } });
      case '/api/local-feedback/patients':
        return rota.fulfill({ json: { patients: [{ id: caso.id, name: caso.nome }] } });
      case '/api/local-feedback/pending-tasks':
        return rota.fulfill({ json: { patients: [] } });
      case `/api/local-feedback/patients/${caso.id}/preview`:
        return rota.fulfill({ json: previa });
    }
    return rota.continue();
  });
  await page.goto(`${origem}/demonstracao.html`);
  await page.getByRole('button', { name: `Abrir orientações de ${caso.nome}` }).click();
  const orientacoes = page.locator('#guidance-content');
  await orientacoes.getByRole('button', { name: 'Substituir', exact: true }).click();
  await expect(orientacoes.locator('#orientacao-data')).toHaveValue(orientacao.data);
  await expect(orientacoes.locator('#orientacao-validade')).toHaveValue(orientacao.validade);
  await expect(orientacoes.locator('#orientacao-visibilidade')).toHaveValue(
    orientacao.visibilidade,
  );
  await page.locator('#guidance-back').click();
  await page.getByRole('button', { name: `Abrir encaminhamentos de ${caso.nome}` }).click();
  const encaminhamentos = page.locator('#referrals-content');
  await encaminhamentos
    .getByRole('button', { name: 'Editar encaminhamento para Serviço fictício' })
    .click();
  await expect(encaminhamentos.locator('#encaminhamento-estado')).toHaveValue('retorno pendente');
});
