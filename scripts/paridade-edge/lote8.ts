import { tabelaEncaminhamentoApi } from '../../netlify/functions/_shared/encaminhamento-api.ts';
import { turnoExecucaoHttp } from '../../packages/contracts/src/turno-execucao-http.ts';
import { type Caso, type Lote, pessoa as idPessoa, sessao } from './tipos.ts';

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

const casos: Record<string, Caso[]> = {
  acessos: [
    { nome: 'sem x-sessao', caminho: '/api/acessos', esperado: 422 },
    ...matriz('/api/acessos', 1).slice(1),
  ],
  avisos: [
    { nome: 'disponibilidade pública', caminho: '/api/avisos/disponibilidade', esperado: 200 },
    { nome: 'anônimo', caminho: '/api/avisos', esperado: 401 },
    autenticar('/api/avisos', 2, 200),
    autenticar('/api/avisos', 4, 401),
  ],
  'conversao-diario-tarefa': [
    ...matriz(porCaso(um, `diario/${um}/conversao-tarefa`), 2),
    autenticar(porCaso(dois, `diario/${um}/conversao-tarefa`), 2, 403),
  ],
  'estado-emocional': matriz('/api/admin/estado-emocional', 1),
  'ficha-plantao': [
    ...matriz(porCaso(um, 'ficha-plantao/pendencias'), 2),
    autenticar(porCaso(dois, 'ficha-plantao/pendencias'), 2, 403),
  ],
  financeiro: [
    ...matriz(despesas(um), 2),
    autenticar(despesas(dois), 2, 403),
    autenticar(despesas(dois), 1, 200),
  ],
  'papel-declarado': matriz('/api/admin/papel-declarado', 1),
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
    async desligada() {
      const padrao = caminhos[0]?.padrao;
      if (!padrao) throw new Error('Função sem caminho na tabela.');
      const caminho = padrao.replace(/:[a-z_]+/g, um);
      const resposta = await fetch(`${process.env.FFCM_PROVA_EDGE_BASE}/${funcao}${caminho}`);
      if (resposta.status !== 404 || (await resposta.json())?.erro?.codigo !== 'nao_encontrado')
        throw new Error('Chamada direta sem assinatura não devolveu 404.');
      return 1;
    },
  },
};
