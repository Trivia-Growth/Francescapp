import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';

const [preenchido, novo, outro] = pacientes.itens;
const motivo = 'A família procurou apoio para organizar a rotina após a volta às aulas.';
const foco = 'Combinar com a família e a escola uma rotina para a chegada.';
const privado = 'Observação clínica fictícia reservada à Anamnese.';
const data = '2026-12-10';
const informado = (campo: string, valor: string) => ({
  campo,
  valor,
  estado: 'informado',
  fonte: 'Encontro com a família',
  data,
});
const anamnese = {
  versao: 1,
  criado_em: '2026-12-10T12:00:00Z',
  secoes: [
    {
      id: 'Identificação e contexto',
      camposEsperados: ['Demanda'],
      respostas: [informado('Demanda', motivo)],
    },
    {
      id: 'Síntese e prioridades',
      camposEsperados: ['Objetivos'],
      respostas: [informado('Objetivos', foco)],
    },
    {
      id: 'História clínica',
      camposEsperados: ['Tratamentos'],
      respostas: [informado('Tratamentos', privado)],
    },
  ],
};

let servidor: ViteDevServer;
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
test.afterAll(async () => servidor?.close());

async function preparar(
  pagina: Page,
  caso: (typeof pacientes.itens)[number],
  perfil: 'profissional' | 'administrador' | 'familia',
) {
  const familiar = perfil === 'familia';
  const modo = familiar ? 'familiar' : 'tecnica';
  await pagina.addInitScript(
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
  const detalhe = `/api/pacientes/${caso.id}`;
  const consultas: string[] = [];
  await pagina.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    const caminho = url.pathname;
    if (!caminho.startsWith('/api/')) return rota.continue();
    consultas.push(caminho);
    const ok = (dados: unknown) => rota.fulfill({ json: envelope(dados) });
    const negar = () =>
      rota.fulfill({
        status: 403,
        json: {
          erro: { codigo: 'sem_permissao', mensagem: 'Acesso não permitido.' },
          request_id: id(99, 2),
        },
      });
    if (caminho === '/api/sessao' || caminho === '/api/familiar/sessao')
      return ok({
        ...sessaoAdministrador,
        usuario: {
          ...sessaoAdministrador.usuario,
          perfil,
          ...(perfil === 'profissional' ? { funcao: 'case_manager' } : {}),
        },
        capacidades: perfil === 'administrador' ? sessaoAdministrador.capacidades : [],
      });
    if (caminho === '/api/meus-casos')
      return ok({
        motivos_disponiveis: false,
        revisao_disponivel: false,
        casos:
          caso === outro
            ? []
            : [{ paciente_id: caso.id, paciente_nome: caso.nome, papel: 'titular' }],
      });
    if (caminho === '/api/pacientes' && caso === outro)
      return ok({ itens: [preenchido, novo], proximo_cursor: null });
    if (caminho === detalhe || caminho === `/api/familiar/pacientes/${caso.id}`)
      return caso === outro
        ? negar()
        : ok({
            id: caso.id,
            nome: caso.nome,
            nome_preferencia: caso.nome_preferencia,
            versao: caso.versao,
          });
    if (caminho === `${detalhe}/vinculo`)
      return caso === outro ? negar() : ok({ paciente_id: caso.id });
    if (caminho === `${detalhe}/anamnese`)
      return perfil === 'profissional' && caso !== outro
        ? ok(caso === novo ? null : anamnese)
        : negar();
    if (caminho === '/api/anamnese/historico/disponibilidade')
      return ok({
        disponivel: false,
        roteiro: ['Identificação e contexto :: Demanda', 'Síntese e prioridades :: Objetivos'],
      });
    if (caminho === `${detalhe}/documentos`) return ok({ documentos: [] });
    if (caminho === `${detalhe}/plano`) return ok({ itens: [], proximo_cursor: null });
    if (caminho === `${detalhe}/tarefas`) return ok([]);
    if (
      ['rede-cuidado', 'saude', 'contexto-cuidado'].some(
        (recurso) => caminho === `${detalhe}/${recurso}`,
      )
    )
      return ok(null);
    if (caminho === `${detalhe}/pendencias`)
      return ok({
        paciente_id: caso.id,
        estado: 'informacao_insuficiente',
        acordo: null,
        ultima_atualizacao_em: null,
        pendencias: [],
        perfil_escrita_acordo: false,
      });
    if (caminho === '/api/familiar/pacientes') return ok(pacientes);
    const resposta = responder(url.href);
    return resposta ? rota.fulfill({ json: resposta }) : rota.fulfill({ status: 404 });
  });
  await pagina.goto(`${origem}/#paciente/${caso.id}/${familiar ? 'anamnese' : 'visao'}`);
  return consultas;
}

async function capturar(pagina: Page, nome: string) {
  expect(await pagina.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await pagina.evaluate(() => document.documentElement.clientWidth),
  );
  await pagina.screenshot({ path: test.info().outputPath(`${nome}.png`), animations: 'disabled' });
}

for (const largura of [390, 1440]) {
  test.describe(`Visão do caso a ${largura} px`, () => {
    test.use({ viewport: { width: largura, height: 900 } });

    test('mostra o motivo e o foco gravados junto da identidade do caso', async ({ page }) => {
      await preparar(page, preenchido, 'profissional');
      await expect(page.locator('#ficha-title')).toHaveText(preenchido.nome);
      const visao = page.locator('.visao-caso');
      await expect(visao.getByText(motivo)).toBeInViewport();
      await expect(visao.getByText(foco)).toBeInViewport();
      await expect(visao.getByText(privado)).toHaveCount(0);
      await expect(visao.getByRole('link', { name: 'Ver em Anamnese' })).toBeVisible();
      await capturar(page, `visao-preenchido-${largura}`);
    });

    test('mostra por onde continuar um caso novo e retoma no mesmo passo', async ({ page }) => {
      await preparar(page, novo, 'profissional');
      await expect(page.locator('#ficha-title')).toHaveText(novo.nome);
      const continuar = page.getByRole('link', { name: 'Continuar cadastro' });
      await expect(continuar).toBeInViewport();
      await expect(
        page.getByText('A equipe ainda não registrou a história do cuidado.'),
      ).toBeVisible();
      await expect(page.getByText('Motivo do acompanhamento')).toHaveCount(0);
      await capturar(page, `visao-novo-${largura}`);
      await continuar.click();
      await expect(
        page.getByRole('heading', { name: 'Responsáveis e rede próxima', exact: true }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Sair e continuar depois' }).click();
      await expect(continuar).toHaveAttribute('href', /\/cadastro-guiado\/responsaveis$/);
    });

    test('mantém a ficha administrativa sem os trechos da Anamnese recusada', async ({ page }) => {
      await preparar(page, preenchido, 'administrador');
      await expect(page.locator('#ficha-title')).toHaveText(preenchido.nome);
      await expect(
        page.getByRole('heading', { name: 'Pendências e próxima revisão' }),
      ).toBeVisible();
      await expect(page.getByText(motivo)).toHaveCount(0);
      await expect(page.getByText(foco)).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Continuar cadastro' })).toHaveCount(0);
      await capturar(page, `visao-admin-${largura}`);
    });

    test('nega ficha de outro caso e mantém a Anamnese fora do portal da família', async ({
      context,
      page,
    }) => {
      const consultasOutro = await preparar(page, outro, 'profissional');
      await expect(
        page.getByText('Este caso não aparece na sua lista de casos.', { exact: false }),
      ).toBeVisible();
      await expect(page.getByText(motivo)).toHaveCount(0);
      expect(consultasOutro).not.toContain(`/api/pacientes/${outro.id}/anamnese`);

      const familiar = await context.newPage();
      const consultasFamilia = await preparar(familiar, preenchido, 'familia');
      await expect(familiar.getByText('Você não tem acesso a esta seção.')).toBeVisible();
      await expect(familiar.getByText(motivo)).toHaveCount(0);
      expect(consultasFamilia).not.toContain(`/api/pacientes/${preenchido.id}/anamnese`);
    });
  });
}
