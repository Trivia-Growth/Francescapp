import { expect, it } from 'vitest';
import { conferirAssinaturaProxy, variavelAssinaturaProxy } from './assinatura-proxy.ts';
import {
  assinarComoNetlify,
  fonteComSegredoProxy,
  regraFicticia,
} from './assinatura-proxy.teste-apoio.ts';
import { criarFuncaoEdge } from './funcao-edge.ts';

/** A porta direta `https://<ref>.supabase.co/functions/v1/*` (design E8) só fica fechada se a
 * assinatura do rewrite for exigida e conferida de verdade. Cada negativo abaixo é um jeito
 * concreto de forjar ou reaproveitar o cabeçalho. */

const url = 'https://exemplo.invalid/functions/v1/regras-atendimento/api/regras-atendimento';
const comToken = (token: string) => new Request(url, { headers: { 'x-nf-sign': token } });

it('aceita o JWS que a Netlify assina com o segredo da regra', async () => {
  await expect(
    conferirAssinaturaProxy(
      comToken(await assinarComoNetlify()),
      fonteComSegredoProxy,
      regraFicticia,
    ),
  ).resolves.toBe('valida');
});

it('recusa assinatura ausente, segredo errado, alg trocado, emissor errado e token expirado', async () => {
  const agora = Math.floor(Date.now() / 1000);
  const forjados = [
    new Request(url),
    comToken(
      await assinarComoNetlify({}, { segredo: 'outro-segredo-ficticio-tambem-com-32-caracteres' }),
    ),
    comToken(await assinarComoNetlify({}, { cabecalho: { alg: 'none' } })),
    comToken(await assinarComoNetlify({}, { cabecalho: { alg: 'HS512' } })),
    comToken(await assinarComoNetlify({ iss: 'outro' })),
    comToken(await assinarComoNetlify({ exp: agora - 120 })),
    comToken(await assinarComoNetlify({ exp: agora + 631 })),
    comToken(await assinarComoNetlify({ exp: agora + 60.25 })),
    comToken(await assinarComoNetlify({ exp: undefined })),
    comToken(await assinarComoNetlify({ site_url: 'https://outro-site.netlify.app' })),
    // Deploy preview, branch ou contexto ausente não alcançam a função de produção.
    comToken(await assinarComoNetlify({ deploy_context: 'deploy-preview' })),
    comToken(await assinarComoNetlify({ deploy_context: 'branch-deploy' })),
    comToken(await assinarComoNetlify({ deploy_context: undefined })),
    comToken('a.b'),
    comToken('###.###.###'),
  ];
  for (const pedido of forjados)
    await expect(
      conferirAssinaturaProxy(pedido, fonteComSegredoProxy, regraFicticia, agora * 1000),
    ).resolves.toBe('invalida');
});

it('recusa a chave de preview mesmo com os metadados de produção', async () => {
  const preview = comToken(
    await assinarComoNetlify({}, { segredo: 'segredo-ficticio-exclusivo-do-preview' }),
  );
  await expect(conferirAssinaturaProxy(preview, fonteComSegredoProxy, regraFicticia)).resolves.toBe(
    'invalida',
  );
});

it('sem segredo configurado, ou com segredo curto, não aceita nada (falha fechada)', async () => {
  const pedido = comToken(await assinarComoNetlify());
  await expect(conferirAssinaturaProxy(pedido, {}, regraFicticia)).resolves.toBe('sem_segredo');
  await expect(
    conferirAssinaturaProxy(pedido, { [variavelAssinaturaProxy]: 'curto' }, regraFicticia),
  ).resolves.toBe('sem_segredo');
});

it('chamada direta sem assinatura não alcança a composição e não revela a função', async () => {
  let alcancou = false;
  const outroPadrao = '/api/regras-atendimento/outra';
  const funcao = criarFuncaoEdge(
    {
      nome: 'regras-atendimento',
      caminhos: [regraFicticia.padrao, outroPadrao],
      atender: (pedido) => {
        alcancou = true;
        expect(pedido.headers.has('x-nf-sign')).toBe(false);
        return Promise.resolve(new Response(null, { status: 204 }));
      },
    },
    fonteComSegredoProxy,
  );
  const direta = await funcao(new Request(url, { headers: { apikey: 'chave-anon-ficticia' } }));
  const token = await assinarComoNetlify();
  const headers = { 'x-nf-sign': token };
  // Mesmo envelope de caminho desconhecido: quem chama direto não distingue os dois casos.
  const desconhecido = await funcao(
    new Request('https://exemplo.invalid/functions/v1/regras-atendimento/api/outro', { headers }),
  );
  const outraRegra = await funcao(new Request(`${url}/outra`, { headers }));
  expect(direta.status).toBe(404);
  expect(direta.status).toBe(desconhecido.status);
  expect(outraRegra.status).toBe(404);
  expect((await direta.json()).erro).toEqual((await desconhecido.json()).erro);
  expect(alcancou).toBe(false);

  const assinada = await funcao(comToken(token));
  expect(assinada.status).toBe(204);
  expect(alcancou).toBe(true);

  const semSegredo = criarFuncaoEdge(
    {
      nome: 'regras-atendimento',
      caminhos: ['/api/regras-atendimento'],
      atender: () => {
        throw new Error('sem segredo a composição não pode ser alcançada');
      },
    },
    { FFCM_APP_ORIGIN: regraFicticia.origem },
  );
  expect((await semSegredo(comToken(token))).status).toBe(503);
});
