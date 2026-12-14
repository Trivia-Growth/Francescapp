// Só a observação sanitizada sai do processo. As referências correlacionam POST, GET e DOM em RAM.
import { sucessoRespostaSchema } from '../../packages/contracts/src/comum.ts';
import { diarioHttp } from '../../packages/contracts/src/diario-http.ts';

function identidadeDe(registro) {
  return { diario: registro.diario_registro_id, versao: registro.registro_id };
}

function corresponde(registro, referencia) {
  return (
    referencia !== undefined &&
    registro.diario_registro_id === referencia.diario &&
    registro.registro_id === referencia.versao
  );
}

function evolucaoConfere(registro, audiencia, atividade) {
  return (
    registro.tipo === 'evolucao_profissional' &&
    registro.estado === 'publicado' &&
    registro.audiencia === audiencia &&
    registro.conteudo.atividade === atividade
  );
}

export function armarSondaDiario(pagina, metodo, origem, caso) {
  const rota = diarioHttp.consultar.caminho.replace(':paciente_id', caso);
  const iniciados = new Set();
  const respostas = [];
  const pedido = (r) => {
    if (r.method() === metodo && new URL(r.url()).pathname === rota) iniciados.add(r);
  };
  const resposta = (r) => {
    if (iniciados.has(r.request())) respostas.push(r);
  };
  pagina.on('request', pedido);
  pagina.on('response', resposta);
  return () => {
    pagina.off('request', pedido);
    pagina.off('response', resposta);
    return {
      resposta: respostas.at(-1),
      pedido: iniciados.size > 0,
      tentativa_anterior_recusada: respostas.slice(0, -1).some((r) => r.status() === 401),
      origem,
    };
  };
}

export async function lerDiario(captura, credencial, esperado) {
  const { resposta, pedido, tentativa_anterior_recusada, origem } = captura;
  const observacao = { pedido, tentativa_anterior_recusada };
  if (!resposta) return { observacao };
  const r = resposta.request();
  const cabecalhos = r.headers();
  Object.assign(observacao, {
    metodo: r.method() === 'POST' ? 'POST' : 'GET',
    status: resposta.status(),
    origem_confere:
      new URL(r.url()).origin === origem &&
      (r.method() === 'GET'
        ? !cabecalhos.origin || cabecalhos.origin === origem
        : cabecalhos.origin === origem),
    sessao_confere: cabecalhos['x-sessao'] === credencial.sid,
    fluxo_confere: cabecalhos['x-fluxo'] === credencial.fluxo,
    no_store: resposta.headers()['cache-control'] === 'private, no-store',
  });
  const post = r.method() === 'POST';
  const rota = post ? diarioHttp.salvar : diarioHttp.consultar;
  if (post) {
    const corpo = await Promise.resolve()
      .then(() => r.postDataJSON())
      .catch(() => undefined);
    const analisado = rota.entrada.safeParse(corpo);
    observacao.pedido_publicacao_nova =
      analisado.success &&
      analisado.data.versao_esperada === 0 &&
      analisado.data.diario_registro_id === undefined;
    observacao.pedido_estado_publicado = analisado.success && analisado.data.estado === 'publicado';
    observacao.pedido_audiencia_confere =
      analisado.success && analisado.data.audiencia === esperado.audiencia;
    observacao.pedido_atividade_confere =
      analisado.success && analisado.data.conteudo.atividade === esperado.atividade;
  }
  if (resposta.status() !== 200) return { observacao };
  const resultado = sucessoRespostaSchema(rota.saida).safeParse(
    await resposta.json().catch(() => undefined),
  );
  observacao.envelope_confere = resultado.success;
  if (!resultado.success) return { observacao };
  const dados = resultado.data.dados;
  if (post) {
    observacao.publicado_confere =
      dados.versao === 1 && evolucaoConfere(dados, esperado.audiencia, esperado.atividade);
    observacao.retorno_estado_publicado = dados.estado === 'publicado';
    observacao.retorno_audiencia_confere = dados.audiencia === esperado.audiencia;
    return { observacao, referencia: identidadeDe(dados) };
  }
  const encontrada = dados.find((linha) => corresponde(linha, esperado.permitido));
  observacao.referencia_no_retorno = encontrada !== undefined;
  observacao.permitido_no_retorno =
    encontrada !== undefined && evolucaoConfere(encontrada, 'equipe_e_familia', esperado.atividade);
  observacao.interno_ausente_no_retorno =
    esperado.interno !== undefined &&
    dados.every(
      (linha) =>
        linha.diario_registro_id !== esperado.interno.diario &&
        linha.conteudo.atividade !== esperado.atividadeInterna,
    );
  return { observacao };
}

export async function inspecionarDiario(
  pagina,
  { permitido, interno, atividade, atividadeInterna },
) {
  const artigo = permitido && pagina.locator(`[id="diario-registro-${permitido.diario}"]`);
  const [aba_visivel, diario_montado, encontrados, noArtigo, internos, artigoInterno] =
    await Promise.all([
      pagina.evaluate(() => document.visibilityState === 'visible'),
      pagina.getByRole('heading', { name: 'Diário e evolução', exact: true }).isVisible(),
      pagina.getByText(atividade, { exact: true }).count(),
      artigo
        ? artigo
            .getByRole('paragraph')
            .and(artigo.getByText(atividade, { exact: true }))
            .isVisible()
            .catch(() => false)
        : false,
      pagina.getByText(atividadeInterna, { exact: true }).count(),
      interno ? pagina.locator(`[id="diario-registro-${interno.diario}"]`).count() : undefined,
    ]);
  return {
    aba_visivel,
    diario_montado,
    seletor_unico: encontrados === 1,
    seletor_ambiguo: encontrados > 1,
    permitido_no_artigo: noArtigo,
    ...(artigoInterno !== undefined && {
      interno_ausente_no_dom: internos === 0 && artigoInterno === 0,
    }),
  };
}
