import { paraVisivel } from './componentes/ui/data-civil.js';

/** Data ISO da prévia como dd/mm/aaaa; o que não for data civil fica como está. */
const dataVisivel = (iso: string) => paraVisivel(iso) || iso;

export type DadosLinhaTempoLocal = {
  evolucoes?: readonly {
    data: string;
    texto: string;
    autor: string;
    area: string;
    estado: 'rascunho' | 'publicada';
  }[];
  relatos: readonly { dataAcontecimento: string; descricao: string }[];
  tarefas: readonly { prazo: string; descricao: string; estado: string }[];
  compromissos: readonly { data: string; hora: string; descricao: string; estado: string }[];
};

/** Exibe somente datas fornecidas pela prévia; prazo não representa data de realização. */
export function LinhaTempoLocal({ dados }: { dados: DadosLinhaTempoLocal }) {
  const eventos = [
    ...(dados.evolucoes ?? []).map((item) => ({
      data: item.data,
      texto: `Evolução · Data: ${dataVisivel(item.data)} · ${item.texto} · ${item.autor} · ${item.area} · ${item.estado}`,
    })),
    ...dados.relatos.map((item) => ({
      data: item.dataAcontecimento,
      texto: `Relato · Data do acontecimento: ${dataVisivel(item.dataAcontecimento)} · ${item.descricao}`,
    })),
    ...dados.tarefas.map((item) => ({
      data: item.prazo,
      texto: `Tarefa · Prazo: ${dataVisivel(item.prazo)} · ${item.descricao} · ${item.estado}`,
    })),
    ...dados.compromissos.map((item) => ({
      data: item.data,
      texto: `Compromisso · Data: ${dataVisivel(item.data)}${item.hora ? ` às ${item.hora}` : ''} · ${item.descricao} · ${item.estado}`,
    })),
  ];
  eventos.sort((a, b) => b.data.localeCompare(a.data));
  if (!eventos.length)
    return <p className="m-0 text-corpo">Nenhum evento registrado nesta prévia.</p>;

  return (
    <ol className="m-0 grid gap-sistema-2 pl-sistema-5 text-corpo wrap-anywhere">
      {eventos.map((evento, indice) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: itens de leitura sem identificador.
        <li key={indice}>{evento.texto}</li>
      ))}
    </ol>
  );
}
