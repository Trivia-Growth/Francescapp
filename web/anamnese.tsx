import {
  limiteTextoOrientadoAnamnese,
  valorDasEscolhas,
  type PerguntaOrientadaAnamnese,
} from '../packages/contracts/src/pergunta-anamnese.js';
import type { FaixaEtariaAnamnese } from '../packages/contracts/src/anamnese.js';
import {
  lerRoteiroAnamnese,
  type SugestaoAnamnese,
} from '../packages/contracts/src/roteiro-anamnese.js';
import {
  PASSOS_CADASTRO,
  passoDaAnamnese,
  perguntaObrigatoriaNoGuia,
  roteiroConfiguradoDoGuia,
  secaoAnamneseDoPasso,
  type PassoAnamnese,
} from './cadastro-guiado.js';
/* Anamnese de coordenação (FR-003), composta pela ficha em React.
 * `lerRoteiroAnamnese` interpreta as sugestões de roteiro.
 *
 * 1. VIS-012. A ficha desmonta a seção ao sair. Os efeitos usam geração para impedir que
 *    a resposta de uma tentativa anterior sobrescreva a seguinte.
 * 2. A moldura deixa de sumir durante a consulta (VIS-014).
 * 3. Superfície plana do `DESIGN.md`: um assunto, uma superfície.
 *
 * O que NÃO mudou, de propósito (VIS-018):
 *
 * - O protocolo de gravação é idêntico: validação por `salvarAnamneseSchema`, chave de
 *   idempotência por tentativa REAPROVEITADA no "Tentar confirmar salvamento", trava do
 *   envio em conflito de versão, e recusa de salvar com "Outra seção"/"Outro campo"
 *   preenchidos mas não adicionados.
 * - `exigeNovoAcesso` continua esvaziando a raiz ANTES de chamar `acessoPerdido`: o fluxo
 *   de nova entrada nunca pode encontrar conteúdo clínico na tela por trás dele.
 * - `alteracaoPendente` continua avisada nos mesmos pontos.
 * - O histórico só aparece quando a integração está habilitada E o serviço o oferece.
 *
 * **O DOM continua dono do valor dos campos.** Os controles são NÃO controlados, como na
 * versão imperativa. Isso não é preguiça de migração: as provas de tela atribuem `.value`
 * direto e despacham o evento, e campo controlado as quebraria — o próximo render
 * sobrescreveria o valor e o módulo nunca o veria. Por isso o resumo de pendências é
 * recalculado LENDO O DOM, e por isso os ouvintes de `input` e `change` são NATIVOS, num
 * invólucro próprio: a delegação do React não enxerga a atribuição crua de `.value`,
 * porque o rastreador dele já considera o valor conhecido e não anuncia mudança nenhuma.
 */
import { ChevronDown, LoaderCircle, PencilLine } from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { flushSync } from 'react-dom';
import { perguntaParaLeitura } from './leitura-anamnese.js';
import {
  salvarAnamneseSchema,
  type Anamnese,
  type SalvarAnamnese,
} from '../packages/contracts/src/anamnese.js';
import { FalhaApi, exigeNovoAcesso, mensagemFalha, resultadoIncerto } from './api.js';
import {
  LeituraAutonomia,
  MatrizAutonomia,
  lerAutonomia,
  dataIncompletaAutonomia,
  reconheceAutonomia,
  secaoAutonomia,
} from './autonomia-anamnese.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { CaixaMarcar } from './componentes/ui/caixa-marcar.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { Campo, descritores } from './componentes/ui/campo.js';
import { doIso } from './componentes/ui/data-civil.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { usarLista } from './escolha-anamnese.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { PainelPreAnamnese, type OperarPreAnamnese } from './painel-pre-anamnese.js';
import { definirValorNativo } from './componentes/ui/valor-nativo.js';
import { rotuloExibicao } from './rotulo-exibicao.js';
import './leitura-anamnese.css';
import { Formulario } from './telas/formulario.js';

type Servico = (
  | { consultarAnamnese(pacienteId: string): Promise<Anamnese | null> }
  | {
      consultarAnamneseParaFicha(pacienteId: string): Promise<{
        dados: Anamnese | null;
        podeEditar: boolean;
        faixa?: FaixaEtariaAnamnese | null;
      }>;
    }
) & {
  consultarHistoricoAnamnese?(pacienteId: string, antesVersao?: number): Promise<Anamnese | null>;
  salvarAnamnese(pacienteId: string, entrada: SalvarAnamnese, chave: string): Promise<Anamnese>;
};

type SecaoServidor = NonNullable<Anamnese['secoes']>[number];
type RespostaServidor = SecaoServidor['respostas'][number];

/** Uma pergunta no rascunho. `inicial` só alimenta os `defaultValue`; o valor corrente mora
 *  no DOM, e é lido de lá pelos identificadores abaixo. */
type Entrada = {
  id: string;
  secao: string;
  campo: string;
  esperado: boolean;
  formatoSugerido?: true;
  inicial?: RespostaServidor;
  pergunta?: PerguntaOrientadaAnamnese;
  sugestao_etaria?: true;
};

const ESTADOS = [
  ['pendente', 'Pendente'],
  ['informado', 'Informado'],
  ['desconhecido', 'Desconhecido'],
  ['nao_se_aplica', 'Não se aplica'],
] as const;

type ErroEntrada = { entrada: string; campo: 'valor' | 'fonte' | 'data'; mensagem: string };

const PREFIXO_ESTADO = 'anamnese-estado-';
const ID_NOVA_SECAO = 'anamnese-nova-secao';
const ID_NOVO_CAMPO = 'anamnese-novo-campo';
const AVISO_RESPOSTA_INVALIDA =
  'Preencha resposta, fonte e data para os estados informados; confira as datas.';

/** Um controle da tela, pelo identificador.
 *
 *  A busca parte do invólucro desta tela, e NÃO de `document`: `main.ts` monta a seção da
 *  ficha numa raiz que já está no documento, mas as provas montam num `div` solto — e
 *  `document.getElementById` não enxerga árvore destacada. Procurar a partir da própria
 *  raiz funciona nos dois casos. */
function controle(raiz: HTMLElement | null, id: string): HTMLElement | null {
  return raiz?.querySelector<HTMLElement>(`[id="${id}"]`) ?? null;
}

/** O valor corrente de um controle, lido do DOM — que é quem o tem. */
function leitura(raiz: HTMLElement | null, id: string): string {
  const no = controle(raiz, id);
  return no instanceof HTMLInputElement ||
    no instanceof HTMLSelectElement ||
    no instanceof HTMLTextAreaElement
    ? no.value
    : '';
}

function entradaDe(
  secao: string,
  campo: string,
  esperado: boolean,
  inicial?: RespostaServidor,
  sugestao_etaria = inicial?.sugestao_etaria,
  pergunta = inicial?.pergunta,
): Entrada {
  return { id: crypto.randomUUID(), secao, campo, esperado, inicial, sugestao_etaria, pergunta };
}

/** O indicador de ação em curso que `iniciarAcao` acrescentava ao botão. A mensagem
 *  acessível continua no `role="status"` da tela; isto é só a pintura. */
function Indicador() {
  return (
    <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  );
}

const formatoDaVersao = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'America/Sao_Paulo',
});

function exibirDataCivil(iso: string): string {
  const [ano, mes, dia] = iso.split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : iso;
}

function LeituraDaSecao({
  perguntas,
  previas = {},
}: { perguntas: Entrada[]; previas?: Record<string, RespostaServidor | null> }) {
  if (!perguntas.length) return null;
  return (
    <dl className="m-0 grid min-w-0 gap-sistema-3 px-sistema-4 pb-sistema-4 wrap-anywhere">
      {perguntas.map(({ id, campo, inicial: salva }) => {
        const inicial = previas[id] === undefined ? salva : previas[id];
        return (
          <div
            key={id}
            className="anamnese-linha grid min-w-0 gap-sistema-1 border-t border-sistema-divisor pt-sistema-3"
          >
            <dt className="text-controle">{rotuloExibicao(campo)}</dt>
            <dd className="m-0 whitespace-pre-wrap text-corpo">
              {inicial === null
                ? 'Rascunho incompleto'
                : inicial?.estado === 'informado'
                  ? inicial.valor
                  : ESTADOS.find(([valor]) => valor === (inicial?.estado ?? 'pendente'))?.[1]}
            </dd>
            {inicial && inicial.estado !== 'pendente' ? (
              <dd className="m-0 text-meta text-sistema-texto-secundario">
                {rotuloExibicao(inicial.fonte)} · {exibirDataCivil(inicial.data)}
                {inicial.estado === 'informado' && inicial.origem_portal
                  ? ' · Portal da família'
                  : null}
                {inicial.estado === 'informado' && inicial.origem_pre_anamnese
                  ? ' · Pré-anamnese'
                  : null}
              </dd>
            ) : null}
          </div>
        );
      })}
    </dl>
  );
}

type Consulta =
  | { fase: 'carregando' }
  | { fase: 'pronta'; podeEditar: boolean; faixa: FaixaEtariaAnamnese | null }
  | { fase: 'erro'; erro: unknown };
function RespostasParaLeitura({
  secao,
  respostas,
}: { secao: string; respostas: readonly RespostaServidor[] }) {
  return (
    <>
      <dl className="m-0">
        {respostas.map((resposta) => (
          <div key={resposta.campo}>
            <dt className="text-controle">{perguntaParaLeitura(secao, resposta.campo)}</dt>
            <dd className="m-0 whitespace-pre-wrap text-corpo">
              {resposta.estado === 'informado'
                ? resposta.valor
                : ESTADOS.find(([valor]) => valor === resposta.estado)?.[1]}
            </dd>
          </div>
        ))}
      </dl>
      {respostas.some((resposta) => resposta.estado !== 'pendente') ? (
        <details className="mx-sistema-4 text-meta text-sistema-texto-secundario">
          <summary className="min-h-alvo-toque cursor-pointer py-sistema-2 text-sistema-acao">
            Fontes e datas
          </summary>
          {respostas.map((resposta) =>
            resposta.estado === 'pendente' ? null : (
              <p key={resposta.campo} className="m-0 pb-sistema-2">
                <strong>{rotuloExibicao(resposta.campo)}</strong> · {rotuloExibicao(resposta.fonte)}{' '}
                · {exibirDataCivil(resposta.data)}
                {resposta.estado === 'informado' && resposta.origem_portal
                  ? ' · Portal da família'
                  : null}
                {resposta.estado === 'informado' && resposta.origem_pre_anamnese
                  ? ' · Pré-anamnese'
                  : null}
              </p>
            ),
          )}
        </details>
      ) : null}
    </>
  );
}

type CaminhosDoCaso = {
  assinar: (ouvinte: () => void) => () => void;
  ler: () => readonly string[] | undefined;
  abrir: (secao: string) => void;
};

type NavegacaoDoCaso = { caminhos: CaminhosDoCaso; pendente: boolean };

function AbrirPlano({ caminhos, pendente, criar }: NavegacaoDoCaso & { criar?: () => void }) {
  const visiveis = useSyncExternalStore(caminhos.assinar, caminhos.ler);
  if (!visiveis?.includes('plano')) return null;
  return (
    <Botao
      peso="secundario"
      disabled={pendente}
      aoAtivar={criar ?? (() => caminhos.abrir('plano'))}
    >
      {criar ? 'Criar objetivo a partir desta necessidade' : 'Plano de cuidado'}
    </Botao>
  );
}

function ContinuarNoCaso({
  caminhos,
  pendente,
  incluirPlano,
}: NavegacaoDoCaso & { incluirPlano: boolean }) {
  const visiveis = useSyncExternalStore(caminhos.assinar, caminhos.ler);
  const destinos = [
    ['contexto', 'Rotina e recursos'],
    ['saude', 'Saúde'],
    ['rede', 'Rede de cuidado'],
    ['plano', 'Plano de cuidado'],
    ['tarefas', 'Tarefas'],
  ] as const;
  const disponiveis = destinos.filter(
    ([id]) => visiveis?.includes(id) && (id !== 'plano' || incluirPlano),
  );
  if (!disponiveis.length) return null;
  return (
    <nav aria-label="Continuar na ficha" className="grid min-w-0 gap-sistema-1">
      <p className="m-0 text-meta text-sistema-texto-secundario">
        {pendente
          ? 'Salve as alterações antes de continuar em outra seção.'
          : visiveis?.includes('tarefas')
            ? 'Anotar um próximo passo não cria uma tarefa. Em Tarefas, confirme o responsável e o prazo.'
            : 'Consulte as informações já registradas na ficha.'}
      </p>
      <div className="flex flex-wrap gap-sistema-1">
        {disponiveis.map(([id, texto]) => (
          <Botao
            key={id}
            peso="discreto"
            tamanho="linha"
            className="m-0"
            disabled={pendente}
            aoAtivar={() => caminhos.abrir(id)}
          >
            {texto}
          </Botao>
        ))}
      </div>
    </nav>
  );
}

export function TelaAnamnese({
  pacienteId,
  caminhosDoCaso,
  aoCriarObjetivo,
  nomeDoUsuario,
  servico,
  operarPreAnamnese,
  acessoPerdido,
  alteracaoPendente,
  historicoHabilitado,
  roteiroSugerido,
  passoCadastro,
  aoSalvarNoGuia,
}: {
  pacienteId: string;
  caminhosDoCaso?: CaminhosDoCaso;
  aoCriarObjetivo?: (necessidade: string) => void;
  nomeDoUsuario?: (id: string) => string | undefined;
  servico: Servico;
  operarPreAnamnese?: OperarPreAnamnese;
  acessoPerdido: (erro: unknown) => void;
  alteracaoPendente: (pendente: boolean) => void;
  historicoHabilitado: boolean | Promise<boolean>;
  roteiroSugerido: readonly string[] | Promise<readonly string[]>;
  passoCadastro?: PassoAnamnese;
  aoSalvarNoGuia?: (salvo: Anamnese, faixa: FaixaEtariaAnamnese | null) => void;
}) {
  const [consulta, definirConsulta] = useState<Consulta>({ fase: 'carregando' });
  const [tentativaConsulta, definirTentativaConsulta] = useState(0);
  const [descartada, definirDescartada] = useState(false);
  const [editando, definirEditando] = useState(false);
  const idLeitura = useId();
  const [expandidas, definirExpandidas] = useState<ReadonlySet<string> | null>(null);
  const [rascunhoAberto, definirRascunhoAberto] = useState(false);
  const [emRevisao, definirEmRevisao] = useState(false);
  const [edicaoIncorporada, definirEdicaoIncorporada] = useState(0);

  const [secoes, definirSecoes] = useState<readonly SecaoServidor[]>([]);
  const [entradas, definirEntradas] = useState<Entrada[]>([]);
  /** Espelho do `select` de estado de cada pergunta. Governa só o que fica desabilitado;
   *  o valor continua sendo o do DOM, e o espelho é alimentado LENDO o DOM no evento. */
  const [estados, definirEstados] = useState<Record<string, string>>({});
  const [entrevista, definirEntrevista] = useState<{ fonte: string; data: string } | null>(null);
  // A leitura acompanha o rascunho ao recolher a seção. A versão recebida segue intacta.
  const [previas, definirPrevias] = useState<Record<string, RespostaServidor | null>>({});
  const [pendencias, definirPendencias] = useState<string[]>([]);
  const [aviso, definirAviso] = useState('');
  const [erroEntrada, definirErroEntrada] = useState<ErroEntrada | null>(null);
  const [roteiro, definirRoteiro] = useState<readonly string[] | null>(null);
  const faixa = consulta.fase === 'pronta' ? consulta.faixa : null;
  const sugestoes = useMemo(() => {
    const vigente = lerRoteiroAnamnese(roteiro ?? [], faixa);
    return passoCadastro ? roteiroConfiguradoDoGuia(vigente) : vigente;
  }, [roteiro, faixa, passoCadastro]);
  const [historicoDisponivel, definirHistoricoDisponivel] = useState(false);

  const [enviando, definirEnviando] = useState(false);
  const [retryVisivel, definirRetryVisivel] = useState(false);
  const [conflitoVersao, definirConflitoVersao] = useState(false);

  const [historicoStatus, definirHistoricoStatus] = useState('');
  const [versaoConsultada, definirVersaoConsultada] = useState<Anamnese | null>(null);
  const autorId = versaoConsultada?.criado_por_usuario_id;
  const autor = autorId ? nomeDoUsuario?.(autorId)?.trim() : undefined;
  const [historicoRotulo, definirHistoricoRotulo] = useState('Consultar histórico');
  const [historicoTravado, definirHistoricoTravado] = useState(false);
  const [historicoOcupado, definirHistoricoOcupado] = useState(false);
  const cursorHistorico = useRef<number | undefined>(undefined);

  /* Decisões SÍNCRONAS no meio de fluxo assíncrono: lidas dentro de tratadores e de
     continuações de promessa, onde o `useState` devolveria o valor do render anterior. */
  const versaoRef = useRef(0);
  const [ultimaRevisao, definirUltimaRevisao] = useState('');
  const pendenteRef = useRef<{ entrada: SalvarAnamnese; chave: string } | null>(null);
  const [temPendente, marcarPendente] = useState(false);
  const definirPendente = useCallback(
    (valor: { entrada: SalvarAnamnese; chave: string } | null) => {
      pendenteRef.current = valor;
      marcarPendente(valor !== null);
    },
    [],
  );

  /* O invólucro é a raiz de busca desta tela: tudo que lê o DOM parte daqui, nunca de
     `document`, porque a raiz pode estar destacada do documento. */
  const envelope = useRef<HTMLDivElement>(null);
  const escolhaGuia = useRef<HTMLSelectElement>(null);
  const autonomia = secoes.find(reconheceAutonomia);
  const permiteAutonomia =
    !passoCadastro &&
    consulta.fase === 'pronta' &&
    consulta.podeEditar &&
    !entradas.some((e) => e.secao === secaoAutonomia) &&
    (!secoes.some((s) => s.id === secaoAutonomia) || !!autonomia);

  const avisarPendente = useRef(alteracaoPendente);
  avisarPendente.current = (pendente) => {
    definirRascunhoAberto(pendente);
    alteracaoPendente(pendente);
  };
  const avisarPerda = useRef(acessoPerdido);
  avisarPerda.current = acessoPerdido;
  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;

  /** Revalidação de acesso: a raiz é esvaziada ANTES de avisar. */
  const descartarAcesso = useCallback((erro: unknown): boolean => {
    if (!exigeNovoAcesso(erro)) return false;
    pendenteRef.current = null;
    flushSync(() => definirDescartada(true));
    avisarPerda.current(erro);
    return true;
  }, []);

  /** A resposta corrente de uma pergunta, montada a partir do DOM. */
  const respostaDe = useCallback((entrada: Entrada) => {
    const estado = leitura(envelope.current, `${PREFIXO_ESTADO}${entrada.id}`);
    const campo = {
      campo: entrada.campo,
      sugestao_etaria: entrada.sugestao_etaria,
      pergunta: entrada.formatoSugerido && estado !== 'informado' ? undefined : entrada.pergunta,
    };
    if (estado === 'pendente') return { ...campo, estado: 'pendente' };
    const fonte = leitura(envelope.current, `anamnese-fonte-${entrada.id}`);
    const data = leitura(envelope.current, `anamnese-data-${entrada.id}`);
    if (estado !== 'informado') return { ...campo, estado, fonte, data };
    if (entrada.pergunta && entrada.pergunta.tipo !== 'texto') {
      const marcadas = envelope.current?.querySelectorAll<HTMLInputElement>(
        `input[name="anamnese-escolhas-${entrada.id}"]:checked`,
      );
      const valorLista = leitura(envelope.current, `anamnese-valor-${entrada.id}`);
      const escolhas = usarLista(entrada.pergunta)
        ? valorLista === ''
          ? []
          : [Number(valorLista)]
        : Array.from(marcadas ?? [], (opcao) => Number(opcao.value));
      return {
        ...campo,
        estado,
        escolhas,
        valor: valorDasEscolhas(entrada.pergunta, escolhas),
        fonte,
        data,
      };
    }
    const valor = leitura(envelope.current, `anamnese-valor-${entrada.id}`);
    return { ...campo, estado, valor, fonte, data };
  }, []);

  const somenteLeitura = consulta.fase === 'pronta' && !consulta.podeEditar;

  /** O rascunho vive no DOM. Na leitura, as entradas vêm da versão persistida. */
  const calcularResumo = useCallback((): string[] => {
    return entradas
      .filter((entrada) => {
        if (somenteLeitura) return (entrada.inicial?.estado ?? 'pendente') === 'pendente';
        return (
          leitura(envelope.current, `${PREFIXO_ESTADO}${entrada.id}`) === 'pendente' ||
          !salvarAnamneseSchema.safeParse({
            versao_esperada: versaoRef.current,
            secoes: [
              {
                id: entrada.secao,
                camposEsperados: [entrada.campo],
                respostas: [respostaDe(entrada)],
              },
            ],
          }).success
        );
      })
      .map((entrada) => entrada.id);
  }, [somenteLeitura, entradas, respostaDe]);

  const resumoAgora = useRef(calcularResumo);
  resumoAgora.current = calcularResumo;

  /* A edição recalcula o resumo depois que os novos controles estão montados. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: os valores disparam o recálculo pela referência viva quando mudam as entradas, o roteiro ou o modo de leitura.
  useEffect(() => {
    definirPendencias(resumoAgora.current());
  }, [entradas, secoes, sugestoes, somenteLeitura]);

  /* Os ouvintes NATIVOS. Ficam no invólucro de fora, e não no `<form>`, porque assim
     alcançam qualquer controle da tela sem depender de uma referência ao formulário; e
     são nativos porque a atribuição crua de `.value` que as provas fazem não chega à
     delegação do React. `flushSync` porque a prova afirma o resultado na linha seguinte
     ao `dispatchEvent`, e o agendador do React o deixaria para depois. */
  useEffect(() => {
    const no = envelope.current;
    if (!no) return;
    const limparErroEditado = (alvo: EventTarget | null) => {
      if (!(alvo instanceof HTMLElement)) return;
      definirErroEntrada((erro) => {
        if (!erro) return null;
        const id = `anamnese-${erro.campo}-${erro.entrada}`;
        const editouErro =
          alvo.id === id ||
          alvo.id === `${id}-texto` ||
          alvo.id === `${PREFIXO_ESTADO}${erro.entrada}` ||
          (erro.campo === 'valor' &&
            alvo instanceof HTMLInputElement &&
            alvo.name === `anamnese-escolhas-${erro.entrada}`);
        return editouErro ? null : erro;
      });
    };
    const aoDigitar = (evento: Event) => {
      const alvo = evento.target;
      if (alvo instanceof Element && alvo.closest('[data-navegacao-entrevista]')) return;
      // Aguarde o input nativo de CampoData para não renderizar antes do onChange do editor.
      if (alvo instanceof HTMLInputElement && alvo.hasAttribute('data-valor-visivel')) return;
      // Só uma resposta efetiva muda o estado. Fonte, data e navegação nunca o fazem.
      if (
        !passoCadastro &&
        (alvo instanceof HTMLInputElement ||
          alvo instanceof HTMLSelectElement ||
          alvo instanceof HTMLTextAreaElement)
      ) {
        const campo = alvo.name.startsWith('anamnese-escolhas-') ? alvo.name : alvo.id;
        const id = campo.match(/^anamnese-(?:valor|escolhas)-([a-f0-9-]+)$/iu)?.[1];
        const preenchido =
          alvo instanceof HTMLInputElement ? alvo.checked : alvo.value.trim().length > 0;
        const seletor = id && preenchido ? controle(no, `${PREFIXO_ESTADO}${id}`) : null;
        if (id && seletor instanceof HTMLSelectElement && seletor.value === 'pendente') {
          definirValorNativo(seletor, 'informado');
          definirEstados((atuais) => ({ ...atuais, [id]: 'informado' }));
        }
      }
      limparErroEditado(alvo);
      avisarPendente.current(true);
      flushSync(() => definirPendencias(resumoAgora.current()));
    };
    const aoTrocar = (evento: Event) => {
      if (
        evento.target instanceof HTMLSelectElement &&
        evento.target.id.startsWith('anamnese-valor-')
      ) {
        aoDigitar(evento);
        return;
      }
      if (evento.target instanceof Element && evento.target.closest('[data-navegacao-entrevista]'))
        return;
      limparErroEditado(evento.target);
      avisarPendente.current(true);
      const alvo = evento.target;
      if (!(alvo instanceof HTMLSelectElement) || !alvo.id.startsWith(PREFIXO_ESTADO)) return;
      const id = alvo.id.slice(PREFIXO_ESTADO.length);
      const valor = alvo.value;
      flushSync(() => {
        definirEstados((atuais) => ({ ...atuais, [id]: valor }));
        definirPendencias(resumoAgora.current());
      });
    };
    no.addEventListener('input', aoDigitar);
    no.addEventListener('change', aoTrocar);
    return () => {
      no.removeEventListener('input', aoDigitar);
      no.removeEventListener('change', aoTrocar);
    };
  }, [passoCadastro]);

  /** Carrega a anamnese. Também é o redesenho depois de um salvamento confirmado. */
  const aplicar = useCallback(
    (resultado: Anamnese | null, editavel = true) => {
      versaoRef.current = resultado?.versao ?? 0;
      definirUltimaRevisao(
        resultado?.criado_em ? formatoDaVersao.format(new Date(resultado.criado_em)) : '',
      );
      const recebidas = resultado?.secoes ?? [];
      const novas: Entrada[] = [];
      const marcas: Record<string, string> = {};
      for (const secao of recebidas) {
        if (editavel && !passoCadastro && reconheceAutonomia(secao)) continue;
        if (passoCadastro && !secaoAnamneseDoPasso(passoCadastro, secao.id)) continue;
        const campos = new Set([
          ...secao.camposEsperados,
          ...secao.respostas.map((resposta) => resposta.campo),
        ]);
        for (const campo of campos) {
          const inicial = secao.respostas.find((resposta) => resposta.campo === campo);
          const entrada = entradaDe(
            secao.id,
            campo,
            secao.camposEsperados.includes(campo),
            inicial,
          );
          novas.push(entrada);
          marcas[entrada.id] = inicial?.estado ?? 'pendente';
        }
      }
      definirPrevias({});
      definirEntrevista(null);
      definirEditando(false);
      definirExpandidas(null);
      definirSecoes(recebidas);
      definirEntradas(novas);
      definirErroEntrada(null);
      definirEstados(marcas);
    },
    [passoCadastro],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tentativaConsulta` não é lida no corpo de propósito — é o GATILHO de recarga que o botão "Tentar novamente" incrementa. Tirá-la daqui faria a nova tentativa não acontecer.
  useEffect(() => {
    let valida = true;
    definirConsulta({ fase: 'carregando' });
    const servico = servicoAtual.current;
    const leitura =
      'consultarAnamneseParaFicha' in servico
        ? servico.consultarAnamneseParaFicha(pacienteId)
        : servico
            .consultarAnamnese(pacienteId)
            .then((dados) => ({ dados, podeEditar: true, faixa: null }));
    leitura
      .then(({ dados, podeEditar, faixa = null }) => {
        if (!valida) return;
        flushSync(() => {
          aplicar(dados, podeEditar);
          definirAviso('');
          definirRetryVisivel(false);
          definirConflitoVersao(false);
          definirConsulta({ fase: 'pronta', podeEditar, faixa });
        });
      })
      .catch((erro: unknown) => {
        if (!valida || descartarAcesso(erro)) return;
        flushSync(() => definirConsulta({ fase: 'erro', erro }));
      });
    return () => {
      valida = false;
    };
  }, [pacienteId, tentativaConsulta, aplicar, descartarAcesso]);

  /* Disponibilidade do histórico e roteiro sugerido chegam depois do primeiro desenho, e
     cada um atualiza a sua região sem recarregar a aba nem tocar no rascunho. */
  useEffect(() => {
    let valida = true;
    void Promise.resolve(historicoHabilitado)
      .then((disponivel) => {
        if (valida) flushSync(() => definirHistoricoDisponivel(disponivel));
      })
      .catch(() => {});
    return () => {
      valida = false;
    };
  }, [historicoHabilitado]);

  useEffect(() => {
    let valida = true;
    void Promise.resolve(roteiroSugerido)
      .then((linhas) => {
        if (valida) flushSync(() => definirRoteiro(linhas));
      })
      .catch(() => {});
    return () => {
      valida = false;
    };
  }, [roteiroSugerido]);

  // O roteiro e a ficha podem chegar em qualquer ordem. Uma edição em curso
  // conserva os seus controles, inclusive quando a rede entrega o roteiro tarde.
  useEffect(() => {
    if (consulta.fase !== 'pronta' || !consulta.podeEditar || rascunhoAberto || !sugestoes.length)
      return;
    definirEntradas((atuais) => {
      let mudou = false;
      const novas = atuais.map((entrada) => {
        if (entrada.pergunta || (entrada.inicial && entrada.inicial.estado !== 'pendente'))
          return entrada;
        const modelo = sugestoes.find(
          ({ secao, campo }) => secao === entrada.secao && campo === entrada.campo,
        );
        if (!modelo?.pergunta) return entrada;
        mudou = true;
        return { ...entrada, pergunta: modelo.pergunta, formatoSugerido: true as const };
      });
      return mudou ? novas : atuais;
    });
  }, [consulta, rascunhoAberto, sugestoes]);

  function existe(secao: string, campo: string): boolean {
    return entradas.some((entrada) => entrada.secao === secao && entrada.campo === campo);
  }

  function revelarCampo(id: string) {
    const campo = controle(envelope.current, id);
    const grupo = campo?.closest('details');
    if (grupo) grupo.open = true;
    return campo;
  }

  /* `flushSync` porque a versão imperativa acrescentava a pergunta NA HORA, e quem a usa
     conta com isso: adicionar e salvar em seguida — na tela ou na prova — não pode pegar
     a lista do render anterior e gravar uma anamnese sem o campo recém-criado. */
  function acrescentar(novas: readonly SugestaoAnamnese[]) {
    const criadas = novas.map(({ secao, campo, sugestao_etaria, pergunta }) =>
      entradaDe(secao, campo, true, undefined, sugestao_etaria, pergunta),
    );
    flushSync(() => {
      definirEntradas((atuais) => [...atuais, ...criadas]);
      definirEstados((atuais) => {
        const proximos = { ...atuais };
        for (const entrada of criadas) proximos[entrada.id] = 'pendente';
        return proximos;
      });
      definirAviso('');
    });
    avisarPendente.current(true);
    if (!passoCadastro) {
      for (const { id } of criadas) revelarCampo(`${PREFIXO_ESTADO}${id}`);
      const primeira = criadas[0];
      if (primeira) controle(envelope.current, `${PREFIXO_ESTADO}${primeira.id}`)?.focus();
    }
  }

  const faltantes = sugestoes.filter(
    ({ secao, campo }) =>
      (!permiteAutonomia || secao !== secaoAutonomia) &&
      (!passoCadastro || secaoAnamneseDoPasso(passoCadastro, secao)) &&
      !existe(secao, campo),
  );

  function adicionarDigitado() {
    const secao = leitura(envelope.current, ID_NOVA_SECAO).trim();
    const campo = leitura(envelope.current, ID_NOVO_CAMPO).trim();
    if (permiteAutonomia && secao === secaoAutonomia) {
      definirAviso('Use Avaliar autonomia ou escolha outro nome para a seção.');
      return;
    }
    if (!secao || !campo || existe(secao, campo)) {
      definirAviso('Informe seção e campo ainda não cadastrado.');
      return;
    }
    if (passoCadastro && !secaoAnamneseDoPasso(passoCadastro, secao)) {
      definirAviso(
        'Escolha uma seção deste passo. Para editar outra seção, abra a Anamnese na ficha.',
      );
      return;
    }
    acrescentar([{ secao, campo }]);
    const novaSecao = controle(envelope.current, ID_NOVA_SECAO);
    const novoCampo = controle(envelope.current, ID_NOVO_CAMPO);
    if (novaSecao instanceof HTMLInputElement) novaSecao.value = '';
    if (novoCampo instanceof HTMLInputElement) novoCampo.value = '';
  }

  const enviar = useCallback(async () => {
    const reservado = pendenteRef.current;
    if (!reservado) return;
    definirEnviando(true);
    definirAviso('Salvando anamnese…');
    try {
      const salvo = await servicoAtual.current.salvarAnamnese(
        pacienteId,
        reservado.entrada,
        reservado.chave,
      );
      definirPendente(null);
      avisarPendente.current(false);
      flushSync(() => {
        definirEnviando(false);
        aplicar(salvo);
        definirRetryVisivel(false);
        definirConflitoVersao(false);
        definirAviso('Anamnese salva.');
      });
      aoSalvarNoGuia?.(salvo, faixa);
    } catch (erro: unknown) {
      if (descartarAcesso(erro)) return;
      if (resultadoIncerto(erro)) {
        /* A reserva CONTINUA de pé: o envio pode ter sido gravado e a resposta se perdido.
           Salvar e Adicionar seguem travados e o rascunho inerte, para a confirmação usar
           a MESMA chave de idempotência e não duplicar versão. */
        flushSync(() => {
          definirEnviando(false);
          definirRetryVisivel(true);
          definirAviso(
            'Não foi possível confirmar o salvamento. Tente confirmar antes de editar novamente.',
          );
        });
        return;
      }
      definirPendente(null);
      const conflito = erro instanceof FalhaApi && erro.codigo === 'conflito_versao';
      flushSync(() => {
        definirEnviando(false);
        definirConflitoVersao(conflito);
        definirRetryVisivel(false);
        definirAviso(
          conflito
            ? 'A anamnese foi alterada por outra pessoa. Copie seu rascunho antes de recarregar a página para consultar a versão atual; suas alterações ainda não foram salvas.'
            : erro instanceof FalhaApi &&
                erro.codigo === 'entrada_invalida' &&
                reservado.entrada.secoes.some(({ respostas }) =>
                  respostas.some(({ pergunta }) => pergunta),
                )
              ? 'O roteiro pode ter mudado. Confira as respostas e, se precisar recarregar, copie o rascunho antes.'
              : mensagemFalha(erro),
        );
      });
    }
  }, [pacienteId, definirPendente, descartarAcesso, aplicar, aoSalvarNoGuia, faixa]);

  function enviarFormulario(formulario: HTMLFormElement) {
    if (consulta.fase !== 'pronta' || !consulta.podeEditar) return;
    if (pendenteRef.current || conflitoVersao) return;
    definirErroEntrada(null);
    const novaSecao = leitura(envelope.current, ID_NOVA_SECAO).trim();
    const novoCampo = leitura(envelope.current, ID_NOVO_CAMPO).trim();
    if (novaSecao || novoCampo) {
      definirAviso('Adicione o campo preenchido ou limpe seção e campo antes de salvar.');
      controle(envelope.current, novaSecao ? ID_NOVO_CAMPO : ID_NOVA_SECAO)?.focus();
      return;
    }
    const agrupadas = new Map<
      string,
      { id: string; camposEsperados: string[]; respostas: { campo: string }[] }
    >();
    for (const secao of secoes) {
      const foraDoPasso = passoCadastro && !secaoAnamneseDoPasso(passoCadastro, secao.id);
      agrupadas.set(secao.id, {
        id: secao.id,
        camposEsperados: foraDoPasso ? [...secao.camposEsperados] : [],
        respostas: foraDoPasso ? [...secao.respostas] : [],
      });
    }
    for (const entrada of entradas) {
      const secao = agrupadas.get(entrada.secao) ?? {
        id: entrada.secao,
        camposEsperados: [],
        respostas: [],
      };
      if (entrada.esperado) secao.camposEsperados.push(entrada.campo);
      const resposta = respostaDe(entrada);
      if (resposta.estado !== 'pendente') {
        let erro: Omit<ErroEntrada, 'entrada'> | undefined;
        if ('valor' in resposta && !resposta.valor.trim()) {
          const mensagem =
            entrada.pergunta?.tipo === 'multipla'
              ? 'Marque pelo menos uma opção.'
              : entrada.pergunta?.tipo === 'unica'
                ? 'Escolha uma opção.'
                : 'Preencha a resposta.';
          erro = { campo: 'valor', mensagem };
        } else if (
          'valor' in resposta &&
          entrada.pergunta?.tipo === 'texto' &&
          resposta.valor.length > limiteTextoOrientadoAnamnese
        ) {
          erro = {
            campo: 'valor',
            mensagem: `Use até ${limiteTextoOrientadoAnamnese} caracteres na resposta.`,
          };
        } else if ('fonte' in resposta && !resposta.fonte.trim()) {
          erro = { campo: 'fonte', mensagem: 'Informe a fonte.' };
        } else if ('data' in resposta && !doIso(resposta.data)) {
          erro = { campo: 'data', mensagem: 'Informe uma data válida no formato dia, mês e ano.' };
        }

        if (erro) {
          const erroComEntrada = { ...erro, entrada: entrada.id };
          flushSync(() => {
            definirAviso('');
            definirErroEntrada(erroComEntrada);
          });
          const campo = `anamnese-${erro.campo}-${entrada.id}`;
          const alvo = revelarCampo(erro.campo === 'data' ? `${campo}-texto` : campo);
          if (
            alvo instanceof HTMLInputElement &&
            (alvo.type === 'radio' || alvo.type === 'checkbox')
          ) {
            // O rótulo é a área visível da opção e precisa sair de trás do cabeçalho fixo.
            alvo.focus({ preventScroll: true });
            alvo.labels?.[0]?.scrollIntoView?.({
              block: 'center',
              inline: 'nearest',
              behavior: 'instant',
            });
          } else {
            alvo?.focus();
          }
          return;
        }
      }
      secao.respostas.push(resposta);
      agrupadas.set(entrada.secao, secao);
    }
    if (permiteAutonomia) {
      const dataPendente = dataIncompletaAutonomia(formulario);
      if (dataPendente) {
        definirAviso('Complete a data da atividade no formato dia, mês e ano ou limpe o campo.');
        for (const grupo of formulario.querySelectorAll(
          'details.autonomia, details.autonomia details',
        )) {
          if (grupo instanceof HTMLDetailsElement && grupo.contains(dataPendente))
            grupo.open = true;
        }
        dataPendente.focus();
        return;
      }
      const avaliacao = lerAutonomia(formulario);
      if (avaliacao || autonomia) {
        if (
          !avaliacao?.respostas.length ||
          !salvarAnamneseSchema.safeParse({ versao_esperada: 0, secoes: [avaliacao] }).success
        ) {
          const avisoVazio = autonomia
            ? 'Registre uma escolha ou observação por atividade avaliada ou restaure a avaliação salva.'
            : 'Registre uma escolha ou observação ou limpe a fonte e a data para descartar o rascunho de autonomia.';
          definirAviso(
            avaliacao?.respostas.length
              ? 'Informe a fonte e uma data válida para a avaliação de autonomia.'
              : avisoVazio,
          );
          const detalhes = formulario.querySelector('details.autonomia');
          if (detalhes instanceof HTMLDetailsElement) {
            detalhes.open = true;
            detalhes
              .querySelector<HTMLTextAreaElement>('textarea[name="autonomia-fonte"]')
              ?.focus();
          }
          return;
        }
        agrupadas.set(avaliacao.id, {
          ...avaliacao,
          camposEsperados: [],
          respostas: [...avaliacao.respostas],
        });
      }
    }
    // A ordem do roteiro pode diferir da sequência registrada. Uma edição em outra
    // seção não deve reordenar o histórico. Novos campos ficam no fim, na ordem de entrada.
    for (const anterior of secoes) {
      const atual = agrupadas.get(anterior.id);
      if (!atual || anterior.respostas.length < 2) continue;
      const ordem = new Map(anterior.respostas.map((r, i) => [r.campo, i]));
      atual.respostas.sort(
        (a, b) => (ordem.get(a.campo) ?? ordem.size) - (ordem.get(b.campo) ?? ordem.size),
      );
    }
    const validada = salvarAnamneseSchema.safeParse({
      versao_esperada: versaoRef.current,
      secoes: [...agrupadas.values()],
    });
    if (!validada.success) {
      definirAviso(AVISO_RESPOSTA_INVALIDA);
      return;
    }
    definirPendente({ entrada: validada.data, chave: crypto.randomUUID() });
    avisarPendente.current(true);
    void enviar();
  }

  function consultarHistorico() {
    // Chamado como método do serviço: extraí-lo perdia o `this` do `ClienteFFCM` real.
    if (!servicoAtual.current.consultarHistoricoAnamnese) return;
    definirHistoricoTravado(true);
    definirHistoricoOcupado(true);
    definirVersaoConsultada(null);
    definirHistoricoStatus('Carregando histórico…');
    void servicoAtual.current
      .consultarHistoricoAnamnese(pacienteId, cursorHistorico.current)
      .then((pagina) => {
        flushSync(() => {
          definirHistoricoOcupado(false);
          if (!pagina) {
            /* Sem página o botão PERMANECE travado: a navegação chegou ao fim e repetir a
               consulta devolveria o mesmo nada. Comportamento idêntico ao de antes. */
            definirHistoricoStatus('Não há outras versões.');
            return;
          }
          cursorHistorico.current = pagina.versao;
          const instante = pagina.criado_em ? new Date(pagina.criado_em) : null;
          const dataDaVersao =
            instante && !Number.isNaN(instante.getTime()) ? formatoDaVersao.format(instante) : null;
          definirHistoricoStatus(
            dataDaVersao ? `Versão ${pagina.versao} · ${dataDaVersao}` : `Versão ${pagina.versao}`,
          );
          definirVersaoConsultada(pagina);
          definirHistoricoRotulo('Versão anterior');
          definirHistoricoTravado(false);
        });
      })
      .catch((erro: unknown) => {
        if (descartarAcesso(erro)) return;
        flushSync(() => {
          definirHistoricoOcupado(false);
          definirHistoricoStatus(mensagemFalha(erro));
          definirHistoricoTravado(false);
        });
      });
  }

  function atualizarLeitura(perguntas: Entrada[]) {
    const revisadas: Record<string, RespostaServidor | null> = {};
    for (const entrada of perguntas) {
      const resposta = respostaDe(entrada);
      const validada = salvarAnamneseSchema.safeParse({
        versao_esperada: versaoRef.current,
        secoes: [{ id: entrada.secao, camposEsperados: [], respostas: [resposta] }],
      });
      const nova = validada.data?.secoes[0]?.respostas[0];
      if (nova) {
        const inicial = entrada.inicial;
        revisadas[entrada.id] =
          inicial?.estado === 'informado' &&
          nova.estado === 'informado' &&
          inicial.valor === nova.valor &&
          inicial.fonte === nova.fonte &&
          inicial.data === nova.data
            ? inicial
            : nova;
      } else revisadas[entrada.id] = null;
    }
    definirPrevias((atuais) => ({ ...atuais, ...revisadas }));
  }

  function origemDaResposta(entrada: Entrada) {
    const fonte = controle(envelope.current, `anamnese-fonte-${entrada.id}`);
    const data = controle(envelope.current, `anamnese-data-${entrada.id}`);
    if (!(fonte instanceof HTMLInputElement && data instanceof HTMLInputElement)) return null;
    return { fonte, data };
  }

  function usarEntrevista(entrada: Entrada) {
    const origem = origemDaResposta(entrada);
    if (!origem || travado) return;
    const { fonte, data } = origem;
    if (!entrevista) {
      if (!fonte.value.trim() || !doIso(data.value)) {
        definirAviso('Preencha a fonte e a data antes de reutilizá-las.');
        (fonte.value.trim() ? data : fonte).focus();
        return;
      }
      flushSync(() => definirEntrevista({ fonte: fonte.value, data: data.value }));
      fonte
        .closest('.anamnese-grupo')
        ?.querySelector<HTMLButtonElement>('.anamnese-aplicar-origem button')
        ?.focus();
      definirAviso('Fonte e data disponíveis para outras respostas desta entrevista.');
      return;
    }
    aplicarOrigem([entrada], 'resposta');
  }

  function aplicarOrigem(
    destinos: readonly Entrada[],
    alcance: 'resposta' | 'seção' | 'entrevista',
  ) {
    if (!entrevista || travado) return;
    const alteradas: Entrada[] = [];
    for (const entrada of destinos) {
      if (entrada.inicial && entrada.inicial.estado !== 'pendente') continue;
      const resposta = respostaDe(entrada);
      if (resposta.estado === 'pendente' || ('valor' in resposta && !resposta.valor.trim()))
        continue;
      const origem = origemDaResposta(entrada);
      if (!origem) continue;
      const { fonte, data } = origem;
      // O editor de data também pode conter uma data parcial, ainda sem valor ISO.
      if (fonte.value || data.value || leitura(envelope.current, `${data.id}-texto`)) continue;
      definirValorNativo(fonte, entrevista.fonte);
      definirValorNativo(data, entrevista.data);
      alteradas.push(entrada);
    }
    if (!alteradas.length) {
      definirAviso(
        'Nenhuma resposta alterada. Confira se a resposta está preenchida e se a fonte e a data estão vazias.',
      );
      return;
    }
    avisarPendente.current(true);
    definirErroEntrada((erro) =>
      erro && erro.campo !== 'valor' && alteradas.some(({ id }) => id === erro.entrada)
        ? null
        : erro,
    );
    definirPendencias(resumoAgora.current());
    atualizarLeitura(alteradas);
    const quantidade = alteradas.length === 1 ? '1 resposta' : `${alteradas.length} respostas`;
    definirAviso(
      `Fonte e data aplicadas a ${quantidade} nesta ${alcance}. Confira antes de salvar.`,
    );
  }

  function desenharEntrada(entrada: Entrada, podeEditar: boolean) {
    const estado = estados[entrada.id] ?? 'pendente';
    const tituloDoGrupo = `${rotuloExibicao(entrada.secao)} — ${rotuloExibicao(entrada.campo)}`;
    const pergunta = entrada.pergunta;
    const inicial = entrada.inicial?.estado === 'informado' ? entrada.inicial : undefined;
    const idValor = `anamnese-valor-${entrada.id}`;
    const erro = erroEntrada?.entrada === entrada.id ? erroEntrada : null;
    const erroValor = erro?.campo === 'valor' ? erro.mensagem : undefined;
    const idErroValor = erroValor ? `${idValor}-erro` : undefined;
    const informado = estado === 'informado';
    const aceitaResposta = informado || (estado === 'pendente' && !passoCadastro);
    return (
      <fieldset
        key={entrada.id}
        data-estado={estado}
        className={
          passoCadastro
            ? 'm-0 grid min-w-0 gap-sistema-2 rounded-superficie border-0 bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5'
            : podeEditar
              ? 'anamnese-pergunta'
              : 'm-0 grid min-w-0 gap-sistema-2 border-0 p-0'
        }
      >
        <legend className="sr-only">{tituloDoGrupo}</legend>
        <p aria-hidden="true" className="m-0 wrap-anywhere text-item">
          {passoCadastro ? tituloDoGrupo : rotuloExibicao(entrada.campo)}
        </p>
        {!podeEditar ? (
          <div className="grid min-w-0 gap-sistema-2 text-corpo">
            <p className="m-0">{ESTADOS.find(([valor]) => valor === estado)?.[1]}</p>
            {entrada.inicial?.estado === 'informado' ? (
              <p className="m-0 whitespace-pre-wrap wrap-anywhere">{entrada.inicial.valor}</p>
            ) : null}
            {entrada.inicial && entrada.inicial.estado !== 'pendente' ? (
              <p className="m-0 wrap-anywhere text-sistema-texto-secundario">
                {rotuloExibicao(entrada.inicial.fonte)} · {exibirDataCivil(entrada.inicial.data)}
              </p>
            ) : null}
          </div>
        ) : (
          <>
            <SelecaoAprimorada
              id={`${PREFIXO_ESTADO}${entrada.id}`}
              classeEnvelope="anamnese-estado mb-0 max-w-formulario"
              rotulo="Estado"
              defaultValue={entrada.inicial?.estado ?? 'pendente'}
            >
              {ESTADOS.map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </SelecaoAprimorada>
            {pergunta && pergunta.tipo !== 'texto' && usarLista(pergunta) ? (
              <SelecaoAprimorada
                id={idValor}
                rotulo="Resposta"
                classeEnvelope="mb-0 max-w-formulario"
                disabled={!aceitaResposta}
                marcaRotulo={informado ? 'obrigatório' : undefined}
                required={informado}
                erro={erroValor}
                defaultValue={inicial?.escolhas?.[0] ?? ''}
              >
                <option value="">Escolha uma opção</option>
                {pergunta.opcoes.map((opcao, indice) => (
                  <option key={opcao} value={indice}>
                    {opcao}
                  </option>
                ))}
              </SelecaoAprimorada>
            ) : pergunta && pergunta.tipo !== 'texto' ? (
              <fieldset
                disabled={!aceitaResposta}
                aria-invalid={erroValor ? true : undefined}
                aria-describedby={idErroValor}
                className="m-0 grid min-w-0 max-w-formulario gap-sistema-1 border-0 p-0"
              >
                <legend className="text-controle">
                  {pergunta.tipo === 'unica'
                    ? 'Escolha uma opção'
                    : 'Marque as opções que se aplicam'}
                  {informado ? <span className="sr-only">. Obrigatório.</span> : null}
                </legend>
                <div className="grid min-w-0 gap-x-sistema-3 gap-y-sistema-1 sm:grid-cols-2">
                  {pergunta.opcoes.map((opcao, indice) => (
                    <CaixaMarcar
                      key={opcao}
                      rotulo={opcao}
                      tipo={pergunta.tipo === 'unica' ? 'radio' : 'checkbox'}
                      id={indice === 0 ? idValor : undefined}
                      name={`anamnese-escolhas-${entrada.id}`}
                      value={indice}
                      defaultChecked={inicial?.escolhas?.includes(indice) ?? false}
                      required={pergunta.tipo === 'unica' && informado}
                      aria-invalid={erroValor ? true : undefined}
                      aria-describedby={idErroValor}
                      className="wrap-anywhere"
                    />
                  ))}
                </div>
                {erroValor ? (
                  <p id={idErroValor} className="m-0 text-meta text-sistema-erro">
                    {erroValor}
                  </p>
                ) : null}
              </fieldset>
            ) : (
              <>
                <AreaTexto
                  id={idValor}
                  rotulo="Resposta"
                  classeEnvelope="mb-0 max-w-formulario"
                  linhas={3}
                  disabled={!aceitaResposta}
                  defaultValue={inicial?.valor ?? ''}
                  marcaRotulo={informado ? 'obrigatório' : undefined}
                  erro={erroValor}
                  placeholder={pergunta ? `ex.: ${pergunta.exemplo}` : undefined}
                  aria-describedby={descritores(idValor, pergunta?.exemplo)}
                  maxLength={pergunta ? limiteTextoOrientadoAnamnese : undefined}
                />
                {pergunta ? (
                  <span id={`${idValor}-dica`} className="sr-only">
                    Exemplo. {pergunta.exemplo}
                  </span>
                ) : null}
              </>
            )}
            {pergunta &&
            pergunta.tipo !== 'texto' &&
            informado &&
            !passoCadastro &&
            entrada.campo.length <= 70 &&
            !existe(entrada.secao, `${entrada.campo} · Observações`) ? (
              <Botao
                peso="discreto"
                className="m-0 justify-self-start"
                disabled={travado}
                aoAtivar={() =>
                  acrescentar([{ secao: entrada.secao, campo: `${entrada.campo} · Observações` }])
                }
              >
                Adicionar observação sobre {entrada.campo}
              </Botao>
            ) : null}
            {!passoCadastro &&
            estado !== 'pendente' &&
            (!entrada.inicial || entrada.inicial.estado === 'pendente') ? (
              <div className="flex min-w-0 flex-wrap items-center gap-sistema-2 text-meta text-sistema-acao">
                {entrevista ? (
                  <span className="wrap-anywhere">
                    {entrevista.fonte} · {exibirDataCivil(entrevista.data)}
                  </span>
                ) : null}
                <Botao peso="discreto" disabled={travado} aoAtivar={() => usarEntrevista(entrada)}>
                  {entrevista ? 'Aplicar a esta resposta' : 'Reutilizar fonte e data na entrevista'}
                </Botao>
              </div>
            ) : null}
            <div className={passoCadastro ? 'contents' : 'anamnese-origem-pergunta'}>
              <Campo
                id={`anamnese-fonte-${entrada.id}`}
                rotulo="Fonte"
                marcaRotulo={estado === 'pendente' ? undefined : 'obrigatório'}
                erro={erro?.campo === 'fonte' ? erro.mensagem : undefined}
                classeEnvelope="mb-0 max-w-formulario"
                disabled={estado === 'pendente'}
                defaultValue={
                  entrada.inicial && entrada.inicial.estado !== 'pendente'
                    ? entrada.inicial.fonte
                    : ''
                }
              />
              <CampoData
                id={`anamnese-data-${entrada.id}`}
                rotulo="Data"
                required={estado !== 'pendente'}
                erro={erro?.campo === 'data' ? erro.mensagem : undefined}
                classeEnvelope="mb-0 max-w-formulario"
                disabled={estado === 'pendente'}
                defaultValue={
                  entrada.inicial && entrada.inicial.estado !== 'pendente'
                    ? entrada.inicial.data
                    : ''
                }
              />
            </div>
          </>
        )}
      </fieldset>
    );
  }

  if (descartada) return null;

  const travado = temPendente || enviando;
  const oferecerHistorico =
    !passoCadastro && historicoDisponivel && Boolean(servico.consultarHistoricoAnamnese);

  /* Um invólucro SÓ, o mesmo nó nas três fases. Isso não é detalhe de arrumação: os
     ouvintes nativos de `input` e `change` nascem nele na montagem, e trocar o nó ao sair
     do carregamento os deixaria pendurados num elemento que saiu da árvore. */
  const conteudo = () => {
    if (consulta.fase === 'carregando')
      return (
        <div className="grid min-w-0 gap-4">
          {/* Vazio de propósito: a regra global de `web/styles.css` desenha a forma do
              que vem para a região `[aria-busy] :empty`. */}
          <Esqueleto ocupado />
          {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as telas e as provas já usam. */}
          <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
            Carregando anamnese…
          </p>
        </div>
      );

    if (consulta.fase === 'erro')
      return (
        <div className="grid min-w-0 justify-items-start gap-4">
          {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
          <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
            {mensagemFalha(consulta.erro)}
          </p>
          <Botao
            className="m-0"
            peso="secundario"
            aoAtivar={() => definirTentativaConsulta((valor) => valor + 1)}
          >
            Tentar novamente
          </Botao>
        </div>
      );

    const { podeEditar } = consulta;
    const incompletas = new Set(pendencias);
    const pendentes = new Set(
      entradas
        .filter(
          (entrada) =>
            incompletas.has(entrada.id) &&
            (passoCadastro ? perguntaObrigatoriaNoGuia(entrada, sugestoes) : entrada.esperado),
        )
        .map(({ id }) => id),
    );
    function situacao(perguntas: Entrada[]) {
      const total = perguntas.filter(({ id }) => pendentes.has(id)).length;
      const quantidade = perguntas.length === 1 ? '1 pergunta' : `${perguntas.length} perguntas`;
      const completas = perguntas.filter(({ id }) => !incompletas.has(id)).length;
      return `${quantidade} · ${total === 1 ? '1 pendência' : `${total} pendências`} · ${completas} de ${perguntas.length} ${perguntas.length === 1 ? 'concluída' : 'concluídas'}`;
    }
    const secoesPendentes = new Set(
      entradas.filter(({ id }) => pendentes.has(id)).map(({ secao }) => secao),
    );
    const perguntasDoGuia =
      podeEditar && !passoCadastro && roteiro && entradas.length > 0
        ? roteiroConfiguradoDoGuia(sugestoes).filter(
            ({ secao, campo }) =>
              (!permiteAutonomia || secao !== secaoAutonomia) &&
              PASSOS_CADASTRO.some(
                ({ id }) => passoDaAnamnese(id) && secaoAnamneseDoPasso(id, secao),
              ) &&
              !existe(secao, campo),
          )
        : [];
    const resumo = !entradas.length
      ? somenteLeitura
        ? ''
        : 'Escolha uma pergunta sugerida ou crie a sua para começar.'
      : secoesPendentes.size
        ? `Seções com pendências: ${[...secoesPendentes].map(rotuloExibicao).join(', ')}.`
        : 'Nenhuma pendência identificada nos campos informados.';
    const sintese = entradas.filter(
      ({ secao, inicial }) =>
        (secaoAnamneseDoPasso('sintese', secao) ||
          secao === 'Síntese do case manager' ||
          secao === '[TESTE] Síntese do case manager') &&
        inicial?.estado === 'informado',
    );
    const necessidade = sintese.find(
      ({ secao, campo }) =>
        secaoAnamneseDoPasso('sintese', secao) &&
        ['Necessidades prioritárias', 'Necessidades'].includes(rotuloExibicao(campo)),
    )?.inicial;
    const revisao = versaoRef.current || null;
    type Grupo = { secao: string; perguntas: Entrada[]; disponiveis: SugestaoAnamnese[] };
    function prioridade(grupo: Grupo) {
      return grupo.perguntas.some(({ inicial }) => inicial && inicial.estado !== 'pendente')
        ? 0
        : 1;
    }
    const grupos = new Map<string, Grupo>();
    if (!passoCadastro) {
      function grupo(secao: string) {
        const existente = grupos.get(secao);
        if (existente) return existente;
        const novo: Grupo = { secao, perguntas: [], disponiveis: [] };
        grupos.set(secao, novo);
        return novo;
      }
      // Preserve a ordem do roteiro dentro de cada conjunto de seções.
      if (podeEditar) {
        for (const { secao } of sugestoes) grupo(secao);
        for (const secao of secoes) if (!permiteAutonomia || secao !== autonomia) grupo(secao.id);
      }
      for (const entrada of entradas) grupo(entrada.secao).perguntas.push(entrada);
      if (podeEditar)
        for (const sugestao of faltantes) grupo(sugestao.secao).disponiveis.push(sugestao);
    }

    const ordenados = [...grupos.values()].sort((a, b) => prioridade(a) - prioridade(b));
    const registradas = passoCadastro
      ? []
      : secoes.flatMap(({ id, respostas }) => {
          const preenchidas = respostas.filter((r) => r.estado !== 'pendente');
          return preenchidas.length ? [{ id, preenchidas }] : [];
        });
    const lendo = registradas.length > 0 && !editando;
    const registrosSalvos = lendo ? registradas.flatMap(({ preenchidas }) => preenchidas) : [];
    const informadas = registrosSalvos.filter(({ estado }) => estado === 'informado').length;
    const desconhecidas = registrosSalvos.filter(({ estado }) => estado === 'desconhecido').length;
    const naoAplicaveis = registrosSalvos.length - informadas - desconhecidas;
    const ids = registradas.map(({ id }) => id);
    const abertas = expandidas ?? new Set(ids.length >= 4 ? ids.slice(0, 1) : ids);
    const todasAbertas = ids.every((id) => abertas.has(id));
    function consultarSecao(indice: number) {
      const secao = registradas[indice];
      if (!secao) return;
      if (!abertas.has(secao.id)) {
        flushSync(() => definirExpandidas(new Set(abertas).add(secao.id)));
      }
      const alvo = envelope.current?.querySelectorAll<HTMLElement>('.leitura-anamnese h3')[indice];
      alvo?.focus({ preventScroll: true });
      alvo?.scrollIntoView?.({ block: 'start' });
    }
    function editarSecao(id: string) {
      flushSync(() => definirEditando(true));
      const indice = ordenados.findIndex((grupo) => grupo.secao === id);
      const alvo =
        id === secaoAutonomia && permiteAutonomia
          ? envelope.current?.querySelector<HTMLDetailsElement>('details.autonomia')
          : envelope.current?.querySelectorAll<HTMLDetailsElement>('.anamnese-grupo > details')[
              indice
            ];
      if (alvo) abrirGrupo(alvo);
    }
    function abrirGrupo(alvo: HTMLDetailsElement) {
      alvo.open = true;
      alvo.querySelector('summary')?.focus({ preventScroll: true });
      alvo.scrollIntoView?.({ block: 'start' });
    }
    return (
      <div className="grid min-w-0 gap-sistema-4">
        <header className="grid min-w-0 gap-sistema-2 wrap-anywhere">
          {passoCadastro ? null : (
            <div className="flex flex-wrap items-baseline justify-between gap-sistema-2">
              <h2 className="m-0 text-secao">Anamnese de coordenação</h2>
              {revisao ? (
                <p className="m-0 text-meta text-sistema-texto-secundario">
                  Versão {revisao}
                  {ultimaRevisao ? ` · Última revisão em ${ultimaRevisao}` : ''}
                </p>
              ) : null}
            </div>
          )}
          {lendo && registradas.length > 1 ? (
            <div className="indice-leitura">
              <select
                data-navegacao-entrevista=""
                aria-label="Ir para uma seção das respostas salvas"
                className="min-h-alvo-toque min-w-0 max-w-full rounded-sistema-controle border border-sistema-divisor bg-sistema-superficie px-sistema-3 text-controle text-sistema-acao"
                defaultValue=""
                onChange={(evento) => {
                  const indice = evento.currentTarget.selectedIndex - 1;
                  evento.currentTarget.value = '';
                  consultarSecao(indice);
                }}
              >
                <option value="" disabled>
                  Ir para uma seção
                </option>
                {registradas.map(({ id }, indice) => (
                  <option key={id} value={indice}>
                    {rotuloExibicao(id)}
                  </option>
                ))}
              </select>
              <Botao
                peso="discreto"
                aoAtivar={() => definirExpandidas(new Set(todasAbertas ? [] : ids))}
              >
                {todasAbertas ? 'Recolher seções' : 'Abrir todas'}
              </Botao>
            </div>
          ) : null}
          {registradas.length && consulta.podeEditar ? (
            <div className="flex flex-wrap items-center gap-sistema-2">
              <Botao
                peso={lendo ? 'principal' : 'secundario'}
                disabled={travado}
                aoAtivar={() => definirEditando(!editando)}
              >
                {lendo
                  ? rascunhoAberto
                    ? 'Continuar preenchimento'
                    : 'Editar respostas'
                  : 'Ver respostas salvas'}
              </Botao>
              {lendo && permiteAutonomia ? (
                <Botao
                  peso="secundario"
                  disabled={travado}
                  aoAtivar={() => {
                    if (!autonomia) {
                      editarSecao(secaoAutonomia);
                      return;
                    }
                    consultarSecao(ids.indexOf(autonomia.id));
                  }}
                >
                  {autonomia ? 'Ver avaliação de autonomia' : 'Avaliar autonomia'}
                </Botao>
              ) : null}
              {rascunhoAberto && lendo ? (
                <span className="text-meta">Alterações em rascunho</span>
              ) : null}
              {lendo && oferecerHistorico ? (
                <Botao
                  peso="discreto"
                  aoAtivar={() => {
                    const titulo =
                      envelope.current?.querySelector<HTMLElement>('[data-historico] h3');
                    titulo?.focus();
                  }}
                >
                  Ver versões
                </Botao>
              ) : null}
              {lendo && aviso ? <output>{aviso}</output> : null}
            </div>
          ) : null}
          {lendo ? (
            <section className="anamnese-resumo">
              <h3 className="m-0 text-item">Resumo da entrevista</h3>
              <p className="m-0 text-meta">
                {registradas.length === 1
                  ? '1 seção com registros'
                  : `${registradas.length} seções com registros`}{' '}
                ·{' '}
                {rascunhoAberto
                  ? 'Esta é a última versão salva.'
                  : perguntasDoGuia.length && !secoesPendentes.size
                    ? 'Há perguntas do cadastro guiado para completar.'
                    : resumo}
              </p>
              <p className="m-0 text-meta">
                {informadas === 1 ? '1 resposta informada' : `${informadas} respostas informadas`}
                {desconhecidas ? ` · ${desconhecidas} com informação desconhecida` : ''}
                {naoAplicaveis ? ` · ${naoAplicaveis} sem aplicação` : ''}
              </p>
              {sintese.length ? (
                <LeituraDaSecao perguntas={sintese} />
              ) : (
                <p className="m-0 text-meta">A síntese ainda não foi registrada.</p>
              )}
              {podeEditar &&
              caminhosDoCaso &&
              aoCriarObjetivo &&
              necessidade?.estado === 'informado' &&
              necessidade.valor.trim() ? (
                <>
                  <AbrirPlano
                    caminhos={caminhosDoCaso}
                    pendente={rascunhoAberto || travado}
                    criar={() => aoCriarObjetivo(necessidade.valor)}
                  />
                  {rascunhoAberto ? (
                    <p className="m-0 text-meta">Salve as alterações antes de criar um objetivo.</p>
                  ) : null}
                </>
              ) : null}
            </section>
          ) : null}
          <div hidden={lendo} className={lendo ? 'hidden' : 'contents'}>
            {!lendo && resumo && (!perguntasDoGuia.length || secoesPendentes.size > 0) ? (
              <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">{resumo}</p>
            ) : null}
            {!passoCadastro && (ordenados.length > 1 || permiteAutonomia || oferecerHistorico) ? (
              <div
                data-navegacao-entrevista=""
                className="flex min-w-0 flex-wrap items-center gap-sistema-2"
              >
                {ordenados.length > 1 ? (
                  <select
                    aria-label="Ir para uma seção da entrevista"
                    className="min-h-alvo-toque min-w-0 max-w-full rounded-sistema-controle border border-sistema-divisor bg-sistema-superficie px-sistema-3 text-controle text-sistema-acao"
                    disabled={travado}
                    defaultValue=""
                    onChange={(evento) => {
                      const indice = evento.currentTarget.selectedIndex - 1;
                      evento.currentTarget.value = '';
                      const alvo = envelope.current?.querySelectorAll<HTMLDetailsElement>(
                        '.anamnese-grupo > details',
                      )[indice];
                      if (alvo) abrirGrupo(alvo);
                    }}
                  >
                    <option value="" disabled>
                      Ir para uma seção
                    </option>
                    {ordenados.map(({ secao, perguntas }, indice) => (
                      <option key={secao} value={indice}>
                        {rotuloExibicao(secao)}
                        {secoesPendentes.has(secao)
                          ? ' · Pendente'
                          : !perguntas.length
                            ? ' · Sugestões'
                            : ''}
                      </option>
                    ))}
                  </select>
                ) : null}
                {permiteAutonomia ? (
                  <Botao
                    className="m-0"
                    peso="secundario"
                    disabled={travado}
                    aoAtivar={() => {
                      const matriz =
                        envelope.current?.querySelector<HTMLDetailsElement>('details.autonomia');
                      if (matriz) abrirGrupo(matriz);
                    }}
                  >
                    Ir à matriz de autonomia
                  </Botao>
                ) : null}
                {oferecerHistorico && podeEditar ? (
                  <Botao
                    className="m-0"
                    peso="discreto"
                    disabled={travado}
                    aoAtivar={() => {
                      const titulo =
                        envelope.current?.querySelector<HTMLElement>('[data-historico] h3');
                      titulo?.focus({ preventScroll: true });
                      titulo?.scrollIntoView?.({ block: 'center' });
                    }}
                  >
                    Ver versões
                  </Botao>
                ) : null}
              </div>
            ) : null}
            {!lendo && !passoCadastro && sintese.length > 0 ? (
              <section className="grid gap-sistema-2 rounded-superficie bg-sistema-hoje pt-sistema-4 text-sistema-acao">
                <h3 className="m-0 px-sistema-4 text-item">Síntese registrada</h3>
                <LeituraDaSecao perguntas={sintese} />
              </section>
            ) : null}
            {perguntasDoGuia.length ? (
              <details className="min-w-0 rounded-superficie border border-sistema-divisor px-sistema-3">
                <summary className="min-h-alvo-toque cursor-pointer py-sistema-3 text-item text-sistema-acao">
                  Cadastro guiado · Complementar a entrevista
                </summary>
                <div className="grid min-w-0 gap-sistema-2 pb-sistema-3">
                  <p className="m-0 text-meta text-sistema-texto-secundario">
                    Há{' '}
                    {perguntasDoGuia.length === 1
                      ? '1 pergunta disponível'
                      : `${perguntasDoGuia.length} perguntas disponíveis`}{' '}
                    no roteiro atual. O guia conta etapas completas. As respostas já registradas
                    continuam na ficha.
                  </p>
                  <div className="flex min-w-0 flex-wrap items-end gap-sistema-2">
                    <label className="grid min-w-0 max-w-full flex-1 gap-sistema-1 text-meta">
                      Pergunta por seção
                      <select
                        ref={escolhaGuia}
                        data-navegacao-entrevista=""
                        className="min-h-alvo-toque min-w-0 w-full rounded-superficie border border-sistema-divisor bg-sistema-superficie px-sistema-2 text-corpo"
                        disabled={travado}
                      >
                        {[...new Set(perguntasDoGuia.map(({ secao }) => secao))].map((secao) => (
                          <optgroup key={secao} label={rotuloExibicao(secao)}>
                            {perguntasDoGuia.map((pergunta, indice) =>
                              pergunta.secao === secao ? (
                                <option key={pergunta.campo} value={indice}>
                                  {rotuloExibicao(pergunta.campo)}
                                </option>
                              ) : null,
                            )}
                          </optgroup>
                        ))}
                      </select>
                    </label>
                    <Botao
                      className="m-0"
                      peso="secundario"
                      disabled={travado}
                      aoAtivar={(evento) => {
                        const pergunta = perguntasDoGuia[Number(escolhaGuia.current?.value)];
                        if (!pergunta) return;
                        const bloco = evento.currentTarget.closest('details');
                        if (bloco) bloco.open = false;
                        acrescentar([pergunta]);
                      }}
                    >
                      Continuar
                    </Botao>
                  </div>
                </div>
              </details>
            ) : null}
            {consulta.podeEditar && !faixa ? (
              <p className="m-0 text-corpo text-sistema-texto-secundario">
                Nascimento indisponível. As sugestões seguem o roteiro comum.
              </p>
            ) : null}
          </div>
          {!consulta.podeEditar ? (
            <p className="m-0 text-corpo text-sistema-texto-secundario">
              Consulta administrativa. A edição exige vínculo ativo com o caso.
            </p>
          ) : null}
          {secoes.length ? null : (
            <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">
              Nenhuma pergunta registrada ainda.
            </p>
          )}
        </header>
        {lendo ? (
          <section aria-label="Respostas salvas" className="leitura-anamnese">
            {registradas.map(({ id, preenchidas }, indice) => {
              const aberta = abertas.has(id);
              const painel = `${idLeitura}-${indice}`;
              return (
                <div key={id} data-recolhida={!aberta || undefined}>
                  <div className="titulo-leitura">
                    <h3
                      tabIndex={-1}
                      className={
                        id === autonomia?.id
                          ? 'm-0 text-item leitura-autonomia-titulo'
                          : 'm-0 text-item'
                      }
                    >
                      <button
                        type="button"
                        aria-expanded={aberta}
                        aria-controls={painel}
                        onClick={() => {
                          const proximas = new Set(abertas);
                          if (aberta) proximas.delete(id);
                          else proximas.add(id);
                          definirExpandidas(proximas);
                        }}
                      >
                        <ChevronDown aria-hidden="true" size={18} />
                        {rotuloExibicao(id)}
                      </button>
                    </h3>
                    {podeEditar && aberta ? (
                      <Botao
                        peso="discreto"
                        disabled={travado}
                        rotuloLeitura={`Editar esta seção · ${rotuloExibicao(id)}`}
                        aoAtivar={() => editarSecao(id)}
                      >
                        Editar esta seção
                      </Botao>
                    ) : null}
                  </div>
                  <div id={painel} hidden={!aberta}>
                    {autonomia?.id === id && preenchidas[0] ? (
                      <>
                        <LeituraAutonomia secao={autonomia} />
                        <div className="flex flex-wrap items-center justify-between gap-sistema-2 px-sistema-4">
                          <p className="m-0 text-meta text-sistema-texto-secundario">
                            Fonte da avaliação · {rotuloExibicao(preenchidas[0].fonte)} ·{' '}
                            {exibirDataCivil(preenchidas[0].data)}
                          </p>
                          {podeEditar && caminhosDoCaso ? (
                            <AbrirPlano
                              caminhos={caminhosDoCaso}
                              pendente={rascunhoAberto || travado}
                            />
                          ) : null}
                        </div>
                      </>
                    ) : (
                      <RespostasParaLeitura secao={id} respostas={preenchidas} />
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        ) : null}
        <Formulario
          aoEnviar={(formulario) => {
            if (!lendo) enviarFormulario(formulario);
          }}
          noValidate
          className="m-0 grid min-w-0 max-w-none gap-sistema-4 lateral:gap-sistema-5"
        >
          <div hidden={lendo} className={lendo ? 'hidden' : 'contents'}>
            {/* `inert` enquanto há gravação reservada: o rascunho não pode mudar entre a
              reserva e a confirmação, senão a chave de idempotência deixaria de descrever
              o que foi enviado. */}
            <div className="grid min-w-0 gap-sistema-4" inert={temPendente}>
              {podeEditar && !passoCadastro && entradas.length ? (
                <p className="m-0 text-meta text-sistema-texto-secundario">
                  Escreva ou escolha uma resposta para marcar “Informado”. Para registrar
                  “Desconhecido” ou “Não se aplica”, escolha o estado. Informe a fonte e a data em
                  cada registro.
                </p>
              ) : null}
              {passoCadastro
                ? entradas.map((entrada) => desenharEntrada(entrada, podeEditar))
                : ordenados.map(({ secao, perguntas, disponiveis }) => (
                    <div
                      key={secao}
                      data-edicao={podeEditar || undefined}
                      className="anamnese-grupo relative min-w-0 rounded-superficie border border-sistema-divisor bg-sistema-superficie"
                    >
                      <details
                        className="min-w-0"
                        onToggle={(evento) => {
                          if (!evento.currentTarget.open && podeEditar && perguntas.length)
                            atualizarLeitura(perguntas);
                        }}
                      >
                        <summary
                          aria-label={
                            podeEditar
                              ? `${rotuloExibicao(secao)} · Editar seção`
                              : rotuloExibicao(secao)
                          }
                          className="min-h-alvo-toque cursor-pointer rounded-superficie bg-sistema-hoje py-sistema-3 pr-24 pl-sistema-4 wrap-anywhere font-semibold text-item text-sistema-acao"
                        >
                          {rotuloExibicao(secao)}
                        </summary>
                        <div className="grid min-w-0 gap-sistema-4 border-t border-sistema-divisor p-sistema-4 lateral:p-sistema-5">
                          {perguntas.length ? (
                            <p className="m-0 text-meta">{situacao(perguntas)}</p>
                          ) : null}
                          {entrevista && perguntas.length && podeEditar ? (
                            <div className="anamnese-aplicar-origem">
                              <strong>
                                {entrevista.fonte} · {exibirDataCivil(entrevista.data)}
                              </strong>
                              <p>
                                Aplicar somente às novas respostas com estado definido e sem fonte
                                nem data. Confira se todas têm a mesma origem.
                              </p>
                              <Botao
                                peso="secundario"
                                disabled={travado}
                                aoAtivar={() => aplicarOrigem(perguntas, 'seção')}
                              >
                                Aplicar nesta seção
                              </Botao>
                              <Botao
                                peso="secundario"
                                disabled={travado}
                                aoAtivar={() => aplicarOrigem(entradas, 'entrevista')}
                              >
                                Aplicar em toda a entrevista
                              </Botao>
                              <Botao peso="discreto" aoAtivar={() => definirEntrevista(null)}>
                                Encerrar entrevista
                              </Botao>
                            </div>
                          ) : null}
                          {!perguntas.length && !disponiveis.length ? (
                            <p className="m-0 text-corpo text-sistema-texto-secundario">
                              Nenhuma pergunta registrada nesta seção.
                            </p>
                          ) : null}
                          {perguntas.map((entrada) => desenharEntrada(entrada, podeEditar))}
                          {disponiveis.length ? (
                            <div className="grid min-w-0 gap-sistema-2">
                              <h3 className="m-0 font-sans text-controle">Perguntas sugeridas</h3>
                              <ul className="m-0 flex min-w-0 list-none flex-wrap gap-sistema-2 p-0">
                                {disponiveis.map((sugestao) => (
                                  <li key={sugestao.campo}>
                                    <Botao
                                      peso="discreto"
                                      className="m-0 max-w-full justify-start wrap-anywhere text-left"
                                      disabled={travado}
                                      aoAtivar={() => acrescentar([sugestao])}
                                    >
                                      Adicionar {rotuloExibicao(sugestao.campo)}
                                    </Botao>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                        </div>
                      </details>
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-sistema-3 right-sistema-4 flex items-center gap-sistema-1 text-meta text-sistema-acao"
                      >
                        {podeEditar ? <PencilLine size={15} /> : null}
                        <span className="anamnese-recolhida">{podeEditar ? 'Editar' : 'Ler'}</span>
                        <span className="anamnese-aberta">Fechar</span>
                      </span>
                      {perguntas.length ? (
                        <div className="anamnese-recolhida">
                          <p className="m-0 px-sistema-4 py-sistema-2 text-meta text-sistema-texto-secundario">
                            {situacao(perguntas)}
                          </p>
                          {podeEditar ? (
                            <LeituraDaSecao perguntas={perguntas} previas={previas} />
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ))}
            </div>

            {consulta.podeEditar ? (
              <>
                {faltantes.length ? (
                  <div className="grid min-w-0 justify-items-start gap-3">
                    {passoCadastro ? (
                      <SelecaoAprimorada
                        id="anamnese-sugeridas"
                        rotulo="Perguntas sugeridas"
                        classeEnvelope="mb-0 w-full max-w-formulario"
                        value=""
                        disabled={travado}
                        onChange={(evento) => {
                          const escolhida = faltantes[Number(evento.currentTarget.value)];
                          if (escolhida && !existe(escolhida.secao, escolhida.campo))
                            acrescentar([escolhida]);
                        }}
                      >
                        <option value="">Escolha uma pergunta sugerida</option>
                        {faltantes.map(({ secao, campo }, indice) => (
                          <option key={`${secao}::${campo}`} value={String(indice)}>
                            {`${rotuloExibicao(secao)} — ${rotuloExibicao(campo)}`}
                          </option>
                        ))}
                      </SelecaoAprimorada>
                    ) : null}
                    <Botao
                      className="m-0"
                      peso="secundario"
                      disabled={travado}
                      aoAtivar={() => acrescentar(faltantes)}
                    >
                      Adicionar todas as sugeridas
                    </Botao>
                  </div>
                ) : null}
                <div className="grid min-w-0 gap-sistema-3 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5">
                  <Campo
                    id={ID_NOVA_SECAO}
                    rotulo="Outra seção"
                    classeEnvelope="mb-0 max-w-formulario"
                    disabled={temPendente}
                  />
                  <Campo
                    id={ID_NOVO_CAMPO}
                    rotulo="Outro campo"
                    classeEnvelope="mb-0 max-w-formulario"
                    disabled={temPendente}
                  />
                  <Botao
                    className="m-0 justify-self-start"
                    peso="secundario"
                    disabled={travado}
                    aoAtivar={adicionarDigitado}
                  >
                    Adicionar campo
                  </Botao>
                </div>
                {permiteAutonomia ? (
                  <details
                    className="autonomia"
                    inert={temPendente}
                    key={versaoRef.current}
                    open={!!autonomia}
                  >
                    <summary>{autonomia ? 'Avaliação de autonomia' : 'Avaliar autonomia'}</summary>
                    <MatrizAutonomia secao={autonomia} />
                  </details>
                ) : null}
                <div
                  className={
                    passoCadastro
                      ? ''
                      : 'anamnese-acoes sticky z-10 rounded-superficie border border-sistema-divisor bg-sistema-superficie p-sistema-2 shadow-cartao'
                  }
                >
                  <div className="flex min-w-0 flex-wrap items-center justify-end gap-sistema-2">
                    {!passoCadastro && rascunhoAberto ? (
                      <span className="mr-auto text-meta text-sistema-acao">
                        Alterações em rascunho
                      </span>
                    ) : null}
                    <Botao
                      className="m-0"
                      id="anamnese-salvar"
                      peso="principal"
                      tipo="submit"
                      disabled={travado || conflitoVersao}
                      aria-busy={(enviando && !retryVisivel) || undefined}
                    >
                      {passoCadastro ? 'Salvar e continuar' : 'Salvar anamnese'}
                      {enviando && !retryVisivel ? <Indicador /> : null}
                    </Botao>
                    {retryVisivel ? (
                      <Botao
                        className="m-0"
                        peso="secundario"
                        disabled={enviando}
                        aria-busy={enviando || undefined}
                        aoAtivar={() => void enviar()}
                      >
                        Tentar confirmar salvamento
                        {enviando ? <Indicador /> : null}
                      </Botao>
                    ) : null}
                  </div>

                  {/* Um recado por vez, no mesmo nó de antes: é onde as provas e os leitores de
              tela já procuram. */}
                  {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as provas procuram dentro do formulário. */}
                  <p
                    role="status"
                    aria-live="polite"
                    data-tone={conflitoVersao ? 'error' : undefined}
                    className="m-0 max-w-texto wrap-anywhere text-meta text-sistema-texto-secundario empty:hidden"
                  >
                    {erroEntrada?.mensagem ?? aviso}
                  </p>
                </div>
              </>
            ) : null}
          </div>
          {caminhosDoCaso && !passoCadastro ? (
            <ContinuarNoCaso
              incluirPlano={podeEditar && !(lendo && autonomia)}
              caminhos={caminhosDoCaso}
              pendente={rascunhoAberto || travado}
            />
          ) : null}
          {consulta.podeEditar && oferecerHistorico ? (
            <section data-historico="" className="grid min-w-0 justify-items-start gap-3">
              <h3 tabIndex={-1} className="m-0 font-sans text-item">
                Histórico de versões
              </h3>
              <Botao
                className="m-0"
                peso="discreto"
                disabled={historicoTravado}
                aria-busy={historicoOcupado || undefined}
                aoAtivar={consultarHistorico}
              >
                {historicoRotulo}
                {historicoOcupado ? <Indicador /> : null}
              </Botao>
              {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
              <p
                role="status"
                aria-live="polite"
                className="m-0 text-(length:--texto-1) text-texto-suave empty:hidden"
              >
                {historicoStatus}
              </p>
              {versaoConsultada ? (
                <div className="leitura-anamnese w-full min-w-0 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5">
                  {autorId ? (
                    <details className="text-meta text-sistema-texto-secundario">
                      <summary className="min-h-alvo-toque cursor-pointer py-sistema-2 text-sistema-acao">
                        Autoria ·{' '}
                        {autor && autor !== autorId
                          ? rotuloExibicao(autor)
                          : 'Consultar identificador'}
                      </summary>
                      Identificador da conta · {autorId}
                    </details>
                  ) : null}
                  {versaoConsultada.secoes.map(({ id, respostas }) => (
                    <div key={id}>
                      <h4 className="titulo-leitura m-0 text-item">{rotuloExibicao(id)}</h4>
                      <RespostasParaLeitura secao={id} respostas={respostas} />
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}
        </Formulario>
      </div>
    );
  };

  return (
    <>
      {operarPreAnamnese && (!passoCadastro || passoCadastro === 'historia') ? (
        <PainelPreAnamnese
          recolhivel={!passoCadastro}
          operar={operarPreAnamnese}
          acessoPerdido={descartarAcesso}
          clinica={{
            versao: versaoRef.current,
            secoes,
            podeRevisar:
              consulta.fase === 'pronta' && consulta.podeEditar && !rascunhoAberto && !travado,
            emRevisao: definirEmRevisao,
            aoIncorporar: (resultado) => {
              aplicar(resultado);
              definirEdicaoIncorporada((versao) => versao + 1);
            },
            aoRecarregar: () => definirTentativaConsulta((tentativa) => tentativa + 1),
          }}
        />
      ) : null}
      <div ref={envelope} className="min-w-0" inert={emRevisao}>
        <Fragment key={edicaoIncorporada}>{conteudo()}</Fragment>
      </div>
    </>
  );
}

/** Interface isolada; montagem depende da integração segura do servidor. */
