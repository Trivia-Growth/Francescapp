import { secaoAutonomia } from './autonomia-anamnese.js';
import { interpretarPergunta } from './modelo-entrevista.js';
import { EditorRoteiroAnamnese } from './editor-roteiro-anamnese.js';
import {
  chaveRoteiroAnamnese,
  linhaInvalidaRoteiroAnamnese,
} from '../packages/contracts/src/roteiro-anamnese.js';
import type { EstadoAgendaEspelho } from '../packages/contracts/src/agenda-operacao.ts';
import { BibliotecaModelosPlano } from './biblioteca-modelos-plano.js';
import type { ClienteFFCM } from './api.js';
import {
  chaveMembroAcolhimento,
  chaveTextoAcolhimento,
  textoProntoAcolhimento,
} from '../packages/contracts/src/acolhimento.ts';
import {
  CamposEquipeAcolhimento,
  lerMembroAcolhimento,
} from './configuracao-equipe-acolhimento.tsx';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAreaTextoCrescente } from './componentes/ui/area-texto-crescente.js';
import { classesAreaTexto, classesCampo } from './componentes/ui/campo.js';
import {
  tipoConfiguracaoSchema,
  limiteCaracteresItemConfiguracao,
  limiteItensListaConfiguracao,
  valorCompativel,
  valorConfiguracaoSchema,
  type ConfiguracaoSistema,
  type ValorConfiguracao,
} from '../packages/contracts/src/configuracao-sistema.ts';
import type { ServicoConfiguracaoSistema } from './servico-configuracao-sistema-http.ts';
import { resultadoIncerto, semPermissao } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { ConfirmacaoGravacao } from './componentes/ui/confirmacao-gravacao.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { Formulario } from './telas/formulario.js';
import { MolduraTela } from './telas/moldura-tela.js';
import {
  acompanharPedidos,
  BIBLIOTECA_PLANOS,
  idCampoAjuste,
  tomarAjustePedido,
} from './foco-ajuste.js';

const formatadorInstante = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function instanteLegivel(iso: string): string | null {
  const instante = new Date(iso);
  return Number.isNaN(instante.getTime()) ? null : formatadorInstante.format(instante);
}

type ControleConfiguracao = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function linhasDaLista(texto: string) {
  return texto
    .split('\n')
    .map((linha, indice) => ({ texto: linha.trim(), numero: indice + 1 }))
    .filter((linha) => linha.texto.length > 0);
}

function erroDoRoteiro(texto: string): string | undefined {
  const linhas = linhasDaLista(texto);
  if (linhas.length > limiteItensListaConfiguracao)
    return `Use até ${limiteItensListaConfiguracao} linhas com perguntas.`;
  const longa = linhas.find((linha) => linha.texto.length > limiteCaracteresItemConfiguracao);
  if (longa)
    return `Linha ${longa.numero} ultrapassa ${limiteCaracteresItemConfiguracao} caracteres.`;
  const reservada = linhas.find(
    ({ texto }) => interpretarPergunta(texto)?.secao === secaoAutonomia,
  );
  if (reservada)
    return `Linha ${reservada.numero} usa a seção reservada à matriz de autonomia. Escolha outro nome.`;
  const posicao = linhaInvalidaRoteiroAnamnese(linhas.map((linha) => linha.texto));
  if (posicao !== undefined)
    return `Confira a pergunta na linha ${linhas[posicao - 1]?.numero ?? posicao}, o formato e opções repetidas.`;
}

/** Converte o que a pessoa digitou no tipo que a chave espera. Devolve `undefined` quando o
 * texto não forma um valor válido — a tela recusa antes de chamar o servidor, e o servidor
 * recusa de novo contra o tipo gravado no banco. */
function lerCampo(
  tipo: ConfiguracaoSistema['tipo'],
  controle: ControleConfiguracao,
): ValorConfiguracao | undefined {
  if (tipo === 'booleano') return (controle as HTMLInputElement).checked;
  if (tipo === 'numero') {
    const numero = Number(controle.value.trim().replace(',', '.'));
    return controle.value.trim() && Number.isFinite(numero) ? numero : undefined;
  }
  if (tipo === 'texto') {
    const texto = controle.value.trim();
    // Vazio é valor legítimo do catálogo (por exemplo, raiz Drive não configurada).
    // Restrições por chave pertencem ao servidor/banco, não a um piso global na tela.
    return texto.length <= 600 ? texto : undefined;
  }
  const itens = linhasDaLista(controle.value).map((linha) => linha.texto);
  const validado = valorConfiguracaoSchema.safeParse(itens);
  return validado.success && Array.isArray(validado.data) ? validado.data : undefined;
}

function textoDoValor(valor: ValorConfiguracao): string {
  return Array.isArray(valor) ? valor.join('\n') : String(valor);
}

function faixaDoItem({ minimo, maximo }: ConfiguracaoSistema): string {
  if (typeof minimo === 'number' && typeof maximo === 'number')
    return `Valor aceito entre ${String(minimo)} e ${String(maximo)}.`;
  if (typeof minimo === 'number') return `Valor mínimo: ${String(minimo)}.`;
  if (typeof maximo === 'number') return `Valor máximo: ${String(maximo)}.`;
  return '';
}

function autoriaDoItem(
  item: ConfiguracaoSistema,
  nomeDoUsuario?: (usuarioId: string) => string | undefined,
): string {
  const quando = instanteLegivel(item.atualizado_em);
  if (!item.atualizado_por_usuario_id) return 'Sem autoria registrada.';
  const quem =
    nomeDoUsuario?.(item.atualizado_por_usuario_id) ??
    `usuário ${item.atualizado_por_usuario_id.slice(0, 8)}`;
  return quando ? `Última alteração por ${quem} em ${quando}.` : `Última alteração por ${quem}.`;
}

const assuntos: Record<string, string[]> = {
  'Registros e cuidado': [
    'anamnese',
    'plano',
    'turno',
    'diario',
    'relatorio_mensal',
    'registro',
    'saude',
  ],
  'Agenda, avisos e tarefas': [
    'atencao',
    'tarefas',
    'agenda',
    'agenda_caso',
    'avisos',
    'avisos_aparelho',
    'pendencias',
  ],
  'Família e acolhimento': [
    'acolhimento',
    'portal_familia',
    'convite_familiar',
    'acesso_paciente',
    'cadastro_relato_portal',
  ],
  'Equipe e privacidade': ['acessos', 'equipe', 'substituicao_cm', 'lgpd'],
  'Avançado · arquivos e integrações': [
    'transcricao',
    'audio',
    'agenda_google',
    'documentos',
    'integracao',
    'exportacao',
  ],
};

function assuntoDoAjuste(chave: string) {
  const area = chave.split('.')[1] ?? '';
  return Object.entries(assuntos).find(([, areas]) => areas.includes(area))?.[0] ?? 'Outras regras';
}

function normalizarBusca(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function resumoDoValor(item: ConfiguracaoSistema) {
  if (typeof item.valor === 'boolean') return item.valor ? 'Ativado' : 'Desativado';
  if (Array.isArray(item.valor)) {
    if (item.chave === chaveRoteiroAnamnese)
      return item.valor.length === 1 ? 'Uma pergunta' : `${item.valor.length} perguntas`;
    if (chaveMembroAcolhimento.test(item.chave))
      return item.valor[0] === 'autorizacao_externa_confirmada' ? 'Publicado' : 'Fora da galeria';
    return item.valor.join('\n') || 'Lista vazia';
  }
  return String(item.valor) || 'Em branco';
}

/** Tela de administração da configuração do sistema.
 *
 * O catálogo de chaves vem do banco (definido por migration): a tela edita VALOR, nunca cria,
 * renomeia ou muda o tipo de uma chave. Ligar um serviço aqui não concede permissão a ninguém —
 * autorização continua sendo verificada no servidor e no banco a cada chamada. */
export function TelaConfiguracaoSistema({
  servico,
  nomeDoUsuario,
  retidos,
  apiModelos,
  aoAlterarModelo,
}: {
  apiModelos?: ClienteFFCM;
  aoAlterarModelo?: (pendente: boolean) => void;
  servico: ServicoConfiguracaoSistema;
  nomeDoUsuario?: (usuarioId: string) => string | undefined;
  /** O que esta sessão já leu (até 60 s, `lerGuardado` em `main.ts`): aparece recuado e
   *  bloqueado enquanto a releitura da montagem não volta. */
  retidos?: readonly ConfiguracaoSistema[];
}) {
  const [tela, definirTela] = useState<{
    itens: readonly ConfiguracaoSistema[];
    /** Chaves cuja versão no servidor passou da que está em edição. */
    mudaram: ReadonlySet<string>;
    geracao: number;
    carregando: boolean;
    /** Leitura do catálogo falhou: não é o mesmo que catálogo vazio confirmado. */
    falhou: boolean;
    status: string;
  }>({
    itens: retidos ?? [],
    mudaram: new Set(),
    geracao: 0,
    carregando: true,
    falhou: false,
    status: 'Carregando ajustes…',
  });
  const ativa = useRef(true);
  const servicoRef = useRef(servico);
  servicoRef.current = servico;
  // Ajustes com rascunho local (valor diferente do lido). A releitura não os remonta.
  const sujos = useRef(new Set<string>());
  const acessoRecusado = useRef(false);
  const geracaoLeitura = useRef(0);

  function descartarAjustes() {
    geracaoLeitura.current += 1;
    acessoRecusado.current = true;
    sujos.current.clear();
    definirTela((anterior) => ({
      ...anterior,
      itens: [],
      mudaram: new Set(),
      carregando: false,
      falhou: true,
      status: 'Sua conta não pode consultar os ajustes.',
    }));
  }

  /** Releitura completa (montagem e Recarregar): remonta todos os ajustes. */
  const carregar = async (mensagemInicial = 'Carregando ajustes…') => {
    const geracao = ++geracaoLeitura.current;
    definirTela((anterior) => ({ ...anterior, carregando: true, status: mensagemInicial }));
    try {
      const itens = await servicoRef.current.listar();
      if (!ativa.current || geracao !== geracaoLeitura.current) return;
      acessoRecusado.current = false;
      sujos.current.clear();
      definirTela((anterior) => ({
        itens,
        mudaram: new Set(),
        geracao: anterior.geracao + 1,
        carregando: false,
        falhou: false,
        status:
          itens.length === 0
            ? 'Nenhum ajuste disponível.'
            : `${String(itens.length)} ${itens.length === 1 ? 'ajuste disponível' : 'ajustes disponíveis'}.`,
      }));
    } catch (erro) {
      if (!ativa.current) return;
      if (semPermissao(erro)) {
        descartarAjustes();
        return;
      }
      if (geracao !== geracaoLeitura.current) return;
      definirTela((anterior) => ({
        ...anterior,
        carregando: false,
        falhou: true,
        status: 'Não foi possível carregar os ajustes. Tente recarregar.',
      }));
    }
  };

  /** Releitura depois de salvar ou de pedir o valor atual de um ajuste (VIS-024-B).
   *
   * Concilia sem descartar edição alheia: o ajuste salvo (ou pedido) volta com o valor e a
   * versão do servidor; os demais com rascunho local ficam como estão, na versão que foi
   * lida, e por isso um envio posterior ainda é conferido pela versão esperada e recebe o
   * conflito se alguém mudou aquela chave. Os sem rascunho recebem o valor atual. */
  const conciliar = async (chaveConferida?: string): Promise<boolean> => {
    const geracao = ++geracaoLeitura.current;
    let releitura: readonly ConfiguracaoSistema[];
    try {
      releitura = await servicoRef.current.listar();
    } catch (erro) {
      if (ativa.current) {
        if (semPermissao(erro)) descartarAjustes();
        else if (geracao === geracaoLeitura.current)
          definirTela((anterior) => ({ ...anterior, carregando: false }));
      }
      return false;
    }
    if (!ativa.current || acessoRecusado.current || geracao !== geracaoLeitura.current)
      return false;
    if (chaveConferida) sujos.current.delete(chaveConferida);
    const emEdicao = new Set(sujos.current);
    definirTela((anterior) => {
      const anteriores = new Map(anterior.itens.map((item) => [item.chave, item]));
      const mudaram = new Set<string>();
      const itens = releitura.map((lido) => {
        const atual = anteriores.get(lido.chave);
        if (!atual) return lido;
        // A releitura pode ter começado antes de outra gravação confirmada.
        if (atual.versao > lido.versao) return atual;
        if (!emEdicao.has(lido.chave)) return lido;
        if (lido.versao > atual.versao) mudaram.add(lido.chave);
        return atual;
      });
      return { ...anterior, itens, mudaram, carregando: false };
    });
    return true;
  };

  // Chegada por "Ajustar regra": abre no ajuste pedido, com foco no campo (caderno v2, ADM-04).
  const [pedidoNaMontagem] = useState(tomarAjustePedido);
  const [atalho, definirAtalho] = useState<string | null>(
    pedidoNaMontagem === chaveRoteiroAnamnese ? pedidoNaMontagem : null,
  );
  const [destino, definirDestino] = useState({ chave: pedidoNaMontagem });
  const [busca, definirBusca] = useState('');
  const [assunto, definirAssunto] = useState('');
  const [mostrarTodos, definirMostrarTodos] = useState(Boolean(pedidoNaMontagem));
  useEffect(
    () =>
      acompanharPedidos((chave) => {
        definirBusca('');
        definirAssunto('');
        definirMostrarTodos(true);
        definirAtalho(chave === chaveRoteiroAnamnese ? chave : null);
        definirDestino({ chave });
      }),
    [],
  );
  const grupos = [...new Set(tela.itens.map((item) => assuntoDoAjuste(item.chave)))].sort();
  const termos = normalizarBusca(busca).split(/\s+/);
  const resultados = new Set(
    tela.itens
      .filter((item) => {
        if (atalho && item.chave !== atalho) return false;
        const grupo = assuntoDoAjuste(item.chave);
        if (assunto && assunto !== grupo) return false;
        const texto = normalizarBusca(
          [grupo, item.rotulo, item.descricao, item.chave, ...(item.opcoes ?? [])].join(' '),
        );
        return termos.every((termo) => texto.includes(termo));
      })
      .map((item) => item.chave),
  );
  const compacto = tela.itens.length > 7;
  const escolherAssunto = compacto && !busca.trim() && !assunto && !mostrarTodos;
  useEffect(() => {
    const chave = destino.chave;
    if (chave === BIBLIOTECA_PLANOS) {
      document.getElementById(BIBLIOTECA_PLANOS)?.querySelector('button')?.focus();
      definirDestino({ chave: null });
      return;
    }
    if (!chave || tela.carregando || tela.falhou) return;
    if (!tela.itens.some((item) => item.chave === chave)) {
      definirDestino({ chave: null });
      definirMostrarTodos(false);
      definirAtalho(null);
      definirTela((anterior) => ({
        ...anterior,
        status: 'O ajuste solicitado está indisponível para esta conta.',
      }));
      return;
    }
    definirDestino({ chave: null });
    const campo = document.getElementById(idCampoAjuste(chave));
    if (!(campo instanceof HTMLElement)) return;
    const detalhes = campo.closest('details.configuracao-detalhes');
    if (detalhes instanceof HTMLDetailsElement) detalhes.open = true;
    campo.scrollIntoView?.({ block: 'center' });
    campo.focus({ preventScroll: true });
  }, [tela.itens, destino, tela.carregando, tela.falhou]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: é a montagem da tela, e só ela. A máquina lê serviço, textos e estado por referência viva, então uma lista de dependências aqui só criaria releitura a cada repintura.
  useEffect(() => {
    void carregar();
    return () => {
      ativa.current = false;
    };
  }, []);

  return (
    <div data-largura="ampla" className="grid gap-4">
      <MolduraTela
        titulo="Configuração do sistema"
        explicacao="Cada ajuste salvo vale para toda a plataforma. As permissões de cada pessoa são definidas em Pessoas e acessos."
        acao={
          <Botao disabled={tela.carregando} aoAtivar={() => void carregar()}>
            Recarregar
          </Botao>
        }
        status={tela.status}
        ocupado={tela.carregando}
        antes={
          apiModelos ? (
            <div id={BIBLIOTECA_PLANOS}>
              <BibliotecaModelosPlano api={apiModelos} aoAlterar={aoAlterarModelo} />
            </div>
          ) : null
        }
      >
        {tela.itens.length === 0 ? (
          tela.carregando || tela.falhou ? null : (
            <EstadoVazio titulo="Nenhum ajuste disponível para esta conta." />
          )
        ) : (
          <>
            {tela.itens.length > 2 ? (
              <div className="configuracao-filtros">
                <label>
                  Buscar ajuste
                  <input
                    type="search"
                    className={classesCampo()}
                    placeholder="Buscar por palavra"
                    value={busca}
                    onChange={(evento) => {
                      definirAtalho(null);
                      definirBusca(evento.currentTarget.value);
                    }}
                  />
                </label>
                <label>
                  Assunto
                  <select
                    className={classesCampo()}
                    value={assunto}
                    onChange={(evento) => {
                      definirAtalho(null);
                      definirAssunto(evento.currentTarget.value);
                    }}
                  >
                    <option value="">Todos os assuntos</option>
                    {grupos.map((nome) => (
                      <option key={nome}>{nome}</option>
                    ))}
                  </select>
                </label>
                <output>
                  {resultados.size === 1
                    ? '1 ajuste encontrado'
                    : `${resultados.size} ajustes encontrados`}
                </output>
                {busca || assunto || (compacto && mostrarTodos) ? (
                  <Botao
                    peso="secundario"
                    aoAtivar={() => {
                      definirAtalho(null);
                      definirBusca('');
                      definirAssunto('');
                      definirMostrarTodos(false);
                    }}
                  >
                    {busca || assunto ? 'Limpar filtros' : 'Voltar aos assuntos'}
                  </Botao>
                ) : null}
              </div>
            ) : null}
            {escolherAssunto ? (
              <div className="configuracao-assuntos">
                {grupos.map((grupo) => (
                  <Botao key={grupo} aoAtivar={() => definirAssunto(grupo)}>
                    {grupo}
                  </Botao>
                ))}
                <Botao peso="discreto" aoAtivar={() => definirMostrarTodos(true)}>
                  Ver todos os ajustes
                </Botao>
              </div>
            ) : null}
            {resultados.size === 0 ? (
              <EstadoVazio titulo="Nenhum ajuste corresponde à busca. Tente outro termo ou limpe os filtros." />
            ) : null}
            <ul
              hidden={escolherAssunto || resultados.size === 0}
              className="configuracao-ajustes"
              aria-label="Ajustes do sistema"
              key={`ajustes-${String(tela.geracao)}`}
            >
              {tela.itens.map((item) => (
                <li key={item.chave} hidden={!resultados.has(item.chave)}>
                  <details className="configuracao-detalhes" open={!compacto}>
                    <summary>
                      <span>{item.rotulo}</span>
                      <span className="configuracao-resumo">{resumoDoValor(item)}</span>
                    </summary>
                    <Ajuste
                      item={item}
                      bloqueado={tela.carregando}
                      mudouNoServidor={tela.mudaram.has(item.chave)}
                      nomeDoUsuario={nomeDoUsuario}
                      aoAlterar={(sujo) => {
                        if (sujo) sujos.current.add(item.chave);
                        else sujos.current.delete(item.chave);
                      }}
                      aoPedirAtual={() => conciliar(item.chave)}
                      aoGravar={async (valor) => {
                        const atualizado = await servicoRef.current.gravar({
                          configuracao_chave: item.chave,
                          valor,
                          versao_esperada: item.versao,
                        });
                        if (!ativa.current || acessoRecusado.current) return;
                        sujos.current.delete(item.chave);
                        definirTela((anterior) => {
                          const mudaram = new Set(anterior.mudaram);
                          mudaram.delete(item.chave);
                          return {
                            ...anterior,
                            mudaram,
                            itens: anterior.itens.map((atual) =>
                              atual.chave === atualizado.chave && atual.versao <= atualizado.versao
                                ? atualizado
                                : atual,
                            ),
                            status: `“${atualizado.rotulo}” salvo.`,
                          };
                        });
                        await conciliar();
                      }}
                    />
                    {item.chave === 'ffcm.agenda_google.espelho_ativo' &&
                    servico.agendaInstitucional ? (
                      <ConexaoAgendaInstitucional
                        servico={servico.agendaInstitucional}
                        habilitada={item.valor === true}
                      />
                    ) : null}
                  </details>
                </li>
              ))}
            </ul>
          </>
        )}
      </MolduraTela>
    </div>
  );
}

function ConexaoAgendaInstitucional({
  servico,
  habilitada,
}: {
  servico: NonNullable<ServicoConfiguracaoSistema['agendaInstitucional']>;
  habilitada: boolean;
}) {
  const [status, definirStatus] = useState('Consultando a conexão com o Google Agenda…');
  const [resumo, definirResumo] = useState<EstadoAgendaEspelho | null>(null);
  const [ocupada, definirOcupada] = useState(true);
  const tela = useRef<AbortSignal | null>(null);
  useLayoutEffect(() => {
    const controle = new AbortController();
    tela.current = habilitada ? controle.signal : null;
    definirOcupada(true);
    definirResumo(null);
    definirStatus('Consultando a conexão com o Google Agenda…');
    void servico.consultar(controle.signal).then(
      (atual) => {
        if (controle.signal.aborted) return;
        definirResumo(atual);
        definirStatus(
          atual.conectada
            ? 'Consentimento da agenda@ registrado.'
            : 'Conta institucional ainda desconectada.',
        );

        definirOcupada(false);
      },
      () => {
        if (controle.signal.aborted) return;
        definirStatus(
          'Não foi possível consultar a conexão. Recarregue os ajustes ou tente conectar a conta.',
        );
        definirOcupada(false);
      },
    );
    return () => controle.abort();
  }, [servico, habilitada]);

  async function conectar() {
    const sinal = tela.current;
    if (!habilitada || !sinal || sinal.aborted || ocupada) return;
    definirOcupada(true);
    definirStatus('Abrindo o consentimento do Google…');
    try {
      const destino = await servico.conectar(sinal);
      // A navegação pode desmontar os ajustes enquanto o consentimento está em trânsito.
      if (!sinal.aborted) window.location.assign(destino);
    } catch {
      if (sinal.aborted) return;
      definirStatus('Não foi possível abrir o consentimento. Tente novamente.');
      definirOcupada(false);
    }
  }

  const instante = resumo?.mais_antiga_em ? instanteLegivel(resumo.mais_antiga_em) : null;
  const despacho = resumo?.despacho;
  const momentoDespacho = resumo?.despacho_em ? instanteLegivel(resumo.despacho_em) : null;
  const mensagens: Record<NonNullable<EstadoAgendaEspelho['despacho']>, string> = {
    aguardando_edge: 'Aguardando o primeiro processamento.',
    ok: 'Último despacho confirmado.',
    falhas_na_fila: 'O último despacho encontrou itens pendentes de retentativa.',
    refresh_falhou: 'A autorização da agenda@ precisa ser conferida.',
    edge_falhou: 'O serviço de sincronização falhou.',
    cron_sem_configuracao: 'O agendamento precisa de configuração.',
    cron_falhou: 'O agendamento falhou.',
    transporte_falhou: 'O agendamento não recebeu confirmação do serviço.',
    sem_credencial: 'A credencial da agenda@ está indisponível.',
  };
  return (
    <div className="grid justify-items-start gap-2 px-4 pb-4">
      <output>{status}</output>
      {instante && resumo ? (
        <p>
          {resumo.pendentes} suspensões ou reconciliações pendentes. A mais antiga começou em{' '}
          {instante}.
        </p>
      ) : null}
      {despacho ? (
        <p>
          {mensagens[despacho]} {momentoDespacho ? `Registrado em ${momentoDespacho}.` : null}
        </p>
      ) : null}
      {habilitada ? (
        <Botao disabled={ocupada} aoAtivar={() => void conectar()}>
          {resumo?.conectada ? 'Renovar conexão da agenda@' : 'Conectar agenda@'}
        </Botao>
      ) : null}
    </div>
  );
}

function Ajuste({
  item,
  bloqueado,
  mudouNoServidor,
  nomeDoUsuario,
  aoAlterar,
  aoPedirAtual,
  aoGravar,
}: {
  item: ConfiguracaoSistema;
  bloqueado: boolean;
  mudouNoServidor: boolean;
  nomeDoUsuario?: (usuarioId: string) => string | undefined;
  aoAlterar: (sujo: boolean) => void;
  aoPedirAtual: () => Promise<boolean>;
  aoGravar: (valor: ValorConfiguracao) => Promise<void>;
}) {
  const tipo = tipoConfiguracaoSchema.parse(item.tipo);
  const [salvando, definirSalvando] = useState(false);
  const [aviso, definirAviso] = useState('');
  const [erroCampo, definirErroCampo] = useState('');
  /** Conflito de versão ou resultado desconhecido: oferece conferir o valor atual. */
  const [conferir, definirConferir] = useState(false);
  const [conferindo, definirConferindo] = useState(false);
  const [revisaoCampo, definirRevisaoCampo] = useState(0);
  const [ligado, definirLigado] = useState(item.valor === true);
  const restaurarFoco = useRef(false);
  const areaDeTexto = useAreaTextoCrescente();
  // Nova versão aplicada a este ajuste (salvo ou valor atual pedido): o controle remonta com
  // o valor do servidor e o foco volta a ele se tinha saído com a remontagem.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reage só à troca de versão.
  useEffect(() => {
    definirLigado(item.valor === true);
    definirErroCampo('');
    if (!restaurarFoco.current) return;
    restaurarFoco.current = false;
    // Só restaura foco perdido pela remontagem. A pessoa pode ter passado a outro ajuste.
    if (document.activeElement === document.body) document.getElementById(identificador)?.focus();
  }, [item.versao, revisaoCampo]);
  const identificador = idCampoAjuste(item.chave);
  const faixa = faixaDoItem(item);
  const membro = chaveMembroAcolhimento.test(item.chave);
  const publicado =
    membro && Array.isArray(item.valor) && item.valor[0] === 'autorizacao_externa_confirmada';
  const textoPendente =
    chaveTextoAcolhimento.test(item.chave) &&
    typeof item.valor === 'string' &&
    !textoProntoAcolhimento(item.valor);
  const roteiro = item.chave === chaveRoteiroAnamnese && tipo === 'lista';
  const [editandoRoteiro, definirEditandoRoteiro] = useState(false);
  const ajuda = [
    roteiro
      ? 'Escolha uma pergunta e confira a prévia. A edição só entra em uso após salvar.'
      : item.descricao,
    tipo === 'lista' && !roteiro && !membro && 'Escreva uma opção por linha.',
    faixa,
  ]
    .filter(Boolean)
    .join(' ');
  // Um rótulo visível por controle (SC-VIS-024-A): o título do ajuste é o `<label>`.
  const descritores = [
    ajuda ? `${identificador}-ajuda` : '',
    `${identificador}-erro`,
    `${identificador}-autoria`,
  ]
    .filter(Boolean)
    .join(' ');
  const comuns = {
    id: identificador,
    name: 'valor',
    'aria-describedby': descritores,
    'aria-invalid': erroCampo ? true : undefined,
  } as const;
  const opcoesConhecidas = tipo === 'texto' && item.opcoes && item.opcoes.length > 0;
  // Valor atual fora do catálogo não é descartado em silêncio: ele aparece marcado,
  // para a pessoa ver o que está valendo antes de trocar.
  const foraDaLista =
    opcoesConhecidas && typeof item.valor === 'string' && !item.opcoes?.includes(item.valor)
      ? item.valor
      : null;
  const original = textoDoValor(item.valor);

  const marcarAlteracao = (controle: ControleConfiguracao) => {
    const atual =
      tipo === 'booleano' ? String((controle as HTMLInputElement).checked) : controle.value;
    aoAlterar(atual !== original);
    if (erroCampo) definirErroCampo('');
  };

  const salvar = (valor: ValorConfiguracao | undefined, controle: ControleConfiguracao) => {
    if (salvando || bloqueado || conferir || conferindo || editandoRoteiro) return;
    // Chave com faixa guarda inteiro: só dígitos. `Number` leria "1.000" como 1, "1e1" como
    // 10 e "0x1F" como 31, todos dentro da faixa e diferentes do que a pessoa quis.
    if (
      tipo === 'numero' &&
      (typeof item.minimo === 'number' || typeof item.maximo === 'number') &&
      !/^-?\d+$/.test(controle.value.trim())
    ) {
      definirErroCampo(
        controle.value.trim()
          ? 'Use um número inteiro, sem vírgula.'
          : 'Confira o valor informado.',
      );
      definirAviso('');
      controle.focus();
      return;
    }
    if (item.chave === chaveRoteiroAnamnese) {
      const erro = erroDoRoteiro(controle.value);
      if (erro) {
        controle.closest('details')?.setAttribute('open', '');
        definirErroCampo(erro);
        definirAviso('');
        controle.focus();
        return;
      }
    }
    if (valor === undefined || !valorCompativel(tipo, valor)) {
      definirErroCampo(
        membro
          ? 'Preencha nome, função e foto. Confirme a autorização antes de publicar.'
          : tipo === 'lista'
            ? 'Escreva pelo menos uma opção, uma por linha.'
            : 'Confira o valor informado.',
      );
      definirAviso('');
      controle.focus();
      return;
    }
    if (typeof valor === 'number') {
      const { minimo, maximo } = item;
      if (
        (typeof minimo === 'number' && valor < minimo) ||
        (typeof maximo === 'number' && valor > maximo)
      ) {
        definirErroCampo(faixa);
        definirAviso('');
        controle.focus();
        return;
      }
    }
    definirErroCampo('');
    definirConferir(false);
    definirSalvando(true);
    definirAviso('Salvando…');
    restaurarFoco.current = true;
    void aoGravar(valor)
      .then(() => {
        definirAviso('Salvo.');
      })
      .catch((erro: unknown) => {
        restaurarFoco.current = false;
        const codigo =
          erro && typeof erro === 'object' && 'codigo' in erro ? String(erro.codigo) : '';
        // Recusa confirmada é diferente de resultado desconhecido: sem resposta, o ajuste pode
        // ter sido gravado, e a pessoa confere antes de reenviar. O servidor ainda protege
        // pela versão esperada.
        const desconhecido =
          codigo !== 'conflito_versao' && codigo !== 'sem_permissao' && resultadoIncerto(erro);
        if (codigo === 'conflito_versao' || desconhecido) definirConferir(true);
        definirAviso(
          codigo === 'conflito_versao'
            ? 'Alguém alterou este ajuste enquanto você editava. Veja o valor atual e tente de novo.'
            : codigo === 'sem_permissao'
              ? 'Sua conta não pode alterar esta configuração.'
              : desconhecido
                ? 'Não foi possível confirmar se o ajuste foi salvo. Veja o valor atual antes de enviar de novo.'
                : 'O ajuste foi recusado. Confira o valor informado.',
        );
        if (codigo !== 'conflito_versao' && codigo !== 'sem_permissao' && !desconhecido) {
          definirErroCampo('Confira o valor informado.');
          controle.focus();
        }
      })
      .finally(() => definirSalvando(false));
  };

  const enviar = (formulario: HTMLFormElement) => {
    const controle = formulario.elements.namedItem('valor') as ControleConfiguracao | null;
    if (controle)
      salvar(membro ? lerMembroAcolhimento(formulario) : lerCampo(tipo, controle), controle);
  };

  const controle = roteiro ? (
    <EditorRoteiroAnamnese
      id={identificador}
      original={original}
      descritores={descritores}
      bloqueado={salvando || bloqueado || conferir || conferindo}
      erro={Boolean(erroCampo)}
      aoEditar={(texto, editando, simulacao) => {
        definirEditandoRoteiro(editando);
        aoAlterar((editando && !simulacao) || texto !== original);
        definirErroCampo('');
        definirAviso('');
      }}
    />
  ) : membro ? (
    <CamposEquipeAcolhimento
      item={item}
      id={identificador}
      descritores={descritores}
      invalido={Boolean(erroCampo)}
      bloqueado={salvando || bloqueado || conferindo}
      aoAlterar={() => {
        aoAlterar(true);
        definirErroCampo('');
      }}
    />
  ) : tipo === 'booleano' ? (
    <span className="configuracao-interruptor">
      <input
        {...comuns}
        type="checkbox"
        className="h-5 w-5 flex-none accent-primaria"
        defaultChecked={item.valor === true}
        disabled={salvando}
        onChange={(evento) => {
          definirLigado(evento.currentTarget.checked);
          marcarAlteracao(evento.currentTarget);
        }}
      />
      <span aria-hidden="true">{ligado ? 'Ativado' : 'Desativado'}</span>
    </span>
  ) : tipo === 'numero' ? (
    <input
      {...comuns}
      // Texto, e não `number`: o campo numérico do navegador descarta a vírgula e "7,5"
      // chegava como 75 (item 35, defeito A2). `lerCampo` converte e `salvar` confere a
      // faixa do catálogo (migration `20261128100000`), que o banco recusa de novo.
      type="text"
      inputMode={
        typeof item.minimo === 'number' || typeof item.maximo === 'number' ? 'numeric' : 'decimal'
      }
      autoComplete="off"
      className={classesCampo(Boolean(erroCampo), 'configuracao-controle-curto')}
      defaultValue={original}
      readOnly={salvando}
      onChange={(evento) => marcarAlteracao(evento.currentTarget)}
    />
  ) : opcoesConhecidas ? (
    <SelecaoAprimorada
      {...comuns}
      aria-labelledby={`${identificador}-rotulo`}
      defaultValue={original}
      disabled={salvando}
      onChange={(evento) => marcarAlteracao(evento.currentTarget)}
    >
      {foraDaLista === null ? null : (
        <option value={foraDaLista}>{`${foraDaLista} (fora da lista atual)`}</option>
      )}
      {(item.opcoes ?? []).map((opcao) => (
        <option key={opcao} value={opcao}>
          {opcao}
        </option>
      ))}
    </SelecaoAprimorada>
  ) : tipo === 'texto' ? (
    <input
      {...comuns}
      type="text"
      maxLength={600}
      className={classesCampo(Boolean(erroCampo))}
      defaultValue={original}
      readOnly={salvando}
      onChange={(evento) => marcarAlteracao(evento.currentTarget)}
    />
  ) : (
    <textarea
      {...comuns}
      ref={areaDeTexto}
      rows={4}
      placeholder="Uma opção por linha"
      className={classesAreaTexto(Boolean(erroCampo))}
      defaultValue={original}
      readOnly={salvando}
      onChange={(evento) => marcarAlteracao(evento.currentTarget)}
    />
  );

  return (
    <Formulario aoEnviar={enviar} noValidate className="configuracao-ajuste">
      <div className="configuracao-ajuste-contexto">
        {membro ? (
          <h3>{item.rotulo}</h3>
        ) : (
          <label id={`${identificador}-rotulo`} htmlFor={identificador}>
            {item.rotulo}
          </label>
        )}
        {textoPendente ? <p>A preencher</p> : null}
        <div className="configuracao-vigente">
          <strong>
            {item.atualizado_por_usuario_id || item.versao !== 1 ? 'Valor salvo' : 'Valor original'}
          </strong>
          <span>{resumoDoValor(item)}</span>
        </div>
        {ajuda ? <p id={`${identificador}-ajuda`}>{ajuda}</p> : null}
      </div>
      <div className="configuracao-ajuste-controle">
        {/* O controle é não controlado: remontá-lo pela versão aplica o valor do servidor. */}
        <Fragment key={`${item.versao}-${revisaoCampo}`}>{controle}</Fragment>
        <p id={`${identificador}-erro`} className="configuracao-ajuste-erro">
          {erroCampo}
        </p>
        <p id={`${identificador}-autoria`} className="configuracao-ajuste-autoria">
          {autoriaDoItem(item, nomeDoUsuario)}
        </p>
        {mudouNoServidor ? (
          <p className="configuracao-ajuste-autoria">
            Este ajuste mudou no servidor enquanto você editava; ao salvar, a versão será conferida.
          </p>
        ) : null}
        <div className="configuracao-ajuste-acoes">
          <Botao
            peso="principal"
            tipo="submit"
            salvando={salvando}
            disabled={conferir || conferindo || editandoRoteiro}
            aria-disabled={bloqueado || conferir || conferindo || editandoRoteiro}
          >
            {membro ? 'Publicar integrante' : 'Salvar'}
          </Botao>
          {publicado ? (
            <Botao
              peso="secundario"
              disabled={salvando || bloqueado || conferir || conferindo}
              aoAtivar={() => {
                const controle = document.getElementById(identificador) as HTMLInputElement | null;
                if (controle) salvar(['retirado'], controle);
              }}
            >
              Retirar da galeria
            </Botao>
          ) : null}
          {conferir || mudouNoServidor ? (
            <Botao
              peso="secundario"
              disabled={salvando || conferindo || bloqueado}
              aoAtivar={() => {
                definirAviso('Consultando o valor atual…');
                definirConferindo(true);
                void aoPedirAtual().then((confirmado) => {
                  definirConferindo(false);
                  if (confirmado) {
                    restaurarFoco.current = true;
                    definirRevisaoCampo((anterior) => anterior + 1);
                    definirConferir(false);
                    definirAviso('Valor atual carregado.');
                    return;
                  }
                  restaurarFoco.current = false;
                  definirAviso('Não foi possível consultar o valor atual. Tente de novo.');
                });
              }}
            >
              Ver valor atual
            </Botao>
          ) : null}
          <ConfirmacaoGravacao
            salvo={aviso === 'Salvo.'}
            className={salvando ? 'sr-only' : 'configuracao-ajuste-aviso'}
          >
            {aviso}
          </ConfirmacaoGravacao>
        </div>
      </div>
    </Formulario>
  );
}
