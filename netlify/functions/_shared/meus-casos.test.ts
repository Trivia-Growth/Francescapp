import { expect, it, vi } from 'vitest';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { atenderMeusCasosCom } from './meus-casos.ts';

// J4a: a rota só valida a entrada, atesta e projeta os nomes; quem autoriza e decide o papel
// em cada caso é a RPC (supabase/tests/meus_casos_local.sql). Aqui: as recusas da borda e a
// projeção, que não pode deixar envelope cifrado nem perder a ordem do servidor.
const sessao = '20000000-0000-4000-8000-000000000006';
const usuario = '10000000-0000-4000-8000-000000000002';
const casoA = '40000000-0000-4000-8000-000000000031';
const casoB = '40000000-0000-4000-8000-000000000032';
const profissional = '10000000-0000-4000-8000-000000000009';
const operacao = '30000000-0000-4000-8000-000000000009';
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture',
  chavesDeCifra: { fixture: new Uint8Array(32).fill(7) },
  chaveHmac: new Uint8Array(32).fill(9),
});

function montar(resposta: unknown, user: { id: string } | null = { id: usuario }) {
  const rpc = vi.fn((_nome: string, _args: unknown) => ({
    abortSignal: async () => ({ data: resposta, error: null, status: 200 }),
  }));
  const atestarEntrada = vi.fn(async () => ({
    atestado: { mac: 'fixture' },
    entradaCanonica: '{}',
    dadosCanonicos: '{}',
  }));
  const contexto = {
    cookiesAlterados: false,
    cliente: {
      auth: { getUser: async () => ({ data: { user }, error: null }) },
      schema: () => ({ rpc }),
    },
  };
  const cofre = { cifra, atestador: { atestarEntrada } };
  return {
    rpc,
    atestarEntrada,
    atender: (caminho: string, comSessao = true, metodo = 'GET') =>
      atenderMeusCasosCom(
        new Request(`http://localhost${caminho}`, {
          method: metodo,
          headers: comSessao ? { 'x-sessao': sessao } : {},
        }),
        contexto as never,
        async () => cofre as never,
        'fixture',
      ),
  };
}

const nomeDoCaso = (id: string, nome: string) =>
  cifra.cifrar(nome, { tabela: 'cadastro.paciente', registro_id: id, campo: 'nome', formato: 1 });

it('projeta nomes e papéis na ordem do servidor, sem envelope cifrado na resposta', async () => {
  const { atender, rpc, atestarEntrada } = montar({
    motivos_disponiveis: true,
    revisao_disponivel: false,
    casos: [
      {
        paciente_id: casoB,
        papel: 'titular',
        motivos: [{ motivo: 'pendencia_vencida', desde: '2026-11-20' }],
        proximo_turno: {
          inicio: '2026-12-06T10:00:00+00:00',
          fim: '2026-12-06T14:00:00+00:00',
          profissional_id: profissional,
        },
      },
      { paciente_id: casoA, papel: 'atuo', motivos: [] },
    ],
    pacientes: [
      {
        paciente_id: casoA,
        nome: await nomeDoCaso(casoA, 'Ana Fictícia'),
        nome_preferencia: null,
        versao: 1,
      },
      {
        paciente_id: casoB,
        nome: await nomeDoCaso(casoB, 'Bruno Fictício'),
        nome_preferencia: await cifra.cifrar('Bruno', {
          tabela: 'cadastro.paciente',
          registro_id: casoB,
          campo: 'nome_preferencia',
          formato: 1,
        }),
        versao: 1,
      },
    ],
    profissionais: [
      {
        id: profissional,
        nome: {
          id: operacao,
          campo: 'nome',
          conteudo: await cifra.cifrar('Paula Plantão', {
            tabela: 'identidade.acesso_gerenciado',
            registro_id: operacao,
            campo: 'nome',
            formato: 1,
          }),
        },
      },
    ],
  });
  const resposta = await atender('/api/meus-casos');
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get('cache-control')).toBe('private, no-store');
  const { dados } = await resposta.json();
  expect(
    dados.casos.map((caso: { paciente_nome: string; papel: string }) => [
      caso.paciente_nome,
      caso.papel,
    ]),
  ).toEqual([
    ['Bruno · Bruno Fictício', 'titular'],
    ['Ana Fictícia', 'atuo'],
  ]);
  expect(dados.casos[0].proximo_turno.profissional_nome).toBe('Paula Plantão');
  expect(JSON.stringify(dados)).not.toContain('ciphertext');
  expect(atestarEntrada).toHaveBeenCalledWith(
    expect.objectContaining({
      operacao: 'api.meus_casos',
      session_id: sessao,
      usuario_id: usuario,
    }),
    expect.not.objectContaining({ paciente_id: expect.anything() }),
  );
  expect(rpc).toHaveBeenCalledWith('meus_casos', expect.anything());
});

it('a consulta de um caso viaja atestada; a recusa do banco vira 403', async () => {
  const { atender, atestarEntrada } = montar({ erro: { codigo: 'sem_permissao' } });
  const resposta = await atender(`/api/meus-casos?paciente_id=${casoA}`);
  expect(resposta.status).toBe(403);
  expect(atestarEntrada).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ paciente_id: casoA }),
  );
});

it('recusa na borda: sem sessão, sem usuário, entrada inválida ou repetida e método errado', async () => {
  const { atender, rpc } = montar({});
  expect((await atender('/api/meus-casos', false)).status).toBe(401);
  expect((await montar({}, null).atender('/api/meus-casos')).status).toBe(401);
  expect((await atender('/api/meus-casos?paciente_id=x')).status).toBe(422);
  expect((await atender(`/api/meus-casos?paciente_id=${casoA}&paciente_id=${casoB}`)).status).toBe(
    422,
  );
  expect((await atender('/api/meus-casos?limite=5')).status).toBe(422);
  expect((await atender('/api/meus-casos', true, 'POST')).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});

it('resposta fora do contrato do banco não chega à tela', async () => {
  const { atender } = montar({ casos: [{ paciente_id: casoA, papel: 'dono' }] });
  expect((await atender('/api/meus-casos')).status).toBe(503);
});
