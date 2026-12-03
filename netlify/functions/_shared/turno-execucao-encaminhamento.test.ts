import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { turnoExecucaoHttp } from '../../../packages/contracts/src/turno-execucao-http.ts';
import { config } from '../turno-execucao.ts';
import { tabelaEncaminhamentoApi } from './encaminhamento-api.ts';

it('encaminha todos os subcaminhos de execução publicados no contrato, com chave por padrão', () => {
  // O wildcard legado escondia a ausência de caminhos novos. O corte requer uma regra assinada
  // para cada padrão, inclusive os subcaminhos de medicação, localização e anexos.
  const esperados = [
    ...new Set(Object.values(turnoExecucaoHttp).map((rota) => rota.caminho)),
  ].sort();
  const tabela = tabelaEncaminhamentoApi
    .filter((rota) => rota.funcao === 'turno-execucao')
    .map((rota) => rota.padrao)
    .sort();
  const indice = readFileSync(
    new URL('../../../supabase/functions/turno-execucao/index.ts', import.meta.url),
    'utf8',
  );
  const declarados = Array.from(indice.matchAll(/'(\/api\/pacientes\/[^']+)'/g), (m) => m[1]);
  expect(tabela).toEqual(esperados);
  expect(declarados.sort()).toEqual(esperados);
  expect(config.path.filter((padrao) => !padrao.endsWith('/*')).sort()).toEqual(esperados);
});
