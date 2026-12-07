#!/usr/bin/env node
// Item 36: gera um par VAPID novo (P-256) e a chave de despacho, para o release acrescentar como
// secrets da Edge. Imprime só no terminal de quem roda; nada é gravado em arquivo nem enviado.
// Uso: node scripts/gerar-chaves-vapid.mjs
import { webcrypto } from 'node:crypto';

const b64url = (bytes) => Buffer.from(bytes).toString('base64url');
const par = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
]);
const publica = b64url(new Uint8Array(await webcrypto.subtle.exportKey('raw', par.publicKey)));
const { d } = await webcrypto.subtle.exportKey('jwk', par.privateKey);
const despacho = b64url(webcrypto.getRandomValues(new Uint8Array(32)));

console.log(`FFCM_PUSH_VAPID_PUBLICA=${publica}`);
console.log(`FFCM_PUSH_VAPID_PRIVADA=${d}`);
console.log(`FFCM_PUSH_DESPACHO_CHAVE=${despacho}`);
console.error(
  '\nAcrescente os três como secrets da Edge e a mesma chave de despacho no Vault ' +
    '(ffcmapp.push.despacho_chave). Não substitua secrets existentes.',
);
