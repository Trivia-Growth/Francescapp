/**
 * Avisos no aparelho (item 36, Web Push). Carregado pelo `importScripts` de `sw.js` e por
 * `import` nos testes; como `casca-regras.js`, recebe o escopo como argumento e não mexe em cache.
 *
 * A mensagem cifrada traz só `{t: tipo, r: rota}`. O texto mostrado vem daqui, por tipo, sem
 * nome nem conteúdo: é o que aparece na tela bloqueada. A tela aberta pelo clique busca o
 * detalhe já autenticada, com as permissões de sempre.
 */
((escopo) => {
  const TITULO = 'Francescato';
  const ICONE = '/icones/ffcm-192.png';
  const GENERICO = 'Há um aviso novo';
  // Textos decididos pelo dono em 06/12/2026.
  const TEXTOS = Object.freeze({
    equipe_respondeu: 'A equipe respondeu no Diário',
    relatorio_mes: 'O relatório do mês está disponível',
    compromisso_confirmado: 'Um compromisso foi confirmado',
    compromisso_remarcado: 'Um compromisso foi remarcado',
    // Decisão de 07/12/2026.
    remarcacao_expirada: 'Seu pedido de remarcação expirou sem resposta',
    familia_relatou: 'A família relatou algo no Diário',
    caso_atencao: 'Um caso passou a pedir atenção',
    tarefa_atribuida: 'Uma tarefa foi atribuída a você',
    turno_aberto: 'Seu turno ainda está aberto',
    resumo_atencao: 'Resumo do dia: casos que pedem atenção',
  });
  const ROTA = /^#(home|paciente\/[0-9a-f-]{36}\/[a-z-]{1,24}(\/[0-9a-f-]{36})?)$/;

  /** Lê a mensagem sem confiar nela: tipo desconhecido vira texto genérico, rota estranha vira `#home`. */
  function ler(dados) {
    let conteudo = null;
    try {
      conteudo = dados ? dados.json() : null;
    } catch {
      conteudo = null;
    }
    const tipo = conteudo && typeof conteudo.t === 'string' ? conteudo.t : '';
    const rota =
      conteudo && typeof conteudo.r === 'string' && ROTA.test(conteudo.r) ? conteudo.r : '#home';
    return {
      texto: Object.hasOwn(TEXTOS, tipo) ? TEXTOS[tipo] : GENERICO,
      tipo: Object.hasOwn(TEXTOS, tipo) ? tipo : 'aviso',
      rota,
    };
  }

  /** Sempre mostra uma notificação: o navegador exige isso de toda mensagem recebida. */
  function mostrar(sw, dados) {
    const aviso = ler(dados);
    return sw.registration.showNotification(TITULO, {
      body: aviso.texto,
      icon: ICONE,
      badge: ICONE,
      // Avisos do mesmo tipo se substituem em vez de empilhar.
      tag: aviso.tipo,
      renotify: true,
      data: { rota: aviso.rota },
    });
  }

  /** Clique: foca uma janela do app e leva à rota; sem janela, abre uma. */
  async function abrir(sw, notificacao) {
    notificacao.close();
    const rota =
      notificacao.data &&
      typeof notificacao.data.rota === 'string' &&
      ROTA.test(notificacao.data.rota)
        ? notificacao.data.rota
        : '#home';
    const destino = new URL(`/${rota}`, sw.location.origin).href;
    const janelas = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const janela = janelas.find((cliente) => new URL(cliente.url).origin === sw.location.origin);
    if (janela) {
      const focada = await janela.focus().catch(() => janela);
      if (typeof focada.navigate === 'function') {
        const navegada = await focada.navigate(destino).catch(() => null);
        if (navegada) return;
      }
      focada.postMessage({ tipo: 'ffcm-abrir-rota', rota });
      return;
    }
    await sw.clients.openWindow(destino);
  }

  escopo.AvisosAparelho = Object.freeze({ TITULO, TEXTOS, GENERICO, ler, mostrar, abrir });
})(self);
