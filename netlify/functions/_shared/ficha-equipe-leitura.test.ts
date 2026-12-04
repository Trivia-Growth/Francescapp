import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { aadPublicacao } from './acompanhamento-familia.ts';
import { atenderFichaEquipe } from './ficha-equipe-leitura.ts';

const caso = '40000000-0000-4000-8000-000000000031';
const outro = '40000000-0000-4000-8000-000000000032';
const sessao = '20000000-0000-4000-8000-000000000006';
const usuario = '10000000-0000-4000-8000-000000000002';
const registro = '30000000-0000-4000-8000-000000000002';
const diario = '50000000-0000-4000-8000-000000000002';
const instante = '2026-12-04T12:00:00Z';
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture',
  chavesDeCifra: { fixture: new Uint8Array(32).fill(7) },
  chaveHmac: new Uint8Array(32).fill(9),
});
const foto = readFileSync(
  new URL('../../../scripts/prova-celular/fixtures/retrato-familia-ficticio.webp', import.meta.url),
).toString('base64');

function montar(resposta: unknown) {
  const rpc = vi.fn(async () => ({ data: resposta }));
  const atestarEntrada = vi.fn(async () => ({
    atestado: { mac: 'fixture' },
    entradaCanonica: '{}',
    dadosCanonicos: '{}',
  }));
  const decifrar = vi.fn(cifra.decifrar);
  const contexto = {
    cookiesAlterados: false,
    cliente: {
      auth: { getUser: async () => ({ data: { user: { id: usuario } }, error: null }) },
      schema: () => ({ rpc }),
    },
  };
  const cofre = { cifra: { decifrar }, atestador: { atestarEntrada } };
  return {
    rpc,
    atestarEntrada,
    decifrar,
    atender: (rota: string) =>
      atenderFichaEquipe(
        new Request(`http://localhost/api/pacientes/${caso}/${rota}`, {
          headers: { 'x-sessao': sessao },
        }),
        contexto as never,
        async () => cofre as never,
        'fixture',
      ),
  };
}

it('atesta a leitura de retrato do caso e só entrega o WebP publicado', async () => {
  const conteudo = await cifra.cifrar(
    JSON.stringify({
      foto,
      exibir_idade: true,
      modalidade: 'Domiciliar',
      condicao: null,
    }),
    aadPublicacao(registro),
  );
  const { atender, atestarEntrada, rpc } = montar({
    paciente_id: caso,
    dados: { revisao_id: registro, conteudo },
  });
  const resposta = await atender('retrato-equipe');
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get('cache-control')).toBe('private, no-store');
  expect((await resposta.json()).dados).toEqual({ foto });
  expect(atestarEntrada).toHaveBeenCalledWith(
    expect.objectContaining({
      operacao: 'api.ficha_equipe_retrato',
      usuario_id: usuario,
      session_id: sessao,
    }),
    expect.objectContaining({ paciente_id: caso }),
  );
  expect(rpc).toHaveBeenCalledWith(
    'ficha_equipe_leitura',
    expect.objectContaining({
      p_projecao: 'retrato',
      p_paciente_id: caso,
    }),
  );
});

it.each([true, false])(
  'entrega o trecho da versão vigente inclusive sem envelope do nome (%s)',
  async (comNome) => {
    const conteudo = await cifra.cifrar(
      JSON.stringify({
        dataAcontecimento: '2026-12-01',
        descricao: 'Melhora na rotina. '.repeat(50),
        contexto: 'Contexto privado fora da projeção.',
      }),
      {
        tabela: 'cadastro.diario_registro_versao',
        paciente_id: caso,
        diario_registro_id: diario,
        registro_id: registro,
        versao: 2,
        campo: 'conteudo',
        formato: 1,
      },
    );
    const nome = await cifra.cifrar('Familiar Fictício', {
      tabela: 'identidade.acesso_gerenciado',
      registro_id: registro,
      campo: 'nome',
      formato: 1,
    });
    const { atender, rpc } = montar({
      paciente_id: caso,
      dados: [
        {
          diario_registro_id: diario,
          registro_id: registro,
          versao: 2,
          instante,
          autor_id: usuario,
          autor: { operacao_id: registro, nome: comNome ? nome : {} },
          conteudo,
        },
      ],
    });
    const resposta = await atender('previa-relatos');
    expect(resposta.status).toBe(200);
    const { dados } = await resposta.json();
    expect(dados).toEqual([
      {
        diario_registro_id: diario,
        instante,
        autor: { id: usuario, nome: comNome ? 'Familiar Fictício' : null },
        trecho: expect.stringMatching(/^Melhora na rotina\. .*…$/),
      },
    ]);
    expect(dados[0].trecho.length).toBeLessThanOrEqual(240);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(
      'ficha_equipe_leitura',
      expect.objectContaining({
        p_projecao: 'relatos',
        p_paciente_id: caso,
      }),
    );
  },
);

it.each(['retrato-equipe', 'previa-relatos'])(
  'recusa %s sem decifrar dados de outra audiência ou caso',
  async (rota) => {
    const negativa = montar({ erro: { codigo: 'sem_permissao' } });
    expect((await negativa.atender(rota)).status).toBe(403);
    const desencontro = montar({
      paciente_id: outro,
      dados: rota === 'retrato-equipe' ? null : [],
    });
    expect((await desencontro.atender(rota)).status).toBe(503);
    expect(negativa.decifrar).not.toHaveBeenCalled();
    expect(desencontro.decifrar).not.toHaveBeenCalled();
  },
);
