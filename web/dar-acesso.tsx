/* "Dar acesso a alguém" (FR-125, item 34 da avaliação de usabilidade, problema 2).
 *
 * Um lugar só para o que antes pedia três telas: a conta (Acessos), o convite (Equipe) e o
 * vínculo com o caso (Ficha). A Administradora percorre quatro passos; o CM responsável,
 * pelo botão em "Meus casos", três (decisão D3: só equipe e família dos casos que ele gere,
 * com contas que já existem).
 *
 * A tela não autoriza nada: ela só monta o plano e o entrega a `executarPlano`, que chama as
 * rotas de sempre. Esconder um perfil ou um caso aqui é conforto, não controle.
 *
 * Problema 1, versão G: não há botão "Conferir e liberar". A operação de conta pendente é
 * conferida sozinha ao abrir, e as barreiras, sozinhas, na hora de confirmar.
 */
import { CheckCircle2, CircleAlert, CircleDashed, CircleHelp } from 'lucide-react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import type { ClienteFFCM } from './api.js';
import { exigeNovoAcesso } from './api.js';
import { invalidarCatalogoDaEquipe } from './catalogo-equipe.js';
import { criarCicloAcesso } from './ciclo-acesso.js';
import { criarCicloConcessaoEquipe } from './ciclo-concessao-equipe.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { Superficie } from './componentes/ui/superficie.js';
import { confirmar } from './confirmacao.js';
import { descartarLeitura, RECURSO_EQUIPE } from './consultas.js';
import {
  type CasoEscolhido,
  type ContaExistente,
  casosLigaveisNaCriacao,
  conferirOperacaoGuardada,
  criarPortaConta,
  type EntradaAcesso,
  executarPlano,
  type PassoExecutado,
  type PerfilAcesso,
  type PlanoAcesso,
  passosDoPlano,
  procurarConta,
  type ResultadoExecucao,
} from './dar-acesso-execucao.js';
import { rotuloExibicao } from './rotulo-exibicao.js';
import './estilos/tema.css';
import { EsperaComForma } from './componentes/ui/espera-com-forma.js';
import type { ServicoAcessos } from './servico-acessos-http.js';
import type { ServicoVinculoFamilia } from './servico-vinculo-familia-http.js';

type Identidade = { usuario_id: string; session_id: string };

type PropsComuns = {
  api: ClienteFFCM;
  vinculoFamilia: ServicoVinculoFamilia;
  acessoPerdido(erro: unknown): void;
  aoFechar?(): void;
  aoMudarOcupacao?(ocupado: boolean): void;
};
export type PropsDarAcesso =
  | (PropsComuns & {
      modo: 'administracao';
      acessos: ServicoAcessos;
      familiaDoCaso?: CasoEscolhido;
      pessoaInicial?: { usuarioId: string; nome: string; email: string };
    })
  | (PropsComuns & {
      modo: 'case_manager';
      /** Casos que o CM gere, já confirmados por `meus-casos` (titular ou substituto). */
      casosGeridos: readonly CasoEscolhido[];
      derivarId: (partes: readonly string[]) => Promise<string>;
      /** Dentro de um diálogo que já tem título: o cabeçalho próprio não é desenhado. */
      embutido?: boolean;
    });

/* ------------------------------------------------------------------------------------------
 * Textos dos perfis: linguagem de quem usa, sem "concessão" nem "perfil de sistema".
 * ---------------------------------------------------------------------------------------- */
const PERFIS: ReadonlyArray<{ valor: PerfilAcesso; titulo: string; texto: string }> = [
  {
    valor: 'profissional',
    titulo: 'Profissional',
    texto:
      'Atende casos: abre turno, registra a evolução e o diário dos casos que você escolher. O Case Manager também é um Profissional: ele é escolhido como responsável dentro do caso.',
  },
  {
    valor: 'financeiro',
    titulo: 'Financeiro',
    texto:
      'Cuida só dos valores: cobranças, recebimentos e repasses de todos os casos. Não vê nada clínico e não é ligado a casos.',
  },
  {
    valor: 'familia',
    titulo: 'Família',
    texto:
      'Acompanha uma pessoa pelo aplicativo: vê o que a equipe compartilha e conta à equipe o que observou.',
  },
];
const ENTRADAS: ReadonlyArray<{ valor: EntradaAcesso; titulo: string; texto: string }> = [
  {
    valor: 'google_workspace',
    titulo: 'Google da empresa',
    texto: 'Entra com a conta Google da empresa, sem senha nova. Serve só para e-mails da empresa.',
  },
  {
    valor: 'interno',
    titulo: 'E-mail e senha',
    texto: 'Entregue a senha temporária pessoalmente. A pessoa precisa trocá-la antes de entrar.',
  },
];
const ROTULO_PERFIL: Record<PerfilAcesso, string> = {
  profissional: 'Profissional',
  financeiro: 'Financeiro',
  familia: 'Família',
};

const emailValido = (valor: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor) && valor.length <= 254;
const listaDeCasos = (casos: readonly CasoEscolhido[]) =>
  casos.length <= 1
    ? (casos[0]?.nome ?? '')
    : `${casos
        .slice(0, -1)
        .map((caso) => caso.nome)
        .join(', ')} e ${casos.at(-1)?.nome}`;

/** Cartão de escolha única: rádio nativo dentro do rótulo inteiro, que é o alvo de toque. */
function Opcao({
  nome,
  valor,
  titulo,
  texto,
  marcado,
  aoEscolher,
}: {
  nome: string;
  valor: string;
  titulo: string;
  texto: string;
  marcado: boolean;
  aoEscolher(valor: string): void;
}) {
  const id = `${nome}-${valor}`;
  return (
    <label
      htmlFor={id}
      data-opcao={valor}
      className="dar-acesso-opcao mb-0 flex flex-nowrap cursor-pointer items-start justify-start gap-3 font-normal rounded-[12px] border border-sistema-contorno bg-sistema-superficie p-4 has-[:checked]:border-sistema-acao has-[:checked]:bg-sistema-hoje has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-sistema-foco"
    >
      <input
        id={id}
        type="radio"
        name={nome}
        value={valor}
        checked={marcado}
        onChange={() => aoEscolher(valor)}
        aria-describedby={`${id}-texto`}
        className="mt-1 h-5 w-5 flex-none accent-sistema-acao"
      />
      <span className="grid gap-1">
        <span className="text-item font-medium">{titulo}</span>
        <span id={`${id}-texto`} className="text-corpo leading-[1.45] text-texto-suave">
          {texto}
        </span>
      </span>
    </label>
  );
}

function GrupoOpcoes({
  legenda,
  erro,
  id,
  children,
}: {
  legenda: string;
  erro?: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <fieldset
      id={id}
      tabIndex={-1}
      aria-invalid={erro ? true : undefined}
      aria-describedby={erro ? `${id}-erro` : undefined}
      className="m-0 grid min-w-0 gap-3 border-0 p-0"
    >
      <legend className="mb-2 p-0 text-item font-medium">{legenda}</legend>
      {children}
      {erro ? (
        <p id={`${id}-erro`} className="m-0 text-corpo font-medium text-sistema-erro">
          {erro}
        </p>
      ) : null}
    </fieldset>
  );
}

/** Indicador dos passos: lista ordenada, o atual com `aria-current="step"`. */
function Passos({ rotulos, atual }: { rotulos: readonly string[]; atual: number }) {
  return (
    <ol
      className="dar-acesso-passos m-0 mb-6 flex list-none flex-wrap gap-2 p-0"
      aria-label="Passos"
    >
      {rotulos.map((rotulo, indice) => (
        <li
          key={rotulo}
          aria-current={indice === atual ? 'step' : undefined}
          data-feito={indice < atual || undefined}
          className="flex min-h-alvo-toque items-center gap-2 rounded-campo border border-borda bg-superficie-2 px-3 text-meta aria-[current=step]:border-sistema-acao aria-[current=step]:bg-superficie aria-[current=step]:font-medium data-[feito]:text-texto-suave"
        >
          <span
            aria-hidden="true"
            className="inline-flex size-sistema-5 shrink-0 items-center justify-center rounded-pilula bg-francescato-oliva font-medium text-francescato-claro"
          >
            {indice + 1}
          </span>
          <span>
            <span className="sr-only">
              Passo {indice + 1} de {rotulos.length}:{' '}
            </span>
            {rotulo}
          </span>
        </li>
      ))}
    </ol>
  );
}

const ICONE_SITUACAO = {
  feito: CheckCircle2,
  ja_tinha_acesso: CheckCircle2,
  incerto: CircleHelp,
  recusado: CircleAlert,
  nao_feito: CircleDashed,
} as const;
const TEXTO_SITUACAO = {
  feito: 'Feito',
  ja_tinha_acesso: 'Já tinha acesso',
  incerto: 'Sem confirmação',
  recusado: 'Recusado',
  nao_feito: 'Não enviado',
} as const;

function ListaPassos({ passos }: { passos: readonly PassoExecutado[] }) {
  return (
    <ul className="m-0 grid list-none gap-2 p-0" aria-label="O que foi enviado">
      {passos.map((passo) => {
        const Icone = ICONE_SITUACAO[passo.situacao];
        return (
          <li
            key={passo.id}
            data-passo={passo.id}
            data-situacao={passo.situacao}
            className="flex gap-2"
          >
            <Icone size={20} aria-hidden="true" className="mt-[2px] flex-none" />
            <span className="grid gap-1">
              <span className="text-corpo">
                {passo.rotulo}{' '}
                <span className="font-medium">— {TEXTO_SITUACAO[passo.situacao]}</span>
              </span>
              {passo.detalhe ? (
                <span className="text-corpo text-texto-suave">{passo.detalhe}</span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------------------------------------
 * Mensagem final: o que a pessoa recebe e o que ainda falta.
 * ---------------------------------------------------------------------------------------- */
function instrucoesDeEntrada(email: string, origem: string) {
  return `Abra ${origem} e escolha “Entrar com e-mail e senha”. Use o e-mail ${email} e a senha temporária entregue em separado. Crie uma senha pessoal de pelo menos 12 caracteres, confirme-a e escolha “Trocar senha e entrar”.`;
}

function CopiarTexto({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [aviso, definirAviso] = useState('');
  useEffect(() => {
    if (!aviso) return;
    const timer = window.setTimeout(() => definirAviso(''), 2500);
    return () => window.clearTimeout(timer);
  }, [aviso]);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Botao
        peso="secundario"
        tamanho="linha"
        disabled={!texto}
        aoAtivar={async () => {
          try {
            await navigator.clipboard.writeText(texto);
            definirAviso('Cópia concluída.');
          } catch {
            definirAviso('Não foi possível copiar. Confira a permissão do navegador.');
          }
        }}
      >
        {rotulo}
      </Botao>
      <output className="text-meta">{aviso}</output>
    </div>
  );
}

export function AcoesSenhaTemporaria({
  senha,
  definirSenha,
}: {
  senha: string;
  definirSenha: (valor: string) => void;
}) {
  const [erro, definirErro] = useState(false);
  function gerar() {
    try {
      const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
      // Cada índice usa seis bits uniformes. Exija todas as classes também na senha gerada.
      let gerada: string;
      do {
        const bytes = crypto.getRandomValues(new Uint8Array(24));
        gerada = Array.from(bytes, (valor) => alfabeto[valor & 63]).join('');
      } while (
        !/[a-z]/.test(gerada) ||
        !/[A-Z]/.test(gerada) ||
        !/[0-9]/.test(gerada) ||
        !/[-_]/.test(gerada)
      );
      definirSenha(gerada);
      definirErro(false);
    } catch {
      definirErro(true);
    }
  }
  return (
    <div className="mt-2 grid gap-2">
      <div className="flex flex-wrap gap-2">
        <Botao peso="secundario" tamanho="linha" aoAtivar={gerar}>
          Gerar senha temporária
        </Botao>
        <CopiarTexto texto={senha} rotulo="Copiar senha temporária" />
      </div>
      {erro ? <p role="alert">Não foi possível gerar. Digite uma senha temporária.</p> : null}
      <p className="m-0 text-meta">
        Copie antes de enviar e entregue pessoalmente. Depois da entrega, substitua o conteúdo da
        área de transferência.
      </p>
    </div>
  );
}

export function MensagemPrimeiroAcesso({ email }: { email: string }) {
  const texto = instrucoesDeEntrada(email, window.location.origin);
  return (
    <div className="grid min-w-0 gap-2">
      <p className="m-0 break-words">{texto}</p>
      <CopiarTexto texto={texto} rotulo="Copiar instruções de acesso" />
    </div>
  );
}

export function mensagemFinal(
  plano: PlanoAcesso,
  resultado: ResultadoExecucao,
  ficha?: CasoEscolhido,
): string[] {
  const feitos = plano.casos.filter((caso) =>
    resultado.passos.some((passo) => passo.id === `caso:${caso.id}` && passo.situacao === 'feito'),
  );
  const frases: string[] = [];
  if (plano.tipo === 'nova') {
    const conta = resultado.passos.find((passo) => passo.id === 'conta');
    if (conta?.situacao !== 'feito') return frases;
    const google = plano.entrada === 'google_workspace';
    if (google)
      frases.push(
        `${plano.nome} entra com a conta Google da empresa (${plano.email}), sem senha nova. Nenhum e-mail é enviado pelo sistema: avise a pessoa.`,
      );
    else
      frases.push('Entregue a senha temporária pessoalmente, separada das instruções de acesso.');
    if (plano.perfil === 'financeiro')
      frases.push(
        'Ao entrar, a pessoa vê só o financeiro (cobranças, recebimentos e repasses de todos os casos), sem nada clínico.',
      );
    if (feitos.length)
      frases.push(
        `A pessoa já tem acesso a ${listaDeCasos(feitos)} e vê ${feitos.length === 1 ? 'o caso' : 'os casos'} ao entrar.`,
      );
    if (plano.perfil !== 'financeiro' && !casosLigaveisNaCriacao(plano.perfil, plano.entrada)) {
      const quais = resultado.casosAdiados.length
        ? listaDeCasos(resultado.casosAdiados)
        : 'os casos que a pessoa vai acompanhar';
      frases.push(
        ficha
          ? `Após a troca da senha temporária, volte a Acesso da família em ${ficha.nome} e vincule a conta existente.`
          : `Próximo passo: ligar ${quais}. Isso só é possível depois que a pessoa ${google ? 'entrar pela primeira vez com o Google' : 'trocar a senha temporária no primeiro acesso'}. Depois disso, abra "Dar acesso a alguém" de novo com o mesmo e-mail: o assistente reconhece a conta e só pede os casos.`,
      );
    }
    return frases;
  }
  if (feitos.length)
    frases.push(
      plano.tipo === 'familia_existente'
        ? `${plano.rotulo} já vê ${listaDeCasos(feitos)} no aplicativo da família, no próximo acesso.`
        : `${plano.rotulo} já vê ${listaDeCasos(feitos)} na lista de casos, no próximo acesso.`,
    );
  return frases;
}

/* ------------------------------------------------------------------------------------------
 * O assistente.
 * ---------------------------------------------------------------------------------------- */
type Erros = Partial<
  Record<
    'nome' | 'email' | 'perfil' | 'entrada' | 'senha' | 'casos' | 'motivo' | 'quem' | 'membro',
    string
  >
>;

export function AssistenteDarAcesso(props: PropsDarAcesso) {
  const { api, vinculoFamilia, acessoPerdido } = props;
  const administracao = props.modo === 'administracao';
  const ficha = props.modo === 'administracao' ? props.familiaDoCaso : undefined;
  const embutido = Boolean(ficha) || (props.modo === 'case_manager' && props.embutido === true);
  const base = useId().replace(/:/g, '');
  const ROTULOS = administracao
    ? ['Quem é', 'O que vai fazer', 'Casos e entrada', 'Revisar']
    : ['Quem é', 'Casos', 'Revisar'];

  /* A identidade da montagem: troca de conta sem recarregar invalida tudo daqui. */
  const identidadeRef = useRef<Identidade | null>(null);
  identidadeRef.current ??= api.identidadeAtual();
  const mesmaSessao = useCallback(() => {
    const inicial = identidadeRef.current;
    const atual = api.identidadeAtual();
    return Boolean(
      inicial &&
        atual?.usuario_id === inicial.usuario_id &&
        atual.session_id === inicial.session_id,
    );
  }, [api]);

  const [passo, definirPasso] = useState(0);
  const [erros, definirErros] = useState<Erros>({});
  const [status, definirStatus] = useState('');
  const [ocupado, definirOcupado] = useState(false);
  const ocupadoRef = useRef(false);
  const confirmacaoEmCurso = useRef(false);
  const avisarOcupacao = props.aoMudarOcupacao;
  const ocupar = useCallback(
    (valor: boolean) => {
      ocupadoRef.current = valor;
      definirOcupado(valor);
      avisarOcupacao?.(valor);
    },
    [avisarOcupacao],
  );

  // Passo 1 (Administradora)
  const [origem, definirOrigem] = useState(
    props.modo === 'administracao' ? props.pessoaInicial : undefined,
  );
  const [familiaDoPortal, definirFamiliaDoPortal] = useState(false);
  const [nome, definirNome] = useState(origem?.nome ?? '');
  const [email, definirEmail] = useState(origem?.email ?? '');
  const [existente, definirExistente] = useState<ContaExistente | null>(null);
  // Passo 1 (CM)
  const [quem, definirQuem] = useState<'equipe' | 'familia' | ''>('');
  const [membro, definirMembro] = useState('');
  const [equipe, definirEquipe] = useState<
    | { estado: 'carregando' }
    | { estado: 'erro' }
    | { estado: 'pronto'; itens: { id: string; nome: string }[] }
  >({ estado: 'carregando' });
  // Passo 2 e 3
  const [perfil, definirPerfil] = useState<PerfilAcesso | ''>(ficha ? 'familia' : '');
  const [entrada, definirEntrada] = useState<EntradaAcesso | ''>('');
  const [senha, definirSenha] = useState('');
  const [escolhidos, definirEscolhidos] = useState<ReadonlySet<string>>(
    new Set(ficha ? [ficha.id] : []),
  );
  const [filtro, definirFiltro] = useState('');
  const [casos, definirCasos] = useState<
    { estado: 'carregando' } | { estado: 'erro' } | { estado: 'pronto'; itens: CasoEscolhido[] }
  >(
    ficha
      ? { estado: 'pronto', itens: [ficha] }
      : props.modo === 'case_manager'
        ? { estado: 'pronto', itens: [...props.casosGeridos] }
        : { estado: 'carregando' },
  );
  // Passo 4
  const [motivo, definirMotivo] = useState('');
  const [resultado, definirResultado] = useState<{
    plano: PlanoAcesso;
    execucao: ResultadoExecucao;
  } | null>(null);
  // Operação de conta guardada (versão G: conferida sozinha ao abrir).
  const [contaBloqueada, definirContaBloqueada] = useState<
    'livre' | 'pendente' | 'conferindo' | 'erro'
  >(administracao ? 'conferindo' : 'livre');

  const tituloRef = useRef<HTMLHeadingElement>(null);
  const controlador = useRef<AbortController | null>(null);
  controlador.current ??= new AbortController();

  const perdeu = useCallback(
    (erro: unknown): boolean => {
      if (!exigeNovoAcesso(erro)) return false;
      flushSync(() => definirSenha(''));
      acessoPerdido(erro);
      return true;
    },
    [acessoPerdido],
  );

  /* Ao abrir: a operação de conta guardada pela tela Acessos (ou por este assistente). */
  const servicoAcessos = props.modo === 'administracao' ? props.acessos : null;
  const conferirConta = useCallback(async () => {
    const identidade = identidadeRef.current;
    if (!servicoAcessos || !identidade) return;
    definirContaBloqueada('conferindo');
    try {
      const situacao = await conferirOperacaoGuardada(servicoAcessos, sessionStorage, identidade);
      if (mesmaSessao()) definirContaBloqueada(situacao);
    } catch (erro) {
      if (!perdeu(erro) && mesmaSessao()) definirContaBloqueada('erro');
    }
  }, [servicoAcessos, mesmaSessao, perdeu]);
  useEffect(() => {
    void conferirConta();
  }, [conferirConta]);
  useLayoutEffect(() => {
    const controle = controlador.current;
    return () => {
      controle?.abort();
      servicoAcessos?.desmontar();
    };
  }, [servicoAcessos]);

  /* Casos da Administradora: todas as páginas, uma vez, quando o passo 3 aparece. */
  const precisaCasos = administracao && passo === 2 && casos.estado === 'carregando';
  useEffect(() => {
    if (!precisaCasos) return;
    let vivo = true;
    void (async () => {
      try {
        const itens: CasoEscolhido[] = [];
        let cursor: string | undefined;
        const vistos = new Set<string>();
        for (let pagina = 0; pagina < 40; pagina += 1) {
          const lida = await api.listarPacientes(cursor);
          for (const item of lida.itens)
            itens.push({ id: item.id, nome: rotuloExibicao(item.nome) });
          if (!lida.proximo_cursor || vistos.has(lida.proximo_cursor)) break;
          vistos.add(lida.proximo_cursor);
          cursor = lida.proximo_cursor;
        }
        itens.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        if (vivo && mesmaSessao()) definirCasos({ estado: 'pronto', itens });
      } catch (erro) {
        if (vivo && !perdeu(erro)) definirCasos({ estado: 'erro' });
      }
    })();
    return () => {
      vivo = false;
    };
  }, [precisaCasos, api, mesmaSessao, perdeu]);

  /* Catálogo da equipe do CM: o mesmo da Ficha (alçada conferida no banco). */
  const primeiroCaso = props.modo === 'case_manager' ? props.casosGeridos[0]?.id : undefined;
  const [tentativaEquipe, definirTentativaEquipe] = useState(0);
  useEffect(() => {
    if (administracao || !primeiroCaso || quem !== 'equipe') return;
    let vivo = true;
    definirEquipe({ estado: 'carregando' });
    void tentativaEquipe;
    api.listarEquipeCatalogo(primeiroCaso).then(
      ({ profissionais }) => {
        if (!vivo || !mesmaSessao()) return;
        const eu = identidadeRef.current?.usuario_id;
        definirEquipe({
          estado: 'pronto',
          itens: profissionais
            .filter((item) => item.nome && item.elegivel && item.id !== eu)
            .map((item) => ({ id: item.id, nome: item.nome ?? '' }))
            .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        });
      },
      (erro: unknown) => {
        if (vivo && !perdeu(erro)) definirEquipe({ estado: 'erro' });
      },
    );
    return () => {
      vivo = false;
    };
  }, [administracao, primeiroCaso, quem, api, mesmaSessao, perdeu, tentativaEquipe]);

  /* O que o plano vai ser, derivado das escolhas. */
  const ligaCasosAgora = existente
    ? existente.tipo !== 'sem_casos'
    : administracao
      ? perfil !== '' && entrada !== '' && casosLigaveisNaCriacao(perfil, entrada)
      : true;
  const escolheCasos = existente ? existente.tipo !== 'sem_casos' : perfil !== 'financeiro';
  const casosEscolhidos = useMemo(
    () => (casos.estado === 'pronto' ? casos.itens.filter((caso) => escolhidos.has(caso.id)) : []),
    [casos, escolhidos],
  );

  function montarPlano(): PlanoAcesso | null {
    const motivoLimpo = motivo.trim();
    if (!administracao) {
      if (quem === 'equipe') {
        const pessoa =
          equipe.estado === 'pronto' ? equipe.itens.find((item) => item.id === membro) : undefined;
        if (!pessoa) return null;
        return {
          tipo: 'profissional_existente',
          usuarioId: pessoa.id,
          rotulo: pessoa.nome,
          casos: casosEscolhidos,
          motivo: motivoLimpo,
        };
      }
      return {
        tipo: 'familia_existente',
        email: email.trim().toLowerCase(),
        rotulo: email.trim().toLowerCase(),
        casos: casosEscolhidos,
        motivo: motivoLimpo,
      };
    }
    if (existente?.tipo === 'profissional')
      return {
        tipo: 'profissional_existente',
        usuarioId: existente.usuarioId,
        rotulo: existente.rotulo,
        casos: casosEscolhidos,
        motivo: motivoLimpo,
      };
    if (existente?.tipo === 'familia')
      return {
        tipo: 'familia_existente',
        email: existente.email,
        rotulo: existente.rotulo,
        casos: casosEscolhidos,
        motivo: motivoLimpo,
      };
    if (existente || !perfil || !entrada) return null;
    return {
      tipo: 'nova',
      nome: nome.trim(),
      email: email.trim().toLowerCase(),
      perfil,
      entrada,
      ...(entrada === 'interno' ? { senha } : {}),
      casos: perfil === 'financeiro' ? [] : casosEscolhidos,
      motivo: motivoLimpo,
    };
  }

  /** Mostra os erros e leva o foco ao primeiro, na ordem da tela. */
  function recusar(novos: Erros, ordem: readonly (keyof Erros)[]): boolean {
    definirErros(novos);
    const primeiro = ordem.find((campo) => novos[campo]);
    if (!primeiro) return false;
    definirStatus('');
    requestAnimationFrame(() => {
      const alvo = document.getElementById(`${base}-${primeiro}`);
      const foco = alvo?.matches('fieldset')
        ? (alvo.querySelector<HTMLInputElement>('input') ?? alvo)
        : alvo;
      foco?.focus();
    });
    return true;
  }

  // Ao voltar, os dados da revisão e a senha pertencem só à pessoa anterior.
  function limparDadosDaPessoa() {
    definirSenha('');
    definirMotivo('');
    definirExistente(null);
  }

  function irPara(novo: number) {
    definirErros({});
    definirStatus('');
    definirPasso(novo);
    requestAnimationFrame(() => tituloRef.current?.focus());
  }

  async function continuar() {
    if (ocupadoRef.current) return;
    const indiceRevisao = ROTULOS.length - 1;
    if (administracao && passo === 0) {
      const novos: Erros = {};
      if (!familiaDoPortal && (!nome.trim() || nome.trim().length > 200))
        novos.nome = 'Escreva o nome da pessoa.';
      if (!emailValido(email.trim()))
        novos.email = 'Escreva um e-mail válido, como nome@exemplo.com.br.';
      if (recusar(novos, ['nome', 'email']) || !servicoAcessos) return;
      if (familiaDoPortal && !ficha && !origem) {
        // A identidade só é resolvida pelo servidor após a escolha e autorização de cada caso.
        if (!mesmaSessao()) return;
        const endereco = email.trim().toLowerCase();
        definirExistente({ tipo: 'familia', email: endereco, rotulo: endereco });
        definirEscolhidos(new Set());
        irPara(1);
        return;
      }
      ocupar(true);
      definirStatus('Conferindo se esta pessoa já tem conta…');
      try {
        const achada = await procurarConta(email, {
          listarAcessos: (cursor) => servicoAcessos.listar(cursor),
          usuarioEsperado: origem?.usuarioId,
          listarEquipe: (cursor) => api.listarProfissionais(cursor),
        });
        if (!mesmaSessao()) return;
        if (ficha && achada?.tipo === 'profissional') {
          definirStatus(
            'Este e-mail já está em uso por outro tipo de conta. Confira o endereço da família.',
          );
          return;
        }
        definirExistente(achada);
        definirEscolhidos(new Set(ficha ? [ficha.id] : []));
        irPara(1);
      } catch (erro) {
        if (!perdeu(erro))
          definirStatus(
            'Não deu para conferir se esta pessoa já tem conta. Tente de novo em instantes.',
          );
      } finally {
        ocupar(false);
      }
      return;
    }
    if (administracao && passo === 1) {
      if (existente?.tipo === 'sem_casos') return;
      if (
        !existente &&
        recusar(perfil ? {} : { perfil: 'Escolha o que a pessoa vai fazer.' }, ['perfil'])
      )
        return;
      if (perfil === 'familia') definirEntrada('interno');
      // A leitura dos casos que falhou é refeita ao voltar a este passo.
      if (casos.estado === 'erro') definirCasos({ estado: 'carregando' });
      irPara(2);
      return;
    }
    if ((administracao && passo === 2) || (!administracao && passo === 1)) {
      const novos: Erros = {};
      if (administracao && !existente) {
        if (!entrada) novos.entrada = 'Escolha como a pessoa vai entrar.';
        if (entrada === 'interno' && senha.length < 12)
          novos.senha = 'A senha inicial precisa de pelo menos 12 caracteres.';
      }
      if (escolheCasos && ligaCasosAgora && escolhidos.size === 0)
        novos.casos = 'Escolha pelo menos um caso.';
      if (recusar(novos, ['entrada', 'senha', 'casos'])) return;
      irPara(indiceRevisao);
      return;
    }
    if (!administracao && passo === 0) {
      const novos: Erros = {};
      if (!quem) novos.quem = 'Escolha quem vai receber o acesso.';
      if (quem === 'equipe' && !membro) novos.membro = 'Escolha a pessoa da equipe.';
      if (quem === 'familia' && !emailValido(email.trim()))
        novos.email = 'Escreva o e-mail da conta da família, como nome@exemplo.com.br.';
      if (recusar(novos, ['quem', 'membro', 'email'])) return;
      irPara(1);
    }
  }

  async function confirmarEnvio() {
    if (ocupadoRef.current || confirmacaoEmCurso.current || !mesmaSessao()) return;
    const motivoLimpo = motivo.trim();
    if (
      recusar(
        motivoLimpo && motivoLimpo.length <= 500
          ? {}
          : { motivo: 'Escreva por que esta pessoa precisa de acesso (até 500 caracteres).' },
        ['motivo'],
      )
    )
      return;
    const plano = montarPlano();
    if (!plano) return;
    const sinal = controlador.current?.signal;
    confirmacaoEmCurso.current = true;
    try {
      const pessoa = plano.tipo === 'nova' ? plano.nome : plano.rotulo;
      const confirmarAcesso = await confirmar(
        {
          titulo: `Dar acesso a ${pessoa}?`,
          detalhe: passosDoPlano(plano)
            .map(({ rotulo }) => `${rotulo}.`)
            .join(' '),
          acao: 'Confirmar acesso',
          cancelar: 'Voltar à revisão',
        },
        sinal,
      );
      if (!confirmarAcesso || sinal?.aborted || !mesmaSessao()) return;
    } finally {
      confirmacaoEmCurso.current = false;
    }
    // A senha sai do estado ANTES de a chamada partir; o plano a leva só até o envio.
    flushSync(() => {
      definirSenha('');
      ocupar(true);
      definirStatus('Enviando… Não feche esta página.');
    });
    const identidade = identidadeRef.current;
    try {
      if (!identidade) throw new Error();
      const execucao = await executarPlano(
        plano,
        {
          perguntar: (pergunta, sinal) => confirmar(pergunta, sinal),
          ...(servicoAcessos
            ? { criarConta: criarPortaConta(servicoAcessos, sessionStorage, identidade) }
            : {}),
          ...(administracao
            ? {
                cicloEquipe: criarCicloConcessaoEquipe({
                  identidadeAtual: () => api.identidadeAtual(),
                  consultar: () => api.consultarBarreiraEquipe(),
                  reservar: async (e) => (await api.reservarBarreiraEquipe(e)).estado,
                  criar: ({ entrada: e, chave, reserva_id, geracao_reserva }) =>
                    api.criarConcessaoEquipe(e, chave, { reserva_id, geracao_reserva }),
                  encerrar: async (e) => (await api.encerrarBarreiraEquipe(e)).estado,
                  reconhecer: async (e) => (await api.reconhecerBarreiraEquipe(e)).estado,
                }),
              }
            : {}),
          cicloAcesso: criarCicloAcesso({
            identidadeAtual: () => api.identidadeAtual(),
            consultar: () => api.consultarBarreiraAcesso(),
            reservar: async (e) => (await api.reservarBarreiraAcesso(e)).estado,
            criar: ({ entrada: e, paciente_id, chave, reserva_id, geracao_reserva }) =>
              api.criarAcessoPaciente(paciente_id, e, chave, { reserva_id, geracao_reserva }),
            revogar: ({ paciente_id, acesso_id, entrada: e, chave, reserva_id, geracao_reserva }) =>
              api.revogarAcessoPaciente(paciente_id, acesso_id, e, chave, {
                reserva_id,
                geracao_reserva,
              }),
            encerrar: async (e) => (await api.encerrarBarreiraAcesso(e)).estado,
            reconhecer: async (e) => (await api.reconhecerBarreiraAcesso(e)).estado,
            ...(props.modo === 'case_manager' ? { derivarId: props.derivarId } : {}),
          }),
          vincularFamilia: (e) => vinculoFamilia.vincular(e),
        },
        controlador.current?.signal,
      );
      if (!mesmaSessao()) return;
      // A senha não fica guardada no resultado: só o que a tela final precisa.
      let semSenha: PlanoAcesso = plano;
      if (plano.tipo === 'nova') {
        const { senha: _descartada, ...resto } = plano;
        semSenha = resto;
      }
      definirResultado({ plano: semSenha, execucao });
      definirStatus('');
      requestAnimationFrame(() => tituloRef.current?.focus());
    } catch (erro) {
      if (!perdeu(erro))
        definirStatus(
          'Não foi possível enviar agora. Nada foi confirmado; confira a Equipe antes de tentar de novo.',
        );
    } finally {
      // Listas guardadas da Equipe podem ter envelhecido, com qualquer resultado.
      if (identidade) descartarLeitura(identidade, ...RECURSO_EQUIPE);
      invalidarCatalogoDaEquipe();
      ocupar(false);
      if (administracao) void conferirConta();
    }
  }

  function recomecar() {
    definirResultado(null);
    definirOrigem(undefined);
    definirFamiliaDoPortal(false);
    definirNome('');
    definirEmail('');
    definirExistente(null);
    definirQuem('');
    definirMembro('');
    definirPerfil(ficha ? 'familia' : '');
    definirEntrada('');
    definirSenha('');
    definirEscolhidos(new Set(ficha ? [ficha.id] : []));
    definirFiltro('');
    definirMotivo('');
    irPara(0);
  }

  /* ---------------------------------------------------------------------------------------- */

  const titulo = 'Dar acesso a alguém';
  if (resultado) {
    const { plano, execucao } = resultado;
    const tudo = execucao.passos.every(
      (p) => p.situacao === 'feito' || p.situacao === 'ja_tinha_acesso',
    );
    const nada = execucao.passos.every(
      (p) => p.situacao !== 'feito' && p.situacao !== 'ja_tinha_acesso',
    );
    const todosAtivos =
      execucao.passos.length > 0 && execucao.passos.every((p) => p.situacao === 'ja_tinha_acesso');
    const frases = mensagemFinal(plano, execucao, ficha);
    return (
      <section
        data-tela="dar-acesso"
        data-resultado={tudo ? 'feito' : nada ? 'nada' : 'parcial'}
        className="francescato-tela dar-acesso"
      >
        <header className="administracao-cabecalho">
          <div>
            <h2 ref={tituloRef} tabIndex={-1}>
              {todosAtivos
                ? 'A família já tinha acesso'
                : tudo && ficha && plano.tipo === 'nova'
                  ? 'Conta criada. Vínculo pendente'
                  : tudo
                    ? 'Acesso dado'
                    : nada
                      ? 'O acesso não foi dado'
                      : 'Confira o resultado por caso'}
            </h2>
          </div>
        </header>
        <Superficie titulo="Resultado por etapa">
          <ListaPassos passos={execucao.passos} />
        </Superficie>
        {frases.length ? (
          <Superficie titulo="O que a pessoa recebe">
            <div className="grid max-w-[68ch] gap-3 text-corpo leading-[1.5]">
              {plano.tipo === 'nova' &&
              plano.entrada === 'interno' &&
              execucao.conta?.estado === 'aguardando_confirmacao_email' ? (
                <MensagemPrimeiroAcesso email={plano.email} />
              ) : null}
              {frases.map((frase) => (
                <p key={frase} className="m-0">
                  {frase}
                </p>
              ))}
            </div>
          </Superficie>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-3">
          {!ficha && (
            <Botao peso="principal" aoAtivar={recomecar}>
              Dar acesso a outra pessoa
            </Botao>
          )}
          {props.aoFechar ? (
            <Botao peso={ficha ? 'principal' : 'secundario'} aoAtivar={props.aoFechar}>
              {ficha ? 'Voltar aos acessos da família' : 'Fechar'}
            </Botao>
          ) : null}
        </div>
      </section>
    );
  }

  const revisao = passo === ROTULOS.length - 1;
  const planoRevisao = revisao ? montarPlano() : null;
  const casosVisiveis =
    casos.estado === 'pronto'
      ? casos.itens.filter((caso) =>
          caso.nome.toLocaleLowerCase('pt-BR').includes(filtro.trim().toLocaleLowerCase('pt-BR')),
        )
      : [];
  const bloqueioConta =
    administracao && !existente && (contaBloqueada === 'pendente' || contaBloqueada === 'erro');

  const seletorCasos = (
    <GrupoOpcoes legenda="A quais casos?" id={`${base}-casos`} erro={erros.casos}>
      {casos.estado === 'carregando' ? (
        <EsperaComForma forma="lista" quantidade={2} rotulo="Carregando os casos…" />
      ) : casos.estado === 'erro' ? (
        <p role="alert" className="m-0 text-corpo">
          Não deu para carregar os casos. Volte e continue de novo para tentar outra vez.
        </p>
      ) : casos.itens.length === 0 ? (
        <p className="m-0 text-corpo">
          {administracao
            ? 'Ainda não há casos cadastrados.'
            : 'Você não é responsável por nenhum caso agora.'}
        </p>
      ) : (
        <>
          {casos.itens.length > 8 ? (
            <Campo
              id={`${base}-filtro`}
              rotulo="Procurar caso pelo nome"
              placeholder="Ex.: Gabriel"
              value={filtro}
              onChange={(evento) => definirFiltro(evento.currentTarget.value)}
              autoComplete="off"
              classeEnvelope="mb-0"
            />
          ) : null}
          <div className="grid gap-1">
            {casosVisiveis.map((caso) => (
              <label
                key={caso.id}
                htmlFor={`${base}-caso-${caso.id}`}
                className="mb-0 flex min-h-[46px] cursor-pointer flex-nowrap items-center justify-start gap-3 font-normal"
              >
                <input
                  id={`${base}-caso-${caso.id}`}
                  type="checkbox"
                  checked={escolhidos.has(caso.id)}
                  onChange={(evento) => {
                    const marcado = evento.currentTarget.checked;
                    definirErros((anteriores) => ({ ...anteriores, casos: undefined }));
                    definirEscolhidos((anterior) => {
                      const novo = new Set(anterior);
                      if (marcado) novo.add(caso.id);
                      else novo.delete(caso.id);
                      return novo;
                    });
                  }}
                  className="h-5 w-5 flex-none accent-sistema-acao"
                />
                <span className="min-w-0 wrap-anywhere text-corpo leading-[1.4]">{caso.nome}</span>
              </label>
            ))}
            {casosVisiveis.length === 0 ? (
              <p className="m-0 text-corpo text-texto-suave">Nenhum caso com esse nome.</p>
            ) : null}
          </div>
          <p className="m-0 text-corpo text-texto-suave" aria-live="polite">
            {escolhidos.size === 0
              ? 'Nenhum caso escolhido.'
              : `${escolhidos.size} ${escolhidos.size === 1 ? 'caso escolhido' : 'casos escolhidos'}.`}
          </p>
        </>
      )}
    </GrupoOpcoes>
  );

  let conteudo: ReactNode = null;
  if (administracao && passo === 0) {
    conteudo = (
      <div className="grid max-w-[560px] gap-4">
        {!origem && !ficha && (
          <label className="m-0 flex items-center gap-2 text-corpo">
            <input
              type="checkbox"
              checked={familiaDoPortal}
              onChange={(evento) => {
                limparDadosDaPessoa();
                definirFamiliaDoPortal(evento.currentTarget.checked);
                definirPerfil('');
                definirEntrada('');
                definirErros({});
                definirStatus('');
              }}
            />
            Vincular familiar que já usa o portal
          </label>
        )}
        {!familiaDoPortal && (
          <Campo
            id={`${base}-nome`}
            rotulo="Nome"
            placeholder="Ex.: Ana Souza"
            marcaRotulo="obrigatório"
            autoComplete="off"
            maxLength={200}
            value={nome}
            readOnly={Boolean(origem)}
            erro={erros.nome}
            onChange={(evento) => {
              limparDadosDaPessoa();
              definirNome(evento.currentTarget.value);
            }}
            classeEnvelope="mb-0"
          />
        )}
        <Campo
          id={`${base}-email`}
          rotulo="E-mail"
          tipo="email"
          placeholder="Ex.: ana.souza@exemplo.com.br"
          marcaRotulo="obrigatório"
          dica={
            familiaDoPortal
              ? 'Use o e-mail confirmado no portal, inclusive após um convite. Não é preciso criar outra senha.'
              : ficha || origem
                ? 'Use o endereço de entrada da pessoa.'
                : 'Use o endereço de entrada. Se a família já usa o portal, escolha a opção acima.'
          }
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          value={email}
          readOnly={Boolean(origem)}
          erro={erros.email}
          onChange={(evento) => {
            limparDadosDaPessoa();
            definirEmail(evento.currentTarget.value);
          }}
          classeEnvelope="mb-0"
        />
      </div>
    );
  } else if (administracao && passo === 1) {
    conteudo =
      familiaDoPortal && existente?.tipo === 'familia' ? (
        <p className="m-0 wrap-anywhere">
          Confira o e-mail da família <strong>{existente.email}</strong>. Escolha os casos no
          próximo passo. O sistema verificará o vínculo ao confirmar, sem criar outra conta.
        </p>
      ) : existente ? (
        <div className="grid max-w-[68ch] gap-3 text-corpo" data-conta-existente={existente.tipo}>
          <p className="m-0">
            <strong>{existente.rotulo}</strong> já tem conta
            {existente.tipo === 'sem_casos'
              ? ` (${existente.perfil}).`
              : existente.tipo === 'familia'
                ? ' da Família.'
                : ' de Profissional.'}
          </p>
          <p className="m-0">
            {existente.tipo === 'sem_casos'
              ? existente.motivo
              : ficha
                ? 'Confira o vínculo com este caso no próximo passo.'
                : 'Nenhuma conta nova será criada. No próximo passo, escolha os casos.'}
          </p>
        </div>
      ) : ficha ? (
        <p className="m-0">
          Esta conta da família poderá acompanhar {ficha.nome} depois de confirmar a entrada e
          receber o vínculo com o caso.
        </p>
      ) : (
        <GrupoOpcoes
          legenda="O que esta pessoa vai fazer?"
          id={`${base}-perfil`}
          erro={erros.perfil}
        >
          {PERFIS.map((opcao) => (
            <Opcao
              key={opcao.valor}
              nome={`${base}-perfil-opcao`}
              valor={opcao.valor}
              titulo={opcao.titulo}
              texto={opcao.texto}
              marcado={perfil === opcao.valor}
              aoEscolher={(valor) => {
                definirPerfil(valor as PerfilAcesso);
                definirErros({});
              }}
            />
          ))}
        </GrupoOpcoes>
      );
  } else if (administracao && passo === 2) {
    conteudo = (
      <div className="grid gap-6">
        {!existente ? (
          perfil === 'familia' ? (
            <div className="grid max-w-[68ch] gap-1 text-corpo">
              <p className="m-0 font-medium">Como entra: e-mail e senha</p>
              <p className="m-0 text-texto-suave">
                O Google da empresa serve só para a equipe. Você cria uma senha temporária e a
                entrega pessoalmente.
              </p>
            </div>
          ) : (
            <GrupoOpcoes
              legenda="Como a pessoa vai entrar?"
              id={`${base}-entrada`}
              erro={erros.entrada}
            >
              {ENTRADAS.map((opcao) => (
                <Opcao
                  key={opcao.valor}
                  nome={`${base}-entrada-opcao`}
                  valor={opcao.valor}
                  titulo={opcao.titulo}
                  texto={opcao.texto}
                  marcado={entrada === opcao.valor}
                  aoEscolher={(valor) => {
                    // Trocar de método descarta a senha: ela só vale para e-mail e senha.
                    definirSenha('');
                    definirEntrada(valor as EntradaAcesso);
                    definirErros({});
                  }}
                />
              ))}
            </GrupoOpcoes>
          )
        ) : null}
        {!existente && entrada === 'interno' ? (
          <div className="max-w-[560px]">
            <Campo
              id={`${base}-senha`}
              rotulo="Senha inicial (temporária)"
              placeholder="Pelo menos 12 caracteres"
              tipo="password"
              marcaRotulo="obrigatório"
              dica="Use pelo menos 12 caracteres. A pessoa vai trocar a senha no primeiro acesso."
              autoComplete="new-password"
              minLength={12}
              maxLength={1024}
              value={senha}
              erro={erros.senha}
              onChange={(evento) => definirSenha(evento.currentTarget.value)}
              classeEnvelope="mb-0"
            />
            <AcoesSenhaTemporaria senha={senha} definirSenha={definirSenha} />
          </div>
        ) : null}
        {!escolheCasos ? (
          <p className="m-0 max-w-[68ch] text-corpo">
            O Financeiro vê os valores de todos os casos e não é ligado a nenhum: não há casos a
            escolher.
          </p>
        ) : ligaCasosAgora && ficha ? (
          <p className="m-0">
            A conta da família terá acesso ao caso de <strong>{ficha.nome}</strong>.
          </p>
        ) : ligaCasosAgora ? (
          seletorCasos
        ) : (
          <div className="grid max-w-[68ch] gap-1 text-corpo" data-casos-adiados="">
            <p className="m-0 font-medium">Os casos ficam para depois</p>
            <p className="m-0 text-texto-suave">
              {perfil === 'familia'
                ? ficha
                  ? `Depois que a pessoa trocar a senha temporária, volte a Acesso da família e vincule o e-mail ao caso de ${ficha.nome}.`
                  : 'A família só pode ser ligada a um caso depois de trocar a senha temporária no primeiro acesso. Quando isso acontecer, abra este assistente de novo com o mesmo e-mail e escolha os casos.'
                : entrada === 'google_workspace'
                  ? 'Quem entra pelo Google da empresa só pode ser ligado a um caso depois da primeira entrada. Quando isso acontecer, abra este assistente de novo com o mesmo e-mail e escolha os casos.'
                  : 'Escolha primeiro como a pessoa vai entrar.'}
            </p>
          </div>
        )}
      </div>
    );
  } else if (!administracao && passo === 0) {
    conteudo = (
      <div className="grid gap-6">
        <GrupoOpcoes legenda="Quem vai receber o acesso?" id={`${base}-quem`} erro={erros.quem}>
          <Opcao
            nome={`${base}-quem-opcao`}
            valor="equipe"
            titulo="Alguém da equipe"
            texto="Um profissional que já tem conta. Ele passa a atender os casos que você escolher."
            marcado={quem === 'equipe'}
            aoEscolher={() => {
              if (quem !== 'equipe') limparDadosDaPessoa();
              definirQuem('equipe');
              definirErros({});
            }}
          />
          <Opcao
            nome={`${base}-quem-opcao`}
            valor="familia"
            titulo="Um familiar"
            texto="A família já entra no aplicativo por convite aceito ou cadastro confirmado. Escolha os casos que ela poderá acompanhar."
            marcado={quem === 'familia'}
            aoEscolher={() => {
              if (quem !== 'familia') limparDadosDaPessoa();
              definirQuem('familia');
              definirErros({});
            }}
          />
        </GrupoOpcoes>
        {quem === 'equipe' ? (
          <div className="max-w-[560px]">
            {equipe.estado === 'carregando' ? (
              <EsperaComForma forma="lista" quantidade={2} rotulo="Carregando a equipe…" />
            ) : equipe.estado === 'erro' ? (
              <div className="grid justify-items-start gap-2">
                <p role="alert" className="m-0 text-corpo">
                  Não deu para carregar a equipe.
                </p>
                <Botao peso="secundario" aoAtivar={() => definirTentativaEquipe((n) => n + 1)}>
                  Tentar de novo
                </Botao>
              </div>
            ) : (
              <SelecaoAprimorada
                id={`${base}-membro`}
                rotulo="Pessoa da equipe"
                marcaRotulo="obrigatório"
                dica={
                  equipe.itens.length
                    ? 'Só aparecem pessoas que já entraram no sistema. Para alguém novo, peça à Administradora.'
                    : 'Ninguém da equipe pode receber acesso agora. Para alguém novo, peça à Administradora.'
                }
                value={membro}
                erro={erros.membro}
                onChange={(evento) => {
                  limparDadosDaPessoa();
                  definirMembro(evento.currentTarget.value);
                }}
                classeEnvelope="mb-0"
              >
                <option value="">Escolha a pessoa</option>
                {equipe.itens.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.nome}
                  </option>
                ))}
              </SelecaoAprimorada>
            )}
          </div>
        ) : null}
        {quem === 'familia' ? (
          <div className="max-w-[560px]">
            <Campo
              id={`${base}-email`}
              rotulo="E-mail da conta da família"
              placeholder="Ex.: familiar@exemplo.com.br"
              tipo="email"
              marcaRotulo="obrigatório"
              dica="O e-mail com que o familiar entra no aplicativo. Se a conta ainda não existe, peça à Administradora."
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              value={email}
              erro={erros.email}
              onChange={(evento) => {
                limparDadosDaPessoa();
                definirEmail(evento.currentTarget.value);
              }}
              classeEnvelope="mb-0"
            />
          </div>
        ) : null}
      </div>
    );
  } else if (!administracao && passo === 1) {
    conteudo = seletorCasos;
  } else if (revisao) {
    const passosPlano = planoRevisao ? passosDoPlano(planoRevisao) : [];
    const entradaTexto = ENTRADAS.find((opcao) => opcao.valor === entrada)?.titulo;
    conteudo = (
      <div className="grid gap-6">
        <dl className="dar-acesso-resumo m-0 grid max-w-[68ch] gap-3 text-corpo">
          <div>
            <dt className="font-medium">Pessoa</dt>
            <dd className="m-0">
              {planoRevisao?.tipo === 'nova' ? (
                <>
                  <span className="block font-medium">{planoRevisao.nome}</span>
                  <span className="block wrap-anywhere text-meta text-texto-suave">
                    {planoRevisao.email}
                  </span>
                </>
              ) : (
                planoRevisao?.rotulo
              )}
            </dd>
          </div>
          <div>
            <dt className="font-medium">Vai fazer</dt>
            <dd className="m-0">
              {planoRevisao?.tipo === 'nova'
                ? ROTULO_PERFIL[planoRevisao.perfil]
                : planoRevisao?.tipo === 'familia_existente'
                  ? 'Família (conta que já existe)'
                  : 'Profissional (conta que já existe)'}
            </dd>
          </div>
          {planoRevisao?.tipo === 'nova' ? (
            <div>
              <dt className="font-medium">Como entra</dt>
              <dd className="m-0">{entradaTexto}</dd>
            </div>
          ) : null}
          <div>
            <dt className="font-medium">Casos</dt>
            <dd className="m-0">
              {planoRevisao?.tipo === 'nova' && planoRevisao.perfil === 'financeiro'
                ? 'Nenhum (o Financeiro não é ligado a casos)'
                : !ligaCasosAgora
                  ? ficha
                    ? `${ficha.nome} · vínculo após a troca da senha temporária`
                    : 'Ficam para depois (veja o passo anterior)'
                  : listaDeCasos(casosEscolhidos)}
            </dd>
          </div>
        </dl>
        <div className="grid gap-2">
          <p className="m-0 text-corpo font-medium">Ações previstas</p>
          <ol className="m-0 grid gap-1 pl-6 text-corpo">
            {passosPlano.map((item) => (
              <li key={item.id}>{item.rotulo}</li>
            ))}
          </ol>
        </div>
        <div className="max-w-[560px]">
          <AreaTexto
            id={`${base}-motivo`}
            rotulo="Por que esta pessoa precisa de acesso?"
            placeholder="Ex.: Vai atender o Gabriel nos plantões de sábado."
            marcaRotulo="obrigatório"
            dica="Fica guardado no histórico, junto com quem deu o acesso e quando."
            maxLength={500}
            value={motivo}
            erro={erros.motivo}
            onChange={(evento) => definirMotivo(evento.currentTarget.value)}
            classeEnvelope="mb-0"
          />
        </div>
        {bloqueioConta ? (
          <div role="alert" className="grid max-w-[68ch] justify-items-start gap-2 text-corpo">
            <p className="m-0">
              {contaBloqueada === 'pendente'
                ? 'Um cadastro de conta começado antes ainda não foi confirmado pelo servidor. Para não criar a mesma conta duas vezes, a criação espera essa confirmação.'
                : 'Não deu para conferir se há um cadastro anterior pendente.'}
            </p>
            <Botao peso="secundario" aoAtivar={() => void conferirConta()}>
              Ver se já foi confirmado
            </Botao>
          </div>
        ) : null}
      </div>
    );
  }

  const tituloPasso = ROTULOS[passo] ?? '';
  const ultimo = revisao;
  const semSaida = administracao && passo === 1 && existente?.tipo === 'sem_casos';

  return (
    <section
      data-tela="dar-acesso"
      data-passo={passo + 1}
      aria-busy={ocupado || undefined}
      className="francescato-tela dar-acesso"
    >
      <header className="administracao-cabecalho" hidden={embutido}>
        <div>
          <h2>{titulo}</h2>
          <p>
            {administracao
              ? 'Escolha a pessoa, o acesso e como ela vai entrar. Confira tudo antes de confirmar.'
              : 'Escolha quem da equipe ou da família vai acompanhar um dos seus casos.'}
          </p>
        </div>
      </header>
      <Passos rotulos={ROTULOS} atual={passo} />
      <Superficie
        titulo={
          <span ref={tituloRef} tabIndex={-1} className="outline-none focus-visible:outline">
            {tituloPasso}
          </span>
        }
      >
        <form
          noValidate
          className="m-0 max-w-none rounded-none border-0 bg-transparent p-0"
          onSubmit={(evento) => {
            evento.preventDefault();
            if (ultimo) void confirmarEnvio();
            else void continuar();
          }}
        >
          <fieldset disabled={ocupado} className="m-0 grid min-w-0 gap-6 border-0 p-0">
            {conteudo}
            <div className="flex flex-wrap gap-3">
              {passo > 0 ? (
                <Botao peso="secundario" aoAtivar={() => irPara(passo - 1)}>
                  Voltar
                </Botao>
              ) : null}
              {semSaida ? (
                <Botao peso="principal" aoAtivar={recomecar}>
                  Começar de novo
                </Botao>
              ) : (
                <Botao
                  peso="principal"
                  tipo="submit"
                  aria-busy={ocupado || undefined}
                  marca={ultimo ? 'dar-acesso-confirmar' : 'dar-acesso-continuar'}
                  disabled={ultimo && bloqueioConta}
                >
                  {ultimo ? 'Continuar para confirmar' : 'Continuar'}
                </Botao>
              )}
              {props.aoFechar ? (
                <Botao peso="discreto" aoAtivar={props.aoFechar}>
                  Cancelar
                </Botao>
              ) : null}
            </div>
          </fieldset>
        </form>
        <output className="mt-4 block text-corpo text-texto-suave empty:hidden" aria-live="polite">
          {status}
        </output>
      </Superficie>
    </section>
  );
}
