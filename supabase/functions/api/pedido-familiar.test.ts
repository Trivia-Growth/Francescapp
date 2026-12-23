import { it, expect, vi } from 'vitest';
import { pedidoSchema, decisaoSchema } from '../../../packages/contracts/src/pedido-familiar.ts';
import { criarCifraAutenticada } from '../_shared/cifra-autenticada.ts';
import { executarPedidos, criarRotaPedidos } from './pedido-familiar.ts';

const caso = crypto.randomUUID();
const familia = { id: crypto.randomUUID(), perfil: 'familia' };
const cm = { id: crypto.randomUUID(), perfil: 'profissional', funcao: 'case_manager' };
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'teste',
  chavesDeCifra: { teste: crypto.getRandomValues(new Uint8Array(32)) },
  chaveHmac: crypto.getRandomValues(new Uint8Array(32)),
});
const email = 'pessoa@example.invalid';
const recibo_id = crypto.randomUUID();
const criado_em = new Date().toISOString();
const retorno = (ator: typeof familia, itens: unknown[]) => ({
  ator: ator.id,
  perfil: ator.perfil,
  paciente_id: caso,
  itens,
});

it('protege o endereço, usa a identidade do convite e separa a fila dos recibos', async () => {
  const itens: unknown[] = [];
  const recibo = { id: recibo_id, criado_em, estado: 'pendente' };
  const dados = await executarPedidos(
    caso,
    familia,
    { acao: 'pedir', email: ' PESSOA@example.invalid ' },
    cifra,
    async (entrada) => {
      if (entrada.acao !== 'pedir') throw Error();
      expect(JSON.stringify(entrada)).not.toContain(email);
      expect(entrada.email_hmac).toBe(await cifra.calcularHmac(`email-concessao:${email}`));
      itens.push({ id: entrada.id, email_cifrado: entrada.email_cifrado, recibo_id, criado_em });
      return retorno(familia, [recibo]);
    },
  );
  expect(dados).toEqual({ itens: [recibo] });
  expect(
    await executarPedidos(caso, cm, { acao: 'fila' }, cifra, async () => retorno(cm, itens)),
  ).toEqual({ itens: [{ email, recibo_id, criado_em }] });
  await expect(
    executarPedidos(caso, familia, { acao: 'recibos' }, cifra, async () => retorno(familia, itens)),
  ).rejects.toThrow();
  await expect(
    executarPedidos(caso, cm, { acao: 'fila' }, cifra, async () =>
      retorno(cm, [{ ...Object(itens[0]), id: crypto.randomUUID() }]),
    ),
  ).rejects.toThrow();
});
it('nega troca de caso, perfil indevido e alteração do destinatário na decisão', async () => {
  const rpc = vi.fn();
  expect(pedidoSchema.safeParse({ email, autor_id: cm.id }).success).toBe(false);
  expect(decisaoSchema.safeParse({ acao: 'aprovar', recibo_id, email }).success).toBe(false);
  for (const ator of [familia, { ...cm, funcao: 'profissional' }]) {
    await expect(
      executarPedidos(caso, ator, { acao: 'aprovar', recibo_id }, cifra, rpc),
    ).rejects.toThrow('sem_permissao');
  }
  expect(rpc).not.toHaveBeenCalled();
  await expect(
    executarPedidos(caso, cm, { acao: 'fila' }, cifra, async () => ({
      ...retorno(cm, []),
      paciente_id: crypto.randomUUID(),
    })),
  ).rejects.toThrow('sem_permissao');
});
it.each(['aprovar', 'recusar'] as const)(
  'encaminha somente o recibo para %s e não contorna revogação',
  async (acao) => {
    const rpc = vi.fn(async () => ({ erro: { codigo: 'sem_permissao' } }));
    await expect(executarPedidos(caso, cm, { acao, recibo_id }, cifra, rpc)).rejects.toThrow(
      'sem_permissao',
    );
    expect(rpc).toHaveBeenCalledExactlyOnceWith({ acao, recibo_id });
  },
);
it('fica indisponível sem o canal de convite configurado', async () => {
  const atender = criarRotaPedidos({});
  for (const caminho of ['familiar/pacientes', 'pacientes']) {
    for (const method of ['GET', 'POST']) {
      const resposta = await atender(
        new Request(`https://app.example.invalid/api/${caminho}/${caso}/pedidos-acesso`, {
          method,
        }),
      );
      expect(resposta.status).toBe(404);
    }
  }
});

it('a Administradora aprova pelo recibo sem receber link ou identidade do convite', async () => {
  const adm = { id: crypto.randomUUID(), perfil: 'administrador' };
  const rpc = vi.fn(async () => retorno(adm, []));
  const decisao = { acao: 'aprovar' as const, recibo_id };
  expect(await executarPedidos(caso, adm, decisao, cifra, rpc)).toEqual({ itens: [] });
  expect(rpc).toHaveBeenCalledExactlyOnceWith(decisao);
});

it('propaga o mesmo limite para a família sem endereço, contagens ou dados de conta', async () => {
  const rpc = vi.fn(async () => ({ erro: { codigo: 'limite_excedido' } }));
  await expect(
    executarPedidos(caso, familia, { acao: 'pedir', email }, cifra, rpc),
  ).rejects.toMatchObject({ codigo: 'limite_excedido', message: 'limite_excedido' });
  expect(rpc).toHaveBeenCalledOnce();
});
