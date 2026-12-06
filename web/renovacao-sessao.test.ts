import { describe, expect, it } from 'vitest';
import { RenovadorSessao, type RespostaRenovacao } from './renovacao-sessao.ts';

class RelogioFalso {
  ms = 1_900_000_000_000;
  tarefas: { quando: number; tarefa: () => void; id: number }[] = [];
  #id = 0;
  agora = () => this.ms;
  agendar = (tarefa: () => void, ms: number) => {
    const id = ++this.#id;
    this.tarefas.push({ quando: this.ms + ms, tarefa, id });
    return id;
  };
  cancelar = (id: unknown) => {
    this.tarefas = this.tarefas.filter((t) => t.id !== id);
  };
  /** Esperas agendadas, relativas a agora. */
  esperas() {
    return this.tarefas.map((t) => t.quando - this.ms);
  }
  async avancar(ms: number) {
    this.ms += ms;
    const vencidas = this.tarefas.filter((t) => t.quando <= this.ms);
    this.tarefas = this.tarefas.filter((t) => t.quando > this.ms);
    for (const t of vencidas) t.tarefa();
    await new Promise((r) => setTimeout(r, 0));
  }
}

class Recusa extends Error {}

function montar(respostas: (RespostaRenovacao | 'falha' | 'recusa')[]) {
  const relogio = new RelogioFalso();
  let pedidos = 0;
  const renovador = new RenovadorSessao(
    async () => {
      const r = respostas[Math.min(pedidos, respostas.length - 1)];
      pedidos += 1;
      if (r === 'falha') throw new Error('servico');
      if (r === 'recusa') throw new Recusa();
      return r as RespostaRenovacao;
    },
    (erro) => erro instanceof Recusa,
    relogio,
  );
  return { relogio, renovador, pedidos: () => pedidos };
}

const segundos = (ms: number) => Math.floor(ms / 1000);

describe('renovação da sessão na aba', () => {
  it('recusas simultâneas compartilham uma única renovação', async () => {
    const { relogio, renovador, pedidos } = montar([
      { expira_em: segundos(1_900_000_000_000) + 900, renovado: true },
    ]);
    renovador.iniciar();
    const resultados = await Promise.all([
      renovador.renovarAoRecusar(),
      renovador.renovarAoRecusar(),
      renovador.renovarAoRecusar(),
    ]);
    expect(resultados).toEqual(['renovada', 'renovada', 'renovada']);
    expect(pedidos()).toBe(1);
    // Agendou a próxima 2 min antes do exp, e cancelou a verificação inicial de 15 s.
    expect(relogio.esperas()).toEqual([750_000]);
  });

  it('nova recusa logo depois de renovar não renova de novo (sem laço)', async () => {
    const { relogio, renovador, pedidos } = montar([
      { expira_em: segundos(1_900_000_000_000) + 900, renovado: true },
    ]);
    renovador.iniciar();
    await expect(renovador.renovarAoRecusar()).resolves.toBe('renovada');
    await expect(renovador.renovarAoRecusar()).resolves.toBe('vigente');
    await relogio.avancar(5_000);
    await expect(renovador.renovarAoRecusar()).resolves.toBe('vigente');
    expect(pedidos()).toBe(1);
  });

  it('verificação inicial com folga só agenda a próxima pelo exp', async () => {
    const { relogio, renovador, pedidos } = montar([
      { expira_em: segundos(1_900_000_000_000) + 15 + 600, renovado: false },
    ]);
    renovador.iniciar();
    expect(relogio.esperas()).toEqual([15_000]);
    await relogio.avancar(15_000);
    expect(pedidos()).toBe(1);
    expect(relogio.esperas()).toEqual([450_000]);
  });

  it('exp no passado ou perto demais nunca agenda abaixo de 30 s', async () => {
    const { relogio, renovador } = montar([
      { expira_em: segundos(1_900_000_000_000) - 100, renovado: true },
    ]);
    renovador.iniciar();
    await renovador.renovarAoRecusar();
    expect(relogio.esperas()).toEqual([30_000]);
  });

  it('falha de serviço espera em progressão até 5 min, sem repetir na hora', async () => {
    const { relogio, renovador, pedidos } = montar(['falha']);
    renovador.iniciar(0);
    const esperas: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      await relogio.avancar(relogio.esperas()[0] ?? 0);
      esperas.push(relogio.esperas()[0] ?? -1);
    }
    expect(esperas).toEqual([30_000, 60_000, 120_000, 240_000, 300_000, 300_000]);
    expect(pedidos()).toBe(6);
  });

  it('sessão recusada para tudo: sem timer e sem novos pedidos', async () => {
    const { relogio, renovador, pedidos } = montar(['recusa']);
    renovador.iniciar();
    await expect(renovador.renovarAoRecusar()).resolves.toBe('encerrada');
    expect(relogio.esperas()).toEqual([]);
    await expect(renovador.renovarAoRecusar()).resolves.toBe('encerrada');
    expect(pedidos()).toBe(1);
  });

  it('saída durante a renovação descarta o resultado e não reagenda', async () => {
    let liberar!: (r: RespostaRenovacao) => void;
    const relogio = new RelogioFalso();
    const renovador = new RenovadorSessao(
      () =>
        new Promise((r) => {
          liberar = r;
        }),
      () => false,
      relogio,
    );
    renovador.iniciar();
    const pendente = renovador.renovarAoRecusar();
    renovador.parar();
    liberar({ expira_em: segundos(relogio.ms) + 900, renovado: true });
    await expect(pendente).resolves.toBe('encerrada');
    expect(relogio.esperas()).toEqual([]);
  });

  it('antes de iniciar (sem sessão confirmada) não pede nada', async () => {
    const { renovador, pedidos } = montar([{ expira_em: 1, renovado: true }]);
    await expect(renovador.renovarAoRecusar()).resolves.toBe('encerrada');
    expect(pedidos()).toBe(0);
  });
});

it('depois de uma falha, renovação sob demanda respeita a espera (R3-5)', async () => {
  const { relogio, renovador, pedidos } = montar([
    'falha',
    { expira_em: 2_000_000_000, renovado: true },
  ]);
  renovador.iniciar();
  await expect(renovador.renovarAoRecusar()).resolves.toBe('indisponivel');
  expect(pedidos()).toBe(1);
  // Dentro dos 30 s: nem a recuperação de um 401 nem a de antes da escrita saem.
  await relogio.avancar(10_000);
  await expect(renovador.renovarAoRecusar()).resolves.toBe('indisponivel');
  await renovador.garantirAntesDeEscrever();
  expect(pedidos()).toBe(1);
  // Passada a espera, o agendamento tenta de novo.
  await relogio.avancar(20_000);
  expect(pedidos()).toBe(2);
});

it('renovação antes da escrita também respeita a espera depois de uma falha (R3-5)', async () => {
  const agoraS = segundos(1_900_000_000_000);
  // 1ª: exp perto (100 s) → a escrita quer renovar. 2ª: falha. 3ª: sucesso.
  const { relogio, renovador, pedidos } = montar([
    { expira_em: agoraS + 100, renovado: true },
    'falha',
    { expira_em: agoraS + 1000, renovado: true },
  ]);
  renovador.iniciar();
  await renovador.renovarAoRecusar();
  expect(pedidos()).toBe(1);
  // Pré-escrita com exp perto: tenta e falha (2º pedido), abrindo a espera de 30 s.
  await renovador.garantirAntesDeEscrever();
  expect(pedidos()).toBe(2);
  // Dentro da espera, outra escrita não gera pedido.
  await relogio.avancar(5_000);
  await renovador.garantirAntesDeEscrever();
  expect(pedidos()).toBe(2);
  // Passada a espera, volta a renovar.
  await relogio.avancar(26_000);
  expect(pedidos()).toBe(3);
});
