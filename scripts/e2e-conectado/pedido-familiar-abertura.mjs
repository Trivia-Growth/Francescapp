// Observa eventos Playwright sem interceptar as respostas. A seção pode montar
// e disparar o GET antes de goto() terminar, inclusive na recarga da ficha.
export function observarAberturaCm(page, { origem, caso, fila, registrar }) {
  const respostas = new Map();
  let emitiu = false;
  function alvo(req) {
    if (req.method() !== 'GET') return;
    const url = new URL(req.url());
    if (url.origin !== origem) return;
    if (url.pathname === fila && !url.search) return 'FILA';
    if (url.pathname === '/api/sessao') return 'SESSAO';
    if (url.pathname === '/api/pacientes') return 'CARTEIRA';
    if (url.pathname === '/api/meus-casos' && url.searchParams.get('paciente_id') === caso)
      return 'PAPEL';
  }
  function solicitado(req) {
    if (alvo(req) !== 'FILA' || emitiu) return;
    emitiu = true;
    registrar('GET_FILA');
  }
  function recebido(res) {
    const nome = alvo(res.request());
    if (!nome || respostas.has(nome)) return;
    respostas.set(nome, res);
    const codigo = res.status();
    registrar(
      `${nome}_${Number.isInteger(codigo) && codigo >= 100 && codigo <= 599 ? codigo : 'OUTRO'}`,
    );
  }
  page.on('request', solicitado);
  page.on('response', recebido);
  return {
    emitiu: () => emitiu,
    resposta: (nome) => respostas.get(nome),
    fechar() {
      page.off('request', solicitado);
      page.off('response', recebido);
    },
  };
}
