import { expect, it } from 'vitest';
import {
  conferirAssinaturaProxy,
  derivarSegredoDaRegra,
  derivarSegredoDoPrefixo,
  variavelAssinaturaProxy,
} from './assinatura-proxy.ts';
import {
  assinarComoNetlify,
  fonteComSegredoProxy,
  regraFicticia,
  segredoProxyFicticio,
} from './assinatura-proxy.teste-apoio.ts';
import { criarFuncaoEdge } from './funcao-edge.ts';

/** A porta direta `https://<ref>.supabase.co/functions/v1/*` (design E8) só fica fechada se a
 * assinatura do rewrite for exigida e conferida de verdade. Cada negativo abaixo é um jeito
 * concreto de forjar ou reaproveitar o cabeçalho. */

const url = 'https://exemplo.invalid/functions/v1/regras-atendimento/api/regras-atendimento';
const comToken = (token: string) => new Request(url, { headers: { 'x-nf-sign': token } });

it('aceita o JWS que a Netlify assina com o segredo da regra (função + prefixo)', async () => {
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

const pedidoNoPadrao = (padrao: string, token: string) =>
  new Request(`https://exemplo.invalid/functions/v1/api${padrao}`, {
    headers: { 'x-nf-sign': token },
  });
const conferir = (padrao: string, token: string, funcao = 'api') =>
  conferirAssinaturaProxy(pedidoNoPadrao(padrao, token), fonteComSegredoProxy, {
    funcao,
    padrao,
    origem: regraFicticia.origem,
  });

it('a chave do prefixo vale para toda rota do prefixo, e só para a função dele', async () => {
  const doFinanceiro = await assinarComoNetlify(
    {},
    { regra: { funcao: 'api', padrao: '/api/financeiro/:id' } },
  );
  await expect(conferir('/api/financeiro/:id', doFinanceiro)).resolves.toBe('valida');
  await expect(conferir('/api/financeiro', doFinanceiro)).resolves.toBe('valida');
  await expect(conferir('/api/financeiro/turnos/:turno_id/valor', doFinanceiro)).resolves.toBe(
    'valida',
  );
  // Rota fora do prefixo: a chave de `/api/financeiro` não abre `/api/agenda` nem um prefixo
  // que só começa com o mesmo texto.
  await expect(conferir('/api/agenda/remarcacoes', doFinanceiro)).resolves.toBe('invalida');
  await expect(conferir('/api/financeiro-notas/:id', doFinanceiro)).resolves.toBe('invalida');
  await expect(conferir('/api/pacientes/:paciente_id/financeiro', doFinanceiro)).resolves.toBe(
    'invalida',
  );
  // Mesmo prefixo, outra Edge Function: a chave é de função + prefixo.
  await expect(conferir('/api/financeiro/:id', doFinanceiro, 'auth')).resolves.toBe('invalida');
});

it('durante a virada aceita a chave antiga por rota, e só para a própria rota', async () => {
  const regra = { funcao: 'api', padrao: '/api/financeiro/:id' };
  const legada = await assinarComoNetlify({}, { regra, legada: true });
  await expect(conferir('/api/financeiro/:id', legada)).resolves.toBe('valida');
  await expect(conferir('/api/financeiro/:id/historico', legada)).resolves.toBe('invalida');
  await expect(conferir('/api/agenda/:id', legada)).resolves.toBe('invalida');
  // Sem a assinatura certa, nenhuma das duas chaves ajuda.
  await expect(conferir('/api/financeiro/:id', 'a.b.c')).resolves.toBe('invalida');
  await expect(
    conferirAssinaturaProxy(
      new Request('https://exemplo.invalid/functions/v1/api/api/financeiro/1'),
      fonteComSegredoProxy,
      { ...regra, origem: regraFicticia.origem },
    ),
  ).resolves.toBe('invalida');
  // Vetor fixo, calculado com o código da main antes desta mudança (56d6b7e4): a chave por rota
  // que a produção usa hoje não pode mudar durante a virada.
  await expect(
    derivarSegredoDaRegra(segredoProxyFicticio, 'api', '/api/financeiro/:id'),
  ).resolves.toBe('29c6e00271c08139339c64e5025ce7b0d4c58244eb682fc02e82568503065b53');
  // O rótulo `v2` separa as chaves: a do prefixo `/api/busca` não é a da rota `/api/busca`.
  const comoRota = await derivarSegredoDaRegra(segredoProxyFicticio, 'api', '/api/busca');
  const comoPrefixo = await derivarSegredoDoPrefixo(segredoProxyFicticio, 'api', '/api/busca');
  expect(comoRota).not.toBe(comoPrefixo);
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
  // A chave de outro prefixo não abre este, mesmo numa rota que a função atende.
  const deOutroPrefixo = await assinarComoNetlify(
    {},
    { regra: { funcao: 'regras-atendimento', padrao: '/api/outro' } },
  );
  const outraRegra = await funcao(
    new Request(`${url}/outra`, { headers: { 'x-nf-sign': deOutroPrefixo } }),
  );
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
