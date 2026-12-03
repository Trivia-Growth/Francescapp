/** Prova de escrita do lote 5, no modelo do lote 3 (`plano-escritas.ts`): a Edge grava PRIMEIRO,
 * depois a rota antiga, cada uma no seu paciente fictício (P3 Edge, P4 Node, ambos com vínculo
 * vigente do profissional U2) e com chaves de idempotência distintas por plataforma. Em cada lado:
 * gravação, repetição com a mesma chave (devolve o mesmo resultado, sem nova versão), mesma chave
 * com outro corpo (409 `conflito_idempotencia`) e, nas rotas versionadas, chave nova com versão
 * vencida (409 `conflito_versao`). As respostas dos dois lados são comparadas com identificadores
 * e instantes normalizados.
 *
 * Uso: node --experimental-transform-types scripts/prova-paridade-edge-local.ts \
 *        scripts/paridade-edge/clinico-escritas.ts <anamnese|diario|saude|contexto-cuidado|rede-cuidado|pendencias|documentos> */

import assert from 'node:assert/strict';
import { paciente } from './clinico-casos.ts';
import { type ChamarCaso, type Lote, type Plataforma, sessao } from './tipos.ts';

type Corpo = Record<string, unknown>;
type Escrita = Readonly<{
  metodo: 'PATCH' | 'POST' | 'PUT';
  recurso: string;
  corpo: (marca: string, plataforma: Plataforma) => Corpo;
  /** Rotas versionadas aceitam `versao_esperada` vencida só como conflito. */
  versionada: boolean;
  /** Quem escreve: U2 (profissional com vínculo) por padrão. */
  ator?: number;
  /** Escrita que a pilha não consegue concluir: prova só a recusa igual, com este status. */
  somenteRecusa?: number;
  /** Onde a resposta traz a versão gravada (padrão `dados.versao`). */
  versao?: (dados: Record<string, unknown>) => unknown;
}>;

const data = '2026-12-01';
const escritas: Record<string, Escrita> = {
  pendencias: {
    metodo: 'PUT',
    recurso: 'pendencias/acordo',
    versionada: true,
    ator: 1,
    corpo: (marca) => ({
      versao_esperada: 0,
      dias_entre_atualizacoes: 30,
      dias_antecedencia_revisao: marca === 'a' ? 14 : 7,
      dias_retorno_encaminhamento: 21,
      proxima_revisao_em: data,
    }),
    versao: (dados) => (dados.acordo as { versao?: number } | undefined)?.versao,
  },
  documentos: {
    metodo: 'POST',
    recurso: 'documentos',
    versionada: true,
    // Criar exige o arquivo (multipart → upload ao Drive, integração externa fora da pilha). Aqui
    // só se prova que os dois runtimes recusam igual a criação JSON sem arquivo.
    somenteRecusa: 422,
    corpo: (marca, plataforma) => ({
      documento_id: `70000000-0000-4000-8000-00000000000${plataforma === 'edge' ? 3 : 4}`,
      versao_esperada: 0,
      metadado: {
        categoria: 'Exame fictício',
        audiencia: 'equipe',
        estado: 'disponivel',
        data_documento: data,
      },
      conteudo: {
        nome_visivel: `Documento fictício ${marca}`,
        drive_file_id: `drive-ficticio-${marca}`,
      },
    }),
  },
  anamnese: {
    metodo: 'PATCH',
    recurso: 'anamnese',
    versionada: true,
    corpo: (marca) => ({
      versao_esperada: 0,
      secoes: [{ id: `s-${marca}`, camposEsperados: [], respostas: [] }],
    }),
  },
  saude: {
    metodo: 'PATCH',
    recurso: 'saude',
    versionada: true,
    corpo: (marca) => ({
      versao_esperada: 0,
      registros: [
        {
          id: 'r1',
          tipo: 'historico',
          descricao: `Registro fictício ${marca}`,
          origem: 'Equipe fictícia',
          natureza: 'profissional',
          data,
          situacao: 'confirmado',
        },
      ],
    }),
  },
  'contexto-cuidado': {
    metodo: 'PATCH',
    recurso: 'contexto-cuidado',
    versionada: true,
    corpo: (marca) => ({
      versao_esperada: 0,
      elementos: [
        { id: 'e1', categoria: 'rotina', descricao: `Rotina fictícia ${marca}`, objetivos: [] },
      ],
    }),
  },
  'rede-cuidado': {
    metodo: 'PATCH',
    recurso: 'rede-cuidado',
    versionada: true,
    corpo: (marca) => ({
      versao_esperada: 0,
      pessoas: [
        {
          id: 'p1',
          nome: `Pessoa fictícia ${marca}`,
          vinculos: ['cuidador'],
          contato: null,
          observacao: null,
        },
      ],
    }),
  },
  diario: {
    metodo: 'POST',
    recurso: 'diario',
    versionada: false,
    corpo: (marca) => ({
      versao_esperada: 0,
      tipo: 'evolucao_profissional',
      estado: 'publicado',
      audiencia: 'equipe',
      atencao: false,
      retorno_solicitado: false,
      origem_conteudo: 'texto',
      conteudo: {
        data,
        area: `Área fictícia ${marca}`,
        atividade: 'Atividade fictícia',
        observacoesCompartilhaveis: 'Observação fictícia',
      },
    }),
  },
};

const funcao = process.argv[3] ?? '';
const normalizar = (texto: string) =>
  texto
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, 'UUID')
    .replace(/\d{4}-\d{2}-\d{2}T[0-9:.]+(?:Z|[+-]\d{2}:\d{2})/g, 'INSTANTE');

async function pedir(
  chamar: ChamarCaso,
  plataforma: Plataforma,
  escrita: Escrita,
  corpo: Corpo,
  chave: string,
  esperado: number,
  alvo = paciente(plataforma === 'edge' ? 3 : 4),
) {
  const caminho = `/api/pacientes/${alvo}/${escrita.recurso}`;
  const resposta = await chamar(
    {
      nome: `${plataforma} ${escrita.metodo} ${caminho}`,
      caminho,
      metodo: escrita.metodo,
      pessoa: escrita.ator ?? 2,
      cabecalhos: {
        'x-sessao': sessao(escrita.ator ?? 2),
        origin: 'http://localhost:5173',
        'content-type': 'application/json',
        'x-chave-idempotencia': chave,
      },
      corpo: JSON.stringify(corpo),
      esperado,
    },
    plataforma,
  );
  const texto = await resposta.text();
  const json = JSON.parse(texto) as {
    dados?: { versao?: number } & Record<string, unknown>;
    erro?: { codigo?: string };
  };
  assert.equal(
    resposta.status,
    esperado,
    `${plataforma} ${funcao}: esperado ${esperado}, recebido ${resposta.status} (${json.erro?.codigo ?? 'sucesso'})`,
  );
  assert.equal(resposta.headers.get('set-cookie'), null, `${plataforma} alterou o cookie`);
  return {
    status: resposta.status,
    json,
    normalizado: normalizar(texto.replace(/"request_id":"[^"]*"/, '')),
  };
}

async function sequencia(chamar: ChamarCaso, plataforma: Plataforma, escrita: Escrita) {
  const chave = `paridade_l5_${funcao}_${plataforma}`;
  const corpo = escrita.corpo('a', plataforma);
  if (escrita.somenteRecusa) {
    const recusa = await pedir(chamar, plataforma, escrita, corpo, chave, escrita.somenteRecusa);
    return [`${recusa.status} ${recusa.normalizado}`];
  }
  const semVinculo = await pedir(
    chamar,
    plataforma,
    { ...escrita, ator: 2 },
    corpo,
    `${chave}_sem_vinculo`,
    403,
    paciente(2),
  );
  assert.equal(semVinculo.json.erro?.codigo, 'sem_permissao');
  const gravada = await pedir(chamar, plataforma, escrita, corpo, chave, 200);
  const versao = escrita.versao ?? ((dados) => dados.versao);
  assert.equal(versao(gravada.json.dados ?? {}), 1, `${plataforma} não criou a versão 1`);
  const passos = [semVinculo, gravada];
  if (escrita.versionada) {
    const repetida = await pedir(chamar, plataforma, escrita, corpo, chave, 200);
    assert.equal(repetida.normalizado, gravada.normalizado, `${plataforma} repetiu a gravação`);
    const conflito = await pedir(
      chamar,
      plataforma,
      escrita,
      escrita.corpo('b', plataforma),
      chave,
      409,
    );
    assert.equal(conflito.json.erro?.codigo, 'conflito_idempotencia');
    const vencida = await pedir(
      chamar,
      plataforma,
      escrita,
      escrita.corpo('c', plataforma),
      `${chave}_versao`,
      409,
    );
    assert.equal(vencida.json.erro?.codigo, 'conflito_versao');
    passos.push(repetida, conflito, vencida);
  } else {
    const repetida = await pedir(chamar, plataforma, escrita, corpo, chave, 200);
    const id = (gravada.json.dados as { diario_registro_id?: string } | undefined)
      ?.diario_registro_id;
    assert(id, `${plataforma} não devolveu o diario_registro_id`);
    assert.deepEqual(repetida.json.dados, gravada.json.dados, `${plataforma} repetiu a criação`);
    const conflitoCriacao = await pedir(
      chamar,
      plataforma,
      escrita,
      escrita.corpo('b', plataforma),
      chave,
      409,
    );
    assert.equal(conflitoCriacao.json.erro?.codigo, 'conflito_idempotencia');
    // Publicado só muda por retificação com justificativa (regra do banco).
    const retificar = (marca: string) => ({
      ...escrita.corpo(marca, plataforma),
      diario_registro_id: id,
      versao_esperada: 1,
      estado: 'retificado',
      justificativa: `Correção fictícia ${marca}`,
    });
    const revisao = retificar('a');
    const revisada = await pedir(chamar, plataforma, escrita, revisao, `${chave}_revisao`, 200);
    assert.equal(revisada.json.dados?.versao, 2, `${plataforma} não criou a versão 2`);
    const repetidaRevisao = await pedir(
      chamar,
      plataforma,
      escrita,
      revisao,
      `${chave}_revisao`,
      200,
    );
    assert.equal(
      repetidaRevisao.normalizado,
      revisada.normalizado,
      `${plataforma} repetiu a revisão`,
    );
    const outra = retificar('b');
    const conflito = await pedir(chamar, plataforma, escrita, outra, `${chave}_revisao`, 409);
    assert.equal(conflito.json.erro?.codigo, 'conflito_idempotencia');
    const vencida = await pedir(chamar, plataforma, escrita, outra, `${chave}_versao`, 409);
    assert.equal(vencida.json.erro?.codigo, 'conflito_versao');
    passos.push(repetida, conflitoCriacao, revisada, repetidaRevisao, conflito, vencida);
  }
  if (funcao === 'pendencias') {
    const pendencias = gravada.json.dados?.pendencias as
      | { tipo: string; chave_origem: string; estado: string }[]
      | undefined;
    const revisao = pendencias?.find(({ tipo }) => tipo === 'revisao_proxima');
    assert(revisao, `${plataforma} não devolveu a pendência de revisão`);
    const tratativa: Escrita = {
      ...escrita,
      metodo: 'POST',
      recurso: 'pendencias/tratativa',
      ator: 2,
    };
    const resolucao = {
      tipo: revisao.tipo,
      chave_origem: revisao.chave_origem,
      acao: 'resolvida',
      atribuido_usuario_id: null,
    };
    const recusa = await pedir(
      chamar,
      plataforma,
      tratativa,
      resolucao,
      `${chave}_outra_tratativa`,
      403,
      paciente(2),
    );
    assert.equal(recusa.json.erro?.codigo, 'sem_permissao');
    const resolvida = await pedir(
      chamar,
      plataforma,
      tratativa,
      resolucao,
      `${chave}_tratativa`,
      200,
    );
    assert(
      (resolvida.json.dados?.pendencias as typeof pendencias)?.some(
        ({ tipo, estado }) => tipo === revisao.tipo && estado === 'resolvida',
      ),
      `${plataforma} não resolveu a pendência de revisão`,
    );
    passos.push(recusa, resolvida);
  }
  return passos.map((p) => `${p.status} ${p.normalizado}`);
}

async function provar(chamar: ChamarCaso): Promise<number> {
  const escrita = escritas[funcao];
  assert(escrita, `Função sem prova de escrita: ${funcao}`);
  const novas = await sequencia(chamar, 'edge', escrita);
  const antigas = await sequencia(chamar, 'node', escrita);
  assert.deepEqual(novas, antigas, `${funcao}: Edge e Node divergiram na sequência de escrita`);
  return novas.length * 2;
}

export const lote: Lote = {
  funcao,
  modulo: `netlify/functions/${funcao}.ts`,
  casos: {},
  provas: Object.hasOwn(escritas, funcao) ? { [funcao]: provar } : {},
};
