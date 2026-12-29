import { flushSync } from 'react-dom';
import type { DicaDeUso } from './dicas-de-uso.js';
import { DicaContextual } from './componentes/ui/dica-contextual.js';
import {
  type RetomadaFinanceiro as Retomada,
  retomadaFinanceiro,
} from './retomada-administracao.js';
import {
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  type RefObject,
  Suspense,
  createContext,
  lazy,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Aba, Abas, FaixaAbas, PainelAba } from './componentes/ui/abas.js';
import { Botao, type PesoBotao } from './componentes/ui/botao.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { SelecaoSimples } from './componentes/ui/selecao-simples.js';
import { Campo } from './componentes/ui/campo.js';
import { paraVisivel } from './componentes/ui/data-civil.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { MarcaEstado, type TomMarcaEstado } from './componentes/ui/marca-estado.js';
import './estilos/financeiro.css';
import {
  CalendarCheck,
  ReceiptText,
  Users,
  Clock3,
  Wallet,
  Calculator,
  Files,
  LoaderCircle,
} from 'lucide-react';
import type {
  ApuracaoRepasse,
  CatalogoFinanceiro,
  DespesaVersao,
  ValorAcordado,
} from '../packages/contracts/src/financeiro.ts';
import {
  MIMES_COMPROVANTE,
  TAMANHO_MAXIMO_COMPROVANTE_BYTES,
} from '../packages/contracts/src/financeiro.ts';
import {
  abaDaRotaFinanceira,
  assinarRota,
  registrarAbaNoEndereco,
} from './navegacao-financeiro.js';
import { nomeComprovante, type ServicoFinanceiro } from './servico-financeiro-http.js';

/** Valor é inteiro em centavos no contrato. A conversão vive só aqui: nenhuma tela manda
 * número com vírgula para o servidor, e nenhum contrato carrega texto formatado. */
export function formatarCentavos(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Aceita "1234,56", "1234.56" e "1234". Recusa qualquer outra coisa devolvendo null — não
 * arredonda, não adivinha e não aceita número negativo ou com mais de dois decimais. */
export function lerCentavos(texto: string): number | null {
  const limpo = texto.trim().replace(/\s/g, '').replace(/^R\$/, '');
  if (!/^\d{1,9}([.,]\d{1,2})?$/.test(limpo)) return null;
  const [inteiro, decimal = ''] = limpo.replace(',', '.').split('.');
  const centavos = Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'));
  return Number.isSafeInteger(centavos) && centavos > 0 ? centavos : null;
}

const SITUACOES: Record<string, { rotulo: string; tom: TomMarcaEstado }> = {
  apurada: { rotulo: 'Apurada', tom: 'padrao' },
  pendente_resolucao: { rotulo: 'Turno em aberto, pendente de resolução', tom: 'contorno' },
  pendente_valor: { rotulo: 'Sem valor vigente na data', tom: 'contorno' },
};

const formatadorDia = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
const formatadorInstante = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  // Com segundos: duas apurações do mesmo período precisam ser distinguíveis (FR-070).
  timeStyle: 'medium',
  timeZone: 'America/Sao_Paulo',
});

/** Instante do contrato em dd/mm/aaaa (com hora, quando pedida) no fuso da operação. */
export function instanteLegivel(iso: string, comHora = false): string {
  const instante = new Date(iso);
  if (Number.isNaN(instante.getTime())) return iso;
  return (comHora ? formatadorInstante : formatadorDia).format(instante).replace(', ', ' às ');
}

/** Data civil do contrato (aaaa-mm-dd) em dd/mm/aaaa. */
export function diaLegivel(iso: string): string {
  return paraVisivel(iso) || iso;
}

/** Cartão de uma área da aba: superfície branca, filete e o respiro do Sistema. */
export const CLASSES_CARTAO =
  'grid min-w-0 gap-sistema-4 rounded-cartao border border-borda bg-superficie p-sistema-4 intermediaria:p-sistema-5';
/* `.administracao-conteudo form` (camada legado, compartilhada) dá moldura e 54ch a todo
   formulário da área. Aqui o cartão já é a moldura: as utilitárias desfazem a herdada. */
export const CLASSES_FORM =
  'm-0 grid min-w-0 max-w-none gap-sistema-4 rounded-none border-0 bg-transparent p-0';
export const CLASSES_TITULO_CARTAO = 'm-0 font-sans text-item text-sistema-texto';
export const CLASSES_RECADO = 'm-0 text-meta text-sistema-texto-secundario empty:hidden';

type IdAba = Retomada['aba'];

const SECOES = {
  'fechar-mes': [CalendarCheck, 'Confira as pendências e os totais do mês em sete passos.'],
  mensal: [
    ReceiptText,
    'Veja quem tem saldo a receber, mensalidades a lançar ou turnos a decidir.',
  ],
  familias: [Users, 'Consulte o contrato da família e registre cobranças e recebimentos.'],
  valores: [
    Clock3,
    'Consulte o valor combinado com cada profissional e registre quando ele passa a valer.',
  ],
  despesas: [Wallet, 'Confira os gastos de cada caso e anexe os comprovantes.'],
  apuracao: [
    Calculator,
    'Veja quanto pagar a cada profissional e quais turnos ainda precisam de revisão.',
  ],
  'notas-fiscais': [Files, 'Consulte e registre notas fiscais e recibos por mês.'],
} as const;

const ABAS_RECEITA: { id: IdAba; rotulo: string }[] = [
  { id: 'mensal', rotulo: 'Cobranças do mês' },
  { id: 'familias', rotulo: 'Extrato da família' },
];

const ABAS: { id: IdAba; rotulo: string }[] = [
  { id: 'valores', rotulo: 'Valor por turno' },
  { id: 'despesas', rotulo: 'Despesas do caso' },
  { id: 'apuracao', rotulo: 'Apuração' },
];

export function codigoDe(erro: unknown): string {
  return erro && typeof erro === 'object' && 'codigo' in erro ? String(erro.codigo) : '';
}

export type Contexto = {
  profissionalPadrao?: string;
  casoPadrao?: string;
  /** Nomes da equipe e dos casos (fatia 7), lidos uma vez ao abrir a área. */
  catalogo?: EstadoCatalogo;
  /** Critérios consultados por último nesta sessão, por aba (filtro retomável). */
  retomado?: Retomada;
  /** Guarda o critério consultado de uma aba para a volta à tela. */
  lembrar?: (mudanca: Partial<Omit<Retomada, 'aba'>>) => void;
};

/** Filtros retomáveis (redesign 3.4): a aba e o critério consultado em cada aba voltam ao
 *  reabrir o Financeiro na mesma sessão. Só critérios, nunca valores; a consulta volta a ser
 *  pedida por ação explícita, porque cada leitura é conferida no servidor. A memória é por
 *  identidade e sessão (`retomada-administracao.ts`) e é esquecida em recusa, no logout, na
 *  troca de conta e quando a audiência financeira deixa de valer. */
/** Campo de texto no mesmo desenho da área: rótulo e controle numa coluna. O valor fica no
 * DOM (não controlado) e é lido pela referência no envio, como a tela imperativa fazia. */
export function CampoTexto({
  rotulo,
  entrada,
  ...extras
}: {
  rotulo: string;
  entrada?: RefObject<HTMLInputElement | null>;
  dica?: string;
} & Omit<ComponentProps<'input'>, 'ref' | 'id'>) {
  const id = useId();
  const { type, ...resto } = extras;
  return (
    <Campo
      id={id}
      ref={entrada}
      rotulo={rotulo}
      tipo={type}
      classeEnvelope="mb-0 min-w-0"
      className={
        type === 'file'
          ? 'h-auto py-2 file:mr-sistema-3 file:cursor-pointer file:rounded-pilula file:border-0 file:bg-superficie-2 file:px-sistema-3 file:py-1 file:font-sans file:text-controle file:text-sistema-acao'
          : undefined
      }
      {...resto}
    />
  );
}

export function CampoDataFinanceiro({
  rotulo,
  entrada,
  valorInicial,
  erro,
  aoAlterar,
}: {
  rotulo: string;
  entrada: RefObject<HTMLInputElement | null>;
  /** Data ISO retomada (filtro retomável da Apuração). */
  valorInicial?: string;
  erro?: string;
  aoAlterar?: () => void;
}) {
  return (
    <CampoData
      id={useId()}
      ref={entrada}
      rotulo={rotulo}
      required
      defaultValue={valorInicial}
      placeholder="ex.: dd/mm/aaaa"
      erro={erro}
      aoAlterar={aoAlterar}
      classeEnvelope="mb-0 min-w-0"
    />
  );
}

/** Linha de estado anunciada: sempre montada, o texto muda. */
export function Recado({
  texto,
  somenteLeitor = false,
}: { texto: string; somenteLeitor?: boolean }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as telas e as provas já usam.
    <p className={somenteLeitor ? 'sr-only' : CLASSES_RECADO} role="status" aria-live="polite">
      {texto}
    </p>
  );
}

export function BotaoOcupavel({
  ocupado,
  children,
  ...resto
}: {
  ocupado: boolean;
  peso?: PesoBotao;
  hidden?: boolean;
  tipo?: 'button' | 'submit';
  aoAtivar?: () => void;
  children: ReactNode;
}) {
  return (
    <Botao {...resto} className="m-0" disabled={ocupado} aria-busy={ocupado || undefined}>
      {children}
      {ocupado ? (
        <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
      ) : null}
    </Botao>
  );
}

/** Um registro devolvido pela consulta. Identificadores longos quebram em vez de empurrar
 * a largura da página. */
export function Linha({
  destaque,
  oculto,
  marca,
  children,
}: {
  destaque: ReactNode;
  oculto?: boolean;
  marca?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li
      hidden={oculto}
      data-financeiro="linha"
      className="grid min-w-0 gap-sistema-1 rounded-campo border border-borda bg-superficie p-sistema-4 wrap-anywhere"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-sistema-2">
        <p className="m-0 text-controle text-sistema-texto">{destaque}</p>
        {marca}
      </div>
      {children}
    </li>
  );
}

export const CLASSES_LINHA_TEXTO = 'm-0 text-corpo text-sistema-texto';
export const CLASSES_LINHA_META = 'm-0 text-meta text-sistema-texto-secundario';

export type Ciclo<T> =
  | { fase: 'ocioso' }
  | { fase: 'carregando' }
  | { fase: 'ok'; dados: T }
  | { fase: 'erro'; codigo: string };

type RevalidarLeitura = (sinal: AbortSignal) => Promise<void>;
type LeituraFinanceira = { suspender: () => void; reler: RevalidarLeitura };
const LeiturasDoFinanceiro = createContext<Set<LeituraFinanceira> | undefined>(undefined);

/** Só a última leitura do painel pode publicar. Na retomada a casca mantém o painel oculto
 * enquanto cada consulta já exibida reaplica as permissões do recorte no servidor. */
export function useCiclo<T>() {
  const [estado, definir] = useState<Ciclo<T>>({ fase: 'ocioso' });
  const geracao = useRef(0);
  const vivo = useRef(true);
  const ultimaConsulta = useRef<(() => Promise<T>) | undefined>(undefined);
  const leituras = useContext(LeiturasDoFinanceiro);
  const executar = useCallback(async (consultar: () => Promise<T>, sinal?: AbortSignal) => {
    if (!vivo.current || sinal?.aborted) return;
    ultimaConsulta.current = consultar;
    const minha = ++geracao.current;
    if (!sinal) definir({ fase: 'carregando' });
    let proximo: Ciclo<T>;
    try {
      proximo = { fase: 'ok', dados: await consultar() };
    } catch (erro) {
      proximo = { fase: 'erro', codigo: codigoDe(erro) };
    }
    if (geracao.current !== minha || sinal?.aborted) return;
    if (proximo.fase === 'erro' && proximo.codigo === 'sem_permissao')
      retomadaFinanceiro.esquecer();
    if (sinal) flushSync(() => definir(proximo));
    else definir(proximo);
  }, []);
  useLayoutEffect(() => {
    vivo.current = true;
    const leitura: LeituraFinanceira = {
      suspender() {
        // Invalida também a resposta que ainda pode chegar da consulta anterior.
        geracao.current += 1;
        definir({ fase: 'ocioso' });
      },
      async reler(sinal) {
        if (ultimaConsulta.current) await executar(ultimaConsulta.current, sinal);
      },
    };
    leituras?.add(leitura);
    return () => {
      leituras?.delete(leitura);
      vivo.current = false;
      geracao.current += 1;
    };
  }, [executar, leituras]);
  return { estado, executar };
}

/** Bloco de estados comum às três telas: carregando, erro, vazio e sucesso. O estado vazio
 * só é alcançado quando a consulta devolveu com sucesso. */
function Consulta<T>({
  titulo,
  filtro,
  ciclo,
  rotuloBotao,
  dica,
  textos,
  aoConsultar,
  vazio,
  children,
}: {
  titulo: string;
  /** Campos que definem a consulta, na mesma linha do botão quando há espaço. */
  filtro: ReactNode;
  ciclo: Ciclo<T>;
  rotuloBotao: string;
  dica?: DicaDeUso;
  textos: { carregando: string; vazio: string; erro: string };
  aoConsultar: () => void;
  vazio: (dados: T) => boolean;
  children: (dados: T) => ReactNode;
}) {
  const ocupado = ciclo.fase === 'carregando';
  const ficouVazio = ciclo.fase === 'ok' && vazio(ciclo.dados);
  const status =
    ciclo.fase === 'carregando'
      ? textos.carregando
      : ciclo.fase === 'erro'
        ? ciclo.codigo === 'sem_permissao'
          ? 'Sua conta não tem acesso ao financeiro.'
          : `${textos.erro} Tente consultar de novo.`
        : ciclo.fase === 'ok'
          ? ficouVazio
            ? textos.vazio
            : 'Consulta concluída.'
          : '';
  return (
    <section className={CLASSES_CARTAO}>
      <div className="flex items-center">
        <h3 className={CLASSES_TITULO_CARTAO}>{titulo}</h3>
        {dica ? <DicaContextual dica={dica} rotulo={titulo} /> : null}
      </div>
      <div className="flex min-w-0 flex-wrap items-end gap-sistema-3">
        {filtro}
        <BotaoOcupavel ocupado={ocupado} peso="secundario" aoAtivar={aoConsultar}>
          {rotuloBotao}
        </BotaoOcupavel>
      </div>
      {/* O vazio já aparece no próprio quadro: a frase repetida fica só para o leitor. */}
      <Recado texto={status} somenteLeitor={ficouVazio} />
      <Esqueleto ocupado={ocupado}>
        {!ocupado && ciclo.fase === 'ok' ? (
          ficouVazio ? (
            <p
              data-financeiro="vazio"
              className="m-0 rounded-campo bg-superficie-2 p-sistema-4 text-corpo text-sistema-texto-secundario"
            >
              {textos.vazio}
            </p>
          ) : (
            <ul className="m-0 grid min-w-0 list-none gap-sistema-3 p-0">
              {children(ciclo.dados)}
            </ul>
          )
        ) : null}
      </Esqueleto>
    </section>
  );
}

export type EstadoCatalogo = {
  ciclo: Ciclo<CatalogoFinanceiro>;
  tentarDeNovo: () => void;
};

/** Equipe e casos por nome, uma leitura por abertura da área (fatia 7). O catálogo só
 *  identifica: nenhum dado clínico vem nele, e cada consulta financeira continua conferida no
 *  servidor. Falha não vira lista vazia: a tela diz que os nomes não vieram e oferece repetir. */
function useCatalogo(servico: ServicoFinanceiro): EstadoCatalogo {
  const { estado, executar } = useCiclo<CatalogoFinanceiro>();
  const [tentativa, definirTentativa] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tentativa` é o gatilho do repetir.
  useEffect(() => {
    void executar(() => servico.consultarCatalogo());
  }, [servico, tentativa]);
  return { ciclo: estado, tentarDeNovo: () => definirTentativa((atual) => atual + 1) };
}

/** Lista de escolha por nome no lugar do identificador digitado. O valor é o identificador,
 *  que a consulta usa; um valor retomado que ainda não está na lista continua escolhido. */
export function EscolhaPorNome({
  rotulo,
  opcoes,
  valor,
  aoMudar,
  catalogo,
  vazio,
}: {
  rotulo: string;
  opcoes: readonly { valor: string; rotulo: string }[];
  valor: string;
  aoMudar: (valor: string) => void;
  catalogo?: EstadoCatalogo;
  vazio: string;
}) {
  const id = useId();
  const fase = catalogo?.ciclo.fase ?? 'ok';
  const conhecido = !valor || opcoes.some((opcao) => opcao.valor === valor);
  const dica =
    fase === 'carregando'
      ? 'Carregando os nomes…'
      : fase === 'erro'
        ? 'Os nomes não vieram agora.'
        : opcoes.length === 0
          ? vazio
          : undefined;
  return (
    <div className="grid min-w-0 gap-sistema-2">
      <SelecaoSimples
        id={id}
        rotulo={rotulo}
        value={valor}
        required
        disabled={fase === 'carregando'}
        dica={dica}
        classeEnvelope="mb-0 min-w-0"
        onChange={(evento) => aoMudar(evento.currentTarget.value)}
      >
        <option value="">Selecione</option>
        {conhecido ? null : <option value={valor}>Selecionado antes</option>}
        {opcoes.map((opcao) => (
          <option key={opcao.valor} value={opcao.valor}>
            {opcao.rotulo}
          </option>
        ))}
      </SelecaoSimples>
      {fase === 'erro' && catalogo ? (
        <div>
          <Botao peso="discreto" className="m-0" aoAtivar={catalogo.tentarDeNovo}>
            Carregar os nomes de novo
          </Botao>
        </div>
      ) : null}
    </div>
  );
}

const PERFIS_EQUIPE: Record<CatalogoFinanceiro['equipe'][number]['perfil'], string> = {
  administrador: 'Administração',
  profissional: 'Profissional',
  financeiro: 'Financeiro',
};

/** Profissionais inativos e contas Financeiro com atuação comprovada aparecem como histórico. */
export function opcoesProfissionais(catalogo?: EstadoCatalogo) {
  return catalogo?.ciclo.fase === 'ok'
    ? catalogo.ciclo.dados.equipe
        .filter(
          (pessoa) =>
            pessoa.perfil === 'profissional' ||
            (pessoa.perfil === 'financeiro' && pessoa.tem_historico_profissional === true),
        )
        .map((pessoa) => ({
          valor: pessoa.usuario_id,
          rotulo:
            pessoa.perfil === 'profissional' && pessoa.ativo
              ? pessoa.nome
              : `${pessoa.nome} (histórico)`,
        }))
    : [];
}

/** Recebe valor novo só profissional com acesso ativo; `null` quando a lista ainda não veio. */
function profissionalAtivo(catalogo: EstadoCatalogo | undefined, usuarioId: string) {
  if (catalogo?.ciclo.fase !== 'ok') return null;
  const pessoa = catalogo.ciclo.dados.equipe.find((item) => item.usuario_id === usuarioId);
  return pessoa?.perfil === 'profissional' && pessoa.ativo;
}

function opcoesEquipe(catalogo?: EstadoCatalogo) {
  return catalogo?.ciclo.fase === 'ok'
    ? catalogo.ciclo.dados.equipe
        .filter((pessoa) => pessoa.ativo)
        .map((pessoa) => ({
          valor: pessoa.usuario_id,
          rotulo: `${pessoa.nome} · ${PERFIS_EQUIPE[pessoa.perfil]}`,
        }))
    : [];
}

export function opcoesCasos(catalogo?: EstadoCatalogo) {
  return catalogo?.ciclo.fase === 'ok'
    ? catalogo.ciclo.dados.casos.map((caso) => ({ valor: caso.paciente_id, rotulo: caso.nome }))
    : [];
}

export function nomeNaEquipe(
  catalogo: EstadoCatalogo | undefined,
  usuarioId: string,
): string | null {
  if (catalogo?.ciclo.fase !== 'ok') return null;
  return (
    catalogo.ciclo.dados.equipe.find((pessoa) => pessoa.usuario_id === usuarioId)?.nome ?? null
  );
}

function Valores({
  servico,
  contexto,
  aoGravar,
}: { servico: ServicoFinanceiro; contexto: Contexto; aoGravar: (gravando: boolean) => void }) {
  const [profissional, definirProfissional] = useState(
    () => contexto.retomado?.valores?.profissional ?? contexto.profissionalPadrao ?? '',
  );
  const inicio = useRef<HTMLInputElement>(null);
  const dinheiro = useRef<HTMLInputElement>(null);
  const motivo = useRef<HTMLInputElement>(null);
  const ciclo = useCiclo<ValorAcordado[]>();
  const [aviso, definirAviso] = useState('');
  const [gravando, definirGravando] = useState(false);
  useEffect(() => aoGravar(gravando), [gravando, aoGravar]);
  const emCurso = useRef(false);
  const tentativa = useRef({ valor_id: crypto.randomUUID(), chave: crypto.randomUUID() });
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  const consultar = () => {
    const alvo = profissional.trim();
    contexto.lembrar?.({ valores: { profissional: alvo } });
    return ciclo.executar(() => servico.listarValores(alvo));
  };

  const registrar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (emCurso.current) return;
    const centavos = lerCentavos(dinheiro.current?.value ?? '');
    if (centavos === null) {
      definirAviso('Informe o valor em reais, com até dois decimais.');
      dinheiro.current?.focus();
      return;
    }
    if (profissionalAtivo(contexto.catalogo, profissional.trim()) === false) {
      definirAviso(
        'Valor novo só para profissional com acesso ativo; o histórico segue consultável.',
      );
      return;
    }
    emCurso.current = true;
    definirGravando(true);
    definirAviso('Registrando…');
    const { valor_id, chave } = tentativa.current;
    try {
      await servico.registrarValor(
        {
          valor_id,
          profissional_usuario_id: profissional.trim(),
          valor_turno_centavos: centavos,
          vigencia: { inicio: inicio.current?.value ?? '', fim: null },
          motivo: motivo.current?.value.trim() ?? '',
        },
        chave,
      );
      if (!vivo.current) return;
      definirAviso('Valor registrado.');
      tentativa.current = { valor_id: crypto.randomUUID(), chave: crypto.randomUUID() };
      void consultar();
    } catch (erro) {
      if (!vivo.current) return;
      const codigo = codigoDe(erro);
      definirAviso(
        codigo === 'conflito'
          ? 'Já existe valor vigente nesse período. Encerre a vigência anterior.'
          : codigo === 'sem_permissao'
            ? 'Sua conta não pode registrar valores.'
            : 'Não foi possível registrar. Nada foi salvo com sucesso — confira e tente de novo.',
      );
    } finally {
      emCurso.current = false;
      if (vivo.current) definirGravando(false);
    }
  };

  return (
    <>
      <Consulta
        titulo="Valores combinados"
        filtro={
          <form
            noValidate
            className={`${CLASSES_FORM} flex-[1_1_16rem]`}
            onSubmit={(e) => e.preventDefault()}
          >
            <EscolhaPorNome
              rotulo="Profissional"
              opcoes={opcoesProfissionais(contexto.catalogo)}
              valor={profissional}
              aoMudar={definirProfissional}
              catalogo={contexto.catalogo}
              vazio="Nenhum profissional com acesso ativo."
            />
          </form>
        }
        ciclo={ciclo.estado}
        rotuloBotao="Consultar valores"
        textos={{
          carregando: 'Consultando valores combinados…',
          vazio: 'Nenhum valor combinado registrado para esta pessoa.',
          erro: 'Não foi possível consultar os valores.',
        }}
        aoConsultar={() => void consultar()}
        vazio={(valores) => valores.length === 0}
      >
        {(valores) =>
          valores.map((valor) => (
            <Linha
              key={valor.valor_id}
              destaque={`${formatarCentavos(valor.valor_turno_centavos)} por turno`}
              marca={
                <MarcaEstado tom={valor.vigencia.fim ? 'contorno' : 'padrao'}>
                  {valor.vigencia.fim ? 'Encerrado' : 'Vigente'}
                </MarcaEstado>
              }
            >
              <p className={CLASSES_LINHA_TEXTO}>
                {valor.vigencia.fim
                  ? `Vigente de ${diaLegivel(valor.vigencia.inicio)} a ${diaLegivel(valor.vigencia.fim)}`
                  : `Vigente desde ${diaLegivel(valor.vigencia.inicio)}`}
              </p>
              <p className={CLASSES_LINHA_META}>{valor.motivo}</p>
            </Linha>
          ))
        }
      </Consulta>
      <form
        noValidate
        className={`m-0 max-w-none ${CLASSES_CARTAO}`}
        onSubmit={(e) => void registrar(e)}
      >
        <div className="flex flex-wrap items-center">
          <h3 className={CLASSES_TITULO_CARTAO}>Registrar novo valor por turno</h3>
          <DicaContextual dica="valorTurno" rotulo="Valor por turno" />
        </div>
        <CampoTexto
          rotulo="Valor por turno"
          entrada={dinheiro}
          type="text"
          required
          inputMode="decimal"
          autoComplete="off"
          placeholder="ex.: 150,00"
        />
        <CampoDataFinanceiro rotulo="Início da vigência" entrada={inicio} />
        <CampoTexto
          rotulo="Motivo"
          placeholder="Reajuste do valor em dezembro"
          entrada={motivo}
          type="text"
          required
          maxLength={2000}
        />
        <div className="flex min-w-0 flex-wrap items-center gap-sistema-3">
          <BotaoOcupavel ocupado={gravando} tipo="submit" peso="principal">
            Registrar valor
          </BotaoOcupavel>
          <Recado texto={aviso} />
        </div>
      </form>
    </>
  );
}

/** Bytes, base64 e SHA-256 (hex) do arquivo escolhido, como o servidor confere. */
async function lerArquivoComprovante(arquivo: File) {
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  let binario = '';
  for (const byte of bytes) binario += String.fromCharCode(byte);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  let hex = '';
  for (const byte of digest) hex += byte.toString(16).padStart(2, '0');
  return { bytes, base64: btoa(binario), hex };
}

function LinhaDespesa({
  despesa,
  servico,
  caso,
  responsavel,
}: {
  despesa: DespesaVersao;
  servico: ServicoFinanceiro;
  caso: string;
  /** Nome de quem responde pela despesa, quando o catálogo o conhece. */
  responsavel: string | null;
}) {
  const [retorno, definirRetorno] = useState('');
  const [baixando, definirBaixando] = useState(false);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  // Item 35, A4: comprovante que não abre pode nunca ter sido guardado (despesa gravada e
  // envio interrompido). O envio separado aceita os bytes enquanto o objeto não existe, e só
  // de quem lançou; se já existir, o servidor responde conflito e nada é sobrescrito.
  const [podeReenviar, definirPodeReenviar] = useState(false);
  const arquivoReenvio = useRef<HTMLInputElement>(null);
  const chaveReenvio = useRef(crypto.randomUUID());
  const reenviar = async () => {
    const selecionado = arquivoReenvio.current?.files?.[0] ?? null;
    const tipo = MIMES_COMPROVANTE.find((mime) => mime === selecionado?.type);
    if (
      !selecionado ||
      !tipo ||
      selecionado.size === 0 ||
      selecionado.size > TAMANHO_MAXIMO_COMPROVANTE_BYTES
    ) {
      definirRetorno('Escolha um comprovante JPEG, PNG, WebP ou PDF, de até 5 MB.');
      arquivoReenvio.current?.focus();
      return;
    }
    definirBaixando(true);
    definirRetorno('Enviando comprovante…');
    try {
      const { bytes, base64 } = await lerArquivoComprovante(selecionado);
      await servico.enviarComprovante(
        caso,
        despesa.despesa_id,
        { arquivo_base64: base64, mime_type: tipo, tamanho_bytes: bytes.byteLength },
        chaveReenvio.current,
      );
      if (!vivo.current) return;
      definirPodeReenviar(false);
      chaveReenvio.current = crypto.randomUUID();
      definirRetorno('Comprovante enviado. Abra para conferir.');
    } catch (erro) {
      if (!vivo.current) return;
      const codigo = codigoDe(erro);
      definirRetorno(
        codigo === 'conflito'
          ? 'Esta despesa já tem um comprovante guardado. Tente abrir de novo mais tarde.'
          : codigo === 'sem_permissao'
            ? 'Só quem lançou a despesa pode enviar o comprovante.'
            : codigo === 'entrada_invalida'
              ? 'O arquivo não é um JPEG, PNG, WebP ou PDF válido. Nada foi enviado.'
              : 'Não foi possível confirmar o envio. Tente de novo com o mesmo arquivo.',
      );
    } finally {
      if (vivo.current) definirBaixando(false);
    }
  };
  const baixar = async () => {
    definirBaixando(true);
    definirRetorno('Buscando comprovante…');
    try {
      const blob = await servico.baixarComprovante(caso, despesa.despesa_id);
      if (!vivo.current) return;
      // Endereço temporário do próprio navegador, revogado em seguida: nenhuma
      // URL do servidor é emitida, guardada ou compartilhável.
      const endereco = URL.createObjectURL(blob);
      const ligacao = document.createElement('a');
      ligacao.href = endereco;
      ligacao.download = 'comprovante';
      ligacao.rel = 'noopener noreferrer';
      ligacao.click();
      URL.revokeObjectURL(endereco);
      definirRetorno('Comprovante baixado.');
    } catch (erro) {
      if (!vivo.current) return;
      const recusado = codigoDe(erro) === 'sem_permissao';
      definirRetorno(
        recusado
          ? 'Sua conta não pode abrir este comprovante.'
          : 'Não foi possível abrir o comprovante agora. Se ele não chegou a ser enviado, envie-o abaixo.',
      );
      definirPodeReenviar(!recusado && despesa.versao === 1);
    } finally {
      if (vivo.current) definirBaixando(false);
    }
  };
  return (
    <Linha
      destaque={`${formatarCentavos(despesa.valor_centavos)} — ${diaLegivel(despesa.data)}`}
      marca={
        <MarcaEstado tom={despesa.versao === 1 ? 'padrao' : 'contorno'}>
          {despesa.versao === 1
            ? 'Lançamento original'
            : `Retificação da versão ${despesa.retificacao_de_versao ?? despesa.versao - 1}`}
        </MarcaEstado>
      }
    >
      <p className={CLASSES_LINHA_TEXTO}>{despesa.descricao}</p>
      <p className={CLASSES_LINHA_META}>Autorização: {despesa.autorizacao}</p>
      {responsavel ? <p className={CLASSES_LINHA_META}>Responsável: {responsavel}</p> : null}
      {despesa.tem_comprovante ? (
        <div className="mt-sistema-2 flex min-w-0 flex-wrap items-center gap-sistema-3">
          <BotaoOcupavel ocupado={baixando} peso="discreto" aoAtivar={() => void baixar()}>
            Abrir comprovante
          </BotaoOcupavel>
          <Recado texto={retorno} />
        </div>
      ) : null}
      {podeReenviar ? (
        <div className="mt-sistema-2 flex min-w-0 flex-wrap items-end gap-sistema-3">
          <CampoTexto
            rotulo="Comprovante desta despesa"
            entrada={arquivoReenvio}
            type="file"
            accept={MIMES_COMPROVANTE.join(',')}
          />
          <BotaoOcupavel ocupado={baixando} peso="secundario" aoAtivar={() => void reenviar()}>
            Enviar comprovante
          </BotaoOcupavel>
        </div>
      ) : null}
    </Linha>
  );
}

export function Despesas({
  servico,
  contexto,
  aoGravar,
}: { servico: ServicoFinanceiro; contexto: Contexto; aoGravar: (gravando: boolean) => void }) {
  const [caso, definirCaso] = useState(
    () => contexto.retomado?.despesas?.caso ?? contexto.casoPadrao ?? '',
  );
  const descricao = useRef<HTMLInputElement>(null);
  const dinheiro = useRef<HTMLInputElement>(null);
  const data = useRef<HTMLInputElement>(null);
  // Quem responde pela despesa: por padrão, quem está lançando.
  const [responsavel, definirResponsavel] = useState(() => servico.identidade?.usuario_id ?? '');
  const autorizacao = useRef<HTMLInputElement>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  const ciclo = useCiclo<DespesaVersao[]>();
  // O caso que a lista mostra é o consultado, e não o que está digitado agora.
  const [casoConsultado, definirCasoConsultado] = useState('');
  const [aviso, definirAviso] = useState('');
  const [gravando, definirGravando] = useState(false);
  useEffect(() => aoGravar(gravando), [gravando, aoGravar]);
  const [podeRepetir, definirPodeRepetir] = useState(false);
  const emCurso = useRef(false);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  // Identificador e chave de idempotência da TENTATIVA, não do clique: enquanto o mesmo
  // lançamento não tiver sido confirmado, repetir reusa os dois, e o banco reconhece a
  // repetição em vez de criar segundo lançamento.
  const tentativa = useRef({ despesa_id: crypto.randomUUID(), chave: crypto.randomUUID() });

  const consultar = () => {
    const alvo = caso.trim();
    contexto.lembrar?.({ despesas: { caso: alvo } });
    definirCasoConsultado(alvo);
    return ciclo.executar(() => servico.listarDespesas(alvo));
  };

  const gravar = async () => {
    if (emCurso.current) return;
    const centavos = lerCentavos(dinheiro.current?.value ?? '');
    const selecionado = arquivo.current?.files?.[0] ?? null;
    if (centavos === null) {
      definirAviso('Informe o valor em reais, com até dois decimais.');
      dinheiro.current?.focus();
      return;
    }
    if (!selecionado) {
      definirAviso('Anexe o comprovante da despesa.');
      arquivo.current?.focus();
      return;
    }
    const tipo = MIMES_COMPROVANTE.find((mime) => mime === selecionado.type);
    if (!tipo || selecionado.size === 0 || selecionado.size > TAMANHO_MAXIMO_COMPROVANTE_BYTES) {
      definirAviso('O comprovante precisa ser JPEG, PNG, WebP ou PDF, de até 5 MB.');
      return;
    }
    // Os valores são lidos antes de qualquer espera: editar o formulário durante o envio
    // não muda o que está sendo gravado nem para qual caso o comprovante vai.
    const pacienteId = caso.trim();
    const lancamento = {
      descricao: descricao.current?.value.trim() ?? '',
      data: data.current?.value ?? '',
      responsavel: responsavel.trim(),
      autorizacao: autorizacao.current?.value.trim() ?? '',
    };
    const { despesa_id, chave } = tentativa.current;
    emCurso.current = true;
    definirGravando(true);
    definirAviso('Registrando despesa…');
    try {
      const { bytes, base64, hex } = await lerArquivoComprovante(selecionado);
      await servico.registrarDespesa(
        {
          despesa_id,
          paciente_id: pacienteId,
          descricao: lancamento.descricao,
          valor_centavos: centavos,
          data: lancamento.data,
          responsavel_usuario_id: lancamento.responsavel,
          autorizacao: lancamento.autorizacao,
          comprovante: {
            objeto_nome: nomeComprovante(despesa_id),
            mime_type: tipo,
            tamanho_bytes: bytes.byteLength,
            digest: hex,
          },
          // Item 35, A4: lançamento e comprovante num pedido só. O servidor confere o
          // arquivo antes de gravar; repetir o mesmo pedido conclui o envio sem duplicar.
          arquivo_base64: base64,
        },
        chave,
      );
      if (!vivo.current) return;
      definirAviso('Despesa registrada com o comprovante.');
      definirPodeRepetir(false);
      tentativa.current = { despesa_id: crypto.randomUUID(), chave: crypto.randomUUID() };
      void consultar();
    } catch (erro) {
      if (!vivo.current) return;
      const codigo = codigoDe(erro);
      // Falha NUNCA vira sucesso e NUNCA repete sozinha: quem decide repetir é a pessoa, e
      // a repetição reaproveita o mesmo lançamento.
      // A mensagem diz o que se sabe: recusa antes de gravar não registrou nada; falha sem
      // resposta pode ter gravado, e repetir o mesmo lançamento conclui sem duplicar.
      definirAviso(
        codigo === 'conflito_idempotencia'
          ? 'Este lançamento já foi recebido antes com conteúdo diferente. Confira a lista antes de lançar de novo.'
          : codigo === 'sem_permissao'
            ? 'Sua conta não pode registrar despesas.'
            : codigo === 'entrada_invalida'
              ? 'O arquivo não é um JPEG, PNG, WebP ou PDF válido, ou algum campo está incompleto. A despesa não foi registrada; confira e envie de novo.'
              : codigo === 'conflito'
                ? 'Este lançamento já tem outro comprovante guardado. Confira a lista antes de lançar de novo.'
                : 'Não foi possível confirmar se a despesa e o comprovante foram gravados. Tente de novo este mesmo lançamento, com o mesmo arquivo: nada será duplicado.',
      );
      definirPodeRepetir(
        !['sem_permissao', 'entrada_invalida', 'conflito', 'conflito_idempotencia'].includes(
          codigo,
        ),
      );
    } finally {
      emCurso.current = false;
      if (vivo.current) definirGravando(false);
    }
  };

  return (
    <>
      <Consulta
        titulo="Despesas lançadas"
        filtro={
          <form
            noValidate
            className={`${CLASSES_FORM} flex-[1_1_16rem]`}
            onSubmit={(e) => e.preventDefault()}
          >
            <EscolhaPorNome
              rotulo="Caso"
              opcoes={opcoesCasos(contexto.catalogo)}
              valor={caso}
              aoMudar={definirCaso}
              catalogo={contexto.catalogo}
              vazio="Nenhum caso disponível para a sua conta."
            />
          </form>
        }
        ciclo={ciclo.estado}
        rotuloBotao="Consultar despesas"
        textos={{
          carregando: 'Consultando despesas do caso…',
          vazio: 'Nenhuma despesa registrada neste caso.',
          erro: 'Não foi possível consultar as despesas.',
        }}
        aoConsultar={() => void consultar()}
        vazio={(despesas) => despesas.length === 0}
      >
        {(despesas) =>
          despesas.map((despesa) => (
            <LinhaDespesa
              key={`${despesa.despesa_id}-${String(despesa.versao)}`}
              despesa={despesa}
              servico={servico}
              caso={casoConsultado}
              responsavel={nomeNaEquipe(contexto.catalogo, despesa.responsavel_usuario_id)}
            />
          ))
        }
      </Consulta>
      <form
        noValidate
        className={`m-0 max-w-none ${CLASSES_CARTAO}`}
        onSubmit={(evento) => {
          evento.preventDefault();
          void gravar();
        }}
      >
        <h3 className={CLASSES_TITULO_CARTAO}>Registrar despesa</h3>
        <CampoTexto
          rotulo="Descrição"
          placeholder="Material para atividade de coordenação motora"
          entrada={descricao}
          type="text"
          required
          maxLength={2000}
        />
        <CampoTexto
          rotulo="Valor"
          entrada={dinheiro}
          type="text"
          required
          inputMode="decimal"
          autoComplete="off"
          placeholder="ex.: 150,00"
        />
        <CampoDataFinanceiro rotulo="Data" entrada={data} />
        <EscolhaPorNome
          rotulo="Responsável pela despesa"
          opcoes={opcoesEquipe(contexto.catalogo)}
          valor={responsavel}
          aoMudar={definirResponsavel}
          catalogo={contexto.catalogo}
          vazio="Nenhuma pessoa da equipe com acesso ativo."
        />
        <CampoTexto
          rotulo="Autorização aplicável"
          placeholder="Aprovado pela coordenação em 05/12/2026"
          entrada={autorizacao}
          type="text"
          required
          maxLength={512}
        />
        <CampoTexto
          rotulo="Comprovante"
          entrada={arquivo}
          type="file"
          required
          accept={MIMES_COMPROVANTE.join(',')}
        />
        <div className="flex min-w-0 flex-wrap items-center gap-sistema-3">
          <BotaoOcupavel ocupado={gravando} tipo="submit" peso="principal">
            Registrar despesa
          </BotaoOcupavel>
          <BotaoOcupavel
            ocupado={gravando}
            peso="secundario"
            hidden={!podeRepetir}
            aoAtivar={() => void gravar()}
          >
            Tentar de novo este mesmo lançamento
          </BotaoOcupavel>
        </div>
        <Recado texto={aviso} />
      </form>
    </>
  );
}

export function Apuracao({
  servico,
  contexto,
  inicial,
}: {
  servico: ServicoFinanceiro;
  contexto: Contexto;
  /** Roteiro "Fechar o mês" (FR-126): profissional e período já escolhidos, consulta ao abrir. */
  inicial?: { profissional: string; inicio: string; fim: string };
}) {
  const [profissional, definirProfissional] = useState(
    () =>
      inicial?.profissional ??
      contexto.retomado?.apuracao?.profissional ??
      contexto.profissionalPadrao ??
      '',
  );
  const inicio = useRef<HTMLInputElement>(null);
  const fim = useRef<HTMLInputElement>(null);
  const ciclo = useCiclo<ApuracaoRepasse>();
  const [erros, definirErros] = useState<{ inicio?: string; fim?: string }>({});
  const [primeiroDia] = useState(competenciaAtual);
  const ultimoDia = new Date(
    Date.UTC(Number(primeiroDia.slice(0, 4)), Number(primeiroDia.slice(5, 7)), 0),
  )
    .toISOString()
    .slice(0, 10);
  const apurar = () => {
    const primeiro = inicio.current?.value ?? '';
    const ultimo = fim.current?.value ?? '';
    const erroInicio = primeiro ? '' : 'Escolha o início do período.';
    const erroFim = !ultimo
      ? 'Escolha o fim do período.'
      : primeiro > ultimo
        ? 'Escolha um fim no mesmo dia ou depois do início.'
        : '';
    if (erroInicio || erroFim) {
      flushSync(() => definirErros({ inicio: erroInicio, fim: erroFim }));
      (erroInicio ? inicio : fim).current?.focus();
      return;
    }
    contexto.lembrar?.({
      apuracao: {
        profissional: profissional.trim(),
        inicio: primeiro,
        fim: ultimo,
      },
    });
    void ciclo.executar(() =>
      servico.consultarApuracao({
        profissional_usuario_id: profissional.trim(),
        periodo_inicio: primeiro,
        periodo_fim: ultimo,
      }),
    );
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: o roteiro abre já apurado, uma vez.
  useEffect(() => {
    if (inicial?.profissional) apurar();
  }, []);
  return (
    <>
      <Consulta
        titulo="Pagamento por turnos"
        dica="apuracao"
        filtro={
          <form
            noValidate
            className={`${CLASSES_FORM} min-w-0 flex-[1_1_100%] intermediaria:grid-cols-2`}
            onSubmit={(e) => e.preventDefault()}
          >
            <div className="min-w-0 intermediaria:col-span-2">
              <EscolhaPorNome
                rotulo="Profissional"
                opcoes={opcoesProfissionais(contexto.catalogo)}
                valor={profissional}
                aoMudar={definirProfissional}
                catalogo={contexto.catalogo}
                vazio="Nenhum profissional com acesso ativo."
              />
            </div>
            <CampoDataFinanceiro
              rotulo="Início do período"
              entrada={inicio}
              valorInicial={inicial?.inicio ?? contexto.retomado?.apuracao?.inicio ?? primeiroDia}
              erro={erros.inicio}
              aoAlterar={() => definirErros({})}
            />
            <CampoDataFinanceiro
              rotulo="Fim do período"
              entrada={fim}
              valorInicial={inicial?.fim ?? contexto.retomado?.apuracao?.fim ?? ultimoDia}
              erro={erros.fim}
              aoAlterar={() => definirErros({})}
            />
          </form>
        }
        ciclo={ciclo.estado}
        rotuloBotao="Apurar período"
        textos={{
          carregando: 'Apurando o período…',
          vazio: 'Nenhum turno no período consultado.',
          erro: 'Não foi possível apurar o período.',
        }}
        aoConsultar={apurar}
        vazio={(apuracao) => apuracao.linhas.length === 0}
      >
        {(apuracao) =>
          apuracao.linhas.map((linha, indice) => (
            // O turno pode repetir no período; a posição desambigua a chave.
            <Linha
              key={`${linha.turno_id}-${String(indice)}`}
              destaque={
                linha.valor_centavos === null ? 'Sem valor' : formatarCentavos(linha.valor_centavos)
              }
              marca={
                <MarcaEstado tom={SITUACOES[linha.situacao]?.tom ?? 'contorno'}>
                  {SITUACOES[linha.situacao]?.rotulo ?? linha.situacao}
                </MarcaEstado>
              }
            >
              <dl className="financeiro-pares">
                <div>
                  <dt>{linha.data ? 'Encerramento do turno' : 'Turno'}</dt>
                  <dd>{linha.data ? instanteLegivel(linha.data, true) : 'Em andamento'}</dd>
                </div>
              </dl>
            </Linha>
          ))
        }
      </Consulta>
      {/* Sem total antes da consulta: o resumo só ganha texto quando a apuração volta. */}
      <p className="m-0 text-controle text-sistema-texto empty:hidden">
        {ciclo.estado.fase === 'ok'
          ? `Total ${formatarCentavos(ciclo.estado.dados.total_centavos)} — ${ciclo.estado.dados.pendentes} pendência(s) — consultado em ${instanteLegivel(ciclo.estado.dados.consultado_em, true)}`
          : ''}
      </p>
    </>
  );
}

/** Financeiro do cuidado (FR-068, FR-069, FR-070): valor acordado por turno, despesa do caso
 * com comprovante e apuração de repasse por período.
 *
 * Três regras de apresentação que são requisito, não estilo:
 *
 * - Estado vazio só aparece DEPOIS de uma consulta que voltou com sucesso. Erro nunca mostra
 *   lista vazia, nunca mostra dado de exemplo e nunca mostra total.
 * - Falha ao gravar despesa não apresenta sucesso e não repete sozinha. A repetição é um
 *   clique explícito que reaproveita o mesmo identificador e a mesma chave de idempotência,
 *   de modo que o banco reconheça a repetição em vez de criar segundo lançamento.
 * - Nenhum valor trafega como texto formatado: a tela formata centavos, o contrato não.
 *
 * Sem cache de leituras de propósito: as consultas são por pessoa ou caso escolhidos, sob
 * demanda, e trazem dado financeiro. Guardá-las ampliaria a superfície de descarte sem
 * ganho medido. Cada aba é desmontada ao sair e leva junto o que foi lido. */
// J12a: contrato, cobranças e recebimentos da família, carregados só quando a aba abre.
const PainelMensal = lazy(() =>
  import('./financeiro-receita.js').then((m) => ({ default: m.PainelMensal })),
);
const PainelNotasFiscais = lazy(() => import('./financeiro-notas-fiscais.js'));
// FR-126: roteiro "Fechar o mês", carregado só quando a aba abre.
const PainelFecharMes = lazy(() => import('./financeiro-fechar-mes.js'));
const PainelFamilias = lazy(() =>
  import('./financeiro-receita.js').then((m) => ({ default: m.PainelFamilias })),
);

/** Competência (1º dia do mês) de hoje, no fuso da operação. */
function competenciaAtual(): string {
  const [ano, mes] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  })
    .format(new Date())
    .split('-');
  return `${ano}-${mes}-01`;
}

type PropsFinanceiro = {
  servico: ServicoFinanceiro;
  contaFinanceiro?: boolean;
  registrarRevalidacao?: (revalidar: RevalidarLeitura, suspender: () => void) => () => void;
} & Contexto;

export function TelaFinanceiro(props: PropsFinanceiro) {
  const [leituras] = useState(() => new Set<LeituraFinanceira>());
  return (
    <LeiturasDoFinanceiro.Provider value={leituras}>
      <PainelFinanceiro {...props} leituras={leituras} />
    </LeiturasDoFinanceiro.Provider>
  );
}

function PainelFinanceiro({
  servico,
  profissionalPadrao,
  casoPadrao,
  contaFinanceiro = false,
  registrarRevalidacao,
  leituras,
}: PropsFinanceiro & { leituras: Set<LeituraFinanceira> }) {
  const identidade = servico.identidade;
  const [retomado] = useState<Retomada | undefined>(() =>
    identidade ? retomadaFinanceiro.ler(identidade) : undefined,
  );
  // O endereço escolhe a aba quando a pede (lateral da conta do Financeiro, fatia 7); sem
  // pedido, vale a aba retomada.
  const receita = servico.receita;
  const notasFiscais = servico.notasFiscais;
  const abas = receita ? [...ABAS_RECEITA, ...ABAS] : [...ABAS];
  if (notasFiscais && receita) {
    abas.unshift({ id: 'fechar-mes', rotulo: 'Fechar o mês' });
    abas.push({ id: 'notas-fiscais', rotulo: 'Notas fiscais' });
  }
  const [aba, definirAba] = useState<IdAba>(() => {
    const inicial = contaFinanceiro && receita ? 'mensal' : 'valores';
    const preferencias = [abaDaRotaFinanceira(window.location.hash), retomado?.aba];
    return preferencias.find((id) => abas.some((item) => item.id === id)) ?? inicial;
  });
  useEffect(() => {
    // A lateral da conta Financeiro também precisa anunciar a aba escolhida na entrada.
    if (contaFinanceiro && !abaDaRotaFinanceira(window.location.hash)) registrarAbaNoEndereco(aba);
  }, [aba, contaFinanceiro]);
  // A linha do mês abre o extrato da família já consultado; `vez` remonta o painel.
  const [familia, definirFamilia] = useState(() => ({
    caso: retomado?.familias?.caso ?? '',
    competencia: competenciaAtual(),
    vez: 0,
  }));
  // Com uma gravação em curso a aba não troca: desmontar o painel perderia o aviso e a
  // próxima tentativa sairia com outro identificador e outra chave de idempotência, o que
  // duplicaria o lançamento se a primeira já tivesse dado certo.
  const [gravando, definirGravando] = useState(false);
  const gravandoRef = useRef(false);
  const aguardarGravacao = useRef<(() => void) | undefined>(undefined);
  // Receita (J12a): várias gravações podem correr juntas; a tela grava enquanto houver uma.
  const gravacoesReceita = useRef(0);
  const aoGravarReceita = useCallback((ativa: boolean) => {
    gravacoesReceita.current = Math.max(0, gravacoesReceita.current + (ativa ? 1 : -1));
    definirGravando(gravacoesReceita.current > 0);
  }, []);
  gravandoRef.current = gravando;
  useLayoutEffect(() => {
    if (!gravando) aguardarGravacao.current?.();
  }, [gravando]);
  useLayoutEffect(
    () =>
      registrarRevalidacao?.(
        async (sinal) => {
          if (gravandoRef.current && !sinal.aborted) {
            await new Promise<void>((resolver) => {
              const concluir = () => {
                sinal.removeEventListener('abort', concluir);
                aguardarGravacao.current = undefined;
                resolver();
              };
              aguardarGravacao.current = concluir;
              sinal.addEventListener('abort', concluir, { once: true });
            });
          }
          sinal.throwIfAborted();
          await Promise.all([...leituras].map((leitura) => leitura.reler(sinal)));
        },
        () => {
          flushSync(() => {
            for (const leitura of leituras) leitura.suspender();
          });
        },
      ),
    [leituras, registrarRevalidacao],
  );
  useEffect(
    () =>
      assinarRota(() => {
        const pedida = abaDaRotaFinanceira(window.location.hash);
        if (
          pedida &&
          !gravandoRef.current &&
          (receita || !['fechar-mes', 'mensal', 'familias', 'notas-fiscais'].includes(pedida)) &&
          ((pedida !== 'notas-fiscais' && pedida !== 'fechar-mes') || notasFiscais)
        )
          definirAba(pedida);
      }),
    [receita, notasFiscais],
  );
  const lembrar = (mudanca: Partial<Retomada>) => {
    if (!identidade) return;
    const atual = retomadaFinanceiro.ler(identidade) ?? { aba };
    retomadaFinanceiro.gravar(identidade, { ...atual, ...mudanca });
  };
  const catalogo = useCatalogo(servico);
  const contexto: Contexto = { profissionalPadrao, casoPadrao, retomado, lembrar, catalogo };
  return (
    <section
      data-largura="ampla"
      className="administracao-financeiro grid min-w-0 grid-cols-[minmax(0,1fr)] gap-sistema-4"
    >
      <header className="administracao-cabecalho">
        <div>
          <h2 id="tour-financeiro-titulo">Financeiro do cuidado</h2>
          <p>{SECOES[aba][1]}</p>
        </div>
      </header>
      <Abas
        className="min-w-0"
        value={aba}
        onValueChange={(valor) => {
          definirAba(valor as IdAba);
          lembrar({ aba: valor as IdAba });
          registrarAbaNoEndereco(valor as IdAba);
        }}
      >
        <FaixaAbas aria-label="Seções do financeiro" tabIndex={-1}>
          {abas.map((item) => {
            const Icone = SECOES[item.id][0];
            return (
              <Aba
                key={item.id}
                value={item.id}
                disabled={gravando && item.id !== aba}
                data-tour-aba-financeiro={item.id}
              >
                <Icone size={17} aria-hidden="true" />
                {item.rotulo}
              </Aba>
            );
          })}
        </FaixaAbas>
        {abas.map((item) => (
          // Consulta e registro lado a lado quando há largura útil (composição de R4).
          <PainelAba key={item.id} value={item.id} className="financeiro-painel grid gap-sistema-4">
            {item.id === 'fechar-mes' && receita && notasFiscais ? (
              <Suspense fallback={<Esqueleto ocupado>{null}</Esqueleto>}>
                <PainelFecharMes
                  servico={servico}
                  receita={receita}
                  notas={notasFiscais}
                  contexto={contexto}
                  gravando={gravando}
                  aoGravar={aoGravarReceita}
                />
              </Suspense>
            ) : item.id === 'mensal' && receita ? (
              <Suspense fallback={<Esqueleto ocupado>{null}</Esqueleto>}>
                <PainelMensal
                  receita={receita}
                  contexto={contexto}
                  competenciaInicial={retomado?.mensal?.competencia ?? competenciaAtual()}
                  aoGravar={aoGravarReceita}
                  abrirFamilia={(caso, competencia) => {
                    definirFamilia((atual) => ({ caso, competencia, vez: atual.vez + 1 }));
                    definirAba('familias');
                    lembrar({ aba: 'familias', familias: { caso } });
                    registrarAbaNoEndereco('familias');
                  }}
                />
              </Suspense>
            ) : item.id === 'familias' && receita ? (
              <Suspense fallback={<Esqueleto ocupado>{null}</Esqueleto>}>
                <PainelFamilias
                  key={familia.vez}
                  receita={receita}
                  contexto={contexto}
                  casoInicial={familia.caso}
                  consultarAoAbrir={familia.vez > 0}
                  competenciaInicial={familia.competencia}
                  aoGravar={aoGravarReceita}
                />
              </Suspense>
            ) : item.id === 'notas-fiscais' && notasFiscais && receita ? (
              <Suspense fallback={<Esqueleto ocupado>{null}</Esqueleto>}>
                <PainelNotasFiscais
                  notas={notasFiscais}
                  receita={receita}
                  consultarApuracao={servico.consultarApuracao}
                  catalogo={contexto.catalogo}
                  competenciaInicial={competenciaAtual()}
                  aoGravar={aoGravarReceita}
                />
              </Suspense>
            ) : item.id === 'valores' ? (
              <Valores servico={servico} contexto={contexto} aoGravar={definirGravando} />
            ) : item.id === 'despesas' ? (
              <Despesas servico={servico} contexto={contexto} aoGravar={definirGravando} />
            ) : (
              <Apuracao servico={servico} contexto={contexto} />
            )}
          </PainelAba>
        ))}
      </Abas>
    </section>
  );
}
