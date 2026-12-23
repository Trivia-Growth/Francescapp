import { expect, it, vi } from 'vitest';
import { caminhoCirculo, type Relacao } from '../../../packages/contracts/src/circulo-familiar.ts';
import type { CampoCifrado } from '../../../packages/contracts/src/rpc.ts';
import { criarCifraAutenticada } from '../_shared/cifra-autenticada.ts';
import { criarRotaCirculo, executarCirculo } from './circulo-familiar.ts';

const caso = crypto.randomUUID();
const familia = { id: crypto.randomUUID(), perfil: 'familia' };
const equipe = { id: crypto.randomUUID(), perfil: 'profissional' };
const vinculo = crypto.randomUUID();
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'teste',
  chavesDeCifra: { teste: crypto.getRandomValues(new Uint8Array(32)) },
  chaveHmac: crypto.getRandomValues(new Uint8Array(32)),
});
const resposta = {
  tem_mais: false,
  ator: familia.id,
  perfil: familia.perfil,
  paciente_id: caso,
  vinculo_id: vinculo,
};
const relacao: Relacao = { nome: 'Escola Ipê', tipo: 'escola' };
type Linha = { id: string; autor_id: string; paciente_id: string; conteudo: CampoCifrado };

it.each(['escola', 'familiar', 'amigo'] as const)(
  'cifra %s e só identifica a conta para a equipe',
  async (tipo) => {
    const itens: Linha[] = [];
    const dados = await executarCirculo(
      caso,
      familia,
      false,
      { ...relacao, tipo },
      cifra,
      async (entrada) => {
        if (entrada.acao !== 'registrar') throw new Error('Esperava inclusão');
        expect(JSON.stringify(entrada)).not.toContain(relacao.nome);
        itens.push({
          id: entrada.id,
          autor_id: familia.id,
          paciente_id: caso,
          conteudo: entrada.conteudo,
        });
        return { ...resposta, itens };
      },
    );
    expect(dados.itens).toEqual([{ id: itens[0]?.id, nome: relacao.nome, tipo }]);
    expect(
      await executarCirculo(caso, familia, false, undefined, cifra, async () => ({
        ...resposta,
        itens,
      })),
    ).toEqual(dados);
    const consultar = () =>
      executarCirculo(caso, equipe, true, undefined, cifra, async () => ({
        ...resposta,
        ator: equipe.id,
        perfil: equipe.perfil,
        itens,
      }));
    expect((await consultar()).itens).toEqual([{ ...dados.itens[0], autor_id: familia.id }]);
    for (const item of itens) item.autor_id = crypto.randomUUID();
    await expect(consultar()).rejects.toThrow();
  },
);

it('descarta a resposta inteira antes de decifrar se outra conta do caso ou outro caso vier junto', async () => {
  const decifrar = vi.fn(cifra.decifrar);
  const id = crypto.randomUUID();
  const conteudo = await cifra.cifrar(JSON.stringify(relacao), {
    tabela: 'cadastro.circulo_familiar',
    paciente_id: caso,
    registro_id: id,
    autor_id: familia.id,
    campo: 'conteudo',
    formato: 1,
  });
  const item = { id, autor_id: familia.id, paciente_id: caso, conteudo };
  for (const troca of [{ autor_id: crypto.randomUUID() }, { paciente_id: crypto.randomUUID() }]) {
    await expect(
      executarCirculo(caso, familia, false, undefined, { ...cifra, decifrar }, async () => ({
        ...resposta,
        itens: [item, { ...item, ...troca }],
      })),
    ).rejects.toMatchObject({ codigo: 'sem_permissao' });
  }
  expect(decifrar).not.toHaveBeenCalled();
});

it('revogação ou outro caso bloqueia consulta e registro, mesmo com sessão válida', async () => {
  for (const entrada of [undefined, relacao]) {
    for (const retorno of [
      { ...resposta, vinculo_id: null, itens: [] },
      { ...resposta, paciente_id: crypto.randomUUID(), itens: [] },
      { erro: { codigo: 'sem_permissao' } },
    ]) {
      await expect(
        executarCirculo(caso, familia, false, entrada, cifra, async () => retorno),
      ).rejects.toMatchObject({ codigo: 'sem_permissao' });
    }
  }
});
it('recusa troca de audiência ou inclusão pela equipe antes da RPC', async () => {
  const banco = vi.fn();
  for (const [ator, rede, entrada] of [
    [familia, true, undefined],
    [equipe, false, relacao],
    [equipe, true, relacao],
  ] as const) {
    await expect(executarCirculo(caso, ator, rede, entrada, cifra, banco)).rejects.toMatchObject({
      codigo: 'sem_permissao',
    });
  }
  expect(banco).not.toHaveBeenCalled();
});

it.each([
  { ...relacao, nome: ' ' },
  { ...relacao, tipo: 'outro' },
  { ...relacao, autor_id: equipe.id },
  { ...relacao, contato: 'indevido' },
])('recusa entrada inválida antes da autenticação', async (corpo) => {
  const origem = 'https://example.test';
  const rota = criarRotaCirculo({
    FFCM_APP_ORIGIN: origem,
    FFCM_SUPABASE_URL: 'https://supabase.example.test',
    FFCM_SUPABASE_ANON_KEY: 'ficticia',
    FFCM_CIRCULO_FAMILIAR_ATIVADO: 'true',
  });
  const resposta = await rota(
    new Request(origem + caminhoCirculo.replace(':paciente_id', caso), {
      method: 'POST',
      headers: {
        Origin: origem,
        'X-Sessao': crypto.randomUUID(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(corpo),
    }),
  );
  expect(resposta.status).toBe(422);
});

it.each([false, true])(
  'limita a página antes de decifrar e permite continuar (equipe=%s)',
  async (rede) => {
    const usuario = rede ? equipe : familia;
    const itens = await Promise.all(
      Array.from({ length: 26 }, async () => {
        const id = crypto.randomUUID();
        const conteudo = await cifra.cifrar(
          JSON.stringify({ ...relacao, nome: '界'.repeat(200) }),
          {
            tabela: 'cadastro.circulo_familiar',
            paciente_id: caso,
            registro_id: id,
            autor_id: familia.id,
            campo: 'conteudo',
            formato: 1,
          },
        );
        return { id, autor_id: familia.id, paciente_id: caso, conteudo };
      }),
    );
    const retorno = {
      ...resposta,
      ator: usuario.id,
      perfil: usuario.perfil,
      itens,
      tem_mais: true,
    };
    const decifrar = vi.fn(cifra.decifrar);
    await expect(
      executarCirculo(caso, usuario, rede, undefined, { ...cifra, decifrar }, async () => retorno),
    ).rejects.toThrow();
    expect(decifrar).not.toHaveBeenCalled();
    const pagina = await executarCirculo(caso, usuario, rede, undefined, cifra, async () => ({
      ...retorno,
      itens: itens.slice(0, 25),
    }));
    expect(pagina.itens).toHaveLength(25);
    expect(pagina.proximo_cursor).toBe(itens[24]?.id);
    expect(
      new TextEncoder().encode(JSON.stringify({ dados: pagina, request_id: crypto.randomUUID() }))
        .length,
    ).toBeLessThan(1_048_576);
    const ultima = await executarCirculo(
      caso,
      usuario,
      rede,
      undefined,
      cifra,
      async (entrada) => {
        expect(entrada).toEqual({ acao: rede ? 'equipe' : 'consultar', cursor: itens[24]?.id });
        return { ...retorno, itens: itens.slice(25), tem_mais: false };
      },
      pagina.proximo_cursor ?? undefined,
    );
    expect(ultima.proximo_cursor).toBeNull();
    expect(ultima.itens.map((i) => i.id)).toEqual([itens[25]?.id]);
  },
);
