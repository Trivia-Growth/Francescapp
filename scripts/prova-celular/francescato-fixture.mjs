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
export const caminhoResumo = `${caminhoLista}/resumo`;
export const caminhoVinculo = (pacienteId) => `${caminhoLista}/${pacienteId}/vinculo`;
export const caminhoSessaoFamiliar = '/api/familiar/sessao';
export const caminhoListaFamiliar = '/api/familiar/pacientes';
export const caminhoAgenda = '/api/agenda/google/compromissos';
export const sondagens = [
  '/api/pacientes/edicao/disponibilidade',
  '/api/pacientes/substituicao-case-manager/disponibilidade',
];

const profissional = {
  ...sessaoAdministrador,
  usuario: { ...sessaoAdministrador.usuario, perfil: 'profissional' },
  capacidades: [],
};
const familiar = {
  session_id: id(20, 3),
  usuario: { id: id(10, 3), perfil: 'familia', ativo: true, versao: 1 },
  capacidades: [],
};
const sessoes = { administrador: sessaoAdministrador, profissional, familia: familiar };
const sessoesPorRota = [caminhoSessao, caminhoSessaoFamiliar];
const padraoVinculo = /^\/api\/pacientes\/([^/]+)\/vinculo$/;

export function acessoFixture(perfil = 'profissional') {
  const modo = { administrador: 'tecnica', profissional: 'google', familia: 'familiar' }[perfil];
  return {
    modo,
    chaveFluxo: modo === 'tecnica' ? 'fluxo-tecnico' : `fluxo-${modo}`,
    sessao: sessoes[perfil].session_id,
  };
}

export function exigeTransporteFixture(caminho) {
  return (
    sessoesPorRota.includes(caminho) ||
    [caminhoLista, caminhoResumo, caminhoListaFamiliar, sondagens[0]].includes(caminho) ||
    caminho.startsWith(`${caminhoListaFamiliar}/`) ||
    padraoVinculo.test(caminho)
  );
}

export function transporteFixtureValido(caminho, cabecalhos, perfil) {
  const cookies = cabecalhos.cookie?.split(';').map((item) => item.trim()) ?? [];
  const sessao = sessoesPorRota.includes(caminho) ? undefined : acessoFixture(perfil).sessao;
  return (
    cabecalhos['x-fluxo'] === fluxoFixture &&
    cabecalhos['x-sessao'] === sessao &&
    cookies.includes(`${cookieFixture.name}=${cookieFixture.value}`)
  );
}

// Estados explícitos da amostra, independentes da classificação do sinal mostrado na lista.
const casosSegundaPagina = Array.from({ length: 20 }, (_, i) => ({
  ...caso,
  id: id(82, i + 1),
  nome: `Ângela Ficcional de Prova ${i + 1}`,
  nome_preferencia: null,
}));
export const casoForaDaPagina = casosSegundaPagina[0];
const casoSoDaAdministracao = {
  ...pacientes.itens[1],
  id: id(82, 21),
  nome: 'Paula Ramos Ficcional',
  situacao: null,
};
const casosDaAmostra = [...pacientes.itens, ...casosSegundaPagina, casoSoDaAdministracao];
const casosComPendenciaAberta = new Set([
  caso.id,
  pacientes.itens[4].id,
  ...casosSegundaPagina.map(({ id }) => id),
]);
const cadastrosDaSemana = new Set([pacientes.itens[1].id, casoForaDaPagina.id]);
// Duas ocorrências para o mesmo caso contam uma única vez.
const casosDeEncaminhamentosPendentes = [caso.id, casoForaDaPagina.id, casoForaDaPagina.id];
const projecaoBasica = ({ id, nome, nome_preferencia, versao }) => ({
  id,
  nome,
  nome_preferencia,
  versao,
});
const projecaoEquipe = (pessoa) => ({ ...projecaoBasica(pessoa), sinal: pessoa.sinal });

function carteiraIntegral(perfil, cenario) {
  return casosDaAmostra.filter(
    ({ id }) =>
      (perfil === 'administrador' || id !== casoSoDaAdministracao.id) &&
      (perfil === 'administrador' || !cenario.vinculoRevogado || id !== casoForaDaPagina.id),
  );
}

function semanaCivil() {
  const fuso = 'America/Sao_Paulo';
  const dataLocal = new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(new Date());
  const dia = new Date(`${dataLocal}T00:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() - ((dia.getUTCDay() + 6) % 7));
  const inicio = dia.toISOString().slice(0, 10);
  dia.setUTCDate(dia.getUTCDate() + 7);
  return { inicio, fim_exclusivo: dia.toISOString().slice(0, 10), fuso };
}

function resumirCarteira(itens, administrador) {
  const ids = new Set(itens.map(({ id }) => id));
  const situacoes = new Map();
  if (administrador) {
    for (const { situacao } of itens) {
      const chave = situacao ?? 'a_completar';
      situacoes.set(chave, (situacoes.get(chave) ?? 0) + 1);
    }
  }
  return {
    escopo: 'carteira_autorizada',
    total_casos: itens.length,
    casos_com_pendencia_aberta: itens.filter(({ id }) => casosComPendenciaAberta.has(id)).length,
    cadastros_na_semana: itens.filter(({ id }) => cadastrosDaSemana.has(id)).length,
    semana: semanaCivil(),
    // O administrador da demonstração usa sessão técnica, sem a audiência de encaminhamentos.
    casos_aguardando_retorno: administrador
      ? null
      : new Set(casosDeEncaminhamentosPendentes.filter((id) => ids.has(id))).size,
    casos_ativos: administrador ? (situacoes.get('ativo') ?? 0) : null,
    distribuicao_por_situacao: administrador
      ? Array.from(situacoes, ([situacao, quantidade]) => ({ situacao, quantidade }))
      : null,
  };
}

function paginaDaCarteira(url, itens, cenario, administrador) {
  const abertas = recorte(url) === 'abertas';
  const filtrados = itens.filter(({ id, situacao, responsavel_usuario_id }) => {
    const pendencia = url.searchParams.get('filtro_pendencia');
    const situacaoPedida = url.searchParams.get('filtro_situacao');
    const responsavel = url.searchParams.get('filtro_responsavel');
    return (
      (!pendencia || casosComPendenciaAberta.has(id) === abertas) &&
      (!situacaoPedida || (situacao ?? 'a_completar') === situacaoPedida) &&
      (!responsavel || (responsavel_usuario_id ?? 'nenhum') === responsavel)
    );
  });
  const primeiraPagina = filtrados.filter(({ id }) =>
    abertas && cenario.extra === 'retorno-paginado'
      ? id === pacientes.itens[4].id
      : pacientes.itens.some((pessoa) => pessoa.id === id),
  );
  const idsPrimeira = new Set(primeiraPagina.map(({ id }) => id));
  const segundaPagina = filtrados.filter(({ id }) => !idsPrimeira.has(id));
  if (abertas && cenario.extra === 'retorno-paginado') {
    // O caso de retorno fica abaixo da dobra para exercitar restauração de rolagem.
    const posicaoDoCaso = segundaPagina.findIndex(({ id }) => id === caso.id);
    if (posicaoDoCaso >= 0) segundaPagina.push(...segundaPagina.splice(posicaoDoCaso, 1));
  }
  const cursor = url.searchParams.get('cursor');
  const cursorEsperado = abertas ? 'cursor-abertas-ficticio' : pacientes.proximo_cursor;
  if (cursor && (cursor !== cursorEsperado || segundaPagina.length === 0)) return null;
  const pagina = cursor ? segundaPagina : primeiraPagina;
  return {
    itens: administrador ? pagina : pagina.map(projecaoEquipe),
    proximo_cursor: !cursor && segundaPagina.length ? cursorEsperado : null,
  };
}

export function recorte(url) {
  return url.searchParams.get('filtro_pendencia') === 'abertas' ? 'abertas' : 'geral';
}

export function obterResposta(url, metodo, cenario) {
  if (url.pathname === '/api/busca' && metodo === 'POST')
    return {
      status: 200,
      corpo: envelope({ itens: [], parcial: [], compromissosDisponiveis: false }),
    };
  const caminho = url.pathname;
  const perfil = cenario.perfil ?? 'profissional';
  const administrador = perfil === 'administrador';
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

  if (cenario.sessaoRevogada) return erro('nao_autenticado');
  const rotaFamiliar =
    caminho === caminhoSessaoFamiliar ||
    caminho === caminhoListaFamiliar ||
    caminho.startsWith(`${caminhoListaFamiliar}/`);
  if (rotaFamiliar !== (perfil === 'familia')) return erro('sem_permissao');
  if (sessoesPorRota.includes(caminho)) {
    const sessao = sessoes[perfil];
    return sucesso(
      cenario.funcao
        ? { ...sessao, usuario: { ...sessao.usuario, funcao: cenario.funcao } }
        : sessao,
    );
  }
  if (rotaFamiliar) {
    const vinculos = cenario.extra === 'familia-sem-vinculo' ? [] : [projecaoBasica(caso)];
    if (caminho === caminhoListaFamiliar) return sucesso({ itens: vinculos, proximo_cursor: null });
    const pessoa = vinculos.find(({ id }) => caminho === `${caminhoListaFamiliar}/${id}`);
    return pessoa ? sucesso(pessoa) : erro('sem_permissao');
  }
  const vinculo = padraoVinculo.exec(caminho);
  const carteira = carteiraIntegral(perfil, cenario);
  if (caminho === caminhoResumo || vinculo) {
    if (url.search) return erro('entrada_invalida');
    if (cenario.extra === 'vinculo-sessao-expirada' && vinculo) return erro('nao_autenticado');
    if (vinculo) {
      const pacienteId = vinculo[1].toLowerCase();
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(pacienteId))
        return erro('entrada_invalida');
      return carteira.some(({ id }) => id === pacienteId)
        ? sucesso({ paciente_id: pacienteId })
        : erro('sem_permissao');
    }
    return cenario.extra === 'resumo-falha'
      ? erro('servico_indisponivel')
      : sucesso(resumirCarteira(carteira, administrador));
  }
  if (caminho === caminhoLista) {
    if (
      recorte(url) === 'geral' &&
      cenario.extra === 'preleitura-abandonada' &&
      cenario.ordemGeral === 1
    )
      return erro('servico_indisponivel');
    const pagina = paginaDaCarteira(url, carteira, cenario, administrador);
    return pagina ? sucesso(pagina) : erro('entrada_invalida');
  }
  const [, pacienteId, secao] = /^\/api\/pacientes\/([0-9a-f-]{36})(\/.*)?$/.exec(caminho) ?? [];
  const paciente = pacienteId && carteira.find(({ id }) => id === pacienteId);
  if (pacienteId && !paciente) return erro('sem_permissao');
  if (paciente && !secao)
    return sucesso(
      administrador
        ? { ...projecaoBasica(paciente), data_nascimento: null, contatos: [], acompanhamento: [] }
        : projecaoBasica(paciente),
    );
  if (paciente && secao === '/plano')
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
  if (paciente && secao === '/tarefas') return sucesso([]);
  if (paciente && secao === '/anamnese') return sucesso(null);
  if (paciente && secao === '/ficha-plantao/pendencias') return sucesso({ pendencias: [] });
  if (paciente && secao === '/pendencias')
    return sucesso({
      paciente_id: pacienteId,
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
    const inicio = Date.parse(url.searchParams.get('inicio') ?? '');
    const fim = Date.parse(url.searchParams.get('fim') ?? '');
    if (!Number.isFinite(inicio) || !Number.isFinite(fim) || fim <= inicio)
      return erro('entrada_invalida');
    const hora = 3_600_000;
    const inicioConsulta = Math.min(inicio + 10 * hora, Math.max(inicio, fim - hora));
    return {
      status: 200,
      corpo: {
        dados: [
          {
            id: 'evt-1',
            titulo: compromisso,
            inicio: new Date(inicioConsulta).toISOString(),
            fim: new Date(Math.min(inicioConsulta + hora, fim)).toISOString(),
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
    (cenario.extra === 'resumo-lento' && caminho === caminhoResumo) ||
    (cenario.extra === 'agenda-lenta' && caminho === caminhoAgenda) ||
    (cenario.extra === 'retorno-atencao' && [caminhoAgenda, caminhoResumo].includes(caminho)) ||
    (cenario.extra === 'sessao-lenta' && caminho === '/api/sessao') ||
    (cenario.extra === 'sondagens-lentas' && sondagens.includes(caminho)) ||
    (cenario.extra === 'anamnese-lenta' && caminho.endsWith('/anamnese'));
  return (cenario.atraso ?? 0) + (seletivo ? 1000 : 0);
}
