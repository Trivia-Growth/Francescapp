import { nomeExibicao, rotuloExibicao } from './rotulo-exibicao.js';
import { ArrowRight, CalendarClock, CalendarCog, ChevronRight, FolderHeart } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  type MeuCaso,
  type MeusCasos,
  rotulosMotivoMeuCaso,
  secaoMotivoMeuCaso,
} from '../packages/contracts/src/meus-casos.js';
import { exigeNovoAcesso, mensagemFalha } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { hashFicha, identificarCaso, iniciais } from './ficha-paciente.js';
import { acoesMotivo } from './acoes-motivo.js';
import './estilos/meus-casos.css';

/** J4a (FR-102): "Meus casos" do Case Manager. Os casos sob a sua responsabilidade vêm primeiro,
 * na ordem da regra de atenção (a mesma da Central); os casos em que só atua ficam à parte.
 * O papel em cada caso vem do servidor: a tela só organiza. */

export type PropsMeusCasos = {
  ler: (sinal: AbortSignal) => Promise<MeusCasos>;
  acessoPerdido: (erro: unknown) => void;
  nivelTitulo?: 2 | 3;
  /** Case Manager: o painel aparece já no carregamento, mesmo sem casos. Os demais perfis só o
   *  veem quando o servidor devolve algum caso sob a sua responsabilidade. */
  sempreVisivel?: boolean;
  /** Avisa a casca do papel confirmado em cada caso (libera a Gestão do caso na Ficha). */
  aoConfirmar?: (dados: MeusCasos) => void;
  /** FR-125: ação de gestão sobre os casos geridos ("Dar acesso a alguém"). Só é desenhada
   *  com caso gerido confirmado; a alçada é conferida de novo no banco em cada envio. */
  acaoGestao?: (casos: readonly { id: string; nome: string }[]) => ReactNode;
};

type Leitura =
  | { estado: 'carregando' }
  | { estado: 'erro'; erro: unknown }
  | { estado: 'pronto'; dados: MeusCasos };

export const avisoRegraAtencao =
  'A coordenação define esta regra de acompanhamento. A avaliação clínica é feita pela equipe de saúde.';

const fusoOperacao = 'America/Sao_Paulo';
const hojeSaoPaulo = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: fusoOperacao }).format(new Date());

export function tempoDesde(desde: string | null, hoje = hojeSaoPaulo()): string {
  if (desde === null) return 'sem registro anterior';
  const dias = Math.round((Date.parse(hoje) - Date.parse(desde)) / 86_400_000);
  if (!Number.isFinite(dias) || dias < 0) return `desde ${dataCivil(desde)}`;
  if (dias === 0) return 'hoje';
  return dias === 1 ? 'há 1 dia' : `há ${dias} dias`;
}

function dataCivil(data: string): string {
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

const formatoTurno = new Intl.DateTimeFormat('pt-BR', {
  timeZone: fusoOperacao,
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const formatoHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: fusoOperacao,
  hour: '2-digit',
  minute: '2-digit',
});

const rotuloPapel: Record<MeuCaso['papel'], string> = {
  titular: 'Responsável',
  substituto: 'Substituição temporária',
  atuo: 'Atua no caso',
};

const rotuloRevisao = { em_dia: 'Em dia', proxima: 'Próxima', vencida: 'Vencida' } as const;

function Atencao({ caso, disponivel }: { caso: MeuCaso; disponivel: boolean }) {
  if (!disponivel || caso.motivos === undefined)
    return <small className="meus-casos-sem-dado">Regra de atenção indisponível</small>;
  if (!caso.motivos.length)
    return <span className="meus-casos-em-dia">Sem alertas de acompanhamento</span>;
  return (
    <ul
      className="meus-casos-motivos"
      aria-label={`Motivos de atenção de ${nomeExibicao(caso.paciente_nome)}`}
    >
      {caso.motivos.map(({ motivo, desde }) => (
        <li key={motivo}>
          <a
            href={hashFicha(caso.paciente_id, secaoMotivoMeuCaso[motivo])}
            data-paciente-id={caso.paciente_id}
            data-motivo={motivo}
          >
            <span>{rotulosMotivoMeuCaso[motivo]}</span>
            <small title={desde ? dataCivil(desde) : undefined}>{tempoDesde(desde)}</small>
            <span>{acoesMotivo[motivo]}</span>
            <span className="sr-only"> — abrir no caso de {nomeExibicao(caso.paciente_nome)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function Revisao({ caso, disponivel }: { caso: MeuCaso; disponivel: boolean }) {
  const gere = caso.papel !== 'atuo';
  if (!disponivel)
    return (
      <small className="meus-casos-sem-dado">Não foi possível consultar a próxima revisão</small>
    );
  const revisao = caso.proxima_revisao;
  return (
    <div className="meus-casos-revisao">
      {revisao ? (
        <span>
          <strong>{dataCivil(revisao.data)}</strong>
          <span className="meus-casos-chip" data-estado={revisao.estado}>
            {rotuloRevisao[revisao.estado]}
          </span>
        </span>
      ) : (
        <small className="meus-casos-sem-dado">Sem plano com objetivo</small>
      )}
      {gere ? (
        <a
          className="meus-casos-acao"
          href={hashFicha(caso.paciente_id, 'preferencias')}
          data-paciente-id={caso.paciente_id}
        >
          <CalendarCog size={15} aria-hidden="true" />
          {revisao ? 'Ajustar intervalo' : 'Combinar intervalo de revisão'}
          <span className="sr-only"> de {nomeExibicao(caso.paciente_nome)}</span>
        </a>
      ) : null}
    </div>
  );
}

function Agenda({ caso }: { caso: MeuCaso }) {
  if (caso.turno_aberto)
    return (
      <span className="meus-casos-agenda" data-estado="aberto">
        <strong>Turno em andamento</strong>
        <small>
          desde {formatoHora.format(new Date(caso.turno_aberto.aberto_em))}
          {caso.turno_aberto.profissional_nome
            ? ` · ${rotuloExibicao(caso.turno_aberto.profissional_nome)}`
            : ''}
        </small>
      </span>
    );
  if (caso.proximo_turno)
    return (
      <span className="meus-casos-agenda">
        <strong>{formatoTurno.format(new Date(caso.proximo_turno.inicio))}</strong>
        <small>
          Próximo turno
          {caso.proximo_turno.profissional_nome
            ? ` · ${rotuloExibicao(caso.proximo_turno.profissional_nome)}`
            : ''}
        </small>
      </span>
    );
  return <small className="meus-casos-sem-dado">Sem turno nos próximos 14 dias</small>;
}

function Linha({ caso, dados }: { caso: MeuCaso; dados: MeusCasos }) {
  const { nome, codigo } = identificarCaso(caso.paciente_nome);
  const [preferencia, ...restante] = nome.split(' · ');
  const completo = restante.join(' · ');
  return (
    <li className="meus-casos-linha" data-papel={caso.papel}>
      <a
        className="meus-casos-pessoa"
        href={hashFicha(caso.paciente_id, 'visao')}
        data-paciente-id={caso.paciente_id}
      >
        <span className="francescato-avatar" aria-hidden="true">
          {iniciais(completo && codigo ? `${completo} · ${codigo}` : caso.paciente_nome)}
        </span>
        <span>
          <span className="sr-only">Abrir ficha de </span>
          <strong>{completo ? preferencia : nome}</strong>
          {completo ? <small className="wrap-anywhere">{completo}</small> : null}
          {codigo ? <small>{codigo}</small> : null}
          <small>{rotuloPapel[caso.papel]}</small>
        </span>
        <ChevronRight className="meus-casos-seta" size={16} aria-hidden="true" />
      </a>
      <div className="meus-casos-celula" data-coluna="Atenção">
        <span className="meus-casos-rotulo">Atenção</span>
        <Atencao caso={caso} disponivel={dados.motivos_disponiveis} />
      </div>
      <div className="meus-casos-celula" data-coluna="Revisão do plano">
        <span className="meus-casos-rotulo">Revisão do plano</span>
        <Revisao caso={caso} disponivel={dados.revisao_disponivel} />
      </div>
      <div className="meus-casos-celula" data-coluna="Agenda">
        <span className="meus-casos-rotulo">Agenda</span>
        <Agenda caso={caso} />
      </div>
    </li>
  );
}

function Lista({
  casos,
  dados,
  rotulo,
}: {
  casos: readonly MeuCaso[];
  dados: MeusCasos;
  rotulo: string;
}) {
  return (
    <div
      className="meus-casos-tabela"
      data-atencao={casos.some((caso) => caso.motivos?.length) || undefined}
    >
      <div className="meus-casos-cabecalho" aria-hidden="true">
        <span>Caso</span>
        <span>Atenção</span>
        <span>Revisão do plano</span>
        <span>Agenda</span>
      </div>
      <ul aria-label={rotulo}>
        {casos.map((caso) => (
          <Linha key={caso.paciente_id} caso={caso} dados={dados} />
        ))}
      </ul>
    </div>
  );
}

export function PainelMeusCasos({
  ler,
  acessoPerdido,
  nivelTitulo = 2,
  sempreVisivel = false,
  aoConfirmar,
  acaoGestao,
}: PropsMeusCasos) {
  const [leitura, definirLeitura] = useState<Leitura>({ estado: 'carregando' });
  const [tentativa, definirTentativa] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);
  const vigente = useRef({ ler, acessoPerdido, aoConfirmar });
  vigente.current = { ler, acessoPerdido, aoConfirmar };

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tentativa` não é lida no corpo de propósito — é o GATILHO que "Tentar novamente" incrementa.
  useEffect(() => {
    const controle = new AbortController();
    definirLeitura({ estado: 'carregando' });
    vigente.current.ler(controle.signal).then(
      (dados) => {
        if (controle.signal.aborted) return;
        definirLeitura({ estado: 'pronto', dados });
        vigente.current.aoConfirmar?.(dados);
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        if (exigeNovoAcesso(erro)) vigente.current.acessoPerdido(erro);
        else definirLeitura({ estado: 'erro', erro });
      },
    );
    return () => controle.abort();
  }, [tentativa]);

  const repetir = useCallback(() => {
    titulo.current?.focus();
    definirTentativa((valor) => valor + 1);
  }, []);

  const dados = leitura.estado === 'pronto' ? leitura.dados : null;
  const responsaveis = dados?.casos.filter((caso) => caso.papel !== 'atuo') ?? [];
  const atuo = dados?.casos.filter((caso) => caso.papel === 'atuo') ?? [];
  // Sem função de Case Manager, o painel só aparece com casos confirmados: uma falha antes de
  // confirmar o papel não polui o Início de todo profissional (recarregar repete a leitura).
  if (!sempreVisivel && !responsaveis.length) return null;

  const Titulo = nivelTitulo === 2 ? 'h2' : 'h3';
  const regraCompleta =
    dados?.motivos_disponiveis && responsaveis.every((caso) => caso.motivos !== undefined);
  const prioritarios = responsaveis.filter((caso) => caso.motivos?.length);
  const demais = responsaveis.filter((caso) => !caso.motivos?.length);
  const emAtencao = prioritarios.length;
  const visiveis = emAtencao ? prioritarios : demais.slice(0, 3);
  const outros = emAtencao ? demais : demais.slice(visiveis.length);

  return (
    <section
      className="francescato-painel meus-casos"
      aria-labelledby="meus-casos-titulo"
      aria-busy={leitura.estado === 'carregando' || undefined}
    >
      <header className="francescato-painel-cabecalho">
        <Titulo id="meus-casos-titulo" tabIndex={-1} ref={titulo}>
          <FolderHeart size={22} aria-hidden="true" /> Meus casos
          {dados ? (
            <span className="meus-casos-contagem">
              {responsaveis.length}
              <span className="sr-only"> {responsaveis.length === 1 ? 'caso' : 'casos'}</span>
            </span>
          ) : null}
        </Titulo>
        <div className="meus-casos-navegar">
          {dados && acaoGestao && responsaveis.length ? (
            <div className="meus-casos-acoes">
              {acaoGestao(
                responsaveis.map((caso) => ({
                  id: caso.paciente_id,
                  nome: nomeExibicao(caso.paciente_nome),
                })),
              )}
            </div>
          ) : null}
          <a className="francescato-link" href="#carteira">
            Ver carteira <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
      </header>
      {leitura.estado === 'carregando' ? (
        <>
          <output className="sr-only">Carregando seus casos…</output>
          <div className="meus-casos-esqueleto" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </>
      ) : null}
      {leitura.estado === 'erro' ? (
        <div className="francescato-estado">
          <p role="alert">
            <strong>Não foi possível consultar os seus casos.</strong> {mensagemFalha(leitura.erro)}
          </p>
          <Botao peso="secundario" aoAtivar={repetir}>
            Tentar novamente
          </Botao>
        </div>
      ) : null}
      {dados ? (
        <>
          {!responsaveis.length ? (
            <p className="francescato-escopo">
              Nenhum caso sob sua responsabilidade agora. Os casos chegam quando a coordenação
              define você como responsável.
            </p>
          ) : !regraCompleta ? (
            <p className="francescato-escopo">
              A regra de atenção ainda não está disponível: a ordem não indica prioridade.
            </p>
          ) : emAtencao ? (
            <p className="meus-casos-resumo">
              {emAtencao === 1 ? '1 caso pede atenção' : `${emAtencao} casos pedem atenção`}
            </p>
          ) : null}
          {responsaveis.length ? (
            regraCompleta ? (
              <>
                <Lista
                  casos={visiveis}
                  dados={dados}
                  rotulo={emAtencao ? 'Casos que pedem atenção' : 'Casos sob sua responsabilidade'}
                />
                {outros.length ? (
                  <details className="seu-dia-carteira">
                    <summary>Outros casos sob sua responsabilidade ({outros.length})</summary>
                    <Lista
                      casos={outros}
                      dados={dados}
                      rotulo="Demais casos sob sua responsabilidade"
                    />
                  </details>
                ) : null}
              </>
            ) : (
              <Lista casos={responsaveis} dados={dados} rotulo="Casos sob sua responsabilidade" />
            )
          ) : null}
          {dados.motivos_disponiveis && emAtencao ? (
            <p className="francescato-escopo">{avisoRegraAtencao}</p>
          ) : null}
          {atuo.length ? (
            // FR-102: o caso de outro responsável não entra em "Meus casos"; segue na carteira.
            <p className="francescato-escopo meus-casos-atuo">
              <CalendarClock size={15} aria-hidden="true" />
              Você também atua em {atuo.length}{' '}
              {atuo.length === 1 ? 'caso de outro responsável' : 'casos de outros responsáveis'}.{' '}
              <a className="francescato-link" href="#carteira">
                Ver na carteira
              </a>
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
