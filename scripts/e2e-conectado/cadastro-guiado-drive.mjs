// Dublê isolado do Drive para a prova conectada do termo assinado.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

assert.match(process.env.FFCM_PILHA_PROJETO ?? '', /^ffcmapp(?:-[a-z0-9-]+)?$/);
const raiz = 'raiz-ficticia-cadastro';
const tipoPasta = 'application/vnd.google-apps.folder';
const registros = new Map([
  [raiz, { id: raiz, mimeType: tipoPasta, driveId: raiz, trashed: false }],
]);
const token = 'drive-local-ficticio';
const api = '/google-apis/drive/v3/files';
const responder = (res, status, valor) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(valor));
};
const ler = async (req) => {
  const partes = [];
  for await (const parte of req) partes.push(parte);
  return Buffer.concat(partes);
};

const servidor = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (url.pathname === '/google-oauth/token' && req.method === 'POST') {
    const params = new URLSearchParams((await ler(req)).toString());
    if (
      params.get('grant_type') === 'urn:ietf:params:oauth:grant-type:jwt-bearer' &&
      params.has('assertion')
    )
      return responder(res, 200, { access_token: token });
    return responder(res, 400, {});
  }
  if (req.headers.authorization !== `Bearer ${token}`) return responder(res, 401, {});
  if (url.pathname === `${api}/generateIds`) return responder(res, 200, { ids: [randomUUID()] });
  if (req.method === 'POST' && url.pathname === api) {
    const pasta = JSON.parse((await ler(req)).toString());
    if (pasta.parents?.[0] !== raiz || pasta.mimeType !== tipoPasta) return responder(res, 400, {});
    registros.set(pasta.id, { ...pasta, trashed: false, driveId: raiz });
    return responder(res, 200, { id: pasta.id });
  }
  if (req.method === 'POST' && url.pathname === '/google-apis/upload/drive/v3/files') {
    const texto = (await ler(req)).toString('latin1');
    const inicio = texto.indexOf('\r\n\r\n') + 4;
    const fim = texto.indexOf('\r\n--ffcm', inicio);
    const metadado = JSON.parse(texto.slice(inicio, fim));
    if (registros.get(metadado.parents?.[0])?.mimeType !== tipoPasta || !texto.includes('%PDF-'))
      return responder(res, 400, {});
    const id = metadado.id ?? randomUUID();
    if (registros.has(id)) return responder(res, 409, {});
    registros.set(id, { ...metadado, id, mimeType: 'application/pdf', trashed: false });
    return responder(res, 200, { id });
  }
  if (req.method === 'GET' && url.pathname.startsWith(`${api}/`)) {
    const [id, recurso] = url.pathname.slice(api.length + 1).split('/');
    if (recurso === 'permissions') return responder(res, 200, { permissions: [] });
    const item = registros.get(id);
    return responder(res, item ? 200 : 404, item ?? {});
  }
  return responder(res, 501, {});
});
servidor.listen(0, '127.0.0.1', () => {
  console.log(`http://127.0.0.1:${servidor.address().port}`);
});
