import type { Pool } from 'pg';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  esquecerConfiguracaoServidor,
  numeroConfigurado,
  servicoAtivo,
} from './configuracao-servidor.ts';

/** O que acontece quando o banco não responde. A regra é a documentada em
 * `configuracao-servidor.ts`: a variável de ambiente é o padrão de última instância, e uma
 * falha de leitura não pode inventar configuração. */

type Resposta = { rows: { configuracao: unknown }[] };

function poolQueResponde(configuracao: unknown): Pool {
  const cliente = {
    query: async (texto: string): Promise<Resposta> =>
      texto.includes('ler_configuracao_sistema_publica')
        ? { rows: [{ configuracao }] }
        : { rows: [] },
    release: () => {},
  };
  return { connect: async () => cliente } as unknown as Pool;
}

function poolQueFalha(): Pool {
  return {
    connect: async () => {
      throw new Error('banco indisponível');
    },
  } as unknown as Pool;
}

const desligadoNoBanco = {
  'ffcm.diario.ativo': { valor: false, tipo: 'booleano', versao: 1 },
};

beforeEach(() => {
  esquecerConfiguracaoServidor();
});
afterEach(() => vi.useRealTimers());

it('processo frio com banco fora deixa o módulo desligado, mesmo com o ambiente ligado', async () => {
  // Falha fechada (coordenação, 05/12/2026): sem confirmação do banco, o módulo não abre.
  const pool = poolQueFalha();
  expect(await servicoAtivo(pool, 'ffcm.diario.ativo', false)).toBe(false);
  esquecerConfiguracaoServidor();
  expect(await servicoAtivo(pool, 'ffcm.diario.ativo', true)).toBe(false);
});

it('banco fora depois de uma leitura boa mantém o que a tela mandou, e não reabre o serviço', async () => {
  // Este é o caso que mais importa: alguém desligou o serviço na tela, o ambiente ainda diz
  // "ligado", e o banco some. A leitura anterior continua valendo em vez de reabrir a rota.
  expect(await servicoAtivo(poolQueResponde(desligadoNoBanco), 'ffcm.diario.ativo', true)).toBe(
    false,
  );
  expect(await servicoAtivo(poolQueFalha(), 'ffcm.diario.ativo', true)).toBe(false);
});

it('chave ausente, tipo errado ou resposta ilegível caem no padrão do ambiente', async () => {
  expect(await servicoAtivo(poolQueResponde({}), 'ffcm.diario.ativo', true)).toBe(true);
  esquecerConfiguracaoServidor();
  expect(await servicoAtivo(poolQueResponde({}), 'ffcm.diario.ativo', false)).toBe(false);
  esquecerConfiguracaoServidor();
  const tipoErrado = { 'ffcm.diario.ativo': { valor: 'sim', tipo: 'texto', versao: 1 } };
  expect(await servicoAtivo(poolQueResponde(tipoErrado), 'ffcm.diario.ativo', false)).toBe(false);
  esquecerConfiguracaoServidor();
  expect(await servicoAtivo(poolQueResponde(null), 'ffcm.diario.ativo', false)).toBe(false);
});

it('o banco vence o ambiente quando responde', async () => {
  expect(await servicoAtivo(poolQueResponde(desligadoNoBanco), 'ffcm.diario.ativo', true)).toBe(
    false,
  );
  esquecerConfiguracaoServidor();
  const ligadoNoBanco = { 'ffcm.diario.ativo': { valor: true, tipo: 'booleano', versao: 1 } };
  expect(await servicoAtivo(poolQueResponde(ligadoNoBanco), 'ffcm.diario.ativo', false)).toBe(true);
});

/** Regressão do smoke de 13/11/2026 em produção: a PRIMEIRA requisição a um processo frio
 * devolvia "serviço indisponível" porque a conexão fria falhava e o padrão de ambiente, agora
 * `false`, virava a resposta. Uma falha passageira não pode desligar uma tela. */
function poolQueFalhaNasPrimeiras(falhas: number, configuracao: unknown): Pool {
  let tentativas = 0;
  const cliente = {
    query: async (texto: string): Promise<Resposta> =>
      texto.includes('ler_configuracao_sistema_publica')
        ? { rows: [{ configuracao }] }
        : { rows: [] },
    release: () => {},
  };
  return {
    connect: async () => {
      tentativas += 1;
      if (tentativas <= falhas) throw new Error('conexão fria');
      return cliente;
    },
  } as unknown as Pool;
}

const ligado = { 'ffcm.diario.ativo': { valor: true, tipo: 'booleano', versao: 1 } };

it('processo frio tenta de novo antes de desistir e não desliga o serviço por falha passageira', async () => {
  const pool = poolQueFalhaNasPrimeiras(1, ligado);
  expect(await servicoAtivo(pool, 'ffcm.diario.ativo', false)).toBe(true);
});

it('duas falhas seguidas no processo frio deixam o módulo desligado', async () => {
  const pool = poolQueFalhaNasPrimeiras(2, ligado);
  expect(await servicoAtivo(pool, 'ffcm.diario.ativo', false)).toBe(false);
});

it('a retentativa não reabre serviço que a tela desligou', async () => {
  // A retentativa existe para o processo frio não desligar uma tela por engano. Não pode virar
  // o contrário: se o banco já respondeu "desligado", nenhuma falha posterior reabre a rota.
  expect(await servicoAtivo(poolQueResponde(desligadoNoBanco), 'ffcm.diario.ativo', true)).toBe(
    false,
  );
  expect(await servicoAtivo(poolQueFalha(), 'ffcm.diario.ativo', true)).toBe(false);
});

/** Achado 4 da revisão do #258 (05/12/2026): a leitura antiga valia sem limite de idade quando
 * a releitura falhava, e um módulo desligado na tela podia continuar ligado indefinidamente. */
it('releitura falhando: a última leitura vale até 60 s; depois o módulo fica desligado', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  expect(await servicoAtivo(poolQueResponde(ligado), 'ffcm.diario.ativo', false)).toBe(true);
  vi.setSystemTime(Date.now() + 45_000); // passou a janela de 30 s: tenta reler e falha
  expect(await servicoAtivo(poolQueFalha(), 'ffcm.diario.ativo', true)).toBe(true);
  vi.setSystemTime(Date.now() + 15_001); // 60 s desde a última confirmação
  expect(await servicoAtivo(poolQueFalha(), 'ffcm.diario.ativo', true)).toBe(false);
  // O banco voltou: a leitura confirmada religa conforme o banco.
  expect(await servicoAtivo(poolQueResponde(ligado), 'ffcm.diario.ativo', false)).toBe(true);
});

it('número configurado volta ao padrão de código quando a leitura passa da idade máxima', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const limite = { 'ffcm.diario.limite': { valor: 5, tipo: 'numero', versao: 1 } };
  expect(await numeroConfigurado(poolQueResponde(limite), 'ffcm.diario.limite', 10, 1, 20)).toBe(5);
  vi.setSystemTime(Date.now() + 59_000);
  expect(await numeroConfigurado(poolQueFalha(), 'ffcm.diario.limite', 10, 1, 20)).toBe(5);
  vi.setSystemTime(Date.now() + 2_000);
  expect(await numeroConfigurado(poolQueFalha(), 'ffcm.diario.limite', 10, 1, 20)).toBe(10);
});
