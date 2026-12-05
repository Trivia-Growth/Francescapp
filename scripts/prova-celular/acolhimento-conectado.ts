/** Handlers HTTP nativos conectados ao Auth, PostgREST e PostgreSQL descartáveis. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import configuracao from '../../netlify/functions/configuracao-sistema.ts';
import regras from '../../netlify/functions/regras-atendimento.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { sessao } from '../paridade-edge/tipos.ts';

const supabaseUrl = 'http://127.0.0.1:55421';
assert.equal(process.env.FFCM_SUPABASE_URL, supabaseUrl);
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
assert.ok(anon && segredoJwt);
const ambiente = { supabaseUrl, anon, segredoJwt };
const origem = 'http://localhost:5173';
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const chave = 'ffcm.acolhimento.equipe.1';
const foto = readFileSync(
  'docs/auditoria-visual-2026-12/evidencias-acolhimento/retratos-ficticios/1.webp',
).toString('base64');
const ficha = [
  'autorizacao_externa_confirmada',
  'Lia de Exemplo',
  'Coordenação',
  '1',
  ...(foto.match(/.{1,200}/g) ?? []),
];
const sessoes = await Promise.all(
  [1, 2, 8].map(async (numero) => {
    const conta = await criarSessaoFicticia(ambiente, numero, {
      fluxo,
      metodoAuth: numero === 8 ? 'password' : 'oauth',
    });
    return { cookie: conta.cabecalhoCookie, 'x-fluxo': fluxo, 'x-sessao': sessao(numero) };
  }),
);
const [admin, profissional, familia] = sessoes;

const leitura = (parametro: string, headers?: HeadersInit) =>
  regras(new Request(`${origem}/api/regras-atendimento${parametro}`, { headers }));
const gravar = (headers: HeadersInit | undefined, valor: string[], versao: number) => {
  const cabecalhos = new Headers(headers);
  cabecalhos.set('origin', origem);
  cabecalhos.set('content-type', 'application/json');
  cabecalhos.set('x-chave-idempotencia', crypto.randomUUID());
  return configuracao(
    new Request(`${origem}/api/admin/configuracao-sistema`, {
      method: 'POST',
      headers: cabecalhos,
      body: JSON.stringify({ configuracao_chave: chave, valor, versao_esperada: versao }),
    }),
  );
};

async function dadosDaLeitura(parametro: string) {
  const resposta = await leitura(parametro, familia);
  assert.equal(resposta.status, 200, 'leitura da família dedicada');
  assert.equal(resposta.headers.get('cache-control'), 'private, no-store');
  return (await resposta.json()).dados as { chave: string; valor: unknown }[];
}

assert.equal((await leitura('?acolhimento=1')).status, 401, 'sem sessão');
assert.ok(
  !(await dadosDaLeitura('?acolhimento=1')).some(({ chave }) =>
    chave.startsWith('ffcm.acolhimento.'),
  ),
);
assert.equal(
  (await gravar(familia, ficha, 1)).status,
  401,
  'sessão familiar dedicada fora da rota administrativa',
);
assert.equal((await gravar(profissional, ficha, 1)).status, 403, 'Profissional não publica');
const entradaInvalida = await gravar(admin, ['retirado', ...ficha.slice(1)], 1);
assert.equal(entradaInvalida.status, 422, 'sem confirmação ou retirada válida');
assert.equal((await entradaInvalida.json()).erro.codigo, 'entrada_invalida');
const publicacao = await gravar(admin, ficha, 1);
assert.equal(publicacao.status, 200, 'Administrador publica');
assert.equal(
  (await publicacao.json()).dados.atualizado_por_usuario_id,
  '10000000-0000-4000-8000-000000000001',
);
assert.deepEqual(
  (await dadosDaLeitura('?acolhimento=1')).find((item) => item.chave === chave)?.valor,
  ficha,
);
assert.ok(
  !(await dadosDaLeitura('')).some((item) => item.chave === chave),
  'projeção legada preservada',
);
assert.equal((await gravar(admin, ['retirado'], 2)).status, 200, 'Administrador retira');
assert.ok(
  !(await dadosDaLeitura('?acolhimento=1')).some((item) => item.chave === chave),
  'retirada imediata',
);
console.log(
  'Acolhimento conectado: sessão dedicada, publicação, recusa, projeção legada e retirada confirmadas.',
);
