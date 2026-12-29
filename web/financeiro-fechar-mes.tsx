import { ChevronDown, ChevronUp } from 'lucide-react';
import { type ReactNode, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { NotaFiscal } from '../packages/contracts/src/financeiro-notas-fiscais.ts';
import { Botao } from './componentes/ui/botao.js';
import { DicaContextual } from './componentes/ui/dica-contextual.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { MarcaEstado, type TomMarcaEstado } from './componentes/ui/marca-estado.js';
import { SelecaoSimples } from './componentes/ui/selecao-simples.js';
import {
  type ApuracaoDoProfissional,
  type DadosFechamento,
  type DespesaDoMes,
  type Fonte,
  type IdPasso,
  PASSOS,
  type Situacao,
  competenciaAnterior,
  despesasDoMes,
  emLotes,
  falta,
  periodoDaCompetencia,
  resumirApuracao,
  situacoes,
} from './fechar-mes.js';
import {
  Apuracao,
  CLASSES_CARTAO,
  CLASSES_LINHA_META,
  CLASSES_TITULO_CARTAO,
  type Contexto,
  Despesas,
  Linha,
  Recado,
  diaLegivel,
  formatarCentavos,
  opcoesCasos,
  opcoesProfissionais,
  useCiclo,
} from './financeiro.js';
import { retomadaFinanceiro } from './retomada-administracao.js';
import {
  PainelFamilias,
  PainelMensal,
  Totais,
  competenciaDe,
  competenciasRecentes,
  mesLegivel,
} from './financeiro-receita.js';
import type {
  ServicoFinanceiro,
  ServicoNotasFiscais,
  ServicoReceita,
} from './servico-financeiro-http.js';

const PainelNotasFiscais = lazy(() => import('./financeiro-notas-fiscais.js'));

/** Leituras de despesas e de apuração em voo ao mesmo tempo (design D1). */
const PARALELO = 3;

const TONS: Record<Situacao['tipo'], TomMarcaEstado> = {
  carregando: 'suave',
  erro: 'contorno',
  pronto: 'padrao',
  conferido: 'padrao',
  falta: 'contorno',
  conferir: 'contorno',
};

function rotuloSituacao(situacao: Situacao): string {
  switch (situacao.tipo) {
    case 'carregando':
      return 'Carregando…';
    case 'erro':
      return 'Não carregou';
    case 'pronto':
      return `Pronto · ${situacao.texto}`;
    case 'conferido':
      return `Conferido · ${situacao.texto}`;
    case 'conferir':
      return `Para conferir · ${situacao.texto}`;
    default:
      return situacao.texto;
  }
}

/** Passos que só pedem conferência: abri-los conta como conferido (design D3). */
const DE_CONFERENCIA: ReadonlySet<IdPasso> = new Set(['despesas', 'notas']);
const FONTES: Record<IdPasso, readonly (keyof DadosFechamento)[]> = {
  cobrancas: ['extrato'],
  recebimentos: ['extrato'],
  turnos: ['extrato'],
  despesas: ['despesas'],
  apuracao: ['apuracao'],
  notas: ['notas'],
  resumo: [],
};

function ehPasso(valor: string | undefined): valor is IdPasso {
  return PASSOS.some((passo) => passo.id === valor);
}

/** FR-126 · Roteiro "Fechar o mês". Escolhe a competência (sugere o mês anterior) e segue sete
 *  passos em ordem, cada um com estado visível. Tudo é lido pelas rotas existentes, que
 *  conferem sessão e audiência financeira no servidor; os painéis de lançamento são os mesmos
 *  das abas. "Fechar" não trava nada: o roteiro confere o mês. */
export default function PainelFecharMes({
  servico,
  receita,
  notas,
  contexto,
  gravando,
  aoGravar,
}: {
  servico: ServicoFinanceiro;
  receita: ServicoReceita;
  notas: ServicoNotasFiscais;
  contexto: Contexto;
  gravando: boolean;
  aoGravar: (gravando: boolean) => void;
}) {
  // A retomada é lida ao montar (não do retrato de quando a área abriu): voltar de outra aba
  // repõe mês, passo e passos já conferidos (design D5).
  const retomado = (
    servico.identidade ? retomadaFinanceiro.ler(servico.identidade) : contexto.retomado
  )?.fecharMes;
  const atual = competenciaDe(new Date());
  const meses = competenciasRecentes(atual);
  const [competencia, definirCompetencia] = useState(() =>
    retomado && meses.includes(retomado.competencia)
      ? retomado.competencia
      : competenciaAnterior(new Date()),
  );
  const [passo, definirPasso] = useState<IdPasso | null>(() =>
    ehPasso(retomado?.passo) ? retomado.passo : 'cobrancas',
  );
  const [vistos, definirVistos] = useState<ReadonlySet<IdPasso>>(
    () => new Set((retomado?.vistos ?? []).filter(ehPasso)),
  );
  const lembrar = useRef(contexto.lembrar);
  lembrar.current = contexto.lembrar;
  useEffect(() => {
    lembrar.current?.({ fecharMes: { competencia, passo: passo ?? '', vistos: [...vistos] } });
  }, [competencia, passo, vistos]);

  const extrato = useCiclo<Awaited<ReturnType<ServicoReceita['consultarExtrato']>>>();
  const despesas = useCiclo<DespesaDoMes[]>();
  const apuracao = useCiclo<ApuracaoDoProfissional[]>();
  const lista = useCiclo<NotaFiscal[]>();
  const catalogo = contexto.catalogo;
  const catalogoPronto = catalogo?.ciclo.fase === 'ok';

  // Geração por fonte: lote de um mês antigo (ou de um painel desmontado) para de pedir.
  const geracoes = useRef<Record<keyof DadosFechamento, number>>({
    extrato: 0,
    despesas: 0,
    apuracao: 0,
    notas: 0,
  });
  useEffect(
    () => () => {
      for (const fonte of Object.keys(geracoes.current) as (keyof DadosFechamento)[])
        geracoes.current[fonte] += 1;
    },
    [],
  );
  // Mês de cada leitura pedida: dado de outro mês nunca aparece como deste.
  const pedidoPara = useRef<Partial<Record<keyof DadosFechamento, string>>>({});
  const carregar = (fonte: keyof DadosFechamento) => {
    const periodo = periodoDaCompetencia(competencia);
    const vez = ++geracoes.current[fonte];
    const vigente = () => geracoes.current[fonte] === vez;
    pedidoPara.current[fonte] = competencia;
    switch (fonte) {
      case 'extrato':
        return extrato.executar(() => receita.consultarExtrato(competencia));
      case 'notas':
        return lista.executar(() => notas.listar({ competencia }));
      case 'despesas':
        return despesas.executar(async () =>
          (
            await emLotes(
              opcoesCasos(catalogo),
              PARALELO,
              async ({ valor }) =>
                despesasDoMes(valor, await servico.listarDespesas(valor), competencia),
              vigente,
            )
          ).flat(),
        );
      case 'apuracao':
        return apuracao.executar(async () =>
          (
            await emLotes(
              opcoesProfissionais(catalogo),
              PARALELO,
              async ({ valor }) =>
                resumirApuracao(
                  await servico.consultarApuracao({
                    profissional_usuario_id: valor,
                    periodo_inicio: periodo.inicio,
                    periodo_fim: periodo.fim,
                  }),
                ),
              vigente,
            )
          ).filter((item) => item.turnos > 0),
        );
    }
  };
  const carregarRef = useRef(carregar);
  carregarRef.current = carregar;
  // biome-ignore lint/correctness/useExhaustiveDependencies: o mês escolhido dispara a leitura.
  useEffect(() => {
    void carregarRef.current('extrato');
    void carregarRef.current('notas');
  }, [competencia]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: despesas e apuração precisam dos nomes.
  useEffect(() => {
    if (!catalogoPronto) return;
    void carregarRef.current('despesas');
    void carregarRef.current('apuracao');
  }, [competencia, catalogoPronto]);

  // Ao terminar um lançamento, o passo aberto relê o que mudou (estado volta a refletir o banco).
  const passoRef = useRef(passo);
  passoRef.current = passo;
  const gravavaRef = useRef(gravando);
  useEffect(() => {
    if (gravavaRef.current && !gravando && passoRef.current)
      for (const fonte of FONTES[passoRef.current]) void carregarRef.current(fonte);
    gravavaRef.current = gravando;
  }, [gravando]);

  // Despesas e apuração dependem do catálogo: sem os nomes, a fonte segue o estado dele.
  const comCatalogo = <T,>(fonte: Fonte<T>): Fonte<T> =>
    catalogo?.ciclo.fase === 'erro'
      ? { fase: 'erro', codigo: catalogo.ciclo.codigo }
      : catalogoPronto
        ? fonte
        : { fase: 'carregando' };
  // Recarga depois de um lançamento mantém o último dado do mesmo mês na tela: o painel da
  // família aberto não some (nem o aviso de gravação) enquanto o estado é relido.
  const recentes = useRef(
    new Map<keyof DadosFechamento, { competencia: string; dados: unknown }>(),
  );
  const recente = <T,>(nome: keyof DadosFechamento, fonte: Fonte<T>): Fonte<T> => {
    if (fonte.fase === 'ok') {
      if (pedidoPara.current[nome] !== competencia) return { fase: 'carregando' };
      recentes.current.set(nome, { competencia, dados: fonte.dados });
      return fonte;
    }
    const anterior = recentes.current.get(nome);
    if (fonte.fase !== 'erro' && anterior?.competencia === competencia)
      return { fase: 'ok', dados: anterior.dados as T };
    return fonte;
  };
  const dados: DadosFechamento = {
    extrato: recente('extrato', extrato.estado),
    despesas: comCatalogo(recente('despesas', despesas.estado)),
    apuracao: comCatalogo(recente('apuracao', apuracao.estado)),
    notas: recente('notas', lista.estado),
  };
  const estados = situacoes(dados, vistos, formatarCentavos);
  const tentarDeNovo = (fonte: keyof DadosFechamento) => {
    if ((fonte === 'despesas' || fonte === 'apuracao') && catalogo?.ciclo.fase === 'erro')
      catalogo.tentarDeNovo();
    else void carregar(fonte);
  };

  const cabecalhos = useRef(new Map<IdPasso, HTMLButtonElement>());
  const focarAoTrocar = useRef(false);
  useEffect(() => {
    if (!focarAoTrocar.current || !passo) return;
    focarAoTrocar.current = false;
    cabecalhos.current.get(passo)?.focus();
  }, [passo]);
  const abrir = (id: IdPasso | null, focar = false) => {
    if (gravando) return;
    focarAoTrocar.current = focar;
    definirPasso(id);
    if (id && DE_CONFERENCIA.has(id))
      definirVistos((atuais) => (atuais.has(id) ? atuais : new Set([...atuais, id])));
  };
  const trocarMes = (valor: string) => {
    if (gravando || valor === competencia) return;
    definirVistos(new Set());
    definirCompetencia(valor);
  };
  const nomeMes = mesLegivel(competencia);
  const etapas = PASSOS.filter((item) => item.id !== 'resumo');
  const concluidas = etapas.filter(({ id }) => ['pronto', 'conferido'].includes(estados[id].tipo));
  const destino =
    etapas.find(({ id }) => estados[id].tipo === 'erro') ??
    etapas.find(({ id }) => estados[id].tipo === 'falta') ??
    etapas.find(({ id }) => estados[id].tipo === 'conferir') ??
    (estados.resumo.tipo === 'pronto' ? PASSOS.find(({ id }) => id === 'resumo') : undefined);

  return (
    <section className={CLASSES_CARTAO} aria-labelledby="fechar-mes-titulo">
      <div className="grid min-w-0 gap-sistema-2">
        <div className="flex items-center">
          <h3 id="fechar-mes-titulo" className={CLASSES_TITULO_CARTAO}>
            Fechar o mês
          </h3>
          <DicaContextual dica="fecharMes" rotulo="Fechar o mês" />
        </div>
        <p className={CLASSES_LINHA_META}>
          Abra qualquer passo para revisar o mês. Os lançamentos continuam disponíveis após a
          conferência.
        </p>
      </div>
      <div className="max-w-sm min-w-0">
        <SelecaoSimples
          id="fechar-mes-competencia"
          rotulo="Mês a fechar"
          value={competencia}
          disabled={gravando}
          dica={`ex.: ${mesLegivel(competenciaAnterior(new Date()))}, o mês que acabou`}
          classeEnvelope="mb-0 min-w-0"
          onChange={(evento) => trocarMes(evento.currentTarget.value)}
        >
          {meses.map((mes) => (
            <option key={mes} value={mes}>
              {mesLegivel(mes)}
            </option>
          ))}
        </SelecaoSimples>
      </div>
      <div className="financeiro-progresso">
        <div>
          <strong>
            {concluidas.length} de {etapas.length} etapas conferidas
          </strong>
          <progress aria-label="Etapas conferidas" value={concluidas.length} max={etapas.length} />
        </div>
        {destino && destino.id !== passo ? (
          <Botao
            peso="secundario"
            className="m-0"
            disabled={gravando}
            aoAtivar={() => abrir(destino.id, true)}
          >
            {destino.id === 'resumo'
              ? 'Ver resumo do mês'
              : `Ir ao passo ${PASSOS.indexOf(destino) + 1} · ${destino.titulo}`}
          </Botao>
        ) : null}
      </div>
      <ol
        className="m-0 grid min-w-0 list-none gap-sistema-3 p-0"
        aria-label="Passos do fechamento"
      >
        {PASSOS.map((item, indice) => {
          const ativo = passo === item.id;
          const situacao = estados[item.id];
          const idConteudo = `fechar-mes-passo-${item.id}`;
          const anterior = PASSOS[indice - 1];
          const proximo = PASSOS[indice + 1];
          return (
            <li
              key={item.id}
              data-passo={item.id}
              data-situacao={situacao.tipo}
              className={`grid min-w-0 gap-sistema-3 rounded-campo border p-sistema-3 ${ativo ? 'border-sistema-acao bg-superficie' : 'border-borda bg-superficie-2'}`}
            >
              <h4 className="m-0">
                <button
                  type="button"
                  ref={(no) => {
                    if (no) cabecalhos.current.set(item.id, no);
                    else cabecalhos.current.delete(item.id);
                  }}
                  aria-expanded={ativo}
                  aria-controls={ativo ? idConteudo : undefined}
                  disabled={gravando && !ativo}
                  onClick={() => abrir(ativo ? null : item.id)}
                  className="flex w-full min-w-0 cursor-pointer items-center gap-sistema-2 rounded-campo border-0 bg-transparent p-0 text-left font-sans text-item text-sistema-texto disabled:cursor-not-allowed"
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded-pilula bg-francescato-oliva text-meta text-francescato-claro"
                  >
                    {indice + 1}
                  </span>
                  {/* No celular o selo desce para baixo do título, que não quebra palavra a palavra. */}
                  <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-sistema-2 gap-y-sistema-1">
                    <span className="min-w-0">
                      <span className="sr-only">Passo {indice + 1}: </span>
                      {item.titulo}
                    </span>
                    <MarcaEstado tom={TONS[situacao.tipo]}>{rotuloSituacao(situacao)}</MarcaEstado>
                  </span>
                  {ativo ? (
                    <ChevronUp size={18} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={18} aria-hidden="true" />
                  )}
                </button>
              </h4>
              {ativo ? (
                <div id={idConteudo} className="grid min-w-0 gap-sistema-4">
                  <ConteudoPasso
                    id={item.id}
                    competencia={competencia}
                    nomeMes={nomeMes}
                    dados={dados}
                    estados={estados}
                    servico={servico}
                    receita={receita}
                    notas={notas}
                    contexto={contexto}
                    gravando={gravando}
                    aoGravar={aoGravar}
                    tentarDeNovo={tentarDeNovo}
                  />
                  <div className="flex min-w-0 flex-wrap gap-sistema-3">
                    {anterior ? (
                      <Botao
                        peso="discreto"
                        className="m-0"
                        disabled={gravando}
                        aoAtivar={() => abrir(anterior.id, true)}
                      >
                        Voltar ao passo {indice}
                      </Botao>
                    ) : null}
                    {proximo ? (
                      <Botao
                        peso="secundario"
                        className="m-0"
                        disabled={gravando}
                        aoAtivar={() => abrir(proximo.id, true)}
                      >
                        Próximo passo: {proximo.titulo.toLowerCase()}
                      </Botao>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Falhou({ codigo, aoTentar }: { codigo: string; aoTentar: () => void }) {
  return (
    <div className="grid justify-items-start gap-sistema-2">
      <Recado
        texto={
          codigo === 'sem_permissao'
            ? 'Sua conta não tem acesso ao financeiro.'
            : 'Não foi possível carregar este passo. Nenhum total foi mostrado.'
        }
      />
      {codigo === 'sem_permissao' ? null : (
        <Botao peso="secundario" className="m-0" aoAtivar={aoTentar}>
          Tentar de novo
        </Botao>
      )}
    </div>
  );
}

/** Mostra a fonte quando ela voltou; carregando e erro têm o mesmo desenho em todo passo. */
function ComFonte<T>({
  fonte,
  aoTentar,
  children,
}: {
  fonte: DadosFechamento[keyof DadosFechamento];
  aoTentar: () => void;
  children: (dados: T) => ReactNode;
}) {
  if (fonte.fase === 'erro') return <Falhou codigo={fonte.codigo} aoTentar={aoTentar} />;
  if (fonte.fase !== 'ok')
    return (
      <Esqueleto ocupado>
        <Recado texto="Carregando…" />
      </Esqueleto>
    );
  return <>{children(fonte.dados as T)}</>;
}

/** Lista curta do que falta, com a família aberta logo abaixo para resolver ali mesmo. */
function FamiliasPendentes({
  itens,
  vazio,
  acao,
  detalhe,
  competencia,
  receita,
  contexto,
  gravando,
  aoGravar,
}: {
  itens: { paciente_id: string }[];
  vazio: string;
  acao: string;
  detalhe: (paciente: string) => string;
  competencia: string;
  receita: ServicoReceita;
  contexto: Contexto;
  gravando: boolean;
  aoGravar: (gravando: boolean) => void;
}) {
  const [aberta, definirAberta] = useState('');
  const nomes = new Map(opcoesCasos(contexto.catalogo).map((o) => [o.valor, o.rotulo]));
  return (
    <>
      {itens.length === 0 ? (
        <p
          data-financeiro="vazio"
          className="m-0 rounded-campo bg-superficie-2 p-sistema-4 text-corpo text-sistema-texto-secundario"
        >
          {vazio}
        </p>
      ) : (
        <ul className="m-0 grid min-w-0 list-none gap-sistema-3 p-0">
          {itens.map(({ paciente_id }) => {
            const nome = nomes.get(paciente_id) ?? 'Caso sem nome na lista';
            return (
              <Linha key={paciente_id} destaque={nome}>
                <p className={CLASSES_LINHA_META}>{detalhe(paciente_id)}</p>
                <div>
                  <Botao
                    peso={aberta === paciente_id ? 'discreto' : 'secundario'}
                    className="m-0"
                    aria-label={`${acao}: ${nome}`}
                    // Trocar ou fechar a família com gravação em curso perderia a resposta e a
                    // próxima tentativa sairia com outra chave (duplicaria o lançamento).
                    disabled={gravando}
                    aoAtivar={() => definirAberta(aberta === paciente_id ? '' : paciente_id)}
                  >
                    {aberta === paciente_id ? 'Fechar a família' : acao}
                  </Botao>
                </div>
              </Linha>
            );
          })}
        </ul>
      )}
      {aberta ? (
        <PainelFamilias
          key={`${aberta}-${competencia}`}
          receita={receita}
          contexto={{ ...contexto, lembrar: undefined }}
          casoInicial={aberta}
          competenciaInicial={competencia}
          consultarAoAbrir
          aoGravar={aoGravar}
        />
      ) : null}
    </>
  );
}

function ConteudoPasso({
  id,
  competencia,
  nomeMes,
  dados,
  estados,
  servico,
  receita,
  notas,
  contexto,
  gravando,
  aoGravar,
  tentarDeNovo,
}: {
  id: IdPasso;
  competencia: string;
  nomeMes: string;
  dados: DadosFechamento;
  estados: Record<IdPasso, Situacao>;
  servico: ServicoFinanceiro;
  receita: ServicoReceita;
  notas: ServicoNotasFiscais;
  contexto: Contexto;
  gravando: boolean;
  aoGravar: (gravando: boolean) => void;
  tentarDeNovo: (fonte: keyof DadosFechamento) => void;
}) {
  const semRetomada: Contexto = { ...contexto, lembrar: undefined };
  // `Despesas` avisa o nível (gravando ou não) a cada mudança; a tela conta bordas.
  const despesaGravando = useRef(false);
  const aoGravarDespesa = useCallback(
    (ativa: boolean) => {
      if (ativa === despesaGravando.current) return;
      despesaGravando.current = ativa;
      aoGravar(ativa);
    },
    [aoGravar],
  );
  const [familiaDoMes, definirFamiliaDoMes] = useState('');
  const [profissional, definirProfissional] = useState('');
  const nomesCasos = new Map(opcoesCasos(contexto.catalogo).map((o) => [o.valor, o.rotulo]));
  const nomesEquipe = new Map(
    opcoesProfissionais(contexto.catalogo).map((o) => [o.valor, o.rotulo]),
  );
  const periodo = periodoDaCompetencia(competencia);

  switch (id) {
    case 'cobrancas':
      return (
        <>
          <p className={CLASSES_LINHA_META}>
            Confira se cada família com contrato tem a mensalidade de {nomeMes} lançada. Os avulsos
            dos turnos ficam no passo 3.
          </p>
          <PainelMensal
            key={competencia}
            receita={receita}
            contexto={semRetomada}
            competenciaInicial={competencia}
            mesFixo
            aoGravar={aoGravar}
            abrirFamilia={(caso) => {
              if (!gravando) definirFamiliaDoMes(caso);
            }}
          />
          {familiaDoMes ? (
            <PainelFamilias
              key={`${familiaDoMes}-${competencia}`}
              receita={receita}
              contexto={semRetomada}
              casoInicial={familiaDoMes}
              competenciaInicial={competencia}
              consultarAoAbrir
              aoGravar={aoGravar}
            />
          ) : null}
        </>
      );
    case 'recebimentos':
      return (
        <ComFonte<Awaited<ReturnType<ServicoReceita['consultarExtrato']>>>
          fonte={dados.extrato}
          aoTentar={() => tentarDeNovo('extrato')}
        >
          {(extrato) => {
            const pendentes = falta(extrato).aReceber;
            const saldo = new Map(
              pendentes.map((c) => [
                c.paciente_id,
                `Cobrado ${formatarCentavos(c.cobrado_centavos)} · recebido ${formatarCentavos(c.recebido_centavos)} · falta ${formatarCentavos(c.cobrado_centavos - c.recebido_centavos)}`,
              ]),
            );
            return (
              <FamiliasPendentes
                itens={pendentes}
                vazio={`Todas as cobranças de ${nomeMes} estão recebidas.`}
                acao="Registrar recebimento"
                detalhe={(p) => saldo.get(p) ?? ''}
                competencia={competencia}
                receita={receita}
                contexto={contexto}
                gravando={gravando}
                aoGravar={aoGravar}
              />
            );
          }}
        </ComFonte>
      );
    case 'turnos':
      return (
        <ComFonte<Awaited<ReturnType<ServicoReceita['consultarExtrato']>>>
          fonte={dados.extrato}
          aoTentar={() => tentarDeNovo('extrato')}
        >
          {(extrato) => {
            const comTurnos = extrato.casos.filter((c) => c.turnos_sem_cobranca > 0);
            const quantos = new Map(comTurnos.map((c) => [c.paciente_id, c.turnos_sem_cobranca]));
            return (
              <>
                <p className={CLASSES_LINHA_META}>
                  Para cada turno encerrado, lance o avulso ou toque em “Não cobrar”. O turno não
                  cobrado fica no extrato da família como cobrança cancelada, com o motivo.
                </p>
                <FamiliasPendentes
                  itens={comTurnos}
                  vazio={`Nenhum turno de ${nomeMes} com cobrança a decidir.`}
                  acao="Decidir os turnos"
                  detalhe={(p) => {
                    const n = quantos.get(p) ?? 0;
                    return n === 1
                      ? '1 turno encerrado com cobrança a decidir'
                      : `${String(n)} turnos encerrados com cobrança a decidir`;
                  }}
                  competencia={competencia}
                  receita={receita}
                  contexto={contexto}
                  gravando={gravando}
                  aoGravar={aoGravar}
                />
              </>
            );
          }}
        </ComFonte>
      );
    case 'despesas':
      return (
        <>
          <ComFonte<DespesaDoMes[]>
            fonte={dados.despesas}
            aoTentar={() => tentarDeNovo('despesas')}
          >
            {(lista) =>
              lista.length === 0 ? (
                <p
                  data-financeiro="vazio"
                  className="m-0 rounded-campo bg-superficie-2 p-sistema-4 text-corpo text-sistema-texto-secundario"
                >
                  Nenhuma despesa com data em {nomeMes}.
                </p>
              ) : (
                <ul className="m-0 grid min-w-0 list-none gap-sistema-3 p-0">
                  {lista.map((d) => (
                    <Linha
                      key={d.despesa_id}
                      destaque={formatarCentavos(d.valor_centavos)}
                      marca={<span className={CLASSES_LINHA_META}>{diaLegivel(d.data)}</span>}
                    >
                      <p className="m-0 text-corpo text-sistema-texto">{d.descricao}</p>
                      <p className={CLASSES_LINHA_META}>
                        {nomesCasos.get(d.paciente_id) ?? 'Caso sem nome na lista'}
                      </p>
                    </Linha>
                  ))}
                </ul>
              )
            }
          </ComFonte>
          <details className="min-w-0">
            <summary className="cursor-pointer text-controle text-sistema-acao">
              Lançar ou corrigir uma despesa
            </summary>
            <div className="mt-sistema-3 grid min-w-0 gap-sistema-4">
              <Despesas servico={servico} contexto={semRetomada} aoGravar={aoGravarDespesa} />
            </div>
          </details>
        </>
      );
    case 'apuracao':
      return (
        <>
          <p className={CLASSES_LINHA_META}>
            Período já preenchido: {diaLegivel(periodo.inicio)} a {diaLegivel(periodo.fim)}.
          </p>
          <ComFonte<ApuracaoDoProfissional[]>
            fonte={dados.apuracao}
            aoTentar={() => tentarDeNovo('apuracao')}
          >
            {(lista) =>
              lista.length === 0 ? (
                <p
                  data-financeiro="vazio"
                  className="m-0 rounded-campo bg-superficie-2 p-sistema-4 text-corpo text-sistema-texto-secundario"
                >
                  Nenhum turno de profissional em {nomeMes}.
                </p>
              ) : (
                <ul className="m-0 grid min-w-0 list-none gap-sistema-3 p-0">
                  {lista.map((p) => {
                    const nome = nomesEquipe.get(p.profissional_usuario_id) ?? 'Profissional';
                    const aberto = profissional === p.profissional_usuario_id;
                    return (
                      <Linha
                        key={p.profissional_usuario_id}
                        destaque={nome}
                        marca={
                          <MarcaEstado tom={p.pendentes ? 'contorno' : 'padrao'}>
                            {p.pendentes
                              ? `${String(p.pendentes)} pendente${p.pendentes === 1 ? '' : 's'}`
                              : 'Sem pendência'}
                          </MarcaEstado>
                        }
                      >
                        <p className={CLASSES_LINHA_META}>
                          {p.turnos === 1 ? '1 turno' : `${String(p.turnos)} turnos`} ·{' '}
                          {formatarCentavos(p.total_centavos)} apurado
                        </p>
                        <div>
                          <Botao
                            peso={aberto ? 'discreto' : 'secundario'}
                            className="m-0"
                            aria-label={`${aberto ? 'Fechar os turnos' : 'Ver os turnos'}: ${nome}`}
                            aoAtivar={() =>
                              definirProfissional(aberto ? '' : p.profissional_usuario_id)
                            }
                          >
                            {aberto ? 'Fechar os turnos' : 'Ver os turnos'}
                          </Botao>
                        </div>
                      </Linha>
                    );
                  })}
                </ul>
              )
            }
          </ComFonte>
          {profissional ? (
            <Apuracao
              key={`${profissional}-${competencia}`}
              servico={servico}
              contexto={semRetomada}
              inicial={{ profissional, inicio: periodo.inicio, fim: periodo.fim }}
            />
          ) : null}
        </>
      );
    case 'notas':
      return (
        <>
          <ComFonte<NotaFiscal[]> fonte={dados.notas} aoTentar={() => tentarDeNovo('notas')}>
            {(lista) => {
              const conta = (tipo: NotaFiscal['tipo']) =>
                lista.slice(0, 50).filter((n) => n.tipo === tipo).length;
              return (
                <p className={CLASSES_LINHA_META}>
                  Em {nomeMes}: {conta('nf_familia')} emitida(s) às famílias,{' '}
                  {conta('nf_profissional')} recebida(s) de profissionais e{' '}
                  {conta('recibo_profissional')} recibo(s).
                  {lista.length > 50 ? ' Há mais registros nas páginas seguintes.' : ''}
                </p>
              );
            }}
          </ComFonte>
          <Suspense fallback={<Esqueleto ocupado>{null}</Esqueleto>}>
            <PainelNotasFiscais
              key={competencia}
              notas={notas}
              receita={receita}
              consultarApuracao={servico.consultarApuracao}
              catalogo={contexto.catalogo}
              competenciaInicial={competencia}
              aoGravar={aoGravar}
            />
          </Suspense>
        </>
      );
    case 'resumo':
      return (
        <Resumo dados={dados} estados={estados} nomeMes={nomeMes} tentarDeNovo={tentarDeNovo} />
      );
  }
}

function Resumo({
  dados,
  estados,
  nomeMes,
  tentarDeNovo,
}: {
  dados: DadosFechamento;
  estados: Record<IdPasso, Situacao>;
  nomeMes: string;
  tentarDeNovo: (fonte: keyof DadosFechamento) => void;
}) {
  const { extrato, despesas, apuracao } = dados;
  const falha = (['extrato', 'despesas', 'apuracao'] as const).find(
    (fonte) => dados[fonte].fase === 'erro',
  );
  if (falha) {
    const fonte = dados[falha];
    return (
      <Falhou
        codigo={fonte.fase === 'erro' ? fonte.codigo : ''}
        aoTentar={() => tentarDeNovo(falha)}
      />
    );
  }
  if (extrato.fase !== 'ok' || despesas.fase !== 'ok' || apuracao.fase !== 'ok')
    return (
      <Esqueleto ocupado>
        <Recado texto="Carregando o resumo…" />
      </Esqueleto>
    );
  const cobrado = extrato.dados.casos.reduce((t, c) => t + c.cobrado_centavos, 0);
  const recebido = extrato.dados.casos.reduce((t, c) => t + c.recebido_centavos, 0);
  const aPagar = apuracao.dados.reduce((t, p) => t + p.total_centavos, 0);
  const gastos = despesas.dados.reduce((t, d) => t + d.valor_centavos, 0);
  const abertos = PASSOS.filter(
    (p) => p.id !== 'resumo' && ['falta', 'conferir', 'erro'].includes(estados[p.id].tipo),
  );
  return (
    <>
      <Totais
        itens={[
          { rotulo: 'Cobrado', valor: formatarCentavos(cobrado) },
          { rotulo: 'Recebido', valor: formatarCentavos(recebido) },
          {
            rotulo: 'Saldo do mês',
            dica: 'saldoMes',
            valor: formatarCentavos(cobrado - recebido),
            destaque: true,
          },
          { rotulo: 'A pagar aos profissionais', valor: formatarCentavos(aPagar) },
        ]}
      />
      <p className={CLASSES_LINHA_META}>
        Despesas com data em {nomeMes}: {formatarCentavos(gastos)}. O valor a pagar é o total
        apurado dos turnos; turnos pendentes ainda não entram nele.
      </p>
      {abertos.length ? (
        <div className="grid gap-sistema-2">
          <p className="m-0 text-controle text-sistema-texto">Ainda falta:</p>
          <ul className="m-0 grid gap-sistema-1 pl-sistema-5">
            {abertos.map((p) => {
              const situacao = estados[p.id];
              return (
                <li key={p.id} className="text-corpo text-sistema-texto">
                  {p.titulo}
                  {'texto' in situacao ? ` — ${situacao.texto}` : ''}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <Recado texto={`Tudo conferido em ${nomeMes}.`} />
      )}
    </>
  );
}
