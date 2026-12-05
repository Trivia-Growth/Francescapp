import { chromium, expect } from '@playwright/test';

const porta = Number(process.env.FFCM_SERVIDOR_LOCAL_PORTA ?? 55427);
if (!Number.isInteger(porta) || porta < 1024 || porta > 65535)
  throw new Error('Porta inválida para a prova local de Agenda.');
const origem = `http://localhost:${porta}`;
const navegador = await chromium.launch();
try {
  const pagina = await navegador.newPage({ serviceWorkers: 'block' });
  const pedidosAgenda = [];
  await pagina.route('**/*', (rota) => {
    const { origin, pathname } = new URL(rota.request().url());
    if (origin !== origem) return rota.abort('blockedbyclient');
    if (pathname.startsWith('/api/agenda/')) pedidosAgenda.push(pathname);
    return rota.continue();
  });
  await pagina.goto(origem);
  const formulario = pagina.locator('#login-form');
  await pagina.getByText('Acesso técnico excepcional', { exact: true }).click();
  await formulario.getByLabel('E-mail', { exact: true }).fill('tecnica-lote7@example.test');
  const senha = formulario.getByLabel('Senha', { exact: true });
  const entrar = formulario.getByRole('button', { name: 'Entrar', exact: true });
  const autenticacao = () =>
    pagina.waitForResponse((resposta) => resposta.url() === `${origem}/api/auth/tecnica`);

  await senha.fill('senha-ficticia-incorreta!');
  const recusa = autenticacao();
  await entrar.click();
  expect((await recusa).status()).toBe(401);
  await expect(pagina.locator('#login-feedback')).not.toBeEmpty();

  await formulario.getByLabel('E-mail', { exact: true }).fill('tecnica-lote7@example.test');
  await senha.fill('senha-ficticia-lote-7!');
  const aceite = autenticacao();
  await entrar.click();
  expect((await aceite).status()).toBe(200);
  await expect(
    pagina.getByRole('heading', { name: 'Seu dia', exact: true, level: 1 }),
  ).toBeVisible();
  await pagina.waitForLoadState('networkidle');
  expect(pedidosAgenda).toEqual([]);
  console.log(
    'Entrada técnica local: senha inválida 401, senha válida 200, Seu dia e zero pedidos de Agenda.',
  );
} finally {
  await navegador.close();
}
