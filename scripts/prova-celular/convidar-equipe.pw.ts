/**
 * "Convidar alguém da equipe" em navegador real (fatia 7 do plano visual). jsdom não move
 * foco de verdade nem calcula a árvore de acessibilidade; aqui o motor é o Chromium.
 *
 * Prova: (1) envio inválido foca o primeiro campo na ordem do documento; (2) o erro é
 * anunciado UMA vez — descrição do campo focado, nenhuma região viva repete a frase;
 * (3) o payload é o do contrato; (4) axe sem violação, no estado inicial e no de erro.
 * O dublê de API só registra o que seria enviado: não autoriza nada e não substitui as
 * provas de servidor e de banco da concessão. Dados fictícios, nada sai para a rede.
 */
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { conferirAxe } from './axe.ts';

/* O servidor é o Vite COM a configuração da aplicação (`web/vite.config.ts`: React e
   Tailwind), como na galeria de primitivas. `prova-celular-vite.config.mjs` não compila as
   utilitárias do Tailwind: nele esta bancada saía sem estilo e as capturas eram inúteis
   (achado de 27/11/2026). */
let servidor: ViteDevServer | undefined;
let origem: string;

test.beforeAll(async () => {
  servidor = await createServer({
    root: resolve('.'),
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

const PAGINA = '/scripts/prova-celular/convidar-equipe.html';

/** Falha se a folha de estilo não carregou: sem ela a captura e o axe de contraste mentem.
 *  O botão do Sistema usa raio de 8 px e preserva o alvo de toque; o principal usa o oliva de ação. */
async function folhaCarregou(page: Page, botao: string, principal = true) {
  const alvo = page.getByRole('button', { name: botao });
  if (principal) await expect(alvo).toHaveCSS('background-color', 'rgb(80, 103, 78)');
  await expect(alvo).toHaveCSS('border-top-left-radius', '8px');
  const toque = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  expect(await alvo.evaluate((no) => no.getBoundingClientRect().height)).toBeGreaterThanOrEqual(
    toque ? 44 : 38,
  );
}

const VIEWPORTS = [
  { nome: '390x844', width: 390, height: 844 },
  { nome: '1440x900', width: 1440, height: 900 },
] as const;

test.beforeEach(async ({ context }) => {
  await context.route('**/*', (rota) => {
    const destino = new URL(rota.request().url());
    const local = destino.hostname === '127.0.0.1' || destino.hostname === 'localhost';
    return local ? rota.continue() : rota.abort('blockedbyclient');
  });
});

for (const viewport of VIEWPORTS) {
  test.describe(`convidar alguém (${viewport.nome})`, () => {
    test.use({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: viewport.width === 390,
    });

    test('envio inválido foca o primeiro campo e o erro é anunciado uma vez', async ({ page }) => {
      await page.goto(`${origem}${PAGINA}`);
      await expect(page.getByText('Tudo conferido')).toBeVisible();
      await folhaCarregou(page, 'Enviar convite');
      await conferirAxe(page, `convidar-equipe — inicial ${viewport.nome}`);

      // Observa toda região viva: se a frase do erro entrar em alguma, o leitor a diria
      // duas vezes (uma ali, outra no foco).
      await page.evaluate(() => {
        const w = window as unknown as { __vivas: string[] };
        w.__vivas = [];
        new MutationObserver(() => {
          for (const r of document.querySelectorAll('[aria-live], [role="alert"], [role="status"]'))
            if (r.textContent) w.__vivas.push(r.textContent);
        }).observe(document.body, { subtree: true, childList: true, characterData: true });
      });

      await page.getByRole('button', { name: 'Enviar convite' }).click();

      // M1b: o Nome é o primeiro campo; o foco vai a ele e o e-mail também fica marcado.
      const nome = page.getByRole('textbox', { name: /^Nome/ });
      await expect(nome).toBeFocused();
      if (viewport.width === 390) {
        expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
        await expect(nome).toHaveCSS('font-size', '16px');
        expect((await nome.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
        await page.keyboard.press('Tab');
        await nome.focus();
        await expect(nome).toHaveCSS('outline-style', 'solid');
      }
      await expect(nome).toHaveAttribute('aria-invalid', 'true');
      await expect(nome).toHaveAccessibleDescription(/nome da pessoa/);
      await expect(nome).toHaveAttribute('placeholder', /\S/);
      // Com o nome preenchido, o primeiro inválido passa a ser o e-mail.
      await nome.fill('Pessoa Fictícia [TESTE]');
      await page.getByRole('button', { name: 'Enviar convite' }).click();
      const email = page.getByRole('textbox', { name: /E-mail/ });
      await expect(email).toBeFocused();
      await expect(email).toHaveAttribute('aria-invalid', 'true');
      await expect(email).toHaveAccessibleDescription(/e-mail válido/);
      await expect(
        page.getByRole('textbox', { name: /Por que esta pessoa precisa de acesso/ }),
      ).toHaveAttribute('aria-invalid', 'true');
      const frase = (await page.locator('#equipe-email-erro').textContent()) ?? '';
      expect(frase).not.toBe('');
      await expect(page.getByText(frase)).toHaveCount(1);
      const vivas = await page.evaluate(() => (window as unknown as { __vivas: string[] }).__vivas);
      expect(vivas.some((texto) => texto.includes(frase))).toBe(false);
      expect(
        await page.evaluate(() => (window as unknown as { __enviados: unknown[] }).__enviados),
      ).toEqual([]);

      // Segundo envio inválido com o foco JÁ no campo (Enter dentro dele): o foco sai e
      // volta, senão o erro ficaria mudo para o leitor.
      await page.evaluate(() => {
        const w = window as unknown as { __focos: number };
        w.__focos = 0;
        document.getElementById('equipe-email')?.addEventListener('focus', () => w.__focos++);
      });
      await email.press('Enter');
      await expect(email).toBeFocused();
      expect(await page.evaluate(() => (window as unknown as { __focos: number }).__focos)).toBe(1);
      await conferirAxe(page, `convidar-equipe — com erros ${viewport.nome}`);
    });

    test('payload igual ao contrato, e o formulário limpa depois do envio', async ({ page }) => {
      await page.goto(`${origem}${PAGINA}`);
      await expect(page.getByText('Tudo conferido')).toBeVisible();
      await page.getByRole('textbox', { name: /^Nome/ }).fill('  Pessoa   Fictícia [TESTE] ');
      await page.getByRole('textbox', { name: /E-mail/ }).fill('  pessoa.ficticia@example.test ');
      await page
        .getByRole('textbox', { name: /Por que esta pessoa precisa de acesso/ })
        .fill('Plantão de sábado');
      await page.getByRole('button', { name: 'Enviar convite' }).click();
      await expect(page.getByText(/Convite pendente/)).toBeVisible();
      expect(
        await page.evaluate(() => (window as unknown as { __enviados: unknown[] }).__enviados),
      ).toEqual([
        {
          nome: 'Pessoa Fictícia [TESTE]',
          email: 'pessoa.ficticia@example.test',
          perfil: 'profissional',
          metodo: 'google_workspace',
          motivo: 'Plantão de sábado',
        },
      ]);
      await expect(page.getByRole('textbox', { name: /E-mail/ })).toHaveValue('');
      await expect(page.getByRole('textbox', { name: /^Nome/ })).toHaveValue('');
    });
  });
}

/** A Equipe (com a tabela da fatia 5) leva à página de convite por um link, com a folha carregada. */
for (const viewport of VIEWPORTS) {
  test(`Equipe mostra a tabela e o link para convidar (${viewport.nome})`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto(`${origem}${PAGINA}?tela=equipe`);
    const link = page.getByRole('link', { name: 'Convidar alguém' });
    await expect(link).toHaveAttribute('href', '#administracao/convidar-equipe');
    await expect(link).toHaveCSS('border-top-left-radius', '8px');
    await expect(link).toHaveCSS('background-color', 'rgb(80, 103, 78)');
    if (viewport.width >= 720) {
      await expect(page.getByRole('table')).toBeVisible();
      await expect(page.getByRole('columnheader', { name: 'Pessoa' })).toBeVisible();
    } else {
      await expect(page.getByRole('table')).toBeHidden();
    }
    await expect(
      page.getByText('equipe.ficticia@example.test').locator('visible=true'),
    ).toHaveCount(1);
    await conferirAxe(page, `convidar-equipe — Equipe ${viewport.nome}`);
  });
}

/** Capturas para o PR (só com `CAPTURAS=<pasta>`), tiradas com a folha COMPROVADA. */
test('capturas com a folha carregada', async ({ page }) => {
  const pasta = process.env.CAPTURAS;
  test.skip(!pasta, 'Sem CAPTURAS, não há o que gravar.');
  const lado = process.env.LADO ?? 'depois';
  for (const tela of (process.env.TELAS ?? 'convidar,equipe').split(','))
    for (const largura of [390, 1440]) {
      await page.setViewportSize({ width: largura, height: 900 });
      await page.goto(`${origem}${PAGINA}?tela=${tela}`);
      await page
        .getByText(tela === 'equipe' ? /pessoas com acesso/ : 'Tudo conferido')
        .first()
        .waitFor();
      await folhaCarregou(
        page,
        tela === 'equipe' ? 'Atualizar lista' : 'Enviar convite',
        tela !== 'equipe',
      );
      await page.screenshot({ path: `${pasta}/${lado}-${tela}-${largura}.png`, fullPage: true });
    }
});
