import { expect, it, vi } from 'vitest';
import { criarCursorCarteira } from '../../../packages/cadastro/src/cursor-carteira.ts';
import { caminhoTelaLista } from '../../../packages/contracts/src/tela-lista.ts';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { consultarTelaLista } from './lista-casos.ts';

const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const pedido = (dados: unknown) =>
  new Request(`https://app.example${caminhoTelaLista}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://app.example' },
    body: JSON.stringify(dados),
  });
const resumo = {
  escopo: 'carteira_autorizada',
  total_casos: 2,
  casos_com_pendencia_aberta: 0,
  cadastros_na_semana: 0,
  semana: { inicio: '2026-11-30', fim_exclusivo: '2026-12-07', fuso: 'America/Sao_Paulo' },
  casos_aguardando_retorno: 0,
  casos_ativos: 2,
  distribuicao_por_situacao: [{ situacao: 'ativo', quantidade: 2 }],
};
const distribuicao = {
  total: 2,
  sem_etapa: 1,
  etapas: ['diagnostico', 'planejamento', 'implementacao', 'coordenacao', 'monitoramento'].map(
    (etapa, i) => ({
      etapa,
      quantidade: i === 0 ? 1 : 0,
    }),
  ),
};

async function cenario(
  perfil: 'administrador' | 'profissional' = 'administrador',
  ajustar?: (r: Record<string, unknown>) => void,
) {
  const chave = new Uint8Array(32).fill(7);
  const cifra = criarCifraAutenticada({
    keyIdAtiva: 'fixture',
    chavesDeCifra: { fixture: chave },
    chaveHmac: new Uint8Array(32).fill(8),
  });
  const cofre = {
    cifra,
    atestador: criarAtestadorOperacao({ keyId: 'fixture', chave: new Uint8Array(32).fill(9) }),
    cursor: await criarCursorCarteira(chave),
    chavesIdempotencia: {},
  };
  const identidade = { usuario_id: id(5000), session_id: id(6000), perfil };
  const itens = await Promise.all(
    ['Ana Fictícia', 'Bruno Fictício'].map(async (nome, i) => ({
      paciente_id: id(i + 1),
      nome: await cifra.cifrar(nome, {
        tabela: 'cadastro.paciente',
        registro_id: id(i + 1),
        campo: 'nome',
        formato: 1,
      }),
      nome_preferencia: null,
      versao: 1,
      ...(perfil === 'administrador' ? { situacao: 'ativo', responsavel_usuario_id: null } : {}),
      sinal: { estado: 'em_dia', motivos: ['Motivo fictício'] },
    })),
  );
  const executarTela = vi.fn<Parameters<typeof consultarTelaLista>[1]['executarTela']>(
    async ({ p_request_id }) => {
      const resposta: Record<string, unknown> = {
        versao: 1,
        perfil,
        request_id: p_request_id,
        pagina: { estado: 'ok', dados: { itens, proximo_cursor: id(2) } },
        enriquecimento: {
          estado: 'ok',
          dados: itens.map(({ paciente_id }, i) => ({
            id: paciente_id,
            codigo: `CASO-000${i + 1}`,
            responsavel: null,
            ultimo_contato: null,
            agenda_eventos: [],
            agenda_requer_consulta: false,
            agenda_indisponivel: false,
            objetivos: [],
            tarefas: [],
          })),
        },
        etapas: {
          estado: 'ok',
          dados: {
            itens: [
              { paciente_id: id(1), etapa: 'diagnostico' },
              { paciente_id: id(2), etapa: null },
            ],
          },
        },
        resumo: { estado: 'ok', dados: resumo },
        distribuicao_etapas:
          perfil === 'administrador'
            ? { estado: 'ok', dados: distribuicao }
            : { estado: 'sem_permissao' },
      };
      ajustar?.(resposta);
      return resposta;
    },
  );
  const portas = {
    identidade,
    cofre,
    executarTela,
    metadados: (requestId: string) => ({
      request_id: requestId,
      key_id: 'fixture',
      emitido_em: new Date().toISOString(),
      expira_em: new Date(Date.now() + 30_000).toISOString(),
    }),
  };
  return { portas, executarTela };
}

it('uma RPC traz página decifrada e enriquecida, etapas, cursor selado, resumo e distribuição', async () => {
  const { portas, executarTela } = await cenario();
  const resposta = await consultarTelaLista(pedido({ limite: 20 }), portas);
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get('cache-control')).toContain('no-store');
  const { dados } = await resposta.json();
  expect(executarTela).toHaveBeenCalledOnce();
  const chamada = executarTela.mock.calls[0]?.[0];
  if (!chamada) throw new Error('sem chamada');
  const { p_request_id, p_comando } = chamada;
  expect(p_comando.entrada).toMatchObject({
    limite: 20,
    request_id: p_request_id,
    atestado: { operacao: 'api.tela_lista' },
  });
  expect(p_comando.carteira).toMatchObject({
    entrada: {
      limite: 20,
      request_id: p_request_id,
      atestado: { operacao: 'api.listar_pacientes' },
    },
  });
  expect(dados.pagina.estado).toBe('ok');
  expect(dados.pagina.dados.itens.map((i: { nome: string }) => i.nome)).toEqual([
    'Ana Fictícia',
    'Bruno Fictício',
  ]);
  expect(dados.pagina.dados.itens[0]).toMatchObject({
    codigo: 'CASO-0001',
    etapa: 'diagnostico',
    responsavel_nome: null,
  });
  expect(dados.pagina.dados.proximo_cursor).toEqual(expect.any(String));
  expect(dados.pagina.dados.proximo_cursor).not.toBe(id(2));
  expect(dados).toMatchObject({
    versao: 1,
    perfil: 'administrador',
    agenda: 'nao_requer',
    resumo: { estado: 'ok' },
    distribuicao_etapas: { estado: 'ok' },
  });
});

it('recusas do banco viram 404, 401 e 403, sem corpo de dados', async () => {
  for (const [codigo, status] of [
    ['indisponivel', 404],
    ['nao_autenticado', 401],
    ['sem_permissao', 403],
  ] as const) {
    const { portas } = await cenario('administrador');
    portas.executarTela = vi.fn(async () => ({ erro: { codigo } }));
    const resposta = await consultarTelaLista(pedido({ limite: 20 }), portas);
    expect(resposta.status).toBe(status);
    expect(await resposta.json()).not.toHaveProperty('dados');
  }
});

it('entrada fora da tela (busca, cursor) é 422 sem RPC; filtro de Administradora recusado pelo banco é 403', async () => {
  const { portas, executarTela } = await cenario('profissional');
  expect((await consultarTelaLista(pedido({ limite: 20, busca: 'Ana' }), portas)).status).toBe(422);
  expect((await consultarTelaLista(pedido({ limite: 20, cursor: 'x' }), portas)).status).toBe(422);
  expect(executarTela).not.toHaveBeenCalled();
  // Só o token passa pela Edge: o perfil vem da RPC, e o banco recusa a página do Profissional
  // com filtro da Administradora (entrada inválida), que aqui vira 403 como na rota rica.
  portas.executarTela = vi.fn(async () => ({ erro: { codigo: 'entrada_invalida' } }));
  expect(
    (await consultarTelaLista(pedido({ filtros: { situacao: 'ativo' } }), portas)).status,
  ).toBe(403);
  expect(
    (await consultarTelaLista(pedido({ filtros: { pendencia: 'abertas' } }), portas)).status,
  ).toBe(422);
});

it('bloco com erro fica isolado e a agenda pede a rota rica quando algum caso exige', async () => {
  const { portas } = await cenario('profissional', (r) => {
    r.resumo = { estado: 'erro' };
    const caso = (r.enriquecimento as { dados: { agenda_requer_consulta: boolean }[] }).dados[1];
    if (caso) caso.agenda_requer_consulta = true;
  });
  const { dados } = await (await consultarTelaLista(pedido({}), portas)).json();
  expect(dados.resumo).toEqual({ estado: 'erro' });
  expect(dados.distribuicao_etapas).toEqual({ estado: 'sem_permissao' });
  expect(dados.agenda).toBe('consultar');
  expect(dados.pagina.dados.itens[1]).toMatchObject({
    proxima_acao: null,
    proxima_acao_estado: 'indisponivel',
  });
  expect(dados.pagina.dados.itens[0]).not.toHaveProperty('responsavel_nome');
});

it('responsável vindo para o Profissional ou resposta de outro pedido derruba o pedido', async () => {
  const { portas } = await cenario('profissional', (r) => {
    const caso = (r.enriquecimento as { dados: { responsavel: unknown }[] }).dados[0];
    if (caso)
      caso.responsavel = {
        id: id(9),
        campo: 'nome',
        conteudo: {},
      };
  });
  expect((await consultarTelaLista(pedido({}), portas)).status).toBe(503);
  const outro = await cenario('administrador', (r) => {
    r.request_id = id(777);
  });
  expect((await consultarTelaLista(pedido({}), outro.portas)).status).toBe(503);
});

it('recusa do enriquecimento ou de Etapas é a recusa do pedido, e a falha deles é 503, como na rota rica', async () => {
  const casos: [Record<string, unknown>, number][] = [
    [{ enriquecimento: { estado: 'sem_permissao' } }, 403],
    [{ enriquecimento: { estado: 'erro' } }, 503],
    [{ etapas: { estado: 'sem_permissao' } }, 403],
    [{ etapas: { estado: 'erro' } }, 503],
  ];
  for (const [ajuste, status] of casos) {
    const { portas } = await cenario('administrador', (r) => Object.assign(r, ajuste));
    expect((await consultarTelaLista(pedido({}), portas)).status).toBe(status);
  }
  // Etapas desligado ou não pedido (sem caso clínico): a página segue sem a coluna.
  const { portas } = await cenario('administrador', (r) => {
    r.etapas = { estado: 'indisponivel' };
  });
  const { dados } = await (await consultarTelaLista(pedido({}), portas)).json();
  expect(dados.pagina.dados.itens[0]).not.toHaveProperty('etapa');
});
