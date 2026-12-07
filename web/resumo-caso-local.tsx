import type { Objetivo } from '../packages/contracts/src/plano-cuidado';
import type { RelatoTextual } from '../packages/contracts/src/relato-textual';
import type { EncaminhamentoLocal } from './encaminhamentos-local';
import type { OrientacaoLocal } from './orientacoes-local';
import { paraVisivel } from './componentes/ui/data-civil.js';

/** Data ISO da prévia como dd/mm/aaaa; o que não for data civil fica como está. */
const dataVisivel = (iso: string) => paraVisivel(iso) || iso;

type RespostaLocal = {
  estado: string;
  valor: string;
  fonte: string;
  data: string;
  secao?: string;
  campo?: string;
};
type AnamneseLocal = RespostaLocal | RespostaLocal[];
type TarefaLocal = {
  descricao: string;
  responsavel: string;
  prazo: string;
  prioridade: string;
  estado: string;
  acaoOuJustificativa: string;
};

export type DadosResumoCasoLocal = {
  paciente?: {
    name: string;
    birthDate?: string | null;
    phone?: string | null;
    email?: string | null;
    situacao?: 'entrada' | 'ativo' | 'pausado' | 'encerrado' | 'transferido';
    historicoSituacao?: readonly {
      situacao: 'entrada' | 'ativo' | 'pausado' | 'encerrado' | 'transferido';
      data: string;
      motivo: string;
    }[];
  };
  anamnese: AnamneseLocal | null;
  tarefas: readonly TarefaLocal[];
  objetivos: readonly Objetivo[];
  relatos: readonly RelatoTextual[];
  encaminhamentos?: readonly EncaminhamentoLocal[];
  orientacoes?: readonly OrientacaoLocal[];
  pessoasReferencia?: readonly { nome: string; relacao: string; contato: string }[];
};

/** Apresenta somente dados já carregados pela prévia fictícia; não autoriza acesso. */
export function ResumoCasoLocal({ dados }: { dados: DadosResumoCasoLocal }) {
  const secoes: { titulo: string; linhas: string[] }[] = [];
  const secao = (titulo: string, linhas: string[]) => secoes.push({ titulo, linhas });
  if (dados.paciente) {
    const paciente = dados.paciente;
    secao('Pessoa acompanhada', [
      `Nome: ${paciente.name}`,
      ...(paciente.birthDate ? [`Nascimento: ${dataVisivel(paciente.birthDate)}`] : []),
      ...(paciente.phone ? [`Telefone: ${paciente.phone}`] : []),
      ...(paciente.email ? [`E-mail: ${paciente.email}`] : []),
    ]);
  }
  if (dados.paciente) {
    secao('Situação do acompanhamento', [
      `Situação atual: ${dados.paciente.situacao ?? 'não informada'}`,
      ...(dados.paciente.historicoSituacao?.length
        ? dados.paciente.historicoSituacao.map(
            (item) => `${dataVisivel(item.data)} · ${item.situacao} · Motivo: ${item.motivo}`,
          )
        : ['Nenhuma alteração de situação registrada nesta prévia.']),
    ]);
  } else {
    secao('Situação do acompanhamento', ['Situação não carregada nesta prévia.']);
  }
  secao(
    'Pessoas de referência',
    dados.pessoasReferencia?.length
      ? dados.pessoasReferencia.map(
          (pessoa) =>
            `${pessoa.nome} · ${pessoa.relacao}${pessoa.contato ? ` · Contato: ${pessoa.contato}` : ''}`,
        )
      : [
          dados.pessoasReferencia
            ? 'Nenhuma pessoa de referência registrada nesta prévia.'
            : 'Pessoas de referência não carregadas nesta prévia.',
        ],
  );
  const anamnese = dados.anamnese;
  const respostas = anamnese ? (Array.isArray(anamnese) ? anamnese : [anamnese]) : [];
  secao(
    'Anamnese',
    respostas.length
      ? respostas.map(
          (item) =>
            `${item.secao ? `${item.secao} · ${item.campo} · ` : ''}Estado: ${item.estado}${item.estado === 'informado' && item.valor ? ` · ${item.valor}` : ''}${item.estado !== 'pendente' ? ` · Fonte: ${item.fonte} · Data: ${dataVisivel(item.data)}` : ''}`,
        )
      : ['Informação insuficiente: anamnese pendente nesta prévia.'],
  );
  const pendentes = dados.tarefas.filter(
    (tarefa) => tarefa.estado === 'pendente' || tarefa.estado === 'em_andamento',
  );
  secao(
    'Tarefas em aberto',
    pendentes.length
      ? pendentes.map(
          (tarefa) =>
            `${tarefa.descricao} · ${tarefa.responsavel} · Prazo: ${dataVisivel(tarefa.prazo)} · ${tarefa.estado}`,
        )
      : ['Nenhuma tarefa em aberto registrada nesta prévia.'],
  );
  const ativos = dados.objetivos.filter(
    (objetivo) => objetivo.estado !== 'atingido' && objetivo.estado !== 'encerrado',
  );
  secao(
    'Objetivos',
    ativos.length
      ? ativos.map(
          (objetivo) =>
            `${objetivo.descricao} · ${objetivo.estado} · Revisão: ${dataVisivel(objetivo.dataRevisao)}`,
        )
      : ['Nenhum objetivo não encerrado registrado nesta prévia.'],
  );
  secao(
    'Encaminhamentos',
    dados.encaminhamentos?.length
      ? dados.encaminhamentos.map(
          (item) => `${item.destino} · ${item.motivo} · ${item.responsavel} · ${item.estado}`,
        )
      : [
          dados.encaminhamentos
            ? 'Nenhum encaminhamento registrado nesta prévia.'
            : 'Encaminhamentos não carregados nesta prévia.',
        ],
  );
  secao(
    'Orientações',
    dados.orientacoes?.length
      ? dados.orientacoes.map(
          (item) =>
            `${item.texto} · ${item.autor} · ${dataVisivel(item.data)} · Destinatários: ${item.destinatarios}${item.validade ? ` · Validade: ${dataVisivel(item.validade)}` : ''}${item.anterior ? ' · Anterior' : ''}`,
        )
      : [
          dados.orientacoes
            ? 'Nenhuma orientação registrada nesta prévia.'
            : 'Orientações não carregadas nesta prévia.',
        ],
  );
  const relatos = [...dados.relatos].sort((a, b) =>
    b.dataAcontecimento.localeCompare(a.dataAcontecimento),
  );
  secao(
    'Relatos por data do acontecimento',
    relatos.length
      ? relatos.map((relato) => `${dataVisivel(relato.dataAcontecimento)} · ${relato.descricao}`)
      : ['Nenhum relato registrado nesta prévia.'],
  );

  return (
    <div className="grid min-w-0 gap-sistema-4 min-[900px]:grid-cols-2">
      {secoes.map(({ titulo, linhas }) => (
        <section
          key={titulo}
          className="grid min-w-0 content-start gap-sistema-2 rounded-superficie border border-sistema-divisor bg-sistema-superficie p-sistema-4"
        >
          <h3 className="m-0 font-sans text-item">{titulo}</h3>
          <ul className="m-0 grid gap-sistema-1 pl-sistema-5 text-corpo wrap-anywhere">
            {linhas.map((linha, indice) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: itens de leitura sem identificador.
              <li key={indice}>{linha}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
