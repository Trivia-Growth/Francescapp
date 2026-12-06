import { expect, it, vi } from 'vitest';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { blocosFichaSchema, telaFichaSchema } from '../../../packages/contracts/src/tela-ficha.ts';
import { atenderTelaFicha, type PortasTelaFicha, type ServicoDaTela } from './tela-ficha.ts';

// bff-ficha: a rota só valida a entrada, decide os interruptores de serviço, atesta, chama a RPC
// e decifra cada bloco; quem autoriza e audita é a RPC (provas SQL em
// supabase/tests/tela_ficha_producao.sql). Dados fictícios, cifrados com a cifra real e o AAD de
// cada rota por bloco: decifrar aqui prova que a tela usa a mesma projeção.
const sessao = '20000000-0000-4000-8000-000000000006';
const usuario = '10000000-0000-4000-8000-000000000002';
const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000099';
const documento = '40000000-0000-4000-8000-0000000000d1';
const registroDocumento = '40000000-0000-4000-8000-0000000000d2';
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture',
  chavesDeCifra: { fixture: new Uint8Array(32).fill(7) },
  chaveHmac: new Uint8Array(32).fill(9),
});

async function primeiraDobra() {
  return {
    paciente_id: caso,
    perfil: 'profissional',
    gere_caso: true,
    cabecalho: {
      nome: await cifra.cifrar('Pessoa Fictícia', {
        tabela: 'cadastro.paciente',
        registro_id: caso,
        campo: 'nome',
        formato: 1,
      }),
      nome_preferencia: null,
      versao: 1,
      situacao: null,
    },
    blocos: {
      // Conteúdo que não decifra com o AAD da publicação: só este bloco vira `erro`.
      retrato: {
        estado: 'ok',
        dados: {
          paciente_id: caso,
          dados: {
            revisao_id: '40000000-0000-4000-8000-0000000000a1',
            conteudo: await cifra.cifrar('{}', {
              tabela: 'cadastro.paciente',
              registro_id: caso,
              campo: 'nome',
              formato: 1,
            }),
          },
        },
      },
      etapa: {
        estado: 'ok',
        dados: { etapa: 'diagnostico', versao: 1, pode_alterar: true, motivos_atencao: [] },
      },
      andamento: { estado: 'indisponivel' },
      pendencias: {
        estado: 'ok',
        dados: {
          paciente_id: caso,
          estado: 'em_dia',
          acordo: null,
          ultima_atualizacao_em: null,
          pendencias: [],
          perfil_escrita_acordo: false,
        },
      },
      linha_tempo: {
        estado: 'ok',
        dados: { paciente_id: caso, papel: 'colaborador', itens: [], proximo_cursor: null },
      },
      documentos: {
        estado: 'ok',
        dados: {
          documentos: [
            {
              documento_id: documento,
              registro_id: registroDocumento,
              paciente_id: caso,
              versao: 1,
              categoria: 'laudo',
              // Como a RPC entrega: coluna vazia vem nula, e o esquema da rota a normaliza.
              origem: null,
              data_documento: '2026-11-01',
              audiencia: 'equipe',
              estado: 'disponivel',
              conteudo: await cifra.cifrar(
                JSON.stringify({
                  nome_visivel: 'Laudo fictício',
                  drive_file_id: 'arquivo-ficticio',
                }),
                {
                  tabela: 'cadastro.documento_caso_versao',
                  paciente_id: caso,
                  registro_id: registroDocumento,
                  versao: 1,
                  campo: 'conteudo',
                  formato: 1,
                },
              ),
              criado_por_usuario_id: usuario,
              criado_em: '2026-11-01T10:00:00+00:00',
            },
          ],
        },
      },
    },
  };
}

function montar(resposta: unknown, opcoes: { desligados?: ServicoDaTela[]; status?: number } = {}) {
  const rpc = vi.fn((_nome: string, _args: Record<string, unknown>) => ({
    abortSignal: async () => ({ data: resposta, error: null, status: opcoes.status ?? 200 }),
  }));
  const atestarEntrada = vi.fn(async (_dados: unknown, _entrada: Record<string, unknown>) => ({
    atestado: { mac: 'fixture' },
    entradaCanonica: '{}',
    dadosCanonicos: '{}',
  }));
  const consultarCompartilhamento = vi.fn(async () => 'divergente' as const);
  const drive = vi.fn(async () => consultarCompartilhamento);
  const getUser = vi.fn(async () => ({ data: { user: { id: usuario } }, error: null }));
  const portas = {
    contexto: { cookiesAlterados: false, cliente: { auth: { getUser }, schema: () => ({ rpc }) } },
    carregarCofre: async () => ({ cifra, atestador: { atestarEntrada } }),
    keyIdAtestado: 'fixture',
    servicoAtivo: async (servico: ServicoDaTela) => !opcoes.desligados?.includes(servico),
    drive,
  } as unknown as PortasTelaFicha;
  return {
    rpc,
    atestarEntrada,
    drive,
    consultarCompartilhamento,
    atender: (caminho: string, init: RequestInit & { semSessao?: boolean } = {}) =>
      atenderTelaFicha(
        new Request(`http://localhost${caminho}`, {
          method: init.method ?? 'GET',
          headers: init.semSessao ? {} : { 'x-sessao': sessao },
        }),
        portas,
      ),
  };
}

it('monta a primeira dobra: decifra cada bloco, isola o que falha e não consulta o Drive', async () => {
  const { atender, rpc, atestarEntrada, drive } = montar(await primeiraDobra());
  const resposta = await atender(`/api/telas/ficha/${caso}`);
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get('cache-control')).toBe('private, no-store');
  const tempos = resposta.headers.get('server-timing') ?? '';
  expect(tempos.split(', ').map((t) => t.split(';')[0])).toEqual([
    'auth',
    'cofre',
    'banco',
    'decifra',
  ]);
  const { dados } = await resposta.json();
  const tela = telaFichaSchema.parse(dados);
  expect(tela.cabecalho).toEqual({ nome: 'Pessoa Fictícia', nome_preferencia: null });
  expect(tela.blocos.retrato).toEqual({ estado: 'erro' });
  expect(tela.blocos.andamento).toEqual({ estado: 'indisponivel' });
  expect(tela.blocos.etapa.estado).toBe('ok');
  expect(tela.blocos.documentos).toMatchObject({
    estado: 'ok',
    dados: [{ nome_visivel: 'Laudo fictício', compartilhamento: 'carregando' }],
  });
  expect(tela.sob_demanda).toContain('tarefas');
  expect(drive).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc.mock.calls[0]?.[0]).toBe('tela_ficha');
  // Uma operação atestada, sem `desligados` quando todos os serviços estão ligados.
  expect(atestarEntrada.mock.calls[0]?.[0]).toMatchObject({
    operacao: 'api.tela_ficha',
    session_id: sessao,
    usuario_id: usuario,
  });
  expect(atestarEntrada.mock.calls[0]?.[1]).toEqual({
    paciente_id: caso,
    request_id: expect.any(String),
  });
});

it('leva à RPC, atestados, os serviços desligados; plano desligado tira também o andamento', async () => {
  const { atender, atestarEntrada } = montar(await primeiraDobra(), {
    desligados: ['linha_tempo', 'plano'],
  });
  expect((await atender(`/api/telas/ficha/${caso}`)).status).toBe(200);
  expect(atestarEntrada.mock.calls[0]?.[1]).toMatchObject({
    desligados: ['linha_tempo', 'plano', 'andamento'],
  });
});

it('com o interruptor de pacientes desligado, a primeira dobra não abre e os blocos perdem os relatos', async () => {
  const { atender, rpc, atestarEntrada } = montar(await primeiraDobra(), {
    desligados: ['retrato'],
  });
  expect((await atender(`/api/telas/ficha/${caso}`)).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
  await atender(`/api/telas/ficha/${caso}/blocos?nomes=relatos`);
  expect(atestarEntrada.mock.calls[0]?.[1]).toMatchObject({ desligados: ['retrato', 'relatos'] });
});

it('bloco com registro de outro caso vira erro só nele', async () => {
  const fixture = await primeiraDobra();
  const { atender } = montar({
    ...fixture,
    blocos: {
      ...fixture.blocos,
      pendencias: {
        estado: 'ok',
        dados: { ...fixture.blocos.pendencias.dados, paciente_id: outroCaso },
      },
    },
  });
  const { dados } = await (await atender(`/api/telas/ficha/${caso}`)).json();
  expect(dados.blocos.pendencias).toEqual({ estado: 'erro' });
  expect(dados.blocos.etapa.estado).toBe('ok');
});

it('decifra anamnese e plano sob demanda com o AAD das rotas; anamnese de outro caso é erro', async () => {
  const registroAnamnese = '40000000-0000-4000-8000-0000000000e1';
  const objetivo = '40000000-0000-4000-8000-0000000000f1';
  const registroObjetivo = '40000000-0000-4000-8000-0000000000f2';
  const secoes = [{ id: 'História', camposEsperados: ['Relato'], respostas: [] }];
  const anamnese = (paciente_id: string) => ({
    registro_id: registroAnamnese,
    paciente_id,
    versao: 1,
    conteudo: null as unknown,
  });
  const valida = anamnese(caso);
  valida.conteudo = await cifra.cifrar(JSON.stringify(secoes), {
    tabela: 'cadastro.anamnese_versao',
    paciente_id: caso,
    registro_id: registroAnamnese,
    versao: 1,
    campo: 'conteudo',
    formato: 1,
  });
  const plano = {
    itens: [
      {
        registro_id: registroObjetivo,
        objetivo_id: objetivo,
        paciente_id: caso,
        versao: 1,
        visibilidade: 'interna',
        aprovacoes: [],
        conteudo: await cifra.cifrar(
          JSON.stringify({
            objetivo: {
              descricao: 'objetivo fictício',
              area: 'saude',
              responsavel: 'equipe',
              situacaoInicial: 'inicial',
              observacaoProgresso: 'progresso',
              dataRevisao: '2026-12-01',
              estado: 'proposto',
            },
            ator_usuario_id: usuario,
            data: '2026-11-01T10:00:00.000Z',
          }),
          {
            tabela: 'cadastro.objetivo_cuidado_versao',
            paciente_id: caso,
            objetivo_id: objetivo,
            registro_id: registroObjetivo,
            versao: 1,
            campo: 'conteudo',
            formato: 1,
          },
        ),
      },
    ],
    proximo_cursor: null,
  };
  const fixture = await primeiraDobra();
  const corpo = (blocos: Record<string, unknown>) => ({ ...fixture, blocos });
  const ok = montar(
    corpo({ anamnese: { estado: 'ok', dados: valida }, plano: { estado: 'ok', dados: plano } }),
  );
  const { dados } = await (
    await ok.atender(`/api/telas/ficha/${caso}/blocos?nomes=anamnese,plano`)
  ).json();
  expect(dados.blocos.anamnese).toEqual({ estado: 'ok', dados: { versao: 1, secoes } });
  expect(dados.blocos.plano).toMatchObject({
    estado: 'ok',
    dados: { mais: false, itens: [{ objetivo_id: objetivo }] },
  });
  const outro = montar(
    corpo({ anamnese: { estado: 'ok', dados: { ...valida, paciente_id: outroCaso } } }),
  );
  const recusado = await (
    await outro.atender(`/api/telas/ficha/${caso}/blocos?nomes=anamnese`)
  ).json();
  expect(recusado.dados.blocos.anamnese).toEqual({ estado: 'erro' });
});

it('pedido de blocos com documentos confere o compartilhamento no Drive', async () => {
  const fixture = await primeiraDobra();
  const { atender, rpc, consultarCompartilhamento, atestarEntrada } = montar({
    ...fixture,
    blocos: {
      documentos: fixture.blocos.documentos,
      anamnese: { estado: 'ok', dados: null, pode_editar: false },
    },
  });
  const resposta = await atender(`/api/telas/ficha/${caso}/blocos?nomes=documentos,anamnese`);
  expect(resposta.status).toBe(200);
  const { dados } = await resposta.json();
  const blocos = blocosFichaSchema.parse(dados).blocos;
  expect(blocos.documentos).toMatchObject({
    estado: 'ok',
    dados: [{ compartilhamento: 'divergente' }],
  });
  expect(blocos.anamnese).toEqual({ estado: 'ok', dados: null, pode_editar: false });
  expect(consultarCompartilhamento).toHaveBeenCalledWith('arquivo-ficticio', 'equipe');
  expect(rpc.mock.calls[0]?.[0]).toBe('tela_ficha_blocos');
  expect(atestarEntrada.mock.calls[0]?.[0]).toMatchObject({ operacao: 'api.tela_ficha_blocos' });
  expect(atestarEntrada.mock.calls[0]?.[1]).toMatchObject({ nomes: ['documentos', 'anamnese'] });
});

it.each([
  ['sem_permissao', 403],
  ['nao_autenticado', 401],
  ['indisponivel', 404],
  ['entrada_invalida', 422],
])('recusa %s da RPC vira %i, sem dado', async (codigo, status) => {
  const { atender } = montar({ erro: { codigo } });
  const resposta = await atender(`/api/telas/ficha/${caso}`);
  expect(resposta.status).toBe(status);
  expect(await resposta.json()).not.toHaveProperty('dados');
});

it('401 do PostgREST é nao_autenticado', async () => {
  const { atender } = montar(null, { status: 401 });
  expect((await atender(`/api/telas/ficha/${caso}`)).status).toBe(401);
});

it.each([
  ['/api/telas/ficha/nao-e-uuid', 'nao_encontrado', 404],
  [`/api/telas/ficha/${caso}?x=1`, 'entrada_invalida', 422],
  [`/api/telas/ficha/${caso}/blocos`, 'entrada_invalida', 422],
  [`/api/telas/ficha/${caso}/blocos?nomes=etapa`, 'entrada_invalida', 422],
  [`/api/telas/ficha/${caso}/blocos?nomes=plano,plano`, 'entrada_invalida', 422],
  [`/api/telas/ficha/${caso}/blocos?nomes=plano&nomes=rede`, 'entrada_invalida', 422],
])('entrada recusada antes de qualquer chamada: %s', async (caminho, _codigo, status) => {
  const { atender, rpc, atestarEntrada } = montar({});
  expect((await atender(caminho)).status).toBe(status);
  expect(rpc).not.toHaveBeenCalled();
  expect(atestarEntrada).not.toHaveBeenCalled();
});

it('sem x-sessao ou com outro método, nada é chamado', async () => {
  const { atender, rpc } = montar({});
  expect((await atender(`/api/telas/ficha/${caso}`, { semSessao: true })).status).toBe(401);
  expect((await atender(`/api/telas/ficha/${caso}`, { method: 'POST' })).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});

it('resposta de outro caso não é entregue', async () => {
  const fixture = await primeiraDobra();
  const { atender } = montar({ ...fixture, paciente_id: '40000000-0000-4000-8000-000000000099' });
  expect((await atender(`/api/telas/ficha/${caso}`)).status).toBe(503);
});
