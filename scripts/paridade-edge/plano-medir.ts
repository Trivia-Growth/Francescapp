import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import type { Lote } from './tipos.ts';

const funcao = process.argv[2];
assert.match(funcao ?? '', /^[a-z-]+$/);
const base = process.env.FFCM_PROVA_EDGE_BASE;
const assinatura = process.env.FFCM_PROXY_ASSINATURA;
assert.ok(base && /^http:\/\/127\.0\.0\.1:\d+$/.test(base));
assert.ok(assinatura);

const { lote }: { lote: Lote } = await import(`./plano-${funcao}.ts`);
const { default: antiga } = await import(`../../netlify/functions/${lote.funcao}.ts`);
const caso =
  lote.casos.vigente?.find((item) => !item.pessoa && item.esperado === 200) ??
  lote.casos.vigente?.[0];
assert.ok(caso);
const metodo = caso.metodo ?? 'GET';
const caminho = caso.caminho;
const codificar = (valor: unknown) => Buffer.from(JSON.stringify(valor)).toString('base64url');
const mensagem = [
  codificar({ alg: 'HS256', typ: 'JWT' }),
  codificar({
    iss: 'netlify',
    exp: Math.floor(Date.now() / 1000) + 60,
    deploy_context: 'production',
  }),
].join('.');
const token = `${mensagem}.${createHmac('sha256', assinatura).update(mensagem).digest('base64url')}`;

async function medir(requisitar: () => Promise<Response>) {
  const inicio = performance.now();
  const resposta = await requisitar();
  await resposta.arrayBuffer();
  return { status: resposta.status, ms: Math.round(performance.now() - inicio) };
}

const anterior = [];
const nova = [];
for (let i = 0; i < 5; i++) {
  anterior.push(
    await medir(() => antiga(new Request(`http://localhost:5173${caminho}`, { method: metodo }))),
  );
  nova.push(
    await medir(() =>
      fetch(`${base}/${funcao}${caminho}`, {
        method: metodo,
        headers: { 'x-nf-sign': token },
      }),
    ),
  );
  assert.equal(nova[i]?.status, anterior[i]?.status, 'Status divergiu na medição local.');
}
console.log(JSON.stringify({ funcao, node: anterior, deno: nova }));
