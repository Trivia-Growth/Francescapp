import { PessoasCaso, type NavegacaoPessoas } from './pessoas-caso.js';
import { rotuloExibicao } from './rotulo-exibicao.js';
/* Equipe com acesso ao caso: concessão, lista de vínculos e revogação (VIS-018).
 *
 * Até 27/11/2026 era um módulo imperativo inteiro dentro deste `.tsx`: DOM criado à mão,
 * treze `if (!ativa)`, botões do kit `web/ui/` e a lista e a revogação hospedadas como
 * ilhas. Agora é um componente só, e lista e revogação são compostas na mesma árvore.
 *
 * **O protocolo foi transportado, não reescrito** — é a jornada de concessão e revogação
 * que ativa o valor. As variáveis da versão imperativa continuam num objeto mutável (`e`),
 * lidas e escritas nos mesmos pontos e na mesma ordem; onde ela escrevia no DOM, esta
 * escreve em `e` e chama `repintar()`, que confirma a árvore de forma síncrona. A
 * conferência da barreira (consultar → confirmar o encerramento de reserva aberta →
 * encerrar → reconhecer resultado pendente, conferindo paciente e identidade → atualizar
 * vínculos → liberar) não mudou de passo nem de mensagem. A autorização segue no servidor.
 *
 * O seletor e o motivo da concessão continuam NÃO controlados — o DOM é dono do valor — e
 * `change`/`input` são ouvidos no próprio nó: as provas disparam os eventos sem `bubbles`,
 * e a liberação do botão precisa valer na linha seguinte. */
import { LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { type ClienteFFCM, mensagemFalha } from './api.js';
import { criarCicloAcesso } from './ciclo-acesso.js';
import { Botao } from './componentes/ui/botao.js';
import { type Coluna, Lista, valor } from './componentes/ui/lista.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { confirmar } from './confirmacao.js';
import './estilos/tema.css';
import './estilos/selecao-profissional.css';
import { PainelRevogacao, type PunhoInterno } from './revogacao-vinculo.js';

/** Um vínculo profissional como a lista o apresenta. `nome` ausente significa que a
 *  identificação não veio na página consultada — e nesse caso o identificador NÃO entra
 *  no lugar dela: expor o `usuario_id` seria vazar identidade que a consulta não trouxe. */
type VinculoExibido = {
  id: string;
  usuarioId: string;
  revogado: boolean;
  versao: number;
};

type EstadoVinculos = {
  itens: readonly VinculoExibido[];
  nomes: ReadonlyMap<string, string>;
  /** Vínculos que esta conta não pode revogar (J4b: quem gere o caso, para o CM). */
  fixos: ReadonlySet<string>;
  consultando: boolean;
};

/** Vitrine mínima: a máquina de estado desta tela mora fora do ciclo de render (em `e`), e
 *  a lista precisa apenas ser avisada quando o que ela mostra muda. */
function criarVitrine(inicial: EstadoVinculos) {
  let estado = inicial;
  const ouvintes = new Set<() => void>();
  return {
    ler: () => estado,
    definir(mudanca: Partial<EstadoVinculos>) {
      estado = { ...estado, ...mudanca };
      for (const ouvinte of ouvintes) ouvinte();
    },
    assinar(ouvinte: () => void) {
      ouvintes.add(ouvinte);
      return () => {
        ouvintes.delete(ouvinte);
      };
    },
  };
}

const NOME_INDISPONIVEL = 'Identificação indisponível nesta página';

/** A lista de profissionais com acesso ao caso: linhas sob um cabeçalho, as mesmas
 *  colunas em todas elas (VIS-016). Era uma pilha de `<li>` com três informações coladas
 *  por ` · `, em que nada alinhava com nada e comparar duas linhas exigia reler as duas.
 *
 *  A falha de uma linha degrada só aquela linha: a barreira é da camada de lista, e foi
 *  escrita por causa de 24/11/2026, quando um registro inválido apagou a equipe inteira. */
function ListaVinculos({
  vitrine,
  aoSelecionar,
  destacarVinculo,
  coordenadorId,
}: {
  coordenadorId?: string | undefined;
  destacarVinculo?: string | undefined;
  vitrine: ReturnType<typeof criarVitrine>;
  aoSelecionar: (vinculo: VinculoExibido, nome: string) => void;
}) {
  const estado = useSyncExternalStore(vitrine.assinar, vitrine.ler);
  const destacar = useRef(destacarVinculo);

  const nomeDe = (vinculo: VinculoExibido) =>
    estado.nomes.get(vinculo.usuarioId.toLowerCase()) ?? NOME_INDISPONIVEL;
  const coordena = (vinculo: VinculoExibido) =>
    !vinculo.revogado &&
    (estado.fixos.has(vinculo.usuarioId.toLowerCase()) ||
      coordenadorId?.toLowerCase() === vinculo.usuarioId.toLowerCase());
  const colunas: ReadonlyArray<Coluna<VinculoExibido>> = [
    // Sem truncamento: numa ação de revogação, quem decide precisa ler o identificador
    // inteiro, não um prefixo cortado por reticência.
    {
      titulo: 'Profissional',
      semTruncamento: true,
      celula: (vinculo) =>
        vinculo.id === destacarVinculo ? (
          <span
            tabIndex={-1}
            ref={(elemento) => {
              if (elemento && destacar.current === vinculo.id) {
                destacar.current = undefined;
                elemento.focus();
              }
            }}
          >
            {nomeDe(vinculo)}
          </span>
        ) : (
          nomeDe(vinculo)
        ),
    },
    {
      titulo: 'Situação do vínculo',
      celula: (vinculo) => (
        <span className="flex flex-wrap items-center gap-sistema-1">
          <MarcaEstado tom={vinculo.revogado ? 'contorno' : 'padrao'}>
            {vinculo.revogado ? 'Revogado' : 'Ativo'}
          </MarcaEstado>
          {coordena(vinculo) ? (
            <strong className="text-meta text-sistema-acao">Coordena o caso</strong>
          ) : null}
        </span>
      ),
    },
    { titulo: 'Versão', celula: (vinculo) => valor(vinculo.versao), secundaria: true },
    {
      // Não é coluna secundária de propósito: revogar acesso é a única ação da lista, e
      // escondê-la no celular tiraria do telefone a capacidade que o desktop tem.
      // Sem truncamento: o botão tem ~220px e era cortado pela célula, sobrando só
      // "Selecionar" em vez de "Selecionar para revogação" — achado C1.
      titulo: 'Alteração',
      semTruncamento: true,
      celula: (vinculo) => {
        if (vinculo.revogado || estado.fixos.has(vinculo.usuarioId.toLowerCase())) return null;
        const nome = estado.nomes.get(vinculo.usuarioId.toLowerCase());
        return (
          <Botao
            peso="discreto"
            marca="selecionar-revogacao"
            disabled={nome === undefined}
            rotuloLeitura={`Selecionar para revogação: ${nomeDe(vinculo)}`}
            aoAtivar={() => {
              if (nome !== undefined) aoSelecionar(vinculo, nome);
            }}
          >
            Selecionar para revogação
          </Botao>
        );
      },
    },
  ];
  const ativos = estado.itens.filter((item) => !item.revogado);
  return (
    <>
      {!estado.consultando && estado.itens.length ? (
        <p className="m-0 text-meta text-sistema-texto-secundario">
          {ativos.length === 1 ? '1 vínculo ativo' : `${ativos.length} vínculos ativos`} na lista
          exibida.
        </p>
      ) : null}
      <Lista
        moldura={false}
        itens={estado.itens}
        colunas={colunas}
        chave={(vinculo) => vinculo.id}
        rotulo="Profissionais com acesso ao caso"
        carregando={estado.consultando}
      />
    </>
  );
}

type Opcao = { valor: string; rotulo: string };

/** Um profissional do catálogo de escolha. `elegivel` diz se pode receber acesso agora; os
 *  demais servem só para identificar vínculos já existentes na lista. */
export type ProfissionalCatalogo = {
  usuarioId: string;
  rotulo: string;
  elegivel: boolean;
  /** Ausente: revogável (a Administradora alcança todos). */
  revogavel?: boolean;
};
export type CatalogoEquipe = (
  cursor?: string,
) => Promise<{ itens: readonly ProfissionalCatalogo[]; proximo_cursor: string | null }>;

/** O catálogo da Administradora: as concessões de equipe, identificadas pelo e-mail. */
function catalogoDaAdministracao(api: ClienteFFCM): CatalogoEquipe {
  return async (cursor) => {
    const pagina = await api.listarProfissionais(cursor);
    return {
      proximo_cursor: pagina.proximo_cursor,
      itens: pagina.itens.flatMap((item) =>
        item.perfil === 'profissional' && item.usuario_id
          ? [
              {
                usuarioId: item.usuario_id,
                rotulo: item.email,
                elegivel: item.estado === 'vinculada' && item.ativo === true,
              },
            ]
          : [],
      ),
    };
  };
}

/** O estado do protocolo, com os nomes da versão imperativa. */
type Estado = {
  ativa: boolean;
  pendenciaConcessao: boolean;
  pendenciaRevogacao: boolean;
  consulta: number;
  cursores: (string | undefined)[];
  pagina: number;
  proximo: string | null;
  status: string;
  opcoes: Opcao[];
  vazio: string;
  selecaoDesabilitada: boolean;
  selecaoOcupada: boolean;
  anteriorDesabilitado: boolean;
  seguinteDesabilitado: boolean;
  paginacaoOculta: boolean;
  tentarOculto: boolean;
  explicacao: string;
  recuperarDesabilitado: boolean;
  recuperando: boolean;
  concederDesabilitado: boolean;
  concedendo: boolean;
  liberado: boolean;
  verificando: boolean;
  estadoVinculos: string;
  maisOculto: boolean;
  maisDesabilitado: boolean;
  tentarVinculosOculto: boolean;
  tentarVinculosDesabilitado: boolean;
  revogacaoVisivel: boolean;
};

function estadoInicial(): Estado {
  return {
    ativa: true,
    pendenciaConcessao: false,
    pendenciaRevogacao: false,
    consulta: 0,
    cursores: [undefined],
    pagina: 0,
    proximo: null,
    status: '',
    opcoes: [],
    vazio: '',
    selecaoDesabilitada: false,
    selecaoOcupada: false,
    anteriorDesabilitado: false,
    seguinteDesabilitado: false,
    // Paginação só aparece quando há mais de uma página: botões soltos sobre lista
    // vazia davam a impressão de tela quebrada.
    paginacaoOculta: true,
    tentarOculto: false,
    explicacao: 'Verificando se há algum acesso aguardando resposta…',
    recuperarDesabilitado: false,
    recuperando: false,
    concederDesabilitado: true,
    concedendo: false,
    liberado: false,
    verificando: false,
    estadoVinculos: '',
    maisOculto: true,
    maisDesabilitado: false,
    tentarVinculosOculto: true,
    tentarVinculosDesabilitado: false,
    revogacaoVisivel: false,
  };
}

/** O status da tela: corpo 16 px e 16 px acima e abaixo quando tem texto. */
const classeStatus = 'm-0 wrap-anywhere text-meta text-sistema-texto-secundario';

/** O indicador de ação em curso; a mensagem acessível continua no texto da tela. Substitui
 *  `iniciarAcao` (`web/esqueleto.ts`), que mutava o nó do botão por fora do React. */
function Indicador() {
  return (
    <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  );
}

export function TelaSelecaoProfissional({
  pacienteId,
  destacarVinculo,
  api,
  acessoPerdido,
  alteracaoPendente,
  catalogo,
  derivarId,
  navegacao,
}: {
  navegacao?: NavegacaoPessoas;
  pacienteId: string;
  destacarVinculo?: string | undefined;
  api: ClienteFFCM;
  acessoPerdido: (erro: unknown) => boolean;
  alteracaoPendente: (pendente: boolean) => void;
  /** J4b: o CM responsável escolhe pelo catálogo do caso; sem ele, o da Administradora. */
  catalogo?: CatalogoEquipe;
  /** J4b: ids derivados que o banco confere no caminho do CM (vínculo, reserva e comando). */
  derivarId?: (partes: readonly string[]) => Promise<string>;
}) {
  const estado = useRef<Estado | null>(null);
  estado.current ??= estadoInicial();
  const e = estado.current;
  const [, marcar] = useState(0);
  const selecaoRef = useRef<HTMLSelectElement>(null);
  const motivoRef = useRef<HTMLTextAreaElement>(null);
  const punhoRevogacao = useRef<PunhoInterno | null>(null);
  const controlador = useRef<AbortController | null>(null);
  controlador.current ??= new AbortController();
  /** O protocolo inteiro vive aqui, criado uma vez por montagem: as funções guardam
   *  referência umas às outras como na versão imperativa. */
  const protocolo = useRef<ReturnType<typeof criarProtocolo> | null>(null);

  function criarProtocolo() {
    const repintar = () => {
      if (e.ativa) flushSync(() => marcar((n) => n + 1));
    };
    const informarPendencia = () => alteracaoPendente(e.pendenciaConcessao || e.pendenciaRevogacao);
    const listarProfissionais = catalogo ?? catalogoDaAdministracao(api);
    const valorSelecionado = () => selecaoRef.current?.value ?? '';

    const ciclo = criarCicloAcesso({
      identidadeAtual: () => api.identidadeAtual(),
      consultar: () => api.consultarBarreiraAcesso(),
      reservar: async (entrada) => (await api.reservarBarreiraAcesso(entrada)).estado,
      criar: ({ entrada, paciente_id, chave, reserva_id, geracao_reserva }) =>
        api.criarAcessoPaciente(paciente_id, entrada, chave, { reserva_id, geracao_reserva }),
      revogar: ({ paciente_id, acesso_id, entrada, chave, reserva_id, geracao_reserva }) =>
        api.revogarAcessoPaciente(paciente_id, acesso_id, entrada, chave, {
          reserva_id,
          geracao_reserva,
        }),
      encerrar: async (entrada) => (await api.encerrarBarreiraAcesso(entrada)).estado,
      reconhecer: async (entrada) => (await api.reconhecerBarreiraAcesso(entrada)).estado,
      ...(derivarId ? { derivarId } : {}),
    });

    const revogacao = {
      async selecionar(acesso: { id: string; versao: number; nome: string }) {
        // Só revela o painel quando a seleção foi mesmo aceita: recusar o descarte do
        // motivo digitado tem de deixar a tela exatamente como estava.
        if (await punhoRevogacao.current?.selecionar(acesso)) {
          e.revogacaoVisivel = true;
          repintar();
        }
      },
      invalidarSelecao: () => punhoRevogacao.current?.invalidarSelecao(),
      reconciliar: () => punhoRevogacao.current?.reconciliar(),
    };

    const vitrine = criarVitrine({
      itens: [],
      nomes: new Map(),
      fixos: new Set(),
      consultando: true,
    });
    const fixosProfissionais = new Set<string>();
    const nomesProfissionais = new Map<string, string>();
    let identificacoesCompletas = false;
    let geracaoIdentificacoes = 0;
    let consultaIdentificacoes: Promise<void> | undefined;
    const vinculosExibidos: VinculoExibido[] = [];
    const atualizarIdentificacoes = () => {
      vitrine.definir({
        itens: [...vinculosExibidos],
        nomes: new Map(nomesProfissionais),
        fixos: new Set(fixosProfissionais),
      });
    };
    let cursorVinculos: string | undefined;
    let consultaVinculos: Promise<boolean> | undefined;
    let atualizacaoPendente = false;
    let geracaoAtualizacao = 0;

    async function identificarProfissionais(): Promise<void> {
      if (identificacoesCompletas || !e.ativa) return;
      if (consultaIdentificacoes) return consultaIdentificacoes;
      const geracao = geracaoIdentificacoes;
      const executar = async () => {
        const nomes = new Map<string, string[]>();
        const fixos = new Set<string>();
        const vistos = new Set<string>();
        let cursor: string | undefined;
        do {
          const pagina = await listarProfissionais(cursor);
          if (!e.ativa) return;
          for (const item of pagina.itens) {
            const id = item.usuarioId.toLowerCase();
            if (item.revogavel === false) fixos.add(id);
            const rotulos = nomes.get(id) ?? [];
            rotulos.push(rotuloExibicao(item.rotulo));
            nomes.set(id, rotulos);
          }
          cursor = pagina.proximo_cursor ?? undefined;
          if (cursor && vistos.has(cursor)) throw new Error('Cursor repetido');
          if (cursor) vistos.add(cursor);
        } while (cursor);
        if (geracao !== geracaoIdentificacoes) return;
        nomesProfissionais.clear();
        fixosProfissionais.clear();
        for (const id of fixos) fixosProfissionais.add(id);
        for (const [id, rotulos] of nomes) {
          const rotulo = rotulos[0];
          if (rotulos.length === 1 && rotulo) nomesProfissionais.set(id, rotulo);
        }
        identificacoesCompletas = true;
        atualizarIdentificacoes();
      };
      const pendente = executar();
      consultaIdentificacoes = pendente;
      try {
        await pendente;
      } finally {
        if (consultaIdentificacoes === pendente) consultaIdentificacoes = undefined;
      }
    }

    async function atualizarVinculos(): Promise<void> {
      revogacao.invalidarSelecao();
      atualizacaoPendente = true;
      geracaoAtualizacao++;
      geracaoIdentificacoes++;
      identificacoesCompletas = false;
      nomesProfissionais.clear();
      atualizarIdentificacoes();
      if (consultaIdentificacoes) await consultaIdentificacoes.catch(() => {});
      if (consultaVinculos) await consultaVinculos;
      if (!e.ativa) return;
      if (!(await carregarVinculos())) throw new Error('Consulta de vínculos indisponível');
    }

    function carregarVinculos(): Promise<boolean> {
      if (consultaVinculos) return consultaVinculos;
      const executar = async (): Promise<boolean> => {
        e.maisDesabilitado = e.tentarVinculosDesabilitado = true;
        e.estadoVinculos = 'Consultando vínculos…';
        repintar();
        vitrine.definir({ consultando: true });
        const reiniciar = atualizacaoPendente;
        const geracao = geracaoAtualizacao;
        try {
          const paginaAtual = await api.listarVinculosProfissionais(
            pacienteId,
            reiniciar ? undefined : cursorVinculos,
          );
          if (!e.ativa) return false;
          if (reiniciar) {
            if (geracao === geracaoAtualizacao) atualizacaoPendente = false;
            vinculosExibidos.length = 0;
          }
          for (const item of paginaAtual.itens)
            vinculosExibidos.push({
              id: item.id,
              usuarioId: item.usuario_id,
              revogado: item.revogado,
              versao: item.versao,
            });
          atualizarIdentificacoes();
          if (paginaAtual.itens.length)
            void identificarProfissionais().catch((erro) => {
              if (e.ativa && !acessoPerdido(erro)) {
                e.estadoVinculos =
                  'Não foi possível identificar profissionais. Tente atualizar a lista.';
                repintar();
              }
            });
          cursorVinculos = paginaAtual.proximo_cursor ?? undefined;
          e.maisOculto = !cursorVinculos;
          e.tentarVinculosOculto = true;
          e.estadoVinculos = vinculosExibidos.length
            ? 'Vínculos consultados.'
            : 'Nenhum vínculo profissional encontrado.';
          return true;
        } catch (erro) {
          if (e.ativa && !acessoPerdido(erro)) {
            e.estadoVinculos = mensagemFalha(erro);
            e.tentarVinculosOculto = false;
          }
          return false;
        } finally {
          vitrine.definir({ consultando: false });
          e.maisDesabilitado = e.tentarVinculosDesabilitado = false;
          repintar();
        }
      };
      const pendente = executar();
      consultaVinculos = pendente;
      void pendente.finally(() => {
        if (consultaVinculos === pendente) consultaVinculos = undefined;
      });
      return pendente;
    }

    async function carregarAteDestaque(): Promise<void> {
      const cursoresVisitados = new Set<string>();
      while (e.ativa) {
        if (
          !(await carregarVinculos()) ||
          !destacarVinculo ||
          vinculosExibidos.some((item) => item.id === destacarVinculo) ||
          !cursorVinculos ||
          cursoresVisitados.has(cursorVinculos)
        )
          return;
        cursoresVisitados.add(cursorVinculos);
      }
    }

    async function verificarPendente() {
      const sinal = controlador.current?.signal;
      if (e.verificando) return;
      e.verificando = true;
      e.liberado = false;
      e.concederDesabilitado = e.recuperarDesabilitado = true;
      e.recuperando = true;
      e.explicacao = 'Conferindo acesso…';
      repintar();
      try {
        let conferido = '';
        let estadoBarreira = await ciclo.consultar();
        if (!e.ativa) return;
        if (!estadoBarreira.resultado_pendente) {
          // Reserva já decidida (confirmada ou cancelada) é encerrada sem perguntar: não há
          // envio em voo. Só a ABERTA pode ser de outra aba (caderno v2, CM-04).
          if (
            estadoBarreira.reserva?.estado === 'aberta' &&
            !(await confirmar(
              {
                titulo: 'Encerrar a tentativa em andamento?',
                detalhe:
                  'A tentativa pode estar aberta em outra aba. Encerrá-la afeta todas as abas desta pessoa.',
                acao: 'Encerrar a tentativa',
                cancelar: 'Deixar como está',
              },
              sinal,
            ))
          )
            throw new Error('Encerramento não confirmado');
          await ciclo.encerrar();
          if (!e.ativa) return;
          estadoBarreira = await ciclo.consultar();
          if (!e.ativa) return;
        }
        if (estadoBarreira.resultado_pendente) {
          const pendente = estadoBarreira.resultado_pendente;
          if (pendente.resultado === 'confirmada') {
            if (pendente.paciente_id.toLowerCase() !== pacienteId.toLowerCase())
              throw new Error('Outro paciente');
            let cursor: string | undefined;
            let encontrado: { usuario_id: string; revogado: boolean } | undefined;
            const vistos = new Set<string>();
            do {
              const pagina = await api.listarVinculosProfissionais(pacienteId, cursor);
              if (!e.ativa) return;
              encontrado ??= pagina.itens.find(
                (item) => item.id.toLowerCase() === pendente.acesso_id.toLowerCase(),
              );
              cursor = pagina.proximo_cursor ?? undefined;
              if (cursor && vistos.has(cursor)) throw new Error('Cursor repetido');
              if (cursor) vistos.add(cursor);
            } while (!encontrado && cursor);
            await identificarProfissionais();
            if (!e.ativa) return;
            const nome = encontrado && nomesProfissionais.get(encontrado.usuario_id.toLowerCase());
            // O resultado já é definitivo no servidor: em vez de um diálogo que trava a tela
            // pedindo "Confere?", a tela informa o que foi conferido (caderno v2, CM-04).
            conferido = `${pendente.acao === 'revogar' ? 'Encerramento de acesso' : 'Acesso'} ${
              nome ? `de ${nome} ` : ''
            }confirmado: ${encontrado ? (encontrado.revogado ? 'revogado' : 'ativo') : 'confira a lista'}.`;
          } else {
            conferido = 'O pedido anterior não foi gravado; nada mudou na equipe.';
          }
          await ciclo.reconhecer();
          if (!e.ativa) return;
          await ciclo.consultar();
          if (!e.ativa) return;
        }
        await atualizarVinculos();
        if (!e.ativa) return;
        ciclo.liberar();
        if (!e.ativa) return;
        e.liberado = true;
        revogacao.reconciliar();
        e.explicacao = `${conferido ? `${conferido} ` : ''}Tudo conferido. Você já pode conceder acesso.`;
        e.concederDesabilitado = !valorSelecionado();
      } catch (erro) {
        if (!e.ativa || acessoPerdido(erro)) return;
        e.explicacao =
          'Não foi possível concluir a conferência. Confira o caso correspondente e tente de novo.';
      } finally {
        e.recuperando = false;
        e.verificando = false;
        if (e.ativa) e.recuperarDesabilitado = false;
        repintar();
      }
    }

    function mudarSelecao() {
      e.concederDesabilitado = !e.liberado || !valorSelecionado();
      repintar();
    }

    function mudarMotivo() {
      e.pendenciaConcessao = (motivoRef.current?.value ?? '').trim().length > 0;
      informarPendencia();
    }

    function conceder() {
      const motivo = motivoRef.current;
      if (!e.liberado || !valorSelecionado() || !motivo) return;
      if (!motivo.value.trim()) {
        // Caderno v2, CM-04: conceder sem motivo não dizia nada.
        e.explicacao = 'Escreva por que esta pessoa precisa de acesso para conceder.';
        repintar();
        motivo.focus();
        return;
      }
      e.liberado = false;
      e.concederDesabilitado = true;
      e.concedendo = true;
      e.explicacao = 'Liberando acesso…';
      repintar();
      const usuario = valorSelecionado();
      const razao = motivo.value;
      void ciclo
        .criar(pacienteId, { usuario_id: usuario, motivo: razao })
        .then(() => {
          if (!e.ativa) return;
          if (motivo.value === razao) {
            motivo.value = '';
            e.pendenciaConcessao = false;
            informarPendencia();
          }
          // A conferência do resultado roda sozinha (caderno v2, CM-04): sem "Conferir
          // novamente" depois de cada concessão.
          e.explicacao = 'Pedido de acesso enviado. Conferindo o resultado…';
          queueMicrotask(() => {
            if (e.ativa) void verificarPendente();
          });
        })
        .catch((erro) => {
          if (e.ativa && !acessoPerdido(erro))
            e.explicacao = 'Confira se o acesso foi liberado antes de tentar de novo.';
        })
        .finally(() => {
          e.concedendo = false;
          repintar();
        });
    }

    async function revogar(acessoId: string, dados: { versao_esperada: number; motivo: string }) {
      if (!e.liberado) throw new Error('Acesso bloqueado');
      e.liberado = false;
      e.concederDesabilitado = true;
      repintar();
      // A revogação segue com o painel dela (conferência e mensagem próprias); conferir aqui
      // ao mesmo tempo disputaria a mensagem final (revisão independente do PR #318).
      return ciclo.revogar(pacienteId, acessoId, dados);
    }

    function pendenteRevogacao(pendente: boolean) {
      e.pendenciaRevogacao = pendente;
      informarPendencia();
    }

    async function carregar(): Promise<void> {
      const atual = ++e.consulta;
      e.status = 'Consultando equipe…';
      e.selecaoDesabilitada = e.anteriorDesabilitado = e.seguinteDesabilitado = true;
      e.selecaoOcupada = true;
      e.tentarOculto = true;
      e.opcoes = [];
      e.vazio = '';
      repintar();
      try {
        const resultado = await listarProfissionais(e.cursores[e.pagina]);
        if (!e.ativa || atual !== e.consulta) return;
        e.proximo = resultado.proximo_cursor;
        const profissionais = resultado.itens.filter((item) => item.elegivel);
        const unicaPagina = e.pagina === 0 && !e.proximo;
        e.vazio = profissionais.length
          ? 'Selecione um profissional'
          : unicaPagina
            ? 'Nenhum profissional elegível'
            : 'Nenhum profissional elegível nesta página';
        e.opcoes = profissionais.map((item) => ({ valor: item.usuarioId, rotulo: item.rotulo }));
        e.selecaoDesabilitada = profissionais.length === 0;
        e.anteriorDesabilitado = e.pagina === 0;
        e.seguinteDesabilitado = !e.proximo;
        e.paginacaoOculta = unicaPagina;
        const paginaAtual = unicaPagina ? '' : `Página ${e.pagina + 1}. `;
        e.status = profissionais.length
          ? `${paginaAtual}Escolha quem vai acompanhar o caso.`
          : `${paginaAtual}Nenhum profissional da equipe pode receber acesso agora.`;
      } catch (erro) {
        if (!e.ativa || atual !== e.consulta || acessoPerdido(erro)) return;
        e.status = mensagemFalha(erro);
        e.tentarOculto = false;
        e.anteriorDesabilitado = e.pagina === 0;
      } finally {
        if (atual === e.consulta) e.selecaoOcupada = false;
        repintar();
      }
    }

    function paginaAnterior() {
      if (e.pagina > 0) {
        e.pagina -= 1;
        void carregar();
      }
    }

    function paginaSeguinte() {
      if (e.proximo) {
        e.cursores = e.cursores.slice(0, e.pagina + 1);
        e.cursores.push(e.proximo);
        e.pagina += 1;
        void carregar();
      }
    }

    function selecionarParaRevogacao(vinculo: VinculoExibido, nome: string) {
      // A guarda é a mesma de antes: sem a conferência liberada, nenhuma alteração de
      // vínculo entra. A lista oferece o controle; quem autoriza é o servidor.
      if (e.liberado) void revogacao.selecionar({ id: vinculo.id, versao: vinculo.versao, nome });
    }

    function iniciar() {
      // A ordem é a da versão imperativa: conferência, vínculos, equipe.
      void verificarPendente();
      void carregarAteDestaque();
      void carregar();
    }

    return {
      vitrine,
      iniciar,
      verificarPendente,
      mudarSelecao,
      mudarMotivo,
      conceder,
      revogar,
      pendenteRevogacao,
      atualizarVinculos,
      carregarVinculos,
      carregar,
      paginaAnterior,
      paginaSeguinte,
      selecionarParaRevogacao,
      /** Quem já tem vínculo ativo não aparece de novo no seletor (caderno v2, CM-04). */
      jaNaEquipe: (usuarioId: string) =>
        vinculosExibidos.some(
          (item) => !item.revogado && item.usuarioId.toLowerCase() === usuarioId.toLowerCase(),
        ),
    };
  }

  protocolo.current ??= criarProtocolo();
  const p = protocolo.current;

  /* `change` e `input` ouvidos no próprio nó: as provas disparam sem `bubbles`, e a
     liberação do botão de conceder precisa valer na linha seguinte. */
  /* Em captura no invólucro, e não no nó: o seletor nasce de novo a cada consulta da equipe
     (a chave zera a escolha, como a versão imperativa fazia ao repovoá-lo), e a captura
     alcança também evento sem `bubbles`. */
  const envolucroRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const envolucro = envolucroRef.current;
    if (!envolucro) return;
    const aoMudar = (evento: Event) => {
      if (evento.target === selecaoRef.current) p.mudarSelecao();
    };
    const aoDigitar = (evento: Event) => {
      if (evento.target === motivoRef.current) p.mudarMotivo();
    };
    envolucro.addEventListener('change', aoMudar, true);
    envolucro.addEventListener('input', aoDigitar, true);
    return () => {
      envolucro.removeEventListener('change', aoMudar, true);
      envolucro.removeEventListener('input', aoDigitar, true);
    };
  }, [p]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a abertura do protocolo é só na montagem.
  useEffect(() => {
    const sinal = controlador.current;
    // Fora do efeito: o protocolo confirma a árvore com `flushSync`, que não roda dentro
    // de um ciclo de vida do React.
    queueMicrotask(() => {
      if (e.ativa) p.iniciar();
    });
    return () => {
      e.ativa = false;
      e.consulta += 1;
      sinal?.abort();
    };
  }, []);

  return (
    <div ref={envolucroRef} className="equipe-acessos-caso">
      {navegacao ? <PessoasCaso pacienteId={pacienteId} navegacao={navegacao} /> : null}
      <section className="equipe-vinculos-caso">
        <h3 className="m-0 font-sans text-secao">Vínculos profissionais</h3>
        <p className="m-0 max-w-texto text-controle text-sistema-texto-secundario">
          O vínculo permite abrir a ficha e registrar o cuidado. A equipe define o responsável por
          cada objetivo no Plano de cuidado.
        </p>
        {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o que a tela já tinha. */}
        <p className={classeStatus} role="status">
          {e.estadoVinculos}
        </p>
        <div className="equipe-lista-caso">
          <ListaVinculos
            vitrine={p.vitrine}
            coordenadorId={navegacao?.coordenadorId}
            aoSelecionar={p.selecionarParaRevogacao}
            destacarVinculo={destacarVinculo}
          />
        </div>
        <Botao
          hidden={e.maisOculto}
          disabled={e.maisDesabilitado}
          aoAtivar={() => void p.carregarVinculos()}
        >
          Carregar mais vínculos
        </Botao>
        <Botao
          hidden={e.tentarVinculosOculto}
          disabled={e.tentarVinculosDesabilitado}
          aoAtivar={() => void p.carregarVinculos()}
        >
          Tentar consultar vínculos novamente
        </Botao>
        {e.selecaoDesabilitada && e.consulta ? (
          <p className="equipe-acesso-pendente">
            Para editar os acessos, confira se há um pedido anterior pendente.
          </p>
        ) : null}
      </section>
      <section className="equipe-conceder-caso">
        <h3 className="m-0 font-sans text-corpo font-semibold">Novo acesso</h3>
        <p className="m-0 text-controle text-sistema-texto-secundario">
          Escolha um profissional da equipe, informe o motivo e confirme o vínculo com este caso.
        </p>
        {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
        <p className={classeStatus} role="status" aria-live="polite">
          {e.status}
        </p>
        <div className="equipe-acesso-profissional">
          <SelecaoAprimorada
            key={e.consulta}
            ref={selecaoRef}
            id="profissional-selecionado"
            rotulo="Profissional"
            disabled={e.selecaoDesabilitada}
            aria-busy={e.selecaoOcupada || undefined}
            defaultValue=""
          >
            {e.vazio ? <option value="">{e.vazio}</option> : null}
            {e.opcoes
              .filter((opcao) => !p.jaNaEquipe(opcao.valor))
              .map((opcao) => (
                <option key={opcao.valor} value={opcao.valor}>
                  {rotuloExibicao(opcao.rotulo)}
                </option>
              ))}
          </SelecaoAprimorada>
          <div className="equipe-acesso-paginacao">
            <Botao
              hidden={e.paginacaoOculta}
              disabled={e.anteriorDesabilitado}
              aoAtivar={p.paginaAnterior}
            >
              Página anterior
            </Botao>
            <Botao
              hidden={e.paginacaoOculta}
              disabled={e.seguinteDesabilitado}
              aoAtivar={p.paginaSeguinte}
            >
              Próxima página
            </Botao>
            <Botao hidden={e.tentarOculto} aoAtivar={() => void p.carregar()}>
              Tentar novamente
            </Botao>
          </div>
        </div>
        <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-[7px] text-controle">
          Por que esta pessoa precisa de acesso?
          <textarea
            ref={motivoRef}
            placeholder="Vai acompanhar a fonoaudiologia do caso"
            required
            maxLength={4000}
            className="min-h-[100px] resize-y placeholder:text-sistema-texto-secundario"
          />
        </label>
        <p className="m-0 wrap-anywhere text-controle" aria-live="polite">
          {e.explicacao}
        </p>
        <div className="flex min-w-0 flex-wrap gap-sistema-2">
          <Botao
            peso="principal"
            disabled={e.concederDesabilitado}
            aria-busy={e.concedendo || undefined}
            aoAtivar={p.conceder}
          >
            Conceder acesso
            {e.concedendo ? <Indicador /> : null}
          </Botao>
          <Botao
            disabled={e.recuperarDesabilitado}
            aria-busy={e.recuperando || undefined}
            aoAtivar={() => void p.verificarPendente()}
          >
            Conferir novamente
            {e.recuperando ? <Indicador /> : null}
          </Botao>
        </div>
      </section>
      <section hidden={!e.revogacaoVisivel}>
        <PainelRevogacao
          revogar={p.revogar}
          atualizarVinculos={p.atualizarVinculos}
          acessoPerdido={acessoPerdido}
          alteracaoPendente={p.pendenteRevogacao}
          sinal={controlador.current.signal}
          registrar={(recebido) => {
            punhoRevogacao.current = recebido;
          }}
        />
      </section>
    </div>
  );
}
