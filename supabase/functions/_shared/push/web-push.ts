/** Web Push sem dependência externa: VAPID (RFC 8292, JWT ES256) e cifra `aes128gcm` do
 * conteúdo (RFC 8291 sobre RFC 8188), só com WebCrypto, que existe igual no Deno da Edge e no
 * Node dos testes. Nada aqui registra endpoint, chave ou conteúdo. */

const codificador = new TextEncoder();

export function deBase64url(texto: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(texto)) throw new Error('base64url inválido');
  const base64 = texto.replace(/-/g, '+').replace(/_/g, '/');
  const binario = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

export function paraBase64url(bytes: Uint8Array): string {
  let binario = '';
  for (const byte of bytes) binario += String.fromCharCode(byte);
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function juntar(...partes: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = partes.reduce((soma, parte) => soma + parte.length, 0);
  const saida = new Uint8Array(total);
  let posicao = 0;
  for (const parte of partes) {
    saida.set(parte, posicao);
    posicao += parte.length;
  }
  return saida;
}

/** Serviços de push aceitos como destino. A Edge faz POST no endpoint; aceitar qualquer endereço
 * transformaria a inscrição em requisição forjada a partir do servidor. Mesma lista do banco
 * (`identidade.inscricao_aparelho.endpoint`). */
const ENDPOINT_PUSH =
  /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]{1,63}\.notify\.windows\.com)\/[A-Za-z0-9._~:/?&=%+-]+$/;

export function endpointDePushAceito(endpoint: string): boolean {
  return endpoint.length <= 1024 && ENDPOINT_PUSH.test(endpoint);
}

export type ChaveVapid = Readonly<{ publica: string; privada: CryptoKey }>;

/** Importa o par VAPID: pública P-256 não comprimida (65 bytes) e privada (32 bytes), base64url. */
export async function importarChaveVapid(publica: string, privada: string): Promise<ChaveVapid> {
  const ponto = deBase64url(publica);
  const d = deBase64url(privada);
  if (ponto.length !== 65 || ponto[0] !== 4 || d.length !== 32)
    throw new Error('Chave VAPID inválida.');
  const chave = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: paraBase64url(ponto.slice(1, 33)),
      y: paraBase64url(ponto.slice(33, 65)),
      d: paraBase64url(d),
      ext: false,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  return Object.freeze({ publica, privada: chave });
}

/** Cabeçalho `Authorization` do VAPID para um endpoint. `contato` é `mailto:` ou `https:`. */
export async function cabecalhoVapid(
  endpoint: string,
  chave: ChaveVapid,
  contato: string,
  agoraSegundos = Math.floor(Date.now() / 1000),
): Promise<string> {
  const cabecalho = paraBase64url(codificador.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const corpo = paraBase64url(
    codificador.encode(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: agoraSegundos + 12 * 3600,
        sub: contato,
      }),
    ),
  );
  const assinatura = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    chave.privada,
    codificador.encode(`${cabecalho}.${corpo}`),
  );
  return `vapid t=${cabecalho}.${corpo}.${paraBase64url(new Uint8Array(assinatura))}, k=${chave.publica}`;
}

async function hkdf(
  sal: Uint8Array<ArrayBuffer>,
  material: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  bytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const chave = await crypto.subtle.importKey('raw', material, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: sal, info },
      chave,
      bytes * 8,
    ),
  );
}

export type Destino = Readonly<{ p256dh: string; segredo: string }>;

/** Cifra o conteúdo para o aparelho (um único registro `aes128gcm`). `efemera` e `sal` só são
 * passados por teste; em uso real são novos a cada mensagem. */
export async function cifrarConteudo(
  conteudo: Uint8Array,
  destino: Destino,
  opcoes: { efemera?: CryptoKeyPair; sal?: Uint8Array<ArrayBuffer> } = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const publicaAparelho = deBase64url(destino.p256dh);
  const segredo = deBase64url(destino.segredo);
  if (publicaAparelho.length !== 65 || segredo.length !== 16)
    throw new Error('Inscrição inválida.');
  if (conteudo.length > 3000) throw new Error('Conteúdo grande demais.');
  const efemera =
    opcoes.efemera ??
    ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair);
  const sal = opcoes.sal ?? crypto.getRandomValues(new Uint8Array(16));
  const chaveAparelho = await crypto.subtle.importKey(
    'raw',
    publicaAparelho,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const compartilhado = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: chaveAparelho },
      efemera.privateKey,
      256,
    ),
  );
  const publicaServidor = new Uint8Array(await crypto.subtle.exportKey('raw', efemera.publicKey));
  const ikm = await hkdf(
    segredo,
    compartilhado,
    juntar(codificador.encode('WebPush: info\0'), publicaAparelho, publicaServidor),
    32,
  );
  const cek = await hkdf(sal, ikm, codificador.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sal, ikm, codificador.encode('Content-Encoding: nonce\0'), 12);
  const chave = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // Delimitador 0x02: último (e único) registro, sem preenchimento.
  const cifrado = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce },
      chave,
      juntar(conteudo, new Uint8Array([2])),
    ),
  );
  const tamanhoRegistro = new Uint8Array([0, 0, 0x10, 0]); // 4096
  return juntar(
    sal,
    tamanhoRegistro,
    new Uint8Array([publicaServidor.length]),
    publicaServidor,
    cifrado,
  );
}

export type ResultadoEnvio = 'entregue' | 'vencida' | 'falhou';

/** Entrega uma mensagem. 404/410 significam inscrição vencida (RFC 8030 e serviços reais). */
export async function enviarPush(
  endpoint: string,
  corpo: Uint8Array<ArrayBuffer>,
  autorizacao: string,
  buscar: typeof fetch = fetch,
): Promise<ResultadoEnvio> {
  if (!endpointDePushAceito(endpoint)) return 'vencida';
  try {
    const resposta = await buscar(endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: autorizacao,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
        Urgency: 'normal',
      },
      body: corpo,
    });
    await resposta.body?.cancel().catch(() => undefined);
    if (resposta.status === 404 || resposta.status === 410) return 'vencida';
    return resposta.status >= 200 && resposta.status < 300 ? 'entregue' : 'falhou';
  } catch {
    return 'falhou';
  }
}
