import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

// O comparador de caminhos do servidor local trata o wildcard como literal.
// O handler real é mantido e recebe o caminho individual da prova.
assert.equal(process.env.FFCM_APP_ORIGIN, 'http://localhost:56827');
assert.equal(process.env.FFCM_SUPABASE_URL, 'http://127.0.0.1:56821');
assert.equal(process.env.FFCM_INTEGRACOES_SIMULADAS, '1');
const rotas = pathToFileURL(resolve('netlify/functions/pacientes.ts')).href;
const ponto = "    '/api/familiar/pacientes/*',";
const individual = "    '/api/familiar/pacientes/:paciente_id',";

registerHooks({
  load(url, contexto, carregar) {
    const resultado = carregar(url, contexto);
    if (url !== rotas) return resultado;
    const fonte = Buffer.from(resultado.source).toString('utf8');
    if (fonte.includes(individual)) return resultado;
    assert.equal(fonte.split(ponto).length, 2, 'A tabela de roteamento local mudou.');
    return { ...resultado, source: fonte.replace(ponto, individual) };
  },
});
