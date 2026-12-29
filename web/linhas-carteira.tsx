import { rotuloExibicao } from './rotulo-exibicao.js';
import { DicaContextual } from './componentes/ui/dica-contextual.js';
import { ChevronRight, Ellipsis } from 'lucide-react';
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import type { PacienteLista } from '../packages/contracts/src/cadastro.js';
import type { ItemListaCasos } from '../packages/contracts/src/lista-casos.js';
import { type ResponsavelOpcao, rotulosSituacao } from './acompanhamento-caso.js';
import { BarreiraDaLinha, mensagemFalhaLinha } from './componentes/ui/barreira-da-linha.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { ConteudoPopover, GatilhoPopover, Popover } from './componentes/ui/popover.js';
import { ListaRotulada } from './componentes/ui/tabela.js';
import { hashFicha, identificarCaso, iniciais } from './ficha-paciente.js';
import { SinalCarteira } from './filtros-carteira.js';

const dataCivil = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' });
const dataRegistro = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

export const rotulosEtapa = {
  diagnostico: 'Diagnóstico',
  planejamento: 'Planejamento',
  implementacao: 'Implementação',
  coordenacao: 'Coordenação',
  monitoramento: 'Monitoramento',
} satisfies Record<NonNullable<ItemListaCasos['etapa']>, string>;

const rotulosAcao = {
  tarefa: 'Tarefa',
  revisao_objetivo: 'Revisão de objetivo',
  compromisso: 'Compromisso',
} satisfies Record<NonNullable<ItemListaCasos['proxima_acao']>['tipo'], string>;

const rotulosRegistro = {
  diario: 'Diário',
  turno: 'Turno',
  compromisso: 'Compromisso',
} satisfies Record<NonNullable<ItemListaCasos['ultimo_contato']>['tipo'], string>;

type ColunaOperacional = {
  campo: 'etapa' | 'proxima_acao' | 'ultimo_contato' | 'prazo';
  rotulo: string;
  mostrar: (caso: ItemListaCasos) => ReactNode;
};

function temProjecaoOperacional(caso: ItemListaCasos, campo: ColunaOperacional['campo']): boolean {
  return (
    caso[campo] !== undefined ||
    (campo === 'proxima_acao' && caso.proxima_acao_estado === 'indisponivel')
  );
}

const colunasOperacionais: readonly ColunaOperacional[] = [
  {
    campo: 'etapa',
    rotulo: 'Etapa',
    mostrar: ({ etapa }) => (etapa ? rotulosEtapa[etapa] : 'Sem etapa definida'),
  },
  {
    campo: 'proxima_acao',
    rotulo: 'Próxima ação',
    mostrar: ({ proxima_acao: acao, proxima_acao_estado: estado }) => {
      if (estado === 'indisponivel') return 'Não foi possível confirmar';
      return acao ? (
        <span className="francescato-caso-datado">
          {rotulosAcao[acao.tipo]}
          <time dateTime={acao.data}>{dataCivil.format(new Date(acao.data))}</time>
        </span>
      ) : (
        'Sem ação prevista'
      );
    },
  },
  {
    campo: 'ultimo_contato',
    rotulo: 'Último registro',
    mostrar: ({ ultimo_contato: registro }) =>
      registro ? (
        <span className="francescato-caso-datado">
          {rotulosRegistro[registro.tipo]}
          <time dateTime={registro.em}>{dataRegistro.format(new Date(registro.em))}</time>
        </span>
      ) : (
        'Sem registro nessas fontes'
      ),
  },
  {
    campo: 'prazo',
    rotulo: 'Revisão do objetivo',
    mostrar: ({ prazo }) =>
      prazo ? (
        <time dateTime={prazo}>{dataCivil.format(new Date(prazo))}</time>
      ) : (
        'Sem revisão de objetivo prevista'
      ),
  },
];

function DadoIndisponivel() {
  return (
    <span>
      <span aria-hidden="true">—</span>
      <span className="sr-only">Indisponível</span>
    </span>
  );
}

function DadoCaso({
  rotulo,
  campo,
  children,
  secundario,
}: {
  rotulo: string;
  campo?: 'situacao';
  children: ReactNode;
  secundario?: { rotulo: string; valor: ReactNode };
}) {
  return (
    <td className="francescato-caso-dado" data-campo={campo}>
      <span className="francescato-coluna-movel" aria-hidden="true">
        {rotulo}
      </span>
      <span className="francescato-caso-valor">{children}</span>
      {secundario ? (
        <div className="francescato-caso-secundario">
          <span>{secundario.rotulo}</span>
          {secundario.valor}
        </div>
      ) : null}
    </td>
  );
}

function LinhaCaso({
  paciente,
  aoAbrir,
  modoRico,
  mostrarResponsavel,
  mostrarSituacao,
  revisaoAgrupada,
  colunas,
  nomesResponsaveis,
  aoAbrirPendencias,
  acaoPessoa = 'Abrir ficha de',
}: {
  paciente: ItemListaCasos;
  aoAbrir: (paciente: PacienteLista) => void;
  modoRico: boolean;
  mostrarResponsavel: boolean;
  mostrarSituacao: boolean;
  revisaoAgrupada: ColunaOperacional | undefined;
  colunas: readonly ColunaOperacional[];
  nomesResponsaveis: ReadonlyMap<string, string>;
  aoAbrirPendencias?: (paciente: PacienteLista) => void;
  acaoPessoa?: string;
}) {
  const nome = paciente.nome_preferencia || paciente.nome;
  const identificacao = identificarCaso(paciente.nome);
  const { sinal, situacao, responsavel_usuario_id: responsavel } = paciente;
  const nomeProjetado = modoRico ? paciente.responsavel_nome : undefined;
  const nomeResponsavel = mostrarResponsavel
    ? nomeProjetado !== undefined
      ? (nomeProjetado ?? 'Sem responsável indicado')
      : responsavel === null
        ? 'Sem responsável indicado'
        : ((responsavel && nomesResponsaveis.get(responsavel)) ?? 'Nome indisponível')
    : undefined;
  const motivos = sinal?.motivos.join(' · ');
  const [leitura, definirLeitura] = useState<'previa' | 'fixa' | null>(null);
  const fecharPrevia = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const gatilho = useRef<HTMLButtonElement>(null);
  const painelLeitura = useRef<HTMLDivElement>(null);
  const focarNaAbertura = useRef(false);
  const devolverFoco = useRef(false);
  const alvoDoPonteiro = useRef<HTMLElement | null>(null);
  const alvoDispensado = useRef<HTMLElement | null>(null);
  useEffect(() => () => clearTimeout(fecharPrevia.current), []);
  const leituraAberta = leitura !== null;

  useEffect(() => {
    if (!leituraAberta) return;
    const botao = gatilho.current;
    if (!botao) return;
    const fechar = () => {
      clearTimeout(fecharPrevia.current);
      definirLeitura(null);
    };
    if (document.hidden || botao.closest('[hidden], [inert], [aria-hidden="true"]')) {
      fechar();
      return;
    }
    // A casca oculta a Carteira enquanto confirma o acesso, inclusive quando reaproveita a linha.
    const observador = new MutationObserver(fechar);
    for (const seletor of ['#lista-view', '#patients-view']) {
      const area = botao.closest(seletor);
      if (area) observador.observe(area, { attributeFilter: ['hidden', 'inert', 'aria-hidden'] });
    }
    document.addEventListener('visibilitychange', fechar);
    return () => {
      observador.disconnect();
      document.removeEventListener('visibilitychange', fechar);
    };
  }, [leituraAberta]);

  function abrirPrevia() {
    clearTimeout(fecharPrevia.current);
    definirLeitura((atual) => atual ?? 'previa');
  }

  function aoPassar(evento: PointerEvent<HTMLElement>) {
    if (!moveuPonteiro(evento)) return;
    const alvo = evento.currentTarget;
    alvoDoPonteiro.current = alvo;
    clearTimeout(fecharPrevia.current);
    if (leituraAberta || alvoDispensado.current === alvo) return;
    if (alvo === gatilho.current) {
      abrirPrevia();
      return;
    }
    const seletor = '.francescato-caso-recorte, [data-estado] > span:not([data-tom], .sr-only)';
    const recortes = alvo.matches(seletor)
      ? [alvo]
      : [...alvo.querySelectorAll<HTMLElement>(seletor)];
    if (
      recortes.some((no) => no.scrollHeight > no.clientHeight || no.scrollWidth > no.clientWidth)
    ) {
      abrirPrevia();
    }
  }

  function moveuPonteiro(evento: PointerEvent<HTMLElement>): boolean {
    // A remontagem pode gerar eventos de entrada sob um ponteiro que ficou parado.
    return evento.pointerType === 'mouse' && (evento.movementX !== 0 || evento.movementY !== 0);
  }

  function aoSair(evento: PointerEvent<HTMLElement>) {
    if (evento.pointerType !== 'mouse') return;
    const alvo = evento.currentTarget;
    if (alvoDoPonteiro.current === alvo) alvoDoPonteiro.current = null;
    if (alvoDispensado.current === alvo) alvoDispensado.current = null;
    clearTimeout(fecharPrevia.current);
    fecharPrevia.current = setTimeout(() => {
      if (gatilho.current?.matches(':focus-visible')) return;
      definirLeitura((atual) => (atual === 'previa' ? null : atual));
    }, 250);
  }

  const seloSituacao = mostrarSituacao ? (
    <span className="francescato-caso-com-ajuda">
      <MarcaEstado
        className="francescato-caso-situacao"
        tom={situacao === 'ativo' ? 'padrao' : 'suave'}
      >
        {situacao === null
          ? 'A completar'
          : situacao === undefined
            ? 'Situação indisponível'
            : rotulosSituacao[situacao]}
      </MarcaEstado>
      {situacao === null ? (
        <DicaContextual dica="aCompletar" rotulo={`A completar no caso de ${nome}`} />
      ) : null}
    </span>
  ) : null;
  return (
    <>
      <td>
        <div className="francescato-caso-identificacao">
          <button
            type="button"
            className="francescato-caso-pessoa"
            data-paciente-id={paciente.id}
            onClick={() => aoAbrir(paciente)}
          >
            <span className="francescato-avatar" aria-hidden="true">
              {iniciais(nome)}
            </span>
            <span className="francescato-caso-nomes">
              <span className="sr-only">{acaoPessoa} </span>
              <strong>{nome === paciente.nome ? identificacao.nome : rotuloExibicao(nome)}</strong>
              <span className="francescato-caso-identificadores">
                {nome !== paciente.nome && nome !== identificacao.nome ? (
                  <small>{identificacao.nome}</small>
                ) : null}
                {identificacao.codigo ? <small>{identificacao.codigo}</small> : null}
                {modoRico && paciente.codigo && paciente.codigo !== identificacao.codigo ? (
                  <small>{paciente.codigo}</small>
                ) : null}
              </span>
            </span>
          </button>
          <Popover open={leituraAberta} onOpenChange={(aberto) => !aberto && definirLeitura(null)}>
            <GatilhoPopover asChild>
              <button
                type="button"
                ref={gatilho}
                className="francescato-caso-ler"
                aria-label={`Ler linha de ${nome}`}
                onFocus={(evento) => {
                  if (!devolverFoco.current && evento.currentTarget.matches(':focus-visible')) {
                    abrirPrevia();
                  }
                }}
                onPointerMove={aoPassar}
                onPointerLeave={aoSair}
                onClick={(evento) => {
                  evento.preventDefault();
                  clearTimeout(fecharPrevia.current);
                  definirLeitura(leitura === 'fixa' ? null : 'fixa');
                  if (leitura !== 'fixa' && evento.detail === 0) {
                    if (painelLeitura.current) painelLeitura.current.focus();
                    else focarNaAbertura.current = true;
                  }
                }}
              >
                <Ellipsis size={16} aria-hidden="true" />
                <span aria-hidden="true">Ler</span>
              </button>
            </GatilhoPopover>
            <ConteudoPopover
              comPortal={false}
              ref={painelLeitura}
              aria-label="Texto completo da linha"
              className="francescato-caso-leitura-completa"
              collisionPadding={{ top: 12, right: 12, bottom: 76, left: 12 }}
              side="top"
              tabIndex={-1}
              onOpenAutoFocus={(evento) => {
                evento.preventDefault();
                if (focarNaAbertura.current) painelLeitura.current?.focus();
                focarNaAbertura.current = false;
              }}
              onKeyDownCapture={(evento) => {
                if (evento.key !== 'Tab') return;
                // Retoma a ordem natural da linha antes da ação padrão de Tab ou Shift+Tab.
                devolverFoco.current = true;
                gatilho.current?.focus();
                devolverFoco.current = false;
                definirLeitura(null);
              }}
              onEscapeKeyDown={() => {
                alvoDispensado.current =
                  alvoDoPonteiro.current ??
                  (gatilho.current?.matches(':hover') ? gatilho.current : null);
                devolverFoco.current = document.activeElement === painelLeitura.current;
              }}
              onCloseAutoFocus={(evento) => {
                evento.preventDefault();
                if (devolverFoco.current) gatilho.current?.focus();
                devolverFoco.current = false;
              }}
              onPointerEnter={() => clearTimeout(fecharPrevia.current)}
              onPointerLeave={aoSair}
            >
              <dl>
                <div>
                  <dt>Caso</dt>
                  <dd>{nome}</dd>
                </div>
                {nome !== paciente.nome ? (
                  <div>
                    <dt>Nome civil</dt>
                    <dd>{rotuloExibicao(paciente.nome)}</dd>
                  </div>
                ) : null}
                {motivos ? (
                  <div>
                    <dt>Motivo de atenção</dt>
                    <dd>{motivos}</dd>
                  </div>
                ) : null}
                {nomeResponsavel ? (
                  <div>
                    <dt>Responsável</dt>
                    <dd>{nomeResponsavel}</dd>
                  </div>
                ) : null}
              </dl>
            </ConteudoPopover>
          </Popover>
        </div>
      </td>
      {mostrarSituacao ? (
        <DadoCaso rotulo="Situação" campo="situacao">
          {seloSituacao}
        </DadoCaso>
      ) : null}
      <td className="francescato-caso-motivo" onPointerMove={aoPassar} onPointerLeave={aoSair}>
        {sinal?.estado === 'atencao_operacional' && aoAbrirPendencias ? (
          <a
            className="francescato-caso-pendencias"
            href={hashFicha(paciente.id, 'pendencias')}
            data-pendencias-paciente-id={paciente.id}
            onClick={(evento) => {
              if (
                evento.button !== 0 ||
                evento.ctrlKey ||
                evento.metaKey ||
                evento.shiftKey ||
                evento.altKey
              )
                return;
              evento.preventDefault();
              aoAbrirPendencias(paciente);
            }}
          >
            <span className="sr-only">Abrir pendências de {nome}. </span>
            <SinalCarteira sinal={sinal} naTabela />
            <ChevronRight size={18} aria-hidden="true" />
          </a>
        ) : sinal?.estado === 'informacao_insuficiente' ? (
          <div className="francescato-caso-com-ajuda">
            <SinalCarteira sinal={sinal} naTabela />
            <DicaContextual
              dica="periodicidade"
              rotulo={`Frequência de atualização no caso de ${nome}`}
            />
          </div>
        ) : sinal ? (
          <SinalCarteira sinal={sinal} naTabela />
        ) : (
          'Motivo indisponível'
        )}
      </td>
      {mostrarResponsavel ? (
        <DadoCaso rotulo="Responsável">
          <span
            className="francescato-caso-recorte"
            onPointerMove={aoPassar}
            onPointerLeave={aoSair}
          >
            {nomeResponsavel}
          </span>
        </DadoCaso>
      ) : null}
      {colunas.map(({ campo, rotulo, mostrar }) => (
        <DadoCaso
          key={campo}
          rotulo={rotulo}
          {...(campo === 'proxima_acao' && revisaoAgrupada
            ? {
                secundario: {
                  rotulo: revisaoAgrupada.rotulo,
                  valor:
                    paciente.prazo === undefined ? (
                      <DadoIndisponivel />
                    ) : paciente.prazo === null ? (
                      'Sem data prevista'
                    ) : (
                      revisaoAgrupada.mostrar(paciente)
                    ),
                },
              }
            : {})}
        >
          {temProjecaoOperacional(paciente, campo) ? mostrar(paciente) : <DadoIndisponivel />}
        </DadoCaso>
      ))}
    </>
  );
}

export function TabelaCasos({
  pacientes,
  carregando,
  aoAbrir,
  aoFalharLinha,
  administrador,
  modoRico = false,
  responsaveis,
  aoAbrirPendencias,
  acaoPessoa,
}: {
  pacientes: readonly ItemListaCasos[];
  carregando: boolean;
  administrador: boolean;
  modoRico?: boolean;
  aoAbrir: (paciente: PacienteLista) => void;
  aoFalharLinha?: (erro: unknown) => void;
  responsaveis?: readonly ResponsavelOpcao[];
  aoAbrirPendencias?: (paciente: PacienteLista) => void;
  acaoPessoa?: string;
}) {
  const nomesResponsaveis = new Map(
    responsaveis?.map(({ usuario_id, rotulo }) => [usuario_id, rotulo]),
  );
  const projetadas = modoRico
    ? colunasOperacionais.filter(({ campo }) =>
        pacientes.some((caso) => temProjecaoOperacional(caso, campo)),
      )
    : [];
  const mostrarResponsavel =
    administrador &&
    (!modoRico ||
      pacientes.some(
        (caso) => caso.responsavel_nome !== undefined || caso.responsavel_usuario_id !== undefined,
      ));
  const mostrarSituacao =
    administrador && (!modoRico || pacientes.some((caso) => caso.situacao !== undefined));
  const revisaoAgrupada = projetadas.some(({ campo }) => campo === 'proxima_acao')
    ? projetadas.find(({ campo }) => campo === 'prazo')
    : undefined;
  const colunas = revisaoAgrupada
    ? projetadas.filter((coluna) => coluna !== revisaoAgrupada)
    : projetadas;
  const mostrarFontes = colunas.some(({ campo }) => campo === 'ultimo_contato');
  const temDadoIndisponivel = projetadas.some(({ campo }) =>
    pacientes.some((caso) => !temProjecaoOperacional(caso, campo)),
  );
  const totalColunas = 2 + Number(mostrarResponsavel) + colunas.length + Number(mostrarSituacao);
  // O papel explícito preserva a semântica quando o CSS empilha as células.
  const semantica = { role: 'table' } as const;
  return (
    <table
      {...semantica}
      aria-label="Casos em acompanhamento"
      aria-busy={carregando || undefined}
      className="francescato-casos-tabela"
      data-projecao-administrativa={administrador || undefined}
    >
      {temDadoIndisponivel || mostrarFontes ? (
        <caption className="francescato-casos-legenda">
          {temDadoIndisponivel ? <span>— Dado indisponível</span> : null}{' '}
          {mostrarFontes ? (
            <span>O último registro considera Diário, turnos e compromissos.</span>
          ) : null}
        </caption>
      ) : null}
      <thead>
        <tr>
          <th scope="col">Caso</th>
          {mostrarSituacao ? (
            <th scope="col" data-campo="situacao">
              Situação
            </th>
          ) : null}
          <th scope="col" data-campo="motivo">
            Motivo de atenção
          </th>
          {mostrarResponsavel ? (
            <th scope="col" data-campo="responsavel">
              Responsável
            </th>
          ) : null}
          {colunas.map(({ campo, rotulo }) => (
            <th key={campo} scope="col" data-campo={campo}>
              {rotulo}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {pacientes.map((paciente) => (
          <tr key={paciente.id}>
            <BarreiraDaLinha
              aoFalhar={aoFalharLinha}
              fallback={<td colSpan={totalColunas}>{mensagemFalhaLinha}</td>}
            >
              <LinhaCaso
                paciente={paciente}
                modoRico={modoRico}
                mostrarResponsavel={mostrarResponsavel}
                mostrarSituacao={mostrarSituacao}
                revisaoAgrupada={revisaoAgrupada}
                colunas={colunas}
                nomesResponsaveis={nomesResponsaveis}
                aoAbrir={aoAbrir}
                {...(acaoPessoa ? { acaoPessoa } : {})}
                {...(aoAbrirPendencias ? { aoAbrirPendencias } : {})}
              />
            </BarreiraDaLinha>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function LinhasCarteira({
  pacientes,
  aoAbrir,
}: {
  pacientes: readonly PacienteLista[];
  aoAbrir: (paciente: PacienteLista) => void;
}) {
  return (
    <ListaRotulada
      itens={pacientes}
      chave={(paciente) => paciente.id}
      rotulo="Casos disponíveis para sua conta"
      colunas={[
        {
          titulo: 'Pessoa',
          celula: (paciente) => (
            <button
              type="button"
              className="flex w-full min-w-0 min-h-14 cursor-pointer items-start gap-sistema-3 rounded-sistema-controle border-0 bg-transparent px-sistema-2 py-sistema-1 text-left text-sistema-texto hover:bg-sistema-hoje"
              data-paciente-id={paciente.id}
              onClick={() => aoAbrir(paciente)}
            >
              <span
                className="inline-grid size-10 shrink-0 place-items-center rounded-full bg-sistema-hoje text-meta font-semibold text-sistema-acao"
                aria-hidden="true"
              >
                {iniciais(paciente.nome)}
              </span>
              <span className="grid min-w-0 flex-1 justify-items-start gap-sistema-1 wrap-anywhere">
                <span className="text-lg leading-6 font-semibold">
                  {rotuloExibicao(paciente.nome)}
                </span>
                <span className="text-meta font-normal text-sistema-texto-secundario">
                  {paciente.nome_preferencia
                    ? `Preferência: ${rotuloExibicao(paciente.nome_preferencia)}`
                    : 'Preferência não informada'}
                </span>
                {paciente.situacao === undefined ? null : (
                  <MarcaEstado
                    tom={paciente.situacao === null ? 'contorno' : 'padrao'}
                    className="text-meta font-semibold"
                    data-situacao={paciente.situacao ?? 'completar'}
                  >
                    {paciente.situacao === null
                      ? 'Situação a completar'
                      : `Situação: ${rotulosSituacao[paciente.situacao]}`}
                  </MarcaEstado>
                )}
                {paciente.sinal ? <SinalCarteira sinal={paciente.sinal} /> : null}
                <span className="sr-only">Abrir ficha</span>
              </span>
              <ChevronRight
                aria-hidden="true"
                size={16}
                className="mt-sistema-1 shrink-0 text-sistema-acao"
              />
            </button>
          ),
        },
      ]}
    />
  );
}
