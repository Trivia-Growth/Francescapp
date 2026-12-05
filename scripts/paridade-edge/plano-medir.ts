import assert from 'node:assert/strict';
import { assinarCaminhoLocal, funcaoPublicada } from './assinatura-local.ts';
import type { Lote } from './tipos.ts';

const funcao = process.argv[2];
assert.match(funcao ?? '', /^[a-z-]+$/);
const base = process.env.FFCM_PROVA_EDGE_BASE;
const assinatura = process.env.FFCM_PROXY_ASSINATURA_MESTRA;
const origem = process.env.FFCM_APP_ORIGIN;
assert.ok(base && /^http:\/\/127\.0\.0\.1:\d+$/.test(base));
assert.ok(assinatura);
assert.match(origem ?? '', /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);

const { lote }: { lote: Lote } = await import(`./plano-${funcao}.ts`);
const { default: antiga } = await import(`../../netlify/functions/${lote.funcao}.ts`);
const caso =
  lote.casos.vigente?.find((item) => !item.pessoa && item.esperado === 200) ??
  lote.casos.vigente?.[0];
assert.ok(caso);
const metodo = caso.metodo ?? 'GET';
const caminho = caso.caminho;
const url = new URL(`${origem}${caminho}`);
const token = await assinarCaminhoLocal(lote.funcao, url, assinatura);
assert.ok(token);

async function medir(requisitar: () => Promise<Response>) {
  const inicio = performance.now();
  const resposta = await requisitar();
  await resposta.arrayBuffer();
  return { status: resposta.status, ms: Math.round(performance.now() - inicio) };
}

const anterior = [];
const nova = [];
for (let i = 0; i < 5; i++) {
  anterior.push(await medir(() => antiga(new Request(url, { method: metodo }))));
  nova.push(
    await medir(() =>
      fetch(`${base}/${funcaoPublicada(lote.funcao)}${caminho}`, {
        method: metodo,
        headers: { 'x-nf-sign': token },
      }),
    ),
  );
  assert.equal(nova[i]?.status, anterior[i]?.status, 'Status divergiu na medição local.');
}
// Os clientes da rota mantêm conexões ociosas. A amostra termina após gravar a saída.
process.stdout.write(`${JSON.stringify({ funcao, node: anterior, deno: nova })}\n`, () =>
  process.exit(0),
);
