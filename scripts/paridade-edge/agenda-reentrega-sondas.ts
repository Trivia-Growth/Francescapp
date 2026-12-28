import assert from 'node:assert/strict';
import { estadoAgendaEspelhoSchema } from '../../packages/contracts/src/agenda-operacao.ts';

const callback = '/api/agenda/google/callback';
const state = 's'.repeat(43);
const formatoCookie = `cabecalho..${'n'.repeat(16)}.conteudo.${'t'.repeat(22)}`;
const cookiePessoal = `__Host-ffcm-agenda-importacao=${formatoCookie}`;
const cookieInstitucional = `__Host-ffcm-agenda-institucional=${formatoCookie}`;

export const callbacksFrios = [
  [callback, { 'x-ffcm-agenda-importacao': '1' }, 503],
  [`${callback}?state=importar_invalido`, {}, 503],
  [`${callback}?state=legado&state=importar_invalido`, {}, 503],
  [callback, { 'x-ffcm-agenda-importacao': '1', 'x-ffcm-agenda-institucional': '1' }, 403],
  [`${callback}?state=importar_${state}`, {}, 503],
  [`${callback}?state=importar_${state}`, { cookie: cookieInstitucional }, 503],
  [`${callback}?state=espelho_${state}`, {}, 503],
  [`${callback}?state=espelho_${state}`, { cookie: cookiePessoal }, 503],
  [`${callback}?state=${state}`, {}, 503],
  [`${callback}?state=${state}`, { cookie: cookiePessoal }, 503],
] as const;

function conferirSemCache(resposta: Response) {
  assert.equal(resposta.headers.get('cache-control'), 'private, no-store');
  assert.equal(resposta.headers.get('location'), null);
  assert.equal(resposta.headers.get('set-cookie'), null);
}

export async function conferirCallback(resposta: Response, esperado: 403 | 503) {
  assert.equal(resposta.status, esperado);
  conferirSemCache(resposta);
  assert.equal(
    (await resposta.json()).erro?.codigo,
    esperado === 403 ? 'sem_permissao' : 'servico_indisponivel',
  );
}

export async function conferirEstadoInstitucional(resposta: Response) {
  assert.equal(resposta.status, 200);
  conferirSemCache(resposta);
  const resumo = estadoAgendaEspelhoSchema.parse(await resposta.json());
  assert.equal(resumo.conectada, false);
}

export async function conferirConsentimentoInstitucional(resposta: Response, esperado: 401 | 503) {
  assert.equal(resposta.status, esperado);
  conferirSemCache(resposta);
  // O handler de consentimento retorna corpo vazio. Uma falha anterior de composição tem envelope JSON.
  assert.equal(await resposta.text(), '', 'resposta não veio do handler de consentimento');
}

export function conferirTraceAgenda(trace: string, fase: 'fria' | 'positiva') {
  const destinos = { auth: 0, d8: 0 };
  for (const linha of trace.split('\n').filter((parte) => parte.includes('sa_family=AF_INET'))) {
    const porta = linha.match(/sin6?_port=htons\((\d+)\)/)?.[1];
    assert.match(linha, /(?:inet_addr\("127\.0\.0\.1"\)|"::(?:ffff:127\.0\.0\.1|1)")/);
    assert.ok(porta === '55461' || porta === '55465', 'destino inesperado no trace Deno');
    destinos[porta === '55461' ? 'auth' : 'd8']++;
  }
  if (fase === 'fria')
    assert.deepEqual(destinos, { auth: 0, d8: 0 }, 'callback frio abriu conexão IP');
  else assert.ok(destinos.auth > 0 && destinos.d8 > 0, 'trace positivo deve observar Auth e D8');
  return destinos;
}
