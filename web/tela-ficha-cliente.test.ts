import { expect, it, vi } from 'vitest';
import type { BlocosFicha, TelaFicha } from '../packages/contracts/src/tela-ficha.js';
import { FalhaApi } from './api.js';
import {
  criarTelaFichaSobDemanda,
  lerAberturaFichaProfissional,
  type PortasTelaFicha,
} from './tela-ficha-cliente.js';

// bff-ficha: cada bloco lê a sua parte da tela uma vez; a rota antiga do bloco é a reserva.
const caso = '40000000-0000-4000-8000-000000000031';

function tela(blocos: Record<string, unknown>): TelaFicha {
  return {
    versao: 1,
    paciente_id: caso,
    perfil: 'profissional',
    gere_caso: false,
    cabecalho: { nome: 'Pessoa Fictícia', nome_preferencia: null },
    blocos,
    sob_demanda: [],
  } as unknown as TelaFicha;
}

function montar(
  opcoes: {
    primeira?: () => Promise<TelaFicha>;
    blocos?: (nomes: readonly string[]) => Promise<BlocosFicha>;
  } = {},
) {
  let desligada = false;
  const primeira = vi.fn(async (_id: string, _sinal: AbortSignal) =>
    (opcoes.primeira ?? (async () => tela({})))(),
  );
  const blocos = vi.fn(async (_id: string, nomes: readonly string[], _sinal: AbortSignal) =>
    (
      opcoes.blocos ??
      (async () => ({ versao: 1, paciente_id: caso, blocos: {} }) as unknown as BlocosFicha)
    )(nomes),
  );
  const portas: PortasTelaFicha = {
    primeira,
    blocos,
    indisponivel: {
      consultar: () => desligada,
      marcar: () => {
        desligada = true;
      },
    },
  };
  return {
    cliente: criarTelaFichaSobDemanda(caso, portas),
    portas,
    primeira,
    blocos,
    desligada: () => desligada,
  };
}

it('abre por ID o caso fora da página, com cabeçalho autorizado e reaproveitável do BFF', async () => {
  const sinal = new AbortController().signal;
  const resposta = tela({});
  const primeira = vi.fn().mockResolvedValue(resposta);
  const meuCaso = vi.fn();
  const abertura = await lerAberturaFichaProfissional(caso, sinal, { tela: primeira, meuCaso });
  expect(primeira).toHaveBeenCalledWith(caso, sinal);
  expect(meuCaso).not.toHaveBeenCalled();
  expect(abertura).toEqual({
    paciente: { id: caso, ...resposta.cabecalho },
    tela: resposta,
  });
});

it('abre por ID sem BFF e preserva ausência de resultado', async () => {
  const sinal = new AbortController().signal;
  const primeira = vi.fn().mockRejectedValue(new FalhaApi('nao_encontrado', 404));
  const meuCaso = vi
    .fn()
    .mockResolvedValueOnce({
      casos: [{ paciente_id: caso, paciente_nome: '[TESTE] Caso fora dos primeiros 25' }],
    })
    .mockResolvedValueOnce({ casos: [] });
  expect(await lerAberturaFichaProfissional(caso, sinal, { tela: primeira, meuCaso })).toEqual({
    paciente: { id: caso, nome: '[TESTE] Caso fora dos primeiros 25', nome_preferencia: null },
    telaIndisponivel: true,
  });
  expect(meuCaso).toHaveBeenCalledWith(caso, sinal);
  expect(await lerAberturaFichaProfissional(caso, sinal, { meuCaso })).toEqual({});
});

it('não procura cabeçalho alternativo depois de recusa e descarta resposta cancelada', async () => {
  const controle = new AbortController();
  const meuCaso = vi.fn();
  const recusa = new FalhaApi('sem_permissao', 403);
  const primeira = vi.fn().mockRejectedValue(recusa);
  await expect(
    lerAberturaFichaProfissional(caso, controle.signal, { tela: primeira, meuCaso }),
  ).rejects.toBe(recusa);
  expect(meuCaso).not.toHaveBeenCalled();

  meuCaso.mockImplementation(async () => {
    controle.abort();
    return { casos: [{ paciente_id: caso, paciente_nome: '[TESTE] Resposta atrasada' }] };
  });
  await expect(
    lerAberturaFichaProfissional(caso, controle.signal, { meuCaso }),
  ).rejects.toMatchObject({ name: 'AbortError' });
});

it('a primeira dobra sai num pedido; cada bloco recebe a sua parte uma vez e depois usa a rota', async () => {
  const { cliente, primeira } = montar({
    primeira: async () =>
      tela({
        etapa: { estado: 'ok', dados: { etapa: 'diagnostico' } },
        pendencias: { estado: 'ok', dados: { estado: 'em_dia' } },
      }),
  });
  const antiga = vi.fn(async () => 'rota');
  const [etapa, pendencias] = await Promise.all([
    cliente.ler('etapa', antiga),
    cliente.ler('pendencias', antiga),
  ]);
  expect(etapa).toEqual({ etapa: 'diagnostico' });
  expect(pendencias).toEqual({ estado: 'em_dia' });
  expect(primeira).toHaveBeenCalledTimes(1);
  expect(antiga).not.toHaveBeenCalled();
  // Releitura (nova tentativa ou invalidação): dado novo pela rota do bloco.
  expect(await cliente.ler('etapa', antiga)).toBe('rota');
  expect(primeira).toHaveBeenCalledTimes(1);
});

it('com a tela em 404 (interruptor desligado), tudo vai às rotas e a sessão não pergunta de novo', async () => {
  const { cliente, portas, primeira, desligada } = montar({
    primeira: async () => {
      throw new FalhaApi('nao_encontrado', 404);
    },
  });
  const antiga = vi.fn(async () => 'rota');
  expect(await cliente.ler('etapa', antiga)).toBe('rota');
  expect(desligada()).toBe(true);
  const outra = criarTelaFichaSobDemanda(caso, portas);
  expect(await outra.ler('pendencias', antiga)).toBe('rota');
  expect(primeira).toHaveBeenCalledTimes(1);
});

it('bloco sem permissão chega como a recusa da rota; erro fica só nele; indisponível fica com a rota', async () => {
  const { cliente } = montar({
    primeira: async () =>
      tela({
        documentos: { estado: 'sem_permissao' },
        pendencias: { estado: 'erro' },
        linha_tempo: { estado: 'indisponivel' },
      }),
  });
  const antiga = vi.fn(async () => 'rota');
  await expect(cliente.ler('documentos', antiga)).rejects.toMatchObject({
    codigo: 'sem_permissao',
    status: 403,
  });
  await expect(cliente.ler('pendencias', antiga)).rejects.toMatchObject({
    codigo: 'servico_indisponivel',
  });
  expect(await cliente.ler('linha_tempo', antiga)).toBe('rota');
  expect(antiga).toHaveBeenCalledTimes(1);
  // A nova tentativa do bloco com erro vai à rota dele.
  expect(await cliente.ler('pendencias', antiga)).toBe('rota');
});

it('recusa da tela inteira (403) chega aos blocos, sem cair nas rotas', async () => {
  const recusa = new FalhaApi('sem_permissao', 403);
  const { cliente } = montar({
    primeira: async () => {
      throw recusa;
    },
  });
  const antiga = vi.fn(async () => 'rota');
  await expect(cliente.ler('etapa', antiga)).rejects.toBe(recusa);
  expect(antiga).not.toHaveBeenCalled();
});

it('blocos de baixo pedidos juntos saem num pedido de blocos; 404 neles cai na rota', async () => {
  const { cliente, blocos } = montar({
    blocos: async (nomes) =>
      ({
        versao: 1,
        paciente_id: caso,
        blocos: Object.fromEntries(nomes.map((nome) => [nome, { estado: 'ok', dados: nome }])),
      }) as unknown as BlocosFicha,
  });
  const antiga = vi.fn(async () => 'rota');
  const [plano, rede] = await Promise.all([
    cliente.ler('plano', antiga),
    cliente.ler('rede', antiga),
  ]);
  expect([plano, rede]).toEqual(['plano', 'rede']);
  expect(blocos).toHaveBeenCalledTimes(1);
  expect(blocos.mock.calls[0]?.[1]).toEqual(['plano', 'rede']);

  const { cliente: desligado, desligada } = montar({
    blocos: async () => {
      throw new FalhaApi('nao_encontrado', 404);
    },
  });
  expect(await desligado.ler('anamnese', antiga)).toBe('rota');
  expect(desligada()).toBe(true);
});

it('quando o dado da tela não basta (mapear devolve undefined), a rota responde', async () => {
  const { cliente } = montar({
    primeira: async () => tela({ etapa: { estado: 'ok', dados: { etapa: null } } }),
  });
  expect(
    await cliente.ler(
      'etapa',
      async () => 'rota',
      undefined,
      () => undefined,
    ),
  ).toBe('rota');
});

it('cancelar um bloco não cancela a leitura compartilhada dos outros', async () => {
  const resposta = Promise.withResolvers<TelaFicha>();
  const { cliente, primeira } = montar({ primeira: () => resposta.promise });
  const antiga = vi.fn(async () => 'rota');
  const controle = new AbortController();
  const cancelado = cliente.ler('etapa', antiga, controle.signal);
  const outro = cliente.ler('pendencias', antiga);
  controle.abort();
  await expect(cancelado).rejects.toBeDefined();
  resposta.resolve(tela({ pendencias: { estado: 'ok', dados: 'pendencias' } }));
  expect(await outro).toBe('pendencias');
  expect(primeira.mock.calls[0]?.[1].aborted).toBe(false);
});

it('com a primeira dobra em 404, os blocos de baixo vão direto às rotas, sem pedir blocos', async () => {
  const { cliente, blocos } = montar({
    primeira: async () => {
      throw new FalhaApi('nao_encontrado', 404);
    },
  });
  const antiga = vi.fn(async () => 'rota');
  const [etapa, plano] = await Promise.all([
    cliente.ler('etapa', antiga),
    cliente.ler('plano', antiga),
  ]);
  expect([etapa, plano]).toEqual(['rota', 'rota']);
  expect(blocos).not.toHaveBeenCalled();
});

it('recusa da primeira dobra vale para os blocos de baixo, sem pedir blocos', async () => {
  const recusa = new FalhaApi('sem_permissao', 403);
  const { cliente, blocos } = montar({
    primeira: async () => {
      throw recusa;
    },
  });
  const antiga = vi.fn(async () => 'rota');
  const [etapa, plano] = await Promise.allSettled([
    cliente.ler('etapa', antiga),
    cliente.ler('plano', antiga),
  ]);
  expect(etapa).toMatchObject({ status: 'rejected', reason: recusa });
  expect(plano).toMatchObject({ status: 'rejected', reason: recusa });
  expect(blocos).not.toHaveBeenCalled();
  expect(antiga).not.toHaveBeenCalled();
});

it('resposta de outro caso não chega a nenhum bloco', async () => {
  const outro = '40000000-0000-4000-8000-000000000099';
  const { cliente } = montar({
    primeira: async () => ({
      ...tela({ etapa: { estado: 'ok', dados: 'x' } }),
      paciente_id: outro,
    }),
    blocos: async () =>
      ({
        versao: 1,
        paciente_id: outro,
        blocos: { plano: { estado: 'ok', dados: 'x' } },
      }) as unknown as BlocosFicha,
  });
  const antiga = vi.fn(async () => 'rota');
  await expect(cliente.ler('etapa', antiga)).rejects.toMatchObject({
    codigo: 'servico_indisponivel',
  });
  await expect(cliente.ler('plano', antiga)).rejects.toMatchObject({
    codigo: 'servico_indisponivel',
  });
  expect(antiga).not.toHaveBeenCalled();
});

it('fechar a ficha cancela os blocos de baixo ainda na fila, sem pedir blocos', async () => {
  const { cliente, blocos } = montar();
  const pendente = cliente.ler('plano', async () => 'rota');
  cliente.encerrar();
  await expect(pendente).rejects.toMatchObject({ name: 'AbortError' });
  await new Promise((resolver) => setTimeout(resolver, 200));
  expect(blocos).not.toHaveBeenCalled();
});
