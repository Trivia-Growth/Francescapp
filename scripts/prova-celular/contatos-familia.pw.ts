/* 2C-2 (jornada #59) no Chromium, em tela de celular: a família acrescenta e corrige o próprio
 * contato pelo cartão do Portal, um passo de cada vez, com o exemplo esmaecido, o aviso de que a
 * equipe será avisada, foco no passo seguinte e o mesmo comando na nova tentativa depois de uma
 * falha. API simulada pela fixture do Portal; dados fictícios ([TESTE]). A prova com a Edge e o
 * banco reais é `scripts/e2e-conectado/contatos-familia.mjs`. */
import { expect, test } from '@playwright/test';
import { instalarPortal, pessoas, vinculos } from './portal-familia-fixture-ui.mjs';

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

const [gabriel] = pessoas;
const rota = `${vinculos}/${gabriel.id}/contatos-familia`;

test('a família acrescenta e corrige o próprio telefone, passo a passo e pelo teclado', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado } = await instalarPortal(page.context(), baseURL, { contatosFamilia: [] });
  await page.goto('/web/index.html');
  // O título do cartão muda na conferência; o cartão é localizado pelo id do título.
  const cartao = page.locator('section', {
    has: page.locator(`#contatos-familia-${gabriel.id}-titulo`),
  });
  await expect(cartao.getByRole('heading', { name: 'Seus contatos para a equipe' })).toBeVisible();
  await expect(cartao.getByText('Você ainda não deixou um contato para a equipe.')).toBeVisible();

  await cartao.getByRole('button', { name: 'Acrescentar telefone' }).click();
  const campo = cartao.getByRole('textbox', { name: 'Telefone' });
  await expect(campo).toBeFocused();
  await expect(campo).toHaveAttribute('placeholder', 'Ex.: (11) 91234-5678');
  await expect(cartao.getByText(/A equipe responsável será avisada da mudança/)).toBeVisible();
  await campo.fill('sem número');
  await page.keyboard.press('Enter');
  await expect(cartao.getByText(/Confira o contato: use um e-mail válido/)).toBeVisible();
  expect(estado.contatosPosts).toHaveLength(0);

  await campo.fill('(11) 91234-5678');
  await page.keyboard.press('Enter');
  const conferir = page.getByRole('heading', { name: 'Confira antes de salvar' });
  await expect(conferir).toBeFocused();
  await expect(cartao.getByText('Telefone novo')).toBeVisible();
  await expect(cartao.getByText(/recebe um aviso e pode conferir a mudança/)).toBeVisible();

  // Falha passageira: a mensagem aparece e a nova tentativa repete o mesmo comando.
  estado.contatosFalha = 'servico_indisponivel';
  await cartao.getByRole('button', { name: 'Confirmar' }).click();
  await expect(cartao.getByRole('status')).toHaveText(
    'Não foi possível salvar agora. Você pode tentar de novo em instantes.',
  );
  await cartao.getByRole('button', { name: 'Confirmar' }).click();
  await expect(cartao.getByRole('status')).toHaveText(
    'Pronto. Seu contato foi salvo e a equipe foi avisada.',
  );
  expect(estado.contatosPosts).toHaveLength(2);
  const [primeira, segunda] = estado.contatosPosts;
  expect(segunda).toEqual(primeira);
  expect(primeira).toMatchObject({
    acao: 'incluir',
    contato: { tipo: 'telefone', valor: '(11) 91234-5678' },
  });
  await expect(cartao.getByText('(11) 91234-5678')).toBeVisible();
  await expect(cartao.getByText(/Atualizado por você em/)).toBeVisible();

  // Corrigir: igual ao atual é recusado na tela; depois, antes e depois na conferência.
  await cartao.getByRole('button', { name: 'Corrigir' }).click();
  await expect(campo).toBeFocused();
  await expect(campo).toHaveValue('(11) 91234-5678');
  await page.keyboard.press('Enter');
  await expect(cartao.getByText('O contato é igual ao atual.')).toBeVisible();
  await campo.fill('(11) 99876-5432');
  await page.keyboard.press('Enter');
  await expect(conferir).toBeFocused();
  await expect(cartao.getByText('Antes', { exact: true })).toBeVisible();
  await expect(cartao.getByText('Depois', { exact: true })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(cartao.getByRole('button', { name: 'Confirmar' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cartao.getByRole('status')).toHaveText(
    'Pronto. Seu contato foi salvo e a equipe foi avisada.',
  );
  await expect(cartao.getByText('(11) 99876-5432')).toBeVisible();
  await expect(cartao.getByText('(11) 91234-5678')).toHaveCount(0);
  expect(estado.contatosPosts[2]).toMatchObject({
    acao: 'corrigir',
    contato_id: estado.contatosFamilia[0].id,
    versao_esperada: 1,
    contato: { tipo: 'telefone', valor: '(11) 99876-5432' },
  });
  // Só a rota da família foi usada para os contatos; nada da equipe.
  const caminhos = estado.pedidos
    .map(({ pathname }: { pathname: string }) => pathname)
    .filter((caminho: string) => caminho.includes('contatos-familia'));
  expect(new Set(caminhos)).toEqual(new Set([rota]));
});

test('com a função desligada (404), o cartão não aparece', async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado } = await instalarPortal(page.context(), baseURL);
  await page.goto('/web/index.html');
  await expect(page.locator('#ficha-title')).toHaveText(gabriel.nome);
  await expect.poll(() => estado.pedidos.some(({ pathname }) => pathname === rota)).toBe(true);
  await expect(page.getByRole('region', { name: 'Seus contatos para a equipe' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Acrescentar telefone' })).toHaveCount(0);
});
