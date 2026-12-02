import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { responder } from '../../web/fixtures/despachante.ts';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.ts';

/* V5: a CSP real exercitada em telas montadas, sobre o build de produção (`build:web`), com a
 * diretiva do arquivo: `style-src 'self'` fechado e `require-trusted-types-for 'script'`.
 *
 * 1. Trusted Types está em vigor: `innerHTML` com texto cru lança `TypeError` na página.
 * 2. Nenhuma tela viola a CSP: a varredura passa pelo acesso, por Início, Carteira, Regras,
 *    todas as seções da ficha e todas as áreas da Administração, e exige zero `securitypolicyviolation` e zero erro de página.
 *    Até 01/12/2026, o Zod sondava `new Function("")` a cada `z.object()` e gerava a violação
 *    "This document requires 'TrustedScript' assignment" (ver `web/zod-configurado.ts`).
 * 3. A validação dos contratos continua: Casos recusa a resposta inválida e permite tentar de novo. */

const servidor = await preview({ root: 'web', preview: { host: '127.0.0.1', port: 0 } });
try {
  const endereco = servidor.httpServer.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const origem = `http://127.0.0.1:${endereco.port}`;
  const navegador = await chromium.launch();
  const violacoes = [];
  const erros = [];
  let pacienteInvalido = false;

  async function abrir(modo) {
    const contexto = await navegador.newContext({ serviceWorkers: 'block' });
    const pagina = await contexto.newPage();
    pagina.on('pageerror', (erro) => erros.push(`${pagina.url()} ${erro.message}`));
    await pagina.exposeFunction('registrarViolacao', (v) => violacoes.push(v));
    await pagina.addInitScript(
      ({ sessao, modo }) => {
        // `about:blank`, usado entre as telas, não tem `sessionStorage`.
        if (location.protocol === 'about:') return;
        if (modo) {
          sessionStorage.setItem('modo-acesso', modo);
          sessionStorage.setItem(
            modo === 'tecnica' ? 'fluxo-tecnico' : `fluxo-${modo}`,
            'AAAAAAAAAAAAAAAAAAAAAA',
          );
          sessionStorage.setItem(`sessao-${modo}`, sessao);
        }
        document.addEventListener('securitypolicyviolation', (evento) => {
          window.registrarViolacao({
            pagina: location.pathname + location.hash,
            diretiva: evento.effectiveDirective,
            amostra: evento.sample,
            fonte: evento.sourceFile,
          });
        });
      },
      { sessao: sessaoAdministrador.session_id, modo },
    );
    await pagina.route('**/*', async (rota) => {
      const url = new URL(rota.request().url());
      if (url.origin !== origem) return rota.abort();
      if (!url.pathname.startsWith('/api/')) return rota.continue();
      if (url.pathname === '/api/auth/interno')
        return rota.fulfill({ status: 401, json: { codigo: 'nao_autenticado' } });
      const fixture = responder(url.href);
      if (!fixture) return rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
      if (pacienteInvalido && url.pathname === '/api/pacientes') {
        return rota.fulfill({
          json: { ...fixture, dados: { itens: 'lista inválida', proximo_cursor: null } },
        });
      }
      return rota.fulfill({ json: fixture });
    });
    return { contexto, pagina };
  }

  async function visitar(pagina, caminho) {
    await pagina.goto('about:blank');
    await pagina.goto(`${origem}${caminho}`);
    await pagina.waitForLoadState('networkidle');
  }

  try {
    // Acesso, sem sessão: a CSP do arquivo e Trusted Types em vigor.
    const acesso = await abrir(null);
    await visitar(acesso.pagina, '/');
    const csp = await acesso.pagina
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute('content');
    assert.match(csp, /require-trusted-types-for 'script'/);
    assert.match(csp, /style-src 'self';/);
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
    /* O código que o Playwright injeta pelo protocolo de depuração escapa da checagem de
       `eval`/`Function`, mas não dos destinos de DOM: `innerHTML` com texto cru precisa ser
       recusado, o que só acontece com Trusted Types em vigor. */
    const bloqueio = await acesso.pagina.evaluate(() => {
      try {
        document.createElement('div').innerHTML = '<b>sem política</b>';
        return 'aceitou';
      } catch (erro) {
        return `${erro.name}: ${erro.message}`;
      }
    });
    assert.match(bloqueio, /^TypeError: .*TrustedHTML/, bloqueio);
    // A sonda acima provoca uma violação de propósito (amostra "sem política"); ela não conta.
    const interno = acesso.pagina.locator('#acesso-interno');
    await interno.locator('summary').first().click();
    await interno.getByLabel('E-mail', { exact: true }).fill('equipe@example.test');
    await interno.getByLabel('Senha', { exact: true }).fill('senha-ficticia');
    await interno.getByRole('button', { name: 'Entrar com e-mail e senha' }).click();
    await interno.locator('#interno-feedback').filter({ hasText: /\S/ }).waitFor();
    await acesso.contexto.close();

    // A gaveta exercita o bloqueio de rolagem sob a CSP real ao montar o fundo.
    const movel = await abrir('tecnica');
    await movel.pagina.setViewportSize({ width: 390, height: 844 });
    await visitar(movel.pagina, '/#carteira');
    const menu = movel.pagina.getByRole('button', { name: 'Mais', exact: true });
    await menu.press('Enter');
    await movel.pagina.waitForFunction(() => document.activeElement?.id === 'close-sidebar');
    assert.equal(
      await movel.pagina.evaluate(() => getComputedStyle(document.body).overflow),
      'hidden',
    );
    await movel.pagina.keyboard.press('Shift+Tab');
    assert.ok(
      await movel.pagina.evaluate(() =>
        document.getElementById('patients-sidebar')?.contains(document.activeElement),
      ),
    );
    await movel.pagina.keyboard.press('Escape');
    await movel.pagina.waitForFunction(() => document.activeElement?.id === 'toggle-sidebar');
    await movel.pagina.waitForFunction(() => getComputedStyle(document.body).overflow !== 'hidden');
    await menu.click();
    await movel.pagina.locator('#sidebar-backdrop').click({ position: { x: 12, y: 90 } });
    await movel.pagina.waitForFunction(() => document.activeElement?.id === 'toggle-sidebar');
    await movel.contexto.close();

    // Área de trabalho: Início, Carteira, Regras, cada seção da ficha e cada área.
    const trabalho = await abrir('tecnica');
    const { pagina } = trabalho;
    const casos = pagina.getByRole('region', { name: 'Casos', exact: true });
    const pessoa = casos
      .getByRole('button', { name: /^Abrir ficha de / })
      .filter({ hasText: pacientes.itens[0].nome });
    await visitar(pagina, '/#carteira');
    await pessoa.waitFor();
    await visitar(pagina, `/#paciente/${pacientes.itens[0].id}/visao`);
    const secoes = await pagina
      .locator('[id^="ficha-aba-"]')
      .evaluateAll((nos) => nos.map((no) => no.id.replace('ficha-aba-', '')));
    await visitar(pagina, '/#administracao/configuracao');
    const areas = await pagina
      .locator('#administracao-abas a')
      .evaluateAll((nos) => nos.map((no) => no.hash));
    assert.ok(secoes.length > 10 && areas.length > 10, JSON.stringify({ secoes, areas }));
    for (const caminho of [
      '/#home',
      '/#regras',
      ...secoes.map((secao) => `/#paciente/${pacientes.itens[0].id}/${secao}`),
      ...areas.map((area) => `/${area}`),
    ])
      await visitar(pagina, caminho);

    // A validação dos contratos segue de pé no modo sem `eval`.
    pacienteInvalido = true;
    await visitar(pagina, '/#carteira');
    const erroDeCasos = casos
      .getByRole('alert')
      .filter({ hasText: 'Não foi possível consultar os casos.' });
    await erroDeCasos.waitFor();
    assert.equal(await pagina.getByText(pacientes.itens[0].nome, { exact: true }).count(), 0);
    pacienteInvalido = false;
    await casos.getByRole('button', { name: 'Tentar novamente', exact: true }).click();
    await pessoa.waitFor();
    await erroDeCasos.waitFor({ state: 'hidden' });
    await pagina.waitForLoadState('networkidle');
    await trabalho.contexto.close();

    const daSonda = (v) => v.amostra.includes('sem política');
    assert.equal(violacoes.filter(daSonda).length, 1, 'a sonda de Trusted Types foi registrada');
    assert.deepEqual(
      violacoes.filter((v) => !daSonda(v)),
      [],
      'nenhuma violação de CSP nas telas montadas',
    );
    assert.deepEqual(erros, [], 'nenhum erro de página');
    process.stdout.write(
      `CSP de produção: Trusted Types em vigor, ${secoes.length} seções da ficha e ${areas.length} áreas sem violação, carteira inválida recusada e recuperada após nova tentativa.\n`,
    );
  } finally {
    await navegador.close();
  }
} finally {
  await servidor.close();
}
