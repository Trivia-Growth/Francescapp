import { describe, expect, it, vi } from 'vitest';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { operarAnamneseNativa } from './anamnese-nativa.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';

const usuario_id = 'a0000000-0000-4000-8000-000000000001';
const session_id = 'b0000000-0000-4000-8000-000000000002';
const paciente_id = 'c0000000-0000-4000-8000-000000000003';
const secoes = [
  {
    id: 'saude',
    camposEsperados: ['alergia'],
    respostas: [{ campo: 'alergia', estado: 'pendente' }],
  },
];
const request = () =>
  new Request('https://exemplo.test/', {
    headers: { 'x-sessao': session_id, 'x-chave-idempotencia': 'chave_ficticia_123456' },
  });
function portas() {
  const identidade = { usuario_id, session_id };
  const cifra = criarCifraAutenticada({
    keyIdAtiva: 'teste',
    chavesDeCifra: { teste: new Uint8Array(32).fill(2) },
    chaveHmac: new Uint8Array(32).fill(4),
  });
  return {
    idempotencia: criarIdempotenciaNativa(cifra),
    autorizar: async () => ({ estado: 'autorizado' as const, identidade }),
    revalidar: async () => ({ estado: 'autorizado' as const, identidade }),
    metadados: (request_id: string) => ({
      key_id: 'teste',
      request_id,
      emitido_em: '2026-11-04T12:00:00Z',
      expira_em: '2026-11-04T12:00:30Z',
    }),
    atestador: criarAtestadorOperacao({ keyId: 'teste', chave: new Uint8Array(32).fill(3) }),
    cifra,
    executar: vi.fn(
      async (
        _request: Request,
        { p_transporte }: { p_transporte: { entrada: Record<string, unknown> } },
      ) => {
        const entrada = p_transporte.entrada;
        return {
          ok: true,
          repeticao: false,
          request_id: entrada.request_id,
          dados: {
            registro_id: entrada.registro_id,
            paciente_id: entrada.paciente_id,
            versao: Number(entrada.versao_esperada) + 1,
            conteudo: entrada.conteudo,
          },
        };
      },
    ),
  };
}
describe('composição interna da anamnese', () => {
  it('cifra conteúdo, atesta e recupera versão com AAD vinculado', async () => {
    const deps = portas();
    const resultado = await operarAnamneseNativa(
      request(),
      { operacao: 'gravar', paciente_id, versao_esperada: 0, secoes },
      deps,
    );
    expect(resultado).toMatchObject({ ok: true, dados: { versao: 1, secoes } });
    const chamada = deps.executar.mock.calls[0];
    if (!chamada) throw new Error('Execução não ocorreu.');
    const transporte = chamada[1].p_transporte;
    expect(JSON.stringify(transporte)).not.toContain('alergia');
    expect(transporte.entrada.atestado).toMatchObject({
      operacao: 'api.gravar_anamnese',
      usuario_id,
      session_id,
    });
  });
  it.each(['gravar', 'incorporar_pre_anamnese'] as const)(
    'grava a origem inicial somente no comando interno de incorporação (%s)',
    async (operacao) => {
      const origem = { relato_id: 'd0000000-0000-4000-8000-000000000004', versao: 1 };
      const resposta = {
        campo: 'Motivo da procura',
        estado: 'informado',
        valor: 'Relato fictício',
        fonte: 'Família',
        data: '2026-12-07',
      };
      const secao = { id: 'Relatos da família', camposEsperados: [] };
      const resultado = await operarAnamneseNativa(
        request(),
        {
          operacao,
          paciente_id,
          versao_esperada: 0,
          secoes: [{ ...secao, respostas: [{ ...resposta, origem_pre_anamnese: origem }] }],
        },
        portas(),
      );
      if (!resultado.ok) throw new Error('Gravação recusada.');
      expect(resultado.dados).toEqual({
        versao: 1,
        secoes: [
          {
            ...secao,
            respostas: [
              operacao === 'gravar' ? resposta : { ...resposta, origem_pre_anamnese: origem },
            ],
          },
        ],
      });
    },
  );
  it('mantém digest lógico em tentativas e aceita versão original em repetição', async () => {
    const deps = portas();
    let primeira: Record<string, unknown> | undefined;
    const executar = vi.fn(
      async (
        _req: Request,
        { p_transporte }: { p_transporte: { entrada: Record<string, unknown> } },
      ) => {
        const entrada = p_transporte.entrada;
        primeira ??= entrada;
        return {
          ok: true,
          repeticao: primeira !== entrada,
          request_id: entrada.request_id,
          dados: {
            registro_id: primeira.registro_id,
            paciente_id,
            versao: 1,
            conteudo: primeira.conteudo,
          },
        };
      },
    );
    const comando = { operacao: 'gravar' as const, paciente_id, versao_esperada: 0, secoes };
    expect(await operarAnamneseNativa(request(), comando, { ...deps, executar })).toMatchObject({
      ok: true,
    });
    expect(await operarAnamneseNativa(request(), comando, { ...deps, executar })).toMatchObject({
      ok: true,
      dados: { versao: 1, secoes },
    });
    const entradas = executar.mock.calls.map((chamada) => chamada[1].p_transporte.entrada);
    expect(entradas[0]?.digest_idempotencia).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(entradas[0]?.digest_idempotencia).toBe(entradas[1]?.digest_idempotencia);
    expect(entradas[0]?.registro_id).not.toBe(entradas[1]?.registro_id);
    expect(entradas[0]?.chave_idempotencia).toBe('chave_ficticia_123456');
  });
  it('distingue conflito de chave e não entrega conteúdo', async () => {
    const deps = portas();
    const resultado = await operarAnamneseNativa(
      request(),
      { operacao: 'gravar', paciente_id, versao_esperada: 0, secoes },
      {
        ...deps,
        executar: async (_req, { p_transporte }) => ({
          ok: false,
          erro: { codigo: 'conflito_idempotencia' },
          request_id: p_transporte.entrada.request_id,
        }),
      },
    );
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'conflito_idempotencia' } });
  });
  it('rejeita gravação sem chave antes de executar', async () => {
    const deps = portas();
    const resultado = await operarAnamneseNativa(
      new Request('https://exemplo.test/', { headers: { 'x-sessao': session_id } }),
      { operacao: 'gravar', paciente_id, versao_esperada: 0, secoes },
      deps,
    );
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'entrada_invalida' } });
    expect(deps.executar).not.toHaveBeenCalled();
  });
  it('nega sessão divergente antes de executar', async () => {
    const deps = portas();
    const resultado = await operarAnamneseNativa(
      new Request('https://exemplo.test/'),
      { operacao: 'ler', paciente_id },
      deps,
    );
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'nao_autenticado' } });
    expect(deps.executar).not.toHaveBeenCalled();
  });
  it('não entrega conteúdo quando sessão é revogada durante leitura', async () => {
    const deps = portas();
    const resultado = await operarAnamneseNativa(
      request(),
      { operacao: 'ler', paciente_id },
      {
        ...deps,
        executar: async (_req, { p_transporte }) => ({
          ok: true,
          repeticao: false,
          request_id: p_transporte.entrada.request_id,
          dados: null,
        }),
        revalidar: async () => ({ estado: 'nao_autenticado' }),
      },
    );
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'nao_autenticado' } });
  });
});

describe('histórico privado', () => {
  it('atesta cursor e decifra versão com proveniência, recusando resposta fora da página', async () => {
    const deps = portas();
    const registro_id = 'd0000000-0000-4000-8000-000000000004';
    const conteudo = await deps.cifra.cifrar(JSON.stringify(secoes), {
      tabela: 'cadastro.anamnese_versao',
      paciente_id,
      registro_id,
      versao: 2,
      campo: 'conteudo',
      formato: 1,
    });
    const executar = vi.fn(
      async (
        _request: Request,
        { p_transporte }: { p_transporte: { entrada: Record<string, unknown> } },
      ) => ({
        ok: true,
        repeticao: false,
        request_id: p_transporte.entrada.request_id,
        dados: {
          registro_id,
          paciente_id,
          versao: 2,
          conteudo,
          criado_por_usuario_id: usuario_id,
          criado_em: '2026-11-04T12:00:00Z',
        },
      }),
    );
    const r = await operarAnamneseNativa(
      request(),
      { operacao: 'historico', paciente_id, antes_versao: 3 },
      { ...deps, executar },
    );
    expect(r).toMatchObject({
      ok: true,
      dados: { versao: 2, secoes, criado_por_usuario_id: usuario_id },
    });
    expect(executar.mock.calls[0]?.[1].p_transporte.entrada).toMatchObject({
      antes_versao: 3,
      atestado: { operacao: 'api.ler_anamnese' },
    });
    const fora = await operarAnamneseNativa(
      request(),
      { operacao: 'historico', paciente_id, antes_versao: 2 },
      { ...deps, executar },
    );
    expect(fora).toMatchObject({ ok: false, erro: { codigo: 'servico_indisponivel' } });
  });
});

it('projeta somente a faixa da leitura atual e respeita recusa e D5', async () => {
  const deps = portas();
  const nascimento = '2000-01-31';
  const nascimento_cifrado = await deps.cifra.cifrar(nascimento, {
    tabela: 'cadastro.paciente',
    registro_id: paciente_id,
    campo: 'data_nascimento',
    formato: 1,
  });
  const ler = (pode_editar?: false, revogada = false) =>
    operarAnamneseNativa(
      request(),
      { operacao: 'ler', paciente_id },
      {
        ...deps,
        executar: async (_req, { p_transporte }) => ({
          ok: true,
          repeticao: false,
          request_id: p_transporte.entrada.request_id,
          dados: null,
          nascimento_cifrado,
          ...(pode_editar === false ? { pode_editar } : {}),
        }),
        revalidar: revogada ? async () => ({ estado: 'nao_autenticado' }) : deps.revalidar,
      },
    );
  const vinculada = await ler();
  expect(vinculada).toMatchObject({ ok: true, dados: null, faixa: 'adulto' });
  expect(vinculada).not.toHaveProperty('nascimento_cifrado');
  expect(JSON.stringify(vinculada)).not.toContain(nascimento);
  const administrativa = await ler(false);
  expect(administrativa).toMatchObject({ ok: true, pode_editar: false, dados: null });
  expect(administrativa).not.toHaveProperty('faixa');
  const revogada = await ler(undefined, true);
  expect(revogada).toMatchObject({ ok: false, erro: { codigo: 'nao_autenticado' } });
  expect(revogada).not.toHaveProperty('faixa');
});

it('deriva a origem de pergunta orientada e preserva a classificação legada', async () => {
  const deps = portas();
  const registro_id = 'd0000000-0000-4000-8000-000000000004';
  const pergunta = { versao: 1, tipo: 'unica', opcoes: ['Com apoio', 'Por conta própria'] };
  const anterior = [
    {
      id: 'Funcionalidade',
      camposEsperados: ['Avulso', 'Roteiro antigo'],
      respostas: [
        { campo: 'Avulso', estado: 'pendente' },
        { campo: 'Roteiro antigo', estado: 'pendente', sugestao_etaria: true },
      ],
    },
  ];
  const conteudo = await deps.cifra.cifrar(JSON.stringify(anterior), {
    tabela: 'cadastro.anamnese_versao',
    paciente_id,
    registro_id,
    versao: 1,
    campo: 'conteudo',
    formato: 1,
  });
  const nascimento_cifrado = await deps.cifra.cifrar('2000-01-31', {
    tabela: 'cadastro.paciente',
    registro_id: paciente_id,
    campo: 'data_nascimento',
    formato: 1,
  });
  const resultado = await operarAnamneseNativa(
    request(),
    {
      operacao: 'gravar',
      paciente_id,
      versao_esperada: 1,
      secoes: [
        {
          id: 'Funcionalidade',
          camposEsperados: [
            'Avulso',
            'Roteiro antigo',
            'Pergunta nova',
            'Orientada',
            'Comum',
            'Fora do roteiro',
          ],
          respostas: [
            { campo: 'Avulso', estado: 'pendente', sugestao_etaria: true },
            { campo: 'Roteiro antigo', estado: 'pendente' },
            { campo: 'Pergunta nova', estado: 'pendente', sugestao_etaria: true },
            { campo: 'Orientada', estado: 'pendente', pergunta },
            { campo: 'Comum', estado: 'pendente', pergunta, sugestao_etaria: true },
            { campo: 'Fora do roteiro', estado: 'pendente', sugestao_etaria: true },
          ],
        },
      ],
    },
    {
      ...deps,
      lerRoteiro: async () => [
        'adulto | Funcionalidade :: Avulso',
        'adulto | Funcionalidade :: Pergunta nova',
        'adulto | Funcionalidade :: Orientada :: @unica :: Com apoio | Por conta própria',
        'Funcionalidade :: Comum :: @unica :: Com apoio | Por conta própria',
      ],
      executar: async (pedido, transporte) => {
        const entrada = transporte.p_transporte.entrada;
        if (entrada.versao_esperada !== undefined) return deps.executar(pedido, transporte);
        return {
          ok: true,
          repeticao: false,
          request_id: entrada.request_id,
          nascimento_cifrado,
          dados: { paciente_id, registro_id, versao: 1, conteudo },
        };
      },
    },
  );
  if (!resultado.ok) throw new Error('Gravação recusada.');
  expect(resultado.dados?.secoes[0]?.respostas).toEqual([
    { campo: 'Avulso', estado: 'pendente' },
    { campo: 'Roteiro antigo', estado: 'pendente', sugestao_etaria: true },
    { campo: 'Pergunta nova', estado: 'pendente', sugestao_etaria: true },
    { campo: 'Orientada', estado: 'pendente', pergunta, sugestao_etaria: true },
    { campo: 'Comum', estado: 'pendente', pergunta },
    { campo: 'Fora do roteiro', estado: 'pendente' },
  ]);
});

describe('origem do relato do Portal (2B)', () => {
  const origem = { relato_id: 'e0000000-0000-4000-8000-000000000005', versao: 1 } as const;
  const entrada = {
    campo: 'Relato enviado em 14/12/2026 às 10:32',
    estado: 'informado',
    valor: '[TESTE] Relato fictício do Portal',
    fonte: 'Portal da família',
    data: '2026-12-14',
  } as const;
  const secao = { id: 'Relato da família durante o caso', camposEsperados: [] };

  it.each(['gravar', 'incorporar_relato_portal'] as const)(
    'só a incorporação interna grava a referência ao relato (%s)',
    async (operacao) => {
      const resultado = await operarAnamneseNativa(
        request(),
        {
          operacao,
          paciente_id,
          versao_esperada: 0,
          secoes: [{ ...secao, respostas: [{ ...entrada, origem_portal: origem }] }],
        },
        portas(),
      );
      if (!resultado.ok) throw new Error('Gravação recusada.');
      expect(resultado.dados?.secoes[0]?.respostas[0]).toEqual(
        operacao === 'gravar' ? entrada : { ...entrada, origem_portal: origem },
      );
    },
  );

  it.each([
    ['intacta', entrada.valor, true],
    ['editada pelo CM', '[TESTE] Texto revisto', false],
  ] as const)(
    'na gravação comum, a referência fica só com a entrada %s',
    async (_caso, valor, fica) => {
      const deps = portas();
      const registroAnterior = 'f0000000-0000-4000-8000-000000000006';
      const anterior = await deps.cifra.cifrar(
        JSON.stringify([{ ...secao, respostas: [{ ...entrada, origem_portal: origem }] }]),
        {
          tabela: 'cadastro.anamnese_versao',
          paciente_id,
          registro_id: registroAnterior,
          versao: 1,
          campo: 'conteudo',
          formato: 1,
        },
      );
      const gravarOriginal = deps.executar.getMockImplementation();
      deps.executar.mockImplementation(async (req, transporte) => {
        const atestado = transporte.p_transporte.entrada.atestado as { operacao: string };
        if (atestado.operacao === 'api.ler_anamnese')
          return {
            ok: true,
            repeticao: false,
            request_id: transporte.p_transporte.entrada.request_id,
            dados: { registro_id: registroAnterior, paciente_id, versao: 1, conteudo: anterior },
          };
        if (!gravarOriginal) throw new Error('Executor ausente.');
        return gravarOriginal(req, transporte);
      });
      const resultado = await operarAnamneseNativa(
        request(),
        {
          operacao: 'gravar',
          paciente_id,
          versao_esperada: 1,
          secoes: [{ ...secao, respostas: [{ ...entrada, valor }] }],
        },
        deps,
      );
      if (!resultado.ok) throw new Error('Gravação recusada.');
      expect(resultado.dados?.secoes[0]?.respostas[0]).toEqual(
        fica ? { ...entrada, valor, origem_portal: origem } : { ...entrada, valor },
      );
    },
  );
});

function gravacaoComRoteiro() {
  const deps = portas();
  let vigente = 'Rotina :: Apoio :: @unica :: Ajuda na primeira etapa | Faz por conta própria';
  let registro: Awaited<ReturnType<typeof deps.executar>>['dados'] | null = null;
  const executar = async (...[req, transporte]: Parameters<typeof deps.executar>) => {
    const entrada = transporte.p_transporte.entrada;
    if (!entrada.conteudo)
      return { ok: true, repeticao: false, dados: registro, request_id: entrada.request_id };
    const resultado = await deps.executar(req, transporte);
    registro = resultado.dados;
    return resultado;
  };
  const resposta = {
    campo: 'Apoio',
    estado: 'informado',
    fonte: 'Entrevista fictícia',
    data: '2026-12-27',
    valor: 'Ajuda na primeira etapa',
    escolhas: [0],
    pergunta: {
      versao: 1,
      tipo: 'unica',
      opcoes: ['Ajuda na primeira etapa', 'Faz por conta própria'],
    },
  };
  const gravar = (versao: number, respostas: unknown[]) =>
    operarAnamneseNativa(
      request(),
      {
        operacao: 'gravar',
        paciente_id,
        versao_esperada: versao,
        secoes: [{ id: 'Rotina', camposEsperados: ['Apoio'], respostas }],
      },
      { ...deps, executar, lerRoteiro: async () => [vigente] },
    );

  return {
    deps,
    gravar,
    resposta,
    alterarRoteiro: (linha: string) => {
      vigente = linha;
    },
  };
}

it.each(['esperado', 'pendente', 'informado', 'desconhecido', 'nao_se_aplica'])(
  'confere a primeira definição de um campo legado %s contra o roteiro vigente',
  async (estado) => {
    const { gravar, resposta } = gravacaoComRoteiro();
    const { campo, fonte, data, valor } = resposta;
    const anterior =
      estado === 'esperado'
        ? []
        : [{ campo, estado, fonte, data, ...(estado === 'informado' ? { valor } : {}) }];
    expect(await gravar(0, anterior)).toMatchObject({ ok: true, dados: { versao: 1 } });
    const recusa = { ok: false, erro: { codigo: 'entrada_invalida' } };
    expect(
      await gravar(1, [{ campo, estado: 'pendente', pergunta: resposta.pergunta }]),
    ).toMatchObject(recusa);
    expect(await gravar(1, [{ ...resposta, escolhas: [1] }])).toMatchObject(recusa);
    expect(
      await gravar(1, [
        { ...resposta, pergunta: { ...resposta.pergunta, opcoes: [valor, 'Outra'] } },
      ]),
    ).toMatchObject(recusa);
    const resultado = await gravar(1, [resposta]);
    if (estado === 'esperado' || estado === 'pendente') {
      expect(resultado).toMatchObject({
        ok: true,
        dados: { versao: 2, secoes: [{ respostas: [resposta] }] },
      });
    } else {
      expect(resultado).toMatchObject(recusa);
    }
  },
);

it('valida nova definição no roteiro e mantém a definição registrada após mudança', async () => {
  const { deps, gravar, resposta, alterarRoteiro } = gravacaoComRoteiro();
  const falsa = {
    ...resposta,
    valor: 'Opção inventada',
    pergunta: { ...resposta.pergunta, opcoes: ['Opção inventada', 'Faz por conta própria'] },
  };
  const recusa = { ok: false, erro: { codigo: 'entrada_invalida' } };
  expect(await gravar(0, [falsa])).toMatchObject(recusa);
  expect(deps.executar).not.toHaveBeenCalled();
  expect(await gravar(0, [resposta])).toMatchObject({ ok: true, dados: { versao: 1 } });

  alterarRoteiro('Rotina :: Apoio :: @unica :: Faz por conta própria | Opções variam');
  expect(await gravar(1, [falsa])).toMatchObject(recusa);
  expect(await gravar(1, [])).toMatchObject(recusa);
  expect(
    await gravar(1, [{ ...resposta, pergunta: undefined, escolhas: undefined }]),
  ).toMatchObject(recusa);
  expect(await gravar(1, [resposta])).toMatchObject({
    ok: true,
    dados: { versao: 2, secoes: [{ respostas: [resposta] }] },
  });
});
