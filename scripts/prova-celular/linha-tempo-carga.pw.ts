import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { type ViteDevServer, createServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.ts';
import { responder } from '../../web/fixtures/despachante.ts';
import { PACIENTE_IDS, sessaoAdministrador } from '../../web/fixtures/sessao.ts';

/* Defeito: a resposta de um filtro antigo, chegando depois de a pessoa trocar o filtro,
 * sobrescrevia a lista. Só um navegador real prova a ordem de chegada com o seletor
 * já no filtro novo. */
const caso = PACIENTE_IDS[0];
const caminho = `/api/pacientes/${caso}/linha-tempo`;
const momento = '2026-11-24T12:00:00Z';
let servidor: ViteDevServer | undefined;
let origem: string;

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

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

const registro = (n: number, fonte: string, area: string) => ({
  id: id(67, n),
  registro_id: id(68, n),
  fonte,
  subtipo: null,
  tipo_evento: 'registro',
  registrado_em: momento,
  aconteceu_em: null,
  autor_usuario_id: null,
  audiencia: 'equipe',
  versao: 1,
  objetivo_id: null,
  area,
  detalhe: {},
});

test('resposta atrasada do filtro Diário não sobrescreve o resultado de Documento', async ({
  page,
}) => {
  await page.addInitScript((sessao) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessao);
  }, sessaoAdministrador.session_id);
  let liberarDiario: () => void = () => {};
  const diarioLiberado = new Promise<void>((resolver) => {
    liberarDiario = resolver;
  });
  await page.route('**/*', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    if (url.pathname === caminho) {
      const fonte = url.searchParams.get('fontes');
      if (fonte === 'diario') await diarioLiberado;
      const area =
        fonte === 'diario'
          ? 'Resposta antiga de Diário'
          : fonte === 'documento'
            ? 'Resultado atual de Documento'
            : 'Sem filtro';
      return rota.fulfill({
        json: envelope({
          paciente_id: caso,
          papel: 'colaborador',
          itens: [registro(1, fonte ?? 'diario', area)],
          proximo_cursor: null,
        }),
      });
    }
    const json = responder(url.href);
    return json ? rota.fulfill({ json }) : rota.fulfill({ status: 404, json: {} });
  });

  await page.goto(`${origem}/#paciente/${caso}/linha-tempo`);
  const lista = page.getByRole('listitem');
  await expect(lista.getByText('Sem filtro')).toBeVisible();
  const filtro = page.getByRole('combobox', { name: /^Tipo de registro/ });
  const antiga = page.waitForRequest(
    (req) => new URL(req.url()).searchParams.get('fontes') === 'diario',
  );
  await filtro.click();
  await page.getByRole('option', { name: 'Diário', exact: true }).click();
  await antiga;
  await filtro.click();
  await page.getByRole('option', { name: 'Documento', exact: true }).click();
  await expect(lista.getByText('Resultado atual de Documento')).toBeVisible();

  liberarDiario();
  // Dá tempo de a resposta antiga chegar e, se o defeito existir, ser pintada.
  await page.waitForResponse((res) => new URL(res.url()).searchParams.get('fontes') === 'diario');
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  await expect(lista.getByText('Resultado atual de Documento')).toBeVisible();
  await expect(page.getByText('Resposta antiga de Diário')).toHaveCount(0);
  await expect(filtro).toHaveText('Documento');
});
