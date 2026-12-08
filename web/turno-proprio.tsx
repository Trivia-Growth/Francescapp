import { DicaContextual } from './componentes/ui/dica-contextual.js';
/** Meu turno compõe a execução e a passagem com uma chave por consulta do turno.
 * O protocolo reserva, confirma e reconhece na época devolvida pelo servidor.
 * A reconciliação precede o encerramento e a consulta precede o reconhecimento. */
import { CalendarDays, Clock3, ListChecks, NotebookPen, Timer } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Turno } from '../packages/contracts/src/turno.js';
import { FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { Superficie } from './componentes/ui/superficie.js';
import './estilos/tema.css';
import './turno-proprio.css';
import { type LeituraPassagemAnterior, PassagemTurnoTela } from './passagem-turno.js';
import { RegistroTurnoTela } from './registro-turno.js';
import type { ServicoTurnoHttp } from './servico-turno-http.js';
import { Formulario } from './telas/formulario.js';
import type { DeclaracaoLocalizacao } from './turno-execucao-localizacao.js';

type Revalidar = (sinal: AbortSignal) => Promise<void>;
type AcompanharRevalidacao = (revalidar: Revalidar) => () => void;

type OpcoesTurnoProprio = {
  acessoPerdido(erro?: unknown): void;
  alteracaoPendente?(valor: boolean): void;
  acompanharRevalidacao?: AcompanharRevalidacao;
  /** A execução do cuidado, composta abaixo do turno. */
  renderizarExecucao?(
    turno: Turno | null,
    alteracaoPendente: (valor: boolean) => void,
    acompanharRevalidacao: AcompanharRevalidacao,
  ): ReactNode;
  renderizarDiario?(
    turno: Turno,
    alteracaoPendente: (valor: boolean) => void,
    aoPublicar: () => Promise<unknown>,
  ): ReactNode;
  localizacao?: {
    coletar(): Promise<DeclaracaoLocalizacao>;
    registrar(
      turnoId: string,
      momento: 'abertura' | 'encerramento',
      dados: DeclaracaoLocalizacao,
    ): Promise<void>;
  };
  painelLocalizacao?: ReactNode;
  confirmarAberturaNoBotao?: boolean;
  turnoParaEncerrar?: string;
  /** Nome de outro caso do usuário, para dizer de qual caso é a operação pendente. */
  nomeDoCaso?(pacienteId: string): Promise<string | undefined>;
};

/** A última leitura confirmada deste acesso. Falha e recuperação ocultam o conteúdo
 * montado para preservar o rascunho até que o próprio turno seja confirmado. */
type Conteudo = { tipo: 'nenhum' } | { tipo: 'vazio' } | { tipo: 'turno'; turno: Turno };

type Barreira = Awaited<ReturnType<ServicoTurnoHttp['consultarBarreira']>>;

/** Tentativa cancelada de OUTRO caso, sem reserva aberta: nenhum turno nasceu dela, então não
 *  é pendência deste caso (item 35, A6). Reconhecê-la daqui é seguro. */
function canceladaDeOutroCaso(barreira: Barreira, pacienteId: string): boolean {
  const resultado = barreira.resultado_pendente;
  return Boolean(
    !barreira.reserva &&
      resultado &&
      resultado.resultado === 'cancelada' &&
      resultado.paciente_id.toLowerCase() !== pacienteId.toLowerCase(),
  );
}

const dataDoTurno = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });
const horaDoTurno = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

function duracaoConfirmada(inicio: string, fim: string): string | null {
  const minutos = Math.floor((Date.parse(fim) - Date.parse(inicio)) / 60_000);
  if (!Number.isFinite(minutos) || minutos < 0) return null;
  if (minutos === 0) return 'Menos de 1 min';
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return horas ? `${horas} h${resto ? ` ${resto} min` : ''}` : `${resto} min`;
}

function HoraRegistrada({ instante, mesmaData }: { instante: string; mesmaData: boolean }) {
  const marca = new Date(instante);
  return (
    <time dateTime={instante}>
      {horaDoTurno.format(marca)}
      {mesmaData ? null : <small>{dataDoTurno.format(marca)}</small>}
    </time>
  );
}

function Dado({
  nome,
  icone: Icone,
  destaque,
  children,
}: {
  nome: string;
  icone: typeof Clock3;
  destaque?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="meu-turno-dado" data-destaque={destaque || undefined}>
      <dt>{nome}</dt>
      <dd>
        <Icone aria-hidden="true" size={17} />
        <span>{children}</span>
      </dd>
    </div>
  );
}

function HorasDoTurno({ turno }: { turno: Turno }) {
  const { aberto_em: inicio, encerrado_em: fim } = turno;
  const dia = dataDoTurno.format(new Date(inicio));
  const duracao = fim ? duracaoConfirmada(inicio, fim) : null;
  return (
    <dl className="meu-turno-horas" aria-label="Horários registrados pelo sistema">
      <Dado nome="Data de abertura" icone={CalendarDays}>
        <time dateTime={inicio}>{dia}</time>
      </Dado>
      <Dado nome="Início" icone={Clock3}>
        <HoraRegistrada instante={inicio} mesmaData />
      </Dado>
      <Dado nome="Término" icone={Clock3}>
        {fim ? (
          <HoraRegistrada instante={fim} mesmaData={dia === dataDoTurno.format(new Date(fim))} />
        ) : (
          'Em aberto'
        )}
      </Dado>
      {duracao ? (
        <Dado nome="Duração confirmada" icone={Timer} destaque>
          {duracao}
        </Dado>
      ) : null}
    </dl>
  );
}

export function TelaTurnoProprio({
  pacienteId,
  nomeCaso,
  servico,
  opcoes,
}: {
  pacienteId: string;
  nomeCaso?: string;
  servico: ServicoTurnoHttp;
  opcoes: OpcoesTurnoProprio;
}) {
  const [status, definirStatus] = useState('Consultando seu turno…');
  const [conteudo, definirConteudo] = useState<Conteudo>({ tipo: 'nenhum' });
  const [consultaFalhou, definirConsultaFalhou] = useState(false);
  const [perdido, definirPerdido] = useState(false);

  /* Decisão síncrona no meio de fluxo assíncrono mora em ref e é espelhada para a
     renderização; ler o `useState` ali devolveria o valor do render anterior. */
  const ocupadaRef = useRef(false);
  const [ocupada, marcarOcupada] = useState(false);
  const permiteAbrirRef = useRef(false);
  const [permiteAbrir, marcarPermiteAbrir] = useState(false);
  const pendenteRef = useRef(false);
  const [pendente, marcarPendente] = useState(false);
  const [casoDaPendencia, definirCasoDaPendencia] = useState<string | null>(null);
  const [nomeDaPendencia, definirNomeDaPendencia] = useState<string | null>(null);
  const [marcado, marcarConfirmacao] = useState(false);

  const execucaoPendenteRef = useRef(false);
  const registroPendenteRef = useRef(false);
  const diarioPendenteRef = useRef(false);
  const passagemPendenteRef = useRef(false);
  const [editoresPendentes, definirEditoresPendentes] = useState({
    execucao: false,
    registro: false,
    passagem: false,
  });
  const [leituraPassagem, definirLeituraPassagem] = useState<LeituraPassagemAnterior>({
    estado: 'consultando',
  });
  const tentativaTurnoRef = useRef(false);
  const resolucaoRef = useRef<{ epoca: number; reserva_id: string; comando_id: string } | null>(
    null,
  );
  const [execucaoAbertaPara, definirExecucaoAbertaPara] = useState<string | null>(null);
  const [passagemAbertaPara, definirPassagemAbertaPara] = useState<string | null>(null);
  const revalidacoes = useRef(new Map<'execucao' | 'passagem' | 'registro', Revalidar>());
  const contextoCarregado = useRef('sem-turno');
  const ultimoTurnoConfirmado = useRef<Turno | null>(null);
  const [registroAbertoPara, definirRegistroAbertoPara] = useState<string | null>(null);
  const alvoRegistro = useRef<HTMLElement>(null);
  const [diarioAbertoPara, definirDiarioAbertoPara] = useState<string | null>(null);
  const alvoDiario = useRef<HTMLElement>(null);
  const alvoExecucao = useRef<HTMLElement>(null);
  const alvoPassagem = useRef<HTMLElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const recuperarRef = useRef<HTMLButtonElement>(null);
  const origemFocoDaOperacao = useRef<Element | null>(null);
  const localizacaoPendenteRef = useRef<{
    turnoId: string;
    momento: 'abertura' | 'encerramento';
  } | null>(null);
  const confirmacaoRef = useRef<HTMLInputElement>(null);

  /* A caixa é NÃO controlada e o `change` é ouvido no próprio nó, não pela delegação do
     React — a mesma decisão, e pelas mesmas duas razões, de `web/telas/formulario.tsx`:
     a prova de tela dispara `new Event('change')` sem `bubbles`, que nunca alcançaria a
     raiz da ilha; e o botão de abrir precisa destravar NA HORA, porque quem marca a
     caixa clica em seguida sem esperar repintura agendada. */
  useEffect(() => {
    const caixa = confirmacaoRef.current;
    if (!caixa) return;
    const ouvir = () => flushSync(() => marcarConfirmacao(caixa.checked));
    caixa.addEventListener('change', ouvir);
    return () => caixa.removeEventListener('change', ouvir);
  }, []);

  const controladorRef = useRef<AbortController | null>(null);
  controladorRef.current ??= new AbortController();

  /** Tudo que mora FORA da ilha — as funções de `opcoes` — continua precisando do sinal:
   *  desmontar a raiz React não alcança o chamador. É o único resto de `if (!ativa)`, e
   *  está reunido aqui em vez de repetido antes de cada escrita (VIS-012). */
  const fora = useCallback(
    <T,>(acao: (destino: OpcoesTurnoProprio) => T): T | undefined =>
      controladorRef.current?.signal.aborted ? undefined : acao(opcoes),
    [opcoes],
  );

  const definirOcupada = useCallback((valor: boolean) => {
    ocupadaRef.current = valor;
    marcarOcupada(valor);
  }, []);
  const definirPermiteAbrir = useCallback((valor: boolean) => {
    permiteAbrirRef.current = valor;
    marcarPermiteAbrir(valor);
  }, []);
  const definirPendente = useCallback((valor: boolean) => {
    pendenteRef.current = valor;
    marcarPendente(valor);
  }, []);

  const avisarPendencia = useCallback(() => {
    definirEditoresPendentes({
      execucao: execucaoPendenteRef.current,
      registro: registroPendenteRef.current,
      passagem: passagemPendenteRef.current,
    });
    fora((destino) =>
      destino.alteracaoPendente?.(
        execucaoPendenteRef.current ||
          passagemPendenteRef.current ||
          registroPendenteRef.current ||
          diarioPendenteRef.current ||
          tentativaTurnoRef.current,
      ),
    );
  }, [fora]);

  const marcarTentativaTurno = useCallback(
    (valor: boolean) => {
      tentativaTurnoRef.current = valor;
      avisarPendencia();
    },
    [avisarPendencia],
  );

  const limparConfirmacao = useCallback(() => {
    if (confirmacaoRef.current) confirmacaoRef.current.checked = false;
    marcarConfirmacao(false);
  }, []);

  const mostrar = useCallback(
    (leitura: Turno | null) => {
      // Para o mesmo ID, uma leitura iniciada antes do fechamento pode chegar depois dele.
      const anterior = ultimoTurnoConfirmado.current;
      const turno =
        anterior?.situacao === 'encerrado' &&
        leitura?.turno_id === anterior.turno_id &&
        leitura.situacao === 'aberto'
          ? anterior
          : leitura;
      ultimoTurnoConfirmado.current = turno;
      const contexto = turno?.turno_id ?? 'sem-turno';
      if (contextoCarregado.current !== contexto) {
        definirLeituraPassagem({ estado: 'consultando' });
        execucaoPendenteRef.current = false;
        registroPendenteRef.current = false;
        diarioPendenteRef.current = false;
        passagemPendenteRef.current = false;
        avisarPendencia();
      }
      definirPermiteAbrir(!turno || turno.situacao === 'encerrado');
      contextoCarregado.current = contexto;
      definirConteudo(turno ? { tipo: 'turno', turno } : { tipo: 'vazio' });
      definirConsultaFalhou(false);
      return turno;
    },
    [avisarPendencia, definirPermiteAbrir],
  );

  const registrarLocalizacaoPendente = useCallback(async () => {
    const pendencia = localizacaoPendenteRef.current;
    const localizacao = opcoes.localizacao;
    if (!pendencia || !localizacao || controladorRef.current?.signal.aborted) return;
    localizacaoPendenteRef.current = null;
    // O cuidado já foi confirmado. Nem permissão pendente nem consulta de consentimento
    // bloqueiam a reconciliação clínica; ausência já existe atomicamente no servidor.
    void localizacao
      .coletar()
      .catch(() => ({ motivo_ausencia: 'falha' as const }))
      .then(async (dados) => {
        if (controladorRef.current?.signal.aborted) return;
        try {
          await localizacao.registrar(pendencia.turnoId, pendencia.momento, dados);
        } catch {
          /* componente próprio oferece recuperação */
        }
      });
  }, [opcoes.localizacao]);

  const falhou = useCallback(
    (erro: unknown) => {
      definirPermiteAbrir(false);
      definirConsultaFalhou(true);
      limparConfirmacao();
      const codigo =
        erro && typeof erro === 'object' && 'codigo' in erro ? String(erro.codigo) : '';
      if (codigo === 'nao_autenticado' || codigo === 'sem_permissao') {
        localizacaoPendenteRef.current = null;
        definirConteudo({ tipo: 'nenhum' });
        definirPerdido(true);
        fora((destino) => destino.acessoPerdido(erro));
        return;
      }
      definirStatus(
        codigo === 'conflito_versao' || codigo === 'conflito_idempotencia'
          ? 'A abertura não foi confirmada. Atualize ou recupere a operação; você pode ter um turno aberto em outro caso.'
          : pendenteRef.current
            ? 'Não foi possível confirmar o resultado. Recupere a operação antes de abrir outro turno.'
            : 'Não foi possível consultar seu turno. O recurso pode estar indisponível. Tente atualizar.',
      );
    },
    [definirPermiteAbrir, fora, limparConfirmacao],
  );

  const carregar = useCallback(
    async (revalidacao?: AbortSignal, recuperado = false, atualizarPassagem = false) => {
      const montagem = controladorRef.current?.signal;
      const sinal = revalidacao && montagem ? AbortSignal.any([montagem, revalidacao]) : montagem;
      const barreira = await servico.consultarBarreira(sinal);
      sinal?.throwIfAborted();
      const pendencia = Boolean(
        barreira.reserva ||
          (barreira.resultado_pendente && !canceladaDeOutroCaso(barreira, pacienteId)) ||
          (tentativaTurnoRef.current && !recuperado),
      );
      definirPendente(pendencia);
      const atual = await servico.consultarAtual(pacienteId, sinal);
      sinal?.throwIfAborted();
      const turno = atual ?? (await servico.consultarUltimo(pacienteId, sinal));
      sinal?.throwIfAborted();
      if (sinal && !pendencia && (turno?.turno_id ?? 'sem-turno') === contextoCarregado.current) {
        if (revalidacao || atualizarPassagem) {
          // A passagem publica por região. Uma demora sua não segura o estado confirmado do turno.
          void revalidacoes.current.get('passagem')?.(sinal);
          void revalidacoes.current.get('registro')?.(sinal);
        }
        if (revalidacao) {
          await revalidacoes.current.get('execucao')?.(sinal);
          sinal.throwIfAborted();
        }
      }
      const publicarLeitura = () => {
        mostrar(turno);
        if (recuperado && !pendencia) marcarTentativaTurno(false);
        definirStatus(
          pendencia
            ? 'Existe uma operação pendente. Recupere o resultado antes de continuar.'
            : 'Consulta atualizada.',
        );
      };
      // A casca revela a Ficha assim que a revalidação retorna.
      if (revalidacao) flushSync(publicarLeitura);
      else publicarLeitura();
    },
    [servico, pacienteId, definirPendente, marcarTentativaTurno, mostrar],
  );

  const reconciliar = useCallback(async () => {
    const sinal = controladorRef.current?.signal;
    let barreira = await servico.consultarBarreira(sinal);
    sinal?.throwIfAborted();
    if (barreira.reserva) {
      // Encerrar esta barreira resolve a operação; nunca encerra o turno clínico.
      if (
        resolucaoRef.current?.epoca !== barreira.epoca ||
        resolucaoRef.current.reserva_id !== barreira.reserva.id
      )
        resolucaoRef.current = {
          epoca: barreira.epoca,
          reserva_id: barreira.reserva.id,
          comando_id: crypto.randomUUID(),
        };
      const encerramento = await servico.encerrarBarreira(resolucaoRef.current);
      sinal?.throwIfAborted();
      if (encerramento.estado !== 'confirmada' && encerramento.estado !== 'cancelada')
        throw new Error('Barreira não reconciliada');
      barreira = await servico.consultarBarreira(sinal);
      sinal?.throwIfAborted();
    }
    if (barreira.reserva) throw new Error('Operação ainda pendente');
    resolucaoRef.current = null;
    const resultado = barreira.resultado_pendente;
    definirCasoDaPendencia(null);
    if (resultado) {
      const outroCaso = resultado.paciente_id.toLowerCase() !== pacienteId.toLowerCase();
      // Item 35, A6: tentativa CANCELADA de outro caso não tem efeito clínico a recuperar
      // (nenhum turno nasceu); reconhecê-la aqui libera este caso. Só a CONFIRMADA precisa da
      // ficha de origem, e então a tela diz qual é.
      if (outroCaso && resultado.resultado !== 'cancelada') {
        definirPendente(true);
        definirPermiteAbrir(false);
        const origem = resultado.paciente_id.toLowerCase();
        definirCasoDaPendencia(origem);
        definirNomeDaPendencia(null);
        definirStatus(
          'A operação pendente é do turno de outro caso. Abra o turno daquele caso e recupere por lá.',
        );
        const nome = await opcoes.nomeDoCaso?.(origem).catch(() => undefined);
        if (nome && !sinal?.aborted) {
          definirNomeDaPendencia(nome);
          definirStatus(
            `A operação pendente é do turno de ${nome}. Abra o turno de ${nome} e recupere por lá.`,
          );
        }
        return;
      }
      if (resultado.resultado === 'confirmada') {
        const turno = await servico.consultar(pacienteId, resultado.turno_id, sinal);
        sinal?.throwIfAborted();
        if (!turno) throw new Error('Turno não confirmado');
        if (localizacaoPendenteRef.current?.turnoId === turno.turno_id)
          await registrarLocalizacaoPendente();
        // Não reconhecer antes de consultar: uma falha mantém IDs recuperáveis no servidor.
      }
      if (resultado.resultado === 'cancelada' && !outroCaso) localizacaoPendenteRef.current = null;
      sinal?.throwIfAborted();
      const reconhecimento = await servico.reconhecer({ comando_id: resultado.recibo_id });
      sinal?.throwIfAborted();
      if (reconhecimento.estado !== 'reconhecido') throw new Error('Resultado ainda pendente');
    }
    await carregar(undefined, true);
    if (!pendenteRef.current)
      definirStatus(
        resultado?.resultado === 'cancelada'
          ? 'A tentativa anterior foi cancelada. Consulta atualizada.'
          : 'Resultado recuperado e consulta atualizada.',
      );
  }, [
    servico,
    pacienteId,
    carregar,
    definirPendente,
    definirPermiteAbrir,
    registrarLocalizacaoPendente,
    opcoes.nomeDoCaso,
  ]);

  const executar = useCallback(
    async (mensagem: string, acao: () => Promise<void>) => {
      if (ocupadaRef.current) return;
      definirOcupada(true);
      definirStatus(mensagem);
      try {
        await acao();
      } catch (erro) {
        if (!controladorRef.current?.signal.aborted) falhou(erro);
      } finally {
        definirOcupada(false);
      }
    },
    [definirOcupada, falhou],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: é a montagem da tela, e só ela. As funções são estáveis por caso, e listá-las aqui só criaria releitura a cada repintura.
  useEffect(() => {
    const controlador = controladorRef.current;
    void executar('Consultando seu turno…', carregar);
    return () => controlador?.abort();
  }, []);

  const acompanharRevalidacao = opcoes.acompanharRevalidacao;
  useEffect(
    () =>
      acompanharRevalidacao?.(async (sinal) => {
        if (ocupadaRef.current) throw new FalhaApi('servico_indisponivel');
        definirOcupada(true);
        try {
          await carregar(sinal);
        } finally {
          definirOcupada(false);
        }
      }),
    [acompanharRevalidacao, carregar, definirOcupada],
  );

  useEffect(() => {
    const cancelarRetorno = (evento: FocusEvent) => {
      if (evento.target !== origemFocoDaOperacao.current && evento.target !== document.body)
        origemFocoDaOperacao.current = null;
    };
    document.addEventListener('focusin', cancelarRetorno);
    return () => document.removeEventListener('focusin', cancelarRetorno);
  }, []);

  const solicitarRetornoDeFoco = useCallback(() => {
    origemFocoDaOperacao.current = document.activeElement ?? document.body;
  }, []);

  useEffect(() => {
    const origem = origemFocoDaOperacao.current;
    if (ocupada || !origem) return;
    origemFocoDaOperacao.current = null;
    const ativo = document.activeElement;
    if (document.hidden || (ativo && ativo !== origem && ativo !== document.body)) return;
    (pendente ? recuperarRef.current : tituloRef.current)?.focus();
  }, [ocupada, pendente]);

  const alteracaoExecucao = useCallback(
    (valor: boolean) => {
      execucaoPendenteRef.current = valor;
      avisarPendencia();
    },
    [avisarPendencia],
  );
  const alteracaoPassagem = useCallback(
    (valor: boolean) => {
      passagemPendenteRef.current = valor;
      avisarPendencia();
    },
    [avisarPendencia],
  );

  const alteracaoRegistro = useCallback(
    (valor: boolean) => {
      registroPendenteRef.current = valor;
      avisarPendencia();
    },
    [avisarPendencia],
  );
  const alteracaoDiario = useCallback(
    (valor: boolean) => {
      diarioPendenteRef.current = valor;
      avisarPendencia();
    },
    [avisarPendencia],
  );
  const acessoPerdidoRegistro = useCallback((erro: unknown) => falhou(erro), [falhou]);
  const turnoVisivel = conteudo.tipo === 'turno' ? conteudo.turno : null;
  const chaveContexto = turnoVisivel?.turno_id ?? 'sem-turno';
  const acompanharPainel = useCallback(
    (painel: 'execucao' | 'passagem' | 'registro', revalidar: Revalidar) => {
      revalidacoes.current.set(painel, revalidar);
      return () => {
        if (revalidacoes.current.get(painel) === revalidar) revalidacoes.current.delete(painel);
      };
    },
    [],
  );
  const acompanharExecucao = useCallback(
    (revalidar: Revalidar) => acompanharPainel('execucao', revalidar),
    [acompanharPainel],
  );
  const acompanharPassagem = useCallback(
    (revalidar: Revalidar) => acompanharPainel('passagem', revalidar),
    [acompanharPainel],
  );
  const acompanharRegistro = useCallback(
    (revalidar: Revalidar) => acompanharPainel('registro', revalidar),
    [acompanharPainel],
  );
  const revalidarTurnoDoRegistro = useCallback(
    async (sinal: AbortSignal) => {
      const confirmado = await servico.consultar(pacienteId, chaveContexto, sinal);
      sinal.throwIfAborted();
      if (!confirmado) throw new FalhaApi('servico_indisponivel');
      return mostrar(confirmado)?.situacao ?? confirmado.situacao;
    },
    [servico, pacienteId, chaveContexto, mostrar],
  );
  const revalidarAntesDeEncerrar = Boolean(opcoes.renderizarDiario);
  const revalidarTurnoDoDiario = useCallback(async () => {
    const sinal = controladorRef.current?.signal;
    if (sinal?.aborted) return;
    const confirmado = await servico.consultar(pacienteId, chaveContexto, sinal);
    sinal?.throwIfAborted();
    if (!confirmado) throw new FalhaApi('servico_indisponivel');
    mostrar(confirmado);
  }, [servico, pacienteId, chaveContexto, mostrar]);
  const execucaoAberta = chaveContexto === execucaoAbertaPara;
  const encerramentoGuiado =
    opcoes.turnoParaEncerrar === turnoVisivel?.turno_id && Boolean(turnoVisivel);
  const passagemAberta = chaveContexto === passagemAbertaPara || encerramentoGuiado;
  const turnoAberto = turnoVisivel?.situacao === 'aberto';
  const pendenciaDeCiencia = turnoAberto && leituraPassagem.estado === 'pendente';
  const passagemVisivel = passagemAberta || pendenciaDeCiencia;

  function abrirPassagem() {
    flushSync(() => definirPassagemAbertaPara(chaveContexto));
    alvoPassagem.current?.focus();
  }

  /** O encerramento é pedido pela passagem, que vive FORA desta ilha: é o segundo ponto
   *  em que o sinal ainda é necessário. A sequência é a mesma de antes — consultar a
   *  barreira, reservar por paciente com a época do servidor, encerrar, RECONCILIAR, e
   *  só então dar o turno por fechado. */
  const encerrarTurno = useCallback(
    async (turno: Turno, registroId: string) => {
      const sinal = controladorRef.current?.signal;
      if (sinal?.aborted || turno.situacao !== 'aberto') return;
      if (ocupadaRef.current || pendenteRef.current) throw new Error('Recupere operação pendente');
      if (diarioPendenteRef.current)
        throw new Error('Guarde o diário do plantão antes de encerrar.');
      if (registroPendenteRef.current)
        throw new Error('Salve o registro do turno antes de encerrar.');
      if (execucaoPendenteRef.current)
        throw new Error('Conclua ou recupere o registro de execução antes de encerrar.');
      solicitarRetornoDeFoco();
      definirOcupada(true);
      definirStatus('Encerrando seu turno…');
      try {
        let barreira = await servico.consultarBarreira(sinal);
        sinal?.throwIfAborted();
        if (canceladaDeOutroCaso(barreira, pacienteId)) {
          // Item 35, A6: a abertura recusada em outro caso não trava este encerramento.
          await reconciliar();
          barreira = await servico.consultarBarreira(sinal);
          sinal?.throwIfAborted();
        }
        if (barreira.reserva || barreira.resultado_pendente) {
          definirPendente(true);
          throw new Error('Recupere operação pendente');
        }
        let versaoAtual = turno.versao;
        if (revalidarAntesDeEncerrar) {
          const confirmado = await servico.consultar(pacienteId, turno.turno_id, sinal);
          sinal?.throwIfAborted();
          if (!confirmado || confirmado.situacao !== 'aberto')
            throw new FalhaApi('conflito_versao', 409);
          versaoAtual = confirmado.versao;
          mostrar(confirmado);
        }
        definirPendente(true);
        marcarTentativaTurno(true);
        const reservaId = crypto.randomUUID();
        const reserva = await servico.reservar({
          epoca: barreira.epoca,
          reserva_id: reservaId,
          paciente_id: pacienteId,
          turno_id: turno.turno_id,
          versao_esperada: versaoAtual,
        });
        sinal?.throwIfAborted();
        if (reserva.estado !== 'aberta') throw new Error('Reserva não confirmada');
        if (opcoes.localizacao)
          localizacaoPendenteRef.current = { turnoId: turno.turno_id, momento: 'encerramento' };
        await servico.encerrar(
          pacienteId,
          {
            turno_id: turno.turno_id,
            reserva_id: reservaId,
            geracao_reserva: barreira.epoca,
            versao_esperada: versaoAtual,
            sintese_registro_id: registroId,
          },
          crypto.randomUUID(),
        );
        sinal?.throwIfAborted();
        await reconciliar();
        sinal?.throwIfAborted();
        if (pendenteRef.current) throw new Error('Encerramento ainda exige reconciliação');
        await registrarLocalizacaoPendente();
        sinal?.throwIfAborted();
        definirStatus('Turno encerrado com síntese publicada.');
      } catch (erro) {
        if (!sinal?.aborted) falhou(erro);
        throw erro;
      } finally {
        definirOcupada(false);
      }
    },
    [
      servico,
      pacienteId,
      opcoes.localizacao,
      solicitarRetornoDeFoco,
      definirOcupada,
      definirPendente,
      marcarTentativaTurno,
      reconciliar,
      registrarLocalizacaoPendente,
      revalidarAntesDeEncerrar,
      mostrar,
      falhou,
    ],
  );

  const turnoConfirmado = !consultaFalhou && !pendente && conteudo.tipo !== 'nenhum';
  const focouEncerramento = useRef(false);
  useEffect(() => {
    if (!encerramentoGuiado || !turnoConfirmado || !turnoAberto || focouEncerramento.current)
      return;
    focouEncerramento.current = true;
    alvoPassagem.current?.focus();
  }, [encerramentoGuiado, turnoConfirmado, turnoAberto]);

  if (perdido) return null;
  const confirmacaoDesabilitada =
    ocupada ||
    !permiteAbrir ||
    pendente ||
    editoresPendentes.execucao ||
    editoresPendentes.registro ||
    editoresPendentes.passagem;
  const escondeAbertura = !permiteAbrir || pendente;

  function enviar() {
    if (
      confirmacaoDesabilitada ||
      (!opcoes.confirmarAberturaNoBotao && !confirmacaoRef.current?.checked) ||
      !permiteAbrirRef.current ||
      pendenteRef.current ||
      execucaoPendenteRef.current ||
      registroPendenteRef.current ||
      passagemPendenteRef.current
    )
      return;
    solicitarRetornoDeFoco();
    void executar('Abrindo seu turno…', async () => {
      const sinal = controladorRef.current?.signal;
      let barreira = await servico.consultarBarreira(sinal);
      sinal?.throwIfAborted();
      if (canceladaDeOutroCaso(barreira, pacienteId)) {
        await reconciliar();
        barreira = await servico.consultarBarreira(sinal);
        sinal?.throwIfAborted();
      }
      if (barreira.reserva || barreira.resultado_pendente) {
        definirPendente(true);
        definirStatus('Existe uma operação pendente. Recupere antes de abrir outro turno.');
        return;
      }
      const turnoId = crypto.randomUUID();
      const reservaId = crypto.randomUUID();
      definirPendente(true);
      marcarTentativaTurno(true);
      limparConfirmacao();
      const reserva = await servico.reservar({
        epoca: barreira.epoca,
        reserva_id: reservaId,
        paciente_id: pacienteId,
        turno_id: turnoId,
        versao_esperada: 0,
      });
      sinal?.throwIfAborted();
      if (reserva.estado !== 'aberta') throw new Error('Reserva não confirmada');
      if (opcoes.localizacao) localizacaoPendenteRef.current = { turnoId, momento: 'abertura' };
      // Geração é a época recebida do servidor, conferida na reserva e no SQL de abertura.
      try {
        await servico.abrir(
          pacienteId,
          { turno_id: turnoId, reserva_id: reservaId, geracao_reserva: barreira.epoca },
          crypto.randomUUID(),
        );
      } catch (erro) {
        // Item 35, A6: abertura RECUSADA (conflito) não pode deixar a barreira presa e
        // travar o encerramento em outro caso. Reconcilia já, aqui no caso de origem.
        const codigo =
          erro && typeof erro === 'object' && 'codigo' in erro ? String(erro.codigo) : '';
        if (codigo !== 'conflito_versao' && codigo !== 'conflito_idempotencia') throw erro;
        sinal?.throwIfAborted();
        try {
          await reconciliar();
        } catch {
          throw erro;
        }
        if (pendenteRef.current) return;
        definirStatus(
          'A abertura foi recusada e nada ficou pendente. Se você tem um turno aberto em outro caso, encerre-o antes de abrir este.',
        );
        return;
      }
      sinal?.throwIfAborted();
      await reconciliar();
    });
  }

  return (
    <section data-turno-proprio className="meu-turno" aria-labelledby="meu-turno-titulo">
      <header className="meu-turno-cabecalho">
        <h3
          id="meu-turno-titulo"
          ref={tituloRef}
          tabIndex={-1}
          className="m-0 font-serifada text-secao"
        >
          Meu turno
        </h3>
        <Botao
          peso="discreto"
          aria-disabled={ocupada}
          aoAtivar={() =>
            void executar('Consultando seu turno…', () => carregar(undefined, false, true))
          }
        >
          Atualizar turno
        </Botao>
      </header>
      <Superficie className="meu-turno-resumo">
        <div className="meu-turno-estado">
          <h4 className="m-0 text-item">
            {turnoConfirmado && turnoVisivel?.situacao === 'encerrado'
              ? 'Último turno'
              : 'Turno neste caso'}
          </h4>
          {turnoConfirmado ? (
            <MarcaEstado tom={turnoAberto ? 'padrao' : 'contorno'}>
              {turnoAberto ? 'Aberto' : turnoVisivel ? 'Encerrado' : 'Sem turno aberto'}
            </MarcaEstado>
          ) : null}
        </div>
        {turnoConfirmado && opcoes.turnoParaEncerrar && !encerramentoGuiado ? (
          <p role="alert">O turno selecionado mudou. Confira o turno atual antes de encerrar.</p>
        ) : null}
        <Esqueleto ocupado={ocupada} className="meu-turno-confirmado">
          {turnoConfirmado && turnoVisivel ? <HorasDoTurno turno={turnoVisivel} /> : null}
          {turnoConfirmado && conteudo.tipo === 'vazio' ? (
            <p className="m-0 text-corpo">Você não tem turno aberto neste caso.</p>
          ) : null}
        </Esqueleto>
        {consultaFalhou && !pendente && !ocupada ? (
          <EstadoErro titulo="Turno indisponível" texto={status} />
        ) : null}
        {!consultaFalhou || pendente || ocupada ? (
          <p
            // biome-ignore lint/a11y/useSemanticElements: status anuncia consultas e confirmações fora dos formulários.
            role="status"
            className={`meu-turno-status${status === 'Consulta atualizada.' ? ' sr-only' : ''}`}
          >
            {status}
          </p>
        ) : null}
        {pendente && !ocupada ? (
          <div className="meu-turno-recuperacao">
            <MarcaEstado tom="contorno">Confirmação pendente</MarcaEstado>
          </div>
        ) : null}
        <div className="meu-turno-recuperacao" hidden={!pendente}>
          <Botao
            ref={recuperarRef}
            peso="principal"
            aria-disabled={ocupada || !pendente}
            aoAtivar={() => {
              solicitarRetornoDeFoco();
              void executar('Recuperando resultado…', reconciliar);
            }}
          >
            Recuperar operação pendente
          </Botao>
          {casoDaPendencia && casoDaPendencia !== pacienteId.toLowerCase() ? (
            <a href={`#paciente/${casoDaPendencia}/meu-turno`}>
              {nomeDaPendencia
                ? `Abrir o turno de ${nomeDaPendencia}`
                : 'Abrir o turno do caso de origem'}
            </a>
          ) : null}
        </div>
        <Formulario className="meu-turno-abertura" hidden={escondeAbertura} aoEnviar={enviar}>
          <label
            className="meu-turno-confirmacao"
            htmlFor="turno-proprio-confirmar"
            hidden={opcoes.confirmarAberturaNoBotao}
          >
            <input
              id="turno-proprio-confirmar"
              name="confirmar"
              type="checkbox"
              ref={confirmacaoRef}
              disabled={confirmacaoDesabilitada}
              defaultChecked={false}
              className="h-5 w-5 flex-none accent-primaria"
            />
            <span>Confirmo que desejo abrir meu turno neste caso.</span>
          </label>
          <Botao
            peso="principal"
            tipo="submit"
            hidden={escondeAbertura}
            disabled={confirmacaoDesabilitada || (!marcado && !opcoes.confirmarAberturaNoBotao)}
          >
            {opcoes.confirmarAberturaNoBotao ? 'Confirmar abertura do turno' : 'Abrir meu turno'}
          </Botao>
        </Formulario>
        {turnoConfirmado && permiteAbrir && editoresPendentes.passagem ? (
          <EstadoErro
            tom="atencao"
            titulo="Há um rascunho da passagem do turno encerrado."
            texto="Revise a cópia local para liberar a abertura de outro turno."
            acao={<Botao aoAtivar={abrirPassagem}>Resolver rascunho da passagem</Botao>}
          />
        ) : null}
        {turnoConfirmado && permiteAbrir && editoresPendentes.registro ? (
          <EstadoErro
            tom="atencao"
            titulo="Há uma edição de registro pendente."
            texto="Resolva a edição do registro para abrir outro turno."
            acao={<Botao aoAtivar={() => alvoRegistro.current?.focus()}>Ir ao registro</Botao>}
          />
        ) : null}
        {turnoConfirmado && permiteAbrir && editoresPendentes.execucao ? (
          <EstadoErro
            tom="atencao"
            titulo="Há uma edição de execução pendente."
            texto="Resolva a edição de execução para abrir outro turno."
          />
        ) : null}
      </Superficie>
      {turnoConfirmado && turnoAberto ? (
        leituraPassagem.estado === 'consultando' ? (
          <output className="meu-turno-status">Consultando a passagem anterior…</output>
        ) : leituraPassagem.estado === 'indisponivel' ? (
          <EstadoErro
            titulo="Passagem anterior indisponível"
            texto="Use Atualizar turno para consultar novamente."
          />
        ) : leituraPassagem.estado === 'pendente' ? (
          <EstadoErro
            tom="atencao"
            titulo="Passagem anterior pendente de ciência"
            texto={`${leituraPassagem.autor} · Turno iniciado em ${leituraPassagem.inicio}.`}
          />
        ) : null
      ) : null}
      <div className="meu-turno-atalhos" hidden={!turnoConfirmado}>
        {turnoVisivel && opcoes.renderizarDiario ? (
          <Botao
            peso={turnoAberto ? 'principal' : 'secundario'}
            aria-controls="meu-turno-diario"
            aria-expanded={diarioAbertoPara === chaveContexto}
            aria-disabled={ocupada}
            aoAtivar={() => {
              flushSync(() => definirDiarioAbertoPara(chaveContexto));
              alvoDiario.current?.focus();
            }}
          >
            <NotebookPen aria-hidden="true" size={18} />
            {turnoAberto ? 'Preencher diário do plantão' : 'Ver ficha do plantão'}
          </Botao>
        ) : null}
        {turnoVisivel ? (
          <Botao
            aria-controls="meu-turno-registro"
            aria-expanded={registroAbertoPara === chaveContexto}
            aria-disabled={ocupada}
            aoAtivar={() => {
              flushSync(() => definirRegistroAbertoPara(chaveContexto));
              alvoRegistro.current?.focus();
            }}
          >
            <NotebookPen aria-hidden="true" size={18} />
            {turnoAberto ? 'Registrar turno' : 'Ver registro do turno'}
          </Botao>
        ) : null}
        {opcoes.renderizarExecucao ? (
          <Botao
            peso={turnoAberto && !opcoes.renderizarDiario ? 'principal' : 'secundario'}
            aria-controls="meu-turno-execucao"
            aria-expanded={execucaoAberta}
            aria-disabled={ocupada}
            aoAtivar={() => {
              flushSync(() => definirExecucaoAbertaPara(chaveContexto));
              alvoExecucao.current?.focus();
            }}
          >
            <ListChecks aria-hidden="true" size={18} />
            {turnoAberto ? 'Registrar atividade' : 'Consultar execução'}
          </Botao>
        ) : null}
        {turnoVisivel ? (
          <div className="col-span-full flex min-w-0 items-center gap-sistema-2">
            <Botao
              className="min-w-0 grow"
              aria-controls="meu-turno-passagem"
              aria-expanded={passagemVisivel}
              aria-disabled={ocupada}
              aoAtivar={abrirPassagem}
            >
              <NotebookPen aria-hidden="true" size={18} />
              {turnoAberto ? 'Passagem e encerramento' : 'Ver passagem do turno'}
            </Botao>
            {turnoAberto ? (
              <DicaContextual dica="passagemTurno" rotulo="Passagem e encerramento" />
            ) : null}
          </div>
        ) : null}
        {turnoAberto ? (
          <p className="meu-turno-nota">
            Publique o resumo para o próximo turno antes de encerrar.
          </p>
        ) : null}
      </div>
      <section
        id="meu-turno-registro"
        ref={alvoRegistro}
        tabIndex={-1}
        aria-label="Registro de turno"
        hidden={!turnoConfirmado || registroAbertoPara !== chaveContexto}
        inert={ocupada}
      >
        {turnoVisivel && registroAbertoPara === chaveContexto ? (
          <RegistroTurnoTela
            key={turnoVisivel.turno_id}
            turnoId={turnoVisivel.turno_id}
            pacienteId={pacienteId}
            aberto={turnoAberto}
            contexto={
              <div className="meu-turno-registro-contexto">
                {nomeCaso ? <strong>{nomeCaso}</strong> : null}
                <p>
                  <time dateTime={turnoVisivel.aberto_em}>
                    {dataDoTurno.format(new Date(turnoVisivel.aberto_em))}
                  </time>
                  {' · '}
                  <HoraRegistrada instante={turnoVisivel.aberto_em} mesmaData />
                  {' – '}
                  {turnoVisivel.encerrado_em ? (
                    <HoraRegistrada
                      instante={turnoVisivel.encerrado_em}
                      mesmaData={
                        dataDoTurno.format(new Date(turnoVisivel.aberto_em)) ===
                        dataDoTurno.format(new Date(turnoVisivel.encerrado_em))
                      }
                    />
                  ) : (
                    'Em aberto'
                  )}
                </p>
              </div>
            }
            acompanharRevalidacao={acompanharRegistro}
            revalidarTurno={revalidarTurnoDoRegistro}
            servico={servico}
            alteracaoPendente={alteracaoRegistro}
            acessoPerdido={acessoPerdidoRegistro}
          />
        ) : null}
      </section>
      {opcoes.renderizarDiario ? (
        <section
          id="meu-turno-diario"
          ref={alvoDiario}
          tabIndex={-1}
          aria-label="Diário do plantão"
          hidden={!turnoConfirmado || diarioAbertoPara !== chaveContexto}
          inert={ocupada}
        >
          {turnoVisivel && diarioAbertoPara === chaveContexto
            ? opcoes.renderizarDiario(turnoVisivel, alteracaoDiario, revalidarTurnoDoDiario)
            : null}
        </section>
      ) : null}
      <section
        id="meu-turno-execucao"
        ref={alvoExecucao}
        tabIndex={-1}
        aria-label="Execução do cuidado"
        hidden={!turnoConfirmado || !execucaoAberta}
        inert={ocupada}
      >
        {execucaoAberta && conteudo.tipo !== 'nenhum' ? (
          <Superficie className="max-[374px]:[&>div]:px-sistema-2">
            <div key={turnoVisivel?.turno_id ?? 'sem-turno'}>
              {opcoes.renderizarExecucao?.(turnoVisivel, alteracaoExecucao, acompanharExecucao)}
            </div>
          </Superficie>
        ) : null}
      </section>
      <section
        id="meu-turno-passagem"
        ref={alvoPassagem}
        tabIndex={-1}
        aria-labelledby="meu-turno-passagem-titulo"
        hidden={!turnoConfirmado || !passagemVisivel || !turnoVisivel}
        inert={ocupada}
        onFocusCapture={() => {
          if (passagemVisivel && !passagemAberta) definirPassagemAbertaPara(chaveContexto);
        }}
      >
        {turnoVisivel && (passagemAberta || (turnoAberto && turnoConfirmado)) ? (
          <Superficie className="meu-turno-passagem">
            <h3 id="meu-turno-passagem-titulo" className="m-0 font-serifada text-secao">
              Passagem de cuidado
            </h3>
            <PassagemTurnoTela
              key={turnoVisivel.turno_id}
              pacienteId={pacienteId}
              turno={turnoVisivel}
              servico={servico}
              encerramentoGuiado={encerramentoGuiado}
              opcoes={{
                acessoPerdido: (erro) => fora((alvo) => alvo.acessoPerdido(erro)),
                alteracaoPendente: alteracaoPassagem,
                acompanharRevalidacao: acompanharPassagem,
                informarLeitura: definirLeituraPassagem,
                encerrar: (registroId) => encerrarTurno(turnoVisivel, registroId),
              }}
            />
          </Superficie>
        ) : null}
      </section>
      {turnoConfirmado && turnoAberto && turnoVisivel ? (
        <p className="meu-turno-nota">
          Duração prevista de {turnoVisivel.parametros.duracao_padrao_minutos} minutos. Tolerância
          de atraso de {turnoVisivel.parametros.tolerancia_atraso_minutos} minutos.
        </p>
      ) : null}
      <div hidden={!turnoConfirmado} inert={ocupada}>
        {opcoes.painelLocalizacao}
      </div>
    </section>
  );
}
