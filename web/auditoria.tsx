/* Consulta da trilha de auditoria (FR-039). Os registros identificam autor,
 * instante, operação e objeto. O motivo cifrado e o request_id de cada registro ficam no banco. */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { leituraPorSessao } from './consultas.js';
import type { EventoAuditoria } from '../packages/contracts/src/auditoria.js';
import { FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { Campo } from './componentes/ui/campo.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { type ColunaTabela, ListaRotulada, Tabela } from './componentes/ui/tabela.js';
import type { FiltrosAuditoria, ServicoAuditoria } from './servico-auditoria-http.js';
import { MolduraTela } from './telas/moldura-tela.js';

const formatadorInstante = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'America/Sao_Paulo',
});

function instanteLegivel(iso: string): string {
  const instante = new Date(iso);
  return Number.isNaN(instante.getTime()) ? iso : formatadorInstante.format(instante);
}

const RESULTADOS = {
  permitido: 'Permitido',
  negado: 'Negado',
  falhou: 'Falhou',
} as const;

/** Converte `api.listar_concessoes_equipe` em "Listar concessões da equipe".
 * A trilha guarda o nome técnico da operação porque é ele que identifica o caminho de código;
 * a tela mostra o nome técnico junto do legível para que a pessoa consiga procurar por ele. */
function acaoLegivel(acao: string): string {
  const semPrefixo = acao.replace(/^api\./, '').replace(/_/g, ' ');
  return semPrefixo.charAt(0).toUpperCase() + semPrefixo.slice(1);
}

function autorDoEvento(
  evento: EventoAuditoria,
  nomeDoUsuario?: (usuarioId: string) => string | undefined,
): string {
  if (evento.ator_usuario_id)
    return (
      nomeDoUsuario?.(evento.ator_usuario_id) ?? `Usuário ${evento.ator_usuario_id.slice(0, 8)}`
    );
  if (evento.ator_auth_id) return `Acesso não vinculado ${evento.ator_auth_id.slice(0, 8)}`;
  return evento.operador_restrito ?? 'Origem não identificada';
}

type Caso = { readonly id: string; readonly nome: string };

type Opcoes = {
  nomeDoUsuario?: (usuarioId: string) => string | undefined;
  /** Casos que esta pessoa já pode ver por outro caminho autorizado. Serve só para o filtro
   * ter nomes em vez de identificadores; a autorização continua no banco. Sem a lista, o
   * filtro por caso não aparece — não oferecemos um campo de uuid cru. */
  listarCasos?: () => Promise<readonly Caso[]>;
};

/** Lê um campo de data local e devolve o começo (`00:00:00`) ou o fim (`23:59:59.999`) do
 *  dia em ISO. A trilha guarda instante com fuso; sem isto um evento das 14h sumiria de um
 *  filtro do próprio dia. */
function limiteDoDia(data: string, fim: boolean): string {
  return new Date(`${data}T${fim ? '23:59:59.999' : '00:00:00'}`).toISOString();
}

type FiltrosTela = { caso: string; acao: string; resultado: string; de: string; ate: string };

const FILTROS_VAZIOS: FiltrosTela = { caso: '', acao: '', resultado: '', de: '', ate: '' };

/** Filtros retomáveis (redesign 3.4): sair da Auditoria e voltar na mesma sessão reabre os
 *  filtros aplicados e a página em que a pessoa estava. Só os critérios ficam em memória,
 *  por identidade e sessão, nunca registros; trocar de conta ou recarregar começa vazio. */
const retomada = new Map<
  string,
  { filtros: FiltrosTela; cursor: string | undefined; anteriores: (string | undefined)[] }
>();

/** Para testes e troca de conta: esquece os filtros retomáveis. */
export function esquecerFiltrosAuditoria(): void {
  retomada.clear();
}

function chaveRetomada(identidade: { usuario_id: string; session_id: string }): string {
  return `${identidade.usuario_id}:${identidade.session_id}`;
}

/** Política da fatia 9b para a Auditoria: NADA é guardado. O registro de acessos é dado
 *  sensível e sempre lido na hora; o cache de leituras serve só para que pedidos iguais
 *  simultâneos (duplo clique em Aplicar) virem um GET, com `gcTime: 0` — a entrada some
 *  quando a consulta termina. A resposta que chega depois de outra consulta mais nova é
 *  descartada pela geração; a de outra identidade, pela chave e pelo serviço HTTP. */
export function TelaAuditoria({
  servico,
  opcoes,
}: {
  servico: ServicoAuditoria & { identidade: { usuario_id: string; session_id: string } };
  opcoes: Opcoes;
}) {
  const idFiltros = useId();
  const [itens, definirItens] = useState<readonly EventoAuditoria[]>([]);
  const [status, definirStatus] = useState('Carregando registros…');
  const [ocupada, definirOcupada] = useState(true);
  const [proximoCursor, definirProximoCursor] = useState<string | null>(null);
  const [temAnteriores, definirTemAnteriores] = useState(false);
  const [casos, definirCasos] = useState<readonly Caso[]>([]);

  const [retomar] = useState(() => {
    // Só a identidade vigente: outra conta na mesma aba não herda filtros.
    for (const chave of retomada.keys())
      if (chave !== chaveRetomada(servico.identidade)) retomada.delete(chave);
    return retomada.get(chaveRetomada(servico.identidade));
  });
  const inicial = retomar?.filtros ?? FILTROS_VAZIOS;
  const [caso, definirCaso] = useState(inicial.caso);
  const [acao, definirAcao] = useState(inicial.acao);
  const [resultado, definirResultado] = useState(inicial.resultado);
  const [de, definirDe] = useState(inicial.de);
  const [ate, definirAte] = useState(inicial.ate);
  const [falhou, definirFalhou] = useState(false);
  const aplicadosRef = useRef<FiltrosTela>(inicial);

  const ativaRef = useRef(true);
  useEffect(
    () => () => {
      ativaRef.current = false;
    },
    [],
  );

  const cursorRef = useRef<string | undefined>(retomar?.cursor);
  const anterioresRef = useRef<(string | undefined)[]>([...(retomar?.anteriores ?? [])]);
  const proximoCursorRef = useRef<string | null>(null);

  const geracaoRef = useRef(0);
  const carregar = useCallback(
    async (cursor: string | undefined, filtros: Omit<FiltrosAuditoria, 'limite' | 'cursor'>) => {
      const geracao = ++geracaoRef.current;
      const vigente = () => ativaRef.current && geracao === geracaoRef.current;
      // Lembra o pedido (critérios e página) já ao pedir: sair antes da resposta também
      // retoma no mesmo ponto.
      retomada.set(chaveRetomada(servico.identidade), {
        filtros: aplicadosRef.current,
        cursor,
        anteriores: [...anterioresRef.current],
      });
      definirOcupada(true);
      definirFalhou(false);
      definirStatus('Carregando registros…');
      try {
        const entrada: FiltrosAuditoria = { limite: 25, cursor, ...filtros };
        const pagina = await leituraPorSessao(
          servico.identidade,
          ['auditoria', JSON.stringify(entrada)],
          () => servico.consultar(entrada),
          0,
        ).consultar();
        if (!vigente()) return;
        definirItens(pagina.itens);
        cursorRef.current = cursor;
        proximoCursorRef.current = pagina.proximo_cursor;
        definirProximoCursor(pagina.proximo_cursor);
        // Com filtro por caso, o resultado é incompleto por construção: registros feitos antes
        // de o sistema passar a guardar o caso não têm como ser encontrados por aqui. Dizer
        // isso é obrigação — quem investiga precisa saber que a lista não é a trilha inteira.
        const ressalvaCaso = filtros.paciente_id
          ? ' Registros anteriores a esta função não guardavam o caso e não aparecem neste filtro.'
          : '';
        definirStatus(
          pagina.itens.length === 0
            ? `Nenhum registro para estes filtros.${ressalvaCaso}`
            : `${pagina.itens.length} ${pagina.itens.length === 1 ? 'registro' : 'registros'} nesta página.${ressalvaCaso}`,
        );
      } catch (erro) {
        if (!vigente()) return;
        definirItens([]);
        definirFalhou(true);
        proximoCursorRef.current = null;
        definirProximoCursor(null);
        const codigo = erro instanceof FalhaApi ? erro.codigo : null;
        definirStatus(
          codigo === 'sem_permissao'
            ? 'Sua conta não pode consultar o registro de acessos.'
            : 'Não foi possível carregar o registro. Tente de novo.',
        );
      } finally {
        if (vigente()) definirOcupada(false);
      }
    },
    [servico],
  );

  const filtrosDe = useCallback(
    (tela: FiltrosTela): Omit<FiltrosAuditoria, 'limite' | 'cursor'> => {
      const entrada: Omit<FiltrosAuditoria, 'limite' | 'cursor'> = {};
      if (tela.caso) entrada.paciente_id = tela.caso;
      if (tela.acao.trim()) entrada.acao = tela.acao.trim();
      if (tela.resultado) entrada.resultado = tela.resultado as FiltrosAuditoria['resultado'];
      if (tela.de) entrada.instante_de = limiteDoDia(tela.de, false);
      if (tela.ate) entrada.instante_ate = limiteDoDia(tela.ate, true);
      return entrada;
    },
    [],
  );
  const filtrosAtuais = useCallback(
    () => filtrosDe({ caso, acao, resultado, de, ate }),
    [filtrosDe, caso, acao, resultado, de, ate],
  );
  /** Páginas seguintes e anteriores usam os filtros APLICADOS, não o que está digitado. */
  const filtrosAplicados = useCallback(() => filtrosDe(aplicadosRef.current), [filtrosDe]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: é a montagem da tela, e só ela — retoma os filtros aplicados nesta sessão, ou começa vazia.
  useEffect(() => {
    definirTemAnteriores(anterioresRef.current.length > 0);
    void carregar(cursorRef.current, filtrosAplicados());
  }, []);

  /* A Carteira só é lida quando o filtro de caso é usado (SC-VIS-026-D) ou quando há um caso
     retomado a nomear. A leitura passa por `lerGuardado` em `main.ts`: pedidos iguais viram
     um GET da mesma primeira página. */
  const casosPedidosRef = useRef(false);
  const pedirCasos = useCallback(() => {
    if (!opcoes.listarCasos || casosPedidosRef.current) return;
    casosPedidosRef.current = true;
    opcoes
      .listarCasos()
      .then((lista) => {
        if (ativaRef.current) definirCasos(lista);
      })
      .catch(() => {
        // Sem a lista, o filtro fica só com "Todos"; uma nova interação tenta de novo.
        casosPedidosRef.current = false;
      });
  }, [opcoes]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: só na montagem, para dar nome a um caso retomado.
  useEffect(() => {
    if (inicial.caso) pedirCasos();
  }, []);

  function aplicarFiltros() {
    aplicadosRef.current = { caso, acao, resultado, de, ate };
    anterioresRef.current = [];
    definirTemAnteriores(false);
    void carregar(undefined, filtrosAtuais());
  }

  function limparFiltros() {
    definirCaso('');
    definirAcao('');
    definirResultado('');
    definirDe('');
    definirAte('');
    aplicadosRef.current = FILTROS_VAZIOS;
    anterioresRef.current = [];
    definirTemAnteriores(false);
    void carregar(undefined, {});
  }

  function avancarPagina() {
    const proximo = proximoCursorRef.current;
    if (!proximo) return;
    anterioresRef.current.push(cursorRef.current);
    definirTemAnteriores(true);
    void carregar(proximo, filtrosAplicados());
  }

  function voltarPagina() {
    if (anterioresRef.current.length === 0) return;
    const anterior = anterioresRef.current.pop();
    definirTemAnteriores(anterioresRef.current.length > 0);
    void carregar(anterior, filtrosAplicados());
  }

  const colunas: readonly ColunaTabela<EventoAuditoria>[] = useMemo(
    () => [
      {
        titulo: 'Quando',
        largura: 'w-1/5',
        celula: (item) => <time dateTime={item.instante}>{instanteLegivel(item.instante)}</time>,
      },
      {
        titulo: 'Quem',
        largura: 'w-[21%]',
        celula: (item) => autorDoEvento(item, opcoes.nomeDoUsuario),
      },
      {
        titulo: 'Operação',
        largura: 'w-[23%]',
        celula: (item) => (
          <span className="auditoria-operacao">
            <span>{acaoLegivel(item.acao)}</span>
            {/* Linguagem humana na linha; o nome técnico da operação, que é o valor aceito
                pelo filtro Operação, fica como detalhe. Nenhum identificador inteiro (FR-039). */}
            <code className="auditoria-tecnico">{item.acao}</code>
          </span>
        ),
      },
      {
        titulo: 'Objeto',
        largura: 'w-1/5',
        celula: (item) =>
          item.objeto_id ? `${item.tipo_objeto} ${item.objeto_id.slice(0, 8)}` : item.tipo_objeto,
      },
      {
        titulo: 'Resultado',
        largura: 'w-[16%]',
        celula: (item) => (
          <MarcaEstado
            tom={item.resultado === 'permitido' ? 'padrao' : 'contorno'}
            className="whitespace-nowrap text-meta"
          >
            {RESULTADOS[item.resultado]}
          </MarcaEstado>
        ),
      },
    ],
    [opcoes.nomeDoUsuario],
  );

  return (
    <div data-tela="auditoria" data-largura="ampla" className="auditoria min-w-0">
      <MolduraTela
        titulo="Registro de acessos e alterações"
        explicacao="Cada consulta, alteração e mudança de acesso fica registrada com quem fez, quando e sobre o quê. O registro não guarda o conteúdo em si, e não pode ser apagado nem corrigido depois."
        status={status}
        ocupado={ocupada}
      >
        <section className="grid min-w-0 gap-sistema-3" aria-labelledby={idFiltros}>
          <h3 id={idFiltros} className="m-0 font-serifada text-secao">
            Filtrar registros
          </h3>
          <form
            className="auditoria-filtros @container/filtros m-0 grid min-w-0 max-w-none gap-sistema-4 rounded-superficie border-0 bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5"
            noValidate
            onSubmit={(evento) => {
              evento.preventDefault();
              aplicarFiltros();
            }}
          >
            <div className="grid grid-cols-1 gap-sistema-4 @min-[40rem]/filtros:grid-cols-2 @min-[60rem]/filtros:grid-cols-3">
              {opcoes.listarCasos ? (
                // A lista de casos só é pedida quando o filtro recebe foco ou toque.
                <div
                  className="min-w-0"
                  onFocusCapture={pedirCasos}
                  onPointerDownCapture={pedirCasos}
                >
                  <SelecaoAprimorada
                    id="auditoria-caso"
                    rotulo="Caso"
                    value={caso}
                    onChange={(evento) => definirCaso(evento.currentTarget.value)}
                    classeEnvelope="mb-0"
                  >
                    <option value="">Todos</option>
                    {casos.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.nome}
                      </option>
                    ))}
                  </SelecaoAprimorada>
                </div>
              ) : null}
              <Campo
                id="auditoria-acao"
                rotulo="Operação"
                maxLength={120}
                placeholder="Ex.: api.consultar_auditoria"
                value={acao}
                onChange={(evento) => definirAcao(evento.currentTarget.value)}
                classeEnvelope="mb-0"
              />
              <SelecaoAprimorada
                id="auditoria-resultado"
                rotulo="Resultado"
                value={resultado}
                onChange={(evento) => definirResultado(evento.currentTarget.value)}
                classeEnvelope="mb-0"
              >
                <option value="">Todos</option>
                {Object.entries(RESULTADOS).map(([valor, texto]) => (
                  <option key={valor} value={valor}>
                    {texto}
                  </option>
                ))}
              </SelecaoAprimorada>
              <CampoData
                id="auditoria-de"
                rotulo="A partir de"
                value={de}
                aoAlterar={definirDe}
                classeEnvelope="mb-0"
              />
              <CampoData
                id="auditoria-ate"
                rotulo="Até"
                value={ate}
                aoAlterar={definirAte}
                classeEnvelope="mb-0"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-sistema-2">
              <Botao peso="secundario" tipo="submit" disabled={ocupada}>
                Aplicar filtros
              </Botao>
              <Botao peso="secundario" disabled={ocupada} aoAtivar={limparFiltros}>
                Limpar
              </Botao>
            </div>
          </form>
        </section>

        {falhou ? (
          <div className="flex flex-wrap items-center gap-sistema-3">
            <Botao
              peso="secundario"
              disabled={ocupada}
              aoAtivar={() => void carregar(cursorRef.current, filtrosAplicados())}
            >
              Tentar de novo
            </Botao>
          </div>
        ) : null}
        <section
          aria-label="Resultados da auditoria"
          aria-busy={ocupada}
          className="auditoria-resultados @container/auditoria min-w-0 rounded-superficie border border-borda bg-sistema-superficie px-sistema-4 shadow-cartao empty:hidden lateral:px-sistema-5"
        >
          {itens.length ? (
            <>
              <ListaRotulada
                itens={itens}
                colunas={colunas}
                chave={(item) => item.id}
                rotulo="Registros de auditoria"
                className="@tabela/auditoria:hidden"
              />
              <Tabela
                itens={itens}
                colunas={colunas}
                chave={(item) => item.id}
                rotulo="Registros de auditoria"
                className="hidden @tabela/auditoria:table"
              />
            </>
          ) : null}
        </section>

        <div className="flex flex-wrap justify-end gap-sistema-2">
          <Botao peso="secundario" disabled={ocupada || !temAnteriores} aoAtivar={voltarPagina}>
            Página anterior
          </Botao>
          <Botao peso="secundario" disabled={ocupada || !proximoCursor} aoAtivar={avancarPagina}>
            Próxima página
          </Botao>
        </div>
      </MolduraTela>
    </div>
  );
}
