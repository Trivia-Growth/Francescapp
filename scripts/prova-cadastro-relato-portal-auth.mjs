import assert from 'node:assert/strict';

const atores = [
  'familia_a',
  'familia_b',
  'cm_titular',
  'profissional_vinculado',
  'familia_a_nova_sessao',
];
const fases = ['desligada', 'ligada'];
const statusAuth = [400, 401, 403, 404, 408, 409, 422, 429, 500, 502, 503, 504];
const codigosAuth = [
  'bad_jwt',
  'no_authorization',
  'session_not_found',
  'user_not_found',
  'validation_failed',
  'unexpected_failure',
  'request_timeout',
  'refresh_token_not_found',
  'refresh_token_already_used',
];

export async function conferirAdmissaoAuth({ ator, fase, usuarioEsperado, cookies, admitir }) {
  assert.ok(atores.includes(ator) && fases.includes(fase), '[TESTE] Rótulo de admissão inválido.');
  let aceito = false;
  let status = 0;
  let codigo = 'excecao_sdk';
  let identidadeConfere = false;
  try {
    const { data, error } = await admitir();
    aceito = !error;
    status = statusAuth.includes(error?.status) ? error.status : 0;
    codigo = aceito ? 'ok' : codigosAuth.includes(error.code) ? error.code : 'outro';
    identidadeConfere = data?.user?.id === usuarioEsperado;
  } catch {
    // A exceção pode carregar os dados usados pelo SDK. Emitir só o código fixo.
  }
  const cookiePresente = cookies.size > 0;
  // Stdout antes da asserção mantém uma linha coletável mesmo se a prova sair com 1.
  console.log(
    `[TESTE] HTTP_AUTH_FIXTURE ator=${ator} fase=${fase} status=${status} codigo=${codigo} identidade_confere=${identidadeConfere} cookie_presente=${cookiePresente}`,
  );
  assert.ok(
    aceito && identidadeConfere && cookiePresente,
    '[TESTE] A admissão Auth da fixture falhou.',
  );
}
