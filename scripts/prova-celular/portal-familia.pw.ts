import { expect, test } from '@playwright/test';
import {
  avisosDe,
  corte,
  corteNovo,
  cursorOpaco,
  documento,
  instalarPortal,
  pessoas,
  portalDe,
  relato,
  secaoDe,
  sessoes,
  tituloObjetivo,
  vinculos,
} from './portal-familia-fixture-ui.mjs';

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

const [gabriel, marina] = pessoas;
const portalGabriel = portalDe(gabriel.id);
const planoGabriel = secaoDe(gabriel.id, 'plano');
const diarioGabriel = secaoDe(gabriel.id, 'diario');
const documentosGabriel = secaoDe(gabriel.id, 'documentos');
const dados = `#paciente/${gabriel.id}/dados`;

test('zero vínculos orienta e vários exigem uma escolha antes de qualquer GET por caso', async ({
  page,
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const vazio = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
  });
  try {
    const { estado } = await instalarPortal(vazio, baseURL, { pessoas: [] });
    const paginaVazia = await vazio.newPage();
    await paginaVazia.goto(`${baseURL}/web/index.html`);
    await expect(paginaVazia.getByRole('heading', { name: 'Meu acompanhamento' })).toBeVisible();
    await expect(paginaVazia.getByText(/fale com a equipe pelo canal que já usa/)).toBeVisible();
    await expect(paginaVazia.getByRole('button', { name: 'Atualizar lista' })).toBeVisible();
    await expect(paginaVazia.getByText('0 casos nesta página.')).toHaveCount(0);
    expect(estado.pedidos.map(({ pathname }) => pathname)).toEqual([sessoes.familiar, vinculos]);
  } finally {
    await vazio.close();
  }

  const { estado } = await instalarPortal(page.context(), baseURL, { pessoas, modo: 'interno' });
  await page.goto('/web/index.html');
  await expect(page.getByText(/Escolha quem você acompanha/)).toBeVisible();
  expect(estado.pedidos.map(({ pathname }) => pathname)).toEqual([sessoes.interno, vinculos]);
  await page.getByText(marina.nome, { exact: true }).click();
  await expect(page.locator('#ficha-title')).toHaveText(marina.nome);
  await expect(
    page.getByText('Quando a equipe compartilhar uma novidade, ela aparece aqui.'),
  ).toBeVisible();
  await expect(
    page.getByText('Os objetivos do cuidado aparecem aqui quando a equipe os compartilhar.'),
  ).toBeVisible();
  expect(estado.pedidos.some(({ pathname }) => pathname.includes(gabriel.id))).toBe(false);
  expect(estado.pedidos.filter(({ pathname }) => pathname === portalDe(marina.id))).toHaveLength(1);
});

test('feed e Plano independentes, cursor opaco e marca explícita com corte e identidade estáveis', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado, segurar } = await instalarPortal(page.context(), baseURL);
  estado.injetarObjetivoInterno = true;
  const liberarPlano = segurar(planoGabriel);
  try {
    await page.goto('/web/index.html');
    await expect(page.locator('#ficha-title')).toHaveText(gabriel.nome);
    await expect(page.getByRole('link', { name: /Orientação compartilhada/ })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Objetivos do Plano' }).locator('[aria-busy=true]'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Avisos', exact: true })).toBeVisible();
    await expect
      .poll(() => estado.pedidos.map(({ pathname }) => pathname).sort())
      .toEqual(
        [
          sessoes.familiar,
          vinculos,
          portalGabriel,
          avisosDe(gabriel.id),
          `${vinculos}/${gabriel.id}/rede`,
          `${vinculos}/${gabriel.id}/circulo`,
          planoGabriel,
          `${vinculos}/${gabriel.id}/acompanhamento`,
          secaoDe(gabriel.id, 'ultimo-turno-compartilhado'),
          // 2C-1: o cartão do nome de preferência lê a projeção editável do próprio caso (404 aqui).
          `${vinculos}/${gabriel.id}/cadastro`,
          // 2C-2: o cartão de contatos lê os contatos da própria conta (404 aqui).
          `${vinculos}/${gabriel.id}/contatos-familia`,
          // Sondagem da 2A antes de montar o cadastro e relato (C3).
          '/api/familiar/cadastro-relato/disponibilidade',
        ].sort(),
      );
  } finally {
    liberarPlano();
  }
  await expect(page.getByText(tituloObjetivo)).toBeVisible();
  await expect(page.getByText('15/12/2026')).toBeVisible();
  await expect(page.getByText('Anotação fictícia restrita')).toHaveCount(0);
  await expect(
    page
      .getByRole('region', { name: 'Equipe de cuidado' })
      .getByText(/Os nomes de quem acompanha o cuidado ainda não estão disponíveis/),
  ).toBeVisible();
  const atualizacoes = page.getByRole('region', { name: 'Atualizações do caso' });
  expect(estado.posts).toHaveLength(0);
  await atualizacoes.getByRole('button', { name: 'Mostrar mais atualizações' }).click();
  await expect(atualizacoes.getByRole('link', { name: /Orientação compartilhada/ })).toHaveCount(2);
  const proxima = estado.pedidos.find(
    ({ pathname, search }) => pathname === portalGabriel && search,
  );
  expect(new URLSearchParams(proxima?.search).get('cursor')).toBe(cursorOpaco);
  expect(estado.posts).toHaveLength(0);

  estado.perderMarca = true;
  await atualizacoes.getByRole('button', { name: 'Marcar como visto', exact: true }).click();
  await expect(atualizacoes.getByRole('alert')).toHaveText(
    'Não conseguimos marcar como visto agora. Tente de novo.',
  );
  await expect(atualizacoes.getByText('Novo', { exact: true })).toHaveCount(4);
  // Remontagem lê novo corte e confirma os dados da primeira marca,
  // mas a intenção explícita em memória ainda é a anterior.
  estado.corteAtual = corteNovo;
  estado.injetarObjetivoInterno = false;
  await page.getByRole('tab', { name: 'Plano de cuidado' }).click();
  await expect(page.locator('#ficha-painel').getByText(tituloObjetivo)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo objetivo' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Dados da pessoa acompanhada' }).click();
  await atualizacoes.getByRole('button', { name: 'Tentar marcar como visto' }).click();
  await expect(atualizacoes.getByRole('button', { name: 'Atualizações marcadas' })).toBeVisible();
  expect(estado.posts).toHaveLength(2);
  expect(estado.posts[0]).toEqual(estado.posts[1]);
  expect(estado.posts[1]).toMatchObject({ data: corte, corpo: null, pathname: portalGabriel });
  expect(estado.posts[1].sessao).toBeTruthy();
  expect(estado.posts[1].fluxo).toBeTruthy();
  expect(estado.pedidos.some(({ pathname }) => pathname.includes('/diario'))).toBe(false);
});

test('navegação por teclado chega ao relato textual, preserva rascunho e abre documento autorizado', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado } = await instalarPortal(page.context(), baseURL, { modo: 'interno' });
  await page.goto(`/web/index.html${dados}`);
  const primeiroLink = page.getByRole('link', { name: 'Contar como foi o dia' });
  await expect(primeiroLink).toHaveAttribute('href', `#paciente/${gabriel.id}/diario`);
  const novaGuia = page.context().waitForEvent('page');
  await primeiroLink.click({ modifiers: ['Control'] });
  const guiaDiario = await novaGuia;
  try {
    await expect(guiaDiario).toHaveURL(/\/diario$/);
    await expect(page).toHaveURL(/\/dados$/);
  } finally {
    await guiaDiario.close();
  }
  await primeiroLink.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/diario$/);
  await expect(page.locator('#ficha-title')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Contar como foi o dia' })).toBeVisible();
  const descricao = page.getByLabel('O que aconteceu? (obrigatória)', { exact: true });
  await descricao.fill(relato);
  await page.getByRole('tab', { name: 'Dados da pessoa acompanhada' }).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(descricao).toHaveValue(relato);
  await page.getByLabel('Quando aconteceu? (obrigatória)').fill('02/12/2026');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByText('Rascunho guardado. Você pode continuar depois.')).toBeVisible();
  await page.getByRole('button', { name: 'Retomar rascunho' }).click();
  await expect(descricao).toHaveValue(relato);
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(page.getByText('Recebemos seu relato. A coordenação vai ler.')).toBeVisible();
  expect(estado.registros[0]).toMatchObject({
    estado: 'publicado',
    tipo: 'relato_familiar',
    audiencia: 'equipe',
    origem_conteudo: 'texto',
  });
  expect(
    estado.pedidos.filter(
      ({ pathname, metodo }) => pathname === diarioGabriel && metodo === 'POST',
    ),
  ).toHaveLength(2);
  await page.goBack();
  const feed = page.getByRole('region', { name: 'Atualizações do caso' });
  await feed.getByRole('link', { name: /Documento disponível/ }).click();
  await expect(page).toHaveURL(/\/documentos$/);
  await expect(page.getByText(documento.nome_visivel)).toBeVisible();
  expect(estado.pedidos.filter(({ pathname }) => pathname.endsWith('/arquivo'))).toHaveLength(0);
  await expect(page.getByRole('button', { name: 'Anexar documento' })).toHaveCount(0);
  const baixado = page.waitForEvent('download');
  await page.getByRole('button', { name: `Baixar ${documento.nome_visivel}` }).click();
  expect((await baixado).suggestedFilename()).toBe(documento.nome_visivel);
  expect(estado.pedidos.filter(({ pathname }) => pathname.endsWith('/arquivo'))).toHaveLength(1);
  await page.goBack();
  estado.documentoNegado = true;
  await feed.getByRole('link', { name: /Documento disponível/ }).click();
  await expect(page.locator('#workspace-feedback')).toContainText('Esta área não está liberada');
  await expect(page.locator('#ficha-title')).toHaveText(gabriel.nome);
  await expect(page.getByText(documento.nome_visivel)).toHaveCount(0);
  expect(estado.pedidos.filter(({ pathname }) => pathname === documentosGabriel)).toHaveLength(2);
});

test('recupera 503 por região, 401 isolado do Plano e 404 da flag pelo percurso antigo', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado } = await instalarPortal(page.context(), baseURL);
  estado.feedFalha = true;
  await page.goto('/web/index.html');
  await expect(page.getByText(tituloObjetivo)).toBeVisible();
  await expect(
    page.getByText('Não conseguimos abrir as atualizações agora. Tente de novo em instantes.'),
  ).toBeVisible();
  estado.feedFalha = false;
  await page.getByRole('button', { name: 'Tentar atualizações novamente' }).click();
  await expect(page.getByRole('link', { name: /Orientação compartilhada/ })).toBeVisible();
  expect(estado.pedidos.filter(({ pathname }) => pathname === planoGabriel)).toHaveLength(1);

  estado.planoFalha = 'servico_indisponivel';
  await page.reload();
  await expect(
    page.getByText('Não conseguimos abrir os objetivos agora. Tente de novo em instantes.'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /Orientação compartilhada/ })).toBeVisible();
  const consultasFeed = () =>
    estado.pedidos.filter(({ pathname }) => pathname === portalGabriel).length;
  const antes = consultasFeed();
  estado.planoFalha = undefined;
  await page.getByRole('button', { name: 'Tentar objetivos novamente' }).click();
  await expect(page.getByText(tituloObjetivo)).toBeVisible();
  expect(consultasFeed()).toBe(antes);

  estado.planoFalha = 'nao_autenticado';
  await page.reload();
  await expect(
    page.getByText('Os objetivos não estão disponíveis para o seu acesso.'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /Orientação compartilhada/ })).toBeVisible();
  expect(
    estado.pedidos.filter(({ pathname }) => pathname === `${vinculos}/${gabriel.id}`),
  ).toHaveLength(1);

  estado.fecharFlag = true;
  estado.planoFalha = undefined;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dados da pessoa acompanhada' })).toBeVisible();
  await expect(
    page.getByText('Não conseguimos abrir as atualizações agora. Tente de novo em instantes.'),
  ).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Diário' })).toBeVisible();
  await expect(page.locator('[data-portal-familia]')).toHaveCount(0);
  expect(estado.pedidos.filter(({ metodo }) => metodo !== 'GET')).toHaveLength(0);
});

test('descarte em troca de caso, resposta tardia e revogação do vínculo', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado, segurar } = await instalarPortal(page.context(), baseURL, { pessoas });
  const liberar = segurar(portalGabriel);
  await page.goto('/web/index.html');
  await page.getByText(gabriel.nome, { exact: true }).click();
  await expect
    .poll(() => estado.pedidos.some(({ pathname }) => pathname === portalGabriel))
    .toBe(true);
  await page.getByRole('button', { name: 'Voltar para a lista' }).click();
  await page.getByText(marina.nome, { exact: true }).click();
  await expect(
    page.getByText('Quando a equipe compartilhar uma novidade, ela aparece aqui.'),
  ).toBeVisible();
  liberar();
  await expect(page.locator('#ficha-title')).toHaveText(marina.nome);
  await expect(page.getByRole('link', { name: /Orientação compartilhada/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Voltar para a lista' }).click();
  await page.getByText(gabriel.nome, { exact: true }).click();
  await expect(page.getByText(tituloObjetivo)).toBeVisible();
  await page.getByRole('tab', { name: 'Orientações' }).click();
  estado.revogado = gabriel.id;
  const liberarPlano = segurar(planoGabriel);
  try {
    await page.getByRole('tab', { name: 'Dados da pessoa acompanhada' }).click();
    await expect(page).toHaveURL(/#carteira$/);
    await expect(page.locator('#ficha-view')).toBeHidden();
    await expect(page.getByText(tituloObjetivo)).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Orientação compartilhada/ })).toHaveCount(0);
  } finally {
    liberarPlano();
  }
  await expect(page.getByText(marina.nome, { exact: true })).toBeVisible();
  expect(estado.pedidos.filter(({ pathname }) => pathname === portalGabriel)).toHaveLength(3);
});

test('a expiração confirmada remove o conteúdo e descarta a marca em voo', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado, segurar } = await instalarPortal(page.context(), baseURL);
  await page.goto(`/web/index.html${dados}`);
  await expect(page.getByText(tituloObjetivo)).toBeVisible();
  const liberarMarca = segurar(portalGabriel, 'POST');
  try {
    await page.getByRole('button', { name: 'Marcar como visto', exact: true }).click();
    await expect.poll(() => estado.posts.length).toBe(1);
    estado.sessaoExpirou = true;
    await page.getByRole('tab', { name: 'Plano de cuidado' }).click();
    await page.getByRole('tab', { name: 'Dados da pessoa acompanhada' }).click();
    await expect(page.locator('#ficha-view')).toBeHidden();
  } finally {
    liberarMarca();
  }
  await expect(page.getByText(tituloObjetivo)).toHaveCount(0);
  await expect(page.getByText(gabriel.nome, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /marcadas|marcar como visto/ })).toHaveCount(0);
  expect(estado.posts).toHaveLength(1);
});

test('Documento recusado conserva apenas o metadado e o destino reaparece em outro vínculo', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado } = await instalarPortal(page.context(), baseURL, { pessoas });
  estado.documentoNegado = true;
  await page.goto('/web/index.html');
  await page.getByText(gabriel.nome, { exact: true }).click();
  await page.getByRole('link', { name: /^Documento disponível/ }).press('Enter');
  await expect(page.locator('#workspace-feedback')).toContainText('Esta área não está liberada');
  await page.getByRole('tab', { name: 'Dados da pessoa acompanhada' }).click();
  const portal = page.locator('[data-portal-familia]');
  await expect(portal.getByText('Documento compartilhado', { exact: true })).toBeVisible();
  await expect(page.locator('#ficha-view').getByRole('link', { name: /Documento/ })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Documentos', exact: true })).toHaveCount(0);
  await expect(page.getByText(documento.nome_visivel)).toHaveCount(0);
  const orientacao = portal.getByRole('link', { name: /^Orientação compartilhada/ });
  await orientacao.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/orientacoes$/);
  const pedidosGabriel = estado.pedidos.filter(({ pathname }) => pathname.includes(gabriel.id));
  expect(pedidosGabriel.filter(({ pathname }) => pathname === documentosGabriel)).toHaveLength(1);
  expect(
    pedidosGabriel.some(
      ({ pathname }) =>
        pathname.endsWith('/diario') ||
        pathname.endsWith('/arquivo') ||
        pathname.includes('/relatorio'),
    ),
  ).toBe(false);
  await page.getByRole('button', { name: 'Voltar para a lista' }).click();
  estado.documentoNegado = false;
  await page.getByText(marina.nome, { exact: true }).click();
  const documentos = page
    .getByRole('navigation', { name: 'Ações do acompanhamento' })
    .getByRole('link', { name: 'Documentos', exact: true });
  await documentos.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/${marina.id}/documentos$`));
  await expect(page.getByText(documento.nome_visivel)).toBeVisible();
});

test('foco de retry do feed sobrevive a espera e erro, e respeita a saída do contexto', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado, segurar } = await instalarPortal(page.context(), baseURL, { pessoas });
  estado.feedFalha = true;
  await page.goto('/web/index.html');
  await page.getByText(gabriel.nome, { exact: true }).click();
  const regiao = page.getByRole('region', { name: 'Atualizações do caso' });
  const tentar = regiao.getByRole('button', { name: 'Tentar atualizações novamente' });
  const titulo = regiao.getByRole('heading', { name: 'Atualizações do caso' });
  await expect(tentar).toBeVisible();
  const liberarErro = segurar(portalGabriel);
  try {
    await tentar.focus();
    await page.keyboard.press('Enter');
    await expect(titulo).toBeFocused();
    await expect(regiao.locator('[aria-busy=true]')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect
      .poll(() => estado.pedidos.filter(({ pathname }) => pathname === portalGabriel).length)
      .toBe(2);
  } finally {
    liberarErro();
  }
  await expect(tentar).toBeVisible();
  await expect(titulo).toBeFocused();
  estado.feedFalha = false;
  const liberarSucesso = segurar(portalGabriel);
  const voltar = page.getByRole('button', { name: 'Voltar para a lista' });
  try {
    await tentar.focus();
    await page.keyboard.press('Enter');
    await expect(titulo).toBeFocused();
    await expect(regiao.locator('[aria-busy=true]')).toBeVisible();
    await voltar.focus();
  } finally {
    liberarSucesso();
  }
  await expect(regiao.getByRole('link', { name: /Orientação compartilhada/ })).toBeVisible();
  await expect(voltar).toBeFocused();
});

test('negações do Plano e do Diário removem também a prévia e as ações correspondentes', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado } = await instalarPortal(page.context(), baseURL);
  await page.goto('/web/index.html');
  const painel = page.locator('#ficha-view');
  const dados = painel.getByRole('tab', { name: 'Dados da pessoa acompanhada' });
  await expect(painel.getByText(tituloObjetivo)).toBeVisible();
  estado.planoFalha = 'sem_permissao';
  await painel.getByRole('link', { name: 'Ver Plano de cuidado' }).press('Enter');
  await expect(page.locator('#workspace-feedback')).toContainText('Esta área não está liberada');
  await dados.click();
  await expect(
    painel.getByText('Os objetivos não estão disponíveis para o seu acesso.'),
  ).toBeVisible();
  await expect(painel.getByText(tituloObjetivo)).toHaveCount(0);
  await expect(painel.getByRole('link', { name: /Ver Plano/ })).toHaveCount(0);
  await expect(painel.getByRole('tab', { name: 'Plano de cuidado' })).toHaveCount(0);

  estado.diarioNegado = true;
  await painel.getByRole('link', { name: 'Contar como foi o dia' }).press('Enter');
  await expect(page.locator('#workspace-feedback')).toContainText('Esta área não está liberada');
  await dados.click();
  const feed = painel.getByRole('region', { name: 'Atualizações do caso' });
  await expect(feed.getByText('Registro compartilhado no Diário', { exact: true })).toBeVisible();
  await expect(painel.getByRole('link', { name: /Diário/ })).toHaveCount(0);
  await expect(painel.getByRole('tab', { name: 'Diário' })).toHaveCount(0);
  expect(estado.pedidos.filter(({ pathname }) => pathname === planoGabriel)).toHaveLength(2);
  expect(estado.pedidos.filter(({ pathname }) => pathname === diarioGabriel)).toHaveLength(1);
});

test('recusa durante o retry recolhe o conteúdo e entrega foco à lista de vínculos', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado, segurar } = await instalarPortal(page.context(), baseURL, { pessoas });
  estado.feedFalha = true;
  await page.goto('/web/index.html');
  await page.getByText(gabriel.nome, { exact: true }).click();
  const regiao = page.getByRole('region', { name: 'Atualizações do caso' });
  const tentar = regiao.getByRole('button', { name: 'Tentar atualizações novamente' });
  await expect(tentar).toBeVisible();
  estado.revogado = gabriel.id;
  const liberar = segurar(portalGabriel);
  try {
    await tentar.focus();
    await page.keyboard.press('Enter');
    await expect(regiao.getByRole('heading')).toBeFocused();
    await expect(regiao.locator('[aria-busy=true]')).toBeVisible();
  } finally {
    liberar();
  }
  await expect(page.locator('#ficha-view')).toBeHidden();
  await expect(page.locator('#titulo-casca')).toBeFocused();
  await expect(page.getByText(marina.nome, { exact: true })).toBeVisible();
  await expect(page.getByText(gabriel.nome, { exact: true })).toHaveCount(0);
});

test('200 tardio da marca A deixa Novo no documento posterior do corte B', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado, segurar } = await instalarPortal(page.context(), baseURL);
  estado.cursorInvalido = true;
  await page.goto('/web/index.html');
  const feed = page.getByRole('region', { name: 'Atualizações do caso' });
  await feed.getByRole('button', { name: 'Mostrar mais atualizações' }).click();
  const atualizar = feed.getByRole('button', { name: 'Atualizar lista' });
  await expect(atualizar).toBeVisible();
  const liberarMarca = segurar(portalGabriel, 'POST');
  try {
    await feed.getByRole('button', { name: 'Marcar como visto', exact: true }).click();
    await expect.poll(() => estado.posts.length).toBe(1);
    expect(estado.posts[0].data).toBe(corte);
    estado.corteAtual = corteNovo;
    estado.cursorInvalido = false;
    // O item é posterior por 1 microssegundo, embora a precisão de Date seja em ms.
    estado.publicacoesAdicionais.push({
      tipo: 'documento',
      id: '00000071-0000-4000-8000-000000000006',
      publicado_em: '2026-12-02T21:00:00.000001Z',
    });
    await atualizar.press('Enter');
    const documentoNovo = feed.getByRole('link', { name: /^Documento disponível/ }).first();
    await expect(documentoNovo).toContainText('Novo');
    await expect(feed.getByRole('button', { name: 'Marcando como visto…' })).toBeVisible();
    liberarMarca();
    await expect(
      feed.getByRole('button', { name: 'Marcar como visto', exact: true }),
    ).toBeEnabled();
    await expect(documentoNovo).toContainText('Novo');
    await expect(feed.getByText('Novo', { exact: true })).toHaveCount(1);
    await feed.getByRole('button', { name: 'Mostrar mais atualizações' }).click();
    await expect(
      feed.getByRole('button', { name: 'Todas as atualizações exibidas' }),
    ).toBeVisible();
    await expect(documentoNovo).toContainText('Novo');
    expect(estado.posts).toHaveLength(1);
    expect(
      estado.pedidos.filter(
        ({ pathname, metodo }) => pathname === portalGabriel && metodo === 'GET',
      ),
    ).toHaveLength(4);
  } finally {
    liberarMarca();
  }
});

test('confirmação antiga da marca não grava nem muda a outra pessoa selecionada', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Servidor local necessário.');
  const { estado, segurar } = await instalarPortal(page.context(), baseURL, { pessoas });
  await page.goto('/web/index.html');
  await page.getByText(gabriel.nome, { exact: true }).click();
  const liberar = segurar(portalGabriel, 'POST');
  try {
    await page.getByRole('button', { name: 'Marcar como visto', exact: true }).click();
    await expect.poll(() => estado.posts.length).toBe(1);
    await page.getByRole('button', { name: 'Voltar para a lista' }).click();
    await page.getByText(marina.nome, { exact: true }).click();
    await expect(
      page.getByText('Quando a equipe compartilhar uma novidade, ela aparece aqui.'),
    ).toBeVisible();
  } finally {
    liberar();
  }
  await expect(page.locator('#ficha-title')).toHaveText(marina.nome);
  await expect(page.getByRole('button', { name: /marcadas|marcar como visto/ })).toHaveCount(0);
  expect(estado.posts.map(({ pathname }) => pathname)).toEqual([portalGabriel]);
});
