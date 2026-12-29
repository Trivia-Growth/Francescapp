import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import {
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import type { output } from 'zod';
import type { FiltrosCarteira } from '../packages/contracts/src/cadastro.js';
import type { consultaListaCasosSchema } from '../packages/contracts/src/lista-casos.js';
import {
  rotulosEstadoSinal,
  type SinalCarteira as SinalCarteiraDoCaso,
} from '../packages/contracts/src/pendencia.js';
import { rotulosSituacao, type ResponsavelOpcao } from './acompanhamento-caso.js';
import { Botao, classesBotao } from './componentes/ui/botao.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { SelecaoSimples } from './componentes/ui/selecao-simples.js';

/** FR-026: filtros da carteira. A busca por nome que já existe continua valendo só dentro
 * da página carregada, porque o nome é cifrado e o banco não o compara; estes filtros são
 * de outra natureza — vão para o servidor e recortam a carteira inteira antes de paginar.
 *
 * `responsavel` e `situacao` só aparecem para o Administrador, que é quem o servidor
 * autoriza a lê-los. Esconder o controle é conveniência; a recusa está no banco. */
export type AoFiltrar = (filtros: FiltrosCarteira) => void;
export type FiltrosListaCasos = NonNullable<output<typeof consultaListaCasosSchema>['filtros']>;

const REVISAO: [NonNullable<FiltrosCarteira['revisao']>, string][] = [
  ['vencida', 'Revisão do caso vencida'],
  ['proxima', 'Revisão do caso próxima'],
  ['sem_data', 'Sem revisão do caso marcada'],
];
const PENDENCIA: [NonNullable<FiltrosCarteira['pendencia']>, string][] = [
  ['abertas', 'Com pendência em aberto'],
  ['nenhuma', 'Sem pendência em aberto'],
];

const FILTROS_RAPIDOS = [
  { nome: 'situacao', valor: 'ativo', rotulo: 'Ativos' },
  { nome: 'pendencia', valor: 'abertas', rotulo: 'Pendências abertas' },
  { nome: 'revisao', valor: 'vencida', rotulo: 'Revisão do caso vencida' },
] as const satisfies readonly {
  [Nome in keyof Required<FiltrosCarteira>]: {
    nome: Nome;
    valor: NonNullable<FiltrosCarteira[Nome]>;
    rotulo: string;
  };
}[keyof FiltrosCarteira][];

type Recorte = {
  nome: keyof FiltrosListaCasos;
  rotulo: string;
  vazio: string;
  opcoes: [string, string][];
};

function recortes(
  administrador: boolean,
  responsaveis: readonly ResponsavelOpcao[] | undefined,
  modoRico: boolean,
): Recorte[] {
  const lista: Recorte[] = [];
  if (administrador) {
    lista.push(
      {
        nome: 'responsavel',
        rotulo: 'Responsável',
        vazio: 'Qualquer responsável',
        opcoes: [
          ['nenhum', 'Sem responsável indicado'],
          ...(responsaveis ?? []).map((item): [string, string] => [
            item.usuario_id,
            item.ativo ? item.rotulo : `${item.rotulo} (inativo)`,
          ]),
        ],
      },
      {
        nome: 'situacao',
        rotulo: 'Situação do caso',
        vazio: 'Qualquer situação',
        opcoes: [
          ...(Object.entries(rotulosSituacao) as [string, string][]),
          ['a_completar', 'A completar'],
        ],
      },
    );
  }
  lista.push(
    { nome: 'revisao', rotulo: 'Revisão do caso', vazio: 'Qualquer revisão', opcoes: REVISAO },
    { nome: 'pendencia', rotulo: 'Pendências', vazio: 'Com ou sem pendência', opcoes: PENDENCIA },
  );
  if (modoRico) {
    lista.push({
      nome: 'motivo',
      rotulo: 'Motivo de atenção',
      vazio: 'Qualquer estado do sinal',
      opcoes: Object.entries(rotulosEstadoSinal),
    });
  }
  return lista;
}

export type PropsFiltrosCarteira = {
  administrador: boolean;
  responsaveis?: readonly ResponsavelOpcao[];
  inicial?: FiltrosListaCasos;
  aoFiltrar: (filtros: FiltrosListaCasos) => void;
  modoRico?: boolean;
  apresentacao?: 'editorial';
  busca?: ReactNode;
  mostrarRapidos?: boolean;
  voltarATodosRef?: Ref<{ voltarATodos(): void }>;
  aoSolicitarResponsaveis?: () => void;
};

/** Barra de filtros. Não consulta nada: entrega o recorte escolhido a quem carrega a
 *  carteira, para que a paginação continue sendo de uma camada só.
 *
 *  Os `<select>` continuam NÃO CONTROLADOS, e quem escuta é um ouvinte nativo de `change`
 *  em captura no formulário — não `onChange` do React. A razão é de contrato, não de gosto:
 *  a tela da carteira e os testes de comportamento disparam `new Event('change')` direto
 *  no controle, e um evento desses não sobe até a raiz onde o React delega. Trocar o
 *  modelo de evento mudaria comportamento observável, que é o que VIS-018 proíbe numa
 *  migração de aparência. O DOM segue dono do valor, como já era. */
export function BarraFiltrosCarteira({
  administrador,
  responsaveis,
  inicial,
  aoFiltrar,
  apresentacao,
  modoRico = false,
  busca,
  mostrarRapidos = false,
  voltarATodosRef,
  aoSolicitarResponsaveis,
}: PropsFiltrosCarteira) {
  const formulario = useRef<HTMLFormElement>(null);
  const botaoTodos = useRef<HTMLButtonElement>(null);
  const avisar = useRef(aoFiltrar);
  avisar.current = aoFiltrar;
  const campos = recortes(administrador, responsaveis, modoRico);
  const [escolhidos, definirEscolhidos] = useState<FiltrosListaCasos>(() => inicial ?? {});
  const editorial = apresentacao === 'editorial';
  const ativos = campos.filter(({ nome }) => escolhidos[nome]);

  const selecoes = useCallback(
    (): HTMLSelectElement[] => [...(formulario.current?.querySelectorAll('select') ?? [])],
    [],
  );
  const aplicar = useCallback(() => {
    const atuais = selecoes();
    // `flushSync` porque o recorte chega por evento nativo ou por clique e o resumo do
    // painel é lido na mesma volta: sem ele, quem acabou de escolher um filtro ainda lê a
    // contagem anterior, e o painel passa a discordar dos controles.
    const preenchidos = atuais.filter((campo) => campo.value !== '');
    const filtros = Object.fromEntries(
      preenchidos.map((campo) => [campo.name, campo.value]),
    ) as FiltrosListaCasos;
    flushSync(() => definirEscolhidos(filtros));
    avisar.current(filtros);
  }, [selecoes]);
  function limpar(somenteAtencao = false) {
    for (const campo of selecoes()) {
      if (!somenteAtencao || filtroRapidoDeAtencao(campo.name, campo.value)) campo.value = '';
    }
    aplicar();
  }
  useImperativeHandle(voltarATodosRef, () => ({
    voltarATodos() {
      botaoTodos.current?.focus();
      limpar(true);
    },
  }));

  useEffect(() => {
    const form = formulario.current;
    // Captura eventos nativos de campos atuais e de campos que cheguem com a audiência.
    form?.addEventListener('change', aplicar, true);
    return () => form?.removeEventListener('change', aplicar, true);
  }, [aplicar]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reaplica o valor se o catálogo trocar as opções.
  useEffect(() => {
    if (!inicial) return;
    for (const campo of selecoes())
      campo.value = inicial[campo.name as keyof FiltrosListaCasos] ?? '';
    definirEscolhidos(inicial);
  }, [inicial, responsaveis, selecoes]);

  return (
    <>
      {mostrarRapidos ? (
        <fieldset className="francescato-filtros-rapidos">
          <legend className="sr-only">Filtros rápidos</legend>
          <Botao
            ref={botaoTodos}
            aria-pressed={!ativos.length}
            aoAtivar={() => {
              if (ativos.length) limpar();
            }}
          >
            Todos
          </Botao>
          {FILTROS_RAPIDOS.map(({ nome, valor, rotulo }) => {
            if (nome === 'situacao' && !administrador) return null;
            const ativo = escolhidos[nome] === valor;
            return (
              <Botao
                key={nome}
                aria-pressed={ativo}
                aoAtivar={() => {
                  const campo = selecoes().find((selecao) => selecao.name === nome);
                  if (!campo) return;
                  campo.value = ativo ? '' : valor;
                  aplicar();
                }}
              >
                {rotulo}
              </Botao>
            );
          })}
        </fieldset>
      ) : null}
      {busca}
      <details
        className={editorial ? 'group francescato-filtros' : 'group min-w-0'}
        onToggle={(evento) => {
          if (administrador && evento.currentTarget.open) aoSolicitarResponsaveis?.();
        }}
      >
        <summary
          className={
            editorial
              ? 'francescato-filtros-gatilho'
              : classesBotao({
                  className: 'list-none wrap-anywhere [&::-webkit-details-marker]:hidden',
                })
          }
        >
          {editorial ? <SlidersHorizontal size={18} aria-hidden="true" /> : null}
          <span className="francescato-filtros-rotulo">
            {editorial
              ? ativos.length
                ? `Filtros (${ativos.length})`
                : 'Filtros'
              : ativos.length
                ? `Filtrar casos (${ativos.length} ${ativos.length === 1 ? 'filtro ativo' : 'filtros ativos'})`
                : 'Filtrar casos'}
          </span>
          {editorial && ativos.length ? (
            <span className="francescato-filtros-recorte">
              {ativos
                .map(
                  ({ nome, opcoes }) =>
                    opcoes.find(([valor]) => valor === escolhidos[nome])?.[1] ??
                    'Responsável selecionado',
                )
                .join(' · ')}
            </span>
          ) : null}
          <ChevronDown aria-hidden="true" size={16} className="shrink-0 group-open:rotate-180" />
        </summary>
        <form
          ref={formulario}
          noValidate
          className={
            editorial
              ? 'francescato-filtros-form'
              : 'mt-sistema-2 grid min-w-0 items-end gap-sistema-3 rounded-superficie border border-sistema-divisor bg-sistema-superficie p-sistema-4 lg:grid-cols-2'
          }
          onSubmit={(evento) => {
            evento.preventDefault();
            aplicar();
          }}
        >
          <h2
            className={
              editorial ? 'sr-only' : 'm-0 font-sans text-controle font-semibold lg:col-span-2'
            }
          >
            Filtrar casos
          </h2>
          {campos.map((campo) => (
            <SelecaoSimples
              key={campo.nome}
              id={`filtro-carteira-${campo.nome}`}
              name={campo.nome}
              rotulo={campo.rotulo}
              defaultValue={inicial?.[campo.nome] ?? ''}
              classeEnvelope="mb-0"
            >
              <option value="">{campo.vazio}</option>
              {campo.nome === 'responsavel' &&
              escolhidos.responsavel &&
              !campo.opcoes.some(([opcao]) => opcao === escolhidos.responsavel) ? (
                <option value={escolhidos.responsavel}>Responsável selecionado</option>
              ) : null}
              {campo.opcoes.map(([valorOpcao, legenda]) => (
                <option key={valorOpcao} value={valorOpcao}>
                  {legenda}
                </option>
              ))}
            </SelecaoSimples>
          ))}
          <Botao
            peso="secundario"
            marca="limpar-filtros"
            className="justify-self-start"
            aoAtivar={() => limpar()}
          >
            Limpar filtros
          </Botao>
        </form>
      </details>
    </>
  );
}

export function filtroRapidoDeAtencao(nome: string, valor: unknown): boolean {
  return (
    (nome === 'pendencia' && valor === 'abertas') || (nome === 'revisao' && valor === 'vencida')
  );
}

/** Situação de acompanhamento na lista de casos (FR-028). */
export function SinalCarteira({
  sinal,
  naTabela = false,
}: {
  sinal: SinalCarteiraDoCaso;
  naTabela?: boolean;
}) {
  if (naTabela && sinal.estado === 'em_dia') {
    const motivo = sinal.motivos.join(' · ');
    return (
      <span data-estado={sinal.estado}>
        <span className="sr-only">{rotulosEstadoSinal.em_dia}. </span>
        <span>
          {motivo === 'Nenhum compromisso operacional em atraso.'
            ? 'Sem compromissos em atraso'
            : motivo}
        </span>
      </span>
    );
  }
  const rotulo = {
    informacao_insuficiente: 'Frequência a combinar',
    atencao_operacional: naTabela ? 'Atenção' : rotulosEstadoSinal.atencao_operacional,
    em_dia: rotulosEstadoSinal.em_dia,
  }[sinal.estado];
  return (
    <span
      className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-sistema-2 gap-y-sistema-1 wrap-anywhere whitespace-normal"
      data-estado={sinal.estado}
    >
      <MarcaEstado
        tom={sinal.estado === 'informacao_insuficiente' ? 'contorno' : 'padrao'}
        className={
          sinal.estado === 'atencao_operacional'
            ? 'bg-sistema-fundo-aviso text-sistema-aviso text-meta font-semibold'
            : 'text-meta font-semibold'
        }
      >
        {rotulo}
      </MarcaEstado>
      {sinal.estado !== 'informacao_insuficiente' ? (
        <span className="min-w-0 text-meta font-normal text-sistema-texto-secundario">
          {sinal.motivos.join(' · ')}
        </span>
      ) : null}
    </span>
  );
}
