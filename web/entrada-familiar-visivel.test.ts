// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

async function abrirLogin(ligada: boolean) {
  vi.resetModules();
  vi.stubEnv('VITE_FFCM_AUTH_FAMILIAR_ATIVADO', ligada ? 'true' : '');
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  const pedidos: string[] = [];
  vi.stubGlobal('fetch', async (destino: URL | string) => {
    pedidos.push(new URL(destino, location.origin).pathname);
    return new Response(null, { status: 503 });
  });
  const { montarCascaParaTeste } = await import('./teste-casca.js');
  await montarCascaParaTeste();
  return { pedidos, bloco: document.getElementById('acesso-familiar') as HTMLDetailsElement };
}

it('mostra "Sou da família" fechado, com exemplo esmaecido, quando a entrada familiar está ligada', async () => {
  const { bloco, pedidos } = await abrirLogin(true);
  expect(bloco.hidden).toBe(false);
  expect(bloco.open).toBe(false);
  expect(bloco.querySelector('summary')?.textContent).toBe('Sou da família');
  expect(document.getElementById('familiar-email')?.getAttribute('placeholder')).toMatch(/@/);
  expect((document.getElementById('familiar-login-fields') as HTMLFieldSetElement).disabled).toBe(
    false,
  );
  // Aba sem acesso estabelecido continua sem requisição.
  expect(pedidos.filter((p) => p.startsWith('/api/auth/'))).toEqual([]);
}, 30_000);

it('não mostra nada quando a entrada familiar está desligada e a aba não vem de convite', async () => {
  const { bloco } = await abrirLogin(false);
  expect(bloco.hidden).toBe(true);
});

it('abre o bloco já aberto quando a aba vem do convite', async () => {
  sessionStorage.setItem('convite-familiar-entrada', 'familiar');
  const { bloco } = await abrirLogin(false);
  expect(bloco.hidden).toBe(false);
  expect(bloco.open).toBe(true);
});
