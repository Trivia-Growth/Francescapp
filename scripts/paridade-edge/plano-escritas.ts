import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { de, outroPaciente, paciente } from './plano-comum.ts';
import { type ChamarCaso, type Lote, type Plataforma, pessoa } from './tipos.ts';

type Corpo = Record<string, unknown>;
type Escrita = {
  caminho: string;
  metodo?: 'PATCH';
  corpo: Corpo;
  alteracao: Corpo;
  variaveis: readonly string[];
  idDeRevisao?: 'orientacao_id' | 'encaminhamento_id';
};

const envelope = z.object({
  request_id: z.uuid(),
  dados: z.record(z.string(), z.unknown()).optional(),
  erro: z.object({ codigo: z.string() }).passthrough().optional(),
});
const cabecalhosEscrita = { origin: 'http://localhost:5173', 'content-type': 'application/json' };
const versao_esperada = 0;
const data = '2026-12-01';
const objetivo = {
  descricao: 'Objetivo fictício revisado',
  area: 'saúde',
  responsavel: 'equipe fictícia',
  situacaoInicial: 'Registro fictício inicial',
  observacaoProgresso: 'Registro fictício em revisão',
  dataRevisao: data,
  estado: 'proposto',
};
const conteudo = {
  responsaveis: [],
  contatos: [],
  limites_servico: 'Limites fictícios',
  data_revisao: data,
};

function escritas(plataforma: Plataforma): Record<string, Escrita> {
  const edge = plataforma === 'edge';
  const caso = `/api/pacientes/${edge ? paciente : outroPaciente}`;
  const alvo = pessoa(edge ? 2 : 4);
  const tarefa = {
    descricao: 'Tarefa fictícia',
    responsavel: 'equipe fictícia',
    prazo: data,
    prioridade: 'media',
    estado: 'pendente',
  };
  return {
    plano: {
      caminho: `${caso}/plano/60000000-0000-4000-8000-00000000003${edge ? '1' : '3'}`,
      metodo: 'PATCH',
      corpo: { versao_esperada: 1, objetivo, motivo: 'Revisão fictícia', visibilidade: 'publica' },
      alteracao: { motivo: 'Outra revisão fictícia' },
      variaveis: ['objetivo_id', 'registro_id', 'data'],
    },
    'plano-crise': {
      caminho: `${caso}/plano-crise`,
      metodo: 'PATCH',
      corpo: { versao_esperada, conteudo },
      alteracao: { conteudo: { ...conteudo, limites_servico: 'Outros limites fictícios' } },
      variaveis: ['registro_id'],
    },
    'aprovador-plano': {
      caminho: '/api/admin/aprovador-plano',
      corpo: { versao_esperada, usuario_id_aprovador: alvo, ativo: true },
      alteracao: { ativo: false },
      variaveis: ['usuario_id'],
    },
    'campo-extra-plano': {
      caminho: '/api/admin/campo-extra-plano',
      corpo: {
        versao_esperada,
        campo_id: `64000000-0000-4000-8000-00000000003${edge ? '1' : '2'}`,
        nome: 'Campo fictício',
        tipo: 'texto',
        opcoes: null,
        ativo: true,
      },
      alteracao: { nome: 'Outro campo fictício' },
      variaveis: ['campo_id'],
    },
    'habilitacao-plano-crise': {
      caminho: '/api/admin/habilitacao-plano-crise',
      corpo: {
        versao_esperada,
        concessao_id: alvo.replace('10000000-', '30000000-'),
        habilitado: true,
      },
      alteracao: { habilitado: false },
      variaveis: ['concessao_id', 'usuario_id', 'email'],
    },
    'tarefas-cuidado': {
      caminho: `/api/pacientes/${paciente}/tarefas`,
      corpo: { tarefa },
      alteracao: { tarefa: { ...tarefa, descricao: 'Outra tarefa fictícia' } },
      variaveis: ['tarefa_id', 'data'],
    },
    encaminhamento: {
      caminho: `${caso}/encaminhamentos`,
      corpo: {
        versao_esperada,
        destino: 'Destino fictício',
        motivo: 'Motivo fictício',
        responsavel: 'equipe fictícia',
        etapa: 'sugerido',
      },
      alteracao: { motivo: 'Outro motivo fictício' },
      variaveis: ['encaminhamento_id'],
      idDeRevisao: 'encaminhamento_id',
    },
    orientacao: {
      caminho: `${caso}/orientacoes`,
      corpo: {
        versao_esperada,
        texto: 'Orientação fictícia',
        autor: 'Autor fictício',
        data,
        destinatarios: 'Equipe fictícia',
        validade: null,
        situacao: 'vigente',
        visibilidade: 'publica',
      },
      alteracao: { texto: 'Outra orientação fictícia' },
      variaveis: ['orientacao_id', 'registrado_em'],
      idDeRevisao: 'orientacao_id',
    },
  };
}

async function pedir(
  chamar: ChamarCaso,
  plataforma: Plataforma,
  ator: number,
  caminho: string,
  metodo: string,
  esperado: number,
  cabecalhos: Record<string, string>,
  corpo?: Corpo,
) {
  const resposta = await chamar(
    de(ator, `${metodo} ${caminho}`, caminho, esperado, {
      metodo,
      cabecalhos,
      corpo: corpo === undefined ? undefined : JSON.stringify(corpo),
    }),
    plataforma,
  );
  const { request_id: _id, ...conteudo } = envelope.parse(await resposta.json());
  assert.equal(
    resposta.status,
    esperado,
    `${plataforma} ${metodo} ${caminho}: esperado ${esperado}, recebido ${resposta.status} (${conteudo.erro?.codigo ?? 'sucesso'})`,
  );
  const headers = Object.fromEntries(
    [
      'cache-control',
      'content-type',
      'referrer-policy',
      'x-content-type-options',
      'set-cookie',
    ].map((nome) => [nome, resposta.headers.get(nome)]),
  );
  assert.equal(headers['set-cookie'], null, `${plataforma} alterou o cookie`);
  return { conteudo, headers };
}

const funcao = process.argv[3] ?? '';
type Resposta = Awaited<ReturnType<typeof pedir>>;

/** Tarefas exige uma reserva aberta por comando novo. Encerrar e reconhecer a primeira
 * permite testar a colisão de chave com outra entrada válida. A barreira já é coberta no lote 2. */
async function reservarTarefa(chamar: ChamarCaso, plataforma: Plataforma, etapa: number) {
  const barreira = '/api/tarefas/barreira';
  const barreiraNode = (sufixo: string, corpo?: Corpo) =>
    pedir(
      chamar,
      'node',
      2,
      barreira + sufixo,
      corpo ? 'POST' : 'GET',
      200,
      cabecalhosEscrita,
      corpo,
    );
  const estadoAntes = await barreiraNode('');
  const { epoca } = z
    .object({ epoca: z.number().int().positive() })
    .parse(estadoAntes.conteudo.dados);
  const reserva_id = randomUUID();
  const tarefa_id = `65000000-0000-4000-8000-0000000000${plataforma === 'edge' ? '3' : '4'}${etapa}`;
  const reserva = await barreiraNode('/reservar', {
    epoca,
    reserva_id,
    paciente_id: paciente,
    tarefa_id,
    versao_esperada,
  });
  assert.equal(reserva.conteudo.dados?.estado, 'aberta');
  return {
    campos: { tarefa_id, reserva_id, geracao_reserva: epoca },
    async encerrar(estado: 'confirmada' | 'cancelada') {
      const comando_id = randomUUID();
      const encerrada = await barreiraNode('/encerrar', { epoca, reserva_id, comando_id });
      assert.equal(encerrada.conteudo.dados?.estado, estado);
      const reconhecida = await barreiraNode('/reconhecer', { comando_id });
      assert.equal(reconhecida.conteudo.dados?.estado, 'reconhecido');
    },
  };
}

function normalizar({ conteudo, headers }: Resposta, campos: readonly string[]) {
  const dados =
    conteudo.dados &&
    Object.fromEntries(
      Object.entries(conteudo.dados).map(([chave, valor]) => [
        chave,
        campos.includes(chave) ? typeof valor : valor,
      ]),
    );
  return { conteudo: { ...conteudo, dados }, headers };
}

async function executarSequencia(chamar: ChamarCaso, plataforma: Plataforma, escrita: Escrita) {
  const ehTarefa = funcao === 'tarefas-cuidado';
  const reserva = ehTarefa ? await reservarTarefa(chamar, plataforma, 1) : undefined;
  const corpo: Corpo = { ...escrita.corpo, ...reserva?.campos };
  const chave = `paridade_l3_${funcao}_${plataforma}`;
  const mutar = (dados: Corpo, esperado = 200, sufixo = '') =>
    pedir(
      chamar,
      plataforma,
      ehTarefa ? 2 : 1,
      escrita.caminho,
      escrita.metodo ?? 'POST',
      esperado,
      { ...cabecalhosEscrita, 'x-chave-idempotencia': chave + sufixo },
      dados,
    );
  const gravada = await mutar(corpo);
  const dados = gravada.conteudo.dados;
  assert(dados, `${plataforma} não devolveu os dados gravados`);
  for (const campo of Object.keys(corpo)) {
    if (Object.hasOwn(dados, campo)) assert.deepEqual(dados[campo], corpo[campo], campo);
  }
  if (funcao === 'aprovador-plano') assert.equal(dados.usuario_id, corpo.usuario_id_aprovador);
  const versao = corpo.versao_esperada === 1 ? 2 : 1;
  assert.equal(dados.versao, versao, `${plataforma} não confirmou a nova versão`);
  let segunda: Resposta;
  let conflito: Resposta;
  if (escrita.idDeRevisao) {
    const id = z.uuid().parse(gravada.conteudo.dados?.[escrita.idDeRevisao]);
    const revisao = {
      ...corpo,
      ...escrita.alteracao,
      versao_esperada: versao,
      [escrita.idDeRevisao]: id,
    };
    segunda = await mutar(revisao, 200, '_revisao');
    assert.equal(segunda.conteudo.dados?.versao, versao + 1);
    assert.equal(segunda.conteudo.dados?.[escrita.idDeRevisao], id);
    conflito = await mutar(revisao, 409, '_revisao');
    assert.equal(conflito.conteudo.erro?.codigo, 'conflito_versao');
  } else {
    segunda = await mutar(corpo);
    assert.deepEqual(segunda, gravada, `${plataforma} repetiu a gravação em vez do resultado`);
    await reserva?.encerrar('confirmada');
    const reservaConflitante = ehTarefa ? await reservarTarefa(chamar, plataforma, 2) : undefined;
    conflito = await mutar({ ...corpo, ...escrita.alteracao, ...reservaConflitante?.campos }, 409);
    assert.equal(conflito.conteudo.erro?.codigo, 'conflito_idempotencia');
    await reservaConflitante?.encerrar('cancelada');
  }
  return [gravada, segunda, conflito];
}

async function provar(chamar: ChamarCaso): Promise<number> {
  const edge = escritas('edge')[funcao];
  const node = escritas('node')[funcao];
  assert(edge && node, `Função sem prova de escrita: ${funcao}`);
  const novas = await executarSequencia(chamar, 'edge', edge);
  const antigas = await executarSequencia(chamar, 'node', node);
  assert.deepEqual(
    novas.map((r) => normalizar(r, edge.variaveis)),
    antigas.map((r) => normalizar(r, node.variaveis)),
  );
  return novas.length;
}

export const lote: Lote = {
  funcao,
  modulo:
    funcao === 'tarefas-cuidado'
      ? 'scripts/paridade-edge/plano-escritas-tarefas.ts'
      : `netlify/functions/${funcao}.ts`,
  casos: {},
  provas: Object.hasOwn(escritas('edge'), funcao) ? { [funcao]: provar } : {},
};
