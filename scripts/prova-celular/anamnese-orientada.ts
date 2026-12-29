import { expect, type Locator, type Page } from '@playwright/test';

export const camposProvaAnamnese = {
  unica: 'Organização das manhãs',
  multipla: 'Apoios que ajudam no cotidiano',
  texto: 'Observações de humor',
} as const;

export const exemploProvaAnamnese =
  'Depois da mudança de sala, falou menos e voltou a conversar no intervalo.';
export const escolhaLonga =
  'Receber um aviso antecipado quando mudarem os horários ou as atividades.';
export const observacaoProvaAnamnese = '[TESTE] Voltou a conversar no intervalo.';

async function escolherEstado(grupo: Locator, estado: string) {
  await grupo.getByRole('combobox', { name: 'Estado' }).click();
  await grupo.getByRole('option', { name: estado, exact: true }).click();
}

async function verificarErroNoFoco(controle: Locator, erro: string) {
  await expect(controle).toBeFocused();
  await expect(controle).toHaveAttribute('aria-invalid', 'true');
  await expect(controle).toHaveAccessibleDescription(new RegExp(erro, 'i'));
}

async function verificarFoco(controle: Locator, erro: string) {
  await verificarErroNoFoco(controle, erro);
  await expect(controle).toBeInViewport();
}

async function verificarStatusDoErro(salvar: Locator, erro: string) {
  const formulario = salvar.locator('xpath=ancestor::form[1]');
  await expect(formulario.getByRole('status').filter({ hasText: erro })).toBeVisible();
}

async function verificarAlvoDaOpcao(controle: Locator, teclado: boolean) {
  const rotulo = controle.locator('xpath=ancestor::label[1]');
  const glifo = rotulo.locator(':scope > span[aria-hidden="true"]');
  await expect(rotulo).toBeVisible();
  await expect(glifo).toBeVisible();
  await expect(rotulo).toBeInViewport({ ratio: 1 });
  await expect(glifo).toBeInViewport({ ratio: 1 });

  await expect
    .poll(
      () =>
        glifo.evaluate((no) => {
          const rotulo = no.closest('label');
          if (!rotulo) throw new Error('Opção sem rótulo visual.');
          const caixaRotulo = rotulo.getBoundingClientRect();
          const caixaGlifo = no.getBoundingClientRect();
          const livre = (x: number, y: number) => rotulo.contains(document.elementFromPoint(x, y));
          const meioRotulo = caixaRotulo.left + caixaRotulo.width / 2;
          const estilo = getComputedStyle(no);
          const contornoVisivel =
            estilo.outlineStyle !== 'none' &&
            Number.parseFloat(estilo.outlineWidth) > 0 &&
            estilo.outlineColor !== 'transparent' &&
            !/,\s*0\)$/.test(estilo.outlineColor);
          return {
            rotuloLivre: [caixaRotulo.top + 1, caixaRotulo.bottom - 1].every((y) =>
              livre(meioRotulo, y),
            ),
            glifoLivre: livre(
              caixaGlifo.left + caixaGlifo.width / 2,
              caixaGlifo.top + caixaGlifo.height / 2,
            ),
            contornoVisivel,
          };
        }),
      { message: 'Rótulo e glifo livres de sobreposição, com contorno no foco por teclado' },
    )
    .toMatchObject({
      rotuloLivre: true,
      glifoLivre: true,
      ...(teclado && { contornoVisivel: true }),
    });
}

async function provarErroNaOpcao(controle: Locator, salvar: Locator, erro: string) {
  // O foco e a rolagem depois do envio precisam vir da própria tela.
  await salvar.click();
  await verificarStatusDoErro(salvar, erro);
  await verificarErroNoFoco(controle, erro);
  await verificarAlvoDaOpcao(controle, false);
  await salvar.press('Enter');
  await verificarStatusDoErro(salvar, erro);
  await verificarErroNoFoco(controle, erro);
  await verificarAlvoDaOpcao(controle, true);
}

async function contrastarExemplo(controle: Locator): Promise<number> {
  return controle.evaluate((no) => {
    function luminosidade(cor: string): number {
      // RGB computado no Chromium. Falha se um tema interpolar para outra família de cor.
      const rgb = /^rgba?\((\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)(?:,\s*1)?\)$/.exec(
        cor,
      );
      if (!rgb) throw new Error(`Esperada cor RGB opaca, obtida ${cor}`);
      const linear = (canal: string) => {
        const n = Number(canal) / 255;
        return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
      };
      return (
        0.2126 * linear(rgb[1] ?? '') +
        0.7152 * linear(rgb[2] ?? '') +
        0.0722 * linear(rgb[3] ?? '')
      );
    }
    const exemplo = getComputedStyle(no, '::placeholder');
    if (Number(exemplo.opacity) !== 1)
      throw new Error('O exemplo precisa manter opacidade computada 1.');
    const primeiro = luminosidade(exemplo.color);
    const segundo = luminosidade(getComputedStyle(no).backgroundColor);
    return (Math.max(primeiro, segundo) + 0.05) / (Math.min(primeiro, segundo) + 0.05);
  });
}

const grupoFuncionalidade = (page: Page, campo: string) =>
  page.getByRole('group', { name: `Funcionalidade — ${campo}`, exact: true });

/** Primeiro erro da ficha e do guia, também exercitado isoladamente com dublê HTTP. */
export async function provarFocoRadioAnamnese(page: Page, modo: 'ficha' | 'guia') {
  const secao = page.locator('form details').filter({
    has: page.locator('summary').filter({ hasText: /^Funcionalidade$/ }),
  });
  const salvar = page.getByRole('button', {
    name: modo === 'guia' ? 'Salvar e continuar' : 'Salvar anamnese',
    exact: true,
  });
  await expect(salvar).toBeVisible();
  if (modo === 'ficha') await secao.locator('summary').click();

  const unica = grupoFuncionalidade(page, camposProvaAnamnese.unica);
  await escolherEstado(unica, 'Informado');
  if (modo === 'ficha') await secao.locator('summary').click();
  const primeira = unica
    .getByRole('radio', { name: 'Com apoio', exact: true })
    .and(page.locator('input[type="radio"]'));
  await provarErroNaOpcao(primeira, salvar, 'Escolha uma opção');
  if (modo === 'ficha') await expect(secao).toHaveAttribute('open', '');
  await expect(primeira).not.toBeChecked();
  await page.keyboard.press('Space');
  await expect(primeira).toBeChecked();
  return { unica, salvar };
}

/** Diagnóstico da transição entre a data inválida e a primeira caixa ainda desmarcada. */
export async function provarFocoMultiplaAnamnese(
  page: Page,
  modo: 'ficha' | 'guia',
  { verificarPrecedencia = false } = {},
) {
  const { unica, salvar } = await provarFocoRadioAnamnese(page, modo);
  const fonteUnica = unica.getByRole('textbox', { name: 'Fonte' });
  await fonteUnica.fill('Equipe fictícia');
  const dataUnica = unica.getByRole('textbox', { name: 'Data' });
  const dataNativa = unica.locator('input[type="date"]');
  const multipla = grupoFuncionalidade(page, camposProvaAnamnese.multipla);
  const estadoMultipla = multipla.locator('select');
  const longa = multipla
    .getByRole('checkbox', { name: escolhaLonga, exact: true })
    .and(page.locator('input[type="checkbox"]'));

  await dataUnica.fill('31/02/2026');
  await expect(dataUnica).toHaveValue('31/02/2026');
  await expect(dataNativa).toHaveValue('');
  if (verificarPrecedencia) {
    await escolherEstado(multipla, 'Informado');
    await expect(estadoMultipla).toHaveValue('informado');
    await expect(longa).toBeEnabled();
    await expect(multipla.locator('input[type="checkbox"]:checked')).toHaveCount(0);
  }
  await salvar.click();
  await verificarStatusDoErro(salvar, 'Informe uma data válida');
  await verificarFoco(dataUnica, 'Informe uma data válida');
  if (verificarPrecedencia) await expect(longa).not.toHaveAttribute('aria-invalid');

  await dataUnica.fill('28/02/2026');
  await expect(dataUnica).toHaveValue('28/02/2026');
  await expect(dataNativa).toHaveValue('2026-02-28');
  await expect(dataUnica).not.toHaveAttribute('aria-invalid');
  await expect(dataNativa).not.toHaveAttribute('aria-invalid');
  await escolherEstado(multipla, 'Informado');
  await expect(dataNativa).toHaveValue('2026-02-28');
  await expect(fonteUnica).toHaveValue('Equipe fictícia');
  await expect(estadoMultipla).toHaveValue('informado');
  await expect(longa).toBeEnabled();
  await expect(multipla.locator('input[type="checkbox"]:checked')).toHaveCount(0);
  await provarErroNaOpcao(longa, salvar, 'Marque pelo menos uma opção');
  await expect(dataUnica).not.toHaveAttribute('aria-invalid');
  await expect(longa).not.toBeChecked();
  await page.keyboard.press('Space');
  await expect(longa).toBeChecked();
  return { multipla, longa, salvar };
}

/** Preenche o rascunho real sem enviá-lo. A suíte conectada espera o PATCH e prova a recarga. */
export async function preencherAnamneseOrientada(
  page: Page,
  modo: 'ficha' | 'guia',
  largura: number,
) {
  const { multipla, longa, salvar } = await provarFocoMultiplaAnamnese(page, modo);
  await page.keyboard.press('Tab');
  const outra = multipla.getByRole('checkbox', { name: 'Usar lembretes', exact: true });
  await expect(outra).toBeFocused();
  await page.keyboard.press('Space');
  await expect(outra).toBeChecked();
  if (largura === 390) {
    const altura = await longa.evaluate(
      (no) => no.closest('label')?.getBoundingClientRect().height,
    );
    expect(altura).toBeGreaterThanOrEqual(44);
  }
  await multipla.getByRole('textbox', { name: 'Fonte' }).fill('Equipe fictícia');
  await multipla.getByRole('textbox', { name: 'Data' }).fill('28/02/2026');

  const texto = grupoFuncionalidade(page, camposProvaAnamnese.texto);
  await escolherEstado(texto, 'Informado');
  const resposta = texto.getByRole('textbox', { name: /Resposta/ });
  await expect(resposta).toHaveAttribute('placeholder', `ex.: ${exemploProvaAnamnese}`);
  expect(
    await contrastarExemplo(resposta),
    'contraste do exemplo no tema real',
  ).toBeGreaterThanOrEqual(4.5);
  await salvar.click();
  await verificarFoco(resposta, 'Preencha a resposta');
  await expect(resposta).toHaveAccessibleDescription(/falou menos.*Preencha a resposta/i);
  await resposta.fill(observacaoProvaAnamnese);
  await salvar.click();
  const fonte = texto.getByRole('textbox', { name: 'Fonte' });
  await verificarFoco(fonte, 'Informe a fonte');
  await fonte.fill('Equipe fictícia');
  await texto.getByRole('textbox', { name: 'Data' }).fill('28/02/2026');

  // Exercita a troca de estado, preservando o rascunho até retornar a Informado.
  for (const estado of ['Desconhecido', 'Não se aplica']) {
    await escolherEstado(multipla, estado);
    await expect(longa).toBeDisabled();
  }
  await escolherEstado(multipla, 'Informado');
  await expect(longa).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(largura);
  return salvar;
}
