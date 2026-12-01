import { type Locator, type Page, expect } from '@playwright/test';

/** Inseridos após a carga, seleção e data continuam sob o pai que os criou. */
export async function conferirControlesNativos(page: Page, seletor: string) {
  const estado = await page.locator(seletor).evaluate(async (raiz) => {
    const selecao = document.createElement('select');
    selecao.add(new Option('Valor fictício', 'teste'));
    const data = document.createElement('input');
    data.type = 'date';
    raiz.append(selecao, data);
    // Uma entrega do observador legado ocorreria antes do próximo quadro.
    await new Promise<void>((resolver) => requestAnimationFrame(() => resolver()));
    return [selecao, data].map((controle) => {
      const resultado = {
        tipo: controle.type,
        mesmoPai: controle.parentElement === raiz,
        opacidade: getComputedStyle(controle).opacity,
      };
      controle.remove();
      return resultado;
    });
  });
  expect(estado, `controles inseridos em ${seletor} devem permanecer nativos`).toEqual([
    { tipo: 'select-one', mesmoPai: true, opacidade: '1' },
    { tipo: 'date', mesmoPai: true, opacidade: '1' },
  ]);
}

/** O campo e o botão formam um controle com o mesmo eixo visual. */
export async function conferirAlinhamentoDaData(grupo: Locator) {
  const campo = grupo.locator('[data-valor-visivel]');
  const botao = grupo.getByRole('button', { name: 'Escolher no calendário' });
  await expect(campo).toBeVisible();
  await expect(botao).toBeVisible();
  /* Falhou uma vez na CI do #110 com 1,02 px. As duas `boundingBox()` eram leituras em
     momentos distintos, e a seção ainda podia estar na animação de entrada
     (`mov-entrada-troca`, `translateY` de 4 px): cada leitura pegava o ancestral num ponto
     diferente da animação. Agora a medida espera as animações finitas terminarem e lê as
     duas caixas no mesmo quadro. O giro de espera, que é infinito, não entra na espera. */
  const deslocamento = await grupo.evaluate(async (raiz) => {
    await Promise.all(
      document
        .getAnimations()
        .filter((animacao) => animacao.effect?.getTiming().iterations !== Number.POSITIVE_INFINITY)
        .map((animacao) => animacao.finished.catch(() => undefined)),
    );
    const campoNo = raiz.querySelector('[data-valor-visivel]');
    const botaoNo = raiz.querySelector('button[aria-label="Escolher no calendário"]');
    if (!campoNo || !botaoNo) throw new Error('Campo de data ou calendário sem caixa visível.');
    const c = campoNo.getBoundingClientRect();
    const b = botaoNo.getBoundingClientRect();
    return b.top + b.height / 2 - (c.top + c.height / 2);
  });
  expect(deslocamento, 'centro vertical do botão em relação ao campo de data').toBeCloseTo(0, 0);
}
