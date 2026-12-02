import { criarErroPublicoSemCampos, statusErroHttp } from '../../packages/contracts/src/erros.ts';
import { envelope, id, USUARIO_ID } from '../../web/fixtures/comum.ts';
import { responder } from '../../web/fixtures/despachante.ts';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.ts';

export const caso = pacientes.itens[0];
export const casoNegado = id(80, 1);
export const objetivo = 'Organizar uma rotina de leitura';
export const compromisso = 'Consulta fictícia';
export const fluxoFixture = 'AAAAAAAAAAAAAAAAAAAAAA';
export const cookieFixture = { name: `ffcm-auth-${fluxoFixture}`, value: 'sessao-ficticia' };
export const caminhoSessao = '/api/sessao';
export const caminhoLista = '/api/pacientes';
export const caminhoAgenda = '/api/agenda/google/compromissos';
export const sondagens = [
  '/api/pacientes/edicao/disponibilidade',
  '/api/pacientes/substituicao-case-manager/disponibilidade',
];

export function transporteFixtureValido(caminho, cabecalhos) {
  const cookies = cabecalhos.cookie?.split(';').map((item) => item.trim()) ?? [];
  const sessao = caminho === caminhoSessao ? undefined : sessaoAdministrador.session_id;
  return (
    cabecalhos['x-fluxo'] === fluxoFixture &&
    cabecalhos['x-sessao'] === sessao &&
    cookies.includes(`${cookieFixture.name}=${cookieFixture.value}`)
  );
}

const profissional = {
  ...sessaoAdministrador,
  usuario: { ...sessaoAdministrador.usuario, perfil: 'profissional' },
  capacidades: [],
};

// Estados explícitos da amostra, independentes da classificação do sinal mostrado na lista.
const casosComPendenciaAberta = new Set([caso.id, pacientes.itens[4].id]);
const projecaoEquipe = ({ id, nome, nome_preferencia, versao, sinal }) => ({
  id,
  nome,
  nome_preferencia,
  versao,
  sinal,
});

export function recorte(url) {
  return url.searchParams.get('filtro_pendencia') === 'abertas' ? 'abertas' : 'geral';
}

export function obterResposta(url, metodo, cenario) {
  const caminho = url.pathname;
  const sucesso = (dados) => ({ status: 200, corpo: envelope(dados) });
  const erro = (codigo) => ({
    status: statusErroHttp[codigo],
    corpo: criarErroPublicoSemCampos(codigo, id(99, 1)),
  });

  // Só estas duas consultas da agenda usam POST para leitura em lote.
  const leituraEmLote = [
    '/api/agenda/google/vinculos/consulta',
    '/api/agenda/realizacao/consulta',
  ].includes(caminho);
  if (metodo !== 'GET' && !(metodo === 'POST' && leituraEmLote)) return undefined;

  if (caminho === caminhoSessao) {
    if (cenario.sessaoRevogada) return erro('nao_autenticado');
    return sucesso(cenario.administrador ? sessaoAdministrador : profissional);
  }
  if (caminho === caminhoLista) {
    const abertas = recorte(url) === 'abertas';
    const itens = pacientes.itens.filter(
      (item) => !abertas || casosComPendenciaAberta.has(item.id),
    );
    if (
      !abertas &&
      (cenario.extra === 'resumo-falha' ||
        (cenario.extra === 'preleitura-abandonada' && cenario.ordemGeral === 1))
    )
      return erro('servico_indisponivel');
    if (cenario.extra === 'retorno-paginado' && abertas) {
      const cursor = url.searchParams.get('cursor');
      const cursorEsperado = 'cursor-abertas-ficticio';
      if (!cursor)
        return sucesso({
          itens: [projecaoEquipe(pacientes.itens[4])],
          proximo_cursor: cursorEsperado,
        });
      if (cursor === cursorEsperado)
        return sucesso({
          itens: [
            ...Array.from({ length: 20 }, (_, i) => ({
              ...projecaoEquipe(caso),
              id: id(82, i + 1),
              nome: `Ângela Ficcional de Prova ${i + 1}`,
              nome_preferencia: null,
            })),
            projecaoEquipe(caso),
            projecaoEquipe(pacientes.itens[4]),
          ],
          proximo_cursor: null,
        });
      return erro('entrada_invalida');
    }
    return sucesso({
      itens: cenario.administrador ? itens : itens.map(projecaoEquipe),
      proximo_cursor: abertas ? null : pacientes.proximo_cursor,
    });
  }
  if (caminho === `${caminhoLista}/${casoNegado}`) return erro('sem_permissao');
  if (caminho === `${caminhoLista}/${caso.id}`) {
    const { sinal, ...basico } = projecaoEquipe(caso);
    return sucesso({
      ...basico,
      data_nascimento: null,
      contatos: [],
      acompanhamento: [],
    });
  }
  if (caminho === `${caminhoLista}/${caso.id}/plano`)
    return sucesso({
      itens: [
        {
          objetivo_id: id(52, 1),
          ator_usuario_id: USUARIO_ID,
          data: '2026-11-18T12:00:00Z',
          versao: 1,
          visibilidade: 'publica',
          objetivo: {
            descricao: objetivo,
            area: 'Cuidado',
            responsavel: 'Equipe do caso',
            situacaoInicial: 'Horário em definição',
            observacaoProgresso: 'Registro fictício',
            dataRevisao: '2026-12-01',
            estado: 'em andamento',
          },
        },
      ],
      proximo_cursor: null,
    });
  if (caminho === `${caminhoLista}/${caso.id}/tarefas`) return sucesso([]);
  if (caminho === `${caminhoLista}/${caso.id}/anamnese`) return sucesso(null);
  if (caminho === `${caminhoLista}/${caso.id}/pendencias`)
    return sucesso({
      paciente_id: caso.id,
      estado: 'atencao_operacional',
      acordo: null,
      ultima_atualizacao_em: null,
      pendencias: [],
      perfil_escrita_acordo: false,
    });
  if (sondagens.includes(caminho)) return sucesso({ disponivel: true });

  if (caminho === '/api/agenda/google/conexao')
    return {
      status: 200,
      corpo: {
        estado: 'conectado',
        versao: '1',
        operacao_id: id(90, 1),
        autorizacao: 'comprovante-ficticio',
      },
    };
  if (caminho === '/api/agenda/google/pendencia')
    return { status: 200, corpo: { estado: 'nenhuma' } };
  if (caminho === caminhoAgenda) {
    if (cenario.extra === 'agenda-falha') return erro('servico_indisponivel');
    return {
      status: 200,
      corpo: {
        dados: [
          {
            id: 'evt-1',
            titulo: compromisso,
            inicio: '2026-12-01T10:00:00Z',
            fim: '2026-12-01T11:00:00Z',
            etag: 'etag-1',
          },
        ],
      },
    };
  }
  if (caminho === '/api/agenda/google/vinculos/consulta')
    return { status: 200, corpo: { dados: [] } };
  if (caminho === '/api/agenda/realizacao/consulta')
    return sucesso({ agenda_usuario_id: USUARIO_ID, compromissos: [] });

  const corpo = responder(url.href);
  return corpo ? { status: 200, corpo } : undefined;
}

export function atrasoDaResposta(url, cenario) {
  const caminho = url.pathname;
  const seletivo =
    (cenario.extra === 'resumo-lento' && caminho === caminhoLista && recorte(url) === 'geral') ||
    (cenario.extra === 'agenda-lenta' && caminho === caminhoAgenda) ||
    (cenario.extra === 'sessao-lenta' && caminho === '/api/sessao') ||
    (cenario.extra === 'sondagens-lentas' && sondagens.includes(caminho)) ||
    (cenario.extra === 'anamnese-lenta' && caminho.endsWith('/anamnese'));
  return cenario.atraso + (seletivo ? 1000 : 0);
}
