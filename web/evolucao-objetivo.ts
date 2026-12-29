import {
  type RegistroDiario,
  type SalvarRegistroDiario,
  salvarRegistroDiarioSchema,
} from '../packages/contracts/src/diario.js';
import { uuidSchema } from '../packages/contracts/src/comum.js';

// O Diário não tem coluna de objetivo. A referência fica no conteúdo cifrado, junto
// da descrição humana. O título pode mudar e dois objetivos podem ter o mesmo nome.
const separador = ' · Objetivo do plano: ';
function referencia(texto?: string) {
  if (!texto) return;
  const posicao = texto.lastIndexOf(separador);
  if (posicao <= 0) return;
  const id = uuidSchema.safeParse(texto.slice(posicao + separador.length));
  if (id.success) return { id: id.data, titulo: texto.slice(0, posicao) };
}

export function tituloObjetivoDiario(texto?: string) {
  return referencia(texto)?.titulo ?? texto;
}

export type ObservacaoObjetivo = {
  valor: string;
  medida: string;
  detalhes: string;
  data: string;
  area: string;
};

export function montarEvolucaoObjetivo(
  objetivoId: string,
  descricao: string,
  observacao: ObservacaoObjetivo,
): SalvarRegistroDiario {
  const sufixo = separador + uuidSchema.parse(objetivoId);
  const titulo = descricao.trim();
  const limite = 200 - sufixo.length;
  const resumo =
    titulo.length <= limite
      ? titulo
      : `${titulo.slice(0, limite - 1).replace(/[\uD800-\uDBFF]$/u, '')}…`;
  return salvarRegistroDiarioSchema.parse({
    versao_esperada: 0,
    tipo: 'evolucao_profissional',
    estado: 'publicado',
    audiencia: 'equipe',
    atencao: false,
    retorno_solicitado: false,
    origem_conteudo: 'texto',
    conteudo: {
      data: observacao.data,
      area: observacao.area,
      atividade: observacao.detalhes,
      objetivoRelacionado: resumo + sufixo,
      progresso: `Valor observado: ${observacao.valor.trim()}\nMedida: ${observacao.medida.trim()}`,
    },
  });
}

export function ultimasEvolucoes(registros: readonly RegistroDiario[]) {
  const porObjetivo = new Map<string, ObservacaoObjetivo & { instante: string }>();
  for (const registro of registros) {
    if (
      registro.tipo !== 'evolucao_profissional' ||
      registro.audiencia !== 'equipe' ||
      registro.estado === 'rascunho' ||
      !('area' in registro.conteudo)
    )
      continue;
    const conteudo = registro.conteudo;
    const vinculo = referencia(conteudo.objetivoRelacionado);
    const campos = /^Valor observado: ([^\r\n]+)\nMedida: ([^\r\n]+)$/u.exec(
      conteudo.progresso ?? '',
    );
    if (!vinculo || !campos?.[1] || !campos[2] || !conteudo.atividade) continue;
    const anterior = porObjetivo.get(vinculo.id);
    if (
      anterior &&
      (anterior.data > conteudo.data ||
        (anterior.data === conteudo.data &&
          Date.parse(anterior.instante) >= Date.parse(registro.criado_em)))
    )
      continue;
    porObjetivo.set(vinculo.id, {
      valor: campos[1],
      medida: campos[2],
      detalhes: conteudo.atividade,
      data: conteudo.data,
      area: conteudo.area,
      instante: registro.criado_em,
    });
  }
  return porObjetivo;
}
