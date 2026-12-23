import type { ServicoImportacaoAgenda } from './agenda-importacao.js';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type {
  CompromissosCaso,
  ItemCompromissoCaso,
} from '../packages/contracts/src/compromisso-caso.js';
import type {
  FiltrosAgendaOperacao,
  ItemAgendaOperacao,
} from '../packages/contracts/src/agenda-operacao.js';
import { FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { hashFicha } from './ficha-paciente.js';
import type { ServicoCompromissos } from './compromissos-caso.js';
import { lerDestaqueAgenda } from './rota-compromisso.js';
import './agenda-operacao.css';

// J5: a parte de compromissos só carrega quando o serviço existe (interruptor ligado na casca).
const Compromissos = {
  Cartao: lazy(() =>
    import('./compromissos-caso.js').then((m) => ({ default: m.CompromissoAgenda })),
  ),
  Formulario: lazy(() =>
    import('./compromissos-caso.js').then((m) => ({ default: m.FormularioCompromisso })),
  ),
  Pedidos: lazy(() =>
    import('./compromissos-caso.js').then((m) => ({ default: m.PedidosRemarcacao })),
  ),
  Novo: lazy(() =>
    import('./compromissos-caso.js').then((m) => ({ default: m.BotaoNovoCompromisso })),
  ),
};

const Importacao = lazy(() =>
  import('./agenda-importacao.js').then((m) => ({ default: m.AgendaImportacao })),
);

const fuso = 'America/Sao_Paulo';
const formatoDia = new Intl.DateTimeFormat('sv-SE', { timeZone: fuso });
const offset = new Intl.DateTimeFormat('en-US', { timeZone: fuso, timeZoneName: 'longOffset' });
const dataLonga = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', dateStyle: 'long' });
const formatoPeriodo = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const diaSemana = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short' });
const horario = new Intl.DateTimeFormat('pt-BR', {
  timeZone: fuso,
  hour: '2-digit',
  minute: '2-digit',
});
const dataHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: fuso,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const ordemNome = new Intl.Collator('pt-BR');
const visoes = ['Dia', 'Semana', 'Lista'] as const;
type Visao = (typeof visoes)[number];
const horasParaVerificar = 24;
const milissegundosPorHora = 3_600_000;
const rotulos = {
  previsto: 'Turno previsto',
  aberto: 'Turno aberto',
  encerrado: 'Turno encerrado',
};
type LerAgenda = (
  filtros: FiltrosAgendaOperacao,
  sinal: AbortSignal,
) => Promise<ItemAgendaOperacao[]>;
type Resultado = { chave: string } & ({ itens: ItemAgendaOperacao[] } | { erro: unknown });
type ResultadoCompromissos = { chave: string } & ({ dados: CompromissosCaso } | { erro: unknown });
type Entrada =
  | { tipo: 'turno'; item: ItemAgendaOperacao }
  | { tipo: 'compromisso'; item: ItemCompromissoCaso };

function somarDias(dia: string, dias: number): string {
  const data = new Date(dia);
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
}

function inicioDoDia(dia: string): string {
  const hora =
    offset
      .formatToParts(new Date(`${dia}T12:00:00Z`))
      .find(({ type }) => type === 'timeZoneName')
      ?.value.slice(3) || '+00:00';
  return new Date(`${dia}T00:00:00${hora}`).toISOString();
}

function rotuloHorario({ inicio, fim }: ItemAgendaOperacao, dia: string) {
  if (!fim) {
    const instante = new Date(inicio);
    return `Desde ${(formatoDia.format(instante) === dia ? horario : dataHora).format(instante)}`;
  }
  if (formatoDia.format(new Date(inicio)) === formatoDia.format(new Date(fim)))
    return `${horario.format(new Date(inicio))} – ${horario.format(new Date(fim))}`;
  return `${dataHora.format(new Date(inicio))} – ${dataHora.format(new Date(fim))}`;
}

function TurnoAgenda({ item, dia }: { item: ItemAgendaOperacao; dia: string }) {
  const horasEmAberto = item.observado_em
    ? Math.floor((Date.parse(item.observado_em) - Date.parse(item.inicio)) / milissegundosPorHora)
    : 0;
  const verificar = horasEmAberto >= horasParaVerificar;
  return (
    <li
      className="agenda-operacao-turno"
      data-tipo={item.tipo}
      data-turno-id={item.id}
      data-verificar={verificar || undefined}
    >
      <div className="agenda-operacao-hora">{rotuloHorario(item, dia)}</div>
      <div className="agenda-operacao-pessoa">
        <a href={hashFicha(item.paciente_id, 'visao')}>{item.paciente_nome}</a>
        <span>{item.profissional_nome ?? 'Profissional sem nome disponível'}</span>
      </div>
      <span className="agenda-operacao-tipo">
        {verificar ? `Aberto há ${horasEmAberto} h, verificar` : rotulos[item.tipo]}
      </span>
    </li>
  );
}

export function AgendaOperacao({
  ler,
  revalidacao,
  compromissos,
  importacao,
  sessaoId,
  usuarioId,
  sessaoEncerrada,
}: {
  ler: LerAgenda;
  revalidacao: number;
  /** J5: ausente, a Agenda mostra só escala e turnos. */
  compromissos?: ServicoCompromissos;
  importacao?: ServicoImportacaoAgenda;
  sessaoId?: string;
  usuarioId?: string;
  /** 401: a sessão acabou (conta revogada, por exemplo). A casca leva ao login na hora, em
   *  vez de a Agenda oferecer "Tentar novamente" (item 35, A10). */
  sessaoEncerrada?: (erro: unknown) => void;
}) {
  const sessaoEncerradaRef = useRef(sessaoEncerrada);
  sessaoEncerradaRef.current = sessaoEncerrada;
  const hoje = formatoDia.format(new Date());
  // J14: `#agenda/compromisso/<id>/<dia>` abre a Agenda no dia, com o compromisso em destaque.
  const [destaque, definirDestaque] = useState(() => lerDestaqueAgenda(window.location.hash));
  const [dia, definirDia] = useState(destaque?.dia ?? hoje);
  const [visao, definirVisao] = useState<Visao>(destaque ? 'Dia' : 'Semana');
  useEffect(() => {
    const aoMudar = () => {
      const novo = lerDestaqueAgenda(window.location.hash);
      if (!novo) return;
      definirDestaque(novo);
      definirDia(novo.dia);
      definirVisao('Dia');
    };
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);
  const [paciente, definirPaciente] = useState('');
  const [profissional, definirProfissional] = useState('');
  const [tentativa, definirTentativa] = useState(0);
  const [resposta, guardarResposta] = useState<Resultado>();
  const [respostaCompromissos, guardarCompromissos] = useState<ResultadoCompromissos>();
  const [gravacoes, definirGravacoes] = useState(0);
  const [formulario, definirFormulario] = useState<{
    item?: Extract<ItemCompromissoCaso, { completo: true }>;
  }>();
  const comeco = visao === 'Dia' ? dia : somarDias(dia, -((new Date(dia).getUTCDay() + 6) % 7));
  const quantidade = visao === 'Dia' ? 1 : 7;
  const inicio = inicioDoDia(comeco);
  const fim = inicioDoDia(somarDias(comeco, quantidade));
  const chave = `${comeco}/${quantidade}/${tentativa}/${revalidacao}`;
  const chaveCompromissos = `${chave}/${gravacoes}`;

  useEffect(() => {
    if (!compromissos) return;
    const controle = new AbortController();
    const { signal } = controle;
    void compromissos.ler({ inicio, fim }, signal).then(
      (dados) => {
        if (!signal.aborted) guardarCompromissos({ chave: chaveCompromissos, dados });
      },
      (erro: unknown) => {
        if (signal.aborted) return;
        guardarCompromissos({ chave: chaveCompromissos, erro });
        if (erro instanceof FalhaApi && erro.status === 401) sessaoEncerradaRef.current?.(erro);
      },
    );
    return () => controle.abort();
  }, [chaveCompromissos, inicio, fim, compromissos]);

  useEffect(() => {
    const controle = new AbortController();
    const { signal } = controle;
    void ler({ inicio, fim }, signal).then(
      (itens) => {
        if (!signal.aborted) guardarResposta({ chave, itens });
      },
      (erro: unknown) => {
        if (signal.aborted) return;
        guardarResposta({ chave, erro });
        if (erro instanceof FalhaApi && erro.status === 401) sessaoEncerradaRef.current?.(erro);
      },
    );
    return () => controle.abort();
  }, [chave, inicio, fim, ler]);

  const atual = resposta?.chave === chave ? resposta : undefined;
  const itens = atual && 'itens' in atual ? atual.itens : [];
  const atualCompromissos =
    respostaCompromissos?.chave === chaveCompromissos ? respostaCompromissos : undefined;
  const dadosCompromissos =
    atualCompromissos && 'dados' in atualCompromissos ? atualCompromissos.dados : undefined;
  const itensCompromisso = dadosCompromissos?.itens ?? [];
  const casos = new Map([
    ...itens.map((i) => [i.paciente_id, i.paciente_nome] as const),
    ...itensCompromisso.map((i) => [i.paciente_id, i.paciente_nome] as const),
  ]);
  const equipe = new Map([
    ...itens.map(
      (i) =>
        [i.profissional_id, i.profissional_nome ?? 'Profissional sem nome disponível'] as const,
    ),
    ...itensCompromisso.flatMap((i) =>
      i.completo
        ? [[i.profissional_id, i.profissional_nome ?? 'Profissional sem nome disponível'] as const]
        : [],
    ),
  ]);
  const casoAtual = casos.has(paciente) ? paciente : '';
  const profissionalAtual = equipe.has(profissional) ? profissional : '';
  const filtrados = itens.filter(
    (i) =>
      (!casoAtual || i.paciente_id === casoAtual) &&
      (!profissionalAtual || i.profissional_id === profissionalAtual),
  );
  const compromissosFiltrados = itensCompromisso.filter(
    (i) =>
      (!casoAtual || i.paciente_id === casoAtual) &&
      (!profissionalAtual || (i.completo && i.profissional_id === profissionalAtual)),
  );
  const dias = Array.from({ length: quantidade }, (_, indice) => {
    const data = somarDias(comeco, indice);
    const limite = inicioDoDia(somarDias(data, 1));
    const primeiro = inicioDoDia(data);
    const doDia: Entrada[] = compromissosFiltrados
      .filter((c) => formatoDia.format(new Date(c.inicio)) === data)
      .map((item) => ({ tipo: 'compromisso', item }));
    const turnosDoDia: Entrada[] = filtrados
      .filter((turno) => {
        if (Date.parse(turno.inicio) >= Date.parse(limite)) return false;
        if (turno.observado_em) {
          const chegouAoDia = Date.parse(turno.observado_em) >= Date.parse(primeiro);
          return (
            chegouAoDia &&
            (visao !== 'Lista' || indice === 0 || Date.parse(turno.inicio) >= Date.parse(primeiro))
          );
        }
        if (!turno.fim) return false;
        return (
          Date.parse(turno.fim) > Date.parse(primeiro) ||
          Date.parse(turno.inicio) >= Date.parse(primeiro)
        );
      })
      .map((item) => ({ tipo: 'turno', item }));
    return {
      data,
      turnos: [...turnosDoDia, ...doDia].sort(
        (a, b) => Date.parse(a.item.inicio) - Date.parse(b.item.inicio),
      ),
    };
  });
  const periodo =
    visao === 'Dia'
      ? dataLonga.format(new Date(dia))
      : formatoPeriodo.formatRange(new Date(comeco), new Date(somarDias(comeco, 6)));
  const erro = atual && 'erro' in atual ? atual.erro : null;
  const excesso = erro instanceof FalhaApi && erro.codigo === 'limite_excedido';
  const recusado = erro instanceof FalhaApi && (erro.status === 401 || erro.status === 403);

  return (
    <section className="agenda-operacao" aria-labelledby="agenda-operacao-titulo">
      <header className="agenda-operacao-cabecalho">
        <div>
          <h2 id="agenda-operacao-titulo" tabIndex={-1}>
            Agenda
          </h2>
          <p>
            {compromissos
              ? 'Escala, turnos e compromissos dos casos acompanhados.'
              : 'Escala e turnos dos casos acompanhados.'}
          </p>
        </div>
        {compromissos && usuarioId && dadosCompromissos?.casos.length ? (
          <Suspense fallback={null}>
            <Compromissos.Novo aoAtivar={() => definirFormulario({})} />
          </Suspense>
        ) : null}
        <fieldset className="agenda-operacao-visoes">
          <legend className="sr-only">Visualização da agenda</legend>
          {visoes.map((opcao) => (
            <button
              key={opcao}
              type="button"
              aria-pressed={visao === opcao}
              onClick={() => definirVisao(opcao)}
            >
              {opcao}
            </button>
          ))}
        </fieldset>
      </header>
      {importacao ? (
        <Suspense fallback={null}>
          <Importacao
            key={`${sessaoId}:${inicio}:${fim}`}
            inicio={inicio}
            fim={fim}
            servico={importacao}
            sessaoEncerrada={sessaoEncerrada}
          />
        </Suspense>
      ) : null}
      {compromissos ? (
        <Suspense fallback={null}>
          <Compromissos.Pedidos
            servico={compromissos}
            revalidacao={revalidacao * 1000 + gravacoes}
            aoDecidir={() => definirGravacoes((n) => n + 1)}
          />
        </Suspense>
      ) : null}
      {atualCompromissos &&
      'erro' in atualCompromissos &&
      !(atualCompromissos.erro instanceof FalhaApi && atualCompromissos.erro.status === 404) ? (
        <output className="agenda-compromissos-falha">
          Os compromissos do caso não carregaram agora. A escala e os turnos abaixo seguem
          atualizados.{' '}
          <button type="button" onClick={() => definirGravacoes((n) => n + 1)}>
            Tentar de novo
          </button>
        </output>
      ) : null}
      <div className="agenda-operacao-controles">
        <div className="agenda-operacao-periodo">
          <h3 aria-live="polite">{periodo}</h3>
          <div className="agenda-operacao-navegar">
            <Botao
              peso="secundario"
              className="min-h-alvo-toque min-w-alvo-toque"
              aria-label="Período anterior"
              onClick={() => definirDia(somarDias(dia, -quantidade))}
            >
              <ChevronLeft size={18} aria-hidden />
            </Botao>
            <Botao peso="secundario" onClick={() => definirDia(hoje)}>
              <CalendarDays size={16} aria-hidden /> Hoje
            </Botao>
            <Botao
              peso="secundario"
              className="min-h-alvo-toque min-w-alvo-toque"
              aria-label="Próximo período"
              onClick={() => definirDia(somarDias(dia, quantidade))}
            >
              <ChevronRight size={18} aria-hidden />
            </Botao>
          </div>
        </div>
        <div className="agenda-operacao-filtros">
          <div>
            <label htmlFor="agenda-filtro-caso">Caso</label>
            <select
              id="agenda-filtro-caso"
              value={casoAtual}
              onChange={(e) => definirPaciente(e.target.value)}
            >
              <option value="">Todos os casos</option>
              {[...casos]
                .sort((a, b) => ordemNome.compare(a[1], b[1]))
                .map(([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="agenda-filtro-profissional">Profissional</label>
            <select
              id="agenda-filtro-profissional"
              value={profissionalAtual}
              onChange={(e) => definirProfissional(e.target.value)}
            >
              <option value="">Toda a equipe</option>
              {[...equipe]
                .sort((a, b) => ordemNome.compare(a[1], b[1]))
                .map(([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
            </select>
          </div>
        </div>
      </div>
      <Esqueleto ocupado={!atual} aria-label="Turnos do período">
        {atual && 'erro' in atual ? (
          <EstadoErro
            titulo={
              recusado
                ? 'Seu acesso à Agenda não foi confirmado'
                : 'Não foi possível carregar a Agenda'
            }
            texto={excesso ? 'Selecione Dia para consultar um intervalo menor.' : undefined}
            acao={
              !excesso && (
                <Botao peso="secundario" onClick={() => definirTentativa((n) => n + 1)}>
                  Tentar novamente
                </Botao>
              )
            }
          />
        ) : atual && filtrados.length === 0 && compromissosFiltrados.length === 0 ? (
          <EstadoVazio
            titulo={
              itens.length || itensCompromisso.length
                ? 'Nada com esses filtros'
                : compromissos
                  ? 'Sem turnos nem compromissos neste período'
                  : 'Sem turnos neste período'
            }
          />
        ) : atual ? (
          <div className="agenda-operacao-dias" data-visao={visao}>
            {dias
              .filter(({ turnos }) => visao === 'Semana' || turnos.length > 0)
              .map(({ data, turnos }) => (
                <section
                  className="agenda-operacao-dia"
                  key={data}
                  data-tem-turnos={turnos.length > 0}
                  data-hoje={data === hoje}
                >
                  <h4>
                    <time dateTime={data}>
                      <span>{diaSemana.format(new Date(data))}</span> {data.slice(8)}
                    </time>
                  </h4>
                  {turnos.length > 0 && (
                    <ul>
                      {turnos.map((entrada) =>
                        entrada.tipo === 'turno' ? (
                          <TurnoAgenda
                            item={entrada.item}
                            dia={data}
                            key={`${entrada.item.tipo}:${entrada.item.id}`}
                          />
                        ) : (
                          <Suspense fallback={null} key={`compromisso:${entrada.item.id}`}>
                            <Compromissos.Cartao
                              item={entrada.item}
                              destacado={entrada.item.id === destaque?.id}
                              aoAlterar={(item) => item.completo && definirFormulario({ item })}
                            />
                          </Suspense>
                        ),
                      )}
                    </ul>
                  )}
                </section>
              ))}
          </div>
        ) : null}
      </Esqueleto>
      {compromissos && usuarioId && dadosCompromissos && formulario ? (
        <Suspense fallback={null}>
          <Compromissos.Formulario
            aberto
            aoFechar={() => definirFormulario(undefined)}
            aoSalvar={() => definirGravacoes((n) => n + 1)}
            servico={compromissos}
            casos={dadosCompromissos.casos}
            usuarioId={usuarioId}
            item={formulario.item}
            casoInicial={casoAtual || undefined}
          />
        </Suspense>
      ) : null}
    </section>
  );
}
