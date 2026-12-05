import { expect, it, vi } from 'vitest';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { atenderCentralOperacaoCom } from './central-operacao.ts';

// J3: a rota só valida a entrada, atesta e projeta o nome; quem autoriza é a RPC (testes SQL
// em supabase/tests/central_atencao_local.sql). Aqui: 401, 403, 422 e 200 da borda.
const sessao = '20000000-0000-4000-8000-000000000006';
const usuario = '10000000-0000-4000-8000-000000000002';
const caso = '40000000-0000-4000-8000-000000000031';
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
    atender: (caminho: string, comSessao = true) =>
      atenderCentralOperacaoCom(
        new Request(`http://localhost${caminho}`, {
          headers: comSessao ? { 'x-sessao': sessao } : {},
        }),
        contexto as never,
        async () => cofre as never,
        'fixture',
      ),
  };
}

it('Administradora recebe os casos em atenção com o nome projetado no servidor', async () => {
  const nome = await cifra.cifrar('Maria Fictícia', {
    tabela: 'cadastro.paciente',
    registro_id: caso,
    campo: 'nome',
    formato: 1,
  });
  const { atender, rpc, atestarEntrada } = montar({
    dias_sem_registro: 7,
    total: 1,
    proximo_cursor: null,
    casos: [{ paciente_id: caso, motivos: [{ motivo: 'sem_registro', desde: '2026-11-20' }] }],
    pacientes: [{ paciente_id: caso, nome, nome_preferencia: null, versao: 1 }],
  });
  const resposta = await atender('/api/operacao/atencao?limite=10');
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get('cache-control')).toBe('private, no-store');
  const { dados } = await resposta.json();
  expect(dados.casos).toEqual([
    {
      paciente_id: caso,
      paciente_nome: 'Maria Fictícia',
      motivos: [{ motivo: 'sem_registro', desde: '2026-11-20' }],
    },
  ]);
  expect(JSON.stringify(dados)).not.toContain('ciphertext');
  expect(atestarEntrada).toHaveBeenCalledWith(
    expect.objectContaining({ operacao: 'api.operacao_atencao', session_id: sessao }),
    expect.objectContaining({ limite: 10 }),
  );
  expect(rpc).toHaveBeenCalledWith('operacao_atencao', expect.anything());
});

it('um nome de caso que não decifra não derruba o bloco de atenção', async () => {
  const { atender } = montar({
    dias_sem_registro: 7,
    total: 1,
    proximo_cursor: null,
    casos: [{ paciente_id: caso, motivos: [{ motivo: 'sem_registro', desde: null }] }],
    pacientes: [
      {
        paciente_id: caso,
        nome: {
          formato: 1,
          key_id: 'fixture',
          nonce: 'AAAAAAAAAAAAAAAA',
          ciphertext: 'YQ',
          tag: 'AAAAAAAAAAAAAAAAAAAAAA',
        },
        nome_preferencia: null,
        versao: 1,
      },
    ],
  });
  const resposta = await atender('/api/operacao/atencao');
  expect(resposta.status).toBe(200);
  expect((await resposta.json()).dados.casos[0].paciente_nome).toBe('Nome indisponível');
});

it('indicadores aceitam só o formato operacional e projetam o nome do Case Manager', async () => {
  const cm = '10000000-0000-4000-8000-000000000004';
  const operacao = '30000000-0000-4000-8000-000000000004';
  const nome = await cifra.cifrar('Bea Coordenação', {
    tabela: 'identidade.acesso_gerenciado',
    registro_id: operacao,
    campo: 'nome',
    formato: 1,
  });
  const base = {
    data: '2026-12-04',
    casos: { total: 3, por_situacao: { ativo: 2 }, sem_situacao: 1, por_etapa: null },
    turnos: { previstos_hoje: 2, em_andamento: 1, encerrados_hoje: 0, nao_encerrados: 1 },
    familia: {
      aguardando: 1,
      mais_antigo: '2026-12-02',
      respondidos_30d: 2,
      mediana_dias_30d: 1,
    },
  };
  const carga = { responsavel_id: cm, casos: 2, em_atencao: 1, com_pendencia_vencida: 0 };
  const indicadores = {
    ...base,
    carteira: {
      casos_sem_responsavel: 0,
      sem_responsavel_em_atencao: 0,
      responsaveis: [{ ...carga, nome: { id: operacao, campo: 'nome', conteudo: nome } }],
    },
  };
  const ok = await montar(indicadores).atender('/api/operacao/indicadores');
  expect(ok.status).toBe(200);
  const { dados } = await ok.json();
  expect(dados).toEqual({
    ...base,
    carteira: {
      casos_sem_responsavel: 0,
      sem_responsavel_em_atencao: 0,
      responsaveis: [{ ...carga, nome: 'Bea Coordenação' }],
    },
  });
  expect(JSON.stringify(dados)).not.toContain('ciphertext');
  // Um campo a mais (por exemplo, financeiro) vindo do banco não atravessa a borda.
  const vazado = await montar({ ...indicadores, recebido: 1000 }).atender(
    '/api/operacao/indicadores',
  );
  expect(vazado.status).toBe(503);
});

it('recusa da RPC vira 403 e sessão ausente ou inválida vira 401', async () => {
  const negado = montar({ erro: { codigo: 'sem_permissao' } });
  expect((await negado.atender(`/api/operacao/atencao?paciente_id=${caso}`)).status).toBe(403);
  expect((await negado.atender('/api/operacao/indicadores')).status).toBe(403);
  const semSessao = montar({});
  expect((await semSessao.atender('/api/operacao/atencao', false)).status).toBe(401);
  expect(semSessao.rpc).not.toHaveBeenCalled();
  const anonimo = montar({}, null);
  expect((await anonimo.atender('/api/operacao/indicadores')).status).toBe(401);
  expect(anonimo.rpc).not.toHaveBeenCalled();
});

it('entrada fora do contrato é recusada antes de qualquer leitura', async () => {
  const { atender, rpc } = montar({});
  for (const caminho of [
    '/api/operacao/atencao?limite=51',
    '/api/operacao/atencao?cursor=-1',
    '/api/operacao/atencao?limite=1&limite=2',
    '/api/operacao/atencao?outro=1',
    '/api/operacao/indicadores?x=1',
  ])
    expect((await atender(caminho)).status, caminho).toBe(422);
  expect((await atender('/api/operacao/outra')).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});
