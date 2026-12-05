import { beforeEach, expect, it, vi } from 'vitest';
import { clienteConsultas, esquecerConsultas, leituraPorSessao } from './consultas.js';

/* Revisão do #85: a troca de identidade é conferida a cada consulta, não só quando a
 * leitura é criada; e esquecer a leitura de uma identidade antiga não apaga a atual. */
const contaA = { usuario_id: 'a', session_id: 'a1' };
const contaB = { usuario_id: 'b', session_id: 'b1' };
const chaves = () =>
  clienteConsultas
    .getQueryCache()
    .getAll()
    .map((q) => q.queryKey);

beforeEach(() => esquecerConsultas());

it('consultar depois de outra identidade passar pelo cache apaga o que é dela', async () => {
  const deA = leituraPorSessao(contaA, ['recurso'], vi.fn().mockResolvedValue('de A'));
  const deB = leituraPorSessao(contaB, ['recurso'], vi.fn().mockResolvedValue('de B'));
  await deB.consultar();
  expect(chaves()).toEqual([['sessao', 'b', 'b1', 'recurso']]);
  await deA.consultar();
  expect(chaves()).toEqual([['sessao', 'a', 'a1', 'recurso']]);
  expect(deB.leitura.retida()).toBeUndefined();
});

it('descartar a leitura de uma identidade antiga não apaga a da atual', async () => {
  const deA = leituraPorSessao(contaA, ['recurso'], vi.fn().mockResolvedValue('de A'));
  const deB = leituraPorSessao(contaB, ['recurso'], vi.fn().mockResolvedValue('de B'));
  await deB.consultar();
  deA.leitura.descartar();
  expect(deB.leitura.retida()).toBe('de B');
});

/* Item 5 do plano de otimização de 03/12/2026: leitura não clínica com `staleTime` de 30 s.
 * A mesma conta não volta ao servidor dentro da janela; outra conta nunca recebe o guardado,
 * mesmo dentro dela, e a primeira volta a consultar depois que a outra passou. */
it('staleTime poupa a releitura da mesma conta, nunca a de outra', async () => {
  const lerA = vi.fn().mockResolvedValue('de A');
  const lerB = vi.fn().mockResolvedValue('de B');
  const deA = () => leituraPorSessao(contaA, ['equipe'], lerA, 60_000, 30_000);
  await deA().consultar();
  await expect(deA().consultar()).resolves.toBe('de A');
  expect(lerA).toHaveBeenCalledTimes(1);
  await expect(
    leituraPorSessao(contaB, ['equipe'], lerB, 60_000, 30_000).consultar(),
  ).resolves.toBe('de B');
  await expect(deA().consultar()).resolves.toBe('de A');
  expect(lerA).toHaveBeenCalledTimes(2);
});
