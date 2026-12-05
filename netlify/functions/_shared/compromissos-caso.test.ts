// J5/J6: a rota recusa antes de qualquer dependência o que não é contrato (método, caminho,
// filtros e sessão). O alcance por vínculo é provado no banco (compromissos_caso_local.sql).
import { expect, it, vi } from 'vitest';
import { atenderCompromissosCaso } from './compromissos-caso.ts';

const sessao = '10000000-0000-4000-8000-000000000001';
const caso = '10000000-0000-4000-8000-000000000002';
const base = 'https://app.example.test';

it.each([
  ['DELETE', '/api/agenda/compromissos', 404],
  ['GET', '/api/agenda/compromissos/10000000-0000-4000-8000-000000000003', 404],
  ['POST', '/api/agenda/remarcacoes', 404],
  ['POST', `/api/familiar/pacientes/nao-uuid/compromissos/${caso}/remarcacao`, 404],
  ['GET', '/api/agenda/compromissos?inicio=2026-12-01T00:00:00Z&fim=2027-02-01T00:00:00Z', 422],
  ['GET', '/api/agenda/remarcacoes?x=1', 422],
])('%s %s responde %i sem chamar o servidor', async (metodo, caminho, status) => {
  const dependencias = vi.fn();
  const resposta = await atenderCompromissosCaso(
    new Request(`${base}${caminho}`, { method: metodo, headers: { 'x-sessao': sessao } }),
    dependencias,
  );
  expect(resposta.status).toBe(status);
  expect(dependencias).not.toHaveBeenCalled();
});

it('exige a sessão no cabeçalho', async () => {
  const dependencias = vi.fn();
  const resposta = await atenderCompromissosCaso(
    new Request(`${base}/api/agenda/remarcacoes`),
    dependencias,
  );
  expect(resposta.status).toBe(401);
  expect(dependencias).not.toHaveBeenCalled();
});
