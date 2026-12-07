// Número do contrato compilado pelo Vite. O fallback serve à bancada sem a configuração web.
declare const __FFCM_VERSAO_FRONT__: number | undefined;
const VERSAO_FRONT = typeof __FFCM_VERSAO_FRONT__ === 'number' ? __FFCM_VERSAO_FRONT__ : 1;
const CABECALHO_VERSAO_MINIMA_FRONT = 'x-ffcm-versao-minima-front';
const ULTIMA_TENTATIVA = 'ffcm:atualizacao:tentativa';

let minimoIncompativel = 0;

export function observarVersaoFront(resposta: Response): Response {
  const minimo = resposta.headers.get(CABECALHO_VERSAO_MINIMA_FRONT);
  if (!minimo || !/^\d{1,9}$/.test(minimo) || !resposta.url) return resposta;
  const { origin, pathname } = new URL(resposta.url);
  if (origin === window.location.origin && pathname.startsWith('/api/')) {
    const versao = Number(minimo);
    if (versao > VERSAO_FRONT) minimoIncompativel = Math.max(versao, minimoIncompativel);
  }
  return resposta;
}

export async function buscarComVersaoFront(
  entrada: string | URL,
  init: RequestInit,
): Promise<Response> {
  return observarVersaoFront(await fetch(entrada, init));
}

/** Uma tentativa por par de versões nesta aba, inclusive após a recarga. */
export function pedirRecargaPorIncompatibilidade(): boolean {
  if (!minimoIncompativel || !navigator.onLine) return false;
  return registrarTentativa(ULTIMA_TENTATIVA, `${VERSAO_FRONT}:${minimoIncompativel}`);
}

/** O endereço com hash do módulo distingue os builds ainda que o contrato da API seja igual. */
export function pedirRecargaPorPreload(): boolean {
  return registrarTentativa(`ffcm:atualizacao:preload:${new URL(import.meta.url).pathname}`, '1');
}

function registrarTentativa(chave: string, marca: string): boolean {
  try {
    if (sessionStorage.getItem(chave) === marca) return false;
    sessionStorage.setItem(chave, marca);
    return true;
  } catch {
    // Sem o marcador não é possível garantir que a tentativa não entre em laço.
    return false;
  }
}
