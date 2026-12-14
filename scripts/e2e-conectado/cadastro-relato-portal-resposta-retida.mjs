const prazoEsgotado = Symbol('prazo esgotado');

async function comPrazo(promessa, ms) {
  let timer;
  try {
    return await Promise.race([
      promessa,
      new Promise((_, rejeitar) => {
        timer = setTimeout(() => rejeitar(prazoEsgotado), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const foiTimeout = (erro) => erro === prazoEsgotado || erro?.name === 'TimeoutError';

export async function reterResposta(
  pagina,
  url,
  { enquantoRetida, registrar, assercao, aceitarCancelamento = false, prazoMs = 15_000 },
) {
  const capturada = Promise.withResolvers();
  const liberar = Promise.withResolvers();
  const terminada = Promise.withResolvers();
  const eventoDeRede = Promise.withResolvers();
  void capturada.promise.catch(() => {});
  void terminada.promise.catch(() => {});
  let pedido;
  let cancelada = false;
  let iniciouFulfill = false;

  const aoTerminar = (requisicao) => {
    if (requisicao === pedido) eventoDeRede.resolve(iniciouFulfill ? 'LIBERADA' : 'PREMATURA');
  };
  const aoFalhar = (requisicao) => {
    if (requisicao !== pedido) return;
    cancelada = requisicao.failure()?.errorText === 'net::ERR_ABORTED';
    eventoDeRede.resolve(cancelada ? 'CANCELADA' : 'FALHOU');
  };

  const interceptar = async (rota) => {
    pedido = rota.request();
    let resposta;
    try {
      let body;
      let headers;
      try {
        resposta = await rota.fetch({ maxRedirects: 0, timeout: Math.min(12_000, prazoMs) });
        if (resposta.status() !== 200) throw new Error('[TESTE] Captura sem HTTP 200.');
        if (assercao) assercao(await comPrazo(resposta.json(), prazoMs));
        body = await comPrazo(resposta.body(), prazoMs);
        headers = resposta.headers();
        // O corpo por APIRequestContext já está decodificado. O replay tem outro transporte.
        const conexao = (headers.connection ?? '')
          .toLowerCase()
          .split(',')
          .map((nome) => nome.trim());
        for (const nome of [
          ...conexao,
          'connection',
          'keep-alive',
          'proxy-authenticate',
          'proxy-authorization',
          'te',
          'trailer',
          'transfer-encoding',
          'upgrade',
          'content-encoding',
          'content-length',
        ])
          delete headers[nome];
        registrar('CAPTURA', 'OK');
        capturada.resolve();
      } catch (erro) {
        registrar('CAPTURA', foiTimeout(erro) ? 'TIMEOUT' : 'FALHOU');
        const falha = new Error('[TESTE] Falha ao capturar a resposta.');
        capturada.reject(falha);
        throw falha;
      }

      if (!(await liberar.promise)) return;
      let entregueAoProtocolo = false;
      if (cancelada) {
        registrar('FULFILL', 'DISPENSADO');
      } else {
        iniciouFulfill = true;
        try {
          await comPrazo(rota.fulfill({ status: 200, headers, body }), prazoMs);
          entregueAoProtocolo = true;
          registrar('FULFILL', 'OK');
        } catch (erro) {
          registrar('FULFILL', foiTimeout(erro) ? 'TIMEOUT' : 'FALHOU');
        }
      }

      const resultado = await comPrazo(eventoDeRede.promise, prazoMs).catch(() => 'TIMEOUT');
      registrar('ENTREGA', resultado);
      if (resultado === 'CANCELADA') registrar('CANCELAMENTO', 'COMPROVADO');
      if (
        (resultado === 'LIBERADA' && entregueAoProtocolo) ||
        (resultado === 'CANCELADA' && aceitarCancelamento)
      ) {
        terminada.resolve(resultado);
        return;
      }
      throw new Error('[TESTE] Falha na entrega da resposta retida.');
    } catch (erro) {
      terminada.reject(erro);
    } finally {
      if (!iniciouFulfill && !cancelada) await comPrazo(rota.abort(), prazoMs).catch(() => {});
      await comPrazo(resposta?.dispose(), prazoMs).catch(() => {});
      // O chamador remove a rota somente após a limpeza deste handler.
      terminada.resolve();
    }
  };

  let handler;
  const tratarUmaVez = (rota) => {
    handler = interceptar(rota);
    return handler;
  };
  pagina.on('requestfinished', aoTerminar);
  pagina.on('requestfailed', aoFalhar);
  try {
    await pagina.route(url, tratarUmaVez, { times: 1 });
    const esperarCaptura = async () => {
      try {
        await comPrazo(capturada.promise, prazoMs);
      } catch (erro) {
        if (erro !== prazoEsgotado) throw erro;
        registrar('CAPTURA', 'TIMEOUT');
        throw new Error('[TESTE] Prazo da captura da resposta retida esgotado.');
      }
    };
    await enquantoRetida(esperarCaptura);
    await esperarCaptura();
    liberar.resolve(true);
    return await terminada.promise;
  } finally {
    liberar.resolve(false);
    await handler;
    try {
      await pagina.unroute(url, tratarUmaVez);
    } finally {
      pagina.off('requestfinished', aoTerminar);
      pagina.off('requestfailed', aoFalhar);
    }
  }
}
