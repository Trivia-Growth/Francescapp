import { expect, type Locator, type Page, test } from '@playwright/test';
import { criarErroPublicoSemCampos } from '../../packages/contracts/src/erros.ts';
import {
  gravarFotoPerfilSchema,
  type FotoPerfil,
} from '../../packages/contracts/src/foto-perfil.ts';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { CONCESSOES, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

const ficha = pacientes.itens[0];
const caso = `/api/pacientes/${ficha.id}`;
const daConta = '/api/perfil/foto';
const equipe = CONCESSOES[0];
const daEquipe = `/api/admin/concessoes-equipe/${equipe.usuario_id}/foto`;
const daFicha = `${caso}/foto-identificacao`;

async function preparar(page: Page, baseURL: string | undefined) {
  if (!baseURL) throw new Error('Servidor local obrigatório.');
  let atual = sessaoAdministrador;
  let espera: Promise<void> | undefined;
  let aguardarFoto:
    | { iniciar: () => void; liberar: Promise<void>; encerrar: () => void }
    | undefined;
  let falharEnvio = false;
  const fotos = new Map<string, FotoPerfil>();
  const pedidos: string[] = [];
  const metodos: string[] = [];
  const operacoes: string[] = [];
  await page.addInitScript((sid) => {
    if (sessionStorage.getItem('modo-acesso')) return;
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'A'.repeat(22));
    sessionStorage.setItem('sessao-tecnica', sid);
  }, sessaoAdministrador.session_id);

  await page.route('**/*', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== baseURL) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    const caminho = url.pathname;
    if (caminho === '/api/sessao') {
      await espera;
      return rota.fulfill({ json: envelope(atual) });
    }
    if (caminho === '/api/auth/tecnica') return rota.fulfill({ json: envelope(atual) });
    if ([daConta, daEquipe, daFicha].includes(caminho)) {
      pedidos.push(caminho);
      metodos.push(rota.request().method());
      const chave = caminho === daConta ? atual.usuario.id : caminho;
      if (rota.request().method() === 'PUT') {
        const corpo = gravarFotoPerfilSchema.parse(rota.request().postDataJSON());
        operacoes.push(corpo.operacao_id);
        fotos.set(chave, { revisao: corpo.operacao_id, foto: corpo.foto });
        if (falharEnvio) {
          falharEnvio = false;
          return rota.abort();
        }
      }
      const foto = fotos.get(chave) ?? { revisao: null, foto: null };
      if (rota.request().method() === 'GET' && aguardarFoto) {
        const esperaDaFoto = aguardarFoto;
        aguardarFoto = undefined;
        esperaDaFoto.iniciar();
        await esperaDaFoto.liberar;
        try {
          return await rota.fulfill({ json: envelope(foto) });
        } finally {
          esperaDaFoto.encerrar();
        }
      }
      return rota.fulfill({ json: envelope(foto) });
    }
    if (caminho === '/api/tour')
      return rota.fulfill({
        json: envelope({ ativo: true, tour: 'administrador', estado: 'concluido' }),
      });
    if (caminho === '/api/pacientes/edicao/disponibilidade')
      return rota.fulfill({ json: envelope({ disponivel: true }) });
    if (caminho === '/api/contatos/barreira')
      return rota.fulfill({
        json: envelope({ epoca: 1, reserva: null, resultado_pendente: null }),
      });
    if (caminho === '/api/contatos/barreira/encerrar')
      return rota.fulfill({ json: envelope({ estado: 'vazia' }) });
    if (caminho === `${caso}/vinculo`)
      return rota.fulfill({ json: envelope({ paciente_id: ficha.id }) });
    if (caminho === caso)
      return rota.fulfill({
        json: envelope({
          id: ficha.id,
          nome: ficha.nome,
          nome_preferencia: ficha.nome_preferencia,
          versao: ficha.versao,
          data_nascimento: '2017-06-10',
          contatos: [],
          acompanhamento: [],
        }),
      });
    if (caminho === `${caso}/retrato-equipe`)
      return rota.fulfill({ json: envelope({ foto: null }) });
    const json = responder(url.href);
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: criarErroPublicoSemCampos('nao_encontrado', id(48, 4)) });
  });

  return {
    pedidos,
    metodos,
    operacoes,
    perderResposta() {
      falharEnvio = true;
    },
    atrasarLeituraDaFoto() {
      let liberar = () => {};
      let encerrar = () => {};
      const espera = new Promise<void>((resolver) => {
        liberar = resolver;
      });
      const encerrada = new Promise<void>((resolver) => {
        encerrar = resolver;
      });
      let iniciar = () => {};
      const iniciada = new Promise<void>((resolver) => {
        iniciar = resolver;
      });
      aguardarFoto = { iniciar, liberar: espera, encerrar };
      return { iniciarLeitura: iniciada, liberar, encerrada };
    },
    suspenderParaOutraConta() {
      let liberar = () => {};
      espera = new Promise<void>((resolver) => {
        liberar = resolver;
      });
      atual = {
        ...sessaoAdministrador,
        session_id: id(48, 2),
        usuario: { ...sessaoAdministrador.usuario, id: id(48, 3) },
      };
      return liberar;
    },
  };
}

async function escolherFoto(page: Page, area: Locator, cor: string) {
  const base64 = await page.evaluate((cor) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 160;
    const contexto = canvas.getContext('2d');
    if (!contexto) throw new Error('Canvas indisponível.');
    contexto.fillStyle = cor;
    contexto.fillRect(0, 0, 160, 160);
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  }, cor);
  await area.getByLabel(/^Escolher (outra )?foto$/).setInputFiles({
    name: 'quadrado-ficticio.png',
    mimeType: 'image/png',
    buffer: Buffer.from(base64, 'base64'),
  });
  await expect(area.getByText('Nova foto selecionada.')).toBeVisible();
}

async function suspender(page: Page, oculta: boolean) {
  await page.evaluate((oculta) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => oculta });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (oculta ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, oculta);
}

test('1440 · foto própria opcional, envio, troca, retry, recarga e remoção', async ({
  page,
  baseURL,
}, prova) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.install();
  const api = await preparar(page, baseURL);
  await page.goto('/web/index.html#regras');
  await expect(page.getByRole('heading', { name: 'Canais de retorno' })).toBeVisible();
  await expect.poll(() => api.pedidos).toEqual([daConta]);
  expect(api.metodos).toEqual(['GET']);
  const conta = page.getByLabel('Conta', { exact: true });
  const abrir = page.getByRole('button', { name: 'Minha foto' });
  const modal = page.getByRole('dialog', { name: 'Minha foto' });
  await conta.press('Enter');
  await abrir.press('Enter');
  await expect(modal.getByText('Sem foto.')).toBeVisible();
  await modal.getByLabel('Escolher foto').setInputFiles({
    name: 'texto-ficticio.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('fixture'),
  });
  await expect(modal.getByText(/Escolha uma foto .* válida/)).toBeVisible();
  await escolherFoto(page, modal, '#557755');
  api.perderResposta();
  await modal.getByRole('button', { name: 'Salvar foto' }).press('Enter');
  await expect(modal.getByText(/Não foi possível confirmar/)).toBeVisible();
  const rechecagem = api.atrasarLeituraDaFoto();
  try {
    await page.clock.runFor(60_000);
    await expect(modal.getByText('Conferindo acesso à foto…')).toBeVisible();
    await expect(modal.locator('img')).toHaveCount(0);
    await expect(modal.getByRole('button', { name: 'Tentar novamente' })).toBeDisabled();
    await rechecagem.iniciarLeitura;
  } finally {
    rechecagem.liberar();
  }
  await expect(modal.getByRole('button', { name: 'Tentar novamente' })).toBeEnabled();
  await modal.getByRole('button', { name: 'Tentar novamente' }).press('Enter');
  await expect(modal.getByText('Foto salva.')).toBeVisible();
  expect(new Set(api.operacoes).size).toBe(1);
  const original = await modal.locator('img').getAttribute('src');
  await escolherFoto(page, modal, '#994477');
  await modal.getByRole('button', { name: 'Salvar foto' }).press('Enter');
  await expect(modal.locator('img')).not.toHaveAttribute('src', original ?? '');
  await page.keyboard.press('Escape');
  await expect(abrir).toBeFocused();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Canais de retorno' })).toBeVisible();
  await conta.press('Enter');
  await abrir.press('Enter');
  await expect(modal.getByText('Foto atual.')).toBeVisible();
  await page.screenshot({ path: prova.outputPath('foto-conta-1440.png') });
  await modal.getByRole('button', { name: 'Remover foto' }).press('Enter');
  await expect(modal.getByText('Sem foto.')).toBeVisible();
  await expect(modal.getByText('Foto removida.')).toBeVisible();
});

test.describe('toque', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('390 · Administração abre uma foto de Equipe sob demanda e a Ficha mantém foto própria', async ({
    page,
    baseURL,
  }, prova) => {
    const api = await preparar(page, baseURL);
    await page.goto('/web/index.html#administracao/equipe');
    await expect(page.getByText(equipe.email).first()).toBeVisible();
    expect(api.pedidos).toEqual([]);
    const abrir = page.getByRole('button', { name: `Gerenciar foto de ${equipe.email}` });
    await abrir.tap();
    const modal = page.getByRole('dialog', { name: `Foto de ${equipe.email}` });
    await expect(modal.getByText('Sem foto.')).toBeVisible();
    await escolherFoto(page, modal, '#667744');
    await modal.getByRole('button', { name: 'Salvar foto' }).tap();
    await expect(modal.getByText('Foto salva.')).toBeVisible();
    expect(api.pedidos).toEqual([daEquipe, daEquipe]);
    await page.screenshot({ path: prova.outputPath('foto-equipe-390.png') });
    await modal.getByRole('button', { name: 'Fechar' }).tap();
    await expect(abrir).toBeFocused();
    await page.goto(`/web/index.html#paciente/${ficha.id}/cadastro`);
    const area = page.getByRole('region', { name: 'Foto do paciente' });
    await expect(area.getByText('Sem foto.')).toBeVisible();
    await escolherFoto(page, area, '#775566');
    await area.getByRole('button', { name: 'Salvar foto' }).tap();
    await expect(area.getByText('Foto salva.')).toBeVisible();
    await area
      .getByRole('heading')
      .evaluate((titulo) => titulo.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: prova.outputPath('foto-paciente-390.png') });
    await area.getByRole('button', { name: 'Remover foto' }).tap();
    await expect(area.getByText('Sem foto.')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
  });
});

test('a sessão pendente desmonta o retrato e a nova conta começa sem foto', async ({
  page,
  baseURL,
}) => {
  await page.clock.install();
  const api = await preparar(page, baseURL);
  await page.goto('/web/index.html#regras');
  await expect(page.getByRole('heading', { name: 'Canais de retorno' })).toBeVisible();
  const conta = page.getByLabel('Conta', { exact: true });
  const abrir = page.getByRole('button', { name: 'Minha foto' });
  const modal = page.getByRole('dialog', { name: 'Minha foto' });
  await conta.click();
  await abrir.click();
  await escolherFoto(page, modal, '#227766');
  await modal.getByRole('button', { name: 'Salvar foto' }).click();
  // A prévia já tem imagem. Conte o prazo apenas depois de confirmar a foto salva.
  await expect(modal.getByText('Foto salva.', { exact: true })).toBeVisible();
  await expect(modal.getByText('Foto atual.', { exact: true })).toBeVisible();
  await expect(modal.locator('img')).toBeVisible();
  const leituraAntiga = api.atrasarLeituraDaFoto();
  await page.clock.runFor(60_000);
  await expect(modal.getByText('Conferindo acesso à foto…')).toBeVisible();
  await expect(modal.locator('img')).toHaveCount(0);
  await leituraAntiga.iniciarLeitura;
  const cancelamento = page.waitForEvent('requestfailed', {
    predicate: (pedido) => new URL(pedido.url()).pathname === daConta && pedido.method() === 'GET',
  });
  await suspender(page, true);
  const liberar = api.suspenderParaOutraConta();
  await suspender(page, false);
  try {
    await expect(page.locator('#abertura-esqueleto')).toBeVisible();
    await expect(modal).toHaveCount(0);
  } finally {
    liberar();
  }
  await expect(page.locator('#login-view')).toBeVisible();
  await page.locator('#acesso-tecnico summary').click();
  await page.locator('#email').fill('tecnica@example.test');
  await page.locator('#password').fill('Senha fictícia');
  await page.locator('#login-form').getByRole('button', { name: 'Entrar', exact: true }).click();
  await conta.click();
  await abrir.click();
  await expect(modal.getByText('Sem foto.')).toBeVisible();
  leituraAntiga.liberar();
  await leituraAntiga.encerrada;
  expect((await cancelamento).failure()).not.toBeNull();
  await expect(modal.locator('img')).toHaveCount(0);
});
