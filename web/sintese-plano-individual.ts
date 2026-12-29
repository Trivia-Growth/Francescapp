import type { CampoExtraCatalogo } from '../packages/contracts/src/plano-cuidado.js';
import { campoInformado, indicadorDoPlano } from './panorama-plano.js';
import type { ObjetivoAtual } from './plano-cuidado.js';
import { planoIndividual } from './planos-individuais.js';
import type { FontesVisaoCaso } from './visao-caso.js';

export class CoberturaIncompleta extends Error {}

const dataCivil = (iso: string) => iso.split('-').reverse().join('/');
const informado = (valor?: string) => campoInformado(valor ?? '') || 'Não informado';

function campoAtivo(catalogo: readonly CampoExtraCatalogo[], nome: string) {
  const campos = catalogo.filter((campo) => campo.ativo && campo.nome === nome);
  return ({ camposExtras }: ObjetivoAtual['objetivo']) => {
    if (campos.length > 1) return 'Conferir no plano';
    const campo = campos[0];
    return campo ? informado(camposExtras?.[campo.campo_id]) : 'Não informado';
  };
}

export async function sintesePlanoIndividual(
  plano: 'PTI' | 'PFI',
  pacienteId: string,
  fonte: NonNullable<FontesVisaoCaso['objetivos']>,
  sinal: AbortSignal,
) {
  if (!fonte.consultarCatalogo) throw new Error('Catálogo indisponível');
  const catalogo = await fonte.consultarCatalogo();
  const intervencao = campoAtivo(catalogo, 'Qual intervenção foi combinada?');
  const frequencia = campoAtivo(catalogo, 'Com que frequência?');
  const cursores = new Set<string>();
  const objetivos = new Set<string>();
  const selecionados: ObjetivoAtual[] = [];
  let semPlano = 0;
  let cursor: string | undefined;
  do {
    sinal.throwIfAborted();
    const pagina = await fonte.consultarObjetivos(pacienteId, cursor, sinal);
    sinal.throwIfAborted();
    for (const item of pagina.itens) {
      if (objetivos.has(item.objetivo_id)) throw new CoberturaIncompleta();
      objetivos.add(item.objetivo_id);
      const classificacao = planoIndividual(item.objetivo, catalogo);
      if (classificacao === plano) selecionados.push(item);
      if (!classificacao) semPlano++;
    }
    cursor = pagina.proximo_cursor ?? undefined;
    if (cursor) {
      if (cursores.has(cursor) || cursores.size >= 99) throw new CoberturaIncompleta();
      cursores.add(cursor);
    }
  } while (cursor);
  selecionados.sort(
    (a, b) =>
      a.objetivo.dataRevisao.localeCompare(b.objetivo.dataRevisao) ||
      a.objetivo_id.localeCompare(b.objetivo_id),
  );
  const secoes = selecionados.map(
    ({ objetivo: o, versao, registro_id, aprovacoes, objetivo_id }, indice) => {
      const carimbos = registro_id
        ? aprovacoes?.filter((a) => a.registro_id === registro_id)
        : undefined;
      const aprovacao = carimbos?.length ? 'Aprovação registrada' : 'Sem aprovação informada';
      const { indicador, observado } = indicadorDoPlano(o.observacaoProgresso);
      return {
        // Identificadores só para detectar substituição de registros na reconferência.
        referencia: [objetivo_id, registro_id, carimbos?.map((a) => a.aprovado_em)],
        titulo: `${indice + 1}. ${informado(o.descricao)}`,
        linhas: [
          `Versão ${versao} · ${o.estado} · ${aprovacao} nesta versão`,
          `Área · ${informado(o.area)}`,
          `Responsável · ${informado(o.responsavel)}`,
          `Intervenção · ${intervencao(o)}`,
          `Frequência · ${frequencia(o)}`,
          `Ponto de partida · ${informado(o.situacaoInicial)}`,
          `Resultado esperado · ${informado(o.medida?.resultadoEsperado)}`,
          `Indicador de progresso · ${informado(indicador)}`,
          ...(observado ? [`Última medida informada na origem · ${informado(observado)}`] : []),
          `Prazo do resultado · ${o.medida?.prazo ? dataCivil(o.medida.prazo) : 'Não informado'}`,
          `Revisão do objetivo · ${dataCivil(o.dataRevisao)}`,
        ],
      };
    },
  );
  const cobertura = `Plano de cuidado · Todas as páginas consultadas. Objetivos do ${plano} na versão vigente: ${secoes.length}. Sem classificação no plano de cuidado: ${semPlano}. A aprovação se refere à versão de cada objetivo.`;
  return { secoes, cobertura };
}
