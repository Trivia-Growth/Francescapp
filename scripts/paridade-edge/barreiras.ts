import { type Caso, type Lote, sessao } from './tipos.ts';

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
    escrita: [
      {
        ...reservar,
        corpoNetlify: JSON.stringify(corpoReserva(pacienteVinculado, 2, reservaNetlify)),
        estadoEsperado: 'aberta',
      },
      {
        ...comando(
          'encerrar',
          'encerrar',
          { epoca: 1, reserva_id: reservaId, comando_id: comandoId },
          200,
        ),
        corpoNetlify: JSON.stringify({
          epoca: 2,
          reserva_id: reservaNetlify,
          comando_id: comandoNetlify,
        }),
        estadoEsperado: 'cancelada',
      },
      {
        ...comando('reconhecer', 'reconhecer', { comando_id: comandoId }, 200),
        corpoNetlify: JSON.stringify({ comando_id: comandoNetlify }),
        estadoEsperado: 'reconhecido',
      },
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
};
