import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { turnoExecucaoHttp } from '../../../packages/contracts/src/turno-execucao-http.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import * as funcao from '../turno-execucao.ts';
import { tabelaEncaminhamentoApi } from './encaminhamento-api.ts';

it('encaminha todos os subcaminhos de execução publicados no contrato, com chave por padrão', () => {
  // O wildcard legado escondia a ausência de caminhos novos. O corte requer uma regra assinada
  // para cada padrão, inclusive os subcaminhos de medicação, localização e anexos.
  const esperados = [
    ...new Set(Object.values(turnoExecucaoHttp).map((rota) => rota.caminho)),
  ].sort();
  const rotas = tabelaEncaminhamentoApi.filter((rota) => rota.funcao === 'turno-execucao');
  const tabela = rotas.map((rota) => rota.padrao).sort();
  const indice = readFileSync(
    new URL('../../../supabase/functions/turno-execucao/index.ts', import.meta.url),
    'utf8',
  );
  const declarados = Array.from(indice.matchAll(/'(\/api\/pacientes\/[^']+)'/g), (m) => m[1]);
  expect(tabela).toEqual(esperados);
  expect(declarados.sort()).toEqual(esperados);
  // Sem `config` exportado, nenhum caminho fica na Netlify (corte completo).
  const config = (funcao as { config?: { path: string[] } }).config ?? { path: [] };
  expect(config.path.filter((padrao: string) => !padrao.endsWith('/*')).sort()).toEqual(
    rotas
      .filter((rota) => rota.destino === 'netlify')
      .map((rota) => rota.padrao)
      .sort(),
  );
  if (rotas.some((rota) => rota.destino !== 'netlify'))
    expect(config.path).not.toContain('/api/pacientes/:paciente_id/execucao-turno/*');
});

it('dá precedência à escala ao casar o segmento estático sobre o parâmetro de turno', () => {
  const padroes = tabelaEncaminhamentoApi
    .filter((rota) => rota.funcao === 'turnos' || rota.funcao === 'ficha-plantao')
    .map(({ padrao }) => padrao);
  expect(casarCaminho(padroes, '/api/pacientes/p/turnos/escala/ficha-plantao')?.padrao).toBe(
    '/api/pacientes/:paciente_id/turnos/escala/:escala_id',
  );
});
