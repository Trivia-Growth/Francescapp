import { expect, it, vi } from 'vitest';
import { criarCursorCarteira } from '../../../packages/cadastro/src/cursor-carteira.ts';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { caminhoListaCasos } from '../../../packages/contracts/src/lista-casos.ts';
import { criarRotaPacientes } from './rota-pacientes.ts';
import { consultarListaCasos, leituraEtapasDoRpc } from './lista-casos.ts';

const id = (numero: number) => `10000000-0000-4000-8000-${String(numero).padStart(12, '0')}`;
const identidade = { usuario_id: id(5000), session_id: id(6000), perfil: 'administrador' };
const pedido = (dados: unknown, query = '') =>
  new Request(`https://app.example${caminhoListaCasos}${query}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'https://app.example',
      'x-sessao': identidade.session_id,
    },
    body: JSON.stringify(dados),
  });

async function cenario(nomes: string[]) {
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
  const casos = await Promise.all(
    nomes.map(async (nome, i) => {
      const paciente_id = id(i + 1);
      return {
        paciente_id,
        nome: await cifra.cifrar(nome, {
          tabela: 'cadastro.paciente',
          registro_id: paciente_id,
          campo: 'nome',
          formato: 1,
        }),
        nome_preferencia: null,
        versao: 1,
        situacao: 'ativo',
        responsavel_usuario_id: null,
        sinal: {
          estado: i === 51 ? 'atencao_operacional' : 'em_dia',
          motivos: ['Motivo fictício'],
        },
      };
    }),
  );
  const executarPagina = vi.fn<Parameters<typeof consultarListaCasos>[1]['executarPagina']>(
    async ({ p_entrada: { entrada } }) => {
      const inicio = entrada.cursor
        ? casos.findIndex(({ paciente_id }) => paciente_id === entrada.cursor) + 1
        : 0;
      const itens = casos.slice(inicio, inicio + entrada.limite);
      return {
        ok: true,
        dados: {
          itens,
          proximo_cursor: inicio + itens.length < casos.length ? itens.at(-1)?.paciente_id : null,
        },
        request_id: entrada.request_id,
      };
    },
  );
  const enriquecer = vi.fn<Parameters<typeof consultarListaCasos>[1]['enriquecer']>(
    async ({ p_transporte: { entrada } }) => ({
      request_id: entrada.request_id,
      dados: (entrada.pacientes as string[]).map((paciente) => ({
        id: paciente,
        codigo: `CASO-${paciente.slice(-4)}`,
        responsavel: null,
        ultimo_contato: null,
        agenda_eventos: [],
        agenda_requer_consulta: false,
        agenda_indisponivel: false,
        objetivos: [],
        tarefas: [],
      })),
    }),
  );
  return {
    identidade,
    revalidar: vi.fn<Parameters<typeof consultarListaCasos>[1]['revalidar']>(
      async () => identidade,
    ),
    cofre,
    executarPagina,
    enriquecer,
    metadados: (requestId: string) => ({
      request_id: requestId,
      key_id: 'fixture',
      emitido_em: new Date().toISOString(),
      expira_em: new Date(Date.now() + 30_000).toISOString(),
    }),
  };
}

it('busca além do primeiro lote, preserva o cursor e mantém o termo fora das RPCs', async () => {
  const portas = await cenario([
    ...Array.from({ length: 50 }, (_, i) => `Pessoa ${i}`),
    'Ágata Um',
    'Agata Dois',
  ]);
  const primeira = await consultarListaCasos(pedido({ busca: 'AGATA', limite: 1 }), portas);
  expect(primeira.status).toBe(200);
  expect(primeira.headers.get('Cache-Control')).toBe('private, no-store');
  const resposta = await primeira.json();
  expect(resposta.dados.itens).toMatchObject([
    { id: id(51), codigo: 'CASO-0051', proxima_acao: null },
  ]);
  expect(resposta.dados.proximo_cursor).toBeTypeOf('string');
  expect(portas.executarPagina).toHaveBeenCalledTimes(2);
  expect(portas.enriquecer).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(portas.executarPagina.mock.calls)).not.toContain('AGATA');
  expect(JSON.stringify(portas.enriquecer.mock.calls)).not.toContain('AGATA');

  const segunda = await consultarListaCasos(
    pedido({ busca: 'AGATA', limite: 1, cursor: resposta.dados.proximo_cursor }),
    portas,
  );
  expect((await segunda.json()).dados).toMatchObject({
    itens: [{ id: id(52), codigo: 'CASO-0052' }],
    proximo_cursor: null,
  });
});

it('aplica o motivo antes do corte e falha fechado se perder o vínculo durante o enriquecimento', async () => {
  const portas = await cenario(Array.from({ length: 52 }, (_, i) => `Pessoa ${i}`));
  const consulta = { limite: 1, filtros: { motivo: 'atencao_operacional' } };
  const resposta = await consultarListaCasos(pedido(consulta), portas);
  expect((await resposta.json()).dados.itens).toMatchObject([{ id: id(52) }]);
  portas.enriquecer.mockResolvedValueOnce({ erro: { codigo: 'sem_permissao' } });
  const negada = await consultarListaCasos(pedido(consulta), portas);
  expect(negada.status).toBe(403);
  expect(await negada.json()).not.toHaveProperty('dados');
});

it('recusa cursor de outra sessão e conserva a projeção sem campos ricos para a conta técnica', async () => {
  const portas = await cenario(['Pessoa']);
  const codigoTecnico = {
    id: id(1),
    codigo: null,
    responsavel: null,
    ultimo_contato: null,
    agenda_eventos: [],
    agenda_requer_consulta: false,
    agenda_indisponivel: false,
    objetivos: [],
    tarefas: [],
  };
  portas.enriquecer.mockImplementationOnce(async ({ p_transporte }) => ({
    request_id: p_transporte.entrada.request_id,
    dados: [codigoTecnico],
  }));
  const pagina = await consultarListaCasos(pedido({}), portas);
  const { dados } = await pagina.json();
  expect(dados.itens[0]).not.toHaveProperty('codigo');
  expect(dados.itens[0]).not.toHaveProperty('ultimo_contato');
  const outro = await portas.cofre.cursor.emitir(id(1), {
    usuarioId: identidade.usuario_id,
    sessaoId: id(9000),
  });
  const invalida = await consultarListaCasos(pedido({ cursor: outro }), portas);
  expect(invalida.status).toBe(422);
});

it('distingue busca que excede o teto de um resultado vazio', async () => {
  const portas = await cenario(Array.from({ length: 501 }, (_, i) => `Pessoa ${i}`));
  const resposta = await consultarListaCasos(pedido({ busca: 'Ágata' }), portas);
  expect(resposta.status).toBe(429);
  expect(await resposta.json()).toMatchObject({
    erro: { codigo: 'limite_excedido', mensagem: 'Refine a busca para consultar menos casos.' },
  });
  expect(portas.executarPagina).toHaveBeenCalledTimes(10);
});

it('mantém a rota fechada com a flag desligada antes de abrir conexão', async () => {
  const configurar = vi.fn(() => {
    throw new Error();
  });
  expect((await criarRotaPacientes({}, configurar)(pedido({}))).status).toBe(404);
  expect(configurar).not.toHaveBeenCalled();
});

it('deriva prazo do objetivo e aceita apenas o compromisso da agenda com vínculo vigente', async () => {
  const portas = await cenario(['Pessoa']);
  const data = '2099-09-10';
  const hoje = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const objetivo = await portas.cofre.cifra.cifrar(
    JSON.stringify({
      objetivo: {
        descricao: 'Objetivo fictício',
        area: 'Área fictícia',
        responsavel: 'Equipe',
        situacaoInicial: 'Registrada',
        observacaoProgresso: 'Em acompanhamento',
        dataRevisao: data,
        estado: 'em andamento',
      },
      ator_usuario_id: identidade.usuario_id,
      data: new Date().toISOString(),
    }),
    {
      tabela: 'cadastro.objetivo_cuidado_versao',
      paciente_id: id(1),
      objetivo_id: id(100),
      registro_id: id(101),
      versao: 1,
      campo: 'conteudo',
      formato: 1,
    },
  );
  portas.enriquecer.mockImplementation(async ({ p_transporte }) => ({
    request_id: p_transporte.entrada.request_id,
    dados: [
      {
        id: id(1),
        codigo: 'CASO-0001',
        responsavel: null,
        ultimo_contato: null,
        agenda_eventos: p_transporte.entrada.eventos_futuros ? ['vinculado'] : [],
        agenda_requer_consulta: !p_transporte.entrada.eventos_futuros,
        agenda_indisponivel: false,
        objetivos: [{ id: id(101), raiz: id(100), versao: 1, conteudo: objetivo }],
        tarefas: [],
      },
    ],
  }));
  const lerAgenda = vi.fn(async () => ({
    dados: [
      { id: 'vinculado', inicio: hoje },
      { id: 'sem_vinculo', inicio: new Date().toISOString().slice(0, 10) },
      { id: 'vinculo_passado', inicio: '2020-01-01T12:00:00Z' },
    ],
  }));
  const resposta = await consultarListaCasos(pedido({}), { ...portas, lerAgenda });
  expect(resposta.status).toBe(200);
  const { dados } = await resposta.json();
  expect(dados.itens[0]).toMatchObject({
    prazo: data,
    proxima_acao: { tipo: 'compromisso', data: hoje },
  });
  expect(dados.itens[0]).not.toHaveProperty('agenda_eventos');
  expect(dados.itens[0]).not.toHaveProperty('objetivos');
  expect(lerAgenda).toHaveBeenCalledOnce();
  expect(portas.enriquecer).toHaveBeenCalledTimes(2);
  expect(portas.enriquecer.mock.calls[1]?.[0].p_transporte.entrada.eventos_futuros).not.toContain(
    'vinculo_passado',
  );
});

it.each([{ responsavel: id(1) }, { situacao: 'ativo' }])(
  'recusa filtro administrativo %j para profissional antes de ler a Carteira',
  async (filtros) => {
    const portas = await cenario(['Pessoa']);
    const resposta = await consultarListaCasos(pedido({ filtros }), {
      ...portas,
      identidade: { ...identidade, perfil: 'profissional' },
    });
    expect(resposta.status).toBe(403);
    expect(portas.executarPagina).not.toHaveBeenCalled();
    expect(portas.enriquecer).not.toHaveBeenCalled();
  },
);

it('recusa query string antes de ler a Carteira', async () => {
  const portas = await cenario(['Pessoa']);
  const resposta = await consultarListaCasos(pedido({}, '?busca=invalida'), portas);
  expect(resposta.status).toBe(422);
  expect(portas.executarPagina).not.toHaveBeenCalled();
});

it('indica próxima ação indisponível quando a agenda autorizada excede o teto', async () => {
  const portas = await cenario(['Pessoa']);
  portas.enriquecer.mockImplementation(async ({ p_transporte: { entrada } }) => ({
    request_id: entrada.request_id,
    dados: [
      {
        id: id(1),
        codigo: 'CASO-0001',
        responsavel: null,
        ultimo_contato: null,
        agenda_eventos: [],
        agenda_requer_consulta: !entrada.eventos_futuros,
        agenda_indisponivel: Boolean(entrada.eventos_futuros),
        objetivos: [],
        tarefas: [],
      },
    ],
  }));
  const inicio = new Date(Date.now() + 86_400_000).toISOString();
  const lerAgenda = async () => ({
    dados: Array.from({ length: 51 }, (_, i) => ({ id: `futuro_${i}`, inicio })),
  });
  const resposta = await consultarListaCasos(pedido({}), { ...portas, lerAgenda });
  expect(resposta.status).toBe(200);
  expect((await resposta.json()).dados.itens[0]).toMatchObject({
    proxima_acao: null,
    proxima_acao_estado: 'indisponivel',
  });
});

it('busca e projeta o responsável autorizado para administrador', async () => {
  const portas = await cenario(['Pessoa que não corresponde à busca']);
  const idResponsavel = id(30);
  const conteudo = await portas.cofre.cifra.cifrar('Ágata Souza', {
    tabela: 'identidade.acesso_gerenciado',
    registro_id: idResponsavel,
    campo: 'nome',
    formato: 1,
  });
  portas.enriquecer.mockImplementation(async ({ p_transporte: { entrada } }) => ({
    request_id: entrada.request_id,
    dados: [
      {
        id: id(1),
        codigo: 'CASO-0001',
        responsavel: { id: idResponsavel, campo: 'nome', conteudo },
        ultimo_contato: null,
        agenda_eventos: [],
        agenda_requer_consulta: false,
        agenda_indisponivel: false,
        objetivos: [],
        tarefas: [],
      },
    ],
  }));
  const resposta = await consultarListaCasos(pedido({ busca: 'agata' }), portas);
  expect(resposta.status).toBe(200);
  expect((await resposta.json()).dados.itens[0]).toMatchObject({
    id: id(1),
    responsavel_nome: 'Ágata Souza',
  });
});

const etapasDe = (pacientes: string[]) => ({
  itens: pacientes.map((paciente_id) => ({ paciente_id, etapa: 'planejamento' })),
});

it('Etapas segue depois do enriquecimento e corre junto com a revalidação da sessão', async () => {
  // Diagnóstico de 05/12/2026: 5 → 4 RPCs em série sem antecipar a última conferência de vínculo.
  const portas = await cenario(['Pessoa A', 'Pessoa B']);
  const ordem: string[] = [];
  let liberarEtapas!: () => void;
  const enriquecerOriginal = portas.enriquecer.getMockImplementation();
  portas.enriquecer.mockImplementation(async (entrada) => {
    ordem.push('enriquecer');
    return enriquecerOriginal?.(entrada);
  });
  portas.revalidar.mockImplementation(async () => {
    ordem.push('revalidar');
    return identidade;
  });
  const lerEtapas = vi.fn(async (pacientes: string[]) => {
    ordem.push('etapas');
    await new Promise<void>((resolver) => {
      liberarEtapas = resolver;
    });
    return etapasDe(pacientes);
  });
  const resposta = consultarListaCasos(pedido({ limite: 20 }), { ...portas, lerEtapas });
  await vi.waitFor(() => expect(ordem).toContain('etapas'));
  await vi.waitFor(() => expect(ordem).toContain('revalidar'));
  expect(ordem.indexOf('enriquecer')).toBeLessThan(ordem.indexOf('etapas'));
  liberarEtapas();
  const corpo = await (await resposta).json();
  expect(corpo.dados.itens).toMatchObject([
    { id: id(1), etapa: 'planejamento' },
    { id: id(2), etapa: 'planejamento' },
  ]);
});

it('Etapas desligada mantém a lista; falha técnica ou recusa de Etapas fecham a resposta', async () => {
  const portas = await cenario(['Pessoa A']);
  const desligada = await consultarListaCasos(pedido({ limite: 20 }), {
    ...portas,
    lerEtapas: async () => ({ erro: { codigo: 'nao_encontrado' } }),
  });
  expect(desligada.status).toBe(200);
  expect((await desligada.json()).dados.itens[0]).not.toHaveProperty('etapa');
  for (const [leitura, status] of [
    [{ erro: { codigo: 'servico_indisponivel' } }, 503],
    [null, 503],
    [{ itens: 'ilegível' }, 503],
    [{ erro: { codigo: 'sem_permissao' } }, 403],
    [{ erro: { codigo: 'nao_autenticado' } }, 401],
  ] as const) {
    const resposta = await consultarListaCasos(pedido({ limite: 20 }), {
      ...portas,
      lerEtapas: async () => leitura,
    });
    expect(resposta.status).toBe(status);
    expect(await resposta.json()).not.toHaveProperty('dados');
  }
});

it('vínculo revogado entre o enriquecimento e Etapas: Etapas devolve o lote sem o caso e a lista recusa', async () => {
  // SC-VIS-036-B: sessão e perfil seguem válidos, só o vínculo cai. Etapas é a última
  // conferência de vínculo e continua depois da projeção.
  const portas = await cenario(['Pessoa A', 'Pessoa B']);
  const resposta = await consultarListaCasos(pedido({ limite: 20 }), {
    ...portas,
    lerEtapas: async (pacientes: string[]) => etapasDe(pacientes.slice(1)),
  });
  expect(resposta.status).toBe(403);
  expect(await resposta.json()).not.toHaveProperty('dados');
});

it('o adaptador real traduz erro do cliente RPC de Etapas em indisponível, não em "sem etapa"', () => {
  expect(leituraEtapasDoRpc({ status: 500, error: { code: '57014' }, data: null }, false)).toEqual({
    erro: { codigo: 'servico_indisponivel' },
  });
  expect(leituraEtapasDoRpc({ status: 401, error: {}, data: null }, false)).toEqual({
    erro: { codigo: 'nao_autenticado' },
  });
  expect(leituraEtapasDoRpc({ status: 200, error: null, data: etapasDe([]) }, true)).toEqual({
    erro: { codigo: 'nao_autenticado' },
  });
  const desligada = { erro: { codigo: 'nao_encontrado' } };
  expect(leituraEtapasDoRpc({ status: 200, error: null, data: desligada }, false)).toBe(desligada);
});

it('revalidação recusada continua derrubando a resposta mesmo correndo junto com Etapas', async () => {
  const portas = await cenario(['Pessoa A']);
  portas.revalidar.mockResolvedValueOnce(null);
  const resposta = await consultarListaCasos(pedido({ limite: 20 }), {
    ...portas,
    lerEtapas: async (pacientes: string[]) => etapasDe(pacientes),
  });
  expect(resposta.status).toBe(401);
});
