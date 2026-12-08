// Mesmo lock das mutações da sessão em web/api.ts. A página recebe só o identificador do fluxo.
async function concluirEntradaGoogle() {
  const fluxo = new URL(location.href).searchParams.get('fluxo');
  const falha = '/?acesso=indisponivel#';
  try {
    history.replaceState(null, '', '/retorno-google.html');
    if (!fluxo || sessionStorage.getItem('fluxo-google') !== fluxo) {
      location.replace(falha);
      return;
    }
    const signal = AbortSignal.timeout(30_000);
    const postar = () =>
      fetch('/api/auth/callback', {
        method: 'POST',
        headers: { 'x-fluxo': fluxo },
        mode: 'same-origin',
        credentials: 'same-origin',
        cache: 'no-store',
        // A origem é necessária ao POST e o caminho com o código não vira Referer.
        referrerPolicy: 'origin',
        signal,
      });
    const resposta = navigator.locks
      ? await navigator.locks.request('ffcm-cookies-sessao', { signal }, postar)
      : await postar();
    const destino = new URL(resposta.url);
    location.replace(
      resposta.ok && destino.origin === location.origin && destino.pathname === '/'
        ? destino.href
        : falha,
    );
  } catch {
    location.replace(falha);
  }
}

void concluirEntradaGoogle();
