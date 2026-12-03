import type { Pool } from 'pg';
import { afterEach, expect, it, vi } from 'vitest';
import { comporPacientesNativo } from './compor-pacientes-nativo.ts';

/* Leitura antecipada (web/api.ts, `anteciparLeitura`): a aba guarda o id da sessão, inclusive
 * no modo Google (`sessao-google`), e o envia em `x-sessao` antes de `/api/sessao` responder.
 * O id não é credencial. Esta prova fixa isso no servidor: um id bem formado, exatamente o
 * que a aba guardaria, sem o cookie da sessão, é recusado antes do cofre e de qualquer RPC. */
afterEach(() => vi.unstubAllGlobals());

// As duas leituras que a recarga antecipa (`anteciparAbertura` em web/main.ts): a página da
// carteira (com ou sem a fila de pendências, mesma rota) e o resumo de "Seu dia", que tem
// autorização própria (`leituras-carteira`).
it.each([
  ['carteira', '/api/pacientes?limite=25&filtro_pendencia=abertas'],
  ['leituras-carteira', '/api/pacientes/resumo'],
] as const)(
  '%s: id de sessão válido em x-sessao, sem cookie, é recusado sem consultar o banco',
  async (rota, caminho) => {
    const pedidos: string[] = [];
    vi.stubGlobal('fetch', async (alvo: RequestInfo | URL) => {
      pedidos.push(String(alvo instanceof Request ? alvo.url : alvo));
      return new Response(null, { status: 500 });
    });
    const resposta = await comporPacientesNativo(
      new Request(`https://app.example.test${caminho}`, {
        headers: { 'x-sessao': '20000000-0000-4000-8000-000000000001' },
      }),
      rota,
      {
        fonte: {
          FFCM_SUPABASE_URL: 'https://projeto-ficticio.supabase.co',
          FFCM_SUPABASE_ANON_KEY: 'chave-publica',
          FFCM_APP_ORIGIN: 'https://app.example.test',
        },
        // Sem pool: se a recusa não viesse antes, o cofre quebraria o teste.
        pool: undefined as unknown as Pool,
        referencias: {
          keyIdAtiva: 'v1',
          referenciasCifra: { v1: 'cifra' },
          referenciaHmac: 'hmac',
        },
        keyIdAtestado: 'v1',
      },
    );
    expect(resposta.status).toBe(401);
    expect(resposta.headers.getSetCookie()).toEqual([]);
    expect(pedidos.filter((url) => url.includes('/rest/v1/rpc/'))).toEqual([]);
  },
);
