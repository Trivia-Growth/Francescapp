import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createServer, preview } from 'vite';
import {
  chaveEtapa,
  chaveFaixaTexto,
  chaveFaixaTitulo,
} from '../../packages/contracts/src/acolhimento.ts';
import type { ConfiguracaoSistema } from '../../packages/contracts/src/configuracao-sistema.ts';
import { envelope } from '../../web/fixtures/comum.ts';
import { responder } from '../../web/fixtures/despachante.ts';
import { sessaoAdministrador } from '../../web/fixtures/sessao.ts';
import { conferirAxe } from './axe.js';

const capturas = process.env.FFCM_CAPTURAS_ACOLHIMENTO;
const data = '2026-12-04T12:00:00.000Z';
const diretorioRetratos = 'docs/auditoria-visual-2026-12/evidencias-acolhimento/retratos-ficticios';
const retrato = (numero: number) => readFileSync(join(diretorioRetratos, `${numero}.webp`));
const texto = (chave: string, valor: string) => ({
  chave,
  valor,
  rotulo: chave,
  versao: 1,
  atualizado_em: data,
});

const material = [
  texto(chaveFaixaTitulo, 'Coordenação integral e humana do cuidado'),
  texto(
    chaveFaixaTexto,
    'Acompanhamos a jornada de cuidado junto com cada família. A equipe reúne as informações, combina encaminhamentos e acompanha os próximos passos com atenção e discrição.',
  ),
  ...[
    ['Escuta inicial', 'Conhecemos a família e suas necessidades.'],
    ['Planejamento', 'Combinamos objetivos e responsáveis.'],
    ['Implementação', 'Acompanhamos os primeiros encaminhamentos.'],
    ['Coordenação', 'Articulamos as pessoas envolvidas.'],
    ['Monitoramento', 'Revisamos os combinados ao longo do tempo.'],
  ].flatMap(([titulo, descricao], indice) => [
    texto(chaveEtapa(indice + 1, 'titulo'), titulo ?? ''),
    texto(chaveEtapa(indice + 1, 'texto'), descricao ?? ''),
  ]),
  ...[
    ['Dra. Clara N.', 'Case Manager'],
    ['Dra. Júlia M.', 'Psicóloga'],
    ['Dr. Gabriel R.', 'Psiquiatra'],
    ['Sofia L.', 'Assistente social'],
  ].map(([nome, funcao], indice) => ({
    ...texto(`ffcm.acolhimento.equipe.${4 - indice}`, ''),
    valor: [
      'autorizacao_externa_confirmada',
      nome,
      funcao,
      String(indice + 1),
      ...(retrato(indice + 1)
        .toString('base64')
        .match(/.{1,200}/g) ?? []),
    ],
  })),
  {
    ...texto('ffcm.regras.canais', 'Se precisar de ajuda, fale com a equipe pelo Diário.'),
    rotulo: 'Onde pedir ajuda',
  },
];

let origem: string;
let parar: (() => Promise<void>) | undefined;

test.beforeAll(async () => {
  if (capturas) {
    const servidor = await preview({
      root: resolve('web'),
      configFile: resolve('web/vite.config.ts'),
      preview: { host: '127.0.0.1', port: 0 },
    });
    parar = () => servidor.close();
    const url = servidor.resolvedUrls?.local[0];
    if (!url) throw new Error('Preview Vite sem URL local.');
    origem = new URL(url).origin;
  } else {
    const servidor = await createServer({
      root: resolve('web'),
      configFile: resolve('web/vite.config.ts'),
      server: { host: '127.0.0.1', port: 0 },
    });
    await servidor.listen();
    parar = () => servidor.close();
    const endereco = servidor.httpServer?.address();
    if (!endereco || typeof endereco === 'string') throw new Error('Vite sem porta local.');
    origem = `http://127.0.0.1:${endereco.port}`;
  }
});
test.afterAll(async () => {
  await parar?.();
});
test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

async function abrir(
  pagina: Page,
  perfil: 'administrador' | 'profissional',
  rechear: () => typeof material,
  destino = '#regras',
  configurar?: (pedido: import('@playwright/test').Request) => unknown,
  atraso = 0,
) {
  await pagina.addInitScript((sessao) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessao);
  }, sessaoAdministrador.session_id);
  await pagina.route('**/*', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.protocol === 'blob:') return rota.continue();
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    if (url.pathname === '/api/sessao')
      return rota.fulfill({
        json: envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil },
        }),
      });
    if (url.pathname === '/api/regras-atendimento') {
      expect(url.search).toBe('?acolhimento=1');
      if (atraso) await new Promise((resolver) => setTimeout(resolver, atraso));
      return rota.fulfill({
        json: envelope(rechear()),
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    if (url.pathname === '/api/admin/configuracao-sistema' && configurar)
      return rota.fulfill({ json: envelope(configurar(rota.request())) });
    const json = responder(rota.request().url());
    return json ? rota.fulfill({ json }) : rota.fulfill({ status: 404 });
  });
  await pagina.goto(`${origem}/${destino}`);
}

for (const largura of [390, 1440]) {
  test(`faixa, etapas e equipe publicadas a ${largura}px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 900 });
    let conteudo = material;
    await abrir(page, 'profissional', () => conteudo);
    const galeria = page.getByRole('region', { name: 'Equipe multidisciplinar' });
    const etapas = page.getByRole('region', { name: 'Etapas do Case Management' });
    await expect(etapas.locator('li')).toHaveCount(5);
    await expect(galeria.locator('h4')).toHaveText([
      'Dra. Clara N.',
      'Dra. Júlia M.',
      'Dr. Gabriel R.',
      'Sofia L.',
    ]);
    await expect(page.getByText('Acolhimento a preencher.')).toHaveCount(0);
    await galeria.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        galeria
          .locator('img')
          .evaluateAll(
            (imagens) =>
              imagens.filter((imagem) => (imagem as HTMLImageElement).naturalWidth > 0).length,
          ),
      )
      .toBe(4);
    const medidas = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        largura: document.documentElement.scrollWidth,
        fonte: document.fonts.check('600 30px "Cormorant Garamond"'),
      };
    });
    expect(medidas).toEqual({ largura, fonte: true });
    await conferirAxe(page, 'Acolhimento institucional', '#regras-conteudo');
    if (capturas) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: join(capturas, `build-${largura}.png`), fullPage: true });
    }
    conteudo = material.filter((item) => item.chave !== 'ffcm.acolhimento.equipe.4');
    await page.getByRole('button', { name: 'Recarregar' }).click();
    await expect(galeria.locator('li')).toHaveCount(3);
    await expect(galeria.getByText('Dra. Clara N.')).toHaveCount(0);
    await page.getByRole('button', { name: 'Ir para regras e canais de ajuda' }).click();
    await expect(page.locator('#regras-conteudo :focus')).toContainText('Onde pedir ajuda');
  });
}

test('configuração exige autorização para publicar e retira a versão confirmada', async ({
  page,
}) => {
  let item: ConfiguracaoSistema = {
    ...texto('ffcm.acolhimento.equipe.1', ''),
    valor: ['retirado'],
    tipo: 'lista',
    rotulo: 'Acolhimento · integrante 1',
    descricao: null,
    exposicao: 'publica',
    opcoes: null,
    atualizado_por_usuario_id: null,
  };
  const comandos: unknown[] = [];
  await abrir(
    page,
    'administrador',
    () => [],
    '#administracao/configuracao',
    (pedido) => {
      if (pedido.method() === 'GET') return [item];
      const comando = pedido.postDataJSON();
      comandos.push(comando);
      expect(comando.versao_esperada).toBe(item.versao);
      item = {
        ...item,
        valor: comando.valor,
        versao: item.versao + 1,
        atualizado_por_usuario_id: sessaoAdministrador.usuario.id,
      };
      return item;
    },
  );
  await expect(page.getByText('A preencher', { exact: true })).toBeVisible();
  await page.getByLabel('Nome de apresentação').fill('Dra. Clara N.');
  await page.getByLabel('Função', { exact: true }).fill('Case Manager');
  await page.getByLabel('Ordem na galeria').selectOption('2');
  await page
    .getByLabel('Foto institucional')
    .setInputFiles({ name: 'clara.webp', mimeType: 'image/webp', buffer: retrato(1) });
  await expect(page.locator('img.portal-familia-foto')).toBeVisible();
  await page.getByRole('button', { name: 'Publicar integrante' }).click();
  await expect(
    page.getByText('Preencha nome, função e foto. Confirme a autorização antes de publicar.'),
  ).toBeVisible();
  expect(comandos).toHaveLength(0);
  await page.getByRole('checkbox', { name: /Confirmo que obtive fora/ }).check();
  await page.getByRole('button', { name: 'Publicar integrante' }).click();
  await expect(page.getByRole('button', { name: 'Retirar da galeria' })).toBeVisible();
  expect(item.valor).toEqual(
    expect.arrayContaining([
      'autorizacao_externa_confirmada',
      'Dra. Clara N.',
      'Case Manager',
      '2',
    ]),
  );
  await page.getByRole('button', { name: 'Retirar da galeria' }).click();
  await expect(page.getByText('A preencher', { exact: true })).toBeVisible();
  expect(item.valor).toEqual(['retirado']);
});

test('descarta a resposta atrasada em segundo plano e relê ao voltar', async ({ page }) => {
  let materialVigente = material;
  let consultas = 0;
  await abrir(
    page,
    'profissional',
    () => {
      consultas++;
      return materialVigente;
    },
    '#regras',
    undefined,
    1_200,
  );
  await expect(
    page.getByRole('heading', { name: 'Como funciona e onde pedir ajuda' }),
  ).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => consultas).toBe(1);
  await expect(page.getByRole('region', { name: 'Equipe multidisciplinar' })).toHaveCount(0);
  materialVigente = material.filter((item) => !Array.isArray(item.valor));
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('heading', { name: 'Onde pedir ajuda' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Equipe multidisciplinar' })).toHaveCount(0);
});
