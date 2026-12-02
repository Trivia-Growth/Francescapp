import { onTestFinished } from 'vitest';

/** Desmonta o Cadastro da casca enquanto o DOM do teste ainda existe. */
export async function montarCascaParaTeste(rota?: '#carteira'): Promise<void> {
  if (rota) {
    const anterior = window.location.href;
    window.history.replaceState(null, '', rota);
    onTestFinished(() => window.history.replaceState(null, '', anterior));
  }
  const { desmontarCamposDeCadastro } = await import('./main.js');
  onTestFinished(desmontarCamposDeCadastro);
}
