import { expect, it } from 'vitest';
import { criarCicloAcesso } from './ciclo-acesso.ts';

it('mantém nova concessão bloqueada após recarga e resposta incerta até reconciliar', async () => {
  const id = 'a0000000-0000-4000-8000-000000000001';
  let epoca = 1;
  let reserva: string | null = null;
  let recibo: string | null = null;
  const portas = {
    identidadeAtual: () => ({ usuario_id: id, session_id: id }),
    consultar: async () => ({
      epoca,
      reserva: reserva ? { id: reserva, estado: 'aberta' } : null,
      resultado_pendente: recibo
        ? {
            recibo_id: recibo,
            reserva_id: id,
            resultado: 'cancelada',
            acao: 'conceder',
            versao_esperada: null,
            paciente_id: id,
            acesso_id: null,
          }
        : null,
    }),
    reservar: async (entrada: { reserva_id: string }) => {
      reserva = entrada.reserva_id;
      return 'aberta';
    },
    criar: async () => {
      throw new Error('resposta perdida');
    },
    revogar: async () => {
      throw new Error('resposta perdida');
    },
    encerrar: async (entrada: { comando_id: string }) => {
      if (!reserva) {
        epoca++;
        return 'vazia';
      }
      reserva = null;
      recibo = entrada.comando_id;
      epoca++;
      return 'cancelada';
    },
    reconhecer: async () => {
      recibo = null;
      return 'reconhecido';
    },
  };
  const primeiro = criarCicloAcesso(portas, () => id);
  await primeiro.consultar();
  await primeiro.encerrar();
  await primeiro.consultar();
  primeiro.liberar();
  await expect(primeiro.criar(id, { usuario_id: id, motivo: 'Motivo fictício' })).rejects.toThrow();
  const recarregado = criarCicloAcesso(portas, () => id);
  await recarregado.consultar();
  await expect(
    recarregado.criar(id, { usuario_id: id, motivo: 'Motivo fictício' }),
  ).rejects.toThrow('Acesso bloqueado');
  await recarregado.encerrar();
  await recarregado.consultar();
  await recarregado.reconhecer();
  await recarregado.consultar();
  expect(() => recarregado.liberar()).not.toThrow();
});

it('bloqueia revogação após recarga até encerramento e reconhecimento', async () => {
  const id = 'a0000000-0000-4000-8000-000000000001';
  let epoca = 1;
  let reserva = false;
  let recibo = false;
  const portas = {
    identidadeAtual: () => ({ usuario_id: id, session_id: id }),
    consultar: async () => ({
      epoca,
      reserva: reserva ? { id, estado: 'aberta' } : null,
      resultado_pendente: recibo
        ? {
            recibo_id: id,
            reserva_id: id,
            resultado: 'cancelada',
            acao: 'revogar',
            paciente_id: id,
            acesso_id: id,
            versao_esperada: 1,
          }
        : null,
    }),
    reservar: async () => {
      reserva = true;
      return 'aberta';
    },
    criar: async () => ({}),
    revogar: async () => {
      throw new Error('resposta perdida');
    },
    encerrar: async () => {
      epoca++;
      if (!reserva) return 'vazia';
      reserva = false;
      recibo = true;
      return 'cancelada';
    },
    reconhecer: async () => {
      recibo = false;
      return 'reconhecido';
    },
  };
  const primeiro = criarCicloAcesso(portas, () => id);
  await primeiro.consultar();
  await primeiro.encerrar();
  await primeiro.consultar();
  primeiro.liberar();
  await expect(
    primeiro.revogar(id, id, { motivo: 'Motivo fictício', versao_esperada: 1 }),
  ).rejects.toThrow();
  const recarregado = criarCicloAcesso(portas, () => id);
  await recarregado.consultar();
  await expect(
    recarregado.revogar(id, id, { motivo: 'Motivo fictício', versao_esperada: 1 }),
  ).rejects.toThrow('Acesso bloqueado');
  await recarregado.encerrar();
  await recarregado.consultar();
  await recarregado.reconhecer();
  await recarregado.consultar();
  expect(() => recarregado.liberar()).not.toThrow();
});

// J4b: no caminho do CM o banco só aceita ids derivados; o ciclo usa a porta para a reserva,
// o vínculo e o comando de encerramento, e nunca o gerador aleatório nesses três lugares.
it('usa ids derivados na reserva, no vínculo e no encerramento quando a porta existe', async () => {
  const eu = 'a0000000-0000-4000-8000-000000000001';
  const caso = 'b0000000-0000-4000-8000-000000000002';
  const colega = 'c0000000-0000-4000-8000-000000000003';
  const derivado = (partes: readonly string[]) => {
    const tipo = { reserva: 'd', acesso: 'e', comando: 'f' }[partes[0] as string] ?? '0';
    return `${tipo}0000000-0000-4000-8000-00000000000${partes.length}`;
  };
  const chamadas: string[][] = [];
  let epoca = 1;
  let reserva: string | null = null;
  const enviados: Record<string, string> = {};
  const portas = {
    identidadeAtual: () => ({ usuario_id: eu, session_id: eu }),
    consultar: async () => ({
      epoca,
      reserva: reserva ? { id: reserva, estado: 'confirmada' } : null,
      resultado_pendente: null,
    }),
    reservar: async (entrada: { reserva_id: string }) => {
      reserva = entrada.reserva_id;
      enviados.reserva = entrada.reserva_id;
      return 'aberta';
    },
    criar: async (entrada: { entrada: { acesso_id: string } }) => {
      enviados.acesso = entrada.entrada.acesso_id;
      return { id: entrada.entrada.acesso_id, versao: 1 };
    },
    revogar: async () => {
      throw new Error('não usado');
    },
    encerrar: async (entrada: { comando_id: string }) => {
      enviados.comando = entrada.comando_id;
      reserva = null;
      epoca++;
      return 'vazia';
    },
    reconhecer: async () => 'reconhecido',
    derivarId: async (partes: readonly string[]) => {
      chamadas.push([...partes]);
      return derivado(partes);
    },
  };
  const ciclo = criarCicloAcesso(portas, () => {
    throw new Error('gerador aleatório usado onde o banco exige id derivado');
  });
  await ciclo.consultar();
  await ciclo.encerrar();
  await ciclo.consultar();
  ciclo.liberar();
  // A chave de idempotência continua aleatória: só ela pode vir do gerador.
  const comChave = criarCicloAcesso(portas, () => 'a0000000-0000-4000-8000-0000000000aa');
  await comChave.consultar();
  await comChave.encerrar();
  await comChave.consultar();
  comChave.liberar();
  await comChave.criar(caso, { usuario_id: colega, motivo: 'Motivo fictício' });
  expect(chamadas.map((partes) => partes[0])).toEqual(['comando', 'comando', 'reserva', 'acesso']);
  expect(chamadas[2]).toEqual(['reserva', eu, caso, '3', 'conceder', '']);
  expect(chamadas[3]).toEqual(['acesso', eu, caso, colega, 'a0000000-0000-4000-8000-0000000000aa']);
  expect(enviados.reserva).toBe(derivado(chamadas[2] ?? []));
  expect(enviados.acesso).toBe(derivado(chamadas[3] ?? []));
});
