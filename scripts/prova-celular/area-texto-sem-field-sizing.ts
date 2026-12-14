import type { Page } from '@playwright/test';

/** Simula a ausência de field-sizing tanto para o CSS quanto para o teste de capacidade em JS. */
export async function simularSemFieldSizing(pagina: Page): Promise<void> {
  await pagina.addInitScript(() => {
    const suporta = CSS.supports.bind(CSS);
    CSS.supports = (propriedade: string, valor?: string) => {
      if (propriedade === 'field-sizing' && valor === 'content') return false;
      return valor === undefined ? suporta(propriedade) : suporta(propriedade, valor);
    };
  });
  await pagina.route('**/web/estilos/tema.css*', async (rota) => {
    const resposta = await rota.fetch();
    const css = (await resposta.text()).replace(
      /@supports\s*\(field-sizing:\s*content\)/g,
      '@supports (ffcm-capacidade-ficticia: content)',
    );
    await rota.fulfill({ response: resposta, body: css });
  });
}
