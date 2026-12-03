import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { criarErroPublicoSemCampos, statusErroHttp } from '../../packages/contracts/src/erros.ts';
import { envelope, id } from '../../web/fixtures/comum.ts';
import { caminhoLista, caso, obterResposta } from './francescato-fixture.mjs';

export const rotaListaRica = '/api/pacientes/casos';
export const rotaDistribuicao = '/api/carteira/distribuicao-etapas';
export const termoForaDaPrimeiraPagina = 'Angela Ficcional de Prova 20';

const normalizar = (texto) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
const sucesso = (dados) => ({ status: 200, corpo: envelope(dados) });
const erro = (codigo) => ({
  status: statusErroHttp[codigo],
  corpo: criarErroPublicoSemCampos(codigo, id(99, 1)),
});

function lerPessoas(cenario, pendencia) {
  const url = new URL(caminhoLista, 'http://127.0.0.1');
  if (pendencia) url.searchParams.set('filtro_pendencia', pendencia);
  const primeira = obterResposta(url, 'GET', cenario).corpo.dados;
  if (!primeira.proximo_cursor) return primeira.itens;
  url.searchParams.set('cursor', primeira.proximo_cursor);
  return [...primeira.itens, ...obterResposta(url, 'GET', cenario).corpo.dados.itens];
}

export async function lerConsultaRica(pedido) {
  if (pedido.headers['content-type']?.split(';')[0] !== 'application/json') return undefined;
  const partes = [];
  let bytes = 0;
  try {
    for await (const parte of pedido) {
      bytes += parte.length;
      if (bytes > 8192) return undefined;
      partes.push(parte);
    }
    return JSON.parse(Buffer.concat(partes).toString('utf8'));
  } catch {
    return undefined;
  }
}

export async function criarFixtureRica({ somenteLista = false } = {}) {
  // Usa os esquemas do checkout que produziu o build. A demonstração compatível
  // não precisa importar contratos que ainda não chegaram ao seu SHA.
  const fonte = (arquivo) => pathToFileURL(resolve('packages/contracts/src', arquivo)).href;
  const {
    caminhoListaCasos,
    consultaListaCasosSchema,
    itemListaCasosSchema,
    paginaListaCasosSchema,
  } = await import(fonte('lista-casos.ts'));
  const contratoEtapas = somenteLista ? undefined : await import(fonte('etapas-caso.ts'));
  if (
    caminhoListaCasos !== rotaListaRica ||
    (contratoEtapas && contratoEtapas.caminhosEtapasCaso.distribuicao !== rotaDistribuicao)
  )
    throw new Error('Os caminhos do contrato oficial de Casos mudaram.');

  const posicoes = new Map(
    lerPessoas({ perfil: 'administrador' }).map((pessoa, indice) => [pessoa.id, indice]),
  );
  const etapas =
    contratoEtapas?.etapaCasoSchema.options ??
    itemListaCasosSchema.shape.etapa.unwrap().unwrap().options;

  function enriquecer(pessoa, administrador, catalogoCompleto, acaoIndisponivel) {
    const indice = posicoes.get(pessoa.id);
    const etapa = indice === 1 ? null : etapas[indice % etapas.length];
    return {
      ...pessoa,
      codigo: `CASO-${String(indice + 1).padStart(4, '0')}`,
      // Uma linha tem valores, uma tem null e uma não tem as fontes. As três
      // coexistem na página para o navegador exercer essas diferenças.
      ...(indice === 2 ? {} : { etapa }),
      ...(indice === 0
        ? {
            proxima_acao: { tipo: 'tarefa', data: '2026-12-09' },
            ultimo_contato: { tipo: 'diario', em: '2026-12-02T10:00:00-03:00' },
            prazo: '2026-12-10',
          }
        : indice === 1
          ? { proxima_acao: null, ultimo_contato: null, prazo: null }
          : {}),
      ...(acaoIndisponivel && indice === 3
        ? { proxima_acao: null, proxima_acao_estado: 'indisponivel' }
        : {}),
      ...(administrador && pessoa.responsavel_usuario_id === id(12, 1)
        ? { responsavel_nome: 'Ana Ficticia · Profissional' }
        : administrador && (pessoa.responsavel_usuario_id === null || catalogoCompleto)
          ? { responsavel_nome: null }
          : {}),
    };
  }

  function listar(cenario, corpo) {
    const entrada = consultaListaCasosSchema.safeParse(corpo);
    if (!entrada.success) return erro('entrada_invalida');
    const { limite, cursor, busca, filtros = {} } = entrada.data;
    const administrador = cenario.perfil === 'administrador';
    if (!administrador && (filtros.situacao || filtros.responsavel)) return erro('sem_permissao');
    const pessoas = lerPessoas(cenario, filtros.pendencia);
    const termo = busca ? normalizar(busca) : undefined;
    const filtrados = pessoas
      .map((pessoa) =>
        enriquecer(pessoa, administrador, cenario.catalogoCompleto, cenario.acaoIndisponivel),
      )
      .filter((pessoa) => {
        const revisao = pessoa.id === caso.id ? 'vencida' : 'sem_data';
        return (
          (!filtros.revisao || filtros.revisao === revisao) &&
          (!filtros.situacao || filtros.situacao === (pessoa.situacao ?? 'a_completar')) &&
          (!filtros.motivo || filtros.motivo === pessoa.sinal?.estado) &&
          (!filtros.responsavel ||
            filtros.responsavel === (pessoa.responsavel_usuario_id ?? 'nenhum')) &&
          (!termo ||
            [pessoa.nome, pessoa.nome_preferencia, pessoa.codigo, pessoa.responsavel_nome].some(
              (texto) => texto && normalizar(texto).includes(termo),
            ))
        );
      });
    const chave = createHash('sha256')
      .update(JSON.stringify({ perfil: cenario.perfil, busca, filtros }))
      .digest('hex')
      .slice(0, 12);
    const gerarCursor = (posicao) => `casos-fixture/${chave}/${posicao}`;
    const inicio = cursor ? Number(cursor.split('/').at(-1)) : 0;
    if (
      cursor &&
      (!Number.isSafeInteger(inicio) ||
        inicio < 1 ||
        inicio >= filtrados.length ||
        cursor !== gerarCursor(inicio))
    )
      return erro('entrada_invalida');
    const fim = inicio + limite;
    return sucesso(
      paginaListaCasosSchema.parse({
        itens: filtrados.slice(inicio, fim),
        proximo_cursor: fim < filtrados.length ? gerarCursor(fim) : null,
      }),
    );
  }

  function distribuir(cenario) {
    const pessoas = lerPessoas(cenario).map((pessoa) => enriquecer(pessoa, true));
    return sucesso(
      contratoEtapas.distribuicaoEtapasCasoSchema.parse({
        total: pessoas.length,
        sem_etapa: pessoas.filter(({ etapa }) => !etapa).length,
        etapas: etapas.map((etapa) => ({
          etapa,
          quantidade: pessoas.filter((pessoa) => pessoa.etapa === etapa).length,
        })),
      }),
    );
  }

  const metodos = new Map([
    [rotaListaRica, 'POST'],
    [rotaDistribuicao, 'GET'],
  ]);
  return {
    atende: (caminho) => metodos.has(caminho),
    responder(url, metodo, cenario, corpo) {
      if (metodos.get(url.pathname) !== metodo) return erro('nao_encontrado');
      if (cenario.sessaoRevogada) return erro('nao_autenticado');
      if (cenario.perfil === 'familia') return erro('sem_permissao');
      if (url.search) return erro('entrada_invalida');
      if (url.pathname === rotaListaRica) {
        const falha = cenario.falharListaRica;
        if (falha) {
          cenario.falharListaRica = undefined;
          return erro(falha);
        }
        return listar(cenario, corpo);
      }
      if (cenario.perfil !== 'administrador') return erro('sem_permissao');
      if (somenteLista) return erro('nao_encontrado');
      const falha = cenario.falharDistribuicao;
      if (falha) {
        cenario.falharDistribuicao = false;
        return erro(falha === true ? 'servico_indisponivel' : falha);
      }
      return distribuir(cenario);
    },
  };
}
