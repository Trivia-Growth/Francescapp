import { criarErroPublicoSemCampos, statusErroHttp } from '../../packages/contracts/src/erros.ts';
import { envelope, id } from '../../web/fixtures/comum.ts';

const sessaoFamiliar = {
  session_id: id(20, 3),
  usuario: { id: id(10, 3), perfil: 'familia', ativo: true, versao: 1 },
  capacidades: [],
};
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
export const pessoas = [
  { id: id(70, 1), nome: 'Gabriel Silveira Fictício', nome_preferencia: 'Gabriel', versao: 1 },
  { id: id(70, 2), nome: 'Marina Fonseca Fictícia', nome_preferencia: 'Marina', versao: 1 },
];
export const sessoes = { familiar: '/api/familiar/sessao', interno: '/api/sessao' };
export const vinculos = '/api/familiar/pacientes';
export const portalDe = (id) => `${vinculos}/${id}/portal`;
export const avisosDe = (id) => `${vinculos}/${id}/avisos`;
export const secaoDe = (id, secao) => `/api/pacientes/${id}/${secao}`;
export const corte = '2026-12-02T21:00:00.000000Z';
export const corteNovo = '2026-12-02T22:00:00.000000Z';
export const cursorOpaco = 'YWJjKysvPQ==';
export const relato = 'Leitura tranquila em casa, com duas pausas.';
export const documento = {
  documento_id: id(73, 1),
  registro_id: id(74, 1),
  versao: 1,
  nome_visivel: 'Guia de leitura compartilhada',
  drive_file_id: 'arquivo-ficticio-da-prova',
  categoria: 'Material de apoio',
  audiencia: 'equipe_e_familia',
  estado: 'disponivel',
};
export const tituloObjetivo = 'Organizar uma rotina de leitura em casa';
const publico = {
  objetivo_id: id(72, 1),
  ator_usuario_id: id(10, 1),
  data: '2026-12-01T18:00:00Z',
  versao: 1,
  visibilidade: 'publica',
  objetivo: {
    descricao: tituloObjetivo,
    area: 'Rotina familiar',
    responsavel: 'Equipe fictícia',
    situacaoInicial: 'Propor períodos breves e tranquilos',
    observacaoProgresso: 'Manter o hábito com pausas',
    dataRevisao: '2026-12-15',
    estado: 'em andamento',
  },
};
const interno = {
  ...publico,
  objetivo_id: id(72, 2),
  visibilidade: 'interna',
  objetivo: { ...publico.objetivo, descricao: 'Anotação fictícia restrita' },
};

const publicacoes = [
  { tipo: 'orientacao', id: id(71, 1), publicado_em: '2026-12-02T18:00:00Z' },
  { tipo: 'documento', id: documento.documento_id, publicado_em: '2026-12-02T16:00:00Z' },
  { tipo: 'diario', id: id(71, 3), publicado_em: '2026-12-01T10:00:00Z' },
  { tipo: 'orientacao', id: id(71, 4), publicado_em: '2026-11-30T10:00:00Z' },
];

export async function instalarPortal(contexto, origem, opcoes = {}) {
  const modo = opcoes.modo ?? 'familiar';
  const estado = {
    pessoas: opcoes.pessoas ?? pessoas.slice(0, 1),
    modo,
    acompanhamento: opcoes.acompanhamento,
    acompanhamentoFalha: opcoes.acompanhamentoFalha,
    ultimoTurno: opcoes.ultimoTurno,
    fecharFlag: false,
    feedFalha: false,
    planoFalha: undefined,
    injetarObjetivoInterno: false,
    documentoNegado: false,
    diarioNegado: false,
    sessaoExpirou: false,
    revogado: '',
    perderMarca: false,
    corteAtual: corte,
    cursorInvalido: false,
    publicacoesAdicionais: [],
    visto: new Map(),
    posts: [],
    registros: opcoes.registros ?? [],
    pedidos: [],
    controles: new Map(),
    // 2C-2: sem a opção, a rota responde 404 (função desligada) e o cartão não aparece.
    contatosFamilia: opcoes.contatosFamilia,
    contatosFalha: undefined,
    contatosPosts: [],
  };
  await contexto.addInitScript(
    ({ modo, sessao, fluxo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(`fluxo-${modo}`, fluxo);
      sessionStorage.setItem(`sessao-${modo}`, sessao);
      const marcas = {};
      globalThis.marcasPortal = marcas;
      const observar = () => {
        const agora = performance.now();
        const acao = document.querySelector('#ficha-view .portal-familia-atalhos a');
        const painel = document.querySelector('#ficha-title');
        if (painel?.getClientRects().length) marcas.identidade ??= agora;
        if (acao?.getClientRects().length) marcas.primeiraAcao ??= agora;
        if (document.querySelector('#portal-atualizacoes ~ div a')?.getClientRects().length)
          marcas.primeiroCompartilhamento ??= agora;
        requestAnimationFrame(observar);
      };
      requestAnimationFrame(observar);
    },
    { modo, sessao: sessaoFamiliar.session_id, fluxo },
  );
  await contexto.route('**/*', async (rota) => {
    const requisicao = rota.request();
    const url = new URL(requisicao.url());
    if (url.origin !== origem) return rota.abort();
    const { pathname, search } = url;
    if (!pathname.startsWith('/api/')) return rota.continue();
    const metodo = requisicao.method();
    // O tour (J13) só lê a marca da própria pessoa e tem prova própria (`tour-conectado.ts`);
    // fica fora da lista que guarda "a família lê apenas a própria projeção".
    if (pathname === '/api/tour')
      return rota.fulfill({
        status: 200,
        json: { dados: { ativo: false, tour: 'familia', estado: null }, request_id: id(99, 1) },
      });
    const pedido = {
      pathname,
      metodo,
      search,
      sessao: requisicao.headers()['x-sessao'],
      fluxo: requisicao.headers()['x-fluxo'],
    };
    estado.pedidos.push(pedido);

    const sucesso = (dados) => ({ json: envelope(dados) });
    const erro = (codigo) => ({
      status: statusErroHttp[codigo],
      json: criarErroPublicoSemCampos(codigo, id(99, 1)),
    });
    const selecionada = estado.pessoas.find(
      ({ id }) => pathname.includes(`/${id}`) && id !== estado.revogado,
    );
    let resposta;
    if (pathname === sessoes[modo]) {
      resposta = estado.sessaoExpirou ? erro('nao_autenticado') : sucesso(sessaoFamiliar);
    } else if (pathname === vinculos) {
      resposta = sucesso({
        itens: estado.pessoas.filter(({ id }) => id !== estado.revogado),
        proximo_cursor: null,
      });
    } else if (pathname === '/api/diario/disponibilidade') {
      resposta = sucesso({ disponivel: true, areas: [] });
    } else if (!selecionada) {
      resposta = erro('sem_permissao');
    } else if (pathname === `${vinculos}/${selecionada.id}`) {
      resposta = sucesso(selecionada);
    } else if (pathname === avisosDe(selecionada.id) && metodo === 'GET') {
      if (estado.sessaoExpirou) resposta = erro('nao_autenticado');
      else if (estado.fecharFlag) resposta = erro('nao_encontrado');
      else resposta = sucesso({ itens: [], nao_lidos: 0, proximo_cursor: null });
    } else if (pathname === portalDe(selecionada.id)) {
      if (estado.sessaoExpirou) resposta = erro('nao_autenticado');
      else if (estado.fecharFlag) resposta = erro('nao_encontrado');
      else if (metodo === 'POST') {
        const data = url.searchParams.get('corte');
        estado.posts.push({ ...pedido, data, corpo: requisicao.postData() });
        estado.visto.set(selecionada.id, data);
        if (estado.perderMarca) {
          estado.perderMarca = false;
          resposta = erro('servico_indisponivel');
        } else resposta = sucesso({ paciente_id: selecionada.id, visto_ate: data });
      } else if (estado.feedFalha) {
        resposta = erro('servico_indisponivel');
      } else {
        const cursor = url.searchParams.get('cursor');
        const segunda = cursor === cursorOpaco;
        const itens =
          selecionada.id === pessoas[0].id ? [...estado.publicacoesAdicionais, ...publicacoes] : [];
        resposta =
          cursor && (!segunda || estado.cursorInvalido)
            ? erro('entrada_invalida')
            : sucesso({
                paciente_id: selecionada.id,
                itens: (segunda ? itens.slice(3) : itens.slice(0, 3)).map((item) => ({
                  ...item,
                  novo: item.publicado_em > (estado.visto.get(selecionada.id) ?? ''),
                })),
                corte: estado.corteAtual,
                equipe: [],
                proximo_cursor: itens.length > 3 && !segunda ? cursorOpaco : null,
              });
      }
    } else if (pathname === `${vinculos}/${selecionada.id}/acompanhamento`) {
      if (estado.sessaoExpirou) resposta = erro('nao_autenticado');
      else if (estado.acompanhamentoFalha) resposta = erro(estado.acompanhamentoFalha);
      else if (!estado.acompanhamento || estado.fecharFlag) resposta = erro('nao_encontrado');
      else resposta = sucesso({ paciente_id: selecionada.id, ...estado.acompanhamento });
    } else if (pathname === secaoDe(selecionada.id, 'ultimo-turno-compartilhado')) {
      resposta =
        estado.ultimoTurno === undefined
          ? erro('nao_encontrado')
          : { json: { dados: estado.ultimoTurno } };
    } else if (pathname === secaoDe(selecionada.id, 'plano')) {
      resposta = estado.planoFalha
        ? erro(estado.planoFalha)
        : sucesso({
            itens:
              selecionada.id === pessoas[0].id
                ? [publico, ...(estado.injetarObjetivoInterno ? [interno] : [])]
                : [],
            proximo_cursor: null,
          });
    } else if (pathname === secaoDe(selecionada.id, 'documentos')) {
      resposta = estado.documentoNegado
        ? erro('sem_permissao')
        : sucesso({ documentos: [documento] });
    } else if (
      pathname === secaoDe(selecionada.id, `documentos/${documento.documento_id}/arquivo`)
    ) {
      resposta = {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="material-ficticio.txt"',
        },
        body: 'Arquivo fictício',
      };
    } else if (pathname === secaoDe(selecionada.id, 'orientacoes')) {
      resposta = sucesso([]);
    } else if (pathname === secaoDe(selecionada.id, 'diario')) {
      if (metodo === 'POST') {
        const rascunho = requisicao.postDataJSON();
        const registro = {
          diario_registro_id: id(75, 1),
          registro_id: id(76, 1),
          versao: rascunho.versao_esperada + 1,
          tipo: rascunho.tipo,
          autor_usuario_id: sessaoFamiliar.usuario.id,
          estado: rascunho.estado,
          audiencia: rascunho.audiencia,
          atencao: false,
          retorno_solicitado: rascunho.retorno_solicitado,
          origem_conteudo: rascunho.origem_conteudo,
          responde_registro_id: null,
          tarefa_id: null,
          criado_em: '2026-12-02T18:00:00Z',
          consultas: 0,
          conteudo: rascunho.conteudo,
        };
        estado.registros.splice(0, estado.registros.length, registro);
        resposta = sucesso(registro);
      } else resposta = estado.diarioNegado ? erro('sem_permissao') : sucesso(estado.registros);
    } else if (
      pathname === `${vinculos}/${selecionada.id}/contatos-familia` &&
      estado.contatosFamilia
    ) {
      if (metodo === 'POST') {
        const comando = requisicao.postDataJSON();
        estado.contatosPosts.push(comando);
        const falha = estado.contatosFalha;
        estado.contatosFalha = undefined;
        const lista = estado.contatosFamilia;
        const alvo = lista.find(({ id }) => id === comando.contato_id);
        const ultima = (tipo) => ({ tipo, em: '2026-12-14T15:00:00Z' });
        if (falha) resposta = erro(falha);
        else if (comando.acao === 'corrigir' && (!alvo || alvo.versao !== comando.versao_esperada))
          resposta = erro('conflito_versao');
        else {
          if (alvo)
            Object.assign(alvo, {
              valor: comando.contato.valor,
              versao: alvo.versao + 1,
              ultima_alteracao: ultima('correcao'),
            });
          else
            lista.push({
              id: id(81, lista.length + 1),
              tipo: comando.contato.tipo,
              valor: comando.contato.valor,
              versao: 1,
              ultima_alteracao: ultima('inclusao'),
            });
          resposta = sucesso({ paciente_id: selecionada.id, contatos: lista });
        }
      } else resposta = sucesso({ paciente_id: selecionada.id, contatos: estado.contatosFamilia });
    } else resposta = erro('nao_encontrado');

    await (estado.controles.get(`${metodo}:${pathname}`) ?? estado.controles.get(pathname))
      ?.promise;
    // O navegador pode ter cancelado a requisição ao sair. A fixture ainda permite
    // que a tentativa seja liberada tarde para testar a guarda de publicação.
    try {
      await rota.fulfill(resposta);
    } catch (erro) {
      if (requisicao.failure() === null && !contexto.pages().every((pagina) => pagina.isClosed()))
        throw erro;
    }
  });

  const segurar = (caminho, metodo) => {
    const chave = metodo ? `${metodo}:${caminho}` : caminho;
    const controle = Promise.withResolvers();
    estado.controles.set(chave, controle);
    return () => {
      estado.controles.delete(chave);
      controle.resolve();
    };
  };
  return { estado, segurar };
}
