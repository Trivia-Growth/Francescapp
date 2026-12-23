import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';

type Tentativa = { codigo: string; desafioOriginal: string; desafioDoStub: string };

export function observarRespostaPkce(
  tentativa: Tentativa,
  entrada: URLSearchParams,
  status: number,
  resposta: unknown,
) {
  if (
    entrada.get('grant_type') !== 'authorization_code' ||
    entrada.get('code') !== tentativa.codigo
  )
    return undefined;
  const corpo = resposta && typeof resposta === 'object' ? resposta : {};
  const hash = createHash('sha256')
    .update(entrada.get('code_verifier') ?? '')
    .digest('base64url');
  return {
    status,
    correspondeAoDesafioOriginal: hash === tentativa.desafioOriginal,
    divergeDoDesafioDoStub: hash !== tentativa.desafioDoStub,
    invalidGrant: 'error' in corpo && corpo.error === 'invalid_grant',
    emitiuToken: ['access_token', 'refresh_token', 'id_token'].some((campo) => campo in corpo),
  };
}

export function retornoEsperadoDaAgenda(url: URL, origem: string, estado: string | null) {
  return (
    url.origin === origem &&
    url.pathname === '/' &&
    url.hash === '#agenda' &&
    !url.username &&
    !url.password &&
    (estado === null
      ? url.search === ''
      : url.searchParams.get('agenda-importacao') === estado && url.searchParams.size === 1)
  );
}

/** Só para o Chromium. O dublê comum continua decidindo o PKCE. Esta ponte registra apenas
 * o resultado da troca do código específico da contraprova, sem gravar seu corpo ou resposta. */
export async function observarProvedorPkce(destino: string, porta: number) {
  assert.match(destino, /^http:\/\/127\.0\.0\.1:554\d{2}$/);
  assert.ok([55428, 55448, 55468, 55488].includes(porta));
  let emissoes = 0;
  let tentativa: Tentativa | undefined;
  let resultado: ReturnType<typeof observarRespostaPkce>;
  const servidor = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', destino);
      const metodo = req.method ?? 'GET';
      if (url.origin !== destino || !['GET', 'POST'].includes(metodo)) {
        res.writeHead(404).end();
        return;
      }
      const partes: Buffer[] = [];
      let tamanho = 0;
      for await (const parte of req) {
        tamanho += parte.length;
        if (tamanho > 8192) {
          res.writeHead(413).end();
          return;
        }
        partes.push(parte as Buffer);
      }
      const dados = Buffer.concat(partes).toString('utf8');
      const headers = new Headers();
      for (const campo of ['content-type', 'authorization']) {
        const valor = req.headers[campo];
        if (typeof valor === 'string') headers.set(campo, valor);
      }
      const resposta = await fetch(url, {
        method: metodo,
        headers,
        body: metodo === 'POST' ? dados : undefined,
        redirect: 'manual',
      });
      const body = await resposta.text();
      if (url.pathname === '/google-oauth/token') {
        const tokens = JSON.parse(body);
        if (resposta.status === 200 && typeof tokens?.id_token === 'string' && tokens.id_token)
          emissoes++;
        const observado =
          tentativa &&
          observarRespostaPkce(tentativa, new URLSearchParams(dados), resposta.status, tokens);
        if (observado) resultado = observado;
      }
      const volta: Record<string, string> = {};
      for (const campo of ['content-type', 'cache-control', 'location']) {
        const valor = resposta.headers.get(campo);
        if (valor) volta[campo] = valor;
      }
      res.writeHead(resposta.status, volta).end(body);
    } catch {
      res.writeHead(502).end();
    }
  });
  servidor.listen(porta, '127.0.0.1');
  await once(servidor, 'listening');
  return {
    url: `http://127.0.0.1:${porta}`,
    registrar: (nova: Tentativa) => {
      tentativa = nova;
      resultado = undefined;
    },
    emissoes: () => emissoes,
    resultado: () => resultado,
    fechar: () => new Promise<void>((resolve) => servidor.close(() => resolve())),
  };
}
