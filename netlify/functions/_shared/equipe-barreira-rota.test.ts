import { afterEach, expect, it, vi } from 'vitest';

// Banco confirmado sem a chave: o ambiente decide. Desde 05/12/2026 o banco fora desliga o
// módulo (falha fechada, `configuracao-servidor-falha.test.ts`); aqui se testa o roteamento.
vi.mock('./configuracao-servidor.ts', async (original) => ({
  ...(await original<typeof import('./configuracao-servidor.ts')>()),
  servicoAtivo: async (_pool: unknown, _chave: string, padraoAmbiente: boolean) => padraoAmbiente,
}));
vi.mock('./configurar-dependencias-nativas.ts', () => ({
  configurarDependenciasNativas: () => ({}),
}));
vi.mock('./compor-equipe-barreira-nativa.ts', () => ({
  comporBarreiraEquipeNativa: vi.fn(async (_request: Request, rota: string) =>
    Response.json({ rota }),
  ),
}));

import barreiraEquipe from '../barreira-equipe.ts';

afterEach(() => vi.unstubAllEnvs());
it('exige ativação específica para a barreira e escrita', async () => {
  vi.stubEnv('FFCM_BARREIRA_EQUIPE_ATIVADA', 'false');
  expect(
    (await barreiraEquipe(new Request('https://example.test/api/equipe/barreira'))).status,
  ).toBe(503);
});
it('encaminha cada operação ao handler correspondente', async () => {
  vi.stubEnv('FFCM_BARREIRA_EQUIPE_ATIVADA', 'true');
  for (const [caminho, metodo, rota] of [
    ['', 'GET', 'consultar'],
    ['/reservar', 'POST', 'reservar'],
    ['/encerrar', 'POST', 'encerrar'],
    ['/reconhecer', 'POST', 'reconhecer'],
  ]) {
    const resposta = await barreiraEquipe(
      new Request(`https://example.test/api/equipe/barreira${caminho}`, { method: metodo }),
    );
    expect(await resposta.json()).toEqual({ rota });
  }
  expect(
    (await barreiraEquipe(new Request('https://example.test/api/equipe/barreira/reservar'))).status,
  ).toBe(404);
});
