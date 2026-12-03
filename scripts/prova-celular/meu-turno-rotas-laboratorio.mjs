import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const servidor = new URL('../local/servidor-local.ts', import.meta.url).href;
const original = 'padroes: caminhos.map(casador),';
const wildcard = '/api/pacientes/:paciente_id/execucao-turno/*';

// O servidor local só interpreta :parametro. A configuração existente do
// handler declara também o wildcard da Netlify para os subcaminhos de execução.
registerHooks({
  load(url, contexto, carregar) {
    const resultado = carregar(url, contexto);
    if (url !== servidor) return resultado;
    const fonte = Buffer.from(resultado.source).toString('utf8');
    assert.equal(fonte.split(original).length, 2, 'O roteador do laboratório mudou.');
    return {
      ...resultado,
      source: fonte.replace(
        original,
        () => `padroes: caminhos.map((padrao) =>
          padrao === ${JSON.stringify(wildcard)}
            ? new RegExp(casador(padrao.slice(0, -2)).source.slice(0, -1) + '/.+$')
            : casador(padrao)),`,
      ),
    };
  },
});
