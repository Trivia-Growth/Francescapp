import { supabase } from '../config/ambientes.json';

const CHAVE_TEMPOS = 'tempos-login-google';
const PRAZO_MS = 10 * 60_000;
type Tempos = { inicio: number; clique?: number };
let clique: number | undefined;

export function anteciparDnsGoogle(): void {
  if (document.getElementById('dns-login-google')) return;
  const dica = document.createElement('link');
  dica.id = 'dns-login-google';
  dica.rel = 'dns-prefetch';
  dica.href = `https://${supabase.ref}.supabase.co`;
  document.head.append(dica);
}

function agora(): number {
  return performance.timeOrigin + performance.now();
}

export function marcarCliqueGoogle(): void {
  try {
    clique = agora();
    performance.mark('ffcm:google:clique');
  } catch {
    // A medição é opcional para o login.
  }
}

export function marcarInicioGoogle(): void {
  try {
    const inicio = agora();
    const tempos: Tempos = { inicio };
    if (clique !== undefined && inicio - clique <= PRAZO_MS) tempos.clique = clique;
    clique = undefined;
    sessionStorage.setItem(CHAVE_TEMPOS, JSON.stringify(tempos));
    performance.mark('ffcm:google:oauth-inicio');
  } catch {
    // A medição é opcional para o login.
  }
}

export function consumirTemposLoginGoogle(): Tempos | undefined {
  try {
    const salvo = sessionStorage.getItem(CHAVE_TEMPOS);
    sessionStorage.removeItem(CHAVE_TEMPOS);
    if (!salvo) return;
    const { inicio, clique }: Tempos = JSON.parse(salvo);
    const fim = agora();
    if (!Number.isFinite(inicio) || inicio > fim || fim - inicio > PRAZO_MS) return;
    if (
      clique === undefined ||
      !Number.isFinite(clique) ||
      clique > inicio ||
      inicio - clique > PRAZO_MS
    )
      return { inicio };
    return { inicio, clique };
  } catch {
    return undefined;
  }
}

function marcarRetorno(nome: string, tempos: Tempos | undefined): void {
  try {
    const fim = agora();
    const detail =
      tempos && fim - tempos.inicio <= PRAZO_MS
        ? {
            desdeInicioMs: fim - tempos.inicio,
            ...(tempos.clique === undefined ? {} : { desdeCliqueMs: fim - tempos.clique }),
          }
        : undefined;
    performance.mark(nome, { detail });
  } catch {
    // A medição é opcional para o login.
  }
}

export function marcarRetornoGoogle(tempos: Tempos | undefined): void {
  marcarRetorno('ffcm:google:callback-retorno', tempos);
}

export function marcarSessaoGooglePronta(tempos: Tempos | undefined): void {
  marcarRetorno('ffcm:google:sessao-pronta', tempos);
}
