import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';

assert.equal(process.env.FFCM_PILHA_SLOT, '3');
assert.equal(process.env.FFCM_APP_ORIGIN, 'http://localhost:55467');

// O servidor local já assina para a função publicada. Mantemos o pedido intacto
// e encaminhamos somente a dois listeners fixos desta bancada fictícia.
createServer((entrada, resposta) => {
  const caminho = entrada.url ?? '';
  const porta = caminho.startsWith('/auth/api/')
    ? 55469
    : caminho.startsWith('/api/api/')
      ? 55466
      : undefined;
  if (porta === undefined) {
    resposta.writeHead(404).end();
    return;
  }
  const destino = request(
    {
      hostname: '127.0.0.1',
      port: porta,
      path: caminho,
      method: entrada.method,
      headers: entrada.headers,
    },
    (retorno) => {
      // Os headers brutos preservam múltiplos Set-Cookie.
      resposta.writeHead(retorno.statusCode ?? 502, retorno.rawHeaders);
      retorno.on('error', () => resposta.destroy());
      retorno.pipe(resposta);
    },
  );
  destino.setTimeout(30000, () => destino.destroy());
  destino.on('error', () => {
    if (resposta.headersSent) resposta.destroy();
    else resposta.writeHead(502).end();
  });
  entrada.on('error', () => destino.destroy());
  resposta.on('close', () => {
    if (!resposta.writableFinished) destino.destroy();
  });
  entrada.pipe(destino);
}).listen(55470, '127.0.0.1');
