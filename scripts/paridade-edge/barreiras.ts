import assert from 'node:assert/strict';
import { criarErroPublicoSemCampos } from '../../packages/contracts/src/erros.ts';
import { type Caso, type ChamarCaso, type Lote, type Plataforma, sessao } from './tipos.ts';

const pacienteVinculado = '41000000-0000-4000-8000-000000000001';
const pacienteAlheio = '41000000-0000-4000-8000-000000000002';
const pacienteInexistente = '41000000-0000-4000-8000-000000000003';
const tarefaId = '61000000-0000-4000-8000-000000000001';

const rotas = {
  'barreira-acesso': { recurso: 'acessos', autorizado: 1, ordem: 1 },
  'barreira-contato': { recurso: 'contatos', autorizado: 1, ordem: 2 },
  'barreira-equipe': { recurso: 'equipe', autorizado: 1, ordem: 3 },
  'barreira-tarefa': { recurso: 'tarefas', autorizado: 2, ordem: 4 },
} as const;

const funcao = process.env.FFCM_PROVA_BARREIRA ?? '';
if (!Object.hasOwn(rotas, funcao)) throw new Error('Escolha uma das quatro barreiras.');
const { recurso, autorizado, ordem } = rotas[funcao as keyof typeof rotas];
const caminho = `/api/${recurso}/barreira`;
const outroPerfil = autorizado === 1 ? 2 : 1;
const reservaId = `71000000-0000-4000-8000-00000000000${ordem}`;
const comandoId = `81000000-0000-4000-8000-00000000000${ordem}`;
const reservaNetlify = `72000000-0000-4000-8000-00000000000${ordem}`;
const comandoNetlify = `82000000-0000-4000-8000-00000000000${ordem}`;
const cabecalhos = (pessoa: number) => ({ 'x-sessao': sessao(pessoa) });
const corpoReserva = (pacienteId: string, epoca: number, id: string) => ({
  epoca,
  reserva_id: id,
  ...(recurso === 'equipe' ? {} : { paciente_id: pacienteId }),
  ...(recurso === 'acessos' ? { acao: 'conceder' } : {}),
  ...(recurso === 'tarefas' ? { tarefa_id: tarefaId, versao_esperada: 0 } : {}),
});

function comando(
  nome: string,
  acao: string,
  corpo: Record<string, unknown>,
  esperado: number,
): Caso {
  return {
    nome,
    caminho: `${caminho}/${acao}`,
    metodo: 'POST',
    pessoa: autorizado,
    cabecalhos: {
      ...cabecalhos(autorizado),
      origin: process.env.FFCM_APP_ORIGIN ?? 'http://localhost:55427',
      'content-type': 'application/json',
    },
    corpo: JSON.stringify(corpo),
    esperado,
  };
}

const negarReserva = (nome: string, pacienteId: string, epoca = 1): Caso => ({
  ...comando(
    nome,
    'reservar',
    corpoReserva(pacienteId, epoca, '73000000-0000-4000-8000-000000000004'),
    403,
  ),
  erroEsperado: 'sem_permissao',
});
const reservar = comando(
  'reservar',
  'reservar',
  corpoReserva(pacienteVinculado, 1, reservaId),
  200,
);

function escritas(plataforma: Plataforma) {
  const epoca = plataforma === 'edge' ? 1 : 2;
  const reserva = plataforma === 'edge' ? reservaId : reservaNetlify;
  const recibo = plataforma === 'edge' ? comandoId : comandoNetlify;
  const encerramento = { epoca, reserva_id: reserva, comando_id: recibo };
  const reconhecimento = { comando_id: recibo };
  return [
    {
      original: comando(
        'reservar',
        'reservar',
        corpoReserva(pacienteVinculado, epoca, reserva),
        200,
      ),
      estado: 'aberta',
      alterado: comando(
        'reservar em outra época',
        'reservar',
        corpoReserva(pacienteVinculado, epoca + 1, reserva),
        200,
      ),
      estadoAlterado: 'id_reutilizado',
    },
    {
      original: comando('encerrar', 'encerrar', encerramento, 200),
      estado: 'cancelada',
      alterado: comando(
        'encerrar em outra época',
        'encerrar',
        { ...encerramento, epoca: epoca + 1 },
        200,
      ),
      estadoAlterado: 'id_reutilizado',
    },
    {
      original: comando('reconhecer', 'reconhecer', reconhecimento, 200),
      estado: 'reconhecido',
      // O contrato estrito aceita somente comando_id. A mudança de corpo chega a 422.
      alterado: comando(
        'reconhecer com época no corpo',
        'reconhecer',
        { ...reconhecimento, epoca: epoca + 1 },
        422,
      ),
      estadoAlterado: undefined,
    },
  ];
}

async function provarEscrita(chamar: ChamarCaso): Promise<number> {
  async function confirmar(plataforma: Plataforma, caso: Caso, estado?: string) {
    const contexto = `${plataforma}: ${caso.nome}`;
    const resposta = await chamar(caso, plataforma);
    assert.equal(resposta.status, caso.esperado, contexto);
    const { request_id, ...corpo } = await resposta.json();
    assert.match(request_id, /^[0-9a-f-]{36}$/, contexto);
    if (estado !== undefined) assert.equal(corpo.dados?.estado, estado, contexto);
    else {
      const { request_id: _, ...esperado } = criarErroPublicoSemCampos(
        'entrada_invalida',
        request_id,
      );
      assert.deepEqual(corpo, esperado, contexto);
    }
    assert.equal(resposta.headers.has('set-cookie'), false, contexto);
    const cabecalhos = [
      'cache-control',
      'content-type',
      'referrer-policy',
      'x-content-type-options',
    ].map((nome) => resposta.headers.get(nome));
    return { status: resposta.status, corpo, cabecalhos };
  }

  async function executar(plataforma: Plataforma) {
    const resultados = [];
    for (const { original, estado, alterado, estadoAlterado } of escritas(plataforma)) {
      const primeira = await confirmar(plataforma, original, estado);
      const repetida = await confirmar(plataforma, original, estado);
      assert.deepEqual(repetida, primeira, `${plataforma}: repetição de ${original.nome}`);
      resultados.push(primeira, repetida, await confirmar(plataforma, alterado, estadoAlterado));
    }
    return resultados;
  }

  const edge = await executar('edge');
  const netlify = await executar('node');
  assert.deepEqual(edge, netlify, 'paridade das escritas entre Edge e Netlify');
  return edge.length;
}

export const lote: Lote = {
  funcao,
  modulo: `netlify/functions/${funcao}.ts`,
  casos: {
    vigente: [
      {
        nome: 'consulta autorizada',
        caminho,
        pessoa: autorizado,
        cabecalhos: cabecalhos(autorizado),
        esperado: 200,
      },
      {
        nome: 'perfil sem permissão',
        caminho,
        pessoa: outroPerfil,
        cabecalhos: cabecalhos(outroPerfil),
        esperado: 403,
      },
      { nome: 'sem cookie', caminho, cabecalhos: cabecalhos(autorizado), esperado: 401 },
      {
        nome: 'sessão sem concessão',
        caminho,
        pessoa: 3,
        cabecalhos: cabecalhos(3),
        esperado: 401,
      },
      { nome: 'sessão encerrada', caminho, pessoa: 4, cabecalhos: cabecalhos(4), esperado: 401 },
      {
        nome: 'x-sessao de outra pessoa',
        caminho,
        pessoa: autorizado,
        cabecalhos: cabecalhos(outroPerfil),
        esperado: 401,
      },
      {
        ...reservar,
        nome: 'origem fora do aplicativo',
        cabecalhos: { ...reservar.cabecalhos, origin: 'https://example.test' },
        esperado: 422,
      },
      ...(recurso === 'tarefas'
        ? [
            negarReserva('paciente existente sem vínculo', pacienteAlheio),
            negarReserva('paciente inexistente', pacienteInexistente),
          ]
        : []),
      { nome: 'método sem contrato', caminho, metodo: 'POST', esperado: 404 },
    ],
    revogada: [
      {
        nome: 'sessão revogada no Auth',
        caminho,
        pessoa: autorizado,
        cabecalhos: cabecalhos(autorizado),
        esperado: 401,
      },
    ],
    sem_acesso:
      recurso === 'tarefas'
        ? [negarReserva('paciente com vínculo revogado', pacienteVinculado, 3)]
        : [],
  },
  provas: { escrita: provarEscrita },
};
