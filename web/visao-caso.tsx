import { nomeConta, rotuloExibicao } from './rotulo-exibicao.js';
import { ContatosVisao } from './contatos-visao.js';
import { MensagensDoCaso } from './mensagens-do-caso.js';
import { RelatoriosCoordenacao } from './relatorios-coordenacao.js';
import type { ServicoExportacao } from './exportacao.js';
import { DicaContextual } from './componentes/ui/dica-contextual.js';
import { areaContatoCoordenacao } from '../packages/contracts/src/contato-coordenacao.js';
import { EvolucoesObjetivos, type FonteEvolucaoObjetivos } from './registrar-evolucao-objetivo.js';
import { ProgressoVisao } from './progresso-visao.js';
import { Plus } from 'lucide-react';
import {
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { Anamnese, RespostaAnamnese } from '../packages/contracts/src/anamnese.js';
import type { ElementoContexto } from '../packages/contracts/src/contexto-cuidado.js';
import type { RelatosEquipe } from '../packages/contracts/src/ficha-equipe.js';
import type { ItemLinhaTempo } from '../packages/contracts/src/linha-tempo.js';
import type { PacienteEdicao } from '../packages/contracts/src/cadastro.js';
import {
  avisoSinalOperacional,
  rotulosEstadoSinal,
  rotulosTipoPendencia,
  type SinalOperacional,
} from '../packages/contracts/src/pendencia.js';
import type { ResponsaveisTarefas } from '../packages/contracts/src/tarefa-atribuicao.js';
import type { RegistroTarefaCuidado as RegistroTarefa } from '../packages/contracts/src/tarefa-cuidado.js';
import {
  descreverResponsavel,
  rotulosSituacao,
  type ResponsavelOpcao,
} from './acompanhamento-caso.js';
import { exigeNovoAcesso, mensagemFalha, semPermissao } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { classesBotao } from './componentes/ui/botao.js';
import { dataDeInstante } from './datas.js';
import './estilos/tema.css';
import './estilos/visao-caso.css';
import { type AcaoFichaEquipe, hashFicha, iniciais, type PacienteFicha } from './ficha-paciente.js';
import type { ServicoLinhaTempo } from './linha-tempo.js';
import type { ServicoRedeCuidado } from './rede-cuidado.js';
import { rotuloTipoPessoa } from '../packages/contracts/src/rede-cuidado.js';
import type { ServicoDocumentos } from './servico-documentos-http.js';
import type { ObjetivoAtual, Pagina, ServicoPlanoCuidado } from './plano-cuidado.js';
import type { ServicoTarefasCuidado } from './tarefas-cuidado.js';

/** Leituras guardadas por sessão (`consultas.ts`, até 60 s). A volta à Visão mostra o que
 *  cada bloco já leu, recuado pelo `Esqueleto`, enquanto relê — nada deixa de ir ao
 *  servidor, e uma falha descarta o guardado. Ausente, o bloco consulta como antes. */
export type LeiturasGuardadas = {
  ler<T>(
    recurso: readonly string[],
    consultar: (sinal: AbortSignal) => Promise<T>,
    gcTime?: number,
    sinal?: AbortSignal,
  ): Promise<T>;
  lido<T>(recurso: readonly string[]): T | undefined;
};

/** Fontes consultadas pela visão. Fonte ausente significa que o perfil não a lê: o bloco nem aparece. */
export type FontesVisaoCaso = {
  contexto?: {
    consultar(pacienteId: string, sinal: AbortSignal): Promise<readonly ElementoContexto[]>;
  };
  relatos?: (pacienteId: string, sinal: AbortSignal) => Promise<RelatosEquipe>;
  objetivos?: Pick<ServicoPlanoCuidado, 'consultarObjetivos' | 'consultarCatalogo'>;
  linhaTempo?: Pick<ServicoLinhaTempo, 'consultar'>;
  documentos?: Pick<ServicoDocumentos, 'consultar'>;
  rede?: {
    consultar(pacienteId: string, sinal?: AbortSignal): ReturnType<ServicoRedeCuidado['consultar']>;
  };
  tarefas?: Pick<ServicoTarefasCuidado, 'consultarTarefas'> & {
    consultarResponsaveis?: (
      pacienteId: string,
      sinal: AbortSignal,
    ) => Promise<ResponsaveisTarefas>;
  };
  anamnese?: {
    consultarAnamnese(pacienteId: string, sinal?: AbortSignal): Promise<Anamnese | null>;
    confirmarRecusaIsolada?: () => Promise<boolean>;
  };
  /** Só o Administrador: situação e responsável vêm da leitura de edição, que o servidor nega aos demais. */
  situacao?: {
    consultarPaciente(pacienteId: string): Promise<PacienteEdicao>;
    listarResponsaveis?: () => Promise<ResponsavelOpcao[]>;
  };
  /** FR-006: pendências, próxima revisão e data da última mudança do caso. As três vinham
   * anunciadas como indisponíveis; agora têm fonte real no sinal operacional do caso. */
  pendencias?: { consultar(pacienteId: string, sinal: AbortSignal): Promise<SinalOperacional> };
};

const ordemPrioridade = { alta: 0, media: 1, baixa: 2 };
const LIMITE_PREVIA = 5;
const fontesHistorico: Record<ItemLinhaTempo['fonte'], string> = {
  diario: 'Diário',
  documento: 'Documento',
  anamnese: 'Anamnese',
  saude: 'Saúde',
  contexto: 'Rotina e recursos',
  rede: 'Rede de cuidado',
  situacao: 'Situação do caso',
  objetivo: 'Objetivo',
  tarefa: 'Tarefa',
  encaminhamento: 'Encaminhamento',
  orientacao: 'Orientação',
  pendencia: 'Pendência',
};

const tiposHistorico: Record<ItemLinhaTempo['tipo_evento'], string> = {
  registro: 'Registro',
  atualizacao: 'Atualização',
  retificacao: 'Retificação',
  rascunho: 'Rascunho',
};

const estadosDocumento = {
  disponivel: 'Disponível',
  indisponivel: 'Indisponível',
  removido: 'Removido',
};
const OBJETIVOS_ENCERRADOS = new Set(['atingido', 'encerrado']);

function dataCivil(valor: string): string {
  const [ano, mes, dia] = valor.split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : valor;
}

function dataDoRegistro(instante: string): string {
  const data = dataDeInstante(instante);
  return data ? `Registrado em ${data}` : 'Data de registro indisponível';
}

// A prévia usa apenas metadados. Tarefas criadas em série ocupam uma linha
// sem misturar datas, audiências, autores ou registros indisponíveis.
function agruparRegistros(itens: readonly ItemLinhaTempo[]) {
  const grupos: { item: ItemLinhaTempo; quantidade: number }[] = [];
  for (const item of itens) {
    const grupo = grupos.at(-1);
    const anterior = grupo?.item;
    const data = dataDeInstante(item.registrado_em);
    if (
      grupo &&
      anterior &&
      data &&
      item.fonte === 'tarefa' &&
      anterior.fonte === item.fonte &&
      item.tipo_evento === 'registro' &&
      anterior.tipo_evento === item.tipo_evento &&
      !item.aconteceu_em &&
      !anterior.aconteceu_em &&
      !item.area &&
      !anterior.area &&
      item.autor_usuario_id === anterior.autor_usuario_id &&
      item.audiencia === anterior.audiencia &&
      item.detalhe.estado !== 'indisponivel' &&
      anterior.detalhe.estado !== 'indisponivel' &&
      dataDeInstante(anterior.registrado_em) === data
    )
      grupo.quantidade += 1;
    else grupos.push({ item, quantidade: 1 });
  }
  return grupos;
}

function maisRecente(instantes: (string | undefined)[]): string | undefined {
  return instantes
    .filter((valor): valor is string => Boolean(dataDeInstante(valor)))
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0];
}

/** O que `desenhar` devolve: o conteúdo do bloco e, quando existem, o aviso e a data. */
type Corpo = { conteudo: ReactNode; aviso?: string; atualizadoEm?: string };

/** Seção da ficha onde o bloco tem a leitura completa (decisão de design 4: toda leitura
 *  de FR-006 oferece acesso à origem). `rotulo` repete o texto do `SecaoFicha`
 *  correspondente em `secoesDaFicha` (`web/main.ts`); os dois não são o mesmo módulo de
 *  propósito, então renomear uma aba lá exige atualizar o rótulo aqui também. */
type Origem = { secao: string; rotulo: string; acao?: string };

type PlanoDaVisao = Pagina<ObjetivoAtual & { data?: string }>;

function dadosDaAbertura(registro: Anamnese | null) {
  // O roteiro legado também circula com o marcador literal da base de demonstração.
  // Não procure por sufixo ou pelo campo isolado: outros trechos podem repetir o mesmo nome.
  const localizar = (secao: string) =>
    registro?.secoes.find((item) => item.id === secao) ??
    registro?.secoes.find((item) => item.id === `[TESTE] ${secao}`);
  const resposta = (secao: string, campo: string) =>
    localizar(secao)?.respostas.find((item) => item.campo === campo);
  const demanda = resposta('Identificação e contexto', 'Demanda');
  const anterior = resposta('Motivo e expectativa', 'O que trouxe a família');
  const motivo =
    demanda?.estado === 'informado' || anterior?.estado !== 'informado'
      ? (demanda ?? anterior)
      : anterior;
  const sintese = ['Prioridades', 'Objetivos', 'Necessidades']
    .map((campo) => resposta('Síntese e prioridades', campo))
    .find((item) => item?.estado === 'informado');
  const secaoMotivo = localizar(
    motivo === demanda ? 'Identificação e contexto' : 'Motivo e expectativa',
  )?.id;
  const secaoSintese = localizar('Síntese e prioridades')?.id;
  const resumo = resposta('Síntese do case manager', 'Resumo');
  const alertas = resposta('Síntese do case manager', 'Alertas');
  return { motivo, secaoMotivo, sintese, secaoSintese, resumo, alertas };
}

function ausenciaDaResposta(resposta: RespostaAnamnese | undefined): string {
  switch (resposta?.estado) {
    case 'desconhecido':
      return 'Desconhecido.';
    case 'nao_se_aplica':
      return 'Não se aplica.';
    case 'pendente':
      return 'A completar.';
    default:
      return 'Ainda não registrado.';
  }
}

function CampoVisao({
  rotulo,
  children,
  origem,
}: {
  rotulo: string;
  children: ReactNode;
  origem?: ReactNode;
}) {
  return (
    <>
      <dt className="text-controle font-semibold">{rotulo}</dt>
      <dd className="m-0 max-w-texto whitespace-pre-wrap text-corpo">{children}</dd>
      {origem ? <dd className="m-0 text-meta text-sistema-texto-secundario">{origem}</dd> : null}
    </>
  );
}

/** Lista de leitura do bloco. Cada item é UMA frase, não uma linha de colunas: as provas
 *  afirmam a frase inteira contígua, e quem lê também a lê assim. */
function ListaDeLeitura({ itens }: { itens: readonly string[] }) {
  return (
    <ul className="m-0 grid min-w-0 list-disc gap-1 pl-5">
      {itens.map((item) => (
        <li key={item} className="min-w-0 wrap-anywhere text-corpo">
          {item}
        </li>
      ))}
    </ul>
  );
}

function MolduraBloco({
  id,
  titulo,
  origem,
  pacienteId,
  acao,
  alvo,
  children,
}: {
  id: string;
  titulo: string;
  origem?: Origem;
  pacienteId: string;
  acao?: ReactNode;
  alvo?: Ref<HTMLElement>;
  children: ReactNode;
}) {
  return (
    <section ref={alvo} data-bloco={id} className="visao-caso-regiao">
      <div className="visao-caso-titulo flex min-w-0 flex-wrap items-center justify-between gap-x-sistema-3">
        <h3 className="m-0 min-w-0 wrap-anywhere font-serifada text-secao">{titulo}</h3>
        {origem ? (
          <a
            href={hashFicha(pacienteId, origem.secao)}
            data-atalho-da-visao
            className={classesBotao({ peso: 'discreto', className: 'max-w-full px-sistema-2' })}
          >
            {origem.acao ?? `Ver em ${origem.rotulo}`}
          </a>
        ) : null}
      </div>
      <div className="grid min-w-0 gap-sistema-3">
        {children}
        {acao}
      </div>
    </section>
  );
}

type Fase<T> =
  | { fase: 'carregando' }
  | { fase: 'pronto'; dados: T; confirmado?: true }
  | { fase: 'erro'; erro: unknown };

function estadoDoCampo(estado?: Fase<unknown>): string {
  if (!estado || (estado.fase === 'erro' && semPermissao(estado.erro)))
    return 'Indisponível para este acesso.';
  if (estado.fase === 'carregando') return 'Conferindo…';
  return 'Serviço temporariamente indisponível.';
}

function MotivoEFoco({
  estado,
  destinoFoco,
}: {
  estado?: Fase<Anamnese | null>;
  destinoFoco?: (alvo: HTMLDivElement | null) => void;
}) {
  const dados = estado?.fase === 'pronto' ? dadosDaAbertura(estado.dados) : undefined;
  const motivo = dados?.motivo;
  const sintese = dados?.sintese;
  const usarPlano = destinoFoco && estado?.fase !== 'carregando' && !sintese;

  return (
    <dl className="visao-caso-motivo-foco">
      <div>
        <CampoVisao
          rotulo="O que motivou o acompanhamento?"
          origem={
            dados?.secaoMotivo && motivo?.estado === 'informado' ? (
              <>
                <span>
                  {rotuloExibicao(dados.secaoMotivo)} · {motivo.campo}
                </span>
                <span className="block">
                  Fonte: {rotuloExibicao(motivo.fonte ?? 'Não informada')} ·{' '}
                  <time dateTime={motivo.data}>{dataCivil(motivo.data)}</time>
                </span>
              </>
            ) : undefined
          }
        >
          {motivo?.estado === 'informado'
            ? motivo.valor
            : dados
              ? ausenciaDaResposta(motivo)
              : estadoDoCampo(estado)}
        </CampoVisao>
      </div>
      {usarPlano ? (
        <div ref={destinoFoco} />
      ) : (
        <div>
          <CampoVisao
            rotulo="O que queremos alcançar agora?"
            origem={
              sintese
                ? `${rotuloExibicao(dados?.secaoSintese ?? 'Anamnese')} · ${sintese.campo}`
                : dados
                  ? 'A equipe pode registrar as prioridades na Síntese da Anamnese.'
                  : undefined
            }
          >
            {sintese?.valor ?? (dados ? 'Ainda não registrado na Síntese.' : estadoDoCampo(estado))}
          </CampoVisao>
        </div>
      )}
      {dados?.resumo?.estado === 'informado' ? (
        <div>
          <CampoVisao
            rotulo="Como a Case Manager resume o caso?"
            origem="Anamnese · Síntese do case manager"
          >
            {dados.resumo.valor}
          </CampoVisao>
        </div>
      ) : null}
      {dados?.alertas?.estado === 'informado' ? (
        <div>
          <CampoVisao rotulo="O que exige atenção?" origem="Anamnese · Síntese do case manager">
            {dados.alertas.valor}
          </CampoVisao>
        </div>
      ) : null}
    </dl>
  );
}

function FocoDoPlano({
  estado,
  pacienteId,
  tentarNovamente,
}: {
  estado: Fase<PlanoDaVisao>;
  pacienteId: string;
  tentarNovamente: () => void;
}) {
  if (estado.fase !== 'pronto' || !estado.confirmado) {
    return (
      <CampoVisao
        rotulo="O que queremos alcançar agora?"
        origem={
          estado.fase === 'erro' && !semPermissao(estado.erro) ? (
            <Botao peso="discreto" aoAtivar={tentarNovamente}>
              Tentar ler o Plano novamente
            </Botao>
          ) : undefined
        }
      >
        {estadoDoCampo(estado.fase === 'pronto' ? { fase: 'carregando' } : estado)}
      </CampoVisao>
    );
  }
  const emAndamento = estado.dados.itens.find(({ objetivo }) => objetivo.estado === 'em andamento');
  return (
    <CampoVisao
      rotulo="O que queremos alcançar agora?"
      origem={
        <a href={hashFicha(pacienteId, 'plano')} data-atalho-da-visao>
          {emAndamento ? 'Objetivo em andamento no Plano de cuidado' : 'Ver Plano de cuidado'}
        </a>
      }
    >
      {emAndamento ? (
        rotuloExibicao(emAndamento.objetivo.descricao)
      ) : (
        <>
          <span>Nenhum objetivo em andamento nesta consulta.</span> O foco aparece aqui quando há um
          objetivo em andamento no Plano.
        </>
      )}
    </CampoVisao>
  );
}

function ProximosPassos({
  pacienteId,
  tarefas,
  aoAbrirTarefa,
  consultar,
  confirmarVinculoFonte,
  aoPerderAcesso,
}: {
  pacienteId: string;
  tarefas: RegistroTarefa[];
  aoAbrirTarefa?: (tarefaId: string) => void;
  consultar: NonNullable<FontesVisaoCaso['tarefas']>['consultarResponsaveis'];
  confirmarVinculoFonte: ((sinal: AbortSignal) => Promise<unknown>) | undefined;
  aoPerderAcesso: (erro: unknown) => void;
}) {
  // Uma leitura por lista confirmada. Os prazos continuam disponíveis enquanto chegam os nomes.
  const [equipe, definirEquipe] = useState<ResponsaveisTarefas | null>();
  useEffect(() => {
    if (!consultar) return;
    const controle = new AbortController();
    const { signal } = controle;
    consultar(pacienteId, signal).then(
      (dados) => {
        if (!signal.aborted) definirEquipe(dados);
      },
      async (erro: unknown) => {
        if (signal.aborted) return;
        definirEquipe(null);
        if (semPermissao(erro) && confirmarVinculoFonte) {
          try {
            await confirmarVinculoFonte(signal);
          } catch (falha) {
            if (!signal.aborted && exigeNovoAcesso(falha)) aoPerderAcesso(falha);
          }
          return;
        }
        if (exigeNovoAcesso(erro)) aoPerderAcesso(erro);
      },
    );
    return () => controle.abort();
  }, [consultar, pacienteId, confirmarVinculoFonte, aoPerderAcesso]);

  return (
    <ul className="visao-caso-lista">
      {tarefas.map(({ tarefa_id, tarefa }) => {
        const atribuicao = equipe?.atribuicoes.find((item) => item.tarefa_id === tarefa_id);
        const conta =
          atribuicao && equipe?.contas.find((p) => p.id === atribuicao.responsavel_usuario_id);
        const nome = atribuicao
          ? conta && equipe
            ? nomeConta(conta, equipe.contas)
            : 'Conta da equipe'
          : equipe === null
            ? undefined
            : tarefa.responsavel;
        return (
          <li key={tarefa_id}>
            {aoAbrirTarefa ? (
              <button
                type="button"
                className="col-span-full flex min-h-11 min-w-0 cursor-pointer flex-wrap items-center justify-between gap-sistema-2 text-left text-sistema-acao"
                onClick={() => aoAbrirTarefa(tarefa_id)}
              >
                <strong className="min-w-0 wrap-anywhere underline underline-offset-4">
                  {rotuloExibicao(tarefa.descricao)}
                </strong>
                <span className="text-controle">Atualizar tarefa</span>
              </button>
            ) : (
              <strong className="col-span-full">{rotuloExibicao(tarefa.descricao)}</strong>
            )}
            <span className="visao-caso-prazo text-meta">
              Prazo: <time dateTime={tarefa.prazo}>{dataCivil(tarefa.prazo)}</time>
            </span>
            <span className="text-meta" data-prioridade={tarefa.prioridade}>
              Prioridade {tarefa.prioridade === 'media' ? 'média' : tarefa.prioridade}
            </span>
            <MarcaEstado tom="suave" className="justify-self-start">
              {tarefa.estado === 'pendente' ? 'Pendente' : 'Em andamento'}
            </MarcaEstado>
            <span className="col-span-full text-meta text-sistema-texto-secundario">
              {nome
                ? atribuicao
                  ? `Responsável: ${rotuloExibicao(nome)}`
                  : `Responsável informado: ${rotuloExibicao(nome)}`
                : equipe
                  ? 'Nenhuma conta recebeu esta tarefa'
                  : 'Consulte o responsável em Tarefas'}
              {atribuicao && !atribuicao.com_acesso ? ' (sem acesso ao caso)' : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Sem `scrollend` no navegador, a rolagem conta como parada depois deste silêncio (ms). */
const PARADA_DA_ROLAGEM_MS = 150;
/** Com `scrollend`, reserva para quando ele não vem depois de um `scroll` (ms). */
const PARADA_DE_RESERVA_MS = 1000;

function previaDoContexto(itens: readonly ElementoContexto[]): Corpo | null {
  // A ordem é a da fonte. O documento não identifica autoria ou data por elemento.
  const importante = itens.find((item) => item.categoria === 'importante_para_paciente');
  const rotina = itens.find((item) => item.categoria === 'rotina');
  const recursos = itens.find((item) => item.categoria === 'recursos');
  if (!importante && !rotina && !recursos) return null;

  return {
    conteudo: (
      <dl className="m-0 grid min-w-0 gap-sistema-3">
        {importante ? (
          <div>
            <CampoVisao rotulo="O que importa para a pessoa?">{importante.descricao}</CampoVisao>
          </div>
        ) : null}
        {rotina || recursos ? (
          <div>
            <dt className="text-meta font-semibold">Como é o dia a dia e que apoio já existe?</dt>
            {rotina ? <dd className="m-0 text-corpo">Rotina: {rotina.descricao}</dd> : null}
            {recursos ? <dd className="m-0 text-corpo">Recursos: {recursos.descricao}</dd> : null}
          </div>
        ) : null}
      </dl>
    ),
  };
}

/** Cada bloco mantém consulta, cancelamento e recuperação próprios. */
function Bloco<T>({
  id,
  titulo,
  origem,
  pacienteId,
  consultar,
  desenhar,
  somenteComDados,
  acao,
  aoPerderAcesso,
  confirmarRecusaIsolada,
  confirmarVinculoFonte,
  aoRecusarFonte,
  guardadas,
  abertura,
  previa,
}: {
  id: string;
  titulo: string;
  origem?: Origem;
  pacienteId: string;
  consultar: (sinal: AbortSignal) => Promise<T>;
  desenhar: (dados: T, confirmado: boolean) => Corpo | null;
  somenteComDados?: boolean;
  acao?: ReactNode;
  aoPerderAcesso: (erro: unknown) => void;
  confirmarRecusaIsolada?: () => Promise<boolean>;
  confirmarVinculoFonte?: (sinal: AbortSignal) => Promise<unknown>;
  aoRecusarFonte?: () => void;
  guardadas?: LeiturasGuardadas;
  abertura?: (estado: Fase<T>) => ReactNode;
  /** Uma prévia no topo antecipa a mesma leitura do bloco, com a mesma nova tentativa. */
  previa?: {
    alvo: HTMLElement | null;
    desenhar: (estado: Fase<T>, tentarNovamente: () => void) => ReactNode;
  };
}) {
  const [tentativa, definirTentativa] = useState(0);
  const [recurso] = useState(() => ['visao', pacienteId, id] as const);
  const [estado, definirEstado] = useState<Fase<T>>(() => {
    const lido = guardadas?.lido<T>(recurso);
    return lido === undefined ? { fase: 'carregando' } : { fase: 'pronto', dados: lido };
  });
  const [atualizando, definirAtualizando] = useState(false);
  // Documentos confirma logo a audiência da aba. Os demais blocos, inclusive os
  // que mostram uma resposta guardada, consultam ao entrar na área visível.
  const [naVista, definirNaVista] = useState(
    () => aoRecusarFonte !== undefined || typeof IntersectionObserver === 'undefined',
  );
  const sentinela = useRef<HTMLElement>(null);
  const antecipar = Boolean(previa?.alvo);
  // O bloco que já nasce na vista lê antes da primeira pintura, sem esperar o observador.
  useLayoutEffect(() => {
    const alvo = sentinela.current;
    if (!naVista && (antecipar || (alvo && alvo.getBoundingClientRect().top < window.innerHeight)))
      definirNaVista(true);
  }, [antecipar, naVista]);
  useEffect(() => {
    if (naVista) return;
    const alvo = sentinela.current;
    if (!alvo) return;
    // Privacidade (caso aberto de passagem não lê o que não foi mostrado): durante uma
    // rolagem em curso nada é lido. Quando a rolagem para, o bloco lê se está na vista ou se
    // a rolagem o deixou acima dela (salto ao fim, tecla End, link, rolagem rápida), caminho
    // em que ele vai de abaixo para acima sem cruzar a vista e o observador nunca avisaria.
    // Sem rolagem (a página assenta e empurra o bloco para a vista), o observador avisa.
    let rolando = false;
    let parada: ReturnType<typeof setTimeout> | undefined;
    const conferir = () => {
      if (alvo.getBoundingClientRect().top < window.innerHeight) definirNaVista(true);
    };
    const parou = () => {
      clearTimeout(parada);
      rolando = false;
      conferir();
    };
    const comScrollend = 'onscrollend' in window;
    const rolou = () => {
      rolando = true;
      clearTimeout(parada);
      // Com `scrollend`, o prazo longo é só reserva para um `scroll` sem fim anunciado (ajuste
      // de âncora): a rolagem nunca fica marcada como em curso para sempre.
      parada = setTimeout(parou, comScrollend ? PARADA_DE_RESERVA_MS : PARADA_DA_ROLAGEM_MS);
    };
    window.addEventListener('scroll', rolou, { passive: true });
    if (comScrollend) window.addEventListener('scrollend', parou, { passive: true });
    const observador = new IntersectionObserver((entradas) => {
      if (!rolando && entradas.some((entrada) => entrada.isIntersecting)) definirNaVista(true);
    });
    observador.observe(alvo);
    return () => {
      clearTimeout(parada);
      window.removeEventListener('scroll', rolou);
      window.removeEventListener('scrollend', parou);
      observador.disconnect();
    };
  }, [naVista]);
  const guardadasAgora = useRef(guardadas);
  guardadasAgora.current = guardadas;

  /* As três funções mudam de identidade a cada render do pai; guardá-las em referência
     mantém o efeito preso à TENTATIVA, que é o que de fato deve recarregar o bloco. */
  const consultarAgora = useRef(consultar);
  consultarAgora.current = consultar;
  const perderAcesso = useRef(aoPerderAcesso);
  perderAcesso.current = aoPerderAcesso;
  const confirmarAgora = useRef(confirmarRecusaIsolada);
  confirmarAgora.current = confirmarRecusaIsolada;
  const confirmarVinculo = useRef(confirmarVinculoFonte);
  confirmarVinculo.current = confirmarVinculoFonte;
  const recusarFonte = useRef(aoRecusarFonte);
  recusarFonte.current = aoRecusarFonte;

  // `tentativa` é o GATILHO de recarga do bloco (o botão "Tentar novamente" a incrementa) e
  // distingue a primeira leitura, que mantém o guardado à vista, das novas tentativas.
  useEffect(() => {
    if (!naVista) return;
    const controle = new AbortController();
    // Com o guardado à vista (só na montagem), ele fica, recuado; nova tentativa esvazia.
    definirEstado((anterior) =>
      tentativa === 0 && anterior.fase === 'pronto' ? anterior : { fase: 'carregando' },
    );
    definirAtualizando(true);
    const guardar = guardadasAgora.current;
    const consultarBloco = (sinal = controle.signal) =>
      Promise.resolve().then(() => {
        sinal.throwIfAborted();
        return consultarAgora.current(sinal);
      });
    (guardar ? guardar.ler(recurso, consultarBloco, undefined, controle.signal) : consultarBloco())
      .finally(() => {
        if (!controle.signal.aborted) definirAtualizando(false);
      })
      .then(
        (dados) => {
          if (controle.signal.aborted) return;
          // `flushSync` porque o contrato que estamos preservando é síncrono: quem monta a
          // visão e lê a raiz logo depois — `main.ts` e as provas de tela — não espera o
          // agendador do React. Sem isto a pintura cairia numa macrotarefa posterior.
          flushSync(() => definirEstado({ fase: 'pronto', dados, confirmado: true }));
        },
        async (erro: unknown) => {
          if (controle.signal.aborted) return;
          if (semPermissao(erro) && confirmarVinculo.current) {
            // A fonte já recusou esta leitura. Remova qualquer dado retido durante a confirmação.
            flushSync(() => definirEstado({ fase: 'carregando' }));
            try {
              await confirmarVinculo.current(controle.signal);
            } catch (falha) {
              if (controle.signal.aborted) return;
              if (exigeNovoAcesso(falha)) {
                perderAcesso.current(falha);
                return;
              }
              flushSync(() => definirEstado({ fase: 'erro', erro: falha }));
              return;
            }
            if (!controle.signal.aborted) {
              flushSync(() => definirEstado({ fase: 'erro', erro }));
              recusarFonte.current?.();
            }
            return;
          }
          if (exigeNovoAcesso(erro)) {
            let preservaBloco = false;
            let recusa = erro;
            if (semPermissao(erro) && confirmarAgora.current) {
              flushSync(() => definirEstado({ fase: 'carregando' }));
              try {
                preservaBloco = await confirmarAgora.current();
              } catch (falha) {
                if (exigeNovoAcesso(falha)) recusa = falha;
              }
            }
            if (controle.signal.aborted) return;
            if (!preservaBloco) {
              perderAcesso.current(recusa);
              return;
            }
          }
          flushSync(() => definirEstado({ fase: 'erro', erro }));
        },
      );
    return () => {
      controle.abort();
    };
  }, [tentativa, recurso, naVista]);

  const tentarNovamente = () => definirTentativa((valor) => valor + 1);
  function corpo(): ReactNode {
    if (estado.fase === 'carregando')
      return (
        <>
          {/* Vazio de propósito: a regra global de `web/styles.css` desenha a forma do que
              vem para a região `[aria-busy] :empty`, com o atraso que impede o piscar. */}
          <Esqueleto ocupado />
          <p className="sr-only">Carregando…</p>
        </>
      );
    if (estado.fase === 'erro')
      return (
        <EstadoErro
          titulo={mensagemFalha(estado.erro)}
          texto="Este bloco não foi carregado."
          acao={
            <Botao peso="secundario" aoAtivar={tentarNovamente}>
              Tentar novamente
            </Botao>
          }
        />
      );
    const resultado = desenhar(estado.dados, Boolean(estado.confirmado));
    if (!resultado) return null;
    const { conteudo, aviso, atualizadoEm } = resultado;
    // Sem data conhecida o bloco não diz nada: repetir "indisponível" em cada bloco faz a
    // tela principal do caso parecer um relatório de falhas.
    const data = dataDeInstante(atualizadoEm);
    return (
      // O mesmo grid da moldura: o envelope não pode tirar o espaço entre conteúdo, aviso e data.
      <Esqueleto ocupado={atualizando} className="grid gap-sistema-3">
        {conteudo}
        {aviso === undefined ? null : (
          <p className="m-0 max-w-texto text-meta text-sistema-texto-secundario">{aviso}</p>
        )}
        {data === undefined || data === null || data === '' ? null : (
          <p className="m-0 text-(length:--texto-1) text-texto-suave">{`Atualizado em ${data}.`}</p>
        )}
      </Esqueleto>
    );
  }

  if (somenteComDados && estado.fase === 'carregando')
    return <section ref={sentinela} data-bloco={id} aria-hidden="true" />;
  const miolo = corpo();
  if (miolo === null) return null;
  return (
    <MolduraBloco
      alvo={sentinela}
      id={id}
      titulo={titulo}
      origem={origem}
      pacienteId={pacienteId}
      acao={estado.fase === 'pronto' && !atualizando ? acao : undefined}
    >
      {abertura?.(estado)}
      {miolo}
      {previa?.alvo ? createPortal(previa.desenhar(estado, tentarNovamente), previa.alvo) : null}
    </MolduraBloco>
  );
}

export function TelaVisaoCaso({
  paciente,
  fontes,
  acessoPerdido,
  guardadas,
  etapaEAndamento,
  cadastroGuiado,
  confirmarVinculoFonte,
  aoRecusarDocumentos,
  acoesEquipe,
  aoAbrirDestino,
  aoAbrirTarefa,
  evolucaoObjetivos,
  diarioDisponivel = true,
  secoesAtivas,
  registrarExportacao,
  emitenteDaSintese,
  fontesDiretas,
}: {
  paciente: PacienteFicha;
  fontes: FontesVisaoCaso;
  acessoPerdido: (erro: unknown) => boolean;
  guardadas?: LeiturasGuardadas;
  etapaEAndamento?: ReactNode;
  cadastroGuiado?: ReactNode;
  confirmarVinculoFonte?: (sinal: AbortSignal) => Promise<unknown>;
  aoRecusarDocumentos?: () => void;
  acoesEquipe?: readonly AcaoFichaEquipe[];
  aoAbrirDestino?: (acao: AcaoFichaEquipe) => void;
  aoAbrirTarefa?: (tarefaId: string) => void;
  evolucaoObjetivos?: FonteEvolucaoObjetivos;
  diarioDisponivel?: boolean;
  secoesAtivas?: readonly string[];
  fontesDiretas?: FontesVisaoCaso;
  registrarExportacao?: ServicoExportacao['registrar'];
  emitenteDaSintese?: () => string | undefined;
}) {
  const [descartada, definirDescartada] = useState(false);
  const [alvoFoco, definirAlvoFoco] = useState<HTMLDivElement | null>(null);
  const [alvoRegistro, definirAlvoRegistro] = useState<HTMLDivElement | null>(null);
  /* Uma vez só: dois blocos podem receber 403 no mesmo instante, e o fluxo de nova entrada
     não pode ser disparado duas vezes. Era o que a bandeira `ativa` garantia de carona. */
  const jaPerdeu = useRef(false);
  const avisarPerda = useRef(acessoPerdido);
  avisarPerda.current = acessoPerdido;

  const aoPerderAcesso = useCallback((erro: unknown) => {
    if (jaPerdeu.current) return;
    jaPerdeu.current = true;
    // A raiz é esvaziada ANTES de avisar: o fluxo de nova entrada nunca pode encontrar
    // conteúdo de caso na tela por trás dele.
    flushSync(() => definirDescartada(true));
    avisarPerda.current(erro);
  }, []);

  if (descartada) return null;

  const { objetivos, tarefas, anamnese, situacao, pendencias, linhaTempo, documentos, rede } =
    fontes;
  const destinoFoco = objetivos ? definirAlvoFoco : undefined;
  const temAbertura = anamnese || objetivos;
  const mostrarRegistro = linhaTempo && temAbertura;
  const comum = { pacienteId: paciente.id, aoPerderAcesso, guardadas, confirmarVinculoFonte };

  const temContexto = pendencias || etapaEAndamento || situacao;
  const temPrincipal = linhaTempo;
  const relatos = fontes.relatos ? (
    <Bloco
      {...comum}
      guardadas={undefined}
      id="observacoes"
      titulo="Observações da família"
      origem={{ secao: 'diario', rotulo: 'Diário', acao: 'Consultar Diário' }}
      consultar={(sinal) => fontes.relatos?.(paciente.id, sinal) ?? Promise.resolve([])}
      desenhar={(itens) => ({
        conteudo: itens.length ? (
          <ul className="visao-caso-lista">
            {itens.map(({ diario_registro_id, instante, autor, trecho }) => (
              <li key={diario_registro_id}>
                <p className="m-0 text-meta text-sistema-texto-secundario">
                  Relato familiar · {rotuloExibicao(autor.nome ?? 'Familiar')} ·{' '}
                  {dataDeInstante(instante)}
                </p>
                <p className="m-0 text-corpo">{trecho}</p>
                <a
                  className={classesBotao({ peso: 'discreto', className: 'justify-self-start' })}
                  href={hashFicha(paciente.id, 'diario')}
                  data-atalho-da-visao
                  data-registro-diario={diario_registro_id}
                >
                  Abrir relato no Diário
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <EstadoVazio titulo="Nenhum relato vigente disponível." />
        ),
      })}
    />
  ) : (
    <MolduraBloco
      id="observacoes"
      titulo="Relatos da família"
      pacienteId={paciente.id}
      origem={{ secao: 'diario', rotulo: 'Diário', acao: 'Consultar Diário' }}
    >
      <p className="m-0 text-corpo text-sistema-texto-secundario">
        Leia os relatos publicados e as solicitações de retorno no Diário.
      </p>
    </MolduraBloco>
  );
  const contexto = fontes.contexto;
  const temApoio = contexto || rede || documentos || (tarefas && diarioDisponivel);

  return (
    <div className="visao-caso">
      <h2 className="sr-only">Visão do caso</h2>
      {objetivos || tarefas || secoesAtivas?.length ? (
        <div className="visao-caso-agora">
          {secoesAtivas?.length ? (
            <div className="visao-caso-ferramentas">
              {mostrarRegistro ? (
                <div ref={definirAlvoRegistro} className="visao-caso-recente" />
              ) : null}
              <div className="visao-caso-atalhos">
                {objetivos && secoesAtivas.includes('plano') ? (
                  <a
                    className={classesBotao({ peso: 'secundario' })}
                    href={hashFicha(paciente.id, 'plano')}
                    data-atalho-da-visao
                  >
                    Revisar plano
                  </a>
                ) : null}
                {rede && confirmarVinculoFonte && secoesAtivas.includes('rede') ? (
                  <ContatosVisao
                    key={paciente.id}
                    pacienteId={paciente.id}
                    rede={fontesDiretas?.rede ?? rede}
                    confirmar={confirmarVinculoFonte}
                    perder={aoPerderAcesso}
                  />
                ) : null}
                <MensagensDoCaso key={`mensagens-${paciente.id}`} />
                {registrarExportacao &&
                confirmarVinculoFonte &&
                secoesAtivas.includes('exportacao') ? (
                  <RelatoriosCoordenacao
                    key={JSON.stringify([paciente.id, secoesAtivas])}
                    paciente={paciente}
                    fontes={fontesDiretas ?? fontes}
                    acessoPerdido={(erro) => {
                      aoPerderAcesso(erro);
                      return true;
                    }}
                    emitente={emitenteDaSintese}
                    registrar={registrarExportacao}
                    confirmarVinculoFonte={confirmarVinculoFonte}
                  />
                ) : null}
              </div>
            </div>
          ) : null}
          {objetivos === undefined ? null : (
            <Bloco<PlanoDaVisao>
              {...comum}
              id="objetivos"
              titulo="Progresso do plano"
              origem={{
                secao: 'plano',
                rotulo: 'Plano de cuidado',
                acao: 'Ver plano completo',
              }}
              acao={
                aoAbrirDestino && acoesEquipe?.includes('novo-objetivo') ? (
                  <Botao
                    peso="secundario"
                    className="justify-self-start"
                    aoAtivar={() => aoAbrirDestino('novo-objetivo')}
                  >
                    <Plus size={16} aria-hidden="true" />
                    Novo objetivo
                  </Botao>
                ) : null
              }
              consultar={(sinal) => objetivos.consultarObjetivos(paciente.id, undefined, sinal)}
              previa={{
                alvo: alvoFoco,
                desenhar: (estado, tentarNovamente) => (
                  <FocoDoPlano
                    estado={estado}
                    pacienteId={paciente.id}
                    tentarNovamente={tentarNovamente}
                  />
                ),
              }}
              desenhar={(pagina) => {
                const ativos = pagina.itens
                  .filter(({ objetivo }) => !OBJETIVOS_ENCERRADOS.has(objetivo.estado))
                  .sort((a, b) => a.objetivo.dataRevisao.localeCompare(b.objetivo.dataRevisao));

                return {
                  conteudo: ativos.length ? (
                    <EvolucoesObjetivos
                      key={paciente.id}
                      pacienteId={paciente.id}
                      fonte={
                        diarioDisponivel && (!secoesAtivas || secoesAtivas.includes('diario'))
                          ? evolucaoObjetivos
                          : undefined
                      }
                      aoPerderAcesso={aoPerderAcesso}
                    >
                      {(abrir, leituras) => (
                        <ul className="visao-caso-lista" aria-label="Objetivos ativos">
                          {ativos.map(({ objetivo_id, objetivo, data }) => (
                            <li key={objetivo_id} className="visao-caso-objetivo">
                              <div className="flex flex-wrap items-baseline justify-between gap-sistema-2">
                                {abrir ? (
                                  <button
                                    type="button"
                                    className="min-h-alvo-toque min-w-0 cursor-pointer text-left font-semibold text-sistema-acao underline underline-offset-4 wrap-anywhere focus-visible:outline-2 focus-visible:outline-sistema-foco"
                                    aria-haspopup="dialog"
                                    onClick={() => abrir({ objetivo_id, objetivo })}
                                  >
                                    {rotuloExibicao(objetivo.descricao)}
                                    <span className="block text-meta font-normal">
                                      Registrar evolução
                                    </span>
                                  </button>
                                ) : (
                                  <strong>{rotuloExibicao(objetivo.descricao)}</strong>
                                )}
                                <MarcaEstado tom="suave">{objetivo.estado}</MarcaEstado>
                              </div>
                              <ProgressoVisao
                                objetivo={objetivo}
                                observacao={leituras.get(objetivo_id)}
                              />
                              <div className="flex flex-wrap gap-x-sistema-4 gap-y-sistema-1 text-meta text-sistema-texto-secundario">
                                <span>
                                  {objetivo.responsavel === 'Não informado na fonte'
                                    ? 'Responsável a definir'
                                    : `Responsável: ${rotuloExibicao(objetivo.responsavel)}`}
                                </span>
                                {dataDeInstante(data) ? (
                                  <span>Versão de {dataDeInstante(data)}</span>
                                ) : null}
                                <span>{`Revisão prevista: ${dataCivil(objetivo.dataRevisao)}`}</span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </EvolucoesObjetivos>
                  ) : (
                    <EstadoVazio titulo="Nenhum objetivo ativo nesta consulta." />
                  ),
                  ...(pagina.proximo_cursor
                    ? {
                        aviso:
                          'Há mais objetivos no Plano de cuidado; esta visão mostra só os primeiros.',
                      }
                    : {}),
                };
              }}
            />
          )}
          {tarefas === undefined ? null : (
            <Bloco<RegistroTarefa[]>
              {...comum}
              id="tarefas"
              titulo="Próximos passos"
              origem={{ secao: 'tarefas', rotulo: 'Tarefas', acao: 'Ver tarefas' }}
              consultar={(sinal) => tarefas.consultarTarefas(paciente.id, sinal)}
              desenhar={(registros, confirmado) => {
                const abertas = registros
                  .filter(
                    ({ tarefa }) =>
                      tarefa.estado === 'pendente' || tarefa.estado === 'em_andamento',
                  )
                  .sort(
                    (a, b) =>
                      a.tarefa.prazo.localeCompare(b.tarefa.prazo) ||
                      ordemPrioridade[a.tarefa.prioridade] - ordemPrioridade[b.tarefa.prioridade],
                  );
                const recente = maisRecente(registros.map((registro) => registro.data));
                return {
                  conteudo: abertas.length ? (
                    <ProximosPassos
                      key={paciente.id}
                      pacienteId={paciente.id}
                      tarefas={abertas}
                      aoAbrirTarefa={confirmado ? aoAbrirTarefa : undefined}
                      consultar={confirmado ? tarefas.consultarResponsaveis : undefined}
                      confirmarVinculoFonte={confirmarVinculoFonte}
                      aoPerderAcesso={aoPerderAcesso}
                    />
                  ) : (
                    <EstadoVazio titulo="Nenhuma tarefa em aberto." />
                  ),
                  ...(recente ? { atualizadoEm: recente } : {}),
                };
              }}
            />
          )}
        </div>
      ) : null}
      {cadastroGuiado || temAbertura ? (
        <div className="visao-caso-abertura">
          {cadastroGuiado || (mostrarRegistro && !secoesAtivas?.length) ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-sistema-5 gap-y-sistema-1 has-[>:only-child:empty]:hidden">
              {cadastroGuiado ? (
                <div className="min-w-0 flex-[2_1_36rem] [&>section]:flex [&>section]:flex-wrap [&>section]:items-center [&>section]:gap-x-sistema-4 [&>section]:gap-y-sistema-2 [&>section]:py-sistema-2 [&>section]:shadow-none [&>section>div:has(progress)]:flex-auto">
                  {cadastroGuiado}
                </div>
              ) : null}
              {mostrarRegistro && !secoesAtivas?.length ? (
                <div
                  ref={definirAlvoRegistro}
                  className="visao-caso-recente min-w-0 flex-[1_1_18rem]"
                />
              ) : null}
            </div>
          ) : null}
          {anamnese ? (
            <Bloco<Anamnese | null>
              {...comum}
              // A abertura mostra trechos clínicos somente após a leitura desta visita.
              guardadas={undefined}
              id="anamnese"
              titulo="História do cuidado"
              origem={{ secao: 'anamnese', rotulo: 'Anamnese' }}
              confirmarRecusaIsolada={anamnese.confirmarRecusaIsolada}
              consultar={(sinal) => anamnese.consultarAnamnese(paciente.id, sinal)}
              abertura={(estado) => <MotivoEFoco estado={estado} destinoFoco={destinoFoco} />}
              desenhar={(registro) => {
                if (!registro)
                  return {
                    conteudo: (
                      <p className="m-0 text-meta text-sistema-texto-secundario">
                        A equipe ainda não registrou a história do cuidado.
                      </p>
                    ),
                  };
                const incompletas = registro.secoes
                  .filter((secao) =>
                    secao.camposEsperados.some((campo) => {
                      const resposta = secao.respostas.find((item) => item.campo === campo);
                      return !resposta || resposta.estado === 'pendente';
                    }),
                  )
                  .map((secao) => rotuloExibicao(secao.id));
                return {
                  conteudo: incompletas.length ? (
                    <div className="visao-caso-incompletas">
                      <p className="m-0 max-w-[68ch]">Seções com pendências:</p>
                      <ListaDeLeitura itens={incompletas} />
                    </div>
                  ) : null,
                  ...(registro.criado_em ? { atualizadoEm: registro.criado_em } : {}),
                };
              }}
            />
          ) : objetivos ? (
            <MolduraBloco id="abertura" titulo="História do cuidado" pacienteId={paciente.id}>
              <MotivoEFoco destinoFoco={destinoFoco} />
            </MolduraBloco>
          ) : null}
        </div>
      ) : null}
      {temContexto ? (
        <div className="visao-caso-contexto">
          {pendencias === undefined ? null : (
            <Bloco<SinalOperacional>
              {...comum}
              id="pendencias"
              titulo="Pendências e revisão do caso"
              origem={{ secao: 'pendencias', rotulo: 'Pendências' }}
              consultar={(sinal) => pendencias.consultar(paciente.id, sinal)}
              desenhar={(sinal) => {
                const abertas = sinal.pendencias.filter((item) => item.estado !== 'resolvida');
                const revisao = sinal.acordo?.proxima_revisao_em;
                const linhas = abertas.map(
                  (item) =>
                    `${rotulosTipoPendencia[item.tipo]}: ${item.motivo}${
                      item.estado === 'aberta' ? '' : ` (${item.estado})`
                    }`,
                );
                return {
                  conteudo: (
                    <>
                      {revisao ? (
                        <p className="m-0 text-corpo">
                          Revisão do caso:{' '}
                          <strong>
                            <time dateTime={revisao}>{dataCivil(revisao)}</time>
                          </strong>
                        </p>
                      ) : null}
                      <div className="flex flex-wrap items-center">
                        <MarcaEstado data-estado={sinal.estado}>
                          {sinal.estado === 'informacao_insuficiente'
                            ? 'Frequência a combinar'
                            : rotulosEstadoSinal[sinal.estado]}
                        </MarcaEstado>
                        {sinal.estado === 'informacao_insuficiente' ? (
                          <DicaContextual dica="periodicidade" rotulo="Frequência de atualização" />
                        ) : null}
                      </div>
                      <details className="visao-caso-aviso text-meta text-sistema-texto-secundario">
                        <summary>
                          O sinal acompanha compromissos e não indica ausência de risco clínico.
                        </summary>
                        <p className="m-0 max-w-texto">{avisoSinalOperacional}</p>
                      </details>
                      {linhas.length ? (
                        <ListaDeLeitura itens={linhas} />
                      ) : revisao ? null : (
                        <p className="m-0 text-corpo">
                          {sinal.estado !== 'informacao_insuficiente' ? (
                            cadastroGuiado ? (
                              'Consulte o progresso do cadastro na abertura do caso.'
                            ) : (
                              'Nenhuma pendência em aberto.'
                            )
                          ) : sinal.perfil_escrita_acordo ? (
                            <a href={hashFicha(paciente.id, 'preferencias')} data-atalho-da-visao>
                              Combinar a frequência em Preferências do caso
                            </a>
                          ) : (
                            'Falta combinar a frequência de atualização do caso.'
                          )}
                        </p>
                      )}
                    </>
                  ),
                  // "Mudanças recentes" de FR-006: a data da última gravação em qualquer fatia
                  // do caso. Mostra quando o caso mudou, sem repetir o conteúdo que já tem
                  // tela própria.
                  ...(sinal.ultima_atualizacao_em
                    ? { atualizadoEm: sinal.ultima_atualizacao_em }
                    : {}),
                };
              }}
            />
          )}
          {etapaEAndamento ? (
            <div className="visao-caso-etapa min-w-0">{etapaEAndamento}</div>
          ) : null}
          {situacao === undefined ? null : (
            <Bloco<{ edicao: PacienteEdicao; opcoes: ResponsavelOpcao[] }>
              {...comum}
              id="situacao"
              titulo="Situação e responsável"
              origem={{ secao: 'cadastro', rotulo: 'Cadastro' }}
              consultar={async () => {
                // As duas leituras são independentes e vão a Functions diferentes: em série, a
                // primeira abertura depois de ociosidade pagava duas partidas a frio seguidas.
                const listar = situacao.listarResponsaveis;
                const responsaveis = listar
                  ? Promise.resolve()
                      .then(() => listar())
                      .then(
                        (opcoes) => ({ opcoes }),
                        (erro: unknown) => ({ erro }),
                      )
                  : undefined;
                const edicao = await situacao.consultarPaciente(paciente.id);
                if (edicao.id.toLowerCase() !== paciente.id.toLowerCase()) throw new Error();
                let opcoes: ResponsavelOpcao[] = [];
                const lista = await responsaveis;
                if (lista && 'erro' in lista) {
                  // Sem a lista da equipe o responsável aparece sem identificação, mas a
                  // situação não se perde.
                  if (exigeNovoAcesso(lista.erro)) throw lista.erro;
                } else if (lista) opcoes = lista.opcoes;
                return { edicao, opcoes };
              }}
              desenhar={({ edicao, opcoes }) => {
                const atual = edicao.acompanhamento[0];
                if (!atual)
                  return {
                    conteudo: (
                      <div className="flex flex-wrap items-center">
                        <EstadoVazio titulo="A completar: situação do caso e responsável ainda não indicados." />
                        <DicaContextual dica="aCompletar" rotulo="A completar" />
                      </div>
                    ),
                  };
                return {
                  conteudo: (
                    <ListaDeLeitura
                      itens={[
                        ...(!paciente.situacao
                          ? [
                              `Situação: ${atual.situacao ? rotulosSituacao[atual.situacao] : 'a completar'}`,
                            ]
                          : []),
                        `Responsável: ${descreverResponsavel(atual, opcoes)}`,
                      ]}
                    />
                  ),
                  atualizadoEm: atual.criado_em,
                };
              }}
            />
          )}
        </div>
      ) : null}
      {temPrincipal || temApoio ? (
        <div className="visao-caso-conteudo" data-duas-colunas={Boolean(temPrincipal && temApoio)}>
          {temPrincipal ? (
            <div className="visao-caso-coluna">
              {linhaTempo ? (
                <Bloco
                  {...comum}
                  id="historico"
                  titulo="Linha do tempo do acompanhamento"
                  origem={{
                    secao: 'linha-tempo',
                    rotulo: 'Linha do tempo',
                    acao: 'Ver histórico completo',
                  }}
                  consultar={async (sinal) => {
                    const pagina = await linhaTempo.consultar(
                      paciente.id,
                      { limite: LIMITE_PREVIA },
                      sinal,
                    );
                    if (pagina.paciente_id !== paciente.id || pagina.papel !== 'colaborador')
                      throw new Error('Histórico de outro contexto.');
                    return pagina;
                  }}
                  previa={{
                    alvo: alvoRegistro,
                    desenhar: (estado) => {
                      if (estado.fase !== 'pronto' || !estado.confirmado) return null;
                      const recente = estado.dados.itens[0];
                      if (!recente) return null;
                      const dataRegistro = dataDeInstante(recente.registrado_em);
                      const atendimento = estado.dados.itens
                        .filter(
                          (item) =>
                            item.fonte === 'diario' &&
                            item.subtipo === 'evolucao_profissional' &&
                            item.tipo_evento !== 'rascunho' &&
                            item.area !== areaContatoCoordenacao &&
                            !item.detalhe.responde_registro_id &&
                            item.aconteceu_em &&
                            item.detalhe.estado !== 'indisponivel',
                        )
                        .sort((a, b) =>
                          (b.aconteceu_em ?? '').localeCompare(a.aconteceu_em ?? ''),
                        )[0];
                      return (
                        <>
                          {atendimento?.aconteceu_em ? (
                            <p className="m-0 text-meta">
                              <strong>
                                Último atendimento na prévia · {dataCivil(atendimento.aconteceu_em)}
                              </strong>
                              {atendimento.area ? ` · ${atendimento.area}` : ''}
                              {estado.dados.proximo_cursor
                                ? ' · Entre os cinco registros recentes'
                                : null}
                            </p>
                          ) : null}
                          <p className="m-0 text-meta">
                            <a href={hashFicha(paciente.id, 'linha-tempo')} data-atalho-da-visao>
                              Último registro
                            </a>{' '}
                            {fontesHistorico[recente.fonte]}
                            {recente.tipo_evento !== 'registro'
                              ? ` · ${tiposHistorico[recente.tipo_evento]}`
                              : null}
                            {recente.area ? ` · ${recente.area}` : ''} ·{' '}
                            {dataRegistro ?? 'Data de registro indisponível'}
                            {recente.aconteceu_em
                              ? ` · Aconteceu em ${dataCivil(recente.aconteceu_em)}`
                              : null}
                            {recente.detalhe.estado === 'indisponivel'
                              ? ' · Conteúdo indisponível'
                              : null}
                          </p>
                        </>
                      );
                    },
                  }}
                  desenhar={({ itens, proximo_cursor }) => ({
                    conteudo: itens.length ? (
                      <ol
                        className="visao-caso-linha-tempo"
                        aria-label="Registros recentes por data de registro"
                      >
                        {agruparRegistros(itens).map(({ item, quantidade }) => (
                          <li key={item.id}>
                            <span className="visao-caso-data text-meta">
                              {dataDoRegistro(item.registrado_em)}
                            </span>
                            <div className="grid min-w-0 gap-sistema-1">
                              {quantidade > 1 ? (
                                <strong>{quantidade} registros de tarefas</strong>
                              ) : (
                                <>
                                  <strong>{fontesHistorico[item.fonte]}</strong>
                                  <span className="text-meta">
                                    {tiposHistorico[item.tipo_evento]}
                                    {item.area ? ` · ${item.area}` : ''}
                                  </span>
                                </>
                              )}
                              {item.aconteceu_em ? (
                                <span className="text-meta">
                                  {`Aconteceu em ${dataCivil(item.aconteceu_em)}`}
                                </span>
                              ) : null}
                              {item.detalhe.estado === 'indisponivel' ? (
                                <span className="text-meta">Conteúdo indisponível</span>
                              ) : null}
                            </div>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <EstadoVazio titulo="Nada registrado neste caso ainda." />
                    ),
                    ...(proximo_cursor
                      ? { aviso: 'Veja outros registros na Linha do tempo.' }
                      : {}),
                  })}
                />
              ) : null}
            </div>
          ) : null}
          {temApoio ? (
            <div className="visao-caso-coluna">
              {contexto ? (
                <Bloco
                  {...comum}
                  guardadas={undefined}
                  id="contexto"
                  somenteComDados
                  titulo="Contexto do cuidado"
                  origem={{
                    secao: 'contexto',
                    rotulo: 'Rotina e recursos',
                    acao: 'Ver contexto completo',
                  }}
                  consultar={(sinal) => contexto.consultar(paciente.id, sinal)}
                  desenhar={previaDoContexto}
                />
              ) : null}
              {rede ? (
                <Bloco
                  {...comum}
                  id="rede"
                  titulo="Rede de cuidado"
                  origem={{ secao: 'rede', rotulo: 'Rede de cuidado', acao: 'Ver rede completa' }}
                  consultar={(sinal) => rede.consultar(paciente.id, sinal)}
                  desenhar={(documento) => ({
                    conteudo: documento?.conteudo.length ? (
                      <ul className="visao-caso-rede">
                        {documento.conteudo.slice(0, LIMITE_PREVIA).map((pessoa) => (
                          <li key={pessoa.id}>
                            <span className="visao-caso-pessoa" aria-hidden="true">
                              {iniciais(pessoa.nome)}
                            </span>
                            <strong>{rotuloExibicao(pessoa.nome)}</strong>
                            <span className="text-meta text-sistema-texto-secundario">
                              {rotuloTipoPessoa(pessoa)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <EstadoVazio titulo="Nenhuma pessoa registrada na rede de cuidado." />
                    ),
                  })}
                />
              ) : null}
              {documentos ? (
                <Bloco
                  {...comum}
                  id="documentos"
                  aoRecusarFonte={aoRecusarDocumentos}
                  titulo="Documentos recentes"
                  origem={{ secao: 'documentos', rotulo: 'Documentos', acao: 'Ver documentos' }}
                  consultar={(sinal) => documentos.consultar(paciente.id, sinal)}
                  desenhar={(lista) => {
                    const recentes = lista
                      .filter((documento) => documento.estado !== 'removido')
                      .sort(
                        (a, b) =>
                          (Date.parse(b.criado_em ?? '') || 0) -
                          (Date.parse(a.criado_em ?? '') || 0),
                      )
                      .slice(0, LIMITE_PREVIA);
                    return {
                      conteudo: recentes.length ? (
                        <ul className="visao-caso-lista">
                          {recentes.map((documento) => (
                            <li key={documento.documento_id}>
                              <strong>{documento.nome_visivel}</strong>
                              <span className="text-meta text-sistema-texto-secundario">
                                {documento.categoria} · {estadosDocumento[documento.estado]}
                                {documento.data_documento
                                  ? ` · ${dataCivil(documento.data_documento)}`
                                  : ''}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <EstadoVazio titulo="Nenhum documento nesta consulta." />
                      ),
                    };
                  }}
                />
              ) : null}
              {diarioDisponivel ? relatos : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {diarioDisponivel && !temApoio ? relatos : null}
    </div>
  );
}
