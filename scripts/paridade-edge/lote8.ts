import { tabelaEncaminhamentoApi } from '../../netlify/functions/_shared/encaminhamento-api.ts';
import { acessoSchema } from '../../packages/contracts/src/acessos.ts';
import { realizacaoCompromissosSchema } from '../../packages/contracts/src/realizacao-compromisso.ts';
import { turnoExecucaoHttp } from '../../packages/contracts/src/turno-execucao-http.ts';
import { type Caso, type ChamarCaso, type Lote, pessoa as idPessoa, sessao } from './tipos.ts';
import { funcaoPublicada } from './assinatura-local.ts';

const um = '40000000-0000-4000-8000-000000000031';
const dois = '40000000-0000-4000-8000-000000000032';
const porCaso = (id: string, sufixo: string) => `/api/pacientes/${id}/${sufixo}`;
const despesas = (id: string) => `/api/financeiro/casos/${id}/despesas`;
const autenticar = (caminho: string, pessoa: number, esperado: number): Caso => ({
  nome: `${caminho}, pessoa ${pessoa}`,
  caminho,
  pessoa,
  ...(pessoa > 5 ? { metodoAuth: 'password' } : {}),
  cabecalhos: { 'x-sessao': sessao(pessoa) },
  esperado,
});

function matriz(caminho: string, autorizado: number, outroPerfil = 403, metodo?: string): Caso[] {
  return [
    { nome: 'anônimo', caminho, esperado: 401, metodo },
    { ...autenticar(caminho, autorizado, 200), metodo },
    { ...autenticar(caminho, autorizado === 1 ? 2 : 6, outroPerfil), metodo },
    { ...autenticar(caminho, 4, 401), metodo },
  ];
}

function catalogo(caminho: string, entrada: Record<string, string | boolean | number>): Caso[] {
  return [
    ...matriz(caminho, 1, 200),
    {
      ...autenticar(caminho, 2, 403),
      nome: 'profissional pode ler o catálogo, mas não pode gravar',
      metodo: 'POST',
      corpo: JSON.stringify(entrada),
      cabecalhos: {
        'x-sessao': sessao(2),
        'x-chave-idempotencia': 'paridade-lote8-catalogo',
        'content-type': 'application/json',
        origin: process.env.FFCM_APP_ORIGIN ?? '',
      },
    },
  ];
}

const casos: Record<string, Caso[]> = {
  acessos: [
    { nome: 'sem x-sessao', caminho: '/api/acessos', esperado: 422 },
    ...matriz(`/api/acessos?cursor_id=${um}`, 1).slice(1),
    autenticar(`/api/acessos/operacoes/${um}`, 2, 403),
  ],
  avisos: [
    { nome: 'disponibilidade pública', caminho: '/api/avisos/disponibilidade', esperado: 200 },
    { nome: 'anônimo', caminho: '/api/avisos', esperado: 401 },
    autenticar('/api/avisos', 2, 200),
    autenticar('/api/avisos', 4, 401),
  ],
  'conversao-diario-tarefa': [
    { nome: 'anônimo', caminho: porCaso(um, `diario/${um}/conversao-tarefa`), esperado: 401 },
    autenticar(porCaso(um, `diario/${um}/conversao-tarefa`), 2, 200),
    autenticar(porCaso(um, `diario/${um}/conversao-tarefa`), 6, 403),
    autenticar(porCaso(um, `diario/${um}/conversao-tarefa`), 4, 403),
    autenticar(porCaso(dois, `diario/${um}/conversao-tarefa`), 2, 403),
  ],
  'estado-emocional': catalogo('/api/admin/estado-emocional', {
    estado_id: um,
    estado: 'Estado fictício',
    ativo: true,
    versao_esperada: 0,
  }),
  'ficha-plantao': [
    ...matriz(porCaso(um, 'ficha-plantao/pendencias'), 2),
    autenticar(porCaso(dois, 'ficha-plantao/pendencias'), 2, 403),
  ],
  financeiro: [
    ...matriz(despesas(um), 2),
    autenticar(despesas(dois), 2, 403),
    autenticar(despesas(dois), 1, 200),
  ],
  'papel-declarado': catalogo('/api/admin/papel-declarado', {
    papel_id: um,
    nome: 'Papel fictício',
    ativo: true,
    versao_esperada: 0,
  }),
  'realizacao-compromisso': [
    {
      nome: 'disponibilidade pública',
      caminho: '/api/agenda/realizacao/disponibilidade',
      esperado: 200,
    },
    ...matriz('/api/agenda/realizacao/consulta', 2, 403, 'POST').map((caso) => ({
      ...caso,
      corpo: JSON.stringify({ eventos: [{ evento_id: 'evento-ficticio' }] }),
      cabecalhos: {
        ...caso.cabecalhos,
        'content-type': 'application/json',
        origin: process.env.FFCM_APP_ORIGIN ?? '',
      },
    })),
    {
      ...autenticar('/api/agenda/realizacao/consulta', 2, 403),
      nome: 'profissional tenta consultar a agenda de outro usuário',
      metodo: 'POST',
      corpo: JSON.stringify({
        agenda_usuario_id: idPessoa(1),
        eventos: [{ evento_id: 'evento-ficticio' }],
      }),
      cabecalhos: {
        'x-sessao': sessao(2),
        'content-type': 'application/json',
        origin: process.env.FFCM_APP_ORIGIN ?? '',
      },
    },
  ],
  'segredos-integracoes': matriz('/api/admin/segredos-integracoes', 1),
  'substituicao-case-manager': [
    ...matriz(porCaso(um, 'substituicao-case-manager'), 1),
    autenticar(porCaso(dois, 'substituicao-case-manager'), 2, 403),
  ],
  'turno-execucao': [
    ...new Map(
      Object.values(turnoExecucaoHttp).map(({ caminho, metodo }) => [
        caminho,
        {
          nome: `anônimo ${caminho}`,
          caminho: caminho.replace(/:[a-z_]+/g, um),
          metodo,
          esperado: 401,
        },
      ]),
    ).values(),
    autenticar(porCaso(um, 'execucao-turno/catalogo'), 2, 200),
    autenticar(porCaso(dois, 'execucao-turno/catalogo'), 2, 403),
    autenticar(porCaso(um, 'execucao-turno/catalogo'), 4, 401),
  ],
  turnos: [
    ...matriz(porCaso(um, 'turnos/atual'), 2),
    autenticar(porCaso(dois, 'turnos/atual'), 2, 403),
    autenticar(porCaso('nao-e-uuid', 'turnos/atual'), 2, 422),
  ],
};

const funcao = process.env.LOTE8_FUNCAO ?? '';
const ativos = casos[funcao];
const caminhos = tabelaEncaminhamentoApi.filter((rota) => rota.funcao === funcao);
if (!ativos || caminhos.length === 0) throw new Error('LOTE8_FUNCAO inválida.');

const revogados: Record<string, Caso[]> = {
  financeiro: [autenticar(despesas(um), 2, 403)],
  turnos: [autenticar(porCaso(um, 'turnos/atual'), 2, 403)],
  'turno-execucao': [autenticar(porCaso(um, 'execucao-turno/catalogo'), 2, 403)],
};

async function repetirEscrita(
  chamar: ChamarCaso,
  caminho: string,
  ator: number,
  entrada: Record<string, string | number>,
  chave: string,
  aceitou: (dados: unknown) => boolean,
): Promise<number> {
  const caso: Caso = {
    ...autenticar(caminho, ator, 200),
    metodo: 'POST',
    corpo: JSON.stringify(entrada),
    cabecalhos: {
      'x-sessao': sessao(ator),
      'content-type': 'application/json',
      'x-chave-idempotencia': `paridade-lote8-${chave}`,
      origin: process.env.FFCM_APP_ORIGIN ?? '',
    },
  };
  const respostas: string[] = [];
  for (const plataforma of ['edge', 'edge', 'node'] as const) {
    const resposta = await chamar(caso, plataforma);
    if (resposta.status !== 200)
      throw new Error(`Escrita de ${caminho} em ${plataforma}: HTTP ${resposta.status}.`);
    const body = await resposta.json();
    if (!aceitou(body?.dados))
      throw new Error(`Estado da escrita de ${caminho} em ${plataforma} divergiu.`);
    respostas.push(JSON.stringify({ ...body, request_id: undefined }));
  }
  if (new Set(respostas).size !== 1) throw new Error('A repetição alterou o resultado da escrita.');
  return respostas.length;
}

const provasVigentes: Lote['provas'] = {
  async acessos(chamar) {
    const operacao = 'e0000000-0000-4000-8000-000000000008';
    const quantidade = await repetirEscrita(
      chamar,
      '/api/acessos',
      1,
      {
        nome: 'Equipe fictícia',
        email: 'entrada-lote8@example.test',
        funcao: 'profissional',
        metodo: 'google_workspace',
        motivo: 'paridade local',
        operacao_id: operacao,
      },
      'acessos',
      (dados) => acessoSchema.parse(dados).estado === 'aguardando_google',
    );
    for (const plataforma of ['edge', 'node'] as const) {
      const caso = autenticar(`/api/acessos/operacoes/${operacao}`, 1, 200);
      const resposta = await chamar(caso, plataforma);
      if (resposta.status !== 200 || (await resposta.json())?.dados?.operacao_id !== operacao)
        throw new Error(`Consulta administrativa da operação falhou em ${plataforma}.`);
    }
    return quantidade + 2;
  },
  'realizacao-compromisso': (chamar) =>
    repetirEscrita(
      chamar,
      '/api/agenda/realizacao',
      2,
      { evento_id: 'evento-ficticio-lote8', situacao: 'realizado', versao_esperada: 0 },
      'realizacao',
      (dados) =>
        realizacaoCompromissosSchema.parse(dados).compromissos[0]?.situacao === 'realizado',
    ),
};

export const lote: Lote = {
  funcao,
  modulo: `netlify/functions/${funcao}.ts`,
  casos: {
    vigente: ativos,
    desligada: caminhos.map(({ padrao }) => ({
      nome: `gate desligado ${padrao}`,
      caminho: padrao.replace(/:[a-z_]+/g, um),
      esperado: padrao.endsWith('/disponibilidade') ? 200 : 503,
      ...(padrao.endsWith('/disponibilidade') ? {} : { erroEsperado: 'servico_indisponivel' }),
    })),
    revogada: revogados[funcao] ?? [],
  },
  provas: {
    ...(provasVigentes[funcao] ? { vigente: provasVigentes[funcao] } : {}),
    async desligada() {
      const padrao = caminhos[0]?.padrao;
      if (!padrao) throw new Error('Função sem caminho na tabela.');
      const caminho = padrao.replace(/:[a-z_]+/g, um);
      const resposta = await fetch(
        `${process.env.FFCM_PROVA_EDGE_BASE}/${funcaoPublicada(funcao)}${caminho}`,
      );
      if (resposta.status !== 404 || (await resposta.json())?.erro?.codigo !== 'nao_encontrado')
        throw new Error('Chamada direta sem assinatura não devolveu 404.');
      return 1;
    },
  },
};
