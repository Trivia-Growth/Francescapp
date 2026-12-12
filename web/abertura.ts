/* Abertura antecipada (carregamento progressivo, Orca 29). Módulo mínimo, sem importações,
 * emitido como entrada própria e carregado com `blocking="render"` antes do pacote principal
 * (`vite.config.ts`, `aberturaAntecipada`).
 *
 * Medido em 05/12/2026 no build de produção, com CPU 4× mais lenta: a casca só pedia
 * `/api/sessao` depois de ~1 s avaliando o pacote principal, e quem já tinha sessão na aba via
 * a tela de entrada piscar nesse intervalo. Aqui, antes de qualquer outro código:
 *
 * 1. Se a aba guarda um modo de acesso com fluxo válido (as mesmas condições em que
 *    `ClienteFFCM` pediria a sessão), esconde a tela de entrada e marca `data-abertura="sessao"`
 *    na raiz. A folha mostra um esqueleto da casca, sem dado nenhum: nem nome, nem perfil.
 * 2. Pede a MESMA consulta de sessão que `ClienteFFCM.consultarSessao` faria (mesmo caminho,
 *    cabeçalhos e opções de `fetch`) e guarda a promessa da resposta. `ClienteFFCM` a adota uma
 *    vez, só se o modo e o fluxo continuarem iguais e em até 15 s; a validação do envelope, a
 *    conferência do id guardado e a recusa (401/403 limpam a aba) continuam todas lá.
 *
 * Não é autorização: o servidor confere cookie e fluxo como sempre. Nada é gravado no
 * armazenamento. O DOM recebe apenas a forma neutra e o status acessível, e a resposta fica
 * em memória até ser adotada ou descartada. */

const FLUXO = /^[A-Za-z0-9_-]{22}$/;
const CHAVES_FLUXO: Record<string, string> = {
  google: 'fluxo-google',
  interno: 'fluxo-interno',
  tecnica: 'fluxo-tecnico',
  familiar: 'fluxo-familiar',
};

function presumirAcesso(): { modo: string; fluxo: string } | null {
  try {
    const url = new URL(window.location.href);
    // Falha ou recusa do Google: a casca mostra o aviso na tela de entrada.
    if (url.searchParams.has('acesso')) return null;
    let modo = sessionStorage.getItem('modo-acesso');
    const retornos = url.searchParams.getAll('fluxo');
    if (retornos.length) {
      // Retorno do Google: a casca só o aceita com um único `fluxo` igual ao da aba.
      const esperado = sessionStorage.getItem('fluxo-google');
      if (retornos.length !== 1 || !esperado || !FLUXO.test(esperado) || retornos[0] !== esperado)
        return null;
      modo = 'google';
    }
    const chaveFluxo = modo ? CHAVES_FLUXO[modo] : undefined;
    if (!modo || !chaveFluxo) return null;
    const fluxo = sessionStorage.getItem(chaveFluxo);
    if (!fluxo || !FLUXO.test(fluxo)) return null;
    // Como em `#confirmarSessao`: fora do Google, sem id guardado a casca nem pergunta.
    if (modo !== 'google') {
      const chaveSessao =
        modo === 'interno'
          ? 'sessao-interno'
          : modo === 'familiar'
            ? 'sessao-familiar'
            : 'sessao-tecnica';
      if (!sessionStorage.getItem(chaveSessao)) return null;
    }
    return { modo, fluxo };
  } catch {
    return null;
  }
}

const presumido = presumirAcesso();
if (presumido) {
  // Preferência visual da lateral (`navegacao-casca.tsx`): a forma reserva o trilho estreito.
  let recolhida = false;
  try {
    recolhida = localStorage.getItem('navegacao-recolhida') === 'sim';
  } catch {
    /* Sem armazenamento a forma usa a lateral larga. */
  }
  document.documentElement.dataset.abertura = recolhida ? 'sessao-recolhida' : 'sessao';
  // Como `restaurarSessao` faz no começo: a tela de entrada sai, e as regras de
  // `acesso.css` (fundo e assinatura da entrada) deixam de valer. `mostrarAcesso` a devolve.
  const entrada = document.getElementById('login-view');
  if (entrada) entrada.hidden = true;
  document.getElementById('conteudo')?.setAttribute('aria-busy', 'true');
  const progresso = document.getElementById('progresso-acesso');
  if (progresso) progresso.textContent = progresso.dataset.mensagem ?? '';
  const caminho = presumido.modo === 'familiar' ? '/api/familiar/sessao' : '/api/sessao';
  const resposta = fetch(new URL(caminho, window.location.origin), {
    method: 'GET',
    headers: { Accept: 'application/json', 'x-fluxo': presumido.fluxo },
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(20_000),
  });
  // Sem adoção, a falha não vira rejeição solta.
  resposta.catch(() => undefined);
  Object.defineProperty(globalThis, Symbol.for('ffcm.sessao-antecipada'), {
    value: { caminho, modo: presumido.modo, fluxo: presumido.fluxo, criada: Date.now(), resposta },
    configurable: true,
  });
}
