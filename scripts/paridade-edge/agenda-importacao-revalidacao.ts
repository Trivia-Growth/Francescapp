import assert from 'node:assert/strict';
import { criarRotaAgendaGoogle } from '../../netlify/functions/_shared/rota-agenda-google.ts';
import type { ClienteCofrePostgres } from '../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../supabase/functions/_shared/configuracao.ts';
import { configurarDependenciasEdge } from '../../supabase/functions/_shared/edge/dependencias-edge.ts';
import { criarFuncaoEdge } from '../../supabase/functions/_shared/edge/funcao-edge.ts';
import { assinarCaminhoLocal } from './assinatura-local.ts';

const caminho = '/api/agenda/google/importacao';

/** O runtime de teste usa o mesmo Auth, borda assinada e Supavisor. A barreira fica no cliente
 * de teste, depois de COMMIT e fechamento da primeira conexão, sem manter locks do titular. */
export async function abrirListaNaFixture(
  fonte: FonteDeConfiguracao,
  cabecalhos: HeadersInit,
  dados: object,
  depoisDoPrimeiroCommit?: () => Promise<void>,
) {
  const origem = fonte.FFCM_APP_ORIGIN ?? '';
  let leituras = 0;
  let commits = 0;
  const rota = criarRotaAgendaGoogle(fonte, (fonteAtual) => {
    const deps = configurarDependenciasEdge(fonteAtual);
    return {
      ...deps,
      pool: {
        ...deps.pool,
        async connect() {
          const cliente = await deps.pool.connect();
          let leitura = false;
          let confirmouLeitura = false;
          const query: ClienteCofrePostgres['query'] = (async (sql: string, args?: unknown[]) => {
            if (sql.startsWith('with leitura as materialized')) {
              leituras++;
              leitura = true;
            }
            const resultado = await cliente.query(sql, args);
            confirmouLeitura ||= leitura && sql === 'COMMIT';
            return resultado;
          }) as ClienteCofrePostgres['query'];
          return {
            query,
            async release(descartar) {
              await cliente.release(descartar);
              if (confirmouLeitura && ++commits === 1) await depoisDoPrimeiroCommit?.();
            },
          };
        },
      },
    };
  });
  const edge = criarFuncaoEdge(
    { nome: 'agenda-google', caminhos: [caminho], atender: rota },
    fonte,
  );
  const assinatura = await assinarCaminhoLocal(
    'agenda-google',
    new URL(caminho, origem),
    fonte.FFCM_PROXY_ASSINATURA_MESTRA ?? '',
  );
  assert.ok(assinatura);
  const headers = new Headers(cabecalhos);
  headers.set('origin', origem);
  headers.set('content-type', 'application/json');
  headers.set('x-nf-sign', assinatura);
  const resposta = await edge(
    new Request(`http://127.0.0.1/agenda-google${caminho}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(dados),
    }),
  );
  return { resposta, leituras, commits };
}
