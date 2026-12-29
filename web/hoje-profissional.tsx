import { nomeExibicao } from './rotulo-exibicao.js';
import { DicaContextual } from './componentes/ui/dica-contextual.js';
import { ArrowRight, CalendarDays, Clock3, Folder, NotebookPen } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type {
  FiltrosAgendaOperacao,
  ItemAgendaOperacao,
} from '../packages/contracts/src/agenda-operacao.js';
import { exigeNovoAcesso, mensagemFalha, semPermissao } from './api.js';
import { rotaSeletor } from './atalhos-caso.js';
import { Botao } from './componentes/ui/botao.js';
import { EsperaComForma } from './componentes/ui/espera-com-forma.js';
import { PainelAgendaEditorial } from './home-profissional.js';
import './hoje-profissional.css';

const timeZone = 'America/Sao_Paulo';
const diaCivil = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone });
const dataPorExtenso = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeZone });
const horario = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone });
const diaCurto = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', timeZone });

function periodoDaAgenda(agora: Date, usuarioId: string): FiltrosAgendaOperacao {
  const hoje = diaCivil.format(agora);
  const fim = new Date(`${hoje}T00:00:00.000Z`);
  fim.setUTCDate(fim.getUTCDate() + 7);
  return {
    inicio: new Date(`${hoje}T00:00:00-03:00`).toISOString(),
    fim: new Date(`${fim.toISOString().slice(0, 10)}T00:00:00-03:00`).toISOString(),
    profissional_id: usuarioId,
  };
}

type Turnos = { itens: ItemAgendaOperacao[] } | { erro: unknown };

// J5 fornece a projeção autorizada. O título da linha deve ser o tipo do compromisso.
type CompromissoDoCaso = { id: string; tipo: string; inicio: string };
export type AberturaRegistro = { pacienteId?: string };
export type EncerrarTurnoDoHoje = { turnoParaEncerrar: string };

export type PropsHojeProfissional = {
  usuarioId: string;
  nome?: string;
  lerAgenda(filtros: FiltrosAgendaOperacao, sinal: AbortSignal): Promise<ItemAgendaOperacao[]>;
  aoTurno(item: ItemAgendaOperacao, acao?: 'encerrar'): Promise<void>;
  acessoPerdido(erro: unknown): void;
  registro(controle: {
    abertura: AberturaRegistro | null;
    aoAbrir(): void;
    aoAbrirNoTurno?: () => void;
    aoFechar(): void;
    aoRecusarCaso(): void;
  }): ReactNode;
  compromissos?: readonly CompromissoDoCaso[];
  meusCasos?: ReactNode;
  /** Tarefas atribuídas a esta conta (06/12/2026). */
  minhasTarefas?: ReactNode;
  lembretesDeRevisao?: ReactNode;
};

function HorarioDoTurno({ item }: { item: ItemAgendaOperacao }) {
  const inicio = new Date(item.inicio);
  const fim = item.fim ? new Date(item.fim) : null;
  return (
    <time dateTime={item.inicio}>
      {fim && diaCivil.format(inicio) === diaCivil.format(fim)
        ? horario.formatRange(inicio, fim)
        : fim
          ? `${horario.format(inicio)} até ${diaCurto.format(fim)}, ${horario.format(fim)}`
          : `Desde ${diaCurto.format(inicio)}, ${horario.format(inicio)}`}
    </time>
  );
}

export function HojeProfissional({
  usuarioId,
  nome,
  lerAgenda,
  aoTurno,
  acessoPerdido,
  registro,
  compromissos,
  meusCasos,
  minhasTarefas,
  lembretesDeRevisao,
}: PropsHojeProfissional) {
  const [agora, definirAgora] = useState(() => new Date());
  const [turnos, definirTurnos] = useState<Turnos>();
  const [abrindo, definirAbrindo] = useState(false);
  const [falhaTurno, definirFalhaTurno] = useState('');
  const [aberturaRegistro, definirAberturaRegistro] = useState<AberturaRegistro | null>(null);
  const atualizarTurnos = useCallback(() => {
    definirTurnos(undefined);
    definirAgora(new Date());
  }, []);

  useEffect(() => {
    const controle = new AbortController();
    void lerAgenda(periodoDaAgenda(agora, usuarioId), controle.signal).then(
      (itens) => {
        if (!controle.signal.aborted) definirTurnos({ itens });
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        if (exigeNovoAcesso(erro)) acessoPerdido(erro);
        else definirTurnos({ erro });
      },
    );
    return () => controle.abort();
  }, [acessoPerdido, agora, lerAgenda, usuarioId]);

  useEffect(() => {
    // A casca remonta a Home ao voltar à aba. Também renova a escala na virada do dia
    // para quem permanece com o app em primeiro plano.
    const dia = diaCivil.format(agora);
    const proximaMeiaNoite = new Date(`${dia}T00:00:00Z`);
    proximaMeiaNoite.setUTCDate(proximaMeiaNoite.getUTCDate() + 1);
    const limite = Date.parse(`${proximaMeiaNoite.toISOString().slice(0, 10)}T00:00:00-03:00`);
    const timer = setTimeout(atualizarTurnos, Math.max(1, limite - Date.now()));
    return () => clearTimeout(timer);
  }, [agora, atualizarTurnos]);

  const itens = turnos && 'itens' in turnos ? turnos.itens : [];
  const hoje = diaCivil.format(agora);
  const previstos = itens.filter(
    (item) =>
      item.tipo === 'previsto' && item.fim !== null && Date.parse(item.fim) > agora.getTime(),
  );
  const emAndamento = itens.find((item) => item.tipo === 'aberto');
  const principal =
    emAndamento ?? previstos.find((item) => diaCivil.format(new Date(item.inicio)) <= hoje);
  const abrirRegistroNoTurno = emAndamento
    ? () => definirAberturaRegistro({ pacienteId: emAndamento.paciente_id })
    : undefined;
  const proximos = previstos.filter(
    (item) =>
      item.id !== principal?.id &&
      !(
        emAndamento?.paciente_id === item.paciente_id && Date.parse(item.inicio) <= agora.getTime()
      ),
  );

  async function abrirTurno(item: ItemAgendaOperacao, acao?: 'encerrar') {
    definirFalhaTurno('');
    definirAbrindo(true);
    try {
      await aoTurno(item, acao);
    } catch (erro) {
      const perdeuAcesso = exigeNovoAcesso(erro) && !semPermissao(erro);
      if (perdeuAcesso) acessoPerdido(erro);
      else definirFalhaTurno(mensagemFalha(erro));
      if (semPermissao(erro)) atualizarTurnos();
      definirAbrindo(false);
    }
  }

  return (
    <section className="francescato-tela hoje-profissional" aria-labelledby="home-saudacao">
      <header className="francescato-hero seu-dia-saudacao">
        <div>
          <h2 id="home-saudacao" tabIndex={-1}>
            {nome ? (
              <>
                Olá, <span>{nome}!</span>
              </>
            ) : (
              'Hoje'
            )}
          </h2>
          <p className="hoje-profissional-data">{dataPorExtenso.format(agora)}</p>
        </div>
      </header>
      <div className="hoje-profissional-paineis">
        <section
          className="francescato-painel hoje-profissional-destaque"
          aria-labelledby="hoje-turno"
        >
          <header className="francescato-painel-cabecalho">
            <h3 id="hoje-turno">
              <Clock3 size={22} aria-hidden /> Meu turno
            </h3>
          </header>
          {turnos === undefined ? (
            <EsperaComForma forma="linhas" rotulo="Consultando seu turno…" quantidade={1} />
          ) : null}
          {turnos && 'erro' in turnos ? (
            <div>
              <p role="alert">{mensagemFalha(turnos.erro)}</p>
              <Botao peso="secundario" aoAtivar={atualizarTurnos}>
                Tentar novamente
              </Botao>
            </div>
          ) : null}
          {turnos && 'itens' in turnos && !principal ? (
            <p>Nenhum turno previsto para hoje.</p>
          ) : null}
          {!principal ? (
            <a
              href={rotaSeletor('meu-turno')}
              className="inline-flex min-h-11 items-center underline"
            >
              Escolher caso para abrir plantão
            </a>
          ) : null}
          {principal ? (
            <div className="hoje-profissional-turno-principal">
              <div>
                <strong>{nomeExibicao(principal.paciente_nome)}</strong>
                <p>
                  <HorarioDoTurno item={principal} />
                </p>
                {principal.passagem_pendente ? (
                  <p>Passagem anterior com ciência pendente.</p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-sistema-2">
                <Botao
                  peso="principal"
                  disabled={abrindo}
                  aoAtivar={() => void abrirTurno(principal)}
                >
                  {abrindo
                    ? 'Confirmando acesso…'
                    : principal.tipo === 'aberto'
                      ? 'Retomar turno'
                      : 'Abrir turno'}
                </Botao>
                {principal.tipo === 'aberto' ? (
                  <>
                    <span className="inline-flex items-center">
                      <Botao disabled={abrindo} aoAtivar={abrirRegistroNoTurno}>
                        Registrar neste turno
                      </Botao>
                      <DicaContextual dica="registroTurno" rotulo="Registrar neste turno" />
                    </span>
                    <Botao
                      disabled={abrindo}
                      aoAtivar={() => void abrirTurno(principal, 'encerrar')}
                    >
                      Encerrar turno
                    </Botao>
                  </>
                ) : null}
              </div>
            </div>
          ) : null}
          {falhaTurno ? <p role="alert">{falhaTurno}</p> : null}
        </section>
        <section
          className="francescato-painel hoje-profissional-registro"
          aria-labelledby="hoje-registro"
        >
          <header className="francescato-painel-cabecalho">
            <h3 id="hoje-registro">
              <NotebookPen size={22} aria-hidden /> Registrar atendimento
            </h3>
          </header>
          {registro({
            abertura: aberturaRegistro,
            aoAbrir: () => definirAberturaRegistro({}),
            ...(abrirRegistroNoTurno ? { aoAbrirNoTurno: abrirRegistroNoTurno } : {}),
            aoFechar: () => definirAberturaRegistro(null),
            aoRecusarCaso: atualizarTurnos,
          })}
        </section>
        <div
          className="hoje-profissional-turnos"
          hidden={!(turnos && 'itens' in turnos) && !compromissos?.length}
        >
          {turnos && 'itens' in turnos ? (
            <section className="francescato-painel" aria-labelledby="hoje-proximos">
              <header className="francescato-painel-cabecalho">
                <h3 id="hoje-proximos">
                  <CalendarDays size={22} aria-hidden /> Próximos turnos
                </h3>
              </header>
              {proximos.length ? (
                <ul className="hoje-profissional-escala">
                  {proximos.slice(0, 5).map((item) => (
                    <li key={item.id}>
                      <time dateTime={item.inicio}>{diaCurto.format(new Date(item.inicio))}</time>
                      <strong>{nomeExibicao(item.paciente_nome)}</strong>
                      <HorarioDoTurno item={item} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Nenhum outro turno previsto nos próximos dias.</p>
              )}
            </section>
          ) : null}
          {compromissos?.length ? (
            <PainelAgendaEditorial
              nivelTitulo={3}
              leitura={{
                estado: 'pronta',
                periodo: 'Próximos dias',
                compromissos: compromissos.map(({ tipo, ...item }) => ({ ...item, titulo: tipo })),
              }}
            />
          ) : null}
        </div>
      </div>
      {minhasTarefas}
      <nav className="hoje-profissional-atalhos" aria-label="Atalhos do seu dia">
        <a className="francescato-atalho" href="#carteira">
          <span className="francescato-icone">
            <Folder size={22} aria-hidden />
          </span>
          <strong>Meus casos</strong>
          <ArrowRight className="francescato-atalho-seta" size={16} aria-hidden />
        </a>
        <a className="francescato-atalho" href="#agenda">
          <span className="francescato-icone">
            <CalendarDays size={22} aria-hidden />
          </span>
          <strong>Ver agenda</strong>
          <ArrowRight className="francescato-atalho-seta" size={16} aria-hidden />
        </a>
      </nav>
      {meusCasos}
      {lembretesDeRevisao}
    </section>
  );
}
