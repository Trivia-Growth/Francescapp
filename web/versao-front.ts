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
  try {
    const par = `${VERSAO_FRONT}:${minimoIncompativel}`;
    if (sessionStorage.getItem(ULTIMA_TENTATIVA) === par) return false;
    sessionStorage.setItem(ULTIMA_TENTATIVA, par);
    return true;
  } catch {
    // Sem o marcador não é possível garantir que a tentativa não entre em laço.
    return false;
  }
}
