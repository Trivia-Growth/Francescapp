/**
 * Prova de navegador do defeito do histórico da Anamnese: a rota
 * `/api/pacientes/:paciente_id/anamnese/historico` saía com o marcador literal e "Consultar
 * histórico" nunca carregava. Aqui o cliente real monta a URL, o Chromium a envia, e o dublê
 * de rede só responde no caminho com o UUID — qualquer caminho com `:` recebe 404.
 *
 * Nada sai de 127.0.0.1; dados fictícios. Não substitui testes de autorização.
 */
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { type ViteDevServer, createServer } from 'vite';

const paciente = '70000000-0000-4000-8000-000000000001';
const usuario = '70000000-0000-4000-8000-000000000009';
const sessao = {
  session_id: '20000000-0000-4000-8000-000000000001',
  usuario: { id: usuario, perfil: 'administrador', ativo: true, versao: 1 },
  capacidades: [],
};
const envelope = (dados: unknown) => ({ dados, request_id: usuario });
const secoes = (valor: string) => [
  {
    id: 'saude',
    camposEsperados: ['alergia'],
    respostas: [
      { campo: 'alergia', estado: 'informado', valor, fonte: 'familia', data: '2026-11-01' },
    ],
  },
];

let servidor: ViteDevServer | undefined;
let origem: string;

test.beforeAll(async () => {
  servidor = await createServer({
    root: resolve('.'),
    configFile: resolve('web/vite.config.ts'),
    publicDir: resolve('web/public'),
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

test('Consultar histórico carrega a versão anterior pela URL com o UUID', async ({ page }) => {
  const pedidos: string[] = [];
  await page.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.hostname !== '127.0.0.1') return rota.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    pedidos.push(url.pathname);
    const json = (status: number, corpo: unknown) =>
      rota.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) });
    if (url.pathname === '/api/sessao') return json(200, envelope(sessao));
    if (url.pathname === `/api/pacientes/${paciente}/anamnese`)
      return json(200, envelope({ versao: 2, secoes: secoes('Atual fictícia') }));
    if (url.pathname === `/api/pacientes/${paciente}/anamnese/historico`)
      return json(200, envelope({ versao: 1, secoes: secoes('Anterior fictícia') }));
    return json(404, { erro: { codigo: 'nao_encontrado' }, request_id: usuario });
  });
  await page.goto(`${origem}/scripts/prova-celular/anamnese-historico.html`);
  await page.getByRole('button', { name: 'Consultar histórico' }).click();
  await expect(page.getByText('Versão 1', { exact: true })).toBeVisible();
  const historico = page.locator('[data-historico]');
  await expect(historico.getByRole('term')).toHaveText('alergia');
  await expect(historico.getByRole('definition')).toHaveText('Anterior fictícia');
  await expect(
    page.getByRole('region', { name: 'Respostas salvas' }).getByText('Atual fictícia'),
  ).toBeVisible();
  expect(pedidos.filter((p) => p.includes(':'))).toEqual([]);
  expect(pedidos).toContain(`/api/pacientes/${paciente}/anamnese/historico`);
});
