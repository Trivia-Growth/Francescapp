import { nomeExibicao } from './rotulo-exibicao.js';
import { lerRoteiroAnamnese } from '../packages/contracts/src/roteiro-anamnese.js';
import {
  PASSOS_CADASTRO,
  atribuicaoInicialDoRepasse,
  passoDaAnamnese,
  passoPreAnamnese,
  progressoCadastro,
  roteiroConfiguradoDoGuia,
  resumirProgressoCadastro,
  secaoDoCadastroGuiado,
  secaoDoPassoCadastro,
  secaoInicialCadastroGuiado,
  type EvidenciasCadastro,
  type PassoGuia,
  type ProgressoCadastro,
} from './cadastro-guiado.js';
import type { EncerrarTurnoDoHoje } from './hoje-profissional.js';
import { assinaturaTelaLista, chaveTelaLista } from './tela-lista-chave.js';
import { mostraRelatosPortal } from './relatos-portal-acesso.js';
import type { AcessoPortalFamilia } from './portal-familia.js';
import { RevisaoPlanoAssincrona } from './revisao-plano-assincrona.js';
import { LembretesRelatorioAssincronos } from './relatorio-mensal-assincrona.js';
/// <reference types="vite/client" />

import {
  createElement,
  createRef,
  Fragment,
  lazy,
  Suspense,
  type ReactElement,
  type ComponentProps,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  type CanalConvite,
  criarPedidoConviteFamiliar,
  criarServicoConviteFamiliaHttp,
  lerDestinoConviteFamiliar,
  lerEntradaFamiliarDoConvite,
  lerProvaDeEntradaFamiliar,
  mensagemEnvioConvite,
  mensagemFalhaConvite,
  mensagemLinkConvite,
} from './servico-convite-familia-http.js';
import { criarServicoAcessosHttp } from './servico-acessos-http.js';
import { type ComandoLoginInterno, TelaLoginInterno } from './login-interno.js';
import { iniciarAcao } from './esqueleto.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import type {
  CriarPaciente,
  PacienteEdicao,
  PacienteLista,
} from '../packages/contracts/src/cadastro.js';
import type { sessaoNativaSchema } from '../packages/contracts/src/identidade.js';
import {
  aoEsquecerSessao,
  ClienteFFCM,
  type ConsultaListaCasos,
  exigeNovoAcesso,
  FalhaApi,
  ligarRenovacaoSessao,
  mensagemFalha,
  prepararListaCasos,
  resultadoIncerto,
  semPermissao,
  semRespostaDaRede,
} from './api.js';
import { lerCadastro } from './cadastro.js';
import { CamposCasoNovo, type ComandoCamposCasoNovo } from './campos-caso-novo.js';
import { criarCicloCadastro, type ReciboCadastro } from './ciclo-cadastro.js';
import { criarServicoPlanoHttp } from './servico-plano-http.js';
import {
  criarServicoEstadoEmocionalHttp,
  criarServicoModeloFormularioHttp,
  criarServicoPapelDeclaradoHttp,
} from './servico-catalogo-administrado-http.js';
import type { ServicoTarefasCuidado } from './tarefas-cuidado.js';
import type { CatalogoEquipe } from './selecao-profissional.js';
import { correspondeBuscaPacienteLocal } from './busca-pacientes-local.js';
import {
  ACESSO_NEGADO_SECAO,
  consumirAberturaPeloAviso,
  esquecerAberturaPeloAviso,
  SECOES_DE_GESTAO,
  secaoAguardaGestao,
  destinosPrimarios,
  hashFicha,
  lerRotaFicha,
  secaoConhecidaDaFicha,
  type AcaoFichaEquipe,
  type Ficha,
  type PacienteFicha,
  type SecaoFicha,
} from './ficha-paciente.js';
import { EditorFotoPerfil } from './foto-perfil.js';
import { secaoInicialDaFicha, TelaFicha } from './ficha.js';
import { criarServicoSaudeHttp } from './servico-saude-http.js';
import { criarServicoEncaminhamentosHttp } from './servico-encaminhamentos-http.js';
import { criarServicoOrientacoesHttp } from './servico-orientacoes-http.js';
import { criarServicoDocumentoPacienteHttp } from './servico-documento-paciente-http.js';
import { documentoRedeCuidadoSchema } from '../packages/contracts/src/rede-cuidado.js';
import { documentoContextoCuidadoSchema } from '../packages/contracts/src/contexto-cuidado.js';
import { criarServicoPlanoCriseHttp } from './servico-plano-crise-http.js';
import { criarServicoHabilitacaoPlanoCriseHttp } from './servico-habilitacao-plano-crise-http.js';
import { criarServicoSubstituicaoCmHttp } from './servico-substituicao-cm-http.js';
import { criarServicoFinanceiroHttp } from './servico-financeiro-http.js';
import { criarAudienciaFinanceira } from './financeiro-audiencia.js';
import './turno-execucao.css';
import type { ConversaoEmTarefa } from './diario.js';
import { consultarDisponibilidadeDiario, criarServicoDiarioHttp } from './servico-diario-http.js';
import { botao } from './ponte/botao-imperativo.js';
import { desenharIndiceAdministracao } from './indice-administracao.js';
import { esquecerRetomada, retomadaFinanceiro } from './retomada-administracao.js';
import { EsperaComForma } from './componentes/ui/espera-com-forma.js';
import { classesBotao } from './componentes/ui/botao.js';
import { classesCampo } from './componentes/ui/campo.js';
import { criarServicoLinhaTempoHttp } from './servico-linha-tempo-http.js';
import { etapaCasoEquipeSchema } from '../packages/contracts/src/etapas-caso.js';
import {
  criarTelaFichaSobDemanda,
  lerAberturaFichaProfissional,
  planejarAberturaFicha,
  type TelaFichaSobDemanda,
} from './tela-ficha-cliente.js';
import { criarServicoExportacaoHttp } from './servico-exportacao-http.js';
import {
  consultarDisponibilidadeDocumentos,
  criarServicoDocumentosHttp,
} from './servico-documentos-http.js';
import { criarServicoPendenciasHttp } from './servico-pendencias-http.js';
import { desativarCascaOffline, limparAparelho, registrarCascaOffline } from './casca-offline.js';
import { iniciarAtualizacaoCasca } from './atualizacao-casca.js';
import { AvisoAtualizacao } from './aviso-atualizacao.js';
import { escutarAberturaDeAviso, type ServicoAvisosAparelho } from './avisos-aparelho.js';
import {
  anteciparDnsGoogle,
  consumirTemposLoginGoogle,
  marcarCliqueGoogle,
  marcarInicioGoogle,
  marcarRetornoGoogle,
  marcarSessaoGooglePronta,
} from './tempos-login-google.js';
import { criarServicoAvisosHttp } from './servico-avisos-http.js';
import { criarServicoAuditoriaHttp } from './servico-auditoria-http.js';
import { criarServicoRegrasAtendimentoHttp } from './servico-regras-atendimento-http.js';
import { gravarRota, iniciarCasca, lerRota, resolverEntradaFamiliar } from './casca-react.js';
import type { DestinoCasca, EstadoNavegacao } from './navegacao-casca.js';
import {
  type PropsHomeProfissional,
  type PropsPainelAgenda,
  TelaHomeProfissional,
} from './home-profissional.js';
import type { PropsHoje } from './hoje-profissional-vinculo.js';
import { PainelMeusCasos } from './meus-casos.js';
import { BotaoDarAcessoCm } from './dar-acesso-cm.js';
import type { CasoEscolhido } from './dar-acesso-execucao.js';
import {
  gereOCaso,
  type MeusCasos,
  type PapelMeuCaso,
} from '../packages/contracts/src/meus-casos.js';
import { type ServicoCentral, TelaCentralAdministradora } from './central-administradora.js';
import type { OrigemFocoCarteira } from './telas/lista-pacientes.js';
import { chaveDesconexaoAgenda, lerPedidoDesconexao } from './agenda-desconexao-local.js';
import { criarServicoSolicitacaoTitularHttp } from './servico-solicitacao-titular-http.js';
import { criarServicoSegredosIntegracoesHttp } from './servico-segredos-integracoes-http.js';
import {
  consultarDisponibilidadeTranscricao,
  criarServicoTranscricaoHttp,
} from './servico-transcricao-http.js';
import { bloquearDialogosDaSessao } from './bloqueio-dialogos-sessao.js';
import { cancelarConfirmacoes, confirmar } from './confirmacao.js';
import type { FiltrosCarteira, ResumoCarteira } from '../packages/contracts/src/cadastro.js';
import { criarCatalogoResponsaveis, type ResponsavelOpcao } from './acompanhamento-caso.js';
import { type CatalogoResponsaveis, criarEquipePorSessao } from './catalogo-equipe.js';
import type { PropsResumoCarteira } from './resumo-carteira.js';
import {
  type AtalhoCaso,
  atalhoDaRota,
  atalhosCaso,
  atalhosDoPerfil,
  rotaSeletor,
  ROTA_PENDENCIAS,
  ROTA_REVISOES,
  type RotaAcompanhamento,
  rotaAcompanhamento,
  filtroAcompanhamento,
} from './atalhos-caso.js';
import { assinarRota, ROTA_FINANCEIRO, rotaDoFinanceiro } from './navegacao-financeiro.js';
import { esquecerContagens } from './componentes/ui/numero-contado.js';
import { cancelarTransicao, comTransicao } from './transicao-telas.js';

function elemento<T extends HTMLElement>(id: string): T {
  const encontrado = document.getElementById(id);
  if (!encontrado) throw new Error('Elemento da interface indisponível.');
  return encontrado as T;
}

ligarRenovacaoSessao(import.meta.env.VITE_FFCM_RENOVACAO_SESSAO === 'true');
const api = new ClienteFFCM(atualizarCarteiraAposGravacao);
const lembretesDaSessao = (sessionId: string) =>
  createElement(
    Fragment,
    { key: sessionId },
    createElement(RevisaoPlanoAssincrona, { api }),
    createElement(LembretesRelatorioAssincronos, { api }),
  );
/** J13 (FR-111): tour de primeiro acesso. Carregado sob demanda, depois da entrada. */
let controleTour: Promise<import('./tour-montagem.js').ControleTour> | null = null;
function iniciarTour(atual: { session_id: string; usuario: { id: string } }): void {
  controleTour ??= import('./tour-montagem.js').then((m) => m.criarControleTourNoCorpo());
  void controleTour.then((controle) =>
    controle.iniciar(`${atual.usuario.id}|${atual.session_id}`, {
      usuario: atual.usuario.id,
      servico: {
        consultar: (sinal) => api.consultarTour(sinal),
        marcar: (acao, sinal) => api.marcarTour(acao, sinal),
      },
      irPara: (hash) => {
        window.location.hash = hash;
      },
    }),
  );
}
function encerrarTour(): void {
  void controleTour?.then((controle) => controle.encerrar());
}

/** Item 36: convite para receber avisos neste aparelho. Carregado sob demanda, depois da entrada. */
let controleConviteAvisos: Promise<
  import('./convite-avisos-aparelho.js').ControleConviteAvisos
> | null = null;
const servicoAvisosAparelho: ServicoAvisosAparelho = (pedido, sinal) =>
  api.avisosAparelho(pedido, sinal);
function iniciarConviteAvisos(atual: {
  session_id: string;
  usuario: { id: string; perfil: string };
}): void {
  const destino = document.getElementById('casca-convite-avisos');
  if (!destino) return;
  controleConviteAvisos ??= import('./convite-avisos-aparelho.js').then((m) =>
    m.criarControleConviteAvisos(destino),
  );
  void controleConviteAvisos.then((controle) =>
    controle.iniciar(
      `${atual.usuario.id}|${atual.session_id}`,
      atual.usuario.perfil,
      servicoAvisosAparelho,
    ),
  );
}
function encerrarConviteAvisos(): void {
  void controleConviteAvisos?.then((controle) => controle.encerrar());
}

const centralDaApi: ServicoCentral = {
  atencao: (consulta, sinal) => api.consultarAtencaoOperacao(consulta, sinal),
  indicadores: (sinal) => api.consultarIndicadoresOperacao(sinal),
};

/* Leituras guardadas por sessão (TanStack, `consultas.ts`) para as telas principais.
 * Diagnóstico de 01/12/2026: cada tela ficava 3 rodadas em série atrás de "carregando", e
 * "Seu dia" e a Equipe repetiam a mesma consulta do início da sessão. Com a leitura
 * compartilhada, duas consultas iguais em voo viram um GET só, e a volta a uma tela mostra o
 * que já foi lido (até 60 s, decisão do dono em 01/12/2026) enquanto relê — `staleTime: 0`
 * continua: nada deixa de ir ao servidor. O módulo é buscado em paralelo com a abertura, fora
 * do pacote inicial, como antes. */
const RETENCAO_LEITURA_MS = 60_000;
/** Janela em que uma leitura NÃO clínica é entregue sem nova ida ao servidor (item 5 do plano
 *  de otimização de 03/12/2026, como no Sinérgica): equipe, sondagens de disponibilidade e a
 *  configuração. Dado clínico nunca usa: continua no "mostra o guardado e relê" de 60 s
 *  decidido em 01/12. Quem autoriza continua sendo o servidor, a cada pedido; isto só poupa a
 *  releitura de menus, catálogos e sondagens. O descarte por identidade de `consultas.ts`
 *  vale igual. */
const NOVIDADE_NAO_CLINICA_MS = 30_000;

/** A primeira página da equipe (concessões), numa chave só para a casca, a Visão e a tela de
 *  Equipe (`RECURSO_EQUIPE`); leituras simultâneas viram um GET. Quem aceita o lido há menos
 *  de 30 s passa `NOVIDADE_NAO_CLINICA_MS`. */
function lerPrimeiraPaginaDaEquipe(staleTime = 0) {
  return lerGuardado(
    ['admin', 'equipe'],
    () => api.listarProfissionais(undefined),
    RETENCAO_LEITURA_MS,
    undefined,
    false,
    staleTime,
  );
}
let modConsultas: typeof import('./consultas.js') | undefined;
const carregandoConsultas = import('./consultas.js').then((modulo) => {
  modConsultas = modulo;
  return modulo;
});

/* F4 do diagnóstico de 01/12/2026: o CÓDIGO da seção começa a descer no gesto (ponteiro
 * sobre a linha da carteira ou a aba da ficha, toque, foco), antes do clique terminar. Só
 * módulos: nenhuma leitura de dado sai antes de a pessoa abrir a tela (decisão de
 * 01/12/2026 — pré-carregar leitura criaria acesso registrado que ninguém fez). */
const modulosDaSecao: Record<string, () => Promise<unknown>> = {
  visao: () => import('./visao-caso.js'),
  diario: () => import('./diario.js'),
  plano: () => import('./plano-cuidado.js'),
  pendencias: () => import('./pendencias-caso.js'),
  'linha-tempo': () => import('./linha-tempo.js'),
  anamnese: () => import('./anamnese.js'),
  saude: () => import('./saude.js'),
  documentos: () => import('./documentos-caso.js'),
  orientacoes: () => import('./orientacoes.js'),
  dados: () => import('./secao-dados-familiar.js'),
};

function precarregarSecao(secao: string): void {
  void modulosDaSecao[secao]?.().catch(() => undefined);
}

/* Carregamento progressivo (Orca 29): a mesma regra de F4 para os destinos da navegação. O
 * gesto sobre "Agenda" ou uma área administrativa desce só o código da tela, que antes só
 * começava depois do clique; nenhuma leitura de dado sai antes de a tela abrir. "Casos" já tem
 * a sua intenção (`aoIntencaoCarteira`). */
const modulosDaRota: Record<string, () => Promise<unknown>> = {
  '#agenda': () => import('./agenda-operacao.js'),
  '#administracao/financeiro': () => import('./financeiro.js'),
  '#administracao/configuracao': () => import('./configuracao-sistema.js'),
  '#administracao/equipe': () => import('./concessao-equipe.js'),
  '#administracao/auditoria': () => import('./auditoria.js'),
};

function aoIntencaoDeAbrir(evento: Event): void {
  const atual = sessao;
  if (!atual || !(evento.target instanceof Element)) return;
  // Passar o dedo por cima não é intenção; o ponteiro do mouse sobre a linha é.
  if (evento.type === 'pointerover' && (evento as { pointerType?: string }).pointerType !== 'mouse')
    return;
  const alvo = evento.target;
  const aba = alvo.closest('[id^="ficha-aba-"]');
  const link = alvo.closest<HTMLAnchorElement>('a[href^="#paciente/"]');
  const rota = link ? lerRotaFicha(link.getAttribute('href') ?? '') : null;
  const destino = alvo.closest('a[href^="#"]')?.getAttribute('href');
  if (aba) precarregarSecao(aba.id.slice('ficha-aba-'.length));
  else if (rota) precarregarSecao(rota.secao ?? 'visao');
  else if (destino && Object.hasOwn(modulosDaRota, destino))
    void modulosDaRota[destino]?.().catch(() => undefined);
  // A linha da carteira abre a seção inicial da ficha: Visão para a equipe, Dados para a família.
  else if (alvo.closest('[data-paciente-id]'))
    precarregarSecao(atual.usuario.perfil === 'familia' ? 'dados' : 'visao');
}
for (const tipo of ['pointerover', 'pointerdown', 'focusin'])
  document.addEventListener(tipo, aoIntencaoDeAbrir, { capture: true, passive: true });

let intencaoCarteira: { atalho: Element; controle: AbortController; prazo: number } | null = null;

function cancelarIntencaoCarteira(): void {
  if (!intencaoCarteira) return;
  clearTimeout(intencaoCarteira.prazo);
  intencaoCarteira.controle.abort();
  intencaoCarteira = null;
}

function aoIntencaoCarteira(evento: Event): void {
  if (!(evento.target instanceof Element)) return;
  const atalho = evento.target.closest('a[href="#carteira"]');
  // No toque, pointerout encerra o contato antes do foco e do clique. Só o cancelamento
  // explícito do gesto deve liberar a consulta antes que a navegação possa assumi-la.
  if (evento.type === 'pointerout' && (evento as PointerEvent).pointerType !== 'mouse') return;
  const saindo = ['focusout', 'pointerout', 'pointercancel', 'touchcancel'].includes(evento.type);
  if (saindo) {
    if (atalho !== intencaoCarteira?.atalho) return;
    const destino = (evento as FocusEvent | PointerEvent).relatedTarget;
    if (destino instanceof Node && atalho?.contains(destino)) return;
    cancelarIntencaoCarteira();
    return;
  }
  if (!atalho || destinoCasca !== 'home' || !leituraHome || patientsView.hidden) return;
  if (evento.type === 'pointerover' && (evento as PointerEvent).pointerType !== 'mouse') return;
  prepararTelaCarteira();
  if (podeUsarListaRica()) {
    prepararListaCasos();
    return;
  }
  if (intencaoCarteira?.atalho === atalho) return;
  // A entrada preserva o recorte da Carteira. Só antecipe a página padrão se for
  // a mesma que o clique vai consumir.
  if (cursores[pagina] || Object.values(filtrosCarteira).some(Boolean)) return;
  cancelarIntencaoCarteira();
  const conexao = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conexao?.saveData) return;
  const controle = new AbortController();
  const preparar = () => {
    if (controle.signal.aborted || paginaRetidaDaCarteira({})) return;
    void lerCarteira({}, controle.signal).catch((erro: unknown) => {
      if (!controle.signal.aborted && exigeNovoAcesso(erro)) acessoPerdido(erro);
    });
  };
  const prazo = evento.type === 'pointerover' ? window.setTimeout(preparar, 120) : 0;
  intencaoCarteira = { atalho, controle, prazo };
  if (!prazo) preparar();
}

for (const tipo of [
  'focusin',
  'focusout',
  'pointerover',
  'pointerout',
  'pointerdown',
  'pointercancel',
  'touchstart',
  'touchcancel',
]) {
  document.addEventListener(tipo, aoIntencaoCarteira, { capture: true, passive: true });
}

// Depois de voltar à aba, só a leitura do mesmo recorte pode reabrir sua prévia.
let recortesCarteiraConfirmados: Set<string> | undefined;

async function lerGuardado<D>(
  recurso: readonly string[],
  consultar: (sinal: AbortSignal) => Promise<D>,
  gcTime = RETENCAO_LEITURA_MS,
  sinal?: AbortSignal,
  reterEmFalhaTransitoria = false,
  /** Só para leituras não clínicas: `NOVIDADE_NAO_CLINICA_MS`. */
  staleTime = 0,
): Promise<D> {
  const identidade = api.identidadeAtual();
  if (!identidade) throw new FalhaApi('nao_autenticado', 401);
  const versao = revisao;
  const recortes = recortesCarteiraConfirmados;
  const chave = chaveDoRecurso(recurso);
  const { leituraPorSessao } = modConsultas ?? (await carregandoConsultas);
  sinal?.throwIfAborted();
  if (!sessao || versao !== revisao)
    throw new DOMException('A leitura perdeu seu escopo.', 'AbortError');
  const { consultar: ler, leitura } = leituraPorSessao(
    identidade,
    chave,
    consultar,
    gcTime,
    staleTime,
  );
  try {
    const dados = await ler(sinal);
    if (recurso[0] === 'carteira' && versao === revisao && !sinal?.aborted)
      recortes?.add(JSON.stringify(chave));
    return dados;
  } catch (erro) {
    // Falha transitória da página preserva somente a última resposta autorizada
    // da mesma chave. Cancelamento não descarta a leitura do novo consumidor.
    if (
      !sinal?.aborted &&
      erro instanceof FalhaApi &&
      (!reterEmFalhaTransitoria || exigeNovoAcesso(erro) || !resultadoIncerto(erro))
    )
      leitura.descartar();
    throw erro;
  }
}

/* Leituras antecipadas da abertura (item 2 do plano de otimização de 03/12/2026; antes F1,
 * #136, retirada no #150). Na recarga da carteira ou da ficha, a aba já sabe o id da sessão
 * e antecipa as leituras da rota junto com `/api/sessao`. O servidor autoriza cada pedido, e o cliente só
 * entrega a resposta depois de a sessão confirmada ser a do pedido
 * (`ClienteFFCM.anteciparLeitura`): nada é pintado antes de `aplicarSessao`. Recusa da
 * sessão, outra identidade ou nova entrada recusam a antecipada e `aoEsquecerSessao` a
 * descarta. Cada uma é adotada uma vez pela consulta igual da tela, em até 15 s.
 *
 * O perfil só é conhecido depois da confirmação, e a Família gerenciada entra pelo modo
 * `interno` (achado do #150: a recarga dela pedia rotas da equipe). Por isso só se antecipa
 * quando a aba já confirmou ESTA sessão como da equipe (`PERFIL_DA_SESSAO`).
 *
 *  ATENÇÃO, segurança: toda rota protegida nova incluída aqui sai com o id presumido, antes
 *  da confirmação. Ela só pode entrar com um teste no servidor provando que o id sem o cookie
 *  da sessão é recusado antes de qualquer dado
 *  (`netlify/functions/_shared/sessao-presumida-sem-cookie.test.ts`), e precisa ser uma
 *  leitura que a rota aberta faria de qualquer jeito. A única exceção são as rotas públicas
 *  que não leem sessão nem dado (os interruptores de disponibilidade de edição e de
 *  substituição em `rota-edicao-paciente.ts` e `rota-substituicao-case-manager.ts`). */
const PRAZO_PRELEITURA_MS = 15_000;
const PERFIL_DA_SESSAO = 'perfil-sessao';
const preleituras = new Map<
  string,
  { leitura: Promise<unknown>; criada: number; sessao: string | null }
>();
aoEsquecerSessao(() => {
  preleituras.clear();
  telaFichaIndisponivel = null;
  telaListaIndisponivel = null;
  telaListaCompartilhada = null;
  try {
    sessionStorage.removeItem(PERFIL_DA_SESSAO);
  } catch {
    /* Sem armazenamento não há perfil guardado. */
  }
});

/** Guarda, só para a próxima recarga desta aba, que a sessão confirmada é da equipe. Não é
 *  credencial nem autorização: só decide se vale antecipar leituras que o servidor confere. */
function lembrarPerfilDaSessao(atual: Sessao): void {
  try {
    sessionStorage.setItem(PERFIL_DA_SESSAO, `${atual.session_id}|${atual.usuario.perfil}`);
  } catch {
    /* Sem armazenamento a recarga só não antecipa. */
  }
}

/** O perfil da equipe que esta aba já confirmou para a sessão presumida, ou `null`. */
function perfilPresumidoDaEquipe(): 'administrador' | 'profissional' | null {
  const presumida = api.sessaoPresumida();
  if (!presumida || modoDeAcessoAtual() === 'familiar') return null;
  try {
    const [id, perfil] = (sessionStorage.getItem(PERFIL_DA_SESSAO) ?? '').split('|');
    return id === presumida && (perfil === 'administrador' || perfil === 'profissional')
      ? perfil
      : null;
  } catch {
    return null;
  }
}

function anteciparLeitura(recurso: readonly string[], ler: () => Promise<unknown>): void {
  const leitura = api.anteciparLeitura(ler);
  if (!leitura) return;
  // A falha é tratada por quem adotar; sem adoção, não vira rejeição solta.
  leitura.catch(() => undefined);
  preleituras.set(JSON.stringify(recurso), {
    leitura,
    criada: Date.now(),
    sessao: api.sessaoPresumida(),
  });
}

function adotarPreleitura<D>(recurso: readonly string[]): Promise<D> | undefined {
  const chave = JSON.stringify(recurso);
  const antecipada = preleituras.get(chave);
  if (!antecipada) return undefined;
  preleituras.delete(chave);
  if (Date.now() - antecipada.criada > PRAZO_PRELEITURA_MS) return undefined;
  // No modo Google a sessão confirmada pode ser outra (o cookie mudou noutra aba): a antecipada
  // da sessão presumida seria recusada e derrubaria uma sessão válida. A tela lê de novo.
  if (antecipada.sessao !== api.identidadeAtual()?.session_id) return undefined;
  return antecipada.leitura as Promise<D>;
}

/** Dispara, junto com a confirmação da sessão, as leituras que a rota aberta faria de todo
 *  modo. Sem id guardado, sem perfil da equipe confirmado nesta sessão ou fora das rotas da
 *  equipe, nada sai antes. */
function anteciparAbertura(): void {
  const perfil = perfilPresumidoDaEquipe();
  if (!perfil) return;
  const rota = lerRota();
  const carteira = rota.tipo === 'carteira' && !listaRicaHabilitada;
  // A abertura administrativa lê a ficha pelo id. A de profissional ainda usa a projeção
  // da carteira (nome e preferência), pois a edição administrativa exige outra alçada.
  if ((rota.tipo === 'ficha' && perfil === 'profissional') || carteira)
    anteciparLeitura(recursoCarteira(), () => api.listarPacientes());
  if (rota.tipo === 'carteira')
    anteciparLeitura(recursoResumoCarteira, () =>
      api.consultarResumoCarteira(new AbortController().signal),
    );
}

/** Pendências com o guardado da aba (F5): tratar ou acordar periodicidade esquece o que foi
 *  lido, para a volta não mostrar o estado anterior à gravação. */
function servicoPendenciasGuardado(): ReturnType<typeof criarServicoPendenciasHttp> {
  const servico = criarServicoPendenciasHttp(identidadeAtual);
  const versao = revisao;
  return {
    ...servico,
    tratar: async (pacienteId, tratativa) => {
      const atualizado = await servico.tratar(pacienteId, tratativa);
      if (versao === revisao) {
        atualizarCarteiraAposGravacao(pacienteId);
      }
      return atualizado;
    },
    acordar: async (pacienteId, acordo) => {
      const atualizado = await servico.acordar(pacienteId, acordo);
      if (versao === revisao) {
        atualizarCarteiraAposGravacao(pacienteId);
      }
      return atualizado;
    },
  };
}

/** Esquece o que a sessão guardou deste recurso (depois de uma gravação que o altera). */
function esquecerGuardado(recurso: readonly string[]): void {
  const identidade = api.identidadeAtual();
  if (!identidade || !modConsultas) return;
  modConsultas
    .leituraPorSessao(identidade, recurso, () => Promise.reject(new Error('sem consulta')))
    .leitura.descartar();
}

function lidoGuardado<D>(recurso: readonly string[], idadeMaximaMs?: number): D | undefined {
  const identidade = api.identidadeAtual();
  if (!identidade || !modConsultas) return undefined;
  const chave = chaveDoRecurso(recurso);
  if (
    recurso[0] === 'carteira' &&
    recortesCarteiraConfirmados &&
    !recortesCarteiraConfirmados.has(JSON.stringify(chave))
  )
    return undefined;
  return modConsultas
    .leituraPorSessao<D>(identidade, chave, () => Promise.reject(new Error('sem consulta')))
    .leitura.retida(idadeMaximaMs);
}

function chaveDoRecurso(recurso: readonly string[]): readonly string[] {
  return recurso[0] === 'carteira' && sessao ? [...recurso, assinaturaSessao(sessao)] : recurso;
}

/** A lista de pessoas e "Seu dia" compartilham leituras com a mesma projeção e página. */
function chaveFiltrosCarteira(filtros?: FiltrosCarteira): string {
  return JSON.stringify(
    Object.entries(filtros ?? {})
      .filter(([, valor]) => valor !== undefined && valor !== '')
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}

function recursoCarteira(filtros?: FiltrosCarteira, cursor?: string): string[] {
  return ['carteira', chaveFiltrosCarteira(filtros), cursor ?? ''];
}

function recursoListaCasos({ filtros, busca, cursor }: ConsultaListaCasos): string[] {
  return ['carteira', 'rica', chaveFiltrosCarteira(filtros), busca ?? '', cursor ?? ''];
}

type PaginaDaCarteira = Awaited<ReturnType<ClienteFFCM['listarPacientes']>>;
type RecorteCarteira = { filtros?: FiltrosCarteira | undefined; cursor?: string | undefined };

function lerCarteira({ filtros, cursor }: RecorteCarteira, sinal: AbortSignal) {
  return lerGuardado(
    recursoCarteira(filtros, cursor),
    (sinalConsulta) =>
      adotarPreleitura<PaginaDaCarteira>(recursoCarteira(filtros, cursor)) ??
      api.listarPacientes(cursor, filtros, sinalConsulta),
    RETENCAO_LEITURA_MS,
    sinal,
    true,
  );
}

function paginaRetidaDaCarteira({
  filtros,
  cursor,
}: RecorteCarteira): PaginaDaCarteira | undefined {
  return lidoGuardado(recursoCarteira(filtros, cursor), RETENCAO_LEITURA_MS);
}

const urlInicial = new URL(window.location.href);
let retornoInvalido = false;
const retornosFluxo = urlInicial.searchParams.getAll('fluxo');
if (retornosFluxo.length) {
  let estadoConfirmado = false;
  try {
    const esperado = sessionStorage.getItem('fluxo-google');
    retornoInvalido =
      retornosFluxo.length !== 1 ||
      !esperado ||
      !/^[A-Za-z0-9_-]{22}$/.test(esperado) ||
      retornosFluxo[0] !== esperado;
    const modo = retornoInvalido ? 'bloqueada' : 'google';
    sessionStorage.setItem('modo-acesso', modo);
    estadoConfirmado = sessionStorage.getItem('modo-acesso') === modo;
    if (!estadoConfirmado) retornoInvalido = true;
  } catch {
    retornoInvalido = true;
  }
  if (estadoConfirmado) {
    urlInicial.searchParams.delete('fluxo');
    window.history.replaceState(
      window.history.state,
      '',
      `${urlInicial.pathname}${urlInicial.search}${urlInicial.hash}`,
    );
  }
}
const falhaGoogle =
  urlInicial.pathname === '/' && urlInicial.searchParams.get('acesso') === 'indisponivel';
/** Entrou no Google, mas aquela conta não tem acesso liberado. Distinto de `indisponivel`,
 * que é falha do serviço: aqui repetir não resolve, e a tela precisa dizer isso. */
const semAutorizacaoGoogle =
  urlInicial.pathname === '/' && urlInicial.searchParams.get('acesso') === 'sem_autorizacao';
const retornoGoogle =
  retornosFluxo.length === 1 && !retornoInvalido && !falhaGoogle && !semAutorizacaoGoogle;
const temposGoogle =
  retornosFluxo.length || falhaGoogle || semAutorizacaoGoogle
    ? consumirTemposLoginGoogle()
    : undefined;
if (retornoGoogle) marcarRetornoGoogle(temposGoogle);
let medirSessaoGoogle = retornoGoogle;
if (falhaGoogle || semAutorizacaoGoogle) {
  urlInicial.searchParams.delete('acesso');
  window.history.replaceState(
    window.history.state,
    '',
    `${urlInicial.pathname}${urlInicial.search}${urlInicial.hash}`,
  );
}
const loginView = elemento('login-view');
const patientsView = elemento('patients-view');
const logoutView = elemento('logout-view');
const progressoAcesso = elemento('progresso-acesso');
const revalidacaoStatus = elemento('revalidacao-status');
revalidacaoStatus.classList.add('data-[tone=error]:before:hidden');
const acoesRevalidacao = document.createElement('div');
acoesRevalidacao.className = 'mb-4 flex flex-wrap gap-sistema-3';
acoesRevalidacao.hidden = true;
const tentarRevalidacao = document.createElement('button');
tentarRevalidacao.type = 'button';
tentarRevalidacao.className = classesBotao({ peso: 'principal' });
tentarRevalidacao.textContent = 'Tentar novamente';
const voltarDaRevalidacao = document.createElement('button');
voltarDaRevalidacao.type = 'button';
voltarDaRevalidacao.className = classesBotao({ peso: 'secundario' });
voltarDaRevalidacao.textContent = 'Voltar';
acoesRevalidacao.append(tentarRevalidacao, voltarDaRevalidacao);
revalidacaoStatus.after(acoesRevalidacao);
const loginForm = elemento<HTMLFormElement>('login-form');
const familiarForm = elemento<HTMLFormElement>('familiar-login-form');
const familiarFields = elemento<HTMLFieldSetElement>('familiar-login-fields');
const familiarEmail = elemento<HTMLInputElement>('familiar-email');
const familiarSenha = elemento<HTMLInputElement>('familiar-senha');
const familiarBotao = elemento<HTMLButtonElement>('familiar-login-submit');
const familiarSemConvite = elemento<HTMLButtonElement>('familiar-sem-convite');
familiarSemConvite.hidden = !lerProvaDeEntradaFamiliar();
familiarSemConvite.addEventListener('click', () => {
  sessionStorage.removeItem('convite-familiar-prova');
  familiarSemConvite.hidden = true;
  familiarEmail.focus();
});
const veioDoConvite = Boolean(lerDestinoConviteFamiliar() || lerEntradaFamiliarDoConvite());
if (veioDoConvite || import.meta.env.VITE_FFCM_AUTH_FAMILIAR_ATIVADO === 'true') {
  const acessoFamiliar = elemento<HTMLDetailsElement>('acesso-familiar');
  acessoFamiliar.hidden = false;
  acessoFamiliar.open = veioDoConvite;
  familiarFields.disabled = false;
}
const googleForm = elemento<HTMLFormElement>('google-login-form');
const botaoGoogle = elemento<HTMLButtonElement>('google-login-submit');
botaoGoogle.addEventListener('focus', anteciparDnsGoogle);
botaoGoogle.addEventListener('pointerenter', anteciparDnsGoogle);
botaoGoogle.addEventListener('click', marcarCliqueGoogle);
googleForm.addEventListener('submit', (evento) => {
  if (loginOcupado) {
    evento.preventDefault();
    return;
  }
  try {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const fluxo = btoa(String.fromCharCode(...bytes))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '');
    sessionStorage.setItem('modo-acesso', 'bloqueada');
    sessionStorage.removeItem('sessao-google');
    sessionStorage.setItem('fluxo-google', fluxo);
    if (sessionStorage.getItem('fluxo-google') !== fluxo) throw new Error();
    elemento<HTMLInputElement>('google-fluxo').value = fluxo;
    marcarInicioGoogle();
  } catch {
    evento.preventDefault();
    aviso(
      'login-feedback',
      'Não foi possível iniciar a entrada com Google. Tente novamente.',
      'error',
    );
  }
});
const loginFields = elemento<HTMLFieldSetElement>('login-fields');
const loginButton = elemento<HTMLButtonElement>('login-submit');
const emailInput = elemento<HTMLInputElement>('email');
const passwordInput = elemento<HTMLInputElement>('password');
const togglePassword = elemento<HTMLButtonElement>('toggle-password');
const acessoInterno = elemento('acesso-interno');
const loginInterno = createRef<ComandoLoginInterno>();

async function entrarNaCasca(atual: Sessao): Promise<void> {
  aplicarSessao(atual);
  loginView.hidden = true;
  logoutView.hidden = true;
  if (document.hidden) {
    focoAposLoginOculto = true;
    patientsView.hidden = true;
    casca.atualizarNavegacao({ visivel: false });
    revalidacaoStatus.hidden = false;
    return;
  }
  patientsView.hidden = false;
  casca.atualizarNavegacao({ visivel: true });
  document.title = 'FFCMApp | Casos';
  await abrirPelaRota();
}

/** A rota abre suas próprias leituras. Só o Financeiro espera a confirmação de audiência
 * para montar o destino. */
async function abrirPelaRota(): Promise<void> {
  const versao = revisao;
  const rota = lerRota();
  if (rota.tipo === 'administracao' && rota.area === 'financeiro')
    await sondagemFinanceira.catch(() => false);
  if (versao !== revisao) return;
  navegarPelaRota();
  focarDestinoDaCasca();
}

const retryLogout = elemento<HTMLButtonElement>('retry-logout');
const createForm = elemento<HTMLFormElement>('create-form');
const createFields = elemento<HTMLFieldSetElement>('create-fields');
const createButton = elemento<HTMLButtonElement>('create-submit');
const nameInput = elemento<HTMLInputElement>('patient-name');
const preferredInput = elemento<HTMLInputElement>('preferred-name');
// Um catálogo de equipe por sessão de Administrador; falha de consulta não fica guardada.
let catalogoCasoNovo: (() => Promise<ResponsavelOpcao[]>) | null = null;
let equipeCasoNovoPara: string | null = null;
const comandoCasoNovo = createRef<ComandoCamposCasoNovo>();

function atualizarEquipeDoCadastro(controle: ComandoCamposCasoNovo | null): void {
  if (!controle) return;
  if (catalogoCasoNovo) void controle.carregarResponsaveis();
  else
    controle.equipeIndisponivel(
      'Seu acesso não permite listar a equipe, então o responsável não pode ser indicado e o cadastro não pode ser enviado.',
    );
}

export function desmontarCamposDeCadastro(): void {
  retomadaFinanceiraEmVoo?.abort();
  encerrarTour();
  encerrarConviteAvisos();
  pessoaParaVincular = undefined;
  sessao = null;
  esquecerAberturaPeloAviso();
  cancelarTransicao();
  esquecerContagens();
  fecharAgendaOperacao();
  cancelarLeituraDaLista();
  fecharSondagensCadastro();
  fecharAgenda();
  fecharHome();
  fecharCarteiraEditorial();
  fecharFicha();
  casca.encerrar();
  bloquearDialogosDaSessao(false);
}

function marcarInvalidezCadastro(input: HTMLInputElement | HTMLSelectElement, invalido: boolean) {
  const id = input.id;
  if (id === 'birth-date' || id === 'case-status' || id === 'case-manager') {
    comandoCasoNovo.current?.marcarInvalido(id, invalido);
  } else if (invalido) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
}

const confirmarAcessoDoGuia = elemento<HTMLInputElement>('cadastro-guia-acesso');
const prazoDoGuia = elemento<HTMLInputElement>('cadastro-guia-prazo');
const quadroPrazoDoGuia = elemento('cadastro-guia-prazo-quadro');
function atualizarPrazoDoGuia(): void {
  quadroPrazoDoGuia.hidden = !confirmarAcessoDoGuia.checked;
  prazoDoGuia.required = confirmarAcessoDoGuia.checked;
  prazoDoGuia.removeAttribute('aria-invalid');
  elemento('cadastro-guia-prazo-erro').textContent = '';
}
confirmarAcessoDoGuia.addEventListener('change', () => {
  atualizarPrazoDoGuia();
  atualizarEquipeDoCadastro(comandoCasoNovo.current);
});
prazoDoGuia.addEventListener('input', atualizarPrazoDoGuia);
function lerFormularioCadastro() {
  const casoNovo = comandoCasoNovo.current;
  return lerCadastro({
    nome: nameInput.value,
    nomePreferencia: preferredInput.value,
    nascimento: casoNovo?.campos.nascimento.value ?? '',
    contatos: casoNovo?.contatos() ?? [],
    situacao: casoNovo?.situacao(),
    responsavelId: casoNovo?.responsavelId(),
    cadastroGuiado: confirmarAcessoDoGuia.checked
      ? { conceder_acesso: true, prazo: prazoDoGuia.value }
      : undefined,
  });
}
const conviteNoCadastro = elemento('cadastro-convite-familia');
const autorizarConviteNoCadastro = elemento<HTMLInputElement>('cadastro-convite-autorizar');
const emailConviteNoCadastro = elemento<HTMLInputElement>('cadastro-convite-email');
const erroConviteNoCadastro = elemento('cadastro-convite-erro');
/** Canal escolhido pelo servidor ao abrir o Novo caso: link copiável ou caixa de bancada. */
let canalConviteNoCadastro: CanalConvite = 'caixa';
function atualizarConviteNoCadastro(): void {
  const preenchendo = !conviteNoCadastro.hidden && autorizarConviteNoCadastro.checked;
  elemento('cadastro-convite-email-quadro').hidden = !preenchendo;
  emailConviteNoCadastro.required = preenchendo;
  emailConviteNoCadastro.removeAttribute('aria-invalid');
  erroConviteNoCadastro.textContent = '';
}
autorizarConviteNoCadastro.addEventListener('change', atualizarConviteNoCadastro);
emailConviteNoCadastro.addEventListener('input', atualizarConviteNoCadastro);
function reiniciarFormularioCadastro(): void {
  createForm.reset();
  atualizarConviteNoCadastro();
  atualizarPrazoDoGuia();
  comandoCasoNovo.current?.reiniciar();
}
const reloadButton = elemento<HTMLButtonElement>('reload-patients');
const previousButton = elemento<HTMLButtonElement>('previous-page');
const nextButton = elemento<HTMLButtonElement>('next-page');
const listaPacientes = elemento('patients-body');
const listLoading = elemento('carteira-carregando');
const listEmpty = elemento('list-empty');
const pagination = elemento('pagination');
const registration = elemento('cadastro');
const newPatientLink = elemento<HTMLAnchorElement>('new-patient-link');
const listaView = elemento('lista-view');
const raizCasos = document.createElement('div');
listaView.prepend(raizCasos);
const arvoreCasos = createRoot(raizCasos);
const homeView = elemento('home-view');
const arvoreHome = createRoot(homeView);
const fichaView = elemento('ficha-view');
const buscaCampo = elemento<HTMLInputElement>('busca-pacientes');
const buscaVazia = elemento('busca-vazia');

// O HTML mantém a posse destes controles e seus ouvintes nativos.
newPatientLink.classList.add(...classesBotao({ peso: 'principal' }).split(' '));
for (const controle of [reloadButton, previousButton, nextButton]) {
  controle.classList.add(...classesBotao({ peso: 'secundario' }).split(' '));
}
buscaCampo.classList.add(...classesCampo().split(' '));
// Acesso e saída: os botões e campos do HTML recebem as classes das primitivas do Sistema.
for (const id of ['google-login-submit', 'login-submit', 'familiar-login-submit'])
  elemento(id).classList.add(...classesBotao({ peso: 'principal', largo: true }).split(' '));
retryLogout.classList.add(...classesBotao({ peso: 'principal' }).split(' '));
for (const id of ['email', 'password', 'familiar-email', 'familiar-senha'])
  elemento(id).classList.add(...classesCampo().split(' '));

// A navegação mantém os mesmos links e seu estado de autorização nas duas larguras.
let revisaoAvisos = 0;
let revisaoAvisosConcluida: number | undefined;

function fecharGavetaLateral(): void {
  casca.fecharGaveta();
}

const descarteCadastro =
  'Há alterações de cadastro não confirmadas. Ao sair, elas serão descartadas e um salvamento incerto não poderá ser confirmado nesta tela. Deseja continuar?';
const descartePlano =
  'Há alterações do plano não confirmadas. Ao sair, elas serão descartadas e um salvamento incerto não poderá ser confirmado nesta tela. Deseja continuar?';
const descarteAnamnese =
  'Há alterações de anamnese não confirmadas. Ao sair, elas serão descartadas e um salvamento incerto não poderá ser confirmado nesta tela. Deseja continuar?';
const descarteTarefa = 'Há dados de tarefa não confirmados. Deseja sair?';
const descarteEquipe =
  'Há um pedido de acesso sem confirmação. Ao sair, ele será descartado. Deseja continuar?';
const descarteSaude =
  'Há alterações do histórico de saúde não confirmadas. Ao sair, elas serão descartadas e um salvamento incerto não poderá ser confirmado nesta tela. Deseja continuar?';
const descarteCrise =
  'Há alterações do plano de crise não confirmadas. Ao sair, elas serão descartadas e um salvamento incerto não poderá ser confirmado nesta tela. Deseja continuar?';
const descarteDiario =
  'Há um registro do diário não confirmado. Ao sair, ele será descartado. Deseja continuar?';

/** Cada seção já descreve o que se perde ao sair; o que mudou foi onde a pergunta aparece.
 *  A frase final "Deseja continuar?" sai do texto porque os dois botões agora dizem, cada
 *  um, o que acontece ao serem escolhidos. */
function confirmarSaidaDaSecao(mensagem: string, recuperarSessao = false): Promise<boolean> {
  return confirmar({
    titulo: 'Sair e descartar o que ainda não foi confirmado?',
    detalhe: mensagem.replace(/\s*Deseja (continuar|sair)\?\s*$/, ''),
    acao: 'Sair e descartar',
    cancelar: 'Continuar nesta seção',
    recuperarSessao,
  });
}

// As áreas do diário vêm da configuração em banco (FR-009); enquanto a consulta não
// responde, a tela monta sem sugestão de área em vez de esperar. A consulta só sai quando
// alguém abre o diário: na tela de acesso não há sessão nem motivo para pedi-la.
let areasDiario: readonly string[] = [];
let pedidoAreasDiario: Promise<void> | undefined;
function pedirAreasDoDiario(): Promise<void> {
  pedidoAreasDiario ??= consultarDisponibilidadeDiario()
    .then(({ areas }) => {
      areasDiario = areas;
    })
    .catch(() => {
      areasDiario = [];
    });
  return pedidoAreasDiario;
}

// Mesmo desenho para as categorias de documento (FR-029): configuradas pela equipe, pedidas
// só quando alguém abre a aba.
let categoriasDocumento: readonly string[] = [];
let pedidoCategoriasDocumento: Promise<void> | undefined;
function pedirCategoriasDeDocumento(): Promise<void> {
  pedidoCategoriasDocumento ??= consultarDisponibilidadeDocumentos()
    .then(({ categorias }) => {
      categoriasDocumento = categorias;
    })
    .catch(() => {
      categoriasDocumento = [];
    });
  return pedidoCategoriasDocumento;
}

let ficha: Ficha | null = null;
let fichaPaciente: PacienteFicha | null = null;
/** Resultado da abertura direta administrativa, consumido pela primeira Visão desta ficha. */
let edicaoDaAbertura: { paciente: PacienteEdicao; recebidaEm: number } | undefined;
/** bff-ficha: a tela da ficha desta abertura (um pedido para a primeira dobra da Visão e um
 * por rolagem para os blocos de baixo), com as rotas por bloco como reserva. */
let telaDaFicha: { abertura: number; paciente: string; cliente: TelaFichaSobDemanda } | null = null;
/** Conta e sessão em que a tela respondeu 404 (interruptor sem o perfil); some com a sessão. */
let telaFichaIndisponivel: string | null = null;
/** bff-lista: o mesmo para a tela da Lista. */
let telaListaIndisponivel: string | null = null;

type TelaListaLida = Awaited<ReturnType<ClienteFFCM['abrirTelaLista']>>;
type FiltrosTelaLista = NonNullable<Parameters<ClienteFFCM['abrirTelaLista']>[0]['filtros']>;
/** bff-lista: um pedido da tela da Lista compartilhado pela página, pelo resumo e pela
 * distribuição da mesma abertura; cada parte é consumida uma vez, em até 15 s. */
let telaListaCompartilhada: {
  chave: string;
  criada: number;
  leitura: Promise<TelaListaLida | null>;
  usadas: Set<'pagina' | 'resumo' | 'distribuicao'>;
} | null = null;

/** A tela desta abertura (ou `null` sem ela: perfil fora da equipe, 404 já visto na sessão ou
 * lista rica fechada). 404 marca a sessão e resolve `null`; as outras falhas seguem adiante. */
function telaListaDaAbertura(
  parte: 'pagina' | 'resumo' | 'distribuicao',
  filtros: FiltrosTelaLista | undefined,
): Promise<TelaListaLida | null> | null {
  const atual = sessao;
  if (
    !atual ||
    (atual.usuario.perfil !== 'administrador' && atual.usuario.perfil !== 'profissional')
  )
    return null;
  const assinatura = assinaturaTelaLista(atual, assinaturaSessao(atual));
  if (telaListaIndisponivel === assinatura || modoCarteira !== 'rica' || !podeUsarListaRica())
    return null;
  const chave = chaveTelaLista(assinatura, filtros);
  const compartilhada = telaListaCompartilhada;
  if (
    compartilhada &&
    !compartilhada.usadas.has(parte) &&
    (compartilhada.chave === chave || parte !== 'pagina') &&
    compartilhada.chave.startsWith(`${assinatura}|`) &&
    Date.now() - compartilhada.criada < PRAZO_PRELEITURA_MS
  ) {
    compartilhada.usadas.add(parte);
    return compartilhada.leitura;
  }
  const leitura = api
    .abrirTelaLista(
      filtros && Object.keys(filtros).length ? { filtros } : {},
      new AbortController().signal,
    )
    .catch((erro: unknown) => {
      if (erro instanceof FalhaApi && erro.status === 404) {
        telaListaIndisponivel = assinatura;
        return null;
      }
      throw erro;
    });
  telaListaCompartilhada = { chave, criada: Date.now(), leitura, usadas: new Set([parte]) };
  return leitura;
}

/** Filtros simples da carteira (o motivo e a busca seguem na rota rica). */
function filtrosDaTelaLista(): FiltrosTelaLista | undefined {
  const filtros = recorteAtualCarteira().filtros;
  return filtros && Object.keys(filtros).length ? filtros : undefined;
}

/** bff-lista: a primeira página rica sem busca, cursor ou motivo vem da tela da Lista, que traz
 * junto o resumo e a distribuição por etapa. Sem a tela, ou com a página em erro ou dependente
 * da agenda Google, a rota rica responde a página. */
async function lerPaginaRica(entrada: ConsultaListaCasos, sinal: AbortSignal) {
  const tela =
    entrada.cursor === undefined &&
    entrada.busca === undefined &&
    entrada.filtros?.motivo === undefined
      ? telaListaDaAbertura('pagina', filtrosDaTelaLista())
      : null;
  const lida = tela ? await tela : null;
  sinal.throwIfAborted();
  if (!lida || lida.dados.pagina.estado !== 'ok' || lida.dados.agenda === 'consultar')
    return api.listarCasos(entrada, sinal);
  return lida.dados.pagina.dados;
}

/** Resumo da carteira pela tela da Lista desta abertura, ou pela rota dele. */
async function lerResumoDaCarteira(sinal: AbortSignal) {
  const tela = listaRicaEmUso() ? telaListaDaAbertura('resumo', filtrosDaTelaLista()) : null;
  // Recusa (401/403) e falha da tela seguem adiante, como na rota do resumo; só o 404 da tela
  // (`null`) ou o bloco indisponível ou com erro voltam à rota.
  const lida = tela ? await tela : null;
  sinal.throwIfAborted();
  if (lida?.dados.resumo.estado === 'sem_permissao') throw new FalhaApi('sem_permissao', 403);
  if (lida?.dados.resumo.estado === 'ok')
    return { dados: lida.dados.resumo.dados, horaHttp: lida.horaHttp };
  return api.consultarResumoCarteira(sinal);
}

/** Distribuição por etapa pela tela da Lista desta abertura, ou pela rota dela. */
async function lerDistribuicaoDaCarteira(sinal: AbortSignal) {
  const tela = telaListaDaAbertura('distribuicao', filtrosDaTelaLista());
  const lida = tela ? await tela : null;
  sinal.throwIfAborted();
  if (lida?.dados.distribuicao_etapas.estado === 'sem_permissao')
    throw new FalhaApi('sem_permissao', 403);
  if (lida?.dados.distribuicao_etapas.estado === 'ok') return lida.dados.distribuicao_etapas.dados;
  return api.consultarDistribuicaoEtapas(sinal);
}

function telaFichaDaAbertura(
  pacienteId: string,
  atual: Sessao,
  abertura: number,
  primeira?: Awaited<ReturnType<typeof api.consultarTelaFicha>>,
): TelaFichaSobDemanda | undefined {
  if (atual.usuario.perfil !== 'administrador' && atual.usuario.perfil !== 'profissional')
    return undefined;
  // Uma composição atrasada de outra abertura não troca o adaptador da ficha aberta agora.
  if (abertura !== consultaFicha) return undefined;
  if (telaDaFicha?.abertura === abertura && telaDaFicha.paciente === pacienteId)
    return telaDaFicha.cliente;
  telaDaFicha?.cliente.encerrar();
  const assinatura = `${atual.usuario.id}:${assinaturaSessao(atual)}`;
  const cliente = criarTelaFichaSobDemanda(pacienteId, {
    primeira: (id, sinal) =>
      primeira ? Promise.resolve(primeira) : api.consultarTelaFicha(id, sinal),
    blocos: (id, nomes, sinal) => api.consultarBlocosFicha(id, nomes, sinal),
    indisponivel: {
      consultar: () => telaFichaIndisponivel === assinatura,
      marcar: () => {
        telaFichaIndisponivel = assinatura;
      },
    },
  });
  telaDaFicha = { abertura, paciente: pacienteId, cliente };
  return cliente;
}
aoEsquecerSessao(() => {
  edicaoDaAbertura = undefined;
});
/** Retorno escolhido em Mensagens da equipe. Vale para a próxima abertura do Diário do caso. */
let retornoEmDestaque: { pacienteId: string; registroId: string } | undefined;
let consultaFicha = 0;
let planoAberto: { pacienteId: string; servico: ReturnType<typeof criarServicoPlanoHttp> } | null =
  null;
let turnoAberto: { pacienteId: string; revalidar(sinal: AbortSignal): Promise<void> } | null = null;
/** Sondagens de edição e de substituição temporária (FR-037), pedidas pela primeira seção
 * que as usa.
 *  Quem monta seção da ficha que depende delas espera a promessa e usa o valor que ELA
 *  devolve, não uma variável solta: uma sondagem superada não deixa valor anterior para trás.
 *  Falsas por padrão; com a flag desligada a seção é desenhada em estado honesto de
 *  indisponibilidade, não com erro. */
type SondagemEdicao = { disponivel: boolean } | { erro: unknown };
let sondagemEdicao: Promise<SondagemEdicao> | undefined;
let substituicaoPronta: Promise<boolean> | undefined;
let pacientesDaPagina: PacienteLista[] = [];
let buscaTexto = '';
let leituraHome: AbortController | null = null;
let leituraLista: AbortController | null = null;
let leituraFicha: AbortController | null = null;
let reconfirmacaoDocumentos: AbortController | null = null;
let etapaAberta: { id: string; revalidar: (sinal: AbortSignal) => Promise<void> } | null = null;
let visaoSuspensa = false;
let visaoSemPrevia = false;
let diarioAberto: {
  id: string;
  revalidar: (sinal: AbortSignal) => Promise<void>;
  destacar: (item: string | undefined) => void;
} | null = null;

function acompanharRevalidacaoDoDiario(id: string) {
  return (
    revalidar: (sinal: AbortSignal) => Promise<void>,
    destacar: (item: string | undefined) => void,
  ) => {
    const aberto = { id, revalidar, destacar };
    diarioAberto = aberto;
    return () => {
      if (diarioAberto === aberto) diarioAberto = null;
    };
  };
}
function leituraDaVisaoSuspensa(): boolean {
  return visaoSuspensa;
}
function suspenderLeituraDaVisao(suspensa: boolean): void {
  if (visaoSuspensa === suspensa) return;
  visaoSuspensa = suspensa;
  for (const ouvinte of ouvintesDasSecoes) ouvinte();
}

let sondagensCadastro: AbortController | null = null;
let navegacaoDoCaso: NonNullable<EstadoNavegacao['caso']> | null = null;
const ouvintesDasSecoes = new Set<() => void>();
function assinarSecoesDaFicha(ouvinte: () => void): () => void {
  ouvintesDasSecoes.add(ouvinte);
  return () => {
    ouvintesDasSecoes.delete(ouvinte);
  };
}
function secoesDisponiveisDaFicha() {
  return navegacaoDoCaso?.secoes;
}
function definirNavegacaoDoCaso(atual: typeof navegacaoDoCaso): void {
  const mudouAudiencia = navegacaoDoCaso?.secoes !== atual?.secoes;
  navegacaoDoCaso = atual;
  if (mudouAudiencia) for (const ouvinte of ouvintesDasSecoes) ouvinte();
}

let entradaFamiliar: NonNullable<EstadoNavegacao['entradaFamiliar']> | null = null;
type PosicaoPagina = { x: number; y: number };
type RetornoCarteira = {
  id: string;
  posicao?: PosicaoPagina;
  origem?: OrigemFocoCarteira;
  topoAtalho?: number;
  destino?: ReturnType<typeof rotaSeletor> | RotaAcompanhamento;
};
let retornoDoSeletor: {
  hash: string;
  foco: Element | null;
  focoId?: string;
  posicao: PosicaoPagina;
  carteira?: { modo: ModoCarteira; contexto: ContextoCarteira };
} | null = null;
let retornoCarteira: RetornoCarteira | null = null;
let retornoHome: (RetornoCarteira & { hash: string }) | null = null;
let cancelarRetornoHome: (() => void) | null = null;
let focoAposCarregarCarteira: { retorno: RetornoCarteira; foco: Element | null } | null = null;
let ajusteRetornoCarteira: {
  alvo: HTMLElement;
  posicao: PosicaoPagina;
  topoNaTela: number | undefined;
  cancelar: AbortController;
} | null = null;

function identidadeAtual(): { usuario_id: string; session_id: string } | null {
  return sessao ? { usuario_id: sessao.usuario.id, session_id: sessao.session_id } : null;
}

function pendenciaFicha(): { secao: string; mensagem: string } | null {
  return ficha?.pendencia() ?? null;
}

function assinaturaSessao(atual: Sessao): string {
  return JSON.stringify([
    atual.usuario.perfil,
    atual.usuario.funcao,
    [...atual.capacidades].sort(),
  ]);
}

function registrarRota(id: string, secao: string, empilhar: boolean): void {
  gravarRota(hashFicha(id, secao, itemDaRotaFicha(id, secao)), empilhar ? 'push' : 'replace');
}

function itemDaRotaFicha(id: string, secao: string): string | undefined {
  const rota = lerRotaFicha(window.location.hash);
  return rota?.id === id && rota.secao === secao ? rota.item : undefined;
}

/** Troca o fragmento sem empilhar histórico. O endereço sem fragmento é a home, então sair
 * da ficha para a lista precisa dizer `#carteira`: limpar o fragmento levaria à home. */
function trocarRota(hash: string): void {
  const destino = hash === '#home' ? '' : hash;
  if (window.location.hash !== destino) gravarRota(destino, 'replace');
}

function fecharFicha(): void {
  consultaFicha += 1;
  telaDaFicha?.cliente.encerrar();
  telaDaFicha = null;
  leituraFicha?.abort();
  leituraFicha = null;
  reconfirmacaoDocumentos?.abort();
  reconfirmacaoDocumentos = null;
  if (ficha) fecharAgendaDetalhada();
  ficha?.desmontar();
  casca.fecharVista('ficha');
  ficha = null;
  fichaPaciente = null;
  edicaoDaAbertura = undefined;
  definirNavegacaoDoCaso(null);
  etapaAberta = null;
  diarioAberto = null;
  visaoSemPrevia = false;
  suspenderLeituraDaVisao(false);
  planoAberto = null;
  turnoAberto = null;
  fichaView.hidden = true;
  listaView.hidden = false;
  casca.atualizarNavegacao({ pessoa: '', caso: null });
}

function voltarParaLista(destinoExplicito?: string): void {
  if (retornoHome && !destinoExplicito) {
    const retorno = retornoHome;
    retornoHome = null;
    trocarRota('#home');
    mostrarHome();
    restaurarLinkDaHome(retorno);
    return;
  }
  retornoHome = null;
  const retorno = retornoCarteira ?? (fichaPaciente ? { id: fichaPaciente.id } : null);
  retornoCarteira = null;
  fecharFicha();
  trocarRota(destinoExplicito ?? retorno?.destino ?? '#carteira');
  mostrarCarteira(true);
  aviso('workspace-feedback', '');
  if (retorno && focarLinhaDaCarteira(retorno)) return;
  focarTituloCasca();
  if (retorno && (!listLoading.hidden || (usaCarteiraEditorial() && !moduloCarteira)))
    focoAposCarregarCarteira = { retorno, foco: document.activeElement };
}

/** Altura de layout sem a translação de entrada aplicada à lista. */
function topoDoAtalhoNaPagina(atalho: HTMLElement): number {
  let topo = 0;
  for (let no: Element | null = atalho; no instanceof HTMLElement; no = no.offsetParent)
    topo += no.offsetTop;
  return topo;
}

function restaurarLinkDaHome({
  hash,
  posicao,
  topoAtalho,
}: RetornoCarteira & { hash: string }): void {
  const titulo = homeView.querySelector<HTMLElement>('#home-saudacao');
  titulo?.focus({ preventScroll: true });
  const controle = new AbortController();
  let quadro = 0;
  let focado: HTMLElement | null = titulo;
  const restaurar = () => {
    if (
      document.activeElement !== focado &&
      !(focado && !focado.isConnected && document.activeElement === document.body)
    ) {
      cancelar();
      return;
    }
    const link = Array.from(
      homeView.querySelectorAll<HTMLAnchorElement>('a[data-paciente-id]'),
    ).find((item) => item.getAttribute('href') === hash);
    if (link) {
      focado = link;
      link.focus({ preventScroll: true });
      if (posicao) {
        const top =
          topoAtalho === undefined
            ? posicao.y
            : topoDoAtalhoNaPagina(link) - (topoAtalho - posicao.y);
        window.scrollTo({ left: posicao.x, top, behavior: 'instant' });
      }
    }
    if (!auxiliaresCarteiraEmVoo() && !homeView.querySelector('[data-carregando-casos]'))
      cancelar();
  };
  const agendar = () => {
    cancelAnimationFrame(quadro);
    quadro = requestAnimationFrame(restaurar);
  };
  const observador = new MutationObserver(agendar);
  const cancelar = () => {
    controle.abort();
    observador.disconnect();
    cancelAnimationFrame(quadro);
    cancelarRetornoHome = null;
  };
  cancelarRetornoHome = cancelar;
  observador.observe(homeView, {
    attributes: true,
    attributeFilter: ['data-carregando-casos'],
    childList: true,
    subtree: true,
  });
  const opcoes = { signal: controle.signal, capture: true, passive: true };
  for (const evento of ['pointerdown', 'touchstart', 'wheel', 'keydown', 'resize'])
    window.addEventListener(evento, cancelar, opcoes);
  agendar();
}

function cancelarAjusteRetornoCarteira(): void {
  ajusteRetornoCarteira?.cancelar.abort();
  ajusteRetornoCarteira = null;
}

function auxiliaresCarteiraEmVoo(): boolean {
  return Boolean(resumoCarteira?.emVoo || agendaEditorial?.leitura.estado === 'carregando');
}

function concluirAjusteRetornoCarteira(): void {
  const ajuste = ajusteRetornoCarteira;
  if (!ajuste || atualizandoCarteira || auxiliaresCarteiraEmVoo()) return;
  cancelarAjusteRetornoCarteira();
  if (document.activeElement !== ajuste.alvo) return;
  if (ajuste.topoNaTela !== undefined)
    window.scrollTo({
      left: ajuste.posicao.x,
      top: topoDoAtalhoNaPagina(ajuste.alvo) - ajuste.topoNaTela,
      behavior: 'instant',
    });
  else if (window.scrollX !== ajuste.posicao.x || window.scrollY !== ajuste.posicao.y)
    window.scrollTo(ajuste.posicao.x, ajuste.posicao.y);
}

function focarLinhaDaCarteira({ id, posicao, origem, topoAtalho }: RetornoCarteira): boolean {
  if (sessao?.usuario.perfil !== 'familia') {
    if (carregandoCarteira || !moduloCarteira) return false;
    const alvo = moduloCarteira.restaurarFocoCarteira(raizCasos, id, origem, {
      preventScroll: Boolean(posicao),
    });
    if (!alvo || !posicao) return Boolean(alvo);
    const topoNaTela =
      topoAtalho !== undefined && alvo.hasAttribute('data-apoio-pendencias')
        ? topoAtalho - posicao.y
        : undefined;
    if (topoNaTela !== undefined)
      window.scrollTo({
        left: posicao.x,
        top: topoDoAtalhoNaPagina(alvo) - topoNaTela,
        behavior: 'instant',
      });
    else if (window.scrollX !== posicao.x || window.scrollY !== posicao.y)
      window.scrollTo(posicao.x, posicao.y);

    // Durante a espera, o documento pode ter altura insuficiente para a rolagem
    // original. Complete a restauração quando as regiões assentarem, sem mover
    // quem já interagiu ou mudou o foco.
    if (atualizandoCarteira || auxiliaresCarteiraEmVoo()) {
      cancelarAjusteRetornoCarteira();
      const cancelar = new AbortController();
      ajusteRetornoCarteira = { alvo, posicao, topoNaTela, cancelar };
      const opcoes = { signal: cancelar.signal, capture: true, passive: true };
      for (const evento of ['pointerdown', 'touchstart', 'wheel', 'keydown', 'focusin', 'resize'])
        window.addEventListener(evento, cancelarAjusteRetornoCarteira, opcoes);
    }
    return true;
  }
  const linha = listaPacientes.querySelector<HTMLElement>(`[data-paciente-id="${id}"]`);
  if (!linha) return false;
  linha.focus({ preventScroll: Boolean(posicao) });
  if (posicao) window.scrollTo(posicao.x, posicao.y);
  return true;
}

function modoDeAcessoAtual(): string | null {
  try {
    return sessionStorage.getItem('modo-acesso');
  } catch {
    return null;
  }
}

/* D8 (peso do pacote): telas da ficha e do turno saem do chunk de entrada. Cada seção carrega
 * o que usa no próprio `compor`, que já é assíncrono e já mostra o Esqueleto da ficha enquanto
 * espera. A conversão em tarefa é chamada de forma síncrona pelo Diário, por isso o `compor`
 * do Diário a carrega antes de devolver a tela. */
const carregarConversao = async () => {
  const [conversao, servico, ciclo, tarefas] = await Promise.all([
    import('./conversao-diario.js'),
    import('./servico-conversao-diario-http.js'),
    import('./ciclo-tarefa-cuidado.js'),
    import('./servico-tarefas-http.js'),
  ]);
  return {
    TelaConversaoDiario: conversao.TelaConversaoDiario,
    criarServicoConversaoDiarioHttp: servico.criarServicoConversaoDiarioHttp,
    criarCicloTarefaCuidado: ciclo.criarCicloTarefaCuidado,
    criarServicoTarefasHttp: tarefas.criarServicoTarefasHttp,
  };
};
type ModulosConversao = Awaited<ReturnType<typeof carregarConversao>>;

const carregarTurno = async () => {
  const [integracao, execucao, servicoExecucao, fichaPlantao, turno, ciclo, tarefas] =
    await Promise.all([
      import('./turno-execucao-integracao.js'),
      import('./turno-execucao.js'),
      import('./servico-turno-execucao-http.js'),
      import('./servico-ficha-plantao-http.js'),
      import('./servico-turno-http.js'),
      import('./ciclo-tarefa-cuidado.js'),
      import('./servico-tarefas-http.js'),
    ]);
  return {
    TurnoComExecucao: integracao.TurnoComExecucao,
    ExecucaoTurno: execucao.ExecucaoTurno,
    criarServicoTurnoExecucaoHttp: servicoExecucao.criarServicoTurnoExecucaoHttp,
    criarServicoFichaPlantaoHttp: fichaPlantao.criarServicoFichaPlantaoHttp,
    criarServicoTurnoHttp: turno.criarServicoTurnoHttp,
    criarCicloTarefaCuidado: ciclo.criarCicloTarefaCuidado,
    criarServicoTarefasHttp: tarefas.criarServicoTarefasHttp,
  };
};
type ModulosTurno = Awaited<ReturnType<typeof carregarTurno>>;

function comporConversaoDaFicha(
  m: ModulosConversao,
  pacienteId: string,
  origem: Parameters<ConversaoEmTarefa>[0],
  pendente: (valor: boolean) => void,
  aoConcluir: () => void,
  comando: Parameters<ConversaoEmTarefa>[3],
): ReactElement | null {
  const identidade = identidadeAtual();
  const modo = modoDeAcessoAtual();
  if (
    !identidade ||
    sessao?.usuario.perfil !== 'profissional' ||
    (modo !== 'google' && modo !== 'interno')
  )
    return null;
  let ativa = true;
  const identidadeDaConversao = () => {
    const atual = identidadeAtual();
    return ativa &&
      sessao?.usuario.perfil === 'profissional' &&
      fichaPaciente?.id === pacienteId &&
      atual?.usuario_id === identidade.usuario_id &&
      atual.session_id === identidade.session_id
      ? atual
      : null;
  };
  const servico = m.criarServicoConversaoDiarioHttp(identidadeDaConversao);
  const tarefas = m.criarServicoTarefasHttp(identidadeDaConversao);
  return createElement(m.TelaConversaoDiario, {
    pacienteId,
    origem,
    portas: {
      atual: () => identidadeDaConversao() !== null,
      acessoPerdido,
      consultar: () => servico.consultar(pacienteId, origem.diario_registro_id),
      responsaveis: portasResponsavelConversao(pacienteId),
      converter: (entrada, chave) =>
        servico.converter(pacienteId, origem.diario_registro_id, entrada, chave),
      contexto: async () => {
        const [capacidade, diario] = await Promise.all([
          tarefas.consultarDisponibilidade(pacienteId),
          consultarDisponibilidadeDiario(),
        ]);
        return {
          escrita_disponivel: capacidade.escrita_disponivel && diario.disponivel,
          areas: diario.areas,
        };
      },
      criarCiclo: (gravar) =>
        m.criarCicloTarefaCuidado({
          identidadeAtual: identidadeDaConversao,
          ...portasBarreiraTarefa(),
          gravar: aoConfirmarGravacaoNaCarteira(gravar),
        }),
      desmontar: () => {
        ativa = false;
        servico.desmontar();
      },
    },
    pendente,
    aoConcluir,
    comando,
  });
}

/** Responsável por conta na conversão em tarefa (06/12/2026): a RPC só devolve contas
 * elegíveis a quem gere o caso e confere a alçada de novo ao atribuir. */
function portasResponsavelConversao(pacienteId: string) {
  return {
    consultar: () => api.consultarResponsaveisTarefas(pacienteId),
    atribuir: (tarefaId: string, responsavelId: string) =>
      api.atribuirTarefa(pacienteId, {
        tarefa_id: tarefaId,
        versao: 0,
        responsavel_usuario_id: responsavelId,
      }),
  };
}

async function comporSecaoTarefas(
  pacienteId: string,
  pendente: (valor: boolean) => void,
  acessoPerdido: (erro: unknown) => boolean,
  sugestao?: import('./tarefas-cuidado.js').TarefaSugerida,
  tarefaInicialId?: string,
): Promise<ReactElement> {
  const [
    { TarefasComDisponibilidade },
    { TelaTarefasCuidado },
    { criarCicloTarefaCuidado },
    { criarServicoTarefasHttp },
  ] = await Promise.all([
    import('./integracao-tarefas-disponibilidade.js'),
    import('./tarefas-cuidado.js'),
    import('./ciclo-tarefa-cuidado.js'),
    import('./servico-tarefas-http.js'),
  ]);
  const servicoTarefas = criarServicoTarefasHttp(identidadeAtual);
  return createElement(TarefasComDisponibilidade, {
    pacienteId,
    portas: {
      identidadeAtual,
      casoAtual: () => fichaPaciente?.id ?? null,
      consultarDisponibilidade: servicoTarefas.consultarDisponibilidade,
      acessoPerdido,
      compor: (escritaDisponivel, identidadeDaSecao) => {
        const cicloTarefas = escritaDisponivel
          ? criarCicloTarefaCuidado({
              identidadeAtual: identidadeDaSecao,
              ...portasBarreiraTarefa(),
              gravar: aoConfirmarGravacaoNaCarteira(
                async ({
                  paciente_id,
                  tarefa_id,
                  versao_esperada,
                  tarefa,
                  chave,
                  reserva_id,
                  epoca,
                }) => {
                  const reserva = { reserva_id, geracao_reserva: epoca };
                  if (versao_esperada === 0)
                    await servicoTarefas.criarTarefa(
                      paciente_id,
                      tarefa_id,
                      chave,
                      tarefa,
                      reserva,
                    );
                  else
                    await servicoTarefas.atualizarTarefa(
                      paciente_id,
                      tarefa_id,
                      versao_esperada,
                      chave,
                      tarefa,
                      reserva,
                    );
                },
              ),
            })
          : null;
        const servico: ServicoTarefasCuidado = {
          consultarTarefas: servicoTarefas.consultarTarefas,
          consultarHistorico: servicoTarefas.consultarHistorico,
          consultarObjetivos: async (id: string, sinal: AbortSignal) => {
            const { opcoesObjetivos } = await import('./plano-equipe.js');
            return opcoesObjetivos(criarServicoPlanoHttp(identidadeAtual), id, sinal);
          },
          // Responsável por conta: a alçada de atribuir é conferida no banco a cada pedido.
          responsaveis: {
            consultar: (id, sinal) => api.consultarResponsaveisTarefas(id, sinal),
            atribuir: (id, entrada) => api.atribuirTarefa(id, entrada),
          },
        };
        if (cicloTarefas) {
          servico.ciclo = cicloTarefas;
          servico.criarTarefa = async (paciente, tarefa, _chave, dados) => {
            await cicloTarefas.gravar(paciente, tarefa, 0, dados);
          };
          servico.atualizarTarefa = async (paciente, tarefa, versao, _chave, dados) => {
            await cicloTarefas.gravar(paciente, tarefa, versao, dados);
          };
        }
        return createElement(TelaTarefasCuidado, {
          pacienteId,
          tarefaInicialId,
          servico,
          acessoPerdido,
          alteracaoPendente: pendente,
          sugestao,
        });
      },
    },
  });
}

function fecharSondagensCadastro(): void {
  sondagensCadastro?.abort();
  sondagensCadastro = null;
  sondagemEdicao = undefined;
  substituicaoPronta = undefined;
}

/** Cada sondagem governa apenas a sua ação. Visão e Cadastro partilham a sondagem
 * da edição; uma falha mantém a ação correspondente indisponível. */
function sondarCadastro(incluirSubstituicao = false): void {
  if (
    sessao?.usuario.perfil !== 'administrador' ||
    !sessao.capacidades.includes('administrar_cadastro')
  )
    return;
  sondagensCadastro ??= new AbortController();
  const controle = sondagensCadastro;
  const sondar = async (
    ler: (sinal: AbortSignal) => Promise<{ disponivel: boolean }>,
  ): Promise<SondagemEdicao> => {
    try {
      const resposta = await ler(controle.signal);
      return { disponivel: !controle.signal.aborted && resposta.disponivel };
    } catch (erro) {
      if (sondagensCadastro === controle && exigeNovoAcesso(erro) && !semPermissao(erro))
        acessoPerdido(erro);
      return { erro };
    }
  };
  // Interruptores de configuração, sem dado de paciente: dentro de 30 s a volta não relê.
  const sondarGuardado = (
    recurso: string,
    ler: (sinal: AbortSignal) => Promise<{ disponivel: boolean }>,
  ) =>
    sondar((sinal) =>
      lerGuardado(
        ['sondagem', recurso],
        ler,
        RETENCAO_LEITURA_MS,
        sinal,
        false,
        NOVIDADE_NAO_CLINICA_MS,
      ),
    );
  sondagemEdicao ??= sondarGuardado('edicao', (sinal) => api.disponibilidadeEdicao(sinal));
  if (incluirSubstituicao)
    substituicaoPronta ??= sondarGuardado('substituicao', (sinal) =>
      api.disponibilidadeSubstituicao(sinal),
    ).then((resposta) => 'disponivel' in resposta && resposta.disponivel);
}

/** `null` quando a fatia está desligada ou a sessão não serve: a seção é desenhada em estado
 * honesto de indisponibilidade em vez de falhar ao carregar. */
function servicoSubstituicaoCm(
  disponivel: boolean,
): ReturnType<typeof criarServicoSubstituicaoCmHttp> | null {
  if (!disponivel) return null;
  try {
    const servico = criarServicoSubstituicaoCmHttp(identidadeAtual);
    return {
      ...servico,
      registrar: aoConfirmarGravacaoNaCarteira(servico.registrar),
      encerrar: aoConfirmarGravacaoNaCarteira(servico.encerrar),
    };
  } catch {
    return null;
  }
}

async function comporSecaoCadastro(
  pacienteId: string,
  pendente: (valor: boolean) => void,
  acessoPerdido: (erro: unknown) => boolean,
  listarResponsaveis?: () => Promise<ResponsavelOpcao[]>,
): Promise<ReactElement> {
  const identidade = api.identidadeAtual();
  if (!identidade) throw new FalhaApi('nao_autenticado', 401);
  const [
    { TelaEdicaoPaciente },
    { TelaContatoPaciente },
    { criarServicoEdicaoPacienteHttp },
    edicaoDisponivel,
    substituicaoCmDisponivel,
  ] = await Promise.all([
    import('./editar-paciente.js'),
    import('./contatos-paciente.js'),
    import('./servico-edicao-paciente-http.js'),
    sondagemEdicao?.then((resposta) => 'disponivel' in resposta && resposta.disponivel),
    substituicaoPronta,
  ]);
  const estado = { edicao: false, contato: false };
  const sincronizar = () => pendente(estado.edicao || estado.contato);
  const servicoEdicao = edicaoDisponivel ? criarServicoEdicaoPacienteHttp(identidadeAtual) : null;
  const edicao = servicoEdicao
    ? createElement(TelaEdicaoPaciente, {
        pacienteId,
        servico: {
          ...servicoEdicao,
          ciclo: {
            ...servicoEdicao.ciclo,
            editar: aoConfirmarGravacaoNaCarteira(servicoEdicao.ciclo.editar),
          },
          ...(listarResponsaveis ? { listarResponsaveis } : {}),
          substituicao: servicoSubstituicaoCm(substituicaoCmDisponivel === true),
        },
        acessoPerdido,
        alteracaoPendente: (valor) => {
          estado.edicao = valor;
          sincronizar();
        },
      })
    : createElement('p', null, 'A edição do cadastro ainda não está disponível neste ambiente.');
  return createElement(
    'div',
    { className: 'ficha-secao-colunas' },
    createElement(
      'div',
      { className: 'min-w-0' },
      servicoEdicao
        ? createElement(
            'section',
            {
              className: 'mb-sistema-5 grid min-w-0 gap-sistema-3',
              'aria-label': 'Foto do paciente',
            },
            createElement('h2', { className: 'm-0 text-secao' }, 'Foto do paciente'),
            createElement(EditorFotoPerfil, {
              servico: api.servicoFotoPerfil({ escopo: 'paciente', id: pacienteId }),
              aviso: 'Opcional. Visível somente no Cadastro para quem tem acesso à identificação.',
            }),
          )
        : null,
      edicao,
    ),
    createElement(
      'div',
      { className: 'min-w-0' },
      createElement(TelaContatoPaciente, {
        pacienteId,
        api,
        identidade: { ...identidade },
        acessoPerdido,
        alteracaoPendente: (valor) => {
          estado.contato = valor;
          sincronizar();
        },
      }),
    ),
  );
}

function SecaoExecucaoTurno({
  pacienteId,
  nomeCaso,
  atual,
  pendente,
  comTurno,
  confirmarAberturaNoBotao,
  turnoParaEncerrar,
  m,
}: {
  pacienteId: string;
  nomeCaso?: string;
  atual: Sessao;
  pendente: (valor: boolean) => void;
  comTurno: boolean;
  confirmarAberturaNoBotao?: boolean;
  turnoParaEncerrar?: string;
  m: ModulosTurno;
}) {
  const [tela, definirTela] = useState<ReactElement | null>(null);

  useLayoutEffect(() => {
    const identidade = identidadeAtual();
    const audiencia = assinaturaSessao(atual);
    let ativa = true;
    const identidadeDaSecao = () => {
      const corrente = identidadeAtual();
      return ativa &&
        identidade &&
        corrente &&
        sessao &&
        assinaturaSessao(sessao) === audiencia &&
        fichaPaciente?.id === pacienteId &&
        corrente.usuario_id === identidade.usuario_id &&
        corrente.session_id === identidade.session_id
        ? corrente
        : null;
    };
    const servico = m.criarServicoTurnoExecucaoHttp(pacienteId, identidadeDaSecao);
    const tarefas = m.criarServicoTarefasHttp(identidadeDaSecao);
    const conversao = {
      responsaveis: portasResponsavelConversao(pacienteId),
      consultar: (registroId: string) =>
        servico.consultarConversaoOcorrencia({ registro_id: registroId }),
      contexto: async () => {
        const [capacidade, diario] = await Promise.all([
          tarefas.consultarDisponibilidade(pacienteId),
          consultarDisponibilidadeDiario(),
        ]);
        return {
          escrita_disponivel: capacidade.escrita_disponivel && diario.disponivel,
          areas: diario.areas,
        };
      },
      criarCiclo: (gravar: Parameters<ModulosTurno['criarCicloTarefaCuidado']>[0]['gravar']) =>
        m.criarCicloTarefaCuidado({
          identidadeAtual: identidadeDaSecao,
          ...portasBarreiraTarefa(),
          gravar: aoConfirmarGravacaoNaCarteira(gravar),
        }),
    };
    const opcoes = {
      usuarioId: atual.usuario.id,
      diarioNoTurno:
        atual.usuario.perfil === 'profissional' && atual.usuario.funcao !== 'case_manager',
      administrador: atual.usuario.perfil === 'administrador',
      acessoPerdido: (erro?: unknown) => {
        if (ativa) acessoPerdido(erro ?? new FalhaApi('nao_autenticado', 401));
      },
      alteracaoPendente: pendente,
      acompanharRevalidacao: (revalidar: (sinal: AbortSignal) => Promise<void>) => {
        const aberto = { pacienteId, revalidar };
        turnoAberto = aberto;
        return () => {
          if (turnoAberto === aberto) turnoAberto = null;
        };
      },
      conversao,
      confirmarAberturaNoBotao,
      turnoParaEncerrar,
      // Item 35, A6: nome do caso de uma operação pendente de outro caso, pela carteira já lida.
      nomeDoCaso: async (id: string) => {
        const item = (
          await lerGuardado(recursoCarteira(), (sinal) =>
            api.listarPacientes(undefined, undefined, sinal),
          )
        ).itens.find((caso) => caso.id.toLowerCase() === id.toLowerCase());
        return item ? (item.nome_preferencia ?? item.nome) : undefined;
      },
      exportaCaso:
        atual.usuario.perfil === 'administrador' || gestaoDoCaso(atual, pacienteId) === true,
      // FR-073/FR-078/FR-079. Criados sob demanda: a seção da ficha não faz pedido nenhum
      // antes de ser aberta. Esconder a seção não autoriza nada — servidor e banco decidem.
      criarServicosFicha: () => ({
        ficha: m.criarServicoFichaPlantaoHttp(identidadeDaSecao),
        modelo: criarServicoModeloFormularioHttp(identidadeDaSecao, 'ficha_plantao'),
        papeis: criarServicoPapelDeclaradoHttp(identidadeDaSecao),
        estados: criarServicoEstadoEmocionalHttp(identidadeDaSecao),
      }),
    };
    definirTela(
      comTurno
        ? createElement(m.TurnoComExecucao, {
            pacienteId,
            nomeCaso,
            turno: m.criarServicoTurnoHttp(identidadeDaSecao),
            execucao: servico,
            opcoes,
          })
        : createElement(m.ExecucaoTurno, {
            pacienteId,
            turno: null,
            servico,
            opcoes: { ...opcoes, diarioNoTurno: false, nomeCaso },
          }),
    );
    return () => {
      // A ficha troca o painel com flushSync. Os filhos terminam o desmonte no
      // mesmo commit em que este cancelamento libera uma resposta pendente.
      ativa = false;
      servico.desmontar();
    };
  }, [
    pacienteId,
    nomeCaso,
    atual,
    pendente,
    comTurno,
    confirmarAberturaNoBotao,
    turnoParaEncerrar,
    m,
  ]);

  return tela;
}

type ComandosDetalheEquipe = {
  acoesEquipe: readonly AcaoFichaEquipe[];
  aoAbrirDestino: (acao: AcaoFichaEquipe, necessidade?: string) => void;
};

type TelaVisao = typeof import('./visao-caso.js').TelaVisaoCaso;
type PropsVisao = ComponentProps<TelaVisao>;
type FonteSituacao = NonNullable<PropsVisao['fontes']['situacao']>;

function secaoDaAcaoEquipe(acao: AcaoFichaEquipe): string | undefined {
  if (acao === 'agendar-compromisso') return undefined;
  return acao === 'novo-objetivo' ? 'plano' : atalhosCaso[acao].secao;
}

function acoesDasSecoes(acoes: readonly AcaoFichaEquipe[], secoes: readonly string[]) {
  return acoes.filter((acao) => {
    const secao = secaoDaAcaoEquipe(acao);
    return !secao || secoes.includes(secao);
  });
}

function FichaComAudiencia(props: ComponentProps<typeof TelaFicha>) {
  const disponiveis = useSyncExternalStore(assinarSecoesDaFicha, secoesDisponiveisDaFicha);
  const suspensa = useSyncExternalStore(assinarSecoesDaFicha, leituraDaVisaoSuspensa);
  if (!disponiveis) return null;
  return createElement(TelaFicha, {
    ...props,
    consultarRetrato: suspensa ? undefined : props.consultarRetrato,
    secoes: props.secoes.filter(({ id }) => disponiveis.includes(id)),
    acoesEquipe: acoesDasSecoes(props.acoesEquipe ?? [], disponiveis),
  });
}

function VisaoComAudiencia({
  Tela,
  visao,
  sondagem,
  listarResponsaveis,
}: {
  Tela: TelaVisao;
  visao: PropsVisao;
  sondagem: Promise<SondagemEdicao> | undefined;
  listarResponsaveis: (() => Promise<ResponsavelOpcao[]>) | undefined;
}) {
  const disponiveis = useSyncExternalStore(assinarSecoesDaFicha, secoesDisponiveisDaFicha);
  const suspensa = useSyncExternalStore(assinarSecoesDaFicha, leituraDaVisaoSuspensa);
  if (!disponiveis) return null;
  const fontes = suspensa ? {} : { ...visao.fontes };
  const fontesDiretas = suspensa ? {} : { ...visao.fontesDiretas };
  const fonteDaSecao = {
    anamnese: 'anamnese',
    contexto: 'contexto',
    documentos: 'documentos',
    'linha-tempo': 'linhaTempo',
    pendencias: 'pendencias',
    plano: 'objetivos',
    rede: 'rede',
    tarefas: 'tarefas',
    diario: 'relatos',
  } as const;
  for (const [secao, fonte] of Object.entries(fonteDaSecao)) {
    if (!disponiveis.includes(secao)) {
      delete fontes[fonte];
      delete fontesDiretas[fonte];
    }
  }
  const atual = {
    ...visao,
    cadastroGuiado:
      !suspensa && disponiveis.includes(secaoInicialCadastroGuiado)
        ? visao.cadastroGuiado
        : undefined,
    fontes,
    fontesDiretas,
    secoesAtivas: suspensa ? [] : disponiveis,
    registrarExportacao:
      !suspensa && disponiveis.includes('exportacao') ? visao.registrarExportacao : undefined,
    diarioDisponivel: disponiveis.includes('diario'),
    acoesEquipe: acoesDasSecoes(visao.acoesEquipe ?? [], disponiveis),
  };
  return sondagem && disponiveis.includes('cadastro')
    ? createElement(VisaoComSituacao, {
        Tela,
        visao: atual,
        sondagem,
        listarResponsaveis,
        suspensa,
      })
    : createElement(Tela, atual);
}

function confirmarVinculoDaVisao(id: string, sinal: AbortSignal) {
  return lerGuardado(
    ['visao', id, 'vinculo'],
    (signal) => api.confirmarVinculoPaciente(id, signal),
    0,
    sinal,
  );
}

function VisaoComSituacao({
  Tela,
  visao,
  sondagem,
  listarResponsaveis,
  suspensa,
}: {
  Tela: TelaVisao;
  visao: PropsVisao;
  sondagem: Promise<SondagemEdicao>;
  listarResponsaveis?: (() => Promise<ResponsavelOpcao[]>) | undefined;
  suspensa: boolean;
}) {
  const [tentativa, definirTentativa] = useState(0);
  const [situacao, definirSituacao] = useState<FonteSituacao>();
  const [falha, definirFalha] = useState<string>();
  const id = visao.paciente.id;
  const perderAcesso = visao.acessoPerdido;
  useLayoutEffect(() => {
    if (suspensa) {
      definirSituacao(undefined);
      return;
    }
    const controle = new AbortController();
    const { signal } = controle;
    const tentar =
      tentativa === 0
        ? sondagem
        : api.disponibilidadeEdicao(signal).catch((erro: unknown) => ({ erro }));
    void tentar.then((resposta) => {
      if (signal.aborted) return;
      if ('erro' in resposta) {
        if (semPermissao(resposta.erro)) return;
        if (exigeNovoAcesso(resposta.erro)) perderAcesso(resposta.erro);
        else definirFalha(mensagemFalha(resposta.erro));
        return;
      }
      if (tentativa > 0 && sondagemEdicao === sondagem) sondagemEdicao = Promise.resolve(resposta);
      if (resposta.disponivel) {
        definirSituacao({
          consultarPaciente: async () => {
            signal.throwIfAborted();
            const inicial = edicaoDaAbertura;
            edicaoDaAbertura = undefined;
            if (
              inicial?.paciente.id === id &&
              Date.now() - inicial.recebidaEm < PRAZO_PRELEITURA_MS
            )
              return inicial.paciente;
            return api.consultarPaciente(id, signal);
          },
          ...(listarResponsaveis
            ? {
                listarResponsaveis: async () => {
                  signal.throwIfAborted();
                  try {
                    const opcoes = await listarResponsaveis();
                    signal.throwIfAborted();
                    return opcoes;
                  } catch (erro) {
                    if (!semPermissao(erro)) throw erro;
                    return [];
                  }
                },
              }
            : {}),
        });
      }
    });
    return () => controle.abort();
  }, [id, listarResponsaveis, perderAcesso, sondagem, suspensa, tentativa]);

  return createElement(Tela, {
    ...visao,
    etapaEAndamento: createElement(
      Fragment,
      null,
      visao.etapaEAndamento,
      falha
        ? createElement(EstadoErro, {
            titulo: 'Situação e responsável',
            texto: falha,
            acao: createElement(
              'button',
              {
                type: 'button',
                className: classesBotao({ peso: 'secundario' }),
                onClick: () => {
                  definirFalha(undefined);
                  definirTentativa((valor) => valor + 1);
                },
              },
              'Tentar novamente',
            ),
          })
        : null,
    ),
    fontes: { ...visao.fontes, ...(!suspensa && situacao ? { situacao } : {}) },
  });
}

type PropsPortal = ComponentProps<typeof import('./portal-familia.js').PortalFamilia>;

const PedidosDoPortal = lazy(() =>
  import('./pedidos-familiares.js').then(({ PedidosFamiliares }) => ({
    default: PedidosFamiliares,
  })),
);

function PortalComAudiencia({
  Tela,
  ...props
}: Omit<PropsPortal, 'secoes'> & {
  Tela: typeof import('./portal-familia.js').PortalFamilia;
}) {
  const secoes = useSyncExternalStore(assinarSecoesDaFicha, secoesDisponiveisDaFicha);
  if (!secoes) return null;
  return createElement(Tela, { ...props, secoes });
}

function chavePortalFamiliar(pacienteId: string, sessao: Sessao): string[] {
  return ['portal-familia', pacienteId, assinaturaSessao(sessao)];
}

function acessoPortalFamiliar(pacienteId: string, atual: Sessao): AcessoPortalFamilia {
  const abertura = consultaFicha;
  const escopo = chavePortalFamiliar(pacienteId, atual);
  const descartarPortal = () => {
    const identidade = api.identidadeAtual();
    if (identidade) modConsultas?.descartarGrupoDeLeituras(identidade, ...escopo);
  };
  const vinculada = () =>
    abertura === consultaFicha &&
    ['dados', 'agenda-familiar', 'mensagens-familia'].includes(ficha?.secaoAtual() ?? '') &&
    fichaPaciente?.id === pacienteId &&
    sessao?.session_id === atual.session_id &&
    sessao.usuario.id === atual.usuario.id;
  const perdeuAcesso = (erro: unknown) => {
    if (!vinculada()) return;
    descartarPortal();
    if (semPermissao(erro)) {
      const focar = fichaView.contains(document.activeElement);
      descartarVinculoDaFicha(pacienteId);
      trocarRota('#carteira');
      mostrarCarteira(true);
      if (focar) focarTituloCasca();
      aviso(
        'workspace-feedback',
        'Não foi possível confirmar acesso à ficha. Confira a lista.',
        'error',
      );
    } else acessoPerdido(erro);
  };
  return {
    avisos: {
      consultar: (cursor, sinal) => api.consultarAvisosFamilia(pacienteId, cursor, sinal),
      marcar: (item, cursor, sinal) => api.marcarAvisoFamilia(pacienteId, item, cursor, sinal),
      aoPerderAcesso: perdeuAcesso,
    },
    rede: {
      consultar: (sinal) => api.consultarRedeFamilia(pacienteId, sinal),
      centro: () =>
        fichaPaciente?.id === pacienteId
          ? (fichaPaciente.nome_preferencia ?? fichaPaciente.nome)
          : undefined,
      aoPerderAcesso: perdeuAcesso,
    },
    consultarAcompanhamento: (sinal) => api.consultarAcompanhamentoFamilia(pacienteId, sinal),
    consultarUltimoTurno: (sinal) => api.consultarUltimoTurnoCompartilhado(pacienteId, sinal),
    consultarFeed: (sinal, cursor) =>
      lerGuardado(
        [...escopo, 'feed', cursor ?? ''],
        (signal) => api.consultarPortalFamilia(pacienteId, signal, cursor),
        cursor ? 0 : RETENCAO_LEITURA_MS,
        sinal,
      ),
    consultarPlano: (sinal) =>
      lerGuardado(
        [...escopo, 'plano'],
        async (signal) => {
          const pagina = await criarServicoPlanoHttp(identidadeAtual).consultarObjetivos(
            pacienteId,
            undefined,
            signal,
          );
          const publicados = pagina.itens.filter(({ visibilidade }) => visibilidade === 'publica');
          return {
            itens: publicados.slice(0, 3).map(({ objetivo_id, objetivo }) => ({
              id: objetivo_id,
              descricao: objetivo.descricao,
              estado: objetivo.estado,
              dataRevisao: objetivo.dataRevisao,
            })),
            mais: publicados.length > 3 || pagina.proximo_cursor !== null,
          };
        },
        RETENCAO_LEITURA_MS,
        sinal,
      ),
    // Cada montagem relê o feed. Não remova a mesma chave aqui: isso cancelaria
    // um GET explícito de atualização que já pode estar em andamento.
    marcarVisto: (corte, sinal) => api.marcarPortalFamilia(pacienteId, corte, sinal),
    aoDesativar: descartarPortal,
    aoPerderAcesso: perdeuAcesso,
    aoNegarPlano: () => {
      if (vinculada()) negarSecaoDaFicha('plano');
    },
    confirmarEscopo: async (erro, sinal) => {
      if (erro instanceof FalhaApi && erro.status === 401) {
        // O Plano tem entrada própria. A sessão só é descartada quando sua rota
        // canônica confirma a recusa; um 401 isolado do Plano não derruba o feed.
        let confirmada: Sessao;
        try {
          confirmada = await api.consultarSessao(sinal);
        } catch (falha) {
          if (exigeNovoAcesso(falha)) throw new FalhaApi('nao_autenticado', 401);
          throw falha;
        }
        if (assinaturaSessao(confirmada) !== assinaturaSessao(atual))
          throw new FalhaApi('nao_autenticado', 401);
      }
      sinal.throwIfAborted();
      const confirmado = await api.consultarPacienteFamiliar(pacienteId, sinal);
      if (confirmado.id !== pacienteId) throw new FalhaApi('servico_indisponivel');
    },
    marca: { corte: undefined },
  };
}

/** Pedir retorno abre o formulário de mensagem com o Portal confirmado no feed (mesma leitura
 * guardada da página inicial). 404, recusa ou falha devolvem o Diário comum. */
async function comunicacaoDoPortalAtiva(portal: AcessoPortalFamilia): Promise<boolean> {
  try {
    await portal.consultarFeed(new AbortController().signal);
    return true;
  } catch {
    return false;
  }
}

class RecusaTitularCadastro extends FalhaApi {
  constructor() {
    super('sem_permissao', 403);
  }
}

type IntencaoFicha = AtalhoCaso | 'novo-objetivo' | 'abrir-turno-hoje' | EncerrarTurnoDoHoje;

function secoesDaFicha(
  paciente: PacienteFicha,
  atual: Sessao,
  acessoPerdido: (erro: unknown) => boolean,
  intencao: { atual?: IntencaoFicha; necessidade?: string },
  comandosEquipe: ComandosDetalheEquipe,
): SecaoFicha[] {
  const acessoPerdidoDocumentos = (erro: unknown) => {
    if (sessao?.session_id !== atual.session_id || sessao.usuario.id !== atual.usuario.id) return;
    const ativa = ficha;
    const secao = ativa?.secaoAtual();
    if (
      fichaPaciente?.id !== paciente.id ||
      (secao !== 'documentos' && secao !== secaoDoPassoCadastro('consentimentos'))
    )
      return;
    acessoPerdido(erro);
    if (atual.usuario.perfil === 'familia' || !semPermissao(erro) || reconfirmacaoDocumentos)
      return;

    const controle = new AbortController();
    reconfirmacaoDocumentos = controle;
    void confirmarVinculoDaVisao(paciente.id, controle.signal)
      .catch((falha: unknown) => {
        if (controle.signal.aborted || ficha !== ativa) return;
        if (semPermissao(falha)) {
          descartarVinculoDaFicha(paciente.id);
          trocarRota('#carteira');
          mostrarCarteira(true);
          aviso(
            'workspace-feedback',
            'Não foi possível confirmar acesso à ficha. Confira a lista.',
            'error',
          );
        } else if (exigeNovoAcesso(falha)) acessoPerdido(falha);
      })
      .finally(() => {
        if (reconfirmacaoDocumentos === controle) reconfirmacaoDocumentos = null;
      });
  };
  if (atual.usuario.perfil === 'familia') {
    const portal = acessoPortalFamiliar(paciente.id, atual);
    return [
      {
        id: 'dados',
        rotulo: 'Dados da pessoa acompanhada',
        portalFamiliar: true,
        compor: async (_pendente, pontos) => {
          // C3: com a entrada da 2A desligada, nenhuma parte dela é montada no Portal.
          const [
            { PortalFamilia },
            { TelaDadosFamiliar, SecaoCadastroRelatoFamiliar },
            relatoDisponivel,
            { EdicaoNomePreferencia },
            { EdicaoContatosFamilia },
            { CirculoFamiliar },
          ] = await Promise.all([
            import('./portal-familia.js'),
            import('./secao-dados-familiar.js'),
            api.disponibilidadeRelatoPortal(AbortSignal.timeout(5000)),
            import('./cadastro-familia.js'),
            import('./contatos-familia.js'),
            import('./circulo-familiar.js'),
          ]);
          const escopoEdicao = JSON.stringify([assinaturaSessao(atual), paciente.id]);
          return createElement(PortalComAudiencia, {
            Tela: PortalFamilia,
            pacienteId: paciente.id,
            pontos,
            acesso: portal,
            pedidosAcesso: createElement(
              Suspense,
              { fallback: null },
              createElement(PedidosDoPortal, {
                key: escopoEdicao,
                pacienteId: paciente.id,
                servico: api,
                aoPerderAcesso: portal.aoPerderAcesso,
              }),
            ),
            circulo: createElement(CirculoFamiliar, {
              key: escopoEdicao,
              pacienteId: paciente.id,
              servico: api,
              aoPerderAcesso: portal.aoPerderAcesso,
            }),
            // 2C-1 e 2C-2: a chave remonta os cartões na troca de sessão ou de caso (nada de texto
            // antigo). Cada cartão some sozinho com a sua função desligada.
            edicaoCadastro: createElement(
              Fragment,
              null,
              createElement(EdicaoNomePreferencia, {
                key: `nome-${escopoEdicao}`,
                pacienteId: paciente.id,
                servico: api,
                aoPerderAcesso: portal.aoPerderAcesso,
              }),
              createElement(EdicaoContatosFamilia, {
                key: `contatos-${escopoEdicao}`,
                pacienteId: paciente.id,
                servico: api,
                aoPerderAcesso: portal.aoPerderAcesso,
              }),
            ),
            cadastroRelato: relatoDisponivel
              ? createElement(SecaoCadastroRelatoFamiliar, {
                  dados: paciente,
                  escopoSessao: assinaturaSessao(atual),
                  servico: api,
                  aoPerderAcesso: portal.aoPerderAcesso,
                })
              : undefined,
            legado: createElement(TelaDadosFamiliar, {
              pacienteId: paciente.id,
              servico: api,
              acessoPerdido,
            }),
          });
        },
      },
      ...(['agenda-familiar', 'mensagens-familia'] as const).map(
        (id): SecaoFicha => ({
          id,
          rotulo: id === 'agenda-familiar' ? 'Agenda' : 'Mensagens',
          destinoPortal: true,
          compor: async () =>
            createElement(
              (await import('./acompanhamento-familia.js')).SecaoAcompanhamentoFamilia,
              {
                tipo: id,
                pacienteId: paciente.id,
                consultar: portal.consultarAcompanhamento,
                diarioLiberado: secoesDisponiveisDaFicha()?.includes('diario') === true,
                aoPerderAcesso: portal.aoPerderAcesso,
                pedirRemarcacao: (
                  compromissoId: string,
                  entrada: Parameters<typeof api.pedirRemarcacaoFamilia>[2],
                ) => api.pedirRemarcacaoFamilia(paciente.id, compromissoId, entrada),
              },
            ),
        }),
      ),
      ...(['diario', 'falar-com-equipe'] as const).map(
        (id): SecaoFicha => ({
          id,
          rotulo: id === 'diario' ? 'Diário' : 'Pedir retorno',
          destinoPortal: id === 'falar-com-equipe' ? true : undefined,
          descarte: descarteDiario,
          compor: async (pendente) => {
            if (id === 'falar-com-equipe' && !(await comunicacaoDoPortalAtiva(portal))) {
              // Endereço salvo com o Portal desligado ou indeterminado: o relato volta
              // ao Diário comum, sem pedido de retorno pré-marcado.
              const aberta = ficha;
              if (fichaPaciente?.id === paciente.id && aberta?.secaoAtual() === id)
                void aberta.selecionar('diario', { confirmar: false });
              return createElement(EsperaComForma, {
                forma: 'linhas',
                rotulo: 'Abrindo o Diário…',
              });
            }
            const destaque =
              itemDaRotaFicha(paciente.id, id) ??
              (id === 'diario' && retornoEmDestaque?.pacienteId === paciente.id
                ? retornoEmDestaque.registroId
                : undefined);
            retornoEmDestaque = undefined;
            pedirAreasDoDiario();
            // Sem entrada por áudio aqui de propósito: `transcricao-audio-relato` ainda não
            // tem o planejamento fechado nem cobre sessão familiar — família digita o relato.
            return createElement((await import('./diario.js')).TelaDiario, {
              destacarRegistro: destaque,
              pacienteId: paciente.id,
              usuarioId: atual.usuario.id,
              servico: criarServicoDiarioHttp(identidadeAtual),
              registrarRevalidacao: acompanharRevalidacaoDoDiario(paciente.id),
              obterAreas: () => areasDiario,
              acessoPerdido,
              alteracaoPendente: pendente,
              ehFamilia: true,
              solicitarRetorno: id === 'falar-com-equipe',
            });
          },
        }),
      ),
      {
        id: 'relatorios-turno',
        rotulo: 'Relatórios do cuidado',
        compor: async (pendente) =>
          createElement(
            (await import('./turno-execucao-relatorios-familia.js')).RelatoriosTurnoFamilia,
            {
              pacienteId: paciente.id,
              identidadeAtual,
              acessoPerdido,
              alteracaoPendente: pendente,
            },
          ),
      },
      {
        id: 'relatorio-mensal',
        rotulo: 'Relatório do mês',
        compor: async () =>
          createElement((await import('./relatorio-mensal.js')).RelatorioMensalFamilia, {
            pacienteId: paciente.id,
            servico: { listar: (id, sinal) => api.relatorioMensalFamilia(id, sinal) },
            aoPerderAcesso: portal.aoPerderAcesso,
          }),
      },
      {
        id: 'plano',
        rotulo: 'Plano de cuidado',
        rotuloAtalho: 'Ver plano',
        compor: async (pendente) =>
          // Família só lê (banco filtra por `visibilidade='publica'`, migration
          // `20261124110000`); por isso não entra em `planoAberto` nem no mecanismo de
          // reconfirmação de acesso do rascunho do colaborador (que leva a `'visao'`, seção
          // que a família não tem) — família não grava, não tem rascunho nem reserva a perder.
          createElement(
            'div',
            { className: 'grid min-w-0 gap-sistema-4' },
            // FR-117: progresso publicado, carregado à parte e sem bloquear os objetivos.
            createElement(
              'details',
              { className: 'francescato-painel min-w-0' },
              createElement(
                'summary',
                { className: 'cursor-pointer text-controle text-sistema-acao' },
                'Como a equipe avaliou o progresso?',
              ),
              createElement(RevisaoPlanoAssincrona, {
                key: `${sessao?.session_id}:${paciente.id}:familia`,
                api,
                pacienteId: paciente.id,
                familia: true,
              }),
            ),
            createElement((await import('./plano-cuidado.js')).TelaPlanoCuidado, {
              pacienteId: paciente.id,
              servico: criarServicoPlanoHttp(identidadeAtual),
              acessoPerdido,
              alteracaoPendente: pendente,
              ehFamilia: true,
              nomeDoUsuario: () => undefined,
            }),
          ),
      },
      {
        id: 'documentos',
        rotulo: 'Documentos',
        compor: async (pendente) => {
          const destaque = itemDaRotaFicha(paciente.id, 'documentos');
          // Família só lê (banco filtra por `audiencia='equipe_e_familia'`, migration
          // `20261124120000`); nunca anexa, então as categorias (só usadas pelo formulário de
          // envio) não precisam ser pedidas.
          return createElement((await import('./documentos-caso.js')).TelaDocumentosCaso, {
            pacienteId: paciente.id,
            servico: criarServicoDocumentosHttp(identidadeAtual),
            obterCategorias: () => [],
            acessoPerdido: acessoPerdidoDocumentos,
            alteracaoPendente: pendente,
            ehFamilia: true,
            destacarDocumento: destaque,
          });
        },
      },
      {
        id: 'orientacoes',
        rotulo: 'Orientações',
        compor: async () =>
          // A audiência é filtrada no servidor. A Família recebe somente leitura.
          createElement((await import('./orientacoes.js')).TelaOrientacoes, {
            pacienteId: paciente.id,
            servico: criarServicoOrientacoesHttp(identidadeAtual),
            acessoPerdido,
            ehFamilia: true,
          }),
      },
    ];
  }
  const autoriaNaFicha = (usuarioId: string) =>
    nomeDoUsuarioNaEquipe.consultar(usuarioId) ??
    (usuarioId === atual.usuario.id ? 'Sua conta' : undefined);
  const administraCadastro =
    atual.usuario.perfil === 'administrador' && atual.capacidades.includes('administrar_cadastro');
  const administraConcessoes =
    atual.usuario.perfil === 'administrador' &&
    atual.capacidades.includes('administrar_concessoes');
  // Um catálogo por ficha: a Visão e o Cadastro compartilham a equipe já consultada. A
  // primeira página é a mesma da casca e aceita o lido há menos de 30 s (item 5 do plano de
  // otimização de 03/12/2026): a Visão deixa de repetir a lista que a Carteira acabou de ler.
  // O servidor continua conferindo o responsável escolhido.
  const catalogoResponsaveis = administraConcessoes
    ? criarCatalogoResponsaveis((cursor) =>
        cursor
          ? api.listarProfissionais(cursor)
          : lerPrimeiraPaginaDaEquipe(NOVIDADE_NAO_CLINICA_MS),
      )
    : undefined;
  const podeConduzirCadastro =
    atual.usuario.perfil === 'profissional' && atual.usuario.funcao === 'case_manager';
  // Guarda apenas os estados dos passos na instância da ficha. Sair para a Visão relê
  // as versões vigentes; entre passos a resposta do salvamento atualiza o indicador.
  let progressoDoGuia: ProgressoCadastro | undefined;
  let catalogoAnamnese: ReturnType<typeof api.disponibilidadeHistoricoAnamnese> | undefined;
  const lerCatalogoAnamnese = () => {
    catalogoAnamnese ??= api.disponibilidadeHistoricoAnamnese().catch((erro: unknown) => {
      catalogoAnamnese = undefined;
      throw erro;
    });
    return catalogoAnamnese;
  };
  async function confirmarTitularDoGuia(sinal: AbortSignal) {
    const { casos } = await api.consultarMeusCasos({ paciente_id: paciente.id }, sinal);
    sinal.throwIfAborted();
    if (!casos.some(({ paciente_id, papel }) => paciente_id === paciente.id && papel === 'titular'))
      throw new RecusaTitularCadastro();
  }
  async function lerProgressoDoGuia(sinal: AbortSignal, atualizar: boolean) {
    if (progressoDoGuia && !atualizar) return progressoDoGuia;
    const id = paciente.id;
    if (atualizar) {
      await confirmarTitularDoGuia(sinal);
      catalogoAnamnese = undefined;
    }
    await confirmarVinculoDaVisao(id, sinal);
    sinal.throwIfAborted();
    const moduloTarefas = await import('./servico-tarefas-http.js');
    sinal.throwIfAborted();
    const leituras = await Promise.allSettled([
      criarServicoDocumentoPacienteHttp(
        identidadeAtual,
        'rede-cuidado',
        documentoRedeCuidadoSchema,
        'pessoas',
      ).consultar(id, sinal),
      criarServicoDocumentosHttp(identidadeAtual).consultar(id, sinal),
      api.consultarAnamneseParaFicha(id, sinal),
      lerCatalogoAnamnese(),
      moduloTarefas.criarServicoTarefasHttp(identidadeAtual).consultarTarefas(id, sinal),
      criarServicoSaudeHttp(identidadeAtual).consultar(id),
      criarServicoDocumentoPacienteHttp(
        identidadeAtual,
        'contexto-cuidado',
        documentoContextoCuidadoSchema,
        'elementos',
      ).consultar(id, sinal),
    ]);
    sinal.throwIfAborted();
    for (const resultado of leituras) {
      if (
        resultado.status === 'rejected' &&
        exigeNovoAcesso(resultado.reason) &&
        !semPermissao(resultado.reason)
      )
        throw resultado.reason;
    }
    const [rede, documentos, anamnese, roteiro, tarefas, saude, contexto] = leituras;
    const repasse =
      tarefas.status === 'fulfilled'
        ? tarefas.value.find((registro) => registro.tarefa_id === id)
        : undefined;
    progressoDoGuia = progressoCadastro({
      identificacao: repasse ? true : undefined,
      rede: rede.status === 'fulfilled' ? (rede.value?.conteudo ?? []) : undefined,
      documentos: documentos.status === 'fulfilled' ? documentos.value : undefined,
      anamnese: anamnese.status === 'fulfilled' ? anamnese.value.dados : undefined,
      roteiro:
        roteiro.status === 'fulfilled' && anamnese.status === 'fulfilled'
          ? roteiroConfiguradoDoGuia(
              lerRoteiroAnamnese(roteiro.value.roteiro ?? [], anamnese.value.faixa),
            )
          : undefined,
      saude: saude.status === 'fulfilled' ? saude.value : undefined,
      contexto: contexto.status === 'fulfilled' ? (contexto.value?.conteudo ?? []) : undefined,
    });
    // O estado da tarefa desta visita não integra o progresso guardado entre passos.
    const estado = repasse?.tarefa.estado;
    if (atualizar && (estado === 'pendente' || estado === 'em_andamento'))
      return { ...progressoDoGuia, estadoRepasse: estado } as const;
    return progressoDoGuia;
  }
  function atualizarProgressoDoGuia(dados: EvidenciasCadastro) {
    if (!progressoDoGuia) return;
    const { passos } = progressoCadastro(dados);
    const anteriores = { ...progressoDoGuia.passos };
    for (const { id } of PASSOS_CADASTRO)
      if (passos[id] !== 'indisponivel') anteriores[id] = passos[id];
    progressoDoGuia = resumirProgressoCadastro(anteriores);
  }
  let tarefaDaVisao: string | undefined;
  const secoes: SecaoFicha[] = [
    {
      id: 'visao',
      rotulo: 'Visão do caso',
      descarte:
        'Sair da Visão? Se uma mudança de etapa ficou sem confirmação, confira a etapa e o histórico ao voltar.',
      compor: async (alteracaoPendente) => {
        const aberturaDaVisao = consultaFicha;
        sondarCadastro();
        const sondagem = sondagemEdicao;
        const [{ TelaVisaoCaso }, { EtapaEAndamento }] = await Promise.all([
          import('./visao-caso.js'),
          import('./etapa-e-andamento.js'),
        ]);
        const id = paciente.id;
        const recursoEtapa = ['visao', id, 'etapa-atual', assinaturaSessao(atual)];
        const recursoAndamento = ['visao', id, 'andamento', assinaturaSessao(atual)];
        // bff-ficha: a primeira dobra e os blocos de baixo vêm da tela; cada bloco lê a sua parte
        // uma vez, e a rota dele é a reserva (tela desligada, bloco com erro, releitura).
        const tela = telaFichaDaAbertura(id, atual, aberturaDaVisao);
        const pelaTela = <T>(
          nome: Parameters<TelaFichaSobDemanda['ler']>[0],
          antiga: () => Promise<T>,
          sinal?: AbortSignal,
          mapear?: (dados: unknown) => T | undefined,
        ) =>
          tela && telaDaFicha?.cliente === tela ? tela.ler(nome, antiga, sinal, mapear) : antiga();
        const consultarEtapa = (sinal: AbortSignal) =>
          pelaTela(
            'etapa',
            () => api.consultarEtapaDaEquipe(id, sinal),
            sinal,
            (dados) => {
              const etapa = etapaCasoEquipeSchema.safeParse(dados);
              return etapa.success ? etapa.data : undefined;
            },
          );
        const consultarAndamento = (sinal: AbortSignal) =>
          pelaTela('andamento', () => api.consultarAndamentoDoCaso(id, sinal), sinal);
        const revisaoVisao = revisao;
        const confirmarVinculoFonte = (sinal: AbortSignal) => confirmarVinculoDaVisao(id, sinal);
        const revalidacaoDaEtapa = {
          registrarRevalidacao: (revalidar: (sinal: AbortSignal) => Promise<void>) => {
            const editor = { id, revalidar };
            etapaAberta = editor;
            return () => {
              if (etapaAberta === editor) etapaAberta = null;
            };
          },
        };
        const etapaEAndamento = createElement(EtapaEAndamento, {
          ...revalidacaoDaEtapa,
          fontes: {
            etapa: {
              ler: (sinal) => lerGuardado(recursoEtapa, consultarEtapa, undefined, sinal),
              lido: () => lidoGuardado<Awaited<ReturnType<typeof consultarEtapa>>>(recursoEtapa),
            },
            andamento: {
              ler: (sinal) => lerGuardado(recursoAndamento, consultarAndamento, undefined, sinal),
              lido: () =>
                lidoGuardado<Awaited<ReturnType<typeof consultarAndamento>>>(recursoAndamento),
            },
            historico: (sinal, antes) => api.consultarHistoricoDaEtapa(id, antes, sinal),
            registrar: async (entrada, chave, sinal) => {
              await api.registrarEtapa(id, entrada, chave, sinal);
              if (revisaoVisao !== revisao) return;
              const identidade = api.identidadeAtual();
              if (identidade)
                modConsultas?.descartarGrupoDeLeituras(identidade, 'carteira', 'rica');
              fecharDistribuicaoEtapas();
            },
            invalidarEtapa: () => esquecerGuardado(recursoEtapa),
            confirmarVinculo: confirmarVinculoFonte,
          },
          acessoPerdido,
          alteracaoPendente,
        });
        const linhaTempo = criarServicoLinhaTempoHttp(identidadeAtual);
        const documentos = criarServicoDocumentosHttp(identidadeAtual);
        const rede = criarServicoDocumentoPacienteHttp(
          identidadeAtual,
          'rede-cuidado',
          documentoRedeCuidadoSchema,
          'pessoas',
        );
        const plano = criarServicoPlanoHttp(identidadeAtual);
        const fontesExtras = {
          linhaTempo: {
            ...linhaTempo,
            consultar: ((pacienteId, opcoes, sinal) =>
              // A tela traz a prévia da Visão (5 itens, sem filtro nem cursor).
              opcoes && Object.keys(opcoes).length === 1 && opcoes.limite === 5
                ? pelaTela(
                    'linha_tempo',
                    () => linhaTempo.consultar(pacienteId, opcoes, sinal),
                    sinal,
                  )
                : linhaTempo.consultar(pacienteId, opcoes, sinal)) as typeof linhaTempo.consultar,
          },
          documentos: {
            ...documentos,
            consultar: (pacienteId: string, sinal?: AbortSignal) =>
              pelaTela(
                'documentos',
                () => documentos.consultar(pacienteId, sinal),
                sinal,
                // O compartilhamento no Drive não entra na Visão; a seção Documentos o confere.
                (dados) =>
                  (dados as Awaited<ReturnType<typeof documentos.consultar>>).map(
                    ({ compartilhamento, ...documento }) =>
                      (compartilhamento as string) === 'carregando'
                        ? documento
                        : { ...documento, compartilhamento },
                  ),
              ),
          },
          rede: {
            ...rede,
            consultar: (pacienteId: string, sinal?: AbortSignal) =>
              pelaTela('rede', () => rede.consultar(pacienteId, sinal), sinal),
          },
        };
        const tarefasDaVisao =
          atual.usuario.perfil === 'profissional' || atual.usuario.perfil === 'administrador'
            ? (await import('./servico-tarefas-http.js')).criarServicoTarefasHttp(identidadeAtual)
            : undefined;
        const visitaAtual = (sinal: AbortSignal) =>
          !sinal.aborted &&
          revisaoVisao === revisao &&
          aberturaDaVisao === consultaFicha &&
          !visaoSuspensa &&
          fichaPaciente?.id === id &&
          ficha?.secaoAtual() === 'visao' &&
          sessao?.session_id === atual.session_id &&
          sessao.usuario.id === atual.usuario.id &&
          sessao.usuario.perfil === 'profissional' &&
          sessao.usuario.funcao === 'case_manager' &&
          assinaturaSessao(sessao) === assinaturaSessao(atual);
        const visao = {
          ...comandosEquipe,
          evolucaoObjetivos: tarefasDaVisao
            ? {
                servico: criarServicoDiarioHttp(identidadeAtual),
                obterAreas: async () => {
                  await pedirAreasDoDiario();
                  return areasDiario;
                },
              }
            : undefined,
          aoAbrirTarefa: tarefasDaVisao
            ? (tarefaId: string) => {
                executarNaCasca(() => {
                  const aberta = ficha;
                  if (
                    !aberta ||
                    aberturaDaVisao !== consultaFicha ||
                    visaoSuspensa ||
                    aberta.secaoAtual() !== 'visao' ||
                    fichaPaciente?.id !== id ||
                    sessao?.session_id !== atual.session_id ||
                    !navegacaoDoCaso?.secoes.includes('tarefas')
                  )
                    return;
                  tarefaDaVisao = tarefaId;
                  void aberta.selecionar('tarefas', { confirmar: false }).finally(() => {
                    if (tarefaDaVisao === tarefaId) tarefaDaVisao = undefined;
                  });
                });
              }
            : undefined,
          etapaEAndamento,
          cadastroGuiado: podeConduzirCadastro
            ? createElement((await import('./cadastro-guiado-painel.js')).ResumoCadastroGuiado, {
                pacienteId: id,
                key: aberturaDaVisao,
                ler: lerProgressoDoGuia,
                lerAtribuicao: async (sinal, estado) => {
                  if (!tarefasDaVisao || !visitaAtual(sinal)) return;
                  try {
                    const { atribuicoes } = await api.consultarResponsaveisTarefas(id, sinal);
                    const candidata = atribuicaoInicialDoRepasse(atribuicoes, id, atual.usuario.id);
                    if (!candidata || !visitaAtual(sinal)) return;
                    // A atribuição pode ter demorado. Confirme as fontes da mesma visita
                    // sem reutilizar a prévia da tela ou bloquear a retomada do guia.
                    const [vinculo, titular, tarefas, atualizacao] = await Promise.allSettled([
                      api.confirmarVinculoPaciente(id, sinal),
                      confirmarTitularDoGuia(sinal),
                      tarefasDaVisao.consultarTarefas(id, sinal),
                      api.consultarResponsaveisTarefas(id, sinal),
                    ]);
                    if (!visitaAtual(sinal)) return;
                    if (vinculo.status === 'rejected' && exigeNovoAcesso(vinculo.reason)) {
                      acessoPerdido(vinculo.reason);
                      return;
                    }
                    for (const fonte of [titular, tarefas, atualizacao]) {
                      if (
                        fonte.status === 'rejected' &&
                        exigeNovoAcesso(fonte.reason) &&
                        !semPermissao(fonte.reason)
                      ) {
                        acessoPerdido(fonte.reason);
                        return;
                      }
                    }
                    if (
                      vinculo.status !== 'fulfilled' ||
                      titular.status !== 'fulfilled' ||
                      tarefas.status !== 'fulfilled' ||
                      atualizacao.status !== 'fulfilled'
                    )
                      return;
                    const repasse = tarefas.value.find((registro) => registro.tarefa_id === id);
                    if (
                      repasse?.tarefa.estado === estado &&
                      atribuicaoInicialDoRepasse(
                        atualizacao.value.atribuicoes,
                        id,
                        atual.usuario.id,
                      ) === candidata
                    )
                      return candidata;
                  } catch (erro) {
                    if (!visitaAtual(sinal) || !exigeNovoAcesso(erro)) return;
                    if (!semPermissao(erro)) {
                      acessoPerdido(erro);
                      return;
                    }
                    // Uma recusa só da fonte não fecha a ficha com vínculo vigente.
                    try {
                      await confirmarVinculoFonte(sinal);
                    } catch (falha) {
                      if (visitaAtual(sinal) && exigeNovoAcesso(falha)) acessoPerdido(falha);
                    }
                  }
                },
                aoRecusar: (erro) => {
                  if (erro instanceof RecusaTitularCadastro)
                    negarSecaoDaFicha(secaoInicialCadastroGuiado);
                  else acessoPerdido(erro);
                },
              })
            : undefined,
          // Aberturas explícitas e impressão devem revalidar cada fonte fora do retrato inicial.
          fontesDiretas: {
            rede,
            objetivos: plano,
            tarefas: tarefasDaVisao ?? undefined,
            pendencias: { consultar: (id, sinal) => api.consultarPendenciasDoCaso(id, sinal) },
          },
          emitenteDaSintese: () => nomeDoUsuarioNaEquipe.consultar(atual.usuario.id),
          registrarExportacao:
            administraCadastro ||
            (atual.usuario.perfil === 'profissional' && atual.usuario.funcao === 'case_manager')
              ? criarServicoExportacaoHttp(identidadeAtual).registrar
              : undefined,
          confirmarVinculoFonte,
          aoRecusarDocumentos: () => negarSecaoDaFicha('documentos'),
          paciente,
          guardadas: {
            ler: lerGuardado,
            lido: <D>(recurso: readonly string[]) =>
              visaoSemPrevia ? undefined : lidoGuardado<D>(recurso, RETENCAO_LEITURA_MS),
          },
          fontes: {
            relatos: (id, sinal) =>
              pelaTela('relatos', () => api.consultarRelatosEquipe(id, sinal), sinal),
            objetivos: {
              ...plano,
              consultarObjetivos: (pacienteId, cursor, sinal) =>
                cursor
                  ? plano.consultarObjetivos(pacienteId, cursor, sinal)
                  : pelaTela(
                      'plano',
                      () => plano.consultarObjetivos(pacienteId, cursor, sinal),
                      sinal,
                      // Com mais de 20 objetivos, a rota do Plano traz o cursor de continuação.
                      (dados) => {
                        const pagina = dados as { itens: unknown[]; mais: boolean };
                        return pagina.mais
                          ? undefined
                          : ({ itens: pagina.itens, proximo_cursor: null } as unknown as Awaited<
                              ReturnType<typeof plano.consultarObjetivos>
                            >);
                      },
                    ),
            },
            ...fontesExtras,
            ...(atual.usuario.perfil === 'profissional' && atual.usuario.funcao === 'case_manager'
              ? {
                  contexto: {
                    consultar: async (pacienteId: string, sinal: AbortSignal) => {
                      const documento = await criarServicoDocumentoPacienteHttp(
                        identidadeAtual,
                        'contexto-cuidado',
                        documentoContextoCuidadoSchema,
                        'elementos',
                      ).consultar(pacienteId, sinal);
                      return documento?.conteudo ?? [];
                    },
                  },
                }
              : {}),
            anamnese: {
              consultarAnamnese: (id, sinal) =>
                pelaTela('anamnese', () => api.consultarAnamnese(id, sinal), sinal),
            },
            ...(tarefasDaVisao
              ? {
                  tarefas: {
                    ...tarefasDaVisao,
                    consultarResponsaveis: (pacienteId: string, sinal: AbortSignal) =>
                      api.consultarResponsaveisTarefas(pacienteId, sinal),
                    consultarTarefas: (pacienteId: string, sinal?: AbortSignal) =>
                      pelaTela(
                        'tarefas',
                        () => tarefasDaVisao.consultarTarefas(pacienteId, sinal),
                        sinal,
                      ),
                  },
                }
              : {}),
            pendencias: {
              consultar: (id, sinal) =>
                pelaTela('pendencias', () => api.consultarPendenciasDoCaso(id, sinal), sinal),
            },
          },
          acessoPerdido,
        } satisfies PropsVisao;
        return createElement(VisaoComAudiencia, {
          Tela: TelaVisaoCaso,
          visao,
          sondagem: administraCadastro ? sondagem : undefined,
          listarResponsaveis: catalogoResponsaveis,
        });
      },
    },
    {
      id: 'linha-tempo',
      rotulo: 'Linha do tempo',
      compor: async () =>
        createElement((await import('./linha-tempo.js')).TelaLinhaTempo, {
          pacienteId: paciente.id,
          servico: criarServicoLinhaTempoHttp(identidadeAtual),
          acessoPerdido,
        }),
    },
    {
      id: 'anamnese',
      rotulo: 'Anamnese',
      descarte: descarteAnamnese,
      compor: async (pendente, _portal, modoCadastro) => {
        // Uma consulta só serve as duas coisas: se o histórico está ligado e o roteiro
        // sugerido (FR-003), que vem do catálogo em banco e é editável na administração.
        const passo = modoCadastro?.passo;
        const passoCadastro = passoDaAnamnese(passo) ? passo : undefined;
        const disponibilidade = modoCadastro
          ? lerCatalogoAnamnese()
          : api.disponibilidadeHistoricoAnamnese();
        /* A consulta parte ANTES da importação dinâmica de propósito: as duas correm
           juntas, e a seção abre mais cedo. O preço é uma janela em que a promessa existe
           e ninguém a escuta — os tratadores de verdade só são anexados nos argumentos
           abaixo, depois do `await`. Se ela falhar nessa janela, vira rejeição não
           tratada, que derruba o processo sem quebrar asserção nenhuma. Medido em
           26/11/2026 no portão de ativação.
           Este `catch` vazio não engole erro: ele apenas marca a promessa como escutada.
           Quem decide o que fazer com a falha continua sendo o `.catch` de cada argumento,
           que devolve `false` e lista vazia. */
        disponibilidade.catch(() => undefined);
        // C3: o painel do relato do Portal só monta com a entrada da 2A ligada. Nunca rejeita.
        const relatoDisponivel =
          // 2B (D2B-3): o case manager e a Administradora veem os relatos do Portal.
          mostraRelatosPortal(atual.usuario) && !modoCadastro
            ? api.disponibilidadeRelatoPortal(AbortSignal.timeout(5000))
            : Promise.resolve(false);
        const { TelaAnamnese } = await import('./anamnese.js');
        const anamnese = createElement(TelaAnamnese, {
          pacienteId: paciente.id,
          aoCriarObjetivo: modoCadastro
            ? undefined
            : (texto: string) => comandosEquipe.aoAbrirDestino('novo-objetivo', texto),
          caminhosDoCaso: modoCadastro
            ? undefined
            : {
                assinar: assinarSecoesDaFicha,
                ler: secoesDisponiveisDaFicha,
                abrir: (secao) => {
                  if (
                    fichaPaciente?.id !== paciente.id ||
                    ficha?.secaoAtual() !== 'anamnese' ||
                    !secoesDisponiveisDaFicha()?.includes(secao)
                  )
                    return;
                  seguirDestino(hashFicha(paciente.id, secao));
                },
              },
          servico: {
            consultarAnamneseParaFicha: api.consultarAnamneseParaFicha.bind(api),
            consultarHistoricoAnamnese: api.consultarHistoricoAnamnese.bind(api),
            salvarAnamnese: aoConfirmarGravacaoNaCarteira(api.salvarAnamnese.bind(api)),
          },
          // 14/12/2026 (dono): a Administradora também opera a pré-anamnese de qualquer caso.
          operarPreAnamnese:
            atual.usuario.perfil === 'profissional' || atual.usuario.perfil === 'administrador'
              ? (entrada, sinal) => api.operarPreAnamnese(paciente.id, entrada, sinal)
              : undefined,
          acessoPerdido,
          alteracaoPendente: pendente,
          passoCadastro,
          aoSalvarNoGuia: modoCadastro
            ? (anamnese, faixa) => {
                void disponibilidade.then(
                  ({ roteiro }) =>
                    modoCadastro.aoSalvar({
                      anamnese,
                      roteiro: roteiroConfiguradoDoGuia(lerRoteiroAnamnese(roteiro ?? [], faixa)),
                    }),
                  () => modoCadastro.aoSalvar({ anamnese }),
                );
              }
            : undefined,
          nomeDoUsuario: autoriaNaFicha,
          historicoHabilitado: disponibilidade
            .then((resultado) => resultado.disponivel)
            .catch(() => false),
          roteiroSugerido: disponibilidade.then(({ roteiro = [] }) => roteiro).catch(() => []),
        });
        if (!(await relatoDisponivel)) return anamnese;
        // 2B: lista os relatos do Portal e os incorpora; a chave descarta tudo na troca de
        // sessão ou de caso.
        const { AnamneseComRelatosPortal } = await import('./relatos-portal-cm.js');
        return createElement(AnamneseComRelatosPortal, {
          key: JSON.stringify([assinaturaSessao(atual), paciente.id]),
          servico: {
            listar: (sinal) => api.listarRelatosPortal(paciente.id, sinal),
            ler: (id, sinal) => api.lerRelatoParaIncorporar(paciente.id, id, sinal),
            incorporar: (id, sinal) => api.incorporarRelatoPortal(paciente.id, id, sinal),
          },
          acessoPerdido,
          anamnese,
        });
      },
    },
    {
      id: 'saude',
      rotulo: 'Saúde',
      descarte: descarteSaude,
      compor: async (pendente, _portal, modoCadastro) => {
        const servico = criarServicoSaudeHttp(identidadeAtual);
        return createElement((await import('./saude.js')).TelaSaude, {
          pacienteId: paciente.id,
          servico: { ...servico, salvar: aoConfirmarGravacaoNaCarteira(servico.salvar) },
          acessoPerdido,
          alteracaoPendente: pendente,
          aoSalvarNoGuia: modoCadastro ? (saude) => modoCadastro.aoSalvar({ saude }) : undefined,
        });
      },
    },
    {
      id: 'plano',
      rotulo: 'Plano de cuidado',
      descarte: descartePlano,
      compor: async (pendente) => {
        const abrirCriacao = intencao.atual === 'novo-objetivo';
        const necessidadeInicial = abrirCriacao ? intencao.necessidade : undefined;
        if (abrirCriacao) {
          intencao.atual = undefined;
          intencao.necessidade = undefined;
        }
        const servico = criarServicoPlanoHttp(identidadeAtual);
        const versaoPlano = revisao;
        const invalidarAndamento = (id: string) => {
          const identidade = api.identidadeAtual();
          if (identidade)
            modConsultas?.descartarGrupoDeLeituras(identidade, 'visao', id, 'andamento');
        };
        const confirmarMudancaNoPlano = () => {
          invalidarAndamento(paciente.id);
          return true;
        };
        const aberto = {
          pacienteId: paciente.id,
          servico: {
            ...servico,
            ciclo: {
              ...servico.ciclo,
              criar: aoConfirmarGravacaoNaCarteira(servico.ciclo.criar, confirmarMudancaNoPlano),
              encerrar: aoConfirmarGravacaoNaCarteira(
                servico.ciclo.encerrar,
                (estado) => estado === 'confirmada',
              ),
              consultar: async () => {
                const estado = await servico.ciclo.consultar();
                const recibo = estado.resultado_pendente;
                if (versaoPlano === revisao && recibo?.resultado === 'confirmada') {
                  invalidarAndamento(recibo.paciente_id);
                  atualizarCarteiraAposGravacao(recibo.paciente_id);
                }
                return estado;
              },
            },
            ...(servico.compartilharObjetivo
              ? {
                  compartilharObjetivo: aoConfirmarGravacaoNaCarteira(
                    servico.compartilharObjetivo,
                    confirmarMudancaNoPlano,
                  ),
                }
              : {}),
            revisarObjetivo: aoConfirmarGravacaoNaCarteira(
              servico.revisarObjetivo,
              confirmarMudancaNoPlano,
            ),
            ...(servico.aprovarObjetivo
              ? {
                  aprovarObjetivo: aoConfirmarGravacaoNaCarteira(
                    servico.aprovarObjetivo,
                    confirmarMudancaNoPlano,
                  ),
                }
              : {}),
          },
        };
        const [{ PlanoEquipe }, { criarServicoTarefasHttp }] = await Promise.all([
          import('./plano-equipe.js'),
          import('./servico-tarefas-http.js'),
        ]);
        return createElement(PlanoEquipe, {
          cliente: api,
          iniciarObjetivo: (texto: string) => comandosEquipe.aoAbrirDestino('novo-objetivo', texto),
          necessidadeInicial,
          lerTarefas: criarServicoTarefasHttp(identidadeAtual).consultarTarefas,
          key: `${sessao?.session_id}:${aberto.pacienteId}`,
          pacienteId: aberto.pacienteId,
          servico: aberto.servico,
          acessoPerdido,
          alteracaoPendente: pendente,
          ehFamilia: false,
          abrirCriacao,
          modelos: {
            api,
            mostrarEquipe: administraConcessoes || podeGerir,
            comporTarefa: (descricao, tarefaId, confirmada, cancelar, titulo, objetivoId) =>
              comporSecaoTarefas(aberto.pacienteId, pendente, acessoPerdido, {
                descricao,
                tarefaId,
                confirmada,
                cancelar,
                ...(titulo ? { titulo } : {}),
                ...(objetivoId ? { objetivoId } : {}),
              }),
          },
          nomeDoUsuario: autoriaNaFicha,
          acompanharRevalidacao: () => {
            planoAberto = aberto;
            return () => {
              if (planoAberto === aberto) planoAberto = null;
            };
          },
        });
      },
    },
    {
      id: 'crise',
      rotulo: 'Plano de crise',
      descarte: descarteCrise,
      compor: async (pendente) =>
        createElement((await import('./plano-crise.js')).TelaPlanoCrise, {
          pacienteId: paciente.id,
          servico: criarServicoPlanoCriseHttp(identidadeAtual),
          acessoPerdido,
          alteracaoPendente: pendente,
        }),
    },
  ];
  // 14/12/2026 (dono): a Administradora lê, cria e edita as tarefas de qualquer caso, sem
  // vínculo, e atribui o responsável. A autorização continua no banco.
  if (atual.usuario.perfil === 'profissional' || atual.usuario.perfil === 'administrador')
    secoes.push({
      id: 'tarefas',
      rotulo: 'Tarefas',
      descarte: descarteTarefa,
      compor: async (pendente) => {
        const alvo =
          sessao?.session_id === atual.session_id && fichaPaciente?.id === paciente.id
            ? tarefaDaVisao
            : undefined;
        tarefaDaVisao = undefined;
        return comporSecaoTarefas(paciente.id, pendente, acessoPerdido, undefined, alvo);
      },
    });
  if (atual.usuario.perfil === 'profissional')
    secoes.push({
      id: 'meu-turno',
      rotulo: 'Meu turno',
      // Visibilidade organiza a ficha; autorização continua no servidor e banco.
      compor: async (pendente) => {
        const confirmarAberturaNoBotao = intencao.atual === 'abrir-turno-hoje';
        const turnoParaEncerrar =
          typeof intencao.atual === 'object' ? intencao.atual.turnoParaEncerrar : undefined;
        if (confirmarAberturaNoBotao || turnoParaEncerrar) intencao.atual = undefined;
        return createElement(SecaoExecucaoTurno, {
          pacienteId: paciente.id,
          nomeCaso: paciente.nome_preferencia ?? paciente.nome,
          atual,
          pendente,
          comTurno: true,
          confirmarAberturaNoBotao,
          turnoParaEncerrar,
          m: await carregarTurno(),
        });
      },
    });
  if (atual.usuario.perfil === 'administrador')
    secoes.push({
      id: 'execucao-cuidado',
      rotulo: 'Execução e relatórios',
      compor: async (pendente) =>
        createElement(SecaoExecucaoTurno, {
          pacienteId: paciente.id,
          atual,
          pendente,
          comTurno: false,
          m: await carregarTurno(),
        }),
    });
  secoes.push({
    id: 'escala-turnos',
    rotulo: 'Escala de turnos',
    compor: async (pendente) =>
      createElement((await import('./escala-turno.js')).TelaEscalaTurno, {
        pacienteId: paciente.id,
        servico: (await import('./servico-turno-http.js')).criarServicoTurnoHttp(identidadeAtual),
        opcoes: {
          acessoPerdido: () => acessoPerdido(new FalhaApi('nao_autenticado', 401)),
          alteracaoPendente: pendente,
        },
      }),
  });
  if (administraCadastro)
    secoes.push({
      id: 'cadastro',
      rotulo: 'Cadastro',
      descarte: descarteCadastro,
      compor: async (pendente) => {
        sondarCadastro(true);
        return comporSecaoCadastro(paciente.id, pendente, acessoPerdido, catalogoResponsaveis);
      },
    });
  // J4a e J11: para profissional, as seções ficam disponíveis para composição somente
  // quando incluídas na navegação após a confirmação do papel.
  const podeGerir = atual.usuario.perfil === 'profissional';
  if (atual.usuario.perfil === 'administrador' || podeGerir)
    secoes.push({
      id: 'relatorio-mensal',
      rotulo: 'Relatório à família',
      descarte: 'Descartar a edição do relatório?',
      compor: async (pendente) =>
        createElement((await import('./relatorio-mensal.js')).RelatorioMensalEquipe, {
          pacienteId: paciente.id,
          alteracaoPendente: pendente,
          servico: {
            listar: (id, sinal) => api.listarRelatorioMensal(id, sinal),
            gravar: (id, comando, sinal) => api.gravarRelatorioMensal(id, comando, sinal),
          },
        }),
    });
  if (administraConcessoes || podeGerir)
    secoes.push({
      id: 'equipe',
      rotulo: 'Equipe com acesso',
      descarte: descarteEquipe,
      compor: async (pendente) =>
        createElement((await import('./selecao-profissional.js')).TelaSelecaoProfissional, {
          pacienteId: paciente.id,
          destacarVinculo: itemDaRotaFicha(paciente.id, 'equipe'),
          navegacao: {
            assinar: assinarSecoesDaFicha,
            ler: secoesDisponiveisDaFicha,
            administracao: atual.usuario.perfil === 'administrador' && administraConcessoes,
          },
          api,
          acessoPerdido,
          alteracaoPendente: pendente,
          // J4b: o CM escolhe pelo catálogo do caso (a alçada é conferida no banco).
          ...(administraConcessoes
            ? {}
            : {
                catalogo: catalogoEquipeDoCaso(paciente.id, atual),
                derivarId: (await import('./id-equipe-caso.js')).derivarIdEquipeCaso,
              }),
        }),
    });
  if (administraCadastro || podeGerir)
    secoes.push({
      id: 'gestao-caso',
      rotulo: 'Gestão do caso',
      compor: async (pendente) => {
        const [
          { PainelComplexidadeCaso },
          { PainelAlteracoesFamilia },
          { PainelAlteracoesContatosFamilia },
        ] = await Promise.all([
          import('./complexidade-caso.js'),
          import('./cadastro-familia.js'),
          import('./contatos-familia.js'),
        ]);
        // 2C-1: o histórico do que a família mudou, com "Desfazer". Some para quem não gere o caso.
        return createElement(
          Fragment,
          null,
          createElement(PainelComplexidadeCaso, {
            api,
            pacienteId: paciente.id,
            alteracaoPendente: pendente,
          }),
          createElement(PainelAlteracoesFamilia, {
            key: JSON.stringify([assinaturaSessao(atual), paciente.id]),
            pacienteId: paciente.id,
            servico: api,
            acessoPerdido,
          }),
          // 2C-2: os contatos que a família mudou, com "Desfazer".
          createElement(PainelAlteracoesContatosFamilia, {
            key: `contatos-${JSON.stringify([assinaturaSessao(atual), paciente.id])}`,
            pacienteId: paciente.id,
            servico: api,
            acessoPerdido,
          }),
        );
      },
    });
  if (administraCadastro || podeGerir)
    secoes.push({
      id: 'exportacao',
      rotulo: 'Exportação',
      compor: async (pendente) =>
        createElement((await import('./exportacao.js')).TelaExportacao, {
          pacienteId: paciente.id,
          servico: criarServicoExportacaoHttp(identidadeAtual),
          acessoPerdido,
          alteracaoPendente: pendente,
          pacienteRotulo: paciente.nome_preferencia ?? paciente.nome,
        }),
    });
  if (administraConcessoes || podeGerir)
    secoes.push({
      id: 'acesso-familia',
      rotulo: 'Acesso da família',
      compor: async () => {
        const [{ TelaAcessoFamilia }, { criarServicoVinculoFamiliaHttp }, { PedidosFamiliares }] =
          await Promise.all([
            import('./acesso-familia.js'),
            import('./servico-vinculo-familia-http.js'),
            import('./pedidos-familiares.js'),
          ]);
        const admin = atual.usuario.perfil === 'administrador';
        const convites = admin
          ? createElement((await import('./convites-familia.js')).TelaConvitesFamilia, {
              key: paciente.id,
              nomeCaso: nomeExibicao(paciente.nome),
              pacienteId: paciente.id,
              servico: criarServicoConviteFamiliaHttp(identidadeAtual),
              acessoPerdido,
            })
          : undefined;
        const manual = createElement(TelaAcessoFamilia, {
          key: paciente.id,
          nomeCaso: nomeExibicao(paciente.nome),
          pacienteId: paciente.id,
          modo: admin ? 'administracao' : 'case_manager',
          api: administraConcessoes ? api : undefined,
          acessos: administraConcessoes
            ? () => criarServicoAcessosHttp(identidadeAtual)
            : undefined,
          convites,
          servico: criarServicoVinculoFamiliaHttp(identidadeAtual),
          acessoPerdido,
        });
        const pedidos =
          atual.usuario.perfil === 'administrador' ||
          (atual.usuario.funcao === 'case_manager' && papelDoCaso(atual, paciente.id) === 'titular')
            ? createElement(PedidosFamiliares, {
                key: JSON.stringify([assinaturaSessao(atual), paciente.id]),
                pacienteId: paciente.id,
                servico: api,
                equipe: true,
                aoPerderAcesso: acessoPerdido,
              })
            : null;
        return createElement(Fragment, null, pedidos, manual);
      },
    });
  secoes.push({
    id: 'preferencias',
    rotulo: 'Preferências do caso',
    compor: async () =>
      createElement((await import('./preferencias-caso.js')).PreferenciasCaso, {
        lerSecoes: secoesDisponiveisDaFicha,
        assinar: assinarSecoesDaFicha,
        pacienteId: paciente.id,
        servico: servicoPendenciasGuardado(),
        api,
        acessoPerdido,
      }),
  });
  secoes.push(
    {
      id: 'pendencias',
      rotulo: 'Pendências',
      compor: async () =>
        createElement((await import('./pendencias-caso.js')).TelaPendenciasCaso, {
          pacienteId: paciente.id,
          servico: servicoPendenciasGuardado(),
          guardadas: { ler: lerGuardado, lido: lidoGuardado },
          acessoPerdido,
          listarResponsaveis: catalogoResponsaveis,
          // Decisão 0.5: a pendência do plantão aparece ao lado das derivadas, com origem visível.
          listarPendenciasEscritas: async () =>
            (await import('./servico-ficha-plantao-http.js'))
              .criarServicoFichaPlantaoHttp(identidadeAtual)
              .listarPendencias(paciente.id),
        }),
    },
    {
      id: 'encaminhamentos',
      rotulo: 'Encaminhamentos',
      compor: async () => {
        const { TelaEncaminhamentos } = await import('./encaminhamentos.js');
        const servico = criarServicoEncaminhamentosHttp(identidadeAtual);
        return createElement(TelaEncaminhamentos, {
          pacienteId: paciente.id,
          servico: { ...servico, salvar: aoConfirmarGravacaoNaCarteira(servico.salvar) },
          acessoPerdido,
        });
      },
    },
    {
      id: 'orientacoes',
      rotulo: 'Orientações',
      compor: async () => {
        const servico = criarServicoOrientacoesHttp(identidadeAtual);
        return createElement((await import('./orientacoes.js')).TelaOrientacoes, {
          pacienteId: paciente.id,
          servico: { ...servico, salvar: aoConfirmarGravacaoNaCarteira(servico.salvar) },
          acessoPerdido,
          ehFamilia: false,
        });
      },
    },
  );
  secoes.push(
    {
      id: 'contexto',
      rotulo: 'Rotina e recursos',
      compor: async (pendente, _portal, modoCadastro) => {
        const servico = criarServicoDocumentoPacienteHttp(
          identidadeAtual,
          'contexto-cuidado',
          documentoContextoCuidadoSchema,
          'elementos',
        );
        return createElement((await import('./contexto-cuidado.js')).TelaContextoCuidado, {
          pacienteId: paciente.id,
          servico: { ...servico, salvar: aoConfirmarGravacaoNaCarteira(servico.salvar, Boolean) },
          acessoPerdido,
          alteracaoPendente: pendente,
          objetivosIniciais: [],
          aoSalvarNoGuia: modoCadastro
            ? (contexto) => modoCadastro.aoSalvar({ contexto: contexto ?? [] })
            : undefined,
          consultarObjetivos: async (pacienteId, cursor) => {
            const pagina = await criarServicoPlanoHttp(identidadeAtual).consultarObjetivos(
              pacienteId,
              cursor,
            );
            return {
              itens: pagina.itens.map((registro) => ({
                id: registro.objetivo_id,
                titulo: registro.objetivo.descricao,
              })),
              proximo_cursor: pagina.proximo_cursor,
            };
          },
        });
      },
    },
    {
      id: 'rede',
      rotulo: 'Rede de cuidado',
      compor: async (pendente, _portal, modoCadastro) => {
        const servico = criarServicoDocumentoPacienteHttp(
          identidadeAtual,
          'rede-cuidado',
          documentoRedeCuidadoSchema,
          'pessoas',
        );
        return createElement((await import('./rede-cuidado.js')).TelaRedeCuidado, {
          pacienteId: paciente.id,
          circulo: modoCadastro
            ? null
            : createElement((await import('./circulo-familiar.js')).CirculoFamiliar, {
                key: JSON.stringify([assinaturaSessao(atual), paciente.id]),
                pacienteId: paciente.id,
                servico: api,
                equipe: true,
                aoPerderAcesso: acessoPerdido,
              }),
          destacarPessoa: itemDaRotaFicha(paciente.id, 'rede'),
          aoSalvarNoGuia: modoCadastro
            ? (rede) => modoCadastro.aoSalvar({ rede: rede ?? [] })
            : undefined,
          nomePaciente: paciente.nome_preferencia ?? paciente.nome,
          servico: { ...servico, salvar: aoConfirmarGravacaoNaCarteira(servico.salvar, Boolean) },
          acessoPerdido,
          alteracaoPendente: pendente,
        });
      },
    },
  );
  secoes.push({
    id: 'documentos',
    rotulo: 'Documentos',
    descarte: 'Há alterações em documentos sem confirmação. Deseja sair da seção?',
    compor: async (pendente, _portal, modoCadastro) => {
      const focarEnvio = intencao.atual === 'anexar-documento';
      if (focarEnvio) intencao.atual = undefined;
      const categoriasProntas = pedirCategoriasDeDocumento();
      const { TelaDocumentosCaso } = await import('./documentos-caso.js');
      return createElement(TelaDocumentosCaso, {
        pacienteId: paciente.id,
        servico: criarServicoDocumentosHttp(identidadeAtual),
        obterCategorias: () => categoriasDocumento,
        categoriasProntas,
        acessoPerdido: acessoPerdidoDocumentos,
        alteracaoPendente: pendente,
        ehFamilia: false,
        focarEnvio,
        aoSalvarTermo: modoCadastro
          ? (documentos) => modoCadastro.aoSalvar({ documentos })
          : undefined,
        destacarDocumento: itemDaRotaFicha(paciente.id, 'documentos'),
      });
    },
  });
  secoes.push({
    id: 'diario',
    rotulo: 'Diário',
    descarte: descarteDiario,
    compor: async (pendente) => {
      const retorno =
        retornoEmDestaque?.pacienteId === paciente.id ? retornoEmDestaque.registroId : undefined;
      retornoEmDestaque = undefined;
      const focarEvolucao = intencao.atual === 'registrar-evolucao';
      const caminhoDoEditor = focarEvolucao || intencao.atual === 'diario';
      if (caminhoDoEditor) intencao.atual = undefined;
      const areasProntas = pedirAreasDoDiario();
      const modo = modoDeAcessoAtual();
      const usaContaDaEquipe = modo === 'google' || modo === 'interno';
      // Conversão, áudio e a tela chegam juntos, não um módulo depois do outro.
      const [conversao, transcricao, { TelaDiario }] = await Promise.all([
        (atual.usuario.perfil === 'profissional' || atual.usuario.perfil === 'administrador') &&
        usaContaDaEquipe
          ? carregarConversao()
          : null,
        usaContaDaEquipe ? import('./transcricao-audio.js') : null,
        import('./diario.js'),
      ]);
      const converterEmTarefa: ConversaoEmTarefa | undefined = conversao
        ? (origem, alteracao, concluido, comando) =>
            comporConversaoDaFicha(conversao, paciente.id, origem, alteracao, concluido, comando)
        : undefined;
      // A rota pode mudar enquanto os módulos do Diário estão chegando.
      const destaque = itemDaRotaFicha(paciente.id, 'diario') ?? retorno;
      const confirmarLeituraAntesDoEditor = caminhoDoEditor || Boolean(destaque);
      const servicoDiario = criarServicoDiarioHttp(identidadeAtual);
      const recursoDiario = ['diario', paciente.id];
      return createElement(TelaDiario, {
        pacienteId: paciente.id,
        usuarioId: atual.usuario.id,
        // F5 (01/12/2026): a volta ao Diário mostra o que a sessão já leu, recuado, enquanto
        // relê. Gravar esquece o guardado, para a volta não exibir a lista sem o registro novo.
        registrarRevalidacao: acompanharRevalidacaoDoDiario(paciente.id),
        servico: {
          consultar: (id, sinal) =>
            lerGuardado(
              ['diario', id],
              (signal) => servicoDiario.consultar(id, signal),
              undefined,
              sinal,
            ),
          salvar: async (id, entrada, chaveIdempotencia) => {
            const salvo = await servicoDiario.salvar(id, entrada, chaveIdempotencia);
            esquecerGuardado(['diario', id]);
            return salvo;
          },
        },
        ...(confirmarLeituraAntesDoEditor
          ? {}
          : {
              retidos:
                lidoGuardado<Awaited<ReturnType<typeof servicoDiario.consultar>>>(recursoDiario),
            }),
        ...(usaContaDaEquipe
          ? {
              contato: {
                api,
                identidadeAtual,
                acessoPerdido,
                sugerirResponsavel: () => equipePorSessao.nome(atual.usuario.id),
                aoConfirmar: (id: string) => {
                  esquecerGuardado(['diario', id]);
                  esquecerGuardado(['linha-tempo', id]);
                  atualizarCarteiraAposGravacao(id);
                },
              },
            }
          : {}),
        focarEvolucao,
        destacarRegistro: destaque,
        ...(focarEvolucao ? { areasProntas } : {}),
        obterAreas: () => areasDiario,
        acessoPerdido,
        alteracaoPendente: pendente,
        ehFamilia: false,
        ...(converterEmTarefa ? { converterEmTarefa } : {}),
        ...(transcricao
          ? {
              audio: {
                compor: transcricao.entradaTranscricaoAudio(
                  paciente.id,
                  () => criarServicoTranscricaoHttp(identidadeAtual),
                  acessoPerdido,
                ),
                consultarDisponibilidade: consultarDisponibilidadeTranscricao,
              },
            }
          : {}),
      });
    },
  });
  if (podeConduzirCadastro) {
    const operarPreAnamnese = (
      entrada: Parameters<typeof api.operarPreAnamnese>[1],
      sinal?: AbortSignal,
    ) => api.operarPreAnamnese(paciente.id, entrada, sinal);
    const abrirGuia = async (pendente: (valor: boolean) => void, passo?: PassoGuia) => {
      const abertura = consultaFicha;
      const id = paciente.id;
      const identidadeDaAbertura = assinaturaSessao(atual);
      const ativa = () =>
        abertura === consultaFicha &&
        fichaPaciente?.id === id &&
        sessao?.session_id === atual.session_id &&
        sessao.usuario.id === atual.usuario.id &&
        assinaturaSessao(sessao) === identidadeDaAbertura;
      const navegar = (secao: string) => {
        if (ativa()) seguirDestino(hashFicha(id, secao));
      };
      const { PainelCadastroGuiado, PassoPreAnamneseGuia } = await import(
        './cadastro-guiado-painel.js'
      );
      try {
        await confirmarTitularDoGuia(AbortSignal.timeout(15000));
      } catch (erro) {
        if (ativa() && exigeNovoAcesso(erro) && !semPermissao(erro)) acessoPerdido(erro);
        if (!semPermissao(erro)) throw erro;
        return createElement('p', { role: 'alert' }, ACESSO_NEGADO_SECAO);
      }
      if (!ativa()) throw new Error('Ficha alterada.');
      if (passo === passoPreAnamnese) {
        const { PainelPreAnamnese } = await import('./painel-pre-anamnese.js');
        return createElement(
          PassoPreAnamneseGuia,
          { navegar },
          createElement(PainelPreAnamnese, {
            operar: operarPreAnamnese,
            acessoPerdido: (erro) => {
              if (!exigeNovoAcesso(erro)) return false;
              acessoPerdido(erro);
              return true;
            },
          }),
        );
      }
      const segueParaPreAnamnese =
        passo === 'consentimentos' &&
        (await operarPreAnamnese({ acao: 'listar' }, AbortSignal.timeout(5000))
          .then((resultado) => 'links' in resultado)
          .catch(() => false));
      if (!ativa()) throw new Error('Ficha alterada.');
      const indice = PASSOS_CADASTRO.findIndex(({ id }) => id === passo);
      const seguinte = PASSOS_CADASTRO[indice + 1];
      const destino = PASSOS_CADASTRO[indice]?.secao;
      const editor = passo && secoes.find(({ id }) => id === destino)?.compor;
      const children =
        editor && passo
          ? await editor(pendente, undefined, {
              passo,
              aoSalvar: (dados) => {
                if (!ativa() || ficha?.secaoAtual() !== secaoDoPassoCadastro(passo)) return;
                atualizarProgressoDoGuia(dados);
                const proximo = segueParaPreAnamnese ? passoPreAnamnese : seguinte?.id;
                navegar(proximo ? secaoDoPassoCadastro(proximo) : secaoInicialCadastroGuiado);
              },
            })
          : undefined;
      return createElement(PainelCadastroGuiado, {
        passo,
        ler: lerProgressoDoGuia,
        aoRecusar: acessoPerdido,
        navegar,
        criarObjetivo: () => comandosEquipe.aoAbrirDestino('novo-objetivo'),
        segueParaPreAnamnese,
        children,
      });
    };
    secoes.push({
      id: secaoInicialCadastroGuiado,
      rotulo: 'Cadastro guiado',
      guiaCadastro: true,
      compor: (pendente) => abrirGuia(pendente),
    });
    for (const { id, secao, rotulo } of PASSOS_CADASTRO.slice(1)) {
      secoes.push({
        id: secaoDoPassoCadastro(id),
        rotulo,
        guiaCadastro: true,
        descarte: secoes.find((item) => item.id === secao)?.descarte,
        compor: (pendente) => abrirGuia(pendente, id),
      });
    }
    secoes.push({
      id: secaoDoPassoCadastro(passoPreAnamnese),
      rotulo: 'Pré-anamnese',
      guiaCadastro: true,
      compor: (pendente) => abrirGuia(pendente, passoPreAnamnese),
    });
  }
  return secoes;
}

/** Seção mostrada quando a recusa foi anunciada: escolher outra retira o aviso. */
let secaoNaRecusa: string | null = null;

/** Seção conhecida fora do acesso desta conta: anunciar, em vez de voltar em silêncio. */
function anunciarSecaoNegada(pedida: string, mostrada: string): void {
  if (!secaoConhecidaDaFicha(pedida)) return;
  secaoNaRecusa = mostrada;
  aviso('workspace-feedback', ACESSO_NEGADO_SECAO, 'error');
}

function retirarSecaoNegada(escolhida: string): void {
  if (secaoNaRecusa === null || escolhida === secaoNaRecusa) return;
  secaoNaRecusa = null;
  if (elemento('workspace-feedback').textContent === ACESSO_NEGADO_SECAO)
    aviso('workspace-feedback', '');
}

function abrirFicha(
  paciente: PacienteFicha,
  secao: string | undefined,
  empilhar: boolean,
  atalhoInicial?: IntencaoFicha,
  edicaoInicial?: PacienteEdicao,
  telaInicial?: Awaited<ReturnType<typeof api.consultarTelaFicha>>,
): void {
  encerrarResumoCarteira();
  const atual = sessao;
  if (!atual) return;
  fecharFicha();
  cancelarLeituraDaLista();
  fecharAgenda();
  fecharHome();
  marcarNavegacao('carteira');
  fichaPaciente = paciente;
  if (edicaoInicial && (!secao || secao === 'visao'))
    edicaoDaAbertura = { paciente: edicaoInicial, recebidaEm: Date.now() };
  aviso('workspace-feedback', '');
  secaoNaRecusa = null;
  listaView.hidden = true;
  fecharCarteiraEditorial();
  fichaView.hidden = false;
  casca.atualizarNavegacao({ pessoa: nomeExibicao(paciente.nome) });
  let primeira = empilhar;
  const abertura = consultaFicha;
  if (telaInicial) telaFichaDaAbertura(paciente.id, atual, abertura, telaInicial);
  const intencao: { atual?: IntencaoFicha; necessidade?: string } = { atual: atalhoInicial };
  const modo = modoDeAcessoAtual();
  const acoesEquipe: AcaoFichaEquipe[] =
    atual.usuario.perfil !== 'familia' && (modo === 'google' || modo === 'interno')
      ? ['registrar-evolucao', 'anexar-documento', 'novo-objetivo']
      : [];
  if (atual.usuario.perfil === 'profissional' && modo === 'google')
    acoesEquipe.push('agendar-compromisso');
  const comandosEquipe: ComandosDetalheEquipe = {
    acoesEquipe,
    aoAbrirDestino: (acao, necessidade) => {
      if (!acoesEquipe.includes(acao) || abertura !== consultaFicha || patientsView.hidden) return;
      executarNaCasca(() => {
        const aberta = ficha;
        if (!aberta || abertura !== consultaFicha) return;
        if (acao === 'agendar-compromisso') {
          if (aberta.pendencia()) {
            aberta.limparSecao();
            aberta.remontarSecao();
          }
          abrirAgendaDetalhada(true, 'ficha');
          return;
        }
        const destino = secaoDaAcaoEquipe(acao);
        if (!destino || !navegacaoDoCaso?.secoes.includes(destino)) {
          aviso('workspace-feedback', 'Esta área não está disponível para o seu acesso.', 'error');
          return;
        }
        intencao.atual = acao;
        intencao.necessidade = acao === 'novo-objetivo' ? necessidade : undefined;
        if (aberta.secaoAtual() === destino) {
          aberta.limparSecao();
          aberta.remontarSecao();
          aberta.focarTitulo();
          return;
        }
        void aberta.selecionar(destino, { confirmar: false }).then((selecionada) => {
          if (aberta !== ficha || abertura !== consultaFicha) return;
          if (selecionada && aberta.secaoAtual() === destino) aberta.focarTitulo();
          else if (intencao.atual === acao) intencao.atual = undefined;
        });
      });
    },
  };
  const secoesAtual = secoesDaFicha(
    paciente,
    atual,
    (erro) => (abertura === consultaFicha ? acessoPerdido(erro) : true),
    intencao,
    comandosEquipe,
  );
  const profissional = atual.usuario.perfil === 'profissional';
  const gerenciais = secoesAtual.filter(({ id }) => profissional && SECOES_DE_GESTAO.has(id));
  const guiadas = secoesAtual.filter(({ guiaCadastro }) => guiaCadastro);
  const gere = gestaoDoCaso(atual, paciente.id) === true;
  const conduzCadastro = papelDoCaso(atual, paciente.id) === 'titular';
  const visiveis = secoesAtual.filter(
    (item) => (gere || !gerenciais.includes(item)) && (conduzCadastro || !item.guiaCadastro),
  );
  const inicial = secaoInicialDaFicha(visiveis, secao);
  const secoes = visiveis.map(({ id }) => id);
  // Seção conhecida fora do acesso desta conta: anunciar, em vez de voltar em silêncio.
  if (
    secao &&
    inicial &&
    inicial !== secao &&
    !secaoAguardaGestao(secao, gestaoDoCaso(atual, paciente.id)) &&
    !(guiadas.some(({ id }) => id === secao) && papelDoCaso(atual, paciente.id) === undefined)
  ) {
    anunciarSecaoNegada(secao, inicial);
  }
  definirNavegacaoDoCaso(inicial ? { id: paciente.id, secoes, secao: inicial } : null);
  casca.atualizarNavegacao({ caso: navegacaoDoCaso });
  const comando = createRef<Ficha>();
  casca.desenhar({
    tipo: 'ficha',
    destino: fichaView,
    chave: paciente.id,
    aoTentarNovamente: () =>
      abrirFicha(paciente, ficha?.secaoAtual() || secao, false, atalhoInicial),
    tela: createElement(FichaComAudiencia, {
      ...comandosEquipe,
      comando,
      paciente,
      ...(atual.usuario.perfil !== 'familia'
        ? {
            consultarRetrato: (sinal: AbortSignal) => {
              const antiga = () => api.consultarRetratoEquipe(paciente.id, sinal);
              // Só quando a ficha abre na Visão: noutra seção, a tela inteira não vale o retrato.
              const tela =
                inicial === 'visao' ? telaFichaDaAbertura(paciente.id, atual, abertura) : undefined;
              return tela ? tela.ler('retrato', antiga, sinal) : antiga();
            },
            aoRecusarRetrato: (erro: unknown, sinal: AbortSignal) => {
              if (abertura !== consultaFicha || sinal.aborted || !exigeNovoAcesso(erro)) return;
              if (!semPermissao(erro)) {
                acessoPerdido(erro);
                return;
              }
              void confirmarVinculoDaVisao(paciente.id, sinal).catch((falha: unknown) => {
                if (abertura !== consultaFicha || sinal.aborted || !exigeNovoAcesso(falha)) return;
                if (!semPermissao(falha)) {
                  acessoPerdido(falha);
                  return;
                }
                descartarVinculoDaFicha(paciente.id);
                trocarRota('#carteira');
                mostrarCarteira(true);
                aviso('workspace-feedback', 'O acesso a este caso não está disponível.', 'error');
              });
            },
          }
        : {}),
      secoes: secoesAtual,
      primarias: destinosPrimarios(secoesAtual),
      nivelTitulo: 2,
      confirmar: confirmarSaidaDaSecao,
      aoSelecionar: (escolhida) => {
        fecharAgendaDetalhada();
        retirarSecaoNegada(escolhida);
        definirNavegacaoDoCaso({
          id: paciente.id,
          secoes: navegacaoDoCaso?.secoes ?? secoes,
          secao: escolhida,
        });
        registrarRota(paciente.id, escolhida, primeira);
        casca.atualizarNavegacao({ caso: navegacaoDoCaso, rota: window.location.hash });
        primeira = false;
      },
      aoVoltar: () => comTransicao(() => voltarParaLista()),
    }),
  });
  ficha = comando.current;
  if (inicial) void ficha?.selecionar(inicial, { confirmar: false });
  if (profissional) {
    sondarGestaoDoCaso(atual, paciente.id, (gestor) => {
      const aberta = ficha;
      const navegacao = navegacaoDoCaso;
      if (!aberta || !navegacao || aberta.pendencia()) return;
      const selecionada = aberta.secaoAtual();
      const pediuGestao = !!secao && SECOES_DE_GESTAO.has(secao) && selecionada === 'visao';
      if (pediuGestao && !gestor) anunciarSecaoNegada(secao, selecionada);
      const conduzAgora = papelDoCaso(atual, paciente.id) === 'titular';
      const pediuGuia = !!secao && secaoDoCadastroGuiado(secao) && selecionada === 'visao';
      if (pediuGuia && !conduzAgora) anunciarSecaoNegada(secao, selecionada);
      if (gestor === gere && conduzAgora === conduzCadastro) return;
      const atuais = new Set(navegacao.secoes);
      if (gestor) for (const item of gerenciais) atuais.add(item.id);
      else for (const item of gerenciais) atuais.delete(item.id);
      for (const item of guiadas) {
        if (conduzAgora) atuais.add(item.id);
        else atuais.delete(item.id);
      }
      // Preserve a Visão montada ao confirmar a Gestão. Se a área que estava aberta
      // deixou de fazer parte da audiência, volte à Visão e limpe seu conteúdo.
      if (!atuais.has(selecionada)) void aberta.selecionar('visao', { confirmar: false });
      flushSync(() =>
        definirNavegacaoDoCaso({
          ...navegacao,
          secao: aberta.secaoAtual(),
          secoes: secoesAtual.map(({ id }) => id).filter((id) => atuais.has(id)),
        }),
      );
      casca.atualizarNavegacao({ caso: navegacaoDoCaso });
      // O comando da nova renderização conhece as abas que acabaram de entrar no índice.
      ficha = comando.current;
      if ((gestor && pediuGestao) || (conduzAgora && pediuGuia))
        void ficha?.selecionar(secao, { confirmar: false });
    });
  }
  // A confirmação pode chegar enquanto a pessoa usa a busca da mesma rota.
  if (!document.activeElement?.closest('#casca-barra .casca-busca')) ficha?.focarTitulo();
}

type Sessao = ReturnType<typeof sessaoNativaSchema.parse>;
let sessao: Sessao | null = null;
let revisao = 0;
let consulta = 0;
let loginOcupado = false;
let verificandoSessao = false;
let revalidacaoPendente = false;
let focoAposLoginOculto = false;
let focoDaFichaOculta: HTMLElement | null = null;
let cadastroOcupado = false;
let logoutOcupado = false;
let saidaComCadastroIncerto = false;
let cursores: (string | undefined)[] = [undefined];
let pagina = 0;
let proximoCursor: string | null = null;
/** FR-026: recorte pedido ao servidor. Mudar o recorte invalida o cursor, porque ele
 * aponta para uma posição da lista anterior — por isso a paginação sempre volta ao começo. */
type FiltrosListaCasos = NonNullable<ConsultaListaCasos['filtros']>;
type ModoCarteira = 'basica' | 'rica';
type ContextoCarteira = {
  filtros: FiltrosListaCasos;
  cursores: (string | undefined)[];
  pagina: number;
  proximoCursor: string | null;
  busca: string;
  buscaAplicada: string;
};

const listaRicaHabilitada = import.meta.env.VITE_FFCM_LISTA_CASOS_RICA === 'true';
let listaRicaIndisponivel = false;
let modoCarteira: ModoCarteira = 'basica';
let contextosCarteira: Partial<Record<ModoCarteira, ContextoCarteira | undefined>> = {};
let buscaAplicada = '';
let filtrosCarteira: FiltrosListaCasos = {};
let responsaveisCarteira: readonly ResponsavelOpcao[] | undefined;
let pedidoResponsaveisCarteira: Promise<ResponsavelOpcao[]> | null = null;
let catalogoCarteiraRecusado = false;
let erroCarteira: { mensagem: string; paginaConfirmada: boolean } | undefined;
let carregandoCarteira = false;
let atualizandoCarteira = false;
const PainelMinhasTarefas = lazy(() =>
  import('./minhas-tarefas.js').then(({ PainelMinhasTarefas }) => ({
    default: PainelMinhasTarefas,
  })),
);
const TelaHoje = lazy(() =>
  import('./hoje-profissional-vinculo.js').then(({ TelaHoje }) => ({ default: TelaHoje })),
);
let homeEditorial: (PropsHomeProfissional & { hoje?: PropsHoje }) | null = null;
type PedidoCadastro = { entrada: CriarPaciente; chave: string; emailDoConvite?: string };
let cadastroPendente: PedidoCadastro | null = null;
let cadastroEmRevalidacao: { usuarioId: string; pedido: PedidoCadastro } | null = null;
const usuariosComCadastroIncerto = new Set<string>();
type CicloCadastro = ReturnType<typeof criarCicloCadastro>;
let ciclo: CicloCadastro | null = null;
let conviteDaReserva: {
  ciclo: CicloCadastro;
  reservaId: string;
  email: string;
  recibo?: Extract<ReciboCadastro, { resultado: 'confirmada' }>;
} | null = null;
let reciboCadastroExibido: { ciclo: CicloCadastro; recibo: ReciboCadastro } | null = null;
let cadastroLiberado = false;
const usuariosCadastroSemConfirmacao = new Set<string>();
/** Item 35, I4: o envio do Novo caso caiu por falta de conexão. A conferência diz isso, em
 *  vez do texto genérico, e lembra que o preenchido continua no formulário. */
let cadastroCaiuPorRede = false;
// Uma faixa de ação só. Antes este botão era filho de `#cadastro`, depois do formulário:
// no computador aparecia como uma SEGUNDA barra logo abaixo de "Cadastrar paciente", e as
// duas competiam pela mesma decisão. Ele entra agora na própria faixa do rodapé, antes da
// ação principal, como alternativa — que é o que ele é: enquanto o cadastro anterior não
// for conferido, "Cadastrar paciente" fica desabilitado e este é o único caminho adiante.
// Não sobe para o corpo porque o corpo rola: a ação que destrava o formulário não pode
// depender de alguém rolar até ela. A explicação fica em `#create-feedback`, junto à ação,
// e o botão aponta para ela por `aria-describedby`.
const recuperarCadastro = botao({ rotulo: '', peso: 'secundario' });
recuperarCadastro.setAttribute('aria-describedby', 'create-feedback');
recuperarCadastro.hidden = true;
elemento('cadastro-acoes').insertBefore(recuperarCadastro, createButton);

async function consultarCadastro(): Promise<void> {
  const atual = ciclo;
  if (!atual) return;
  cadastroLiberado = false;
  createFields.disabled = true;
  createButton.disabled = true;
  if (document.activeElement === recuperarCadastro) elemento('create-title').focus();
  recuperarCadastro.hidden = true;
  try {
    const situacao = await atual.consultar();
    if (ciclo !== atual) return;
    const recibo = situacao.resultado_pendente;
    reciboCadastroExibido = recibo ? { ciclo: atual, recibo } : null;
    if (conviteDaReserva?.ciclo === atual) {
      const anterior = conviteDaReserva.recibo;
      if (
        recibo?.resultado === 'confirmada' &&
        recibo.reserva_id === conviteDaReserva.reservaId &&
        (!anterior ||
          (anterior.recibo_id === recibo.recibo_id && anterior.paciente_id === recibo.paciente_id))
      )
        conviteDaReserva.recibo = recibo;
      else if (recibo || situacao.reserva?.id !== conviteDaReserva.reservaId || anterior)
        conviteDaReserva = null;
    }
    if (recibo) {
      const confirmado = recibo.resultado === 'confirmada';
      if (confirmado && sessao && usuariosCadastroSemConfirmacao.has(sessao.usuario.id))
        atualizarCarteiraAposGravacao();
      aviso(
        'create-feedback',
        confirmado
          ? cadastroCaiuPorRede
            ? 'A conexão caiu antes da resposta, mas o cadastro enviado antes foi salvo. Continue: o formulário será limpo para não repetir o caso.'
            : 'O cadastro enviado antes foi salvo. Confira a lista antes de cadastrar outro.'
          : cadastroCaiuPorRede
            ? 'A conexão caiu e o cadastro enviado antes não foi salvo. Os dados continuam no formulário: continue e envie de novo.'
            : 'O cadastro enviado antes não foi salvo.',
        'neutral',
      );
      recuperarCadastro.textContent = 'Continuar';
      recuperarCadastro.dataset.acao = 'reconhecer';
    } else {
      aviso(
        'create-feedback',
        cadastroCaiuPorRede
          ? 'A conexão caiu antes da confirmação do cadastro. Os dados continuam no formulário. Continue para conferir se ele foi salvo; nada é enviado de novo sem você.'
          : 'Continue para conferir se há um cadastro pendente antes de abrir outro. Isso encerra cadastros abertos em outras abas.',
      );
      recuperarCadastro.textContent = 'Continuar';
      recuperarCadastro.dataset.acao = 'encerrar';
    }
    recuperarCadastro.hidden = false;
  } catch (erro) {
    if (ciclo !== atual || acessoPerdido(erro)) return;
    aviso(
      'create-feedback',
      cadastroCaiuPorRede || semRespostaDaRede(erro)
        ? 'Sem conexão no momento. Os dados continuam no formulário; quando a conexão voltar, consulte a situação antes de enviar de novo.'
        : 'Não foi possível consultar a situação do cadastro. Tente novamente.',
      'error',
    );
    recuperarCadastro.textContent = 'Consultar situação';
    recuperarCadastro.dataset.acao = 'consultar';
    recuperarCadastro.hidden = false;
  }
}

recuperarCadastro.addEventListener('click', async () => {
  const atual = ciclo;
  if (!atual) return;
  const focoNaRecuperacao = document.activeElement === recuperarCadastro;
  const tituloCadastro = elemento('create-title');
  if (focoNaRecuperacao) tituloCadastro.focus();
  recuperarCadastro.disabled = true;
  // Lidos antes de qualquer espera: outra consulta em paralelo pode trocar o botão.
  const acaoPedida = recuperarCadastro.dataset.acao;
  const exibido = reciboCadastroExibido?.ciclo === atual ? reciboCadastroExibido.recibo : null;
  let confirmada = false;
  let retomouConvite = false;
  let reciboReconhecido: ReciboCadastro | null = null;
  try {
    if (acaoPedida === 'consultar') {
      await consultarCadastro();
      return;
    }
    if (acaoPedida === 'reconhecer') {
      if (!exibido) return;
      const intencao = conviteDaReserva;
      reciboReconhecido = await atual.reconhecer(exibido);
      if (ciclo !== atual) return;
      if (intencao?.ciclo === atual && conviteDaReserva === intencao) {
        conviteDaReserva = null;
        if (
          reciboReconhecido.resultado === 'confirmada' &&
          reciboReconhecido.recibo_id === intencao.recibo?.recibo_id &&
          reciboReconhecido.reserva_id === intencao.reservaId &&
          reciboReconhecido.paciente_id === intencao.recibo.paciente_id
        ) {
          retomouConvite = true;
          void enviarConviteDoCadastro(
            reciboReconhecido.paciente_id,
            intencao.email,
            'O caso foi salvo.',
          );
        }
      }
    } else await atual.encerrar();
    confirmada = true;
    const situacao = await atual.consultar();
    if (ciclo !== atual) return;
    if (situacao.reserva || situacao.resultado_pendente) {
      await consultarCadastro();
      return;
    }
    atual.liberar();
    if (sessao) usuariosCadastroSemConfirmacao.delete(sessao.usuario.id);
    // O caso enviado foi salvo: o formulário não pode continuar pronto para repeti-lo.
    const salvoAntes = reciboReconhecido?.resultado === 'confirmada';
    if (salvoAntes) reiniciarFormularioCadastro();
    const caiu = cadastroCaiuPorRede;
    cadastroCaiuPorRede = false;
    reciboCadastroExibido = null;
    cadastroLiberado = true;
    createFields.disabled = false;
    createButton.disabled = false;
    recuperarCadastro.hidden = true;
    if (!retomouConvite)
      aviso(
        'create-feedback',
        caiu && !salvoAntes
          ? 'Cadastro disponível. Os dados continuam no formulário; confira e envie de novo.'
          : 'Cadastro disponível.',
        'success',
      );
  } catch (erro) {
    if (ciclo !== atual || acessoPerdido(erro)) return;
    if (confirmada) {
      recuperarCadastro.dataset.acao = 'consultar';
      recuperarCadastro.textContent = 'Consultar situação';
    }
    aviso('create-feedback', 'Não foi possível confirmar a operação. Tente novamente.', 'error');
    recuperarCadastro.hidden = false;
  } finally {
    recuperarCadastro.disabled = false;
    if (focoNaRecuperacao && document.activeElement === tituloCadastro) {
      if (recuperarCadastro.hidden) createButton.focus();
      else recuperarCadastro.focus();
    }
  }
});

function aviso(id: string, texto: string, tom: 'error' | 'success' | 'neutral' = 'neutral') {
  const destino = elemento(id);
  destino.textContent = texto;
  destino.dataset.tone = tom;
  if (id === 'workspace-feedback' || id === 'revalidacao-status') {
    destino.toggleAttribute(
      'data-verificando-acesso',
      tom === 'neutral' &&
        (texto === 'Confirmando acesso…' || texto === 'Confirmando acesso à ficha…'),
    );
  }
  if (id === 'list-status' || id === 'login-feedback' || id === 'familiar-feedback') {
    destino.classList.toggle(
      'sr-only',
      tom === 'neutral' &&
        (texto === 'Verificando credenciais e autorização…' ||
          texto === 'Carregando a lista…' ||
          texto === 'Consultando casos…'),
    );
  }
}

let leituraAgenda: AbortController | null = null;
let dataAgendaAtual: string | null = null;
let agendaEditorial: PropsPainelAgenda | undefined;
let agendaConfiguravel = false;
let agendaEscritaNegada = false;
let agendaDetalhada: AbortController | null = null;
const diaDeSaoPaulo = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });

function fecharAgenda(): void {
  leituraAgenda?.abort();
  leituraAgenda = null;
  dataAgendaAtual = null;
  if (acaoAgenda()) casca.atualizarNavegacao({ agenda: undefined });
  agendaEditorial = undefined;
  agendaConfiguravel = false;
  agendaEscritaNegada = false;
  fecharAgendaDetalhada();
}

function fecharAgendaDetalhada(): void {
  if (agendaDetalhada) {
    agendaDetalhada.abort();
    agendaDetalhada = null;
    casca.desenharAgenda(null);
    const destino = elemento('agenda-individual');
    destino.hidden = true;
    if (destino.parentElement !== listaView) listaView.insertBefore(destino, elemento('workspace'));
  }
}

function temDestinoParaAgenda(): boolean {
  if (patientsView.hidden) return false;
  const { tipo } = lerRota();
  return tipo === 'home'
    ? !homeView.hidden
    : tipo === 'carteira' && !listaView.hidden && !seletorEmUso();
}

function acaoAgenda(): EstadoNavegacao['agenda'] {
  if (agendaConfiguravel) return 'configurar';
  if (agendaEditorial?.aoAbrir) return 'abrir';
  return undefined;
}

function publicarAgenda(agenda?: PropsPainelAgenda): void {
  agendaEditorial = agenda;
  casca.atualizarNavegacao({ agenda: temDestinoParaAgenda() ? acaoAgenda() : undefined });
  desenharHomeEditorial();
  desenharCarteiraEditorial();
}

function invalidarProjecaoAgenda(configuravel: boolean): void {
  leituraAgenda?.abort();
  leituraAgenda = null;
  agendaConfiguravel = configuravel;
  publicarAgenda();
}

function atualizarAgenda(conexaoConfirmada?: 'conectado'): void {
  const atual = sessao;
  if (
    !temDestinoParaAgenda() ||
    atual?.usuario.perfil !== 'profissional' ||
    modoDeAcessoAtual() !== 'google'
  ) {
    fecharAgenda();
    return;
  }
  const dia = diaDeSaoPaulo.format(new Date());
  if (leituraAgenda && dataAgendaAtual === dia) return;
  leituraAgenda?.abort();
  dataAgendaAtual = dia;
  const controle = new AbortController();
  leituraAgenda = controle;
  const { signal } = controle;
  const desconexao = lerPedidoDesconexao(atual.usuario.id);
  if (desconexao.pedido || !desconexao.armazenamentoDisponivel) {
    agendaConfiguravel = true;
    publicarAgenda();
    return;
  }
  agendaConfiguravel = false;
  publicarAgenda({ leitura: { estado: 'carregando' } });
  void (async () => {
    try {
      const estado = conexaoConfirmada ?? (await api.conexaoAgenda(signal)).estado;
      if (signal.aborted) return;
      agendaConfiguravel = estado === 'desconectado';
      if (agendaConfiguravel) {
        publicarAgenda({
          leitura: { estado: 'sem-conexao', aoConectar: () => abrirAgendaDetalhada() },
        });
        return;
      }
      const inicio = new Date(`${dia}T00:00:00-03:00`);
      const fim = new Date(inicio.getTime() + 86_400_000);
      const { dados } = await api.compromissosAgenda(
        inicio.toISOString(),
        fim.toISOString(),
        signal,
      );
      if (!signal.aborted)
        publicarAgenda({
          leitura: { estado: 'pronta', periodo: 'Hoje, horário de São Paulo', compromissos: dados },
          aoAbrir: () => abrirAgendaDetalhada(),
        });
    } catch (erro) {
      if (signal.aborted) return;
      if (exigeNovoAcesso(erro)) {
        publicarAgenda();
        if (!semPermissao(erro)) acessoPerdido(erro);
        return;
      }
      publicarAgenda({
        leitura: {
          estado: 'erro',
          aoTentarNovamente: () => {
            if (leituraAgenda !== controle) return;
            leituraAgenda = null;
            atualizarAgenda();
          },
        },
      });
    }
  })();
}

function abrirAgendaDetalhada(criarCompromisso = false, origem?: 'ficha'): void {
  const daFicha = origem === 'ficha';
  const destino = elemento('agenda-individual');
  const atual = sessao;
  if (
    atual?.usuario.perfil !== 'profissional' ||
    modoDeAcessoAtual() !== 'google' ||
    (daFicha
      ? fichaView.hidden || patientsView.hidden || !ficha
      : !temDestinoParaAgenda() ||
        !acaoAgenda() ||
        (criarCompromisso && (acaoAgenda() !== 'abrir' || agendaEscritaNegada)))
  )
    return;
  if (agendaDetalhada) {
    destino.focus();
    return;
  }
  if (!daFicha && destinoCasca !== 'carteira') irPara('#carteira');
  const origemDoFoco = document.activeElement;
  const controle = new AbortController();
  agendaDetalhada = controle;
  // O mesmo painel atende a Carteira e a Ficha, que mantém a lista oculta.
  if (daFicha) fichaView.before(destino);
  destino.hidden = false;
  void import('./agenda-individual.js').then(
    ({ AgendaIndividual }) => {
      if (controle.signal.aborted) return;
      const agenda = createElement(AgendaIndividual, {
        key: `${atual.usuario.id}|${atual.session_id}`,
        sessaoId: atual.session_id,
        usuarioId: atual.usuario.id,
        abrirCriacao: criarCompromisso,
        sinal: controle.signal,
        aoNegarEscrita: () => {
          if (controle.signal.aborted) return;
          agendaEscritaNegada = true;
          desenharHomeEditorial();
        },
        listarPacientes: (cursor) => lerCarteira({ cursor }, controle.signal),
        aoAlterarConexao: (estado) => {
          if (controle.signal.aborted || daFicha) return;
          if (estado === 'conectado') {
            if (!leituraAgenda || agendaConfiguravel) {
              invalidarProjecaoAgenda(false);
              atualizarAgenda('conectado');
            }
          } else invalidarProjecaoAgenda(estado !== 'negado');
        },
      });
      casca.desenharAgenda(
        daFicha
          ? createElement(
              Fragment,
              null,
              createElement(
                'button',
                {
                  type: 'button',
                  className: classesBotao({ peso: 'discreto' }),
                  onClick: () => {
                    fecharAgendaDetalhada();
                    if (origemDoFoco instanceof HTMLElement && origemDoFoco.isConnected)
                      origemDoFoco.focus();
                    else ficha?.focarTitulo();
                  },
                },
                'Fechar agenda',
              ),
              agenda,
            )
          : agenda,
      );
      destino.tabIndex = -1;
      destino.focus();
    },
    () => {
      if (agendaDetalhada === controle) fecharAgendaDetalhada();
    },
  );
}

window.addEventListener('storage', (evento) => {
  const atual = sessao;
  if (
    !temDestinoParaAgenda() ||
    atual?.usuario.perfil !== 'profissional' ||
    modoDeAcessoAtual() !== 'google'
  )
    return;
  if (evento.key === chaveDesconexaoAgenda(atual.usuario.id)) {
    const { pedido } = lerPedidoDesconexao(atual.usuario.id);
    fecharAgendaDetalhada();
    invalidarProjecaoAgenda(Boolean(pedido));
  }
});

function cancelarLeituraDaLista(): void {
  consulta += 1;
  focoAposCarregarCarteira = null;
  leituraLista?.abort();
  leituraLista = null;
  atualizandoCarteira = false;
  marcarEntradaFamiliar();
}

function limparContextoCarteira(erro?: string): void {
  fecharDistribuicaoEtapas();
  cancelarLeituraDaLista();
  retornoCarteira = null;
  retornoHome = null;
  retornoDoSeletor = null;
  entradaFamiliar = null;
  casca.atualizarNavegacao({ entradaFamiliar: null });
  responsaveisCarteira = undefined;
  pedidoResponsaveisCarteira = null;
  catalogoCarteiraRecusado = false;
  erroCarteira = erro ? { mensagem: erro, paginaConfirmada: false } : undefined;
  carregandoCarteira = false;
  casca.atualizarLista([]);
  listaPacientes.hidden = true;
  pacientesDaPagina = [];
  buscaTexto = '';
  buscaAplicada = '';
  contextosCarteira = {};
  buscaCampo.value = '';
  elemento('busca').hidden = true;
  buscaVazia.hidden = true;
  listEmpty.hidden = true;
  pagination.hidden = true;
  listLoading.hidden = true;
  cursores = [undefined];
  pagina = 0;
  proximoCursor = null;
  aviso('list-status', '');
  listaPacientes.removeAttribute('aria-busy');
  reloadButton.removeAttribute('aria-disabled');
  previousButton.removeAttribute('aria-disabled');
  nextButton.removeAttribute('aria-disabled');
  desenharCarteiraEditorial();
}

function interromperLeiturasCarteira(): void {
  fecharDistribuicaoEtapas();
  encerrarResumoCarteira();
  cancelarIntencaoCarteira();
  cancelarLeituraDaLista();
  // Uma antecipada ainda não adotada é anterior à gravação ou à ocultação: não pode
  // substituir a releitura.
  preleituras.clear();
}

function descartarGuardadoDaCarteira(): void {
  // bff-lista: a tela compartilhada da Lista sai junto com as leituras da carteira.
  telaListaCompartilhada = null;
  const identidade = api.identidadeAtual();
  if (identidade) modConsultas?.descartarGrupoDeLeituras(identidade, 'carteira');
}

function invalidarLeiturasCarteira(): void {
  interromperLeiturasCarteira();
  descartarGuardadoDaCarteira();
}

/* Volta ao app (item 8 do plano de otimização de 03/12/2026, aprovado pelo dono em 03/12).
 * Ao esconder, a tela continua sumindo e as leituras em voo são interrompidas, mas o que a
 * sessão já leu deixa de ser apagado na hora: na volta em menos de 60 s, `revalidarAcesso`
 * confirma a sessão (e o vínculo da ficha) e só então a tela reaparece, mostrando o guardado
 * recuado enquanto relê. Oculta por 60 s ou mais, a volta descarta como antes, antes de
 * revalidar. Sessão recusada ou outra identidade apagam tudo (`limpar`, `aplicarSessao`).
 *
 * A Família segue a mesma regra para a lista de casos. Na ficha, a reconfirmação é do vínculo
 * e da audiência da seção aberta. Os blocos das outras seções na Visão mostram o guardado
 * dentro de 60 s e relêem, como na navegação interna. */
let descarteDaVolta: { desde: number; pacienteComEtapa?: string } | null = null;

/** Depois de uma ocultação longa, descarta os blocos antes de revalidar a sessão. */
function conferirDescarteDaVolta(): void {
  const pendente = descarteDaVolta;
  descarteDaVolta = null;
  if (!pendente || Date.now() - pendente.desde < RETENCAO_LEITURA_MS) return;
  descartarGuardadoDaCarteira();
  const identidade = api.identidadeAtual();
  if (!pendente.pacienteComEtapa || !identidade || !modConsultas) return;
  for (const blocos of blocosDaVisaoPorSecao.values()) {
    for (const bloco of blocos)
      if (bloco !== 'andamento')
        modConsultas.descartarGrupoDeLeituras(
          identidade,
          'visao',
          pendente.pacienteComEtapa,
          bloco,
        );
  }
}

function atualizarCarteiraAposGravacao(pacienteId?: string): void {
  if (pacienteId) {
    esquecerGuardado(['pendencias', pacienteId]);
    esquecerGuardado(['visao', pacienteId, 'pendencias']);
  }
  const home = leituraHome !== null;
  invalidarLeiturasCarteira();
  if (patientsView.hidden) return;
  if (home) {
    fecharHome();
    mostrarHome();
  } else if (!listaView.hidden) {
    atualizarResumoCarteira();
    void carregarPacientes();
  }
}

function portasBarreiraTarefa(): Omit<
  Parameters<ModulosTurno['criarCicloTarefaCuidado']>[0],
  'identidadeAtual' | 'gravar'
> {
  const versao = revisao;
  return {
    consultar: async () => {
      const resposta = await api.consultarBarreiraTarefa();
      if (revisao === versao && resposta.resultado_pendente?.resultado === 'confirmada')
        atualizarCarteiraAposGravacao(resposta.resultado_pendente.paciente_id);
      return resposta;
    },
    reservar: async (entrada) => (await api.reservarBarreiraTarefa(entrada)).estado,
    encerrar: aoConfirmarGravacaoNaCarteira(
      async (entrada) => (await api.encerrarBarreiraTarefa(entrada)).estado,
      (estado) => estado === 'confirmada',
    ),
    reconhecer: async (entrada) => (await api.reconhecerBarreiraTarefa(entrada)).estado,
  };
}

function aoConfirmarGravacaoNaCarteira<Args extends unknown[], T>(
  gravar: (...argumentos: Args) => Promise<T>,
  confirmado: (resultado: T) => boolean = () => true,
): (...argumentos: Args) => Promise<T> {
  const versao = revisao;
  return async (...argumentos) => {
    const pacienteId = fichaPaciente?.id;
    const resultado = await gravar(...argumentos);
    if (versao === revisao && confirmado(resultado)) atualizarCarteiraAposGravacao(pacienteId);
    return resultado;
  };
}

function descartarVinculoDaFicha(id: string): void {
  invalidarLeiturasCarteira();
  const identidade = api.identidadeAtual();
  if (identidade) modConsultas?.descartarLeiturasDoCaso(identidade, id);
  limparContextoCarteira();
  fecharHome();
  fecharFicha();
  fecharSondagensCadastro();
}

function apagarPacientes(): void {
  fecharAgendaOperacao();
  ++revisaoAvisos;
  descarteDaVolta = null;
  recortesCarteiraConfirmados = undefined;
  encerrarResumoCarteira();
  fecharAgenda();
  fecharFicha();
  fecharSondagensCadastro();
  limparContextoCarteira();
  reiniciarFormularioCadastro();
  equipeCasoNovoPara = null;
  catalogoCasoNovo = null;
  comandoCasoNovo.current?.cancelarCarga();
  // Sair precisa levar junto tudo que a sessão trouxe para a tela: a barra de filtros
  // mostra nomes da equipe e os painéis de administração mostram registros institucionais.
  // O catálogo da equipe e os nomes são esquecidos pela própria API (`aoEsquecerSessao`):
  // são da sessão, e a mesma sessão revalidando não repete a consulta da equipe.
  filtrosCarteira = {};
  listaRicaIndisponivel = false;
  modoCarteira = 'basica';
  elemento('filtros-carteira').hidden = true;
  fecharAdministracao();
  fecharRegras();
  fecharHome();
  fecharCarteiraEditorial();
  casca.atualizarNavegacao({
    administracao: false,
    coordenacao: false,
    avisos: null,
    visivel: false,
    familia: false,
    equipe: false,
    financeiroNoMenu: false,
  });
  marcarNavegacao('home');
  createFields.disabled = false;
  createButton.disabled = false;
  createButton.textContent = 'Cadastrar caso';
  nameInput.removeAttribute('aria-invalid');
  elemento('name-error').textContent = '';
  preferredInput.removeAttribute('aria-invalid');
  elemento('preferred-error').textContent = '';
  comandoCasoNovo.current?.marcarInvalido('birth-date', false);
  elemento('birth-error').textContent = '';
  comandoCasoNovo.current?.marcarInvalido('case-status', false);
  elemento('status-error').textContent = '';
  comandoCasoNovo.current?.marcarInvalido('case-manager', false);
  elemento('manager-error').textContent = '';
  cadastroPendente = null;
  cadastroOcupado = false;
  aviso('create-feedback', '');
  aviso('workspace-feedback', '');
}

/** A leitura da lista de vínculos que decide por onde a família entra. Enquanto ela está em voo,
 *  a barra não mostra título: ele sairia da vista logo depois, no Portal, empurrando a tela
 *  (`estilos/casca.css`). A marca acompanha só essa leitura: rota direta, falha, cancelamento ou
 *  saída a retiram. */
let leituraEntradaFamiliar: AbortController | null = null;
function marcarEntradaFamiliar(): void {
  document.documentElement.toggleAttribute(
    'data-entrada-familiar-pendente',
    Boolean(leituraEntradaFamiliar && !leituraEntradaFamiliar.signal.aborted),
  );
}

type DonoDaEsperaDeAcesso = 'abertura' | 'retomada';
let donoDaEsperaDeAcesso: DonoDaEsperaDeAcesso | undefined;

function iniciarEsperaDeAcesso(dono: DonoDaEsperaDeAcesso): void {
  donoDaEsperaDeAcesso = dono;
  const { dataset } = document.documentElement;
  if (dono === 'retomada') flushSync(() => bloquearDialogosDaSessao(true));
  if (dono === 'retomada' && !loginOcupado && !dataset.abertura) {
    dataset.retomada ??= document.body.classList.contains('casca-recolhida') ? 'recolhida' : '';
    aviso('revalidacao-status', 'Confirmando acesso…');
    revalidacaoStatus.hidden = document.hidden;
    return;
  }
  if (!dataset.abertura) {
    let recolhida = false;
    try {
      recolhida = localStorage.getItem('navegacao-recolhida') === 'sim';
    } catch {
      /* A forma larga é o padrão quando a preferência não está disponível. */
    }
    dataset.abertura = recolhida ? 'sessao-recolhida' : 'sessao';
  }
  elemento('conteudo').setAttribute('aria-busy', 'true');
  if (!progressoAcesso.textContent)
    progressoAcesso.textContent = progressoAcesso.dataset.mensagem ?? '';
  revalidacaoStatus.hidden = true;
  revalidacaoStatus.textContent = '';
}

function encerrarEsperaDeAcesso(dono?: DonoDaEsperaDeAcesso, manterMoldura = false): void {
  if (dono && dono !== donoDaEsperaDeAcesso) return;
  donoDaEsperaDeAcesso = undefined;
  delete document.documentElement.dataset.abertura;
  if (!manterMoldura) {
    delete document.documentElement.dataset.retomada;
    bloquearDialogosDaSessao(false);
    revalidacaoStatus.hidden = true;
  }
  elemento('conteudo').removeAttribute('aria-busy');
  progressoAcesso.textContent = '';
}

function mostrarAcesso(mensagem = '', tom: 'error' | 'success' | 'neutral' = 'neutral') {
  retomadaFinanceiraEmVoo?.abort();
  fecharDialogosProtegidos();
  leituraEntradaFamiliar = null;
  marcarEntradaFamiliar();
  ciclo = null;
  conviteDaReserva = null;
  reciboCadastroExibido = null;
  cadastroCaiuPorRede = false;
  cadastroLiberado = false;
  recuperarCadastro.hidden = true;
  if (sessao && cadastroPendente && !cadastroEmRevalidacao) {
    usuariosComCadastroIncerto.add(sessao.usuario.id);
  }
  api.limpar();
  audienciaFinanceira.esquecer();
  esquecerRetomada();
  encerrarTour();
  encerrarConviteAvisos();
  pessoaParaVincular = undefined;
  sessao = null;
  esquecerAberturaPeloAviso();
  cancelarTransicao();
  esquecerContagens();
  revalidacaoPendente = false;
  focoAposLoginOculto = false;
  focoDaFichaOculta = null;
  revisao += 1;
  apagarPacientes();
  encerrarEsperaDeAcesso();
  fecharGavetaLateral();
  loginForm.reset();
  familiarForm.reset();
  loginInterno.current?.limpar();
  passwordInput.type = 'password';
  togglePassword.textContent = 'Mostrar senha';
  patientsView.hidden = true;
  logoutView.hidden = true;
  revalidacaoStatus.hidden = true;
  acoesRevalidacao.hidden = true;
  casca.atualizarNavegacao({
    visivel: false,
    contaAnotacoes: undefined,
    sessaoAnotacoes: undefined,
    fotoConta: undefined,
  });
  loginView.hidden = false;
  document.title = 'FFCMApp | Acesso';
  aviso('login-feedback', mensagem, tom);
  // Sai do endereço da ficha ao voltar para o acesso. Sem isto o fragmento sobrevive, e a
  // entrada seguinte cai de volta na MESMA seção que acabou de recusar — recusa, expulsa,
  // entra, recusa: um laço do qual só se escapa editando a barra de endereços.
  //
  // Observado em 24/11/2026 no navegador, contra a produção: um profissional abriu a aba
  // "Plano de crise", que o próprio menu oferece, sem estar habilitado para ela. Foi expulso
  // para o acesso com `#paciente/<id>/crise` ainda no endereço, e cada nova entrada repetiu a
  // expulsão. Limpar o fragmento não conserta a recusa — conserta a armadilha.
  if (lerRotaFicha(window.location.hash))
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${window.location.search}`,
    );
  loginFields.disabled = false;
  loginButton.textContent = 'Entrar';
  elemento('login-title').focus();
}

// A Visão guarda projeções sob chaves próprias, mas usa a audiência da fonte.
const blocosDaVisaoPorSecao = new Map<string, readonly string[]>([
  ['anamnese', ['anamnese']],
  ['cadastro', ['situacao']],
  ['documentos', ['documentos']],
  ['linha-tempo', ['historico']],
  ['pendencias', ['pendencias']],
  ['plano', ['objetivos', 'andamento']],
  ['rede', ['rede']],
  ['tarefas', ['tarefas']],
]);

function negarSecaoDaFicha(secao: string): void {
  const identidade = api.identidadeAtual();
  const caso = fichaPaciente;
  if (identidade && caso && modConsultas) {
    modConsultas.descartarGrupoDeLeituras(identidade, secao, caso.id);
    if (sessao?.usuario.perfil === 'familia' && secao === 'plano')
      modConsultas.descartarLeitura(identidade, ...chavePortalFamiliar(caso.id, sessao), 'plano');
    for (const bloco of blocosDaVisaoPorSecao.get(secao) ?? [])
      modConsultas.descartarGrupoDeLeituras(identidade, 'visao', caso.id, bloco);
  }
  if (navegacaoDoCaso?.secoes.includes(secao)) {
    const negadas =
      secao === 'diario' || secao === 'falar-com-equipe' ? ['diario', 'falar-com-equipe'] : [secao];
    definirNavegacaoDoCaso({
      ...navegacaoDoCaso,
      secoes: navegacaoDoCaso.secoes.filter((id) => !negadas.includes(id)),
    });
    casca.atualizarNavegacao({ caso: navegacaoDoCaso });
  }
}

/**
 * Decide o que fazer quando uma leitura é recusada. Devolve `true` quando tratou — e quem
 * chamou já limpou o conteúdo antes de chegar aqui, que é o comportamento a preservar.
 *
 * `sem_permissao` NÃO derruba a sessão. Até 24/11/2026 derrubava, e isso foi reproduzido no
 * navegador contra a produção: um profissional clicou em "Plano de crise", aba que o próprio
 * menu da ficha oferece, sem estar habilitado para ela; o servidor recusou corretamente e o
 * aplicativo o mandou para a tela de acesso dizendo que a sessão precisava ser validada de
 * novo. O mesmo acontecia ao administrador em Administração › Acessos. Quem lia a tela
 * concluía que o login havia quebrado; o que faltava era permissão.
 *
 * Perder a sessão de verdade continua coberto: aí o servidor responde 401.
 */
/** 401 é a sessão encerrada no servidor (conta revogada, sessão vencida ou derrubada); a
 * pessoa precisa saber que o acesso acabou, não que "precisa ser validado" (item 35, A10).
 * O servidor não distingue a causa no 401, então o texto não afirma revogação. */
function mensagemDeNovoAcesso(erro: unknown): string {
  return erro instanceof FalhaApi && erro.status === 401
    ? 'Seu acesso foi encerrado. Entre novamente; se não conseguir, fale com a administração.'
    : 'Seu acesso precisa ser validado novamente. Entre com uma conta autorizada.';
}

function acessoPerdido(erro: unknown): boolean {
  if (semPermissao(erro)) {
    /* Dado clínico não pode continuar visível depois de uma recusa. Mas o tamanho do que
       sai da tela precisa corresponder ao tamanho da recusa.
       Até 25/11/2026 qualquer 403 fechava a ficha inteira. Consequência medida: o
       Administrador que abrisse uma aba não liberada era devolvido à lista, e não
       conseguia alcançar "Equipe com acesso" do mesmo caso — a ficha fechava antes.
       A recusa quase sempre é da ÁREA, não do caso. `visao` é a exceção, porque é a
       leitura do caso em si: negá-la é negar o caso, e aí a ficha fecha mesmo. Para as
       demais, removemos as consultas em memória e em voo da seção e da sua projeção na
       Visão. `limparSecao()` descarta o conteúdo montado e invalida sua geração. */
    const secao = ficha?.secaoAtual();
    if (ficha && secao !== undefined && secao !== 'visao') {
      ficha.limparSecao();
      negarSecaoDaFicha(secao);
      aviso(
        'workspace-feedback',
        'Esta área não está liberada para o seu acesso. Sua sessão continua ativa, e as demais áreas deste caso seguem disponíveis.',
        'error',
      );
      return true;
    }
    const caso = fichaPaciente;
    if (caso) {
      descartarVinculoDaFicha(caso.id);
      trocarRota('#carteira');
      mostrarCarteira(true);
    } else if (leituraHome) {
      invalidarLeiturasCarteira();
      limparContextoCarteira();
      fecharHome();
      fecharGavetaLateral();
    }
    aviso(
      'workspace-feedback',
      'Esta área não está liberada para o seu acesso. Sua sessão continua ativa. Fale com a administração se precisar dela.',
      'error',
    );
    return true;
  }
  if (!exigeNovoAcesso(erro)) return false;
  const secaoPendente = pendenciaFicha()?.secao;
  const alertaCadastro = cadastroPendente
    ? ' Um cadastro ficou sem confirmação. Confirme a situação por canal autorizado antes de cadastrá-lo novamente.'
    : '';
  const alertaPlano =
    secaoPendente === 'plano'
      ? ' O rascunho do plano foi descartado. Confirme a situação antes de repetir um salvamento.'
      : '';
  const alertaTarefa =
    secaoPendente === 'tarefas'
      ? ' Uma tarefa ficou sem confirmação. Confira a situação antes de tentar criá-la novamente.'
      : '';
  mostrarAcesso(
    `${mensagemDeNovoAcesso(erro)}${alertaCadastro}${alertaPlano}${alertaTarefa}`,
    'error',
  );
  return true;
}

const perfis = {
  administrador: 'Administrador',
  profissional: 'Profissional',
  familia: 'Família',
  financeiro: 'Financeiro',
};
const funcoesConta = { ...perfis, familia: 'Familiar', case_manager: 'Case Manager' };

/** Uma consulta de equipe por sessão (`web/catalogo-equipe.ts`). O cadastro já mantém um
 * catálogo com cache; os filtros da carteira e as telas de administração reaproveitam esse
 * mesmo catálogo em vez de cada um pedir a sua cópia da lista. */
// A primeira página é a mesma leitura da tela de Equipe (`RECURSO_EQUIPE`, 60 s da fatia 9b):
// o catálogo do início da sessão e a tela deixam de pedir duas vezes a mesma lista. Sem janela
// de 30 s aqui: `reler` (aprovadores do Plano de cuidado) precisa da equipe de agora.
const equipePorSessao = criarEquipePorSessao((cursor) =>
  cursor ? api.listarProfissionais(cursor) : lerPrimeiraPaginaDaEquipe(),
);

async function listarCandidatosDoGuia(): Promise<ResponsavelOpcao[]> {
  const servico = criarServicoAcessosHttp(identidadeAtual);
  const opcoes: ResponsavelOpcao[] = [];
  let cursor: string | undefined;
  try {
    for (let pagina = 0; pagina < 10; pagina += 1) {
      const resposta = await servico.listar(cursor);
      for (const conta of resposta.itens) {
        if (conta.usuario_id && conta.funcao === 'case_manager' && conta.estado === 'ativo')
          opcoes.push({ usuario_id: conta.usuario_id, rotulo: conta.nome, ativo: true });
      }
      if (!resposta.proximo_cursor) return opcoes;
      cursor = resposta.proximo_cursor;
    }
    throw new Error('Equipe longa demais para listar.');
  } finally {
    servico.desmontar();
  }
}

function catalogoDaEquipe(atual: Sessao): CatalogoResponsaveis | null {
  if (!atual.capacidades.includes('administrar_concessoes')) return null;
  return equipePorSessao.para({ usuario_id: atual.usuario.id, session_id: atual.session_id });
}

function reiniciarPaginacaoCarteira(): void {
  cursores = [undefined];
  pagina = 0;
  proximoCursor = null;
}

function trocarFiltroCarteira(escolhidos: FiltrosListaCasos): void {
  if (
    (window.location.hash === ROTA_PENDENCIAS && escolhidos.pendencia !== 'abertas') ||
    (window.location.hash === ROTA_REVISOES && escolhidos.revisao !== 'vencida')
  ) {
    trocarRota('#carteira');
    rotaListaMostrada = window.location.hash;
    marcarNavegacao('carteira');
  }
  filtrosCarteira = escolhidos;
  reiniciarPaginacaoCarteira();
  void carregarPacientes();
}

function aplicarBuscaCarteira(texto: string): void {
  if (!listaRicaEmUso()) return;
  buscaTexto = texto;
  buscaAplicada = texto.trim();
  reiniciarPaginacaoCarteira();
  void carregarPacientes();
}

type AreaAdministracao = {
  id: string;
  rotulo: string;
  disponivel: (atual: Sessao) => boolean;
  /* Promete a desmontagem porque o módulo da área chega por importação dinâmica: o código
     de cada tela de Administração só desce quando alguém abre aquela tela. Medido em
     26/11/2026: as 13 telas pesam ~67 kB comprimidos, e quem não administra nunca as
     abre — era peso na primeira carga de todo mundo, inclusive no celular da família. */
  carregar: () => Promise<ReactElement | ((raiz: HTMLElement) => () => void)>;
};

const nomeDoUsuarioNaEquipe = {
  carregar(atual: Sessao): void {
    if (!catalogoDaEquipe(atual)) return;
    equipePorSessao.carregarNomes({ usuario_id: atual.usuario.id, session_id: atual.session_id });
  },
  consultar: equipePorSessao.nome,
};

/** A sondagem de audiência em voo. O link direto para o Financeiro espera por ela
 *  (`abrirPelaRota`): antes da resposta a área não está liberada. As reações da promessa
 *  correm na ordem de registro, então quando esta termina a de `sondar` já gravou o estado. */
let sondagemFinanceira = Promise.resolve(false);
let painelFinanceiroRevalidar: ((sinal: AbortSignal) => Promise<void>) | undefined;
let painelFinanceiroSuspender: (() => void) | undefined;
let retomadaFinanceiraEmVoo: AbortController | undefined;

function registrarRevalidacaoDoFinanceiro(
  revalidar: (sinal: AbortSignal) => Promise<void>,
  suspender: () => void,
) {
  painelFinanceiroRevalidar = revalidar;
  painelFinanceiroSuspender = suspender;
  return () => {
    if (painelFinanceiroRevalidar === revalidar) {
      painelFinanceiroRevalidar = undefined;
      painelFinanceiroSuspender = undefined;
    }
  };
}

function atualizarAudienciaFinanceira(): void {
  const atual = sessao;
  if (!atual) return;
  const areas = areasDisponiveis(atual);
  if (!audienciaFinanceira.permitidaPara(atual.session_id)) retomadaFinanceiro.esquecer();
  casca.atualizarNavegacao(navegacaoAdministrativa(areas));
  descartarAreaNaoPermitida(areas);
  const aberta = areas.find(({ id }) => id === painelAdministracao?.area);
  if (aberta)
    desenharIndiceAdministracao(
      elemento('administracao-abas'),
      elemento('administracao-caminho'),
      areas,
      aberta,
    );
}

const audienciaFinanceira = criarAudienciaFinanceira(
  () => {
    sondagemFinanceira = criarServicoFinanceiroHttp(identidadeAtual).consultarAudiencia();
    return sondagemFinanceira;
  },
  () => {
    if (!retomadaFinanceiraEmVoo) atualizarAudienciaFinanceira();
  },
);

// O atalho é consumido uma vez na mesma sessão. Nenhum nome ou e-mail entra na URL.
let pessoaParaVincular:
  | { sessao: Sessao; pessoa: { usuarioId: string; nome: string; email: string } }
  | undefined;
const areasAdministracao: AreaAdministracao[] = [
  {
    id: 'plano-cuidado',
    rotulo: 'Plano de cuidado',
    disponivel: (atual) => atual.usuario.perfil === 'administrador',
    carregar: async () =>
      createElement((await import('./campo-extra-plano-administracao.js')).TelaAdministracaoPlano, {
        servico: criarServicoPlanoHttp(identidadeAtual),
        acessoPerdido,
        // A equipe decide quem pode ser aprovador: relida a cada carga do Plano, nunca a
        // do início da sessão (revisão do #85).
        consultarEquipe: async () => {
          if (!sessao) throw new FalhaApi('nao_autenticado', 401);
          if (!catalogoDaEquipe(sessao)) throw new Error('Catálogo da equipe indisponível.');
          return equipePorSessao.reler({
            usuario_id: sessao.usuario.id,
            session_id: sessao.session_id,
          })();
        },
      }),
  },
  {
    // FR-078. O servidor e o banco decidem a cada escrita.
    id: 'modelo-ficha-plantao',
    rotulo: 'Ficha de plantão — modelo',
    disponivel: (atual) => atual.usuario.perfil === 'administrador',
    carregar: async () =>
      createElement(
        (await import('./modelo-ficha-plantao-administracao.js')).TelaModeloFichaPlantao,
        {
          servico: criarServicoModeloFormularioHttp(identidadeAtual, 'ficha_plantao'),
          acessoPerdido,
        },
      ),
  },
  {
    // FR-079. Rótulo de registro; não participa de nenhuma decisão de acesso.
    id: 'papel-declarado',
    rotulo: 'Papéis declarados',
    disponivel: (atual) => atual.usuario.perfil === 'administrador',
    carregar: async () =>
      createElement((await import('./papel-declarado-administracao.js')).TelaPapelDeclarado, {
        servico: criarServicoPapelDeclaradoHttp(identidadeAtual),
        acessoPerdido,
      }),
  },
  {
    // FR-076/FR-081. Vocabulário de observação, sem nota nem escala.
    id: 'estado-emocional',
    rotulo: 'Estado emocional observado',
    disponivel: (atual) => atual.usuario.perfil === 'administrador',
    carregar: async () =>
      (await import('./estado-emocional-administracao.js')).criarTelaEstadoEmocional(
        criarServicoEstadoEmocionalHttp(identidadeAtual),
        acessoPerdido,
      ),
  },
  {
    id: 'acessos',
    rotulo: 'Acessos',
    disponivel: (atual) =>
      atual.usuario.perfil === 'administrador' &&
      atual.capacidades.includes('administrar_concessoes'),
    carregar: async () =>
      createElement((await import('./acessos-administracao.js')).TelaAcessos, {
        servico: criarServicoAcessosHttp(identidadeAtual),
        opcoes: {
          identidadeAtual,
          acessoPerdido,
          abrirCasos: (pessoa) => {
            if (!sessao) return;
            pessoaParaVincular = pessoa ? { sessao, pessoa } : undefined;
            irPara(pessoa ? '#administracao/dar-acesso' : '#carteira');
          },
        },
      }),
  },
  {
    id: 'integracoes',
    rotulo: 'Credenciais das integrações',
    disponivel: (atual) => atual.usuario.perfil === 'administrador',
    carregar: async () =>
      createElement((await import('./segredos-integracoes.js')).TelaSegredosIntegracoes, {
        servico: criarServicoSegredosIntegracoesHttp(identidadeAtual),
        nomeDoUsuario: nomeDoUsuarioNaEquipe.consultar,
      }),
  },
  {
    id: 'configuracao',
    rotulo: 'Configuração',
    disponivel: (atual) => atual.usuario.perfil === 'administrador',
    carregar: async () => {
      const [{ TelaConfiguracaoSistema }, { criarServicoConfiguracaoSistemaHttp }] =
        await Promise.all([
          import('./configuracao-sistema.js'),
          import('./servico-configuracao-sistema-http.js'),
        ]);
      const servico = criarServicoConfiguracaoSistemaHttp(identidadeAtual);
      // A configuração inclui retratos institucionais retirados a qualquer momento.
      // Ler o catálogo diretamente evita guardar bytes de imagens entre montagens.
      return createElement(TelaConfiguracaoSistema, {
        apiModelos: api,
        aoAlterarModelo: (pendente) => {
          modeloAdminPendente = pendente;
        },
        servico: {
          ...servico,
          gravar: async (entrada) => {
            const revisaoDaGravacao = revisao;
            try {
              return await servico.gravar(entrada);
            } finally {
              if (revisaoDaGravacao === revisao) {
                esquecerGuardado(['sondagem', 'edicao']);
                esquecerGuardado(['sondagem', 'substituicao']);
              }
            }
          },
        },
        nomeDoUsuario: nomeDoUsuarioNaEquipe.consultar,
      });
    },
  },
  {
    // FR-125: um lugar só para conta, convite e casos. Quem decide cada envio é o servidor.
    id: 'dar-acesso',
    rotulo: 'Dar acesso a alguém',
    disponivel: (atual) =>
      atual.usuario.perfil === 'administrador' &&
      atual.capacidades.includes('administrar_concessoes'),
    carregar: async () => {
      const pessoaInicial =
        pessoaParaVincular?.sessao === sessao ? pessoaParaVincular?.pessoa : undefined;
      pessoaParaVincular = undefined;
      const [{ AssistenteDarAcesso }, { criarServicoVinculoFamiliaHttp }] = await Promise.all([
        import('./dar-acesso.js'),
        import('./servico-vinculo-familia-http.js'),
      ]);
      return createElement(AssistenteDarAcesso, {
        modo: 'administracao',
        pessoaInicial,
        api,
        acessos: criarServicoAcessosHttp(identidadeAtual),
        vinculoFamilia: criarServicoVinculoFamiliaHttp(identidadeAtual),
        acessoPerdido,
      });
    },
  },
  {
    id: 'equipe',
    rotulo: 'Equipe',
    disponivel: (atual) =>
      atual.usuario.perfil === 'administrador' &&
      atual.capacidades.includes('administrar_concessoes'),
    carregar: async () =>
      createElement((await import('./concessao-equipe.js')).TelaConcessaoEquipe, { api }),
  },
  {
    id: 'convidar-equipe',
    rotulo: 'Convidar alguém',
    disponivel: (atual) =>
      atual.usuario.perfil === 'administrador' &&
      atual.capacidades.includes('administrar_concessoes'),
    carregar: async () =>
      createElement((await import('./convidar-equipe.js')).TelaConvidarEquipe, { api }),
  },
  {
    id: 'plano-de-crise',
    rotulo: 'Quem aprova plano de crise',
    disponivel: (atual) =>
      atual.usuario.perfil === 'administrador' &&
      atual.capacidades.includes('administrar_concessoes'),
    carregar: async () =>
      createElement((await import('./habilitacao-plano-crise.js')).TelaHabilitacaoPlanoCrise, {
        servico: criarServicoHabilitacaoPlanoCriseHttp(identidadeAtual),
      }),
  },
  {
    // FR-068. A audiência financeira depende de concessão e não decorre do vínculo com caso.
    id: 'financeiro-concessao',
    rotulo: 'Quem vê o financeiro',
    disponivel: (atual) =>
      atual.usuario.perfil === 'administrador' &&
      atual.capacidades.includes('administrar_concessoes'),
    carregar: async () =>
      createElement(
        (await import('./financeiro-concessao-administracao.js')).TelaFinanceiroConcessao,
        { servico: criarServicoFinanceiroHttp(identidadeAtual) },
      ),
  },
  {
    id: 'financeiro',
    rotulo: 'Financeiro',
    // A conta do Financeiro (fatia 7) tem a área pelo perfil; as demais, pela sondagem. O
    // servidor confere a audiência de novo em cada consulta.
    disponivel: (atual) =>
      atual.usuario.perfil === 'financeiro' ||
      (atual.usuario.perfil !== 'familia' && audienciaFinanceira.permitidaPara(atual.session_id)),
    carregar: async () =>
      createElement((await import('./financeiro.js')).TelaFinanceiro, {
        contaFinanceiro: sessao?.usuario.perfil === 'financeiro',
        registrarRevalidacao: registrarRevalidacaoDoFinanceiro,
        // Receita da família (J12a): só Financeiro e Administradora; o banco nega os demais.
        servico: criarServicoFinanceiroHttp(identidadeAtual, {
          receita: ['administrador', 'financeiro'].includes(sessao?.usuario.perfil ?? ''),
        }),
      }),
  },
  {
    id: 'auditoria',
    rotulo: 'Auditoria',
    disponivel: (atual) => atual.capacidades.includes('consultar_auditoria'),
    carregar: async () =>
      createElement((await import('./auditoria.js')).TelaAuditoria, {
        servico: criarServicoAuditoriaHttp(identidadeAtual),
        opcoes: {
          nomeDoUsuario: nomeDoUsuarioNaEquipe.consultar,
          // A carteira e a auditoria autorizam cada consulta no servidor.
          listarCasos: async () =>
            (
              await lerGuardado(recursoCarteira(), (sinal) =>
                api.listarPacientes(undefined, undefined, sinal),
              )
            ).itens.map((item) => ({
              id: item.id,
              nome: item.nome_preferencia ?? item.nome,
            })),
        },
      }),
  },
  {
    id: 'solicitacoes',
    rotulo: 'Solicitações do titular',
    disponivel: (atual) => atual.usuario.perfil === 'administrador',
    carregar: async () =>
      createElement((await import('./solicitacoes-titular.js')).TelaSolicitacoesTitular, {
        servico: criarServicoSolicitacaoTitularHttp(identidadeAtual),
        opcoes: {},
      }),
  },
];

function areasDisponiveis(atual: Sessao): AreaAdministracao[] {
  if (atual.usuario.perfil === 'familia') return [];
  return areasAdministracao.filter((area) => area.disponivel(atual));
}

function navegacaoAdministrativa(areas: readonly AreaAdministracao[]) {
  const entrada = areas.find(({ id }) => id === 'configuracao') ?? areas[0];
  return {
    administracao: Boolean(entrada),
    // Com mais de uma área, a entrada geral abre o índice (SC-VIS-023-A); com uma, a área.
    entradaAdministracao: entrada
      ? areas.length > 1
        ? '#administracao'
        : `#administracao/${entrada.id}`
      : undefined,
    equipe: areas.some(({ id }) => id === 'equipe'),
    // Com só o Financeiro, a entrada geral já abre a área: sem item repetido.
    financeiroNoMenu: areas.length > 1 && areas.some(({ id }) => id === 'financeiro'),
  };
}

const avisoModeloPendente = 'As alterações não salvas no modelo de plano serão descartadas.';
let modeloAdminPendente = false;
let painelAdministracao: { area: string; desmontar: () => void } | null = null;
let vistaReact: 'regras' | 'instalacao' | null = null;

/** A área aberta que já não consta entre as permitidas é desmontada e a pessoa volta à
 * Carteira, no mesmo passo em que a autorização muda. */
function descartarAreaNaoPermitida(permitidas: AreaAdministracao[]): void {
  if (!painelAdministracao || permitidas.some((area) => area.id === painelAdministracao?.area))
    return;
  fecharAdministracao();
  trocarRota('#carteira');
  mostrarCarteira();
}

function fecharAdministracao(): void {
  modeloAdminPendente = false;
  painelAdministracao?.desmontar();
  painelAdministracao = null;
  elemento('administracao-conteudo').removeAttribute('aria-busy');
  elemento('administracao-view').hidden = true;
}

function fecharRegras(): void {
  if (vistaReact !== null) {
    casca.desenhar(null);
    vistaReact = null;
  }
  elemento('regras-view').hidden = true;
}

const relogioCivilDaCarteira = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'short',
  timeStyle: 'medium',
});

function meiaNoiteDaCarteira(data: string): number {
  const civil = Date.parse(`${data}T00:00:00Z`);
  const corrigir = (utc: number) =>
    utc + civil - Date.parse(`${relogioCivilDaCarteira.format(utc).replace(' ', 'T')}Z`);
  // Reconfere o deslocamento no instante convertido para aplicar as regras da data-alvo.
  return corrigir(corrigir(civil));
}

const recursoResumoCarteira = ['carteira', 'resumo'] as const;
const INTERVALO_RECONCILIACAO_RESUMO_MS = 5 * 60_000;
type LeituraResumoCarteira = {
  dados: ResumoCarteira;
  renovacao: { tipo: 'servidor' | 'estimativa'; em: number } | { tipo: 'reconciliacao' } | null;
};

let resumoCarteira: {
  controle: AbortController;
  prazo: number | undefined;
  emVoo: boolean;
  leitura: LeituraResumoCarteira | undefined;
  props: PropsResumoCarteira;
} | null = null;

function encerrarResumoCarteira(): void {
  if (!resumoCarteira) return;
  clearTimeout(resumoCarteira.prazo);
  resumoCarteira.controle.abort();
  resumoCarteira = null;
}

function atualizarResumoCarteira(redesenhar = true, renovarApartir?: string): void {
  const emHome =
    destinoCasca === 'home' && homeEditorial && !homeEditorial.hoje && !homeView.hidden;
  const emCasos = destinoCasca === 'carteira' && !listaView.hidden && !seletorEmUso();
  if (
    !usaCarteiraEditorial() ||
    patientsView.hidden ||
    document.hidden ||
    ficha ||
    (!emHome && !emCasos)
  )
    return;
  if (resumoCarteira?.emVoo && !renovarApartir) return;
  const anterior =
    resumoCarteira?.leitura ??
    lidoGuardado<LeituraResumoCarteira>(recursoResumoCarteira, RETENCAO_LEITURA_MS);
  encerrarResumoCarteira();
  const venceu =
    anterior?.renovacao?.tipo === 'servidor' && anterior.renovacao.em <= performance.now();
  const semanaMinima =
    renovarApartir ??
    (venceu ? anterior.dados.semana.fim_exclusivo : anterior?.dados.semana.inicio);
  const retido = renovarApartir || venceu ? undefined : anterior;
  if (renovarApartir || venceu) esquecerGuardado(chaveDoRecurso(recursoResumoCarteira));
  const administrador = sessao?.usuario.perfil === 'administrador';
  const controle = new AbortController();
  const pedido: NonNullable<typeof resumoCarteira> = {
    controle,
    prazo: undefined,
    emVoo: true,
    leitura: retido,
    props: retido ? { estado: 'pronto', dados: retido.dados } : { estado: 'carregando' },
  };
  resumoCarteira = pedido;
  const publicar = () => {
    if (destinoCasca === 'home') desenharHomeEditorial();
    else desenharCarteiraEditorial();
  };
  const agendarProximaLeitura = ({ dados, renovacao }: LeituraResumoCarteira) => {
    clearTimeout(pedido.prazo);
    if (!renovacao) return;
    // Só o prazo do servidor pode exigir a próxima semana e retirar a leitura anterior.
    const proximaSemana = renovacao.tipo === 'servidor' ? dados.semana.fim_exclusivo : undefined;
    const espera =
      renovacao.tipo === 'reconciliacao'
        ? INTERVALO_RECONCILIACAO_RESUMO_MS
        : Math.max(0, Math.ceil(renovacao.em - performance.now()));
    pedido.prazo = window.setTimeout(() => {
      if (resumoCarteira === pedido) atualizarResumoCarteira(true, proximaSemana);
    }, espera);
  };
  if (retido?.renovacao?.tipo === 'servidor') agendarProximaLeitura(retido);
  if (redesenhar) publicar();
  void lerGuardado(
    recursoResumoCarteira,
    async (sinal): Promise<LeituraResumoCarteira> => {
      const { dados, horaHttp } = await (adotarPreleitura<
        Awaited<ReturnType<ClienteFFCM['consultarResumoCarteira']>>
      >(recursoResumoCarteira) ?? lerResumoDaCarteira(sinal));
      const segunda = new Date(dados.semana.inicio);
      segunda.setUTCDate(segunda.getUTCDate() + 7);
      if (
        segunda.getUTCDay() !== 1 ||
        segunda.toISOString().slice(0, 10) !== dados.semana.fim_exclusivo ||
        (semanaMinima && dados.semana.inicio < semanaMinima) ||
        (!administrador &&
          (dados.casos_ativos !== null || dados.distribuicao_por_situacao !== null))
      )
        throw new FalhaApi('servico_indisponivel');

      const inicio = meiaNoiteDaCarteira(dados.semana.inicio);
      const fim = meiaNoiteDaCarteira(dados.semana.fim_exclusivo);
      const hora = horaHttp ?? { utc: Date.now(), recebidaEm: performance.now() };
      if (horaHttp && hora.utc >= fim) throw new FalhaApi('servico_indisponivel');
      // O prazo usa tempo decorrido, inclusive se o aparelho mudar de hora após a leitura.
      const prazo =
        hora.utc >= inicio && hora.utc < fim ? hora.recebidaEm + (fim - hora.utc) : null;
      if (prazo !== null && prazo > performance.now())
        return { dados, renovacao: { tipo: horaHttp ? 'servidor' : 'estimativa', em: prazo } };
      if (horaHttp && prazo !== null) throw new FalhaApi('servico_indisponivel');
      return { dados, renovacao: horaHttp ? null : { tipo: 'reconciliacao' } };
    },
    RETENCAO_LEITURA_MS,
    controle.signal,
  ).then(
    (leitura) => {
      if (resumoCarteira !== pedido) return;
      pedido.emVoo = false;
      pedido.leitura = leitura;
      agendarProximaLeitura(leitura);
      pedido.props = { estado: 'pronto', dados: leitura.dados };
      publicar();
    },
    (erro: unknown) => {
      if (resumoCarteira !== pedido) return;
      pedido.emVoo = false;
      if (exigeNovoAcesso(erro) && !semPermissao(erro)) {
        acessoPerdido(erro);
        return;
      }
      clearTimeout(pedido.prazo);
      pedido.leitura = undefined;
      pedido.props = {
        estado: 'erro',
        aoTentarNovamente: () => {
          if (resumoCarteira === pedido) atualizarResumoCarteira(true, semanaMinima);
        },
      };
      publicar();
    },
  );
}

function fecharHome(preservarContato = false): void {
  if (!preservarContato) fecharContatoRapido();
  cancelarRetornoHome?.();
  cancelarIntencaoCarteira();
  leituraHome?.abort();
  leituraHome = null;
  if (homeEditorial) {
    homeEditorial = null;
    flushSync(() => arvoreHome.render(null));
  }
  homeView.hidden = true;
}

/** J4b · catálogo da Equipe do caso para o CM responsável: só quem tem nome identificável
 * entra (sem nome, a lista mostra a identificação como indisponível, nunca o id); o próprio CM
 * não é opção de concessão, e o vínculo de quem gere o caso não é oferecido para revogação
 * (o banco recusa os dois de qualquer forma). */
function catalogoEquipeDoCaso(pacienteId: string, atual: Sessao): CatalogoEquipe {
  return async () => {
    const { profissionais } = await api.listarEquipeCatalogo(pacienteId);
    return {
      proximo_cursor: null,
      // Sem nome, o profissional não é identificado nem oferecido; quem gere o caso continua
      // marcado como não revogável mesmo assim.
      itens: profissionais.flatMap(({ id, nome, elegivel, gestor }) =>
        nome || gestor
          ? [
              {
                usuarioId: id,
                rotulo: nome ?? '',
                elegivel: Boolean(nome) && elegivel && id !== atual.usuario.id,
                revogavel: !gestor,
              },
            ]
          : [],
      ),
    };
  };
}

/** J4a · papel confirmado pelo servidor em cada caso, por sessão: `true` quando a conta é
 * responsável (titular ou substituto vigente) com vínculo. Só organiza a Ficha (Gestão do
 * caso); cada operação de gestão é conferida de novo no banco. */
let gestaoDosCasos: { chave: string; casos: Map<string, PapelMeuCaso | null> } | null = null;

function registrarGestaoDosCasos(atual: Sessao, casos: MeusCasos['casos'], sobre?: string): void {
  const chave = `${atual.session_id}:${atual.usuario.id}`;
  // A leitura completa é um retrato: o que sumiu dela (transferência, revogação) sai do cache.
  if (gestaoDosCasos?.chave !== chave || !sobre) gestaoDosCasos = { chave, casos: new Map() };
  for (const caso of casos) gestaoDosCasos.casos.set(caso.paciente_id, caso.papel);
  if (sobre && !casos.some((caso) => caso.paciente_id === sobre))
    gestaoDosCasos.casos.set(sobre, null);
}

function papelDoCaso(atual: Sessao, pacienteId: string): PapelMeuCaso | null | undefined {
  return gestaoDosCasos?.chave === `${atual.session_id}:${atual.usuario.id}`
    ? gestaoDosCasos.casos.get(pacienteId)
    : undefined;
}

function gestaoDoCaso(atual: Sessao, pacienteId: string): boolean | undefined {
  if (atual.usuario.perfil !== 'profissional') return false;
  const papel = papelDoCaso(atual, pacienteId);
  return papel === undefined ? undefined : papel !== null && gereOCaso({ papel });
}

/** A abertura da ficha confirma o papel mais uma vez. A leitura só altera a navegação da
 * instância que a iniciou, sem remontar a Visão ou repetir os pedidos dos outros blocos. */
function sondarGestaoDoCaso(
  atual: Sessao,
  id: string,
  aoConfirmar: (gestor: boolean) => void,
): void {
  const abertura = consultaFicha;
  const controle = new AbortController();
  leituraFicha = controle;
  void api.consultarMeusCasos({ paciente_id: id }, controle.signal).then(
    (dados) => {
      if (controle.signal.aborted || sessao !== atual || abertura !== consultaFicha) return;
      registrarGestaoDosCasos(atual, dados.casos, id);
      aoConfirmar(gestaoDoCaso(atual, id) === true);
    },
    () => undefined,
  );
}

/** FR-125: o diálogo do CM vive numa raiz própria, fora do Seu dia (que é redesenhado
 *  quando uma mudança de acesso é confirmada). `sair`, `mostrarAcesso` e a troca de
 *  identidade em `aplicarSessao` o fecham: os nomes dos casos não ficam sobre a entrada. */
let arvoreDarAcesso: ReturnType<typeof createRoot> | null = null;
let fecharConviteAberto: (() => void) | undefined;
let revisaoDosDialogos = 0;

function fecharDarAcessoCm(): void {
  if (arvoreDarAcesso) flushSync(() => arvoreDarAcesso?.render(null));
}

function fecharDialogosProtegidos(): void {
  revisaoDosDialogos += 1;
  fecharDarAcessoCm();
  fecharConviteAberto?.();
  cancelarConfirmacoes();
  const cadastro = elemento<HTMLDialogElement>('cadastro-dialogo');
  if (cadastro.open) cadastro.close();
}

function podeAbrirDialogo(revisaoDoDialogo: number): boolean {
  return revisaoDosDialogos === revisaoDoDialogo && !patientsView.hidden && !document.hidden;
}
async function abrirDarAcessoCm(
  atual: Sessao,
  casos: readonly CasoEscolhido[],
  perdeuAcesso: (erro: unknown) => void,
): Promise<void> {
  const revisaoDoDialogo = revisaoDosDialogos;
  const [{ DialogoDarAcessoCm }, { criarServicoVinculoFamiliaHttp }, { derivarIdEquipeCaso }] =
    await Promise.all([
      import('./dar-acesso-cm.js'),
      import('./servico-vinculo-familia-http.js'),
      import('./id-equipe-caso.js'),
    ]);
  if (sessao !== atual || !podeAbrirDialogo(revisaoDoDialogo)) return;
  arvoreDarAcesso ??= createRoot(document.body.appendChild(document.createElement('div')));
  const fechar = fecharDarAcessoCm;
  arvoreDarAcesso.render(
    createElement(DialogoDarAcessoCm, {
      casosGeridos: casos,
      api,
      vinculoFamilia: criarServicoVinculoFamiliaHttp(identidadeAtual),
      derivarId: derivarIdEquipeCaso,
      acessoPerdido: (erro: unknown) => {
        fechar();
        perdeuAcesso(erro);
      },
      aoFechar: fechar,
    }),
  );
}

type ContatoRapidoAberto = {
  pacienteId: string;
  fechar(): void;
  concluir(aviso: string): void;
  aviso?: string;
  prova: AbortController | undefined;
};

let contatoRapido: ContatoRapidoAberto | undefined;

function fecharContatoRapido(): void {
  const aberto = contatoRapido;
  contatoRapido = undefined;
  aberto?.prova?.abort();
  aberto?.fechar();
}

const abrirContatoRapido: NonNullable<PropsHoje['abrirContato']> = async (
  pessoa,
  aoCancelar,
  aoConcluir,
) => {
  const origem = leituraHome;
  const abertura = revisaoDosDialogos;
  if (!origem || contatoRapido || !podeAbrirDialogo(abertura)) return;
  const { DialogoContatoCoordenacao } = await import('./contato-coordenacao.js').catch(() => ({
    DialogoContatoCoordenacao: undefined,
  }));
  if (origem !== leituraHome || contatoRapido || !podeAbrirDialogo(abertura)) return;
  if (!DialogoContatoCoordenacao) {
    aoCancelar();
    aviso('workspace-feedback', 'Não foi possível abrir o contato. Tente novamente.', 'error');
    return;
  }
  // Seu dia é desmontado na espera. O formulário fica preso à sessão e ao vínculo do caso.
  const destino = document.body.appendChild(document.createElement('div'));
  const raiz = createRoot(destino);
  const aberto: ContatoRapidoAberto = {
    pacienteId: pessoa.id,
    prova: undefined,
    fechar: () => {
      raiz.unmount();
      destino.remove();
    },
    concluir: (mensagem) => {
      fecharContatoRapido();
      if (origem === leituraHome) aoConcluir(mensagem);
      else aviso('workspace-feedback', mensagem, 'success');
    },
  };
  contatoRapido = aberto;
  raiz.render(
    createElement(DialogoContatoCoordenacao, {
      descricao: pessoa.nome_preferencia ?? pessoa.nome,
      pacienteId: pessoa.id,
      portas: {
        api,
        identidadeAtual: () => (contatoRapido === aberto ? identidadeAtual() : null),
        acessoPerdido,
        sugerirResponsavel: () => {
          const identidade = identidadeAtual();
          return identidade ? equipePorSessao.nome(identidade.usuario_id) : undefined;
        },
        aoConfirmar: (id) => {
          esquecerGuardado(['diario', id]);
          esquecerGuardado(['linha-tempo', id]);
        },
      },
      aoCancelar: () => {
        fecharContatoRapido();
        if (origem === leituraHome) aoCancelar();
      },
      aoConcluir: (mensagem) => {
        if (contatoRapido !== aberto) return;
        if (patientsView.hidden || document.hidden) aberto.aviso = mensagem;
        else aberto.concluir(mensagem);
      },
    }),
  );
};

async function confirmarRetomadaDoContato(versao: number): Promise<boolean> {
  const aberto = contatoRapido;
  if (!aberto) return true;
  if (lerRota().tipo !== 'home') {
    fecharContatoRapido();
    return true;
  }
  const prova = new AbortController();
  aberto.prova = prova;
  const vigente = () =>
    contatoRapido === aberto && revisao === versao && !prova.signal.aborted && !document.hidden;
  try {
    await api.confirmarVinculoPaciente(aberto.pacienteId, prova.signal);
    return vigente();
  } catch (erro) {
    if (!vigente()) return false;
    if (semPermissao(erro)) {
      fecharContatoRapido();
      aviso('workspace-feedback', 'Você não tem mais acesso ao caso deste contato.', 'error');
      return true;
    }
    if (exigeNovoAcesso(erro)) acessoPerdido(erro);
    else aguardarRevalidacao('Não foi possível confirmar o acesso ao caso deste contato.', false);
    return false;
  } finally {
    if (aberto.prova === prova) aberto.prova = undefined;
  }
}

function painelMeusCasos() {
  const atual = sessao;
  if (!atual || atual.usuario.perfil !== 'profissional' || !homeEditorial) return undefined;
  const { acessoPerdido: perdeuAcesso } = homeEditorial;
  return createElement(PainelMeusCasos, {
    ler: (sinal) => api.consultarMeusCasos({}, sinal),
    acessoPerdido: perdeuAcesso,
    nivelTitulo: 3,
    sempreVisivel: atual.usuario.funcao === 'case_manager',
    aoConfirmar: (dados) => {
      if (sessao === atual) registrarGestaoDosCasos(atual, dados.casos);
    },
    // FR-125 (D3): o CM responsável dá acesso à equipe e à família dos casos que gere.
    acaoGestao: (casos) =>
      createElement(BotaoDarAcessoCm, {
        casosGeridos: casos,
        aoAbrir: (escolhidos) => void abrirDarAcessoCm(atual, escolhidos, perdeuAcesso),
      }),
  });
}

function painelMinhasTarefas() {
  const atual = sessao;
  if (!atual || atual.usuario.perfil !== 'profissional' || !homeEditorial) return undefined;
  const { acessoPerdido: perdeuAcesso } = homeEditorial;
  return createElement(
    Suspense,
    { fallback: null },
    createElement(PainelMinhasTarefas, {
      conduzCadastro: atual.usuario.funcao === 'case_manager',
      lerMinhas: (sinal) => api.consultarMinhasTarefas(sinal),
      lerTarefas: async (pacienteId, sinal) =>
        (await import('./servico-tarefas-http.js'))
          .criarServicoTarefasHttp(identidadeAtual)
          .consultarTarefas(pacienteId, sinal),
      lerCasos: (sinal) => api.consultarMeusCasos({}, sinal),
      acessoPerdido: perdeuAcesso,
    }),
  );
}

function registroAtendimentoDaCentral() {
  const controle = leituraHome;
  return {
    identidadeAtual,
    listarCasos: (cursor: string | undefined, sinal: AbortSignal) =>
      api.listarPacientes(
        cursor,
        undefined,
        controle ? AbortSignal.any([sinal, controle.signal]) : sinal,
      ),
    acessoPerdido: (erro: unknown) => {
      if (leituraHome === controle) acessoPerdido(erro);
    },
    aoCompleto: async (pessoa: PacienteLista) => {
      abrirFicha(pessoa, 'diario', true, 'registrar-evolucao');
    },
    aoRegistrar: (id: string) => {
      esquecerGuardado(['diario', id]);
      esquecerGuardado(['linha-tempo', id]);
    },
  };
}

function desenharHomeEditorial(): void {
  if (!homeEditorial) return;
  const hoje = homeEditorial.hoje;
  // A Central (J3) não espera nada: casos em atenção e indicadores SÃO a primeira dobra dela, e
  // cada bloco tem a sua espera com forma (carregamento progressivo, Orca 29). Hoje e Seu dia
  // liberam os recortes depois dos avisos (e Seu dia, do resumo: `priorizar-seu-dia-login`).
  const central = sessao?.usuario.perfil === 'administrador';
  if (
    central ||
    (revisaoAvisosConcluida === revisaoAvisos &&
      (hoje || (resumoCarteira && !resumoCarteira.emVoo)))
  )
    homeEditorial.liberarRecortes = true;
  const meusCasos = painelMeusCasos();
  const lembretesDeRevisao =
    homeEditorial.liberarRecortes && sessao ? lembretesDaSessao(sessao.session_id) : undefined;
  if (hoje) {
    flushSync(() =>
      arvoreHome.render(
        createElement(
          Suspense,
          {
            fallback: createElement(EsperaComForma, {
              forma: 'indicadores',
              rotulo: 'Preparando seu dia…',
            }),
          },
          createElement(TelaHoje, {
            ...hoje,
            meusCasos,
            minhasTarefas: homeEditorial?.liberarRecortes ? painelMinhasTarefas() : undefined,
            lembretesDeRevisao,
          }),
        ),
      ),
    );
    return;
  }
  // A Home oferece a verificação. O editor só abre na Agenda depois da nova leitura
  // autorizada e da confirmação de que a conta pode iniciar uma operação.
  const agendaAcoes =
    agendaEditorial?.aoAbrir && !agendaEscritaNegada
      ? { aoAgendarCompromisso: () => abrirAgendaDetalhada(true) }
      : {};
  // J3: a primeira tela da Administradora é a Central (atenção + operação, sem financeiro).
  const tela =
    sessao?.usuario.perfil === 'administrador'
      ? createElement(TelaCentralAdministradora, {
          ...homeEditorial,
          central: centralDaApi,
          registro: registroAtendimentoDaCentral(),
          aoAbrirCarteiraResponsavel: abrirCarteiraDoResponsavel,
          ...(agendaEditorial ? { agenda: agendaEditorial } : {}),
        })
      : createElement(TelaHomeProfissional, {
          ...homeEditorial,
          ...agendaAcoes,
          lembretesDeRevisao,
          caseManager: sessao?.usuario.funcao === 'case_manager',
          ...(resumoCarteira ? { resumoCarteira: resumoCarteira.props } : {}),
          ...(agendaEditorial ? { agenda: agendaEditorial } : {}),
          meusCasos,
          minhasTarefas:
            homeEditorial.liberarRecortes && sessao?.usuario.funcao === 'case_manager'
              ? painelMinhasTarefas()
              : undefined,
        });
  flushSync(() => arvoreHome.render(tela));
}

function usaCarteiraEditorial(): boolean {
  return Boolean(sessao && sessao.usuario.perfil !== 'familia');
}

function fecharCarteiraEditorial(): void {
  if (modoCarteira !== 'rica' || !listaRicaEmUso()) fecharDistribuicaoEtapas();
  cancelarAjusteRetornoCarteira();
  if (raizCasos.childElementCount) flushSync(() => arvoreCasos.render(null));
}

function filtrosAdministrativos(): boolean {
  return (
    sessao?.usuario.perfil === 'administrador' &&
    sessao.capacidades.includes('administrar_concessoes')
  );
}

function solicitarResponsaveisCarteira(): void {
  const atual = sessao;
  if (
    !atual ||
    patientsView.hidden ||
    listaView.hidden ||
    !filtrosAdministrativos() ||
    responsaveisCarteira ||
    pedidoResponsaveisCarteira ||
    catalogoCarteiraRecusado
  )
    return;
  const catalogo = catalogoDaEquipe(atual);
  if (!catalogo) return;
  const versao = revisao;
  const pedido = catalogo();
  pedidoResponsaveisCarteira = pedido;
  const vigente = () => versao === revisao && pedidoResponsaveisCarteira === pedido;
  void pedido.then(
    (opcoes) => {
      if (!vigente()) return;
      pedidoResponsaveisCarteira = null;
      responsaveisCarteira = opcoes;
      desenharCarteiraEditorial();
    },
    (erro: unknown) => {
      if (!vigente()) return;
      pedidoResponsaveisCarteira = null;
      catalogoCarteiraRecusado = semPermissao(erro);
      if (exigeNovoAcesso(erro) && !catalogoCarteiraRecusado) acessoPerdido(erro);
    },
  );
}

function abrirCadastroEditorial(): void {
  if (patientsView.hidden || registration.hidden) return;
  if (destinoCasca !== 'carteira' || listaView.hidden || seletorEmUso()) irPara('#carteira');
  newPatientLink.click();
}

function seletorEmUso(): AtalhoCaso | undefined {
  const atalho = atalhoDaRota(window.location.hash);
  if (atalho && sessao && atalhosDoPerfil(sessao.usuario.perfil).includes(atalho)) return atalho;
}

function abrirSeletor(atalho: AtalhoCaso, foco = document.activeElement): void {
  if (!sessao || patientsView.hidden || !atalhosDoPerfil(sessao.usuario.perfil).includes(atalho))
    return;
  const destino = rotaSeletor(atalho);
  if (window.location.hash === destino) {
    focarTituloCasca();
    return;
  }
  if (!seletorEmUso()) {
    const focoId = destinoCasca === 'home' ? `home-atalho-${atalhosCaso[atalho].foco}` : undefined;
    retornoDoSeletor = {
      hash: window.location.hash || '#home',
      foco,
      ...(focoId ? { focoId } : {}),
      posicao: { x: window.scrollX, y: window.scrollY },
      ...(destinoCasca === 'carteira' && !listaView.hidden
        ? {
            carteira: { modo: modoCarteira, contexto: capturarContextoCarteira() },
          }
        : {}),
    };
  }
  irPara(destino);
}

function voltarDoSeletor(): void {
  const retorno = retornoDoSeletor;
  retornoDoSeletor = null;
  trocarRota(retorno?.hash ?? '#home');
  if (retorno?.carteira) {
    fecharFicha();
    fecharCarteiraEditorial();
    const { modo, contexto } = retorno.carteira;
    if (modoCarteira === modo) restaurarContextoCarteira(contexto);
    else contextosCarteira[modo] = contexto;
    mostrarCarteira(true);
    aviso('workspace-feedback', '');
  } else navegarPelaRota();
  const origem = retorno?.foco;
  const alvo =
    origem instanceof HTMLElement && origem !== document.body && origem.isConnected
      ? origem
      : retorno?.focoId
        ? document.getElementById(retorno.focoId)
        : null;
  alvo?.focus({ preventScroll: true });
  if (!alvo || document.activeElement !== alvo) focarDestinoDaCasca();
  if (retorno) window.scrollTo(retorno.posicao.x, retorno.posicao.y);
}

/** J3 · FR-114: a linha do Case Manager na Central abre a carteira filtrada por ele. */
function abrirCarteiraDoResponsavel(responsavel: string): void {
  const recorte: ContextoCarteira = {
    filtros: { responsavel },
    cursores: [undefined],
    pagina: 0,
    proximoCursor: null,
    busca: '',
    buscaAplicada: '',
  };
  // A Central escolhe um recorte novo para a carteira, inclusive se a rota mudar
  // para o modo rico ou precisar voltar ao básico.
  rotaListaMostrada = '';
  restaurarContextoCarteira(recorte);
  contextosCarteira[modoCarteira === 'rica' ? 'basica' : 'rica'] = recorte;
  fecharCarteiraEditorial();
  irPara('#carteira');
}

function abrirPendenciasDaCarteira(): void {
  irPara(ROTA_PENDENCIAS);
}

function podeUsarListaRica(): boolean {
  return listaRicaHabilitada && !listaRicaIndisponivel && usaCarteiraEditorial();
}

function listaRicaEmUso(): boolean {
  return (
    podeUsarListaRica() &&
    !seletorEmUso() &&
    !ficha &&
    !listaView.hidden &&
    !patientsView.hidden &&
    lerRota().tipo === 'carteira'
  );
}

function capturarContextoCarteira(): ContextoCarteira {
  return {
    filtros: filtrosCarteira,
    cursores,
    pagina,
    proximoCursor,
    busca: buscaTexto,
    buscaAplicada,
  };
}

function restaurarContextoCarteira(contexto?: ContextoCarteira): void {
  filtrosCarteira = contexto?.filtros ?? {};
  cursores = contexto?.cursores ?? [undefined];
  pagina = contexto?.pagina ?? 0;
  proximoCursor = contexto?.proximoCursor ?? null;
  buscaTexto = buscaCampo.value = contexto?.busca ?? '';
  buscaAplicada = contexto?.buscaAplicada ?? '';
}

function mudarModoCarteira(modo: ModoCarteira): boolean {
  if (modo === modoCarteira) return false;
  contextosCarteira[modoCarteira] = capturarContextoCarteira();
  modoCarteira = modo;
  restaurarContextoCarteira(contextosCarteira[modo]);
  pacientesDaPagina = [];
  fecharCarteiraEditorial();
  return true;
}

const recursoDistribuicaoEtapas = ['carteira', 'rica', 'distribuicao-etapas'] as const;
type DadosDistribuicaoEtapas = Awaited<ReturnType<ClienteFFCM['consultarDistribuicaoEtapas']>>;
type EstadoDistribuicaoEtapas =
  | { estado: 'carregando' }
  | { estado: 'pronta'; dados: DadosDistribuicaoEtapas; atualizando?: boolean }
  | { estado: 'indisponivel' | 'negada' }
  | { estado: 'erro'; aoTentarNovamente: () => void };
type PedidoDistribuicaoEtapas = { controle: AbortController; leitura: EstadoDistribuicaoEtapas };
let distribuicaoEtapas: PedidoDistribuicaoEtapas | null = null;

function fecharDistribuicaoEtapas(): void {
  distribuicaoEtapas?.controle.abort();
  distribuicaoEtapas = null;
}

/** A autorização da página rica libera a montagem do painel. O agregado tem
 * recorte próprio e sobrevive a mudanças de busca, filtro e cursor da tabela. */
function iniciarDistribuicaoEtapas(redesenhar: boolean): void {
  if (
    distribuicaoEtapas ||
    modoCarteira !== 'rica' ||
    !listaRicaEmUso() ||
    sessao?.usuario.perfil !== 'administrador' ||
    !sessao.capacidades.includes('consultar_carteira_integral')
  )
    return;
  const retida = lidoGuardado<DadosDistribuicaoEtapas>(
    recursoDistribuicaoEtapas,
    RETENCAO_LEITURA_MS,
  );
  const pedido: PedidoDistribuicaoEtapas = {
    controle: new AbortController(),
    leitura: retida
      ? { estado: 'pronta', dados: retida, atualizando: true }
      : { estado: 'carregando' },
  };
  distribuicaoEtapas = pedido;
  if (redesenhar) desenharCarteiraEditorial();
  void lerGuardado(
    recursoDistribuicaoEtapas,
    (sinal) => lerDistribuicaoDaCarteira(sinal),
    RETENCAO_LEITURA_MS,
    pedido.controle.signal,
  ).then(
    (dados) => {
      if (distribuicaoEtapas !== pedido) return;
      pedido.leitura = { estado: 'pronta', dados };
      desenharCarteiraEditorial();
    },
    (erro: unknown) => {
      if (distribuicaoEtapas !== pedido) return;
      if (semPermissao(erro)) pedido.leitura = { estado: 'negada' };
      else if (acessoPerdido(erro)) return;
      else if (erro instanceof FalhaApi && erro.status === 404)
        pedido.leitura = { estado: 'indisponivel' };
      else
        pedido.leitura = {
          estado: 'erro',
          aoTentarNovamente: () => {
            if (distribuicaoEtapas !== pedido) return;
            fecharDistribuicaoEtapas();
            iniciarDistribuicaoEtapas(true);
          },
        };
      desenharCarteiraEditorial();
    },
  );
}

let moduloCarteira: typeof import('./telas/lista-pacientes.js') | undefined;
let pedidoModuloCarteira: Promise<void> | undefined;
let erroModuloCarteira = false;

function prepararTelaCarteira(): void {
  if (moduloCarteira || pedidoModuloCarteira) return;
  erroModuloCarteira = false;
  pedidoModuloCarteira = import('./telas/lista-pacientes.js').then(
    (modulo) => {
      pedidoModuloCarteira = undefined;
      moduloCarteira = modulo;
      if (!carteiraEditorialVisivel()) return;
      const focoAnterior = document.activeElement;
      desenharCarteiraEditorial();
      if (
        focoAnterior instanceof HTMLElement &&
        !focoAnterior.isConnected &&
        document.activeElement === document.body
      ) {
        focarTituloCasca();
        if (focoAposCarregarCarteira?.foco === focoAnterior)
          focoAposCarregarCarteira.foco = document.activeElement;
      }
      restaurarFocoAposCarregarCarteira();
    },
    () => {
      pedidoModuloCarteira = undefined;
      erroModuloCarteira = true;
      desenharCarteiraEditorial();
    },
  );
}

function carteiraEditorialVisivel(): boolean {
  return (
    usaCarteiraEditorial() &&
    !listaView.hidden &&
    !patientsView.hidden &&
    lerRota().tipo === 'carteira'
  );
}

function desenharEsperaDaCarteira(): void {
  if (!erroModuloCarteira) prepararTelaCarteira();
  if (
    raizCasos.querySelector('[data-espera-carteira]')?.getAttribute('data-erro') ===
    String(erroModuloCarteira)
  )
    return;
  flushSync(() =>
    arvoreCasos.render(
      createElement(
        'section',
        {
          className: 'francescato-tela',
          'aria-labelledby': 'titulo-espera-carteira',
          'data-espera-carteira': '',
          'data-erro': String(erroModuloCarteira),
        },
        createElement(
          'h2',
          { id: 'titulo-espera-carteira', tabIndex: -1, 'data-titulo-carteira': '' },
          seletorEmUso() ? 'Escolher caso' : 'Casos',
        ),
        erroModuloCarteira
          ? createElement('p', { role: 'alert' }, 'Não foi possível abrir Casos.')
          : createElement(EsperaComForma, {
              forma: 'linhas',
              rotulo: 'Preparando a lista de casos…',
            }),
        erroModuloCarteira
          ? createElement(
              'button',
              {
                type: 'button',
                className: classesBotao({ peso: 'secundario' }),
                // O navegador pode guardar a falha de importação até a próxima abertura.
                onClick: () => window.location.reload(),
              },
              'Tentar novamente',
            )
          : null,
      ),
    ),
  );
}

function desenharCarteiraEditorial(): void {
  if (!carteiraEditorialVisivel()) return;
  if (!moduloCarteira) {
    desenharEsperaDaCarteira();
    return;
  }
  const { TelaListaPacientes } = moduloCarteira;
  const administrador = filtrosAdministrativos();
  const selecionando = seletorEmUso();
  const atualizacoes = {
    atualizando: atualizandoCarteira,
    paginaConfirmada: atualizandoCarteira || (erroCarteira?.paginaConfirmada ?? false),
    atualizandoResumo: Boolean(!selecionando && resumoCarteira?.emVoo && resumoCarteira.leitura),
  };
  const tela = createElement(
    Fragment,
    null,
    createElement(TelaListaPacientes, {
      ...atualizacoes,
      ...(modoCarteira === 'rica' && listaRicaEmUso()
        ? {
            casosRicos: pacientesDaPagina,
            buscaAplicada,
            aoAplicarBusca: aplicarBuscaCarteira,
            filtrosRicos: filtrosCarteira,
            aoFiltrarRicos: trocarFiltroCarteira,
            ...(distribuicaoEtapas ? { distribuicaoEtapas: distribuicaoEtapas.leitura } : {}),
          }
        : {}),
      pacientes: pacientesDaPagina,
      ...(!selecionando && sessao
        ? { lembretesDeRevisao: lembretesDaSessao(sessao.session_id) }
        : {}),
      carregando: carregandoCarteira,
      ...(erroCarteira ? { erro: erroCarteira.mensagem } : {}),
      aoTentarNovamente: () => void carregarPacientes(),
      administrador,
      projecaoAdministrativa: sessao?.capacidades.includes('consultar_carteira_integral') ?? false,
      ...(responsaveisCarteira ? { responsaveis: responsaveisCarteira } : {}),
      ...(administrador ? { aoSolicitarResponsaveis: solicitarResponsaveisCarteira } : {}),
      filtros: filtrosCarteira,
      aoFiltrar: trocarFiltroCarteira,
      aoAbrir: (paciente) => abrirPacienteDaCarteira(paciente),
      ...(selecionando
        ? {
            seletor: {
              acao: atalhosCaso[selecionando].acao,
              rotuloVoltar:
                lerRota(retornoDoSeletor?.hash ?? '#home').tipo === 'home'
                  ? 'Voltar ao Seu dia'
                  : 'Voltar à tela anterior',
              aoVoltar: voltarDoSeletor,
            },
          }
        : {
            aoAbrirPendencias: (paciente: PacienteLista, atalhoDoApoio?: HTMLAnchorElement) =>
              abrirPacienteDaCarteira(paciente, 'pendencias', atalhoDoApoio),
          }),
      busca: buscaTexto,
      aoBuscar: buscarNaCarteira,
      paginacao: {
        pagina: pagina + 1,
        ...(pagina > 0 ? { aoAnterior: paginaAnterior } : {}),
        ...(proximoCursor ? { aoProxima: paginaSeguinte } : {}),
      },
      ...(!selecionando && resumoCarteira ? { resumoCarteira: resumoCarteira.props } : {}),
      ...(!selecionando && agendaEditorial ? { agenda: agendaEditorial } : {}),
      ...(!selecionando && !registration.hidden ? { aoCadastrar: abrirCadastroEditorial } : {}),
      nivelTitulo: 2,
    }),
    !selecionando && agendaConfiguravel && agendaEditorial?.leitura.estado !== 'sem-conexao'
      ? createElement(
          'button',
          {
            type: 'button',
            className: classesBotao({ peso: 'secundario' }),
            onClick: () => abrirAgendaDetalhada(),
          },
          'Configurar agenda',
        )
      : null,
  );
  flushSync(() => arvoreCasos.render(tela));
  concluirAjusteRetornoCarteira();
}

let destinoCasca: DestinoCasca = 'home';
let rotaListaMostrada = '';

function marcarNavegacao(destino: DestinoCasca, area = '', areaAdministrativa?: string): void {
  destinoCasca = destino;
  casca.atualizarNavegacao({ destino, area, areaAdministrativa, rota: window.location.hash });
}

function mostrarCarteira(retornoFicha = false): void {
  if (desviarFinanceiro()) return;
  const selecionando = seletorEmUso();
  if (
    (atalhoDaRota(window.location.hash) && !selecionando) ||
    (rotaAcompanhamento(window.location.hash) && !usaCarteiraEditorial())
  )
    trocarRota('#carteira');
  const hash = window.location.hash;
  const novaEntrada = listaView.hidden || destinoCasca !== 'carteira';
  const recorte = rotaAcompanhamento(hash);
  const corresponde =
    recorte === ROTA_PENDENCIAS
      ? filtrosCarteira.pendencia === 'abertas'
      : filtrosCarteira.revisao === 'vencida';
  // Voltar da ficha conserva página e busca. Um atalho diferente pede outra lista.
  const aplicarRecorte =
    recorte && (retornoFicha ? !corresponde : novaEntrada || hash !== rotaListaMostrada);
  const sairDoRecorte = hash === '#carteira' && !!rotaAcompanhamento(rotaListaMostrada);
  rotaListaMostrada = hash;
  fecharAdministracao();
  fecharRegras();
  listaView.hidden = false;
  const mudouModo = mudarModoCarteira(listaRicaEmUso() ? 'rica' : 'basica');
  if (aplicarRecorte || sairDoRecorte) {
    fecharCarteiraEditorial();
    filtrosCarteira = recorte ? filtroAcompanhamento(recorte) : {};
    buscaTexto = buscaCampo.value = '';
    buscaAplicada = '';
    reiniciarPaginacaoCarteira();
  }
  elemento('workspace').hidden = usaCarteiraEditorial();
  if (newPatientLink.parentElement) newPatientLink.parentElement.hidden = usaCarteiraEditorial();
  marcarNavegacao('carteira');
  // Inicia o consumidor real antes de desmontar a Home e liberar o pedido em voo.
  if (novaEntrada || retornoFicha || aplicarRecorte || sairDoRecorte || mudouModo)
    void carregarPacientes();
  fecharHome();
  if (selecionando || !usaCarteiraEditorial()) encerrarResumoCarteira();
  else if (novaEntrada || !resumoCarteira) atualizarResumoCarteira(false);
  if (selecionando) fecharAgenda();
  desenharCarteiraEditorial();
  if (!selecionando) atualizarAgenda();
}

function contaRedirecionaAoFinanceiro(perfil: Sessao['usuario']['perfil'] | undefined): boolean {
  return perfil === 'financeiro' && !rotaDoFinanceiro(window.location.hash);
}

/** Fatia 7: a conta do Financeiro só abre a área financeira e Como funciona. Qualquer outro
 *  endereço (Seu dia, Pessoas acompanhadas, Ficha) volta para o Financeiro, sem ler casos. */
let desviandoFinanceiro = false;
function desviarFinanceiro(): boolean {
  if (!contaRedirecionaAoFinanceiro(sessao?.usuario.perfil)) return false;
  // Sem reentrada: se nem a área financeira estiver disponível, a tela fica vazia em vez de
  // alternar entre Carteira e Administração.
  if (desviandoFinanceiro) return true;
  desviandoFinanceiro = true;
  try {
    const rota = lerRotaFicha(window.location.hash);
    trocarRota(ROTA_FINANCEIRO);
    mostrarAdministracao('financeiro');
    if (rota && secaoDoCadastroGuiado(rota.secao))
      aviso('workspace-feedback', ACESSO_NEGADO_SECAO, 'error');
  } finally {
    desviandoFinanceiro = false;
  }
  return true;
}

/** A fila e os casos sem acordo são recortes operacionais. Os totais vêm do resumo. */
function mostrarHome(): void {
  if (!sessao || desviarFinanceiro()) return;
  fecharFicha();
  if (sessao.usuario.perfil === 'familia') {
    mostrarCarteira();
    return;
  }
  cancelarLeituraDaLista();
  fecharAgendaDetalhada();
  fecharSondagensCadastro();
  fecharAdministracao();
  fecharRegras();
  listaView.hidden = true;
  fecharCarteiraEditorial();
  homeView.hidden = false;
  marcarNavegacao('home');
  if (homeEditorial) return;
  // Jornadas, fatia 1: sem atalhos "Escolher caso para…"; as ações de caso ficam na Ficha.
  const comandos = {
    aoVerPendencias: abrirPendenciasDaCarteira,
    aoAbrirComoFunciona: () => irPara('#regras'),
  };
  const controle = new AbortController();
  leituraHome = controle;
  homeEditorial = {
    liberarRecortes: false,
    servico: {
      listar: async (filtros) => {
        try {
          return await lerCarteira({ filtros }, controle.signal);
        } catch (erro) {
          if (leituraHome === controle && exigeNovoAcesso(erro)) acessoPerdido(erro);
          throw erro;
        }
      },
      retida: (filtros) =>
        controle.signal.aborted ? undefined : paginaRetidaDaCarteira({ filtros }),
    },
    acessoPerdido: (erro) => {
      if (leituraHome === controle) acessoPerdido(erro);
    },
    nivelTitulo: 2,
    ...comandos,
    ...(!registration.hidden ? { aoCadastrar: abrirCadastroEditorial } : {}),
  };
  if (
    sessao.usuario.perfil === 'profissional' &&
    sessao.usuario.funcao !== 'case_manager' &&
    modoDeAcessoAtual() !== 'tecnica'
  ) {
    const identidade = identidadeAtual();
    homeEditorial.hoje = {
      usuarioId: sessao.usuario.id,
      identidadeAtual: () => {
        const atual = identidadeAtual();
        return atual?.session_id === identidade?.session_id &&
          atual?.usuario_id === identidade?.usuario_id &&
          !controle.signal.aborted
          ? atual
          : null;
      },
      lerAgenda: lerAgendaOperacao,
      // J5: previstos dos casos em que atua, inclusive a visão mínima dos colegas.
      lerCompromissos: (filtros, sinal) =>
        api.consultarCompromissosCaso(filtros, AbortSignal.any([sinal, controle.signal])),
      listarCasos: (cursor, sinal) =>
        api.listarPacientes(cursor, undefined, AbortSignal.any([sinal, controle.signal])),
      lerCasoDoTurno: async (id, sinal) => {
        const leitura = AbortSignal.any([sinal, controle.signal]);
        const { paciente } = await lerAberturaFichaProfissional(id, leitura, {
          meuCaso: (paciente_id, signal) => api.consultarMeusCasos({ paciente_id }, signal),
        });
        return paciente;
      },
      acessoPerdido: homeEditorial.acessoPerdido,
      aoAbrir: async (pessoa, destino, confirmarAbertura) => {
        await api.confirmarVinculoPaciente(pessoa.id, controle.signal);
        controle.signal.throwIfAborted();
        const diario = destino === 'registrar-evolucao';
        abrirFicha(
          pessoa,
          diario ? 'diario' : 'meu-turno',
          true,
          confirmarAbertura ? 'abrir-turno-hoje' : destino,
        );
      },
      abrirContato: abrirContatoRapido,
      aoRegistrar: (id) => {
        esquecerGuardado(['diario', id]);
        esquecerGuardado(['linha-tempo', id]);
      },
    };
    desenharHomeEditorial();
    return;
  }
  if (sessao.usuario.perfil !== 'administrador') atualizarResumoCarteira(false);
  desenharHomeEditorial();
  atualizarAgenda();
}

const ACESSO_NEGADO_ADMINISTRACAO = 'Você não tem acesso a esta área da Administração.';

function escolherAreaAdministrativa(areaId: string, disponiveis: AreaAdministracao[]) {
  return (
    disponiveis.find((item) => item.id === areaId) ??
    (areaId === '' ? disponiveis.find((item) => item.id === 'configuracao') : undefined) ??
    disponiveis[0]
  );
}

function mostrarAdministracao(areaId: string, focarTitulo = false): void {
  const atual = sessao;
  if (!atual) return;
  const focoAntesDaTroca = document.activeElement;
  const disponiveis = areasDisponiveis(atual);
  const entradaGeral = areaId === '';
  const solicitada = disponiveis.find((item) => item.id === areaId);
  const areaConhecida = areasAdministracao.some((item) => item.id === areaId);
  const area = escolherAreaAdministrativa(areaId, disponiveis);
  if (!area) {
    trocarRota('#carteira');
    fecharFicha();
    mostrarCarteira();
    aviso('workspace-feedback', ACESSO_NEGADO_ADMINISTRACAO, 'error');
    focarDestinoDaCasca();
    return;
  }
  encerrarResumoCarteira();
  fecharFicha();
  cancelarLeituraDaLista();
  fecharSondagensCadastro();
  fecharAgenda();
  fecharRegras();
  fecharHome();
  listaView.hidden = true;
  fecharCarteiraEditorial();
  const vista = elemento('administracao-view');
  vista.hidden = false;
  marcarNavegacao('administracao', area.rotulo, area.id);
  // O endereço acompanha a área mostrada também quando a área pedida foi recusada.
  const solicitacaoNegada = areaConhecida && !solicitada;
  if (entradaGeral || solicitacaoNegada) trocarRota(`#administracao/${area.id}`);
  if (solicitacaoNegada) aviso('workspace-feedback', ACESSO_NEGADO_ADMINISTRACAO, 'error');
  desenharIndiceAdministracao(
    elemento('administracao-abas'),
    elemento('administracao-caminho'),
    disponiveis,
    area,
    { abrirSeletor: entradaGeral && disponiveis.length > 1 },
  );
  if (painelAdministracao?.area === area.id) return;
  modeloAdminPendente = false;
  // A equipe só é consultada pelas telas que trocam identificador por nome.
  if (['configuracao', 'integracoes', 'auditoria'].includes(area.id))
    nomeDoUsuarioNaEquipe.carregar(atual);
  painelAdministracao?.desmontar();
  const conteudo = elemento('administracao-conteudo');
  conteudo.setAttribute('aria-busy', 'true');
  const emCarregamento = { area: area.id, desmontar: () => {} };
  painelAdministracao = emCarregamento;
  void area.carregar().then(
    (tela) => {
      // Confere o destino e a autorização antes da primeira montagem, inclusive
      // quando o usuário saiu e voltou à mesma área enquanto o módulo carregava.
      if (painelAdministracao !== emCarregamento || !sessao) return;
      if (!area.disponivel(sessao)) {
        fecharAdministracao();
        trocarRota('#carteira');
        mostrarCarteira();
        focarDestinoDaCasca();
        return;
      }
      if (typeof tela === 'function') {
        emCarregamento.desmontar = tela(conteudo);
      } else {
        casca.desenhar({
          tipo: 'administracao',
          destino: conteudo,
          chave: area.id,
          tela,
          aoTentarNovamente: () => {
            if (painelAdministracao !== emCarregamento) return;
            fecharAdministracao();
            mostrarAdministracao(area.id);
            focarDestinoDaCasca();
          },
        });
        emCarregamento.desmontar = () => casca.desenhar(null);
      }
      conteudo.removeAttribute('aria-busy');
      const foco = document.activeElement;
      if (
        focarTitulo &&
        (foco === focoAntesDaTroca || foco === document.body || foco?.id === 'titulo-casca')
      ) {
        const titulo = conteudo.querySelector<HTMLElement>('h2');
        if (titulo) {
          titulo.tabIndex = -1;
          titulo.focus();
        }
      }
    },
    (erro: unknown) => {
      if (painelAdministracao !== emCarregamento || acessoPerdido(erro)) return;
      conteudo.removeAttribute('aria-busy');
      painelAdministracao = null;
      aviso('workspace-feedback', `${mensagemFalha(erro)} Tente abrir a área de novo.`, 'error');
    },
  );
}

function mostrarRegras(vista: 'regras' | 'instalacao'): void {
  if (!sessao) return;
  encerrarResumoCarteira();
  fecharFicha();
  cancelarLeituraDaLista();
  fecharSondagensCadastro();
  fecharAgenda();
  fecharAdministracao();
  fecharHome();
  listaView.hidden = true;
  fecharCarteiraEditorial();
  elemento('regras-view').hidden = false;
  marcarNavegacao('regras');
  if (vistaReact === vista) return;
  vistaReact = vista;
  const destino = elemento('regras-conteudo');
  elemento('regras-introducao').hidden = vista === 'instalacao';
  elemento('regras-view').setAttribute(
    'aria-labelledby',
    vista === 'instalacao' ? 'instalacao-titulo' : 'regras-title',
  );
  casca.desenhar(
    vista === 'instalacao'
      ? { tipo: 'instalacao', destino }
      : {
          tipo: 'regras',
          destino,
          servico: criarServicoRegrasAtendimentoHttp(identidadeAtual),
          perfilGuia:
            sessao.usuario.perfil === 'profissional' && sessao.usuario.funcao === 'case_manager'
              ? 'case_manager'
              : sessao.usuario.perfil,
          // Mesma regra que libera a área Configuração, onde estes textos são editados.
          podeEditar: sessao.usuario.perfil === 'administrador',
        },
  );
}

/** `#home` é a rota inicial, então o endereço sem fragmento é dela: entrar na aplicação
 * não deveria exigir um fragmento para chegar à primeira tela. */
function irPara(hash: string, focarTitulo: boolean | Element = false): void {
  gravarRota(hash, 'push');
  if (atualizacaoCasca.aoNavegar()) return;
  navegarPelaRota(focarTitulo);
  focarDestinoDaCasca();
}

function focarTituloCasca(): void {
  if (vistaReact === 'instalacao') {
    elemento('instalacao-titulo').focus();
    return;
  }
  if (!listaView.hidden && usaCarteiraEditorial() && destinoCasca === 'carteira') {
    const titulo = raizCasos.querySelector<HTMLElement>('[data-titulo-carteira]');
    if (titulo) {
      titulo.focus();
      return;
    }
  }
  document.getElementById('titulo-casca')?.focus();
}

function focarDestinoDaCasca(): void {
  if (
    !fichaView.hidden ||
    (!listaView.hidden && listaView.contains(document.activeElement)) ||
    (!homeView.hidden && homeView.contains(document.activeElement))
  )
    return;
  focarTituloCasca();
}

let arvoreAgendaOperacao: ReturnType<typeof createRoot> | null = null;
let revalidacaoAgendaOperacao = 0;
const servicoImportacaoAgenda = {
  operar: (entrada: Parameters<typeof api.operarImportacaoAgenda>[0], sinal: AbortSignal) =>
    api.operarImportacaoAgenda(entrada, sinal),
  conectar: (sinal: AbortSignal) => api.conectarAgendaImportacao(sinal),
};
const lerAgendaOperacao: typeof api.consultarAgendaOperacao = (filtros, sinal) =>
  api.consultarAgendaOperacao(filtros, sinal);
// J5/J6: com o interruptor desligado a rota responde 404 e a Agenda segue só com turnos.
const servicoCompromissos = {
  ler: (filtros: Parameters<typeof api.consultarCompromissosCaso>[0], sinal: AbortSignal) =>
    api.consultarCompromissosCaso(filtros, sinal),
  criar: (entrada: Parameters<typeof api.criarCompromissoCaso>[0]) =>
    api.criarCompromissoCaso(entrada),
  alterar: (id: string, entrada: Parameters<typeof api.alterarCompromissoCaso>[1]) =>
    api.alterarCompromissoCaso(id, entrada),
  lerRemarcacoes: (sinal: AbortSignal) => api.consultarRemarcacoes(sinal),
  decidir: (id: string, entrada: Parameters<typeof api.decidirRemarcacao>[1]) =>
    api.decidirRemarcacao(id, entrada),
};

function fecharAgendaOperacao(): void {
  if (!arvoreAgendaOperacao) return;
  arvoreAgendaOperacao.unmount();
  arvoreAgendaOperacao = null;
  elemento('agenda-operacao-view').hidden = true;
}

function mostrarAgendaOperacao(focarTitulo: boolean): void {
  if (!sessao || sessao.usuario.perfil === 'familia') {
    trocarRota('#carteira');
    navegarPelaRota();
    return;
  }
  const destino = elemento('agenda-operacao-view');
  const primeiraEntrada = !arvoreAgendaOperacao;
  if (primeiraEntrada) {
    encerrarResumoCarteira();
    cancelarIntencaoCarteira();
    cancelarLeituraDaLista();
    fecharFicha();
    fecharAgenda();
    fecharSondagensCadastro();
    fecharHome();
    fecharCarteiraEditorial();
    fecharAdministracao();
    fecharRegras();
    listaView.hidden = true;
    destino.hidden = false;
    marcarNavegacao('agenda');
  }
  arvoreAgendaOperacao ??= createRoot(destino);
  const arvore = arvoreAgendaOperacao;
  const revalidacao = ++revalidacaoAgendaOperacao;
  void import('./agenda-operacao.js').then(
    ({ AgendaOperacao }) => {
      if (arvoreAgendaOperacao !== arvore || revalidacaoAgendaOperacao !== revalidacao) return;
      flushSync(() =>
        arvore.render(
          createElement(AgendaOperacao, {
            ler: lerAgendaOperacao,
            revalidacao,
            compromissos: servicoCompromissos,
            importacao:
              sessao?.usuario.perfil === 'profissional' ? servicoImportacaoAgenda : undefined,
            sessaoId: sessao?.session_id,
            usuarioId: sessao?.usuario.id,
            sessaoEncerrada: (erro: unknown) => void acessoPerdido(erro),
          }),
        ),
      );
      if (focarTitulo || primeiraEntrada) elemento('agenda-operacao-titulo').focus();
    },
    () => {
      if (arvoreAgendaOperacao === arvore)
        destino.textContent = 'Não foi possível abrir a Agenda. Recarregue a página.';
    },
  );
}

function navegarPelaRota(focarTitulo: boolean | Element = false): void {
  if (!sessao || patientsView.hidden) return;
  if (elemento('workspace-feedback').textContent === ACESSO_NEGADO_ADMINISTRACAO)
    aviso('workspace-feedback', '');
  const rota = lerRota();
  if (desviarFinanceiro()) {
    if (rota.tipo === 'administracao')
      aviso('workspace-feedback', ACESSO_NEGADO_ADMINISTRACAO, 'error');
    return;
  }
  if (rota.tipo !== 'agenda') fecharAgendaOperacao();
  if (rota.tipo !== 'ficha' && !ficha && leituraFicha) {
    consultaFicha += 1;
    leituraFicha.abort();
    leituraFicha = null;
    if (elemento('workspace-feedback').textContent === 'Confirmando acesso à ficha…')
      aviso('workspace-feedback', '');
  }
  switch (rota.tipo) {
    case 'ficha':
      encerrarResumoCarteira();
      cancelarIntencaoCarteira();
      cancelarLeituraDaLista();
      fecharAgenda();
      fecharCarteiraEditorial();
      fecharAdministracao();
      fecharRegras();
      if (ficha && fichaPaciente?.id !== rota.ficha.id) fecharFicha();
      if (!ficha) void abrirFichaPelaRota();
      else if (
        ficha.secaoAtual() === 'diario' &&
        rota.ficha.secao === 'diario' &&
        diarioAberto?.id === rota.ficha.id
      ) {
        // A troca de aviso é dentro do Diário. Remontar a seção perderia os editores em uso.
        consumirAberturaPeloAviso(rota.ficha.id);
        diarioAberto.destacar(rota.ficha.item);
      } else if (ficha.secaoAtual() !== rota.ficha.secao) {
        const aberta = ficha;
        void aberta.selecionar(rota.ficha.secao, { confirmar: false }).then((selecionada) => {
          if (ficha !== aberta) return;
          if (!selecionada) {
            registrarRota(rota.ficha.id, aberta.secaoAtual(), false);
            if (!navegacaoDoCaso?.secoes.includes(rota.ficha.secao))
              anunciarSecaoNegada(rota.ficha.secao, aberta.secaoAtual());
          }
          const foco = document.activeElement;
          if (
            selecionada &&
            focarTitulo &&
            aberta.secaoAtual() === rota.ficha.secao &&
            (focarTitulo === true || foco === focarTitulo || foco === document.body)
          )
            aberta.focarTitulo();
        });
      }
      return;
    case 'administracao':
      retornoDoSeletor = null;
      mostrarAdministracao(rota.area, Boolean(focarTitulo));
      return;
    case 'agenda':
      retornoDoSeletor = null;
      mostrarAgendaOperacao(Boolean(focarTitulo));
      return;
    case 'regras':
    case 'instalacao':
      retornoDoSeletor = null;
      mostrarRegras(rota.tipo);
      return;
    case 'home':
      if (ficha && retornoHome) voltarParaLista();
      else if (retornoDoSeletor && lerRota(retornoDoSeletor.hash).tipo === 'home')
        voltarDoSeletor();
      else mostrarHome();
      return;
    case 'carteira': {
      const seletor = seletorEmUso();
      const destino = seletor
        ? rotaSeletor(seletor)
        : (usaCarteiraEditorial() && rotaAcompanhamento(window.location.hash)) || '#carteira';
      if (!seletor) retornoDoSeletor = null;
      if (ficha && fichaPaciente) voltarParaLista(destino);
      else mostrarCarteira();
    }
  }
}

/** Sair da ficha por um link do menu precisa respeitar a mesma confirmação do botão
 * voltar: o rascunho não confirmado se perde do mesmo jeito. */
async function sairDaFichaPermitido(recuperarSessao = false): Promise<boolean> {
  const pendencia = pendenciaFicha();
  if (!pendencia) return true;
  return confirmarSaidaDaSecao(pendencia.mensagem, recuperarSessao);
}

function aplicarSessao(atual: Sessao, conferirFinanceiro = false): void {
  if (!atual.usuario.ativo) throw new Error('Acesso indisponível.');
  const trocouIdentidade = Boolean(
    sessao &&
      (sessao.session_id !== atual.session_id ||
        sessao.usuario.id !== atual.usuario.id ||
        sessao.usuario.perfil !== atual.usuario.perfil),
  );
  const mudouEscopo = Boolean(sessao && assinaturaSessao(sessao) !== assinaturaSessao(atual));
  if (trocouIdentidade || mudouEscopo) {
    esquecerAberturaPeloAviso();
    fecharDialogosProtegidos();
    const areaVigente = painelAdministracao?.area;
    if (areaVigente && !areasDisponiveis(atual).some(({ id }) => id === areaVigente))
      trocarRota('#carteira');
    ++revisao;
    ciclo = null;
    conviteDaReserva = null;
    reciboCadastroExibido = null;
    cadastroCaiuPorRede = false;
    cadastroLiberado = false;
    modConsultas?.esquecerConsultas();
    esquecerRetomada();
    apagarPacientes();
  }
  sessao = atual;
  iniciarTour(atual);
  iniciarConviteAvisos(atual);
  lembrarPerfilDaSessao(atual);
  // Com o Financeiro aberto, cada revalidação confere a audiência de novo: ela é concessão
  // e pode ser revogada sem mudar a sessão.
  audienciaFinanceira.sondar(
    { session_id: atual.session_id, perfil: atual.usuario.perfil },
    conferirFinanceiro || painelAdministracao?.area === 'financeiro',
  );
  const podeCadastrar =
    atual.usuario.perfil === 'administrador' && atual.capacidades.includes('administrar_cadastro');
  if (podeCadastrar && !ciclo) {
    ciclo = criarCicloCadastro({
      identidadeAtual: () =>
        sessao ? { usuario_id: sessao.usuario.id, session_id: sessao.session_id } : null,
      consultar: () => api.consultarBarreira(),
      reservar: async (entrada) => (await api.reservarBarreira(entrada)).estado,
      criar: ({ entrada, chave, reserva_id, geracao_reserva }) =>
        api.criarPaciente(entrada, chave, { reserva_id, geracao_reserva }),
      encerrar: async (entrada) => (await api.encerrarBarreira(entrada)).estado,
      reconhecer: async (entrada) => (await api.reconhecerBarreira(entrada)).estado,
    });
    createFields.disabled = true;
    createButton.disabled = true;
  } else if (!podeCadastrar) {
    ciclo = null;
    conviteDaReserva = null;
    reciboCadastroExibido = null;
    cadastroCaiuPorRede = false;
    cadastroLiberado = false;
    recuperarCadastro.hidden = true;
  }
  if (cadastroEmRevalidacao) {
    // A reconciliação no servidor substitui a repetição de dados em memória.
    cadastroEmRevalidacao = null;
  }
  if (!podeCadastrar) {
    if (cadastroPendente) usuariosComCadastroIncerto.add(atual.usuario.id);
    reiniciarFormularioCadastro();
    cadastroPendente = null;
    aviso('create-feedback', '');
  }
  if (podeCadastrar) {
    if (equipeCasoNovoPara !== `${atual.usuario.id}|${atual.session_id}`) {
      equipeCasoNovoPara = `${atual.usuario.id}|${atual.session_id}`;
      catalogoCasoNovo = catalogoDaEquipe(atual);
      if (document.querySelector<HTMLDialogElement>('#cadastro-dialogo')?.open)
        atualizarEquipeDoCadastro(comandoCasoNovo.current);
    }
  } else {
    equipeCasoNovoPara = null;
    catalogoCasoNovo = null;
    comandoCasoNovo.current?.cancelarCarga();
  }
  // A home é da equipe. A família entra pela própria lista, que já é o recorte dela, e o
  // sinal operacional não é vocabulário que a família tenha combinado.
  const temHome = atual.usuario.perfil !== 'familia' && atual.usuario.perfil !== 'financeiro';

  if (!temHome && homeEditorial) {
    fecharHome();
    mostrarCarteira();
  }
  const areasPermitidas = areasDisponiveis(atual);
  const revisaoDaLeitura = ++revisaoAvisos;
  casca.atualizarNavegacao({
    home: temHome,
    coordenacao: atual.usuario.perfil === 'profissional' && atual.usuario.funcao === 'case_manager',
    ...navegacaoAdministrativa(areasPermitidas),
    familia: atual.usuario.perfil === 'familia',
    financeiro: atual.usuario.perfil === 'financeiro',
    cadastro: podeCadastrar,
    revisaoAcesso: revisao,
    contaAnotacoes: atual.usuario.id,
    sessaoAnotacoes: atual.session_id,
    fotoConta:
      atual.usuario.perfil === 'familia'
        ? undefined
        : {
            identidade: `${atual.usuario.id}:${atual.session_id}`,
            servico: api.servicoFotoPerfil({ escopo: 'propria' }),
          },
    perfil: atual.usuario.funcao
      ? funcoesConta[atual.usuario.funcao]
      : perfis[atual.usuario.perfil],
    avisos: temHome
      ? {
          identidade: [atual.usuario.id, atual.session_id, atual.usuario.perfil].join('|'),
          revisao: revisaoDaLeitura,
          servico: criarServicoAvisosHttp(identidadeAtual),
          aoConcluir: () => {
            if (revisaoDaLeitura !== revisaoAvisos) return;
            revisaoAvisosConcluida = revisaoDaLeitura;
            if (homeEditorial && !homeEditorial.liberarRecortes) desenharHomeEditorial();
          },
        }
      : null,
  });
  if (!retomadaFinanceiraEmVoo) descartarAreaNaoPermitida(areasPermitidas);
  registration.hidden = !podeCadastrar;
  newPatientLink.hidden = !podeCadastrar;
  const familia = atual.usuario.perfil === 'familia';
  patientsView.setAttribute('aria-label', familia ? 'Acompanhamento familiar' : 'Área de casos');
  elemento('list-title').textContent = familia ? 'Quem você acompanha' : 'Lista de casos';
  elemento('list-empty-title').textContent = familia
    ? 'Nenhum acompanhamento por enquanto'
    : 'Nenhum caso nesta lista';
  pagination.setAttribute('aria-label', familia ? 'Páginas da lista' : 'Páginas de casos');
  elemento('scope-description').textContent = familia
    ? 'Veja o que a equipe compartilha sobre quem você acompanha.'
    : atual.capacidades.includes('consultar_carteira_integral')
      ? 'Consulte os casos e mantenha os cadastros atualizados.'
      : 'Casos disponíveis para sua conta.';
}

async function entrar(evento: SubmitEvent): Promise<void> {
  evento.preventDefault();
  if (loginOcupado) return;
  loginOcupado = true;
  loginFields.disabled = true;
  const finalizar = iniciarAcao(loginButton);
  aviso('login-feedback', 'Verificando credenciais e autorização…');
  const email = emailInput.value.trim();
  let senha = passwordInput.value;
  loginForm.reset();
  passwordInput.type = 'password';
  togglePassword.textContent = 'Mostrar senha';
  const versao = revisao;
  try {
    const atual = await api.entrar(email, senha);
    if (versao !== revisao) return;
    aplicarSessao(atual);
    loginView.hidden = true;
    logoutView.hidden = true;
    if (document.hidden) {
      focoAposLoginOculto = true;
      patientsView.hidden = true;
      casca.atualizarNavegacao({ visivel: false });
      revalidacaoStatus.hidden = false;
      return;
    }
    patientsView.hidden = false;
    casca.atualizarNavegacao({ visivel: true });
    document.title = 'FFCMApp | Casos';
    aviso('login-feedback', '');
    await abrirPelaRota();
  } catch (erro) {
    if (versao !== revisao) return;
    api.limpar();
    aviso(
      'login-feedback',
      exigeNovoAcesso(erro)
        ? 'Entrada não autorizada. Confira a conta e sua liberação de acesso.'
        : erro instanceof FalhaApi && erro.status === 429
          ? 'Limite de tentativas atingido. Tente novamente em alguns minutos.'
          : mensagemFalha(erro),
      'error',
    );
    loginFields.disabled = false;
    if (!document.hidden && document.activeElement === document.body) emailInput.focus();
  } finally {
    senha = '';
    loginOcupado = false;
    loginFields.disabled = false;
    finalizar();
  }
}

async function entrarFamiliar(evento: SubmitEvent): Promise<void> {
  evento.preventDefault();
  if (loginOcupado) return;
  loginOcupado = true;
  loginFields.disabled = familiarFields.disabled = true;
  const finalizar = iniciarAcao(familiarBotao);
  aviso('familiar-feedback', 'Verificando credenciais e autorização…');
  const email = familiarEmail.value.trim();
  let senha = familiarSenha.value;
  familiarForm.reset();
  const versao = revisao;
  try {
    const destino = lerDestinoConviteFamiliar();
    const prova = lerProvaDeEntradaFamiliar();
    const metodo = destino?.entrada ?? lerEntradaFamiliarDoConvite();
    let pacienteId = destino?.paciente_id;
    const confirmarCaso = (id: string) => {
      pacienteId = id;
    };
    const atual =
      metodo === 'interno'
        ? await api.entrarInterno(email, senha, prova, confirmarCaso)
        : await api.entrarFamiliar(email, senha, prova, confirmarCaso);
    if (versao !== revisao) return;
    aplicarSessao(atual);
    if (atual.usuario.perfil === 'familia' && pacienteId) {
      trocarRota(hashFicha(pacienteId, 'dados'));
      try {
        sessionStorage.removeItem('convite-familiar-destino');
        sessionStorage.removeItem('convite-familiar-prova');
        sessionStorage.removeItem('convite-familiar-entrada');
        familiarSemConvite.hidden = true;
      } catch {
        // A rota continua sujeita ao vínculo validado pelo servidor.
      }
    }
    loginView.hidden = true;
    logoutView.hidden = true;
    if (document.hidden) {
      focoAposLoginOculto = true;
      patientsView.hidden = true;
      casca.atualizarNavegacao({ visivel: false });
      revalidacaoStatus.hidden = false;
      return;
    }
    patientsView.hidden = false;
    casca.atualizarNavegacao({ visivel: true });
    document.title = 'FFCMApp | Casos';
    aviso('familiar-feedback', '');
    await abrirPelaRota();
  } catch (erro) {
    if (versao !== revisao) return;
    api.limpar();
    aviso(
      'familiar-feedback',
      exigeNovoAcesso(erro)
        ? 'Entrada não autorizada. Confira a conta e sua liberação de acesso.'
        : mensagemFalha(erro),
      'error',
    );
  } finally {
    senha = '';
    loginOcupado = false;
    loginFields.disabled = familiarFields.disabled = false;
    finalizar();
  }
}

function abrirPacienteDaCarteira(
  paciente: PacienteLista,
  secao?: 'pendencias',
  atalhoDoApoio?: HTMLAnchorElement,
): void {
  if (!sessao || patientsView.hidden || listaView.hidden || !pacientesDaPagina.includes(paciente))
    return;
  const atalho = seletorEmUso();
  const destino = atalho ? rotaSeletor(atalho) : rotaAcompanhamento(window.location.hash);
  retornoHome = null;
  retornoCarteira = {
    id: paciente.id,
    posicao: { x: window.scrollX, y: window.scrollY },
    ...(atalhoDoApoio
      ? { origem: 'atencao', topoAtalho: topoDoAtalhoNaPagina(atalhoDoApoio) }
      : secao === 'pendencias'
        ? { origem: secao }
        : {}),
    ...(destino ? { destino } : {}),
  };
  if (atalho) {
    comTransicao(() => irPara(hashFicha(paciente.id, atalhosCaso[atalho].secao)));
    return;
  }
  comTransicao(() =>
    abrirFicha(
      {
        id: paciente.id,
        nome: paciente.nome,
        nome_preferencia: paciente.nome_preferencia,
        ...(paciente.situacao === undefined ? {} : { situacao: paciente.situacao }),
      },
      secao,
      true,
    ),
  );
}

function pacientesFiltrados(): PacienteLista[] {
  if (!buscaTexto.trim()) return pacientesDaPagina;
  return pacientesDaPagina.filter((paciente) =>
    correspondeBuscaPacienteLocal(
      {
        name: paciente.nome,
        ...(paciente.nome_preferencia ? { preferredName: paciente.nome_preferencia } : {}),
      },
      buscaTexto,
    ),
  );
}

function renderizarLista(): void {
  if (usaCarteiraEditorial()) {
    desenharCarteiraEditorial();
    return;
  }
  const itens = pacientesFiltrados();
  casca.atualizarLista(itens);
  listaPacientes.hidden = itens.length === 0;
  elemento('busca').hidden = pacientesDaPagina.length === 0;
  buscaVazia.hidden = !(pacientesDaPagina.length > 0 && itens.length === 0);
}

async function abrirFichaPelaRota(): Promise<void> {
  const fragmento = window.location.hash;
  const rota = lerRotaFicha(fragmento);
  const atualSessao = sessao;
  if (!rota || !atualSessao || ficha) return;
  const home = destinoCasca === 'home' && leituraHome !== null;
  if (home && retornoHome?.hash !== fragmento) retornoHome = null;
  const fila = { pendencia: 'abertas' } as const;
  const daFila =
    home && paginaRetidaDaCarteira({ filtros: fila })?.itens.find((item) => item.id === rota.id);
  const daHome = home && paginaRetidaDaCarteira({})?.itens.find((item) => item.id === rota.id);
  const daLista =
    destinoCasca === 'carteira' &&
    !listaView.hidden &&
    pacientesDaPagina.find((item) => item.id === rota.id);
  const seletor =
    daLista && retornoCarteira?.id === rota.id
      ? atalhoDaRota(retornoCarteira.destino ?? '')
      : undefined;
  const atalho =
    seletor &&
    atalhosCaso[seletor].secao === rota.secao &&
    atalhosDoPerfil(atualSessao.usuario.perfil).includes(seletor)
      ? seletor
      : undefined;
  leituraFicha?.abort();
  const controle = new AbortController();
  leituraFicha = controle;
  const { signal } = controle;
  const versao = revisao;
  const numero = ++consultaFicha;
  const atual = () =>
    versao === revisao &&
    numero === consultaFicha &&
    !signal.aborted &&
    window.location.hash === fragmento &&
    !ficha &&
    sessao !== null;
  try {
    const perfil = atualSessao.usuario.perfil;
    const { lerPorId, emMemoria } = planejarAberturaFicha(
      perfil,
      rota.secao,
      daFila || daHome || daLista,
      consumirAberturaPeloAviso(rota.id),
    );
    // A leitura de edição exige administrar_cadastro no servidor.
    const podeLerEdicao =
      perfil === 'administrador' && atualSessao.capacidades.includes('administrar_cadastro');
    // Tome posse da leitura da Home antes de desmontá-la, quando a lista é a fonte.
    const rotaDoGuia = perfil === 'profissional' && secaoDoCadastroGuiado(rota.secao);
    const primeira =
      emMemoria || podeLerEdicao || rotaDoGuia || lerPorId ? undefined : lerCarteira({}, signal);
    // Só com a lista lida dá para dizer que o caso não está nela (revisão do PR #322).
    let listaLida = false;
    const localizarNaCarteira = async (pedido?: Promise<PaginaDaCarteira>) => {
      const paginaInicial = await (pedido ?? lerCarteira({}, signal)).catch((erro: unknown) => {
        if (perfil === 'profissional' || exigeNovoAcesso(erro) || signal.aborted) throw erro;
        return undefined;
      });
      if (paginaInicial) listaLida = true;
      return paginaInicial?.itens.find((item) => item.id === rota.id);
    };
    fecharHome();
    listaView.hidden = true;
    if (!emMemoria || atalho) {
      casca.atualizarNavegacao({ rota: fragmento, ...(lerPorId && { pessoa: '' }) });
      aviso('workspace-feedback', 'Confirmando acesso à ficha…');
    }
    if (atalho && !lerPorId) await api.confirmarVinculoPaciente(rota.id, signal);
    if (!atual()) return;
    if (podeLerEdicao && (!rota.secao || rota.secao === 'visao')) sondarCadastro();
    const edicaoInicial =
      !emMemoria && podeLerEdicao
        ? await api.consultarPaciente(rota.id, signal).catch((erro: unknown) => {
            if (exigeNovoAcesso(erro) || signal.aborted) throw erro;
            // Com a fatia de edição indisponível, a carteira ainda permite consultar o caso.
            return undefined;
          })
        : undefined;
    if (!atual()) return;
    const guiado = rotaDoGuia
      ? await api.consultarMeusCasos({ paciente_id: rota.id }, signal)
      : undefined;
    if (!atual()) return;
    if (guiado) registrarGestaoDosCasos(atualSessao, guiado.casos, rota.id);
    const meuCaso = guiado?.casos.find(({ paciente_id }) => paciente_id === rota.id);
    const assinaturaDaAbertura = `${atualSessao.usuario.id}:${assinaturaSessao(atualSessao)}`;
    const aberturaDireta = lerPorId
      ? await lerAberturaFichaProfissional(rota.id, signal, {
          ...(rota.secao === 'visao' && telaFichaIndisponivel !== assinaturaDaAbertura
            ? { tela: (id, sinal) => api.consultarTelaFicha(id, sinal) }
            : {}),
          meuCaso: (id, sinal) => api.consultarMeusCasos({ paciente_id: id }, sinal),
        })
      : undefined;
    if (!atual()) return;
    if (aberturaDireta?.telaIndisponivel) telaFichaIndisponivel = assinaturaDaAbertura;
    const paciente =
      emMemoria ||
      edicaoInicial ||
      aberturaDireta?.paciente ||
      (meuCaso && {
        id: meuCaso.paciente_id,
        nome: meuCaso.paciente_nome,
        nome_preferencia: null,
      }) ||
      (!rotaDoGuia && !lerPorId && (await localizarNaCarteira(primeira))) ||
      (perfil === 'familia' ? await api.consultarPacienteFamiliar(rota.id, signal) : null);
    if (!atual()) return;
    if (!paciente) {
      if (lerPorId) throw new FalhaApi('sem_permissao', 403);
      trocarRota('#carteira');
      mostrarCarteira();
      aviso(
        'workspace-feedback',
        rotaDoGuia
          ? ACESSO_NEGADO_SECAO
          : listaLida
            ? 'Este caso não aparece na sua lista de casos. Escolha o caso na lista.'
            : 'Não foi possível reabrir a ficha. Escolha o caso na lista.',
        'error',
      );
      return;
    }
    if (paciente.id !== rota.id) throw new Error('Paciente retornado não corresponde à consulta.');
    abrirFicha(
      { id: paciente.id, nome: paciente.nome, nome_preferencia: paciente.nome_preferencia },
      rota.secao,
      false,
      atalho,
      edicaoInicial && 'acompanhamento' in edicaoInicial ? edicaoInicial : undefined,
      aberturaDireta?.tela,
    );
  } catch (erro) {
    if (!atual()) return;
    const negada = semPermissao(erro);
    const retorno = atalho ? rotaSeletor(atalho) : '#carteira';
    const origem = retornoDoSeletor;
    retornoCarteira = null;
    if (negada) descartarVinculoDaFicha(rota.id);
    else if (acessoPerdido(erro)) return;
    if (atalho) retornoDoSeletor = origem;
    trocarRota(retorno);
    mostrarCarteira(negada);
    if (atalho) focarTituloCasca();
    aviso(
      'workspace-feedback',
      `${mensagemFalha(erro)} Escolha o caso na lista para abrir a ficha.`,
      'error',
    );
  }
}

function recorteAtualCarteira(): RecorteCarteira {
  return { filtros: filtrosCarteira, cursor: cursores[pagina] };
}

function publicarPaginaCarteira(resultado: Awaited<ReturnType<ClienteFFCM['listarCasos']>>): void {
  const foco = document.activeElement;
  const pacienteFocado =
    foco instanceof HTMLElement && raizCasos.contains(foco)
      ? (foco.dataset.pacienteId ??
        foco.dataset.pendenciasPacienteId ??
        foco.dataset.apoioPendencias)
      : undefined;
  pacientesDaPagina = resultado.itens;
  carregandoCarteira = false;
  erroCarteira = undefined;
  proximoCursor = resultado.proximo_cursor;
  renderizarLista();
  // Um atalho pode sumir mesmo quando o caso permanece. Recupere somente o
  // foco perdido no render, sem reativar o ajuste de rolagem do retorno.
  if (
    pacienteFocado &&
    !foco?.isConnected &&
    document.activeElement === document.body &&
    carteiraEditorialVisivel()
  ) {
    cancelarAjusteRetornoCarteira();
    moduloCarteira?.restaurarFocoCarteira(raizCasos, pacienteFocado, undefined, {
      preventScroll: true,
    });
  }
  if (
    sessao?.capacidades.includes('consultar_carteira_integral') &&
    resultado.itens.some(
      ({ responsavel_usuario_id, responsavel_nome }) =>
        responsavel_usuario_id && (modoCarteira === 'basica' || responsavel_nome === undefined),
    )
  )
    solicitarResponsaveisCarteira();
  const familia = sessao?.usuario.perfil === 'familia';
  if (familia && pagina === 0) {
    entradaFamiliar = resolverEntradaFamiliar(resultado);
    casca.atualizarNavegacao({ entradaFamiliar });
  }
  const semAcompanhamento = familia && pagina === 0 && entradaFamiliar === 'sem-vinculo';
  listEmpty.hidden = resultado.itens.length !== 0;
  listEmpty.toggleAttribute('data-sem-acompanhamento', semAcompanhamento);
  elemento('empty-description').textContent = familia
    ? semAcompanhamento
      ? 'Se você esperava ver um acompanhamento, fale com a equipe pelo canal que já usa.'
      : 'Use os botões da lista para escolher outra página.'
    : pagina > 0 && resultado.proximo_cursor
      ? 'Nenhum caso nesta página. Use a página anterior ou a próxima para continuar a consulta.'
      : pagina > 0
        ? 'Nenhum caso nesta página. Volte à página anterior para continuar a consulta.'
        : resultado.proximo_cursor
          ? 'Nenhum caso nesta página. Avance para continuar a consulta.'
          : !registration.hidden
            ? 'Para cadastrar o primeiro caso, preencha os campos obrigatórios.'
            : 'Nenhum caso disponível para você nesta consulta.';
  const quantidade = resultado.itens.length;
  const rotulo = familia
    ? quantidade === 1
      ? 'pessoa'
      : 'pessoas'
    : quantidade === 1
      ? 'paciente'
      : 'pacientes';
  aviso('list-status', semAcompanhamento ? '' : `${quantidade} ${rotulo} nesta página.`);
  elemento('page-number').textContent = `Página ${pagina + 1}`;
  const semAnterior = pagina === 0;
  const semProximo = proximoCursor === null;
  const ocultarPaginacao = semAnterior && semProximo;
  if (ocultarPaginacao && pagination.contains(document.activeElement)) {
    reloadButton.focus();
  } else if (document.activeElement === nextButton && semProximo && !semAnterior) {
    previousButton.disabled = false;
    previousButton.focus();
  } else if (document.activeElement === previousButton && semAnterior && !semProximo) {
    nextButton.disabled = false;
    nextButton.focus();
  }
  previousButton.disabled = semAnterior;
  nextButton.disabled = semProximo;
  pagination.hidden = ocultarPaginacao;
  restaurarFocoAposCarregarCarteira();
}

function restaurarFocoAposCarregarCarteira(): void {
  if (usaCarteiraEditorial() && (!moduloCarteira || carregandoCarteira)) return;
  const restaurar = focoAposCarregarCarteira;
  focoAposCarregarCarteira = null;
  if (restaurar && restaurar.foco === document.activeElement)
    focarLinhaDaCarteira(restaurar.retorno);
}

async function carregarPacientes(): Promise<boolean> {
  if (!sessao || listaView.hidden || patientsView.hidden) return false;
  cancelarLeituraDaLista();
  const controle = new AbortController();
  leituraLista = controle;
  if (sessao.usuario.perfil === 'familia' && entradaFamiliar === null && pagina === 0) {
    leituraEntradaFamiliar = controle;
    marcarEntradaFamiliar();
  }
  const versao = revisao;
  const numeroConsulta = consulta;
  const atual = () => versao === revisao && numeroConsulta === consulta && !controle.signal.aborted;
  const recorte = recorteAtualCarteira();
  const rica = modoCarteira === 'rica' && listaRicaEmUso();
  const entrada: ConsultaListaCasos = {
    ...(recorte.filtros ? { filtros: recorte.filtros } : {}),
    ...(recorte.cursor ? { cursor: recorte.cursor } : {}),
    ...(buscaAplicada ? { busca: buscaAplicada } : {}),
  };
  const recurso = rica
    ? recursoListaCasos(entrada)
    : recursoCarteira(recorte.filtros, recorte.cursor);
  const lerRetida = () => lidoGuardado<PaginaDaCarteira>(recurso, RETENCAO_LEITURA_MS);
  const retida = lerRetida();
  atualizandoCarteira = Boolean(retida);
  listLoading.hidden = Boolean(retida);
  reloadButton.setAttribute('aria-disabled', 'true');
  previousButton.setAttribute('aria-disabled', 'true');
  nextButton.setAttribute('aria-disabled', 'true');
  listaPacientes.setAttribute('aria-busy', 'true');
  try {
    const pedido = rica
      ? lerGuardado(
          recurso,
          (sinal) => lerPaginaRica(entrada, sinal),
          RETENCAO_LEITURA_MS,
          controle.signal,
          true,
        )
      : lerCarteira(recorte, controle.signal);
    if (retida) publicarPaginaCarteira(retida);
    else {
      carregandoCarteira = true;
      erroCarteira = undefined;
      pacientesDaPagina = [];
      proximoCursor = null;
      renderizarLista();
      listEmpty.hidden = true;
      aviso(
        'list-status',
        sessao.usuario.perfil === 'familia' ? 'Carregando a lista…' : 'Consultando casos…',
      );
    }
    const resultado = await pedido;
    if (!atual()) return false;
    atualizandoCarteira = false;
    if (rica) iniciarDistribuicaoEtapas(false);
    publicarPaginaCarteira(resultado);
    if (!resumoCarteira) atualizarResumoCarteira();
    if (
      sessao?.usuario.perfil === 'familia' &&
      lerRota().tipo === 'home' &&
      typeof entradaFamiliar === 'object' &&
      entradaFamiliar
    ) {
      const unica = resultado.itens[0];
      if (unica?.id === entradaFamiliar.id) abrirFicha(unica, 'dados', false);
    }
    return true;
  } catch (erro) {
    if (!atual()) return false;
    if (rica && erro instanceof FalhaApi && erro.status === 404 && !exigeNovoAcesso(erro)) {
      const foco = document.activeElement;
      const focoNaCarteira = raizCasos.contains(foco);
      listaRicaIndisponivel = true;
      const identidade = api.identidadeAtual();
      if (identidade) modConsultas?.descartarGrupoDeLeituras(identidade, 'carteira', 'rica');
      mudarModoCarteira('basica');
      contextosCarteira.rica = undefined;
      reiniciarPaginacaoCarteira();
      const recorte = rotaAcompanhamento(window.location.hash);
      if (recorte) filtrosCarteira = filtroAcompanhamento(recorte);
      const basica = carregarPacientes();
      // Recupere o foco no primeiro quadro do modo básico. A resposta do GET
      // pode chegar depois de a pessoa mudar o foco ou sair da Carteira.
      if (
        focoNaCarteira &&
        !foco?.isConnected &&
        document.activeElement === document.body &&
        carteiraEditorialVisivel()
      ) {
        if (foco?.id === 'busca-carteira')
          raizCasos
            .querySelector<HTMLInputElement>('#busca-carteira')
            ?.focus({ preventScroll: true });
        if (document.activeElement === document.body) focarTituloCasca();
      }
      return basica;
    }
    focoAposCarregarCarteira = null;
    carregandoCarteira = false;
    atualizandoCarteira = false;
    const mensagem = mensagemFalha(erro);
    if (semPermissao(erro)) {
      invalidarLeiturasCarteira();
      limparContextoCarteira(mensagem);
      aviso('list-status', mensagem, 'error');
      return false;
    }
    if (!acessoPerdido(erro)) {
      // A busca, o cursor e as linhas permanecem no recorte confirmado durante
      // a falha local. Uma página sem confirmação continua sem declarar vazio.
      const paginaConfirmada = Boolean(retida && resultadoIncerto(erro) && lerRetida());
      erroCarteira = { mensagem, paginaConfirmada };
      if (paginaConfirmada) {
        renderizarLista();
        if (listEmpty.hasAttribute('data-sem-acompanhamento')) {
          listEmpty.hidden = true;
          listEmpty.removeAttribute('data-sem-acompanhamento');
        }
        aviso('list-status', `${mensagem} Use “Atualizar lista” para tentar novamente.`, 'error');
        return false;
      }
      pacientesDaPagina = [];
      proximoCursor = null;
      listEmpty.hidden = true;
      if (pagina > 0 && erro instanceof FalhaApi && erro.status === 422) {
        if (pagination.contains(document.activeElement)) {
          reloadButton.focus();
        }
        pagination.hidden = true;
        cursores = [undefined];
        pagina = 0;
        proximoCursor = null;
        desenharCarteiraEditorial();
        aviso(
          'list-status',
          'Esta página não está mais disponível. Use “Atualizar lista” para voltar à primeira página.',
          'error',
        );
        return false;
      }
      if (pagina > 0) {
        previousButton.disabled = false;
        if (document.activeElement === nextButton) previousButton.focus();
        nextButton.disabled = true;
        elemento('page-number').textContent = `Página ${pagina + 1}`;
        pagination.hidden = false;
      } else {
        if (pagination.contains(document.activeElement)) {
          reloadButton.focus();
        }
        pagination.hidden = true;
      }
      renderizarLista();
      aviso('list-status', `${mensagem} Use “Atualizar lista” para tentar novamente.`, 'error');
    }
    return false;
  } finally {
    if (leituraEntradaFamiliar === controle) {
      leituraEntradaFamiliar = null;
      marcarEntradaFamiliar();
    }
    if (atual()) {
      // Os caminhos de sucesso e erro já publicaram o estado editorial.
      listLoading.hidden = true;
      reloadButton.removeAttribute('aria-disabled');
      previousButton.removeAttribute('aria-disabled');
      nextButton.removeAttribute('aria-disabled');
      listaPacientes.removeAttribute('aria-busy');
    }
  }
}

async function enviarConviteDoCadastro(pacienteId: string, email: string, mensagem: string) {
  const versao = revisao;
  const revisaoDoDialogo = revisaoDosDialogos;
  const canal = canalConviteNoCadastro;
  const convite = criarServicoConviteFamiliaHttp(identidadeAtual);
  const avisar = (texto: string, tom: 'success' | 'error') => {
    if (versao !== revisao) return;
    const dialogo = elemento<HTMLDialogElement>('cadastro-dialogo');
    aviso(dialogo.open ? 'create-feedback' : 'workspace-feedback', `${mensagem} ${texto}`, tom);
  };
  try {
    const resultado = await convite.autorizar(criarPedidoConviteFamiliar(email, pacienteId, canal));
    if (canal === 'link') {
      avisar(
        mensagemLinkConvite(resultado.envio),
        resultado.envio === 'enviado' ? 'success' : 'error',
      );
      if (resultado.link && versao === revisao)
        void mostrarLinkConvite(resultado.link, revisaoDoDialogo);
      return;
    }
    avisar(
      mensagemEnvioConvite(resultado.envio),
      resultado.envio === 'enviado' ? 'success' : 'error',
    );
  } catch (erro) {
    if (versao !== revisao || acessoPerdido(erro)) return;
    avisar(mensagemFalhaConvite(erro, canal), 'error');
  }
}

/** Mostra uma vez o link recém-criado no Novo caso. Ao fechar, a raiz sai e o link some. */
async function mostrarLinkConvite(
  link: { url: string; expira_em: string },
  revisaoDoDialogo: number,
): Promise<void> {
  const { DialogoLinkConvite } = await import('./link-convite-familia.js');
  if (!podeAbrirDialogo(revisaoDoDialogo)) return;
  fecharConviteAberto?.();
  const destino = document.body.appendChild(document.createElement('div'));
  const raiz = createRoot(destino);
  fecharConviteAberto = () => {
    fecharConviteAberto = undefined;
    raiz.unmount();
    destino.remove();
  };
  raiz.render(createElement(DialogoLinkConvite, { link, aoFechar: fecharConviteAberto }));
}

async function cadastrar(evento: SubmitEvent): Promise<void> {
  evento.preventDefault();
  if (cadastroOcupado || !sessao || registration.hidden || !cadastroLiberado || !ciclo) return;
  const casoNovo = comandoCasoNovo.current;
  if (!casoNovo) {
    aviso(
      'create-feedback',
      'O formulário está indisponível. Tente abrir a área de novo.',
      'error',
    );
    return;
  }
  const {
    nascimento: birthInput,
    situacao: situacaoInput,
    responsavel: responsavelInput,
  } = casoNovo.campos;
  if (!cadastroPendente) {
    const cadastro = lerFormularioCadastro();
    if (!cadastro.success) {
      const campos: {
        chave: string;
        input: HTMLInputElement | HTMLSelectElement;
        erro: string;
        mensagem: string;
      }[] = [
        {
          chave: 'nome',
          input: nameInput,
          erro: 'name-error',
          mensagem: 'Informe o nome com até 200 caracteres.',
        },
        {
          chave: 'nome_preferencia',
          input: preferredInput,
          erro: 'preferred-error',
          mensagem: 'Informe o nome de preferência com até 200 caracteres.',
        },
        {
          chave: 'data_nascimento',
          input: birthInput,
          erro: 'birth-error',
          mensagem: 'Informe uma data de nascimento válida, que não seja futura.',
        },
        {
          chave: 'situacao',
          input: situacaoInput,
          erro: 'status-error',
          mensagem: 'Escolha a situação do caso.',
        },
        {
          chave: 'responsavel_id',
          input: responsavelInput,
          erro: 'manager-error',
          mensagem: 'Escolha quem acompanha o caso.',
        },
      ];
      const prazoInvalido = cadastro.error.issues.some(
        (item) => item.path[0] === 'cadastro_guiado',
      );
      marcarInvalidezCadastro(prazoDoGuia, prazoInvalido);
      elemento('cadastro-guia-prazo-erro').textContent = prazoInvalido
        ? 'Informe uma data válida para completar o cadastro.'
        : '';
      let primeiro: HTMLElement | undefined;
      for (const campo of campos) {
        const invalido = cadastro.error.issues.some((item) => item.path[0] === campo.chave);
        marcarInvalidezCadastro(campo.input, invalido);
        if (invalido) {
          elemento(campo.erro).textContent = campo.mensagem;
          primeiro ??= campo.input;
        } else {
          elemento(campo.erro).textContent = '';
        }
      }
      const contato = casoNovo.marcarContatos(
        cadastro.error.issues.some((item) => item.path[0] === 'contatos'),
      );
      primeiro ??= contato;
      if (prazoInvalido) primeiro ??= prazoDoGuia;
      primeiro?.focus();
      aviso('create-feedback', 'Confira os campos informados antes de cadastrar.', 'error');
      return;
    }
    casoNovo.marcarContatos(false);
    if (!casoNovo.equipeDisponivel()) {
      aviso(
        'create-feedback',
        'A equipe ainda não está disponível para indicar o responsável. O cadastro não foi enviado.',
        'error',
      );
      return;
    }
    const vaiConvidar = !conviteNoCadastro.hidden && autorizarConviteNoCadastro.checked;
    if (vaiConvidar && !emailConviteNoCadastro.validity.valid) {
      emailConviteNoCadastro.setAttribute('aria-invalid', 'true');
      erroConviteNoCadastro.textContent = 'Informe um e-mail válido para enviar o convite.';
      emailConviteNoCadastro.focus();
      return;
    }
    cadastroPendente = {
      entrada: cadastro.data,
      chave: crypto.randomUUID(),
      ...(vaiConvidar ? { emailDoConvite: emailConviteNoCadastro.value } : {}),
    };
  }
  const pedido = cadastroPendente;
  const versao = revisao;
  cadastroOcupado = true;
  createFields.disabled = true;
  createButton.disabled = true;
  const finalizar = iniciarAcao(createButton);
  aviso('create-feedback', 'Aguardando confirmação do cadastro…');
  aviso('workspace-feedback', '');
  try {
    cadastroLiberado = false;
    usuariosCadastroSemConfirmacao.add(sessao.usuario.id);
    const atual = ciclo;
    conviteDaReserva = null;
    const criado = await atual.criar(pedido.entrada, (reservaId) => {
      if (pedido.emailDoConvite && ciclo === atual)
        conviteDaReserva = { ciclo: atual, reservaId, email: pedido.emailDoConvite };
    });
    if (versao !== revisao) return;
    conviteDaReserva = null;
    if (sessao) usuariosCadastroSemConfirmacao.delete(sessao.usuario.id);
    cadastroPendente = null;
    reiniciarFormularioCadastro();
    cursores = [undefined];
    pagina = 0;
    invalidarLeiturasCarteira();
    atualizarResumoCarteira();
    aviso('create-feedback', 'Caso cadastrado.', 'success');
    // Caderno v2, ADM-05: o diálogo ficava aberto e vazio depois de cadastrar. Fecha e o
    // aviso de sucesso fica na lista; o foco volta a quem abriu o diálogo.
    const dialogoCadastro = elemento<HTMLDialogElement>('cadastro-dialogo');
    if (dialogoCadastro.open) {
      dialogoCadastro.close();
      // O sucesso fica na lista; o diálogo reabre limpo (revisão do #327).
      aviso('create-feedback', '');
    }
    const informarCadastro = (mensagem: string) => {
      aviso('workspace-feedback', mensagem, 'success');
      if (pedido.emailDoConvite)
        void enviarConviteDoCadastro(criado.id, pedido.emailDoConvite, mensagem);
    };
    void consultarCadastro();
    if (pedido.entrada.cadastro_guiado) {
      abrirFicha({ ...criado, situacao: pedido.entrada.situacao }, 'visao', true);
      informarCadastro('Caso cadastrado. O acesso foi concedido e a tarefa foi enviada ao CM.');
      return;
    }
    const atualizou = await carregarPacientes();
    if (versao !== revisao) return;
    informarCadastro(
      atualizou
        ? 'Caso cadastrado. Lista atualizada.'
        : 'Caso cadastrado. A lista ainda precisa ser atualizada.',
    );
  } catch (erro) {
    if (versao !== revisao || acessoPerdido(erro)) return;
    cadastroPendente = null;
    cadastroCaiuPorRede = semRespostaDaRede(erro);
    void consultarCadastro();
    let mensagem = 'Cadastro sem confirmação. Consulte a situação antes de tentar novamente.';
    if (pedido.entrada.cadastro_guiado && erro instanceof FalhaApi) {
      if (erro.codigo === 'responsavel_invalido')
        mensagem = 'Escolha uma conta ativa da função Case Manager para encaminhar o cadastro.';
      if (erro.codigo === 'repasse_cadastro_indisponivel') mensagem = mensagemFalha(erro);
    }
    aviso('create-feedback', mensagem, 'error');
  } finally {
    finalizar();
    if (versao === revisao) {
      cadastroOcupado = false;
      createFields.disabled = !cadastroLiberado;
      createButton.disabled = !cadastroLiberado;
      if (revalidacaoPendente) {
        revalidacaoPendente = false;
        void revalidarAcesso();
      }
    }
  }
}

async function sair(): Promise<void> {
  const pendencia = pendenciaFicha();
  if (logoutOcupado) return;
  if (pendencia && !(await confirmarSaidaDaSecao(pendencia.mensagem))) return;
  if (logoutOcupado) return;
  retomadaFinanceiraEmVoo?.abort();
  fecharDialogosProtegidos();
  trocarRota('#home');
  logoutOcupado = true;
  ciclo = null;
  conviteDaReserva = null;
  reciboCadastroExibido = null;
  cadastroCaiuPorRede = false;
  cadastroLiberado = false;
  recuperarCadastro.hidden = true;
  saidaComCadastroIncerto ||= Boolean(
    (sessao && usuariosCadastroSemConfirmacao.has(sessao.usuario.id)) ||
      cadastroPendente ||
      cadastroEmRevalidacao,
  );
  if (sessao && saidaComCadastroIncerto) usuariosComCadastroIncerto.add(sessao.usuario.id);
  const alertaCadastro = saidaComCadastroIncerto
    ? ' Um cadastro pode estar sem confirmação; não o recrie antes de consultar sua situação no aplicativo ou por canal autorizado.'
    : '';
  cadastroEmRevalidacao = null;
  audienciaFinanceira.esquecer();
  esquecerRetomada();
  encerrarTour();
  encerrarConviteAvisos();
  pessoaParaVincular = undefined;
  sessao = null;
  esquecerAberturaPeloAviso();
  cancelarTransicao();
  esquecerContagens();
  revisao += 1;
  apagarPacientes();
  encerrarEsperaDeAcesso();
  patientsView.hidden = true;
  loginView.hidden = true;
  casca.atualizarNavegacao({ visivel: false });
  logoutView.hidden = false;
  logoutView.dataset.encerrando = '';
  revalidacaoStatus.hidden = true;
  acoesRevalidacao.hidden = true;
  document.title = 'FFCMApp | Encerrar acesso';
  retryLogout.hidden = true;
  elemento('logout-title').focus();
  aviso('logout-feedback', 'Encerrando sessão no serviço…');
  try {
    // A assinatura física é compartilhada. A sessão encerrada deixa de receber no servidor.
    const resultado = await api.sair();
    // Só depois do encerramento confirmado: `api.sair()` e a nova tentativa dependem das marcas
    // de sessão. Sem `await` de propósito — a parte síncrona (armazenamentos) já terminou aqui, e
    // os caches não podem atrasar a tela de saída.
    void limparAparelho();
    mostrarAcesso(
      (resultado.pendencia_externa
        ? 'Sessão local encerrada. O encerramento no serviço externo permanece pendente.'
        : 'Sessão encerrada.') + alertaCadastro,
      resultado.pendencia_externa || saidaComCadastroIncerto ? 'error' : 'success',
    );
    saidaComCadastroIncerto = false;
  } catch (erro) {
    aviso(
      'logout-feedback',
      `Dados removidos desta tela. Não foi possível confirmar o encerramento no servidor. Tente novamente.${alertaCadastro}`,
      'error',
    );
    retryLogout.hidden = false;
    retryLogout.focus();
  } finally {
    delete logoutView.dataset.encerrando;
    logoutOcupado = false;
  }
}

function aguardarRevalidacao(mensagem: string, podeVoltar = true): void {
  encerrarEsperaDeAcesso('retomada', true);
  revalidacaoStatus.hidden = false;
  aviso('revalidacao-status', mensagem, 'error');
  voltarDaRevalidacao.hidden = !podeVoltar;
  acoesRevalidacao.hidden = false;
  tentarRevalidacao.focus();
}

async function confirmarAudienciaDaSecao(
  secao: string,
  id: string,
  sinal: AbortSignal,
): Promise<boolean> {
  if (secaoDoCadastroGuiado(secao)) {
    const atual = sessao;
    const { casos } = await api.consultarMeusCasos({ paciente_id: id }, sinal);
    if (
      atual?.usuario.funcao !== 'case_manager' ||
      !casos.some(({ paciente_id, papel }) => paciente_id === id && papel === 'titular')
    ) {
      if (
        atual &&
        sessao?.session_id === atual.session_id &&
        sessao.usuario.id === atual.usuario.id
      )
        registrarGestaoDosCasos(atual, casos, id);
      throw new FalhaApi('sem_permissao', 403);
    }
    return true;
  }
  // O vínculo confirma a ficha. A seção já montada conserva sua própria autorização.
  switch (secao) {
    case 'visao':
      if (!visaoSuspensa) return false;
      if (etapaAberta?.id !== id) throw new FalhaApi('servico_indisponivel');
      await etapaAberta.revalidar(sinal);
      return true;
    case 'falar-com-equipe':
      try {
        await api.consultarPortalFamilia(id, sinal);
      } catch (erro) {
        if (erro instanceof FalhaApi && erro.status === 404)
          throw new FalhaApi('sem_permissao', 403);
        throw erro;
      }
      if (diarioAberto?.id !== id) return false;
      await diarioAberto.revalidar(sinal);
      return true;
    case 'diario':
      if (diarioAberto?.id !== id) return false;
      await diarioAberto.revalidar(sinal);
      return true;
    case 'saude':
      await criarServicoSaudeHttp(identidadeAtual).consultar(id);
      return true;
    case 'crise':
      await criarServicoPlanoCriseHttp(identidadeAtual).consultar(id);
      return true;
    case 'cadastro':
      await api.consultarPaciente(id, sinal);
      return true;
    case 'anamnese':
      await api.consultarAnamnese(id, sinal);
      return true;
    case 'documentos':
      await criarServicoDocumentosHttp(identidadeAtual).consultar(id, sinal);
      return true;
    case 'linha-tempo':
      if (
        (await criarServicoLinhaTempoHttp(identidadeAtual).consultar(id, undefined, sinal))
          .paciente_id !== id
      )
        throw new FalhaApi('servico_indisponivel');
      return true;
    case 'pendencias':
      if ((await api.consultarPendenciasDoCaso(id, sinal)).paciente_id !== id)
        throw new FalhaApi('servico_indisponivel');
      return true;
    case 'plano':
      await (planoAberto?.servico ?? criarServicoPlanoHttp(identidadeAtual)).consultarObjetivos(
        id,
        undefined,
        sinal,
      );
      return true;
    case 'tarefas': {
      const { criarServicoTarefasHttp } = await import('./servico-tarefas-http.js');
      sinal.throwIfAborted();
      await criarServicoTarefasHttp(identidadeAtual).consultarTarefas(id, sinal);
      return true;
    }
    case 'meu-turno': {
      if (turnoAberto?.pacienteId !== id) throw new FalhaApi('servico_indisponivel');
      await turnoAberto.revalidar(sinal);
      return true;
    }
    default:
      return false;
  }
}

function destinoFinanceiro(atual: Sessao): boolean {
  if (contaRedirecionaAoFinanceiro(atual.usuario.perfil)) return true;
  const rota = lerRota();
  return (
    rota.tipo === 'administracao' &&
    (rota.area === 'financeiro' ||
      escolherAreaAdministrativa(rota.area, areasDisponiveis(atual))?.id === 'financeiro')
  );
}

async function confirmarRetomadaFinanceira(versao: number, controle: AbortController) {
  const { signal } = controle;
  let terminar!: () => void;
  const abandono = new Promise<false>((resolver) => {
    terminar = () => resolver(false);
    signal.addEventListener('abort', terminar, { once: true });
  });
  try {
    const permitida = await Promise.race([sondagemFinanceira, abandono]);
    if (signal.aborted || versao !== revisao || document.hidden) return false;
    if (!permitida) {
      fecharAdministracao();
      trocarRota(sessao?.usuario.perfil === 'financeiro' ? '#regras' : '#carteira');
    } else if (painelFinanceiroRevalidar) {
      await Promise.race([painelFinanceiroRevalidar(signal), abandono]);
      if (signal.aborted || versao !== revisao || document.hidden) return false;
    }
    atualizarAudienciaFinanceira();
    return true;
  } catch (erro) {
    if (signal.aborted || versao !== revisao || document.hidden) return false;
    if (exigeNovoAcesso(erro) && !semPermissao(erro)) acessoPerdido(erro);
    else if (semPermissao(erro)) {
      fecharAdministracao();
      trocarRota(sessao?.usuario.perfil === 'financeiro' ? '#regras' : '#carteira');
      atualizarAudienciaFinanceira();
      return true;
    } else aguardarRevalidacao('Não foi possível confirmar o acesso ao Financeiro.', false);
    return false;
  } finally {
    signal.removeEventListener('abort', terminar);
    if (retomadaFinanceiraEmVoo === controle) retomadaFinanceiraEmVoo = undefined;
  }
}

async function revalidarAcesso(): Promise<void> {
  fecharGavetaLateral();
  if (document.hidden || !sessao) return;
  patientsView.hidden = true;
  fecharDialogosProtegidos();
  iniciarEsperaDeAcesso('retomada');
  casca.atualizarNavegacao({ visivel: false });
  if (verificandoSessao || cadastroOcupado) {
    revalidacaoPendente = true;
    return;
  }
  verificandoSessao = true;
  recortesCarteiraConfirmados = new Set();
  telaListaCompartilhada = null;
  fecharHome(true);
  interromperLeiturasCarteira();
  const identidade = api.identidadeAtual();
  if (identidade && modConsultas)
    void modConsultas.clienteConsultas.cancelQueries({
      queryKey: modConsultas.chaveDaSessao(identidade, 'carteira'),
    });
  acoesRevalidacao.hidden = true;
  let versao = revisao;
  try {
    let atual: Sessao;
    try {
      atual = await api.consultarSessao();
    } catch (erro) {
      if (versao !== revisao || (document.hidden && !exigeNovoAcesso(erro))) return;
      const { tipo } = lerRota();
      const emCarteira =
        tipo === 'carteira' || (tipo === 'home' && sessao.usuario.perfil === 'familia');
      if (
        !exigeNovoAcesso(erro) &&
        (ficha || contatoRapido || (emCarteira && resultadoIncerto(erro)))
      ) {
        aguardarRevalidacao('Não foi possível confirmar a sessão.', false);
        return;
      }
      throw erro;
    }
    if (versao !== revisao || document.hidden) return;
    const conferirFinanceiro = destinoFinanceiro(atual);
    const controleFinanceiro = conferirFinanceiro ? new AbortController() : undefined;
    retomadaFinanceiraEmVoo = controleFinanceiro;
    aplicarSessao(atual, conferirFinanceiro);
    recortesCarteiraConfirmados ??= new Set();
    versao = revisao;
    if (controleFinanceiro && !(await confirmarRetomadaFinanceira(versao, controleFinanceiro)))
      return;
    if (contatoRapido && !(await confirmarRetomadaDoContato(versao))) return;
    const fichaRevalidada = ficha;
    const pacienteRevalidado = fichaPaciente;
    let secaoNegada = false;
    if (fichaRevalidada && pacienteRevalidado) {
      const id = pacienteRevalidado.id;
      const secao = fichaRevalidada.secaoAtual();
      const controle = new AbortController();
      leituraFicha = controle;
      const vigente = () =>
        versao === revisao &&
        ficha === fichaRevalidada &&
        fichaRevalidada.secaoAtual() === secao &&
        !controle.signal.aborted &&
        !document.hidden;
      const { signal } = controle;
      if (secao === 'visao') {
        // Sem prévias dos blocos: cada fonte libera o conteúdo com sua própria consulta.
        visaoSemPrevia = true;
        telaDaFicha?.cliente.encerrar();
        telaDaFicha = null;
      }
      const familiar = atual.usuario.perfil === 'familia';
      if (familiar) {
        const identidade = api.identidadeAtual();
        if (identidade)
          modConsultas?.descartarGrupoDeLeituras(identidade, ...chavePortalFamiliar(id, atual));
      }
      // Após confirmar a sessão, sobreponha somente leituras independentes e sem efeitos.
      // A tela continua bloqueada até confirmar tanto o vínculo quanto a seção.
      const vinculoEmCurso = familiar ? undefined : api.confirmarVinculoPaciente(id, signal);
      const consultaDaSecao =
        !familiar &&
        !fichaRevalidada.secaoVazia() &&
        !secaoDoCadastroGuiado(secao) &&
        [
          'anamnese',
          'cadastro',
          'documentos',
          'linha-tempo',
          'pendencias',
          'plano',
          'tarefas',
        ].includes(secao)
          ? confirmarAudienciaDaSecao(secao, id, signal)
          : undefined;
      // A seção pode responder antes do vínculo. A recusa será tratada após o vínculo.
      void consultaDaSecao?.catch(() => undefined);
      try {
        if (familiar) {
          if ((await api.consultarPacienteFamiliar(id, signal)).id !== id)
            throw new FalhaApi('servico_indisponivel');
        } else {
          await vinculoEmCurso;
        }
      } catch (erro) {
        if (!vigente()) return;
        if (consultaDaSecao) controle.abort();
        const negado =
          semPermissao(erro) &&
          (!familiar || (erro instanceof FalhaApi && erro.codigo === 'sem_permissao'));
        if (negado) {
          descartarVinculoDaFicha(id);
          trocarRota('#carteira');
          aviso(
            'workspace-feedback',
            'Não foi possível confirmar acesso à ficha. Confira a lista.',
            'error',
          );
        } else {
          if (exigeNovoAcesso(erro) && !semPermissao(erro)) acessoPerdido(erro);
          else aguardarRevalidacao('Não foi possível confirmar o acesso ao caso.');
          return;
        }
      }

      // Se já foi desmontada (por exemplo, Visão ao ocultar a aba), a seção
      // consultará suas fontes ao montar. Uma recusa da seção preserva a ficha.
      if (ficha === fichaRevalidada) {
        if (!vigente()) return;
        if (!fichaRevalidada.secaoVazia()) {
          // Abandonar o ciclo libera o próximo retorno mesmo se a resposta antiga chegar tarde.
          let aoAbortar!: () => void;
          const abandono = new Promise<void>((resolver) => {
            aoAbortar = () => resolver();
            signal.addEventListener('abort', aoAbortar, { once: true });
          });
          try {
            const confirmada = await Promise.race([
              consultaDaSecao ?? confirmarAudienciaDaSecao(secao, id, signal),
              abandono,
            ]);
            if (!vigente()) return;
            if (!confirmada) {
              // A seção sem prova de retenção volta em branco e consulta suas próprias fontes.
              // Um rascunho fica bloqueado enquanto a audiência não puder ser confirmada.
              if (fichaRevalidada.pendencia()) throw new FalhaApi('servico_indisponivel');
              fichaRevalidada.limparSecao();
            }
          } catch (erro) {
            if (!vigente()) return;
            if (semPermissao(erro)) {
              if (secaoDoCadastroGuiado(secao)) {
                fichaRevalidada.limparSecao();
                for (const negada of navegacaoDoCaso?.secoes.filter(secaoDoCadastroGuiado) ?? [])
                  negarSecaoDaFicha(negada);
                anunciarSecaoNegada(secao, 'visao');
                trocarRota(hashFicha(id, 'visao'));
              } else acessoPerdido(erro);
              secaoNegada = true;
            } else if (acessoPerdido(erro)) return;
            else {
              aguardarRevalidacao(
                secao === 'plano'
                  ? 'Não foi possível confirmar o acesso ao plano.'
                  : 'Não foi possível confirmar o acesso à seção.',
              );
              return;
            }
          } finally {
            signal.removeEventListener('abort', aoAbortar);
          }
          if (!vigente()) return;
        }
      }
    }
    if (versao !== revisao) return;
    if (sessao && !document.hidden && destinoFinanceiro(sessao) && !conferirFinanceiro) {
      revalidacaoPendente = true;
      return;
    }
    if (sessao && !document.hidden && !revalidacaoPendente) {
      acoesRevalidacao.hidden = true;
      suspenderLeituraDaVisao(false);
      const rota = lerRota();
      if (sessao.usuario.perfil === 'familia' && (rota.tipo === 'home' || rota.tipo === 'carteira'))
        entradaFamiliar = null;
      patientsView.hidden = false;
      casca.atualizarNavegacao({ visivel: true, caso: navegacaoDoCaso, entradaFamiliar });
      if (rota.tipo === 'carteira' || (rota.tipo === 'home' && sessao.usuario.perfil === 'familia'))
        mostrarCarteira(true);
      else navegarPelaRota();
      // A área recusada já foi limpa. Reexiba a ficha e o aviso sem reabrir a área.
      if (ficha && ficha === fichaRevalidada && !secaoNegada) {
        ficha.remontarSecao();
      }
      if (contatoRapido?.aviso) contatoRapido.concluir(contatoRapido.aviso);
      encerrarEsperaDeAcesso('retomada');
      const focoAnterior = focoDaFichaOculta;
      focoDaFichaOculta = null;
      if (focoAposLoginOculto) {
        focoAposLoginOculto = false;
        document.title = 'FFCMApp | Casos';
        if (ficha) ficha.focarTitulo();
        else focarTituloCasca();
      } else if (focoAnterior && ficha) {
        // Uma seção remontada pode ter descartado o controle original.
        if (fichaView.contains(focoAnterior)) focoAnterior.focus({ preventScroll: true });
        if (document.activeElement !== focoAnterior) ficha.focarTitulo();
      }
    }
  } catch (erro) {
    if (versao !== revisao) return;
    const alertaCadastro =
      cadastroPendente || (sessao && usuariosComCadastroIncerto.has(sessao.usuario.id))
        ? ' Um cadastro ficou sem confirmação. Antes de repetir, confirme com a administração se já foi salvo.'
        : '';
    if (!exigeNovoAcesso(erro) && cadastroPendente && sessao) {
      cadastroEmRevalidacao = { usuarioId: sessao.usuario.id, pedido: cadastroPendente };
    }
    // Uma revalidação inconclusiva também não conserva a carteira exposta.
    mostrarAcesso(
      (exigeNovoAcesso(erro)
        ? mensagemDeNovoAcesso(erro)
        : 'Não foi possível revalidar seu acesso. Entre novamente quando o serviço estiver disponível.') +
        alertaCadastro,
      'error',
    );
  } finally {
    verificandoSessao = false;
    if (revalidacaoPendente) {
      revalidacaoPendente = false;
      void revalidarAcesso();
    }
  }
}

tentarRevalidacao.addEventListener('click', () => void revalidarAcesso());
voltarDaRevalidacao.addEventListener('click', async () => {
  const atual = ficha;
  if (!atual || voltarDaRevalidacao.hidden || acoesRevalidacao.hidden) return;
  if (
    !(await sairDaFichaPermitido(true)) ||
    ficha !== atual ||
    voltarDaRevalidacao.hidden ||
    acoesRevalidacao.hidden
  )
    return;
  acoesRevalidacao.hidden = true;
  descartarGuardadoDaCarteira();
  patientsView.hidden = false;
  casca.atualizarNavegacao({ visivel: true, caso: null, entradaFamiliar });
  voltarParaLista();
  encerrarEsperaDeAcesso();
});

loginForm.addEventListener('submit', entrar);
familiarForm.addEventListener('submit', entrarFamiliar);
togglePassword.addEventListener('click', () => {
  const mostrar = passwordInput.type === 'password';
  passwordInput.type = mostrar ? 'text' : 'password';
  togglePassword.textContent = mostrar ? 'Ocultar senha' : 'Mostrar senha';
});
createForm.addEventListener('submit', cadastrar);
retryLogout.addEventListener('click', sair);
reloadButton.addEventListener('click', () => {
  if (reloadButton.getAttribute('aria-disabled') === 'true') return;
  void carregarPacientes();
});
function paginaSeguinte(): void {
  if (!proximoCursor || reloadButton.getAttribute('aria-disabled') === 'true') return;
  cursores = cursores.slice(0, pagina + 1);
  cursores.push(proximoCursor);
  pagina += 1;
  void carregarPacientes();
}
function paginaAnterior(): void {
  if (pagina === 0 || reloadButton.getAttribute('aria-disabled') === 'true') return;
  pagina -= 1;
  void carregarPacientes();
}
nextButton.addEventListener('click', paginaSeguinte);
previousButton.addEventListener('click', paginaAnterior);
function buscarNaCarteira(texto: string): void {
  buscaTexto = texto;
  buscaCampo.value = texto;
  renderizarLista();
  if (modoCarteira === 'rica' && listaRicaEmUso()) return;
  if (buscaTexto.trim())
    aviso(
      'list-status',
      `${pacientesFiltrados().length} de ${pacientesDaPagina.length} casos desta página correspondem à busca.`,
    );
  else
    aviso(
      'list-status',
      `${pacientesDaPagina.length} ${pacientesDaPagina.length === 1 ? 'caso nesta página' : 'casos nesta página'}.`,
    );
}
buscaCampo.addEventListener('input', () => buscarNaCarteira(buscaCampo.value));

function seguirHistoricoComFoco(): void {
  if (atualizacaoCasca.aoNavegar()) return;
  fecharGavetaLateral();
  const hash = window.location.hash || '#home';
  if (retornoDoSeletor?.hash === hash && atalhoDaRota(rotaListaMostrada)) {
    voltarDoSeletor();
    return;
  }
  comTransicao(() => {
    navegarPelaRota();
    focarDestinoDaCasca();
  });
}

function aoHistorico(): void {
  if (!sessao) return;
  const rota = lerRota();
  const fichaAtual = ficha;
  const pacienteId = fichaPaciente?.id;
  const secao = fichaAtual?.secaoAtual();
  const pendencia = fichaAtual?.pendencia();
  const mudouSecao =
    rota.tipo !== 'ficha' || rota.ficha.id !== pacienteId || rota.ficha.secao !== secao;
  const admin = painelAdministracao;
  if (modeloAdminPendente && admin && (rota.tipo !== 'administracao' || rota.area !== admin.area)) {
    const destino = window.location.href;
    void (async () => {
      const permitido = await confirmarSaidaDaSecao(avisoModeloPendente);
      if (painelAdministracao !== admin || window.location.href !== destino) return;
      if (permitido) seguirHistoricoComFoco();
      else trocarRota(`#administracao/${admin.area}`);
    })();
    return;
  }
  if (mudouSecao && fichaAtual && pacienteId && secao && pendencia) {
    const destino = window.location.href;
    void (async () => {
      const podeSair = await confirmarSaidaDaSecao(pendencia.mensagem);
      if (ficha !== fichaAtual || window.location.href !== destino) return;
      if (!podeSair) {
        registrarRota(pacienteId, secao, true);
        return;
      }
      seguirHistoricoComFoco();
    })();
    return;
  }
  seguirHistoricoComFoco();
}
function executarNaCasca(acao: () => void): void {
  const mensagem = pendenciaFicha()?.mensagem ?? (modeloAdminPendente ? avisoModeloPendente : null);
  if (!mensagem) {
    fecharGavetaLateral();
    acao();
    return;
  }
  const fichaAtual = ficha;
  const versao = revisao;
  const rota = window.location.hash;
  void (async () => {
    if (
      !(await confirmarSaidaDaSecao(mensagem)) ||
      ficha !== fichaAtual ||
      versao !== revisao ||
      rota !== window.location.hash ||
      patientsView.hidden
    )
      return;
    fecharGavetaLateral();
    acao();
  })();
}

function focarAbaDaFicha(secao: string): void {
  const aba = document.getElementById(`ficha-aba-${secao}`);
  aba?.focus();
  if (document.activeElement !== aba) elemento('ficha-painel').focus();
}

function seguirDestino(destino: string, focoDaVisao?: HTMLAnchorElement): void {
  const secao = ficha?.secaoAtual();
  if (secao && fichaPaciente && destino === hashFicha(fichaPaciente.id, secao)) {
    fecharGavetaLateral();
    focarAbaDaFicha(secao);
    return;
  }
  const origem = casca.origemDaGaveta() ?? document.activeElement;
  executarNaCasca(() => {
    const atalho = atalhoDaRota(destino);
    if (atalho) abrirSeletor(atalho, origem);
    else comTransicao(() => irPara(destino, focoDaVisao ?? true));
  });
}

fichaView.addEventListener('click', (evento) => {
  if (
    evento.defaultPrevented ||
    evento.button !== 0 ||
    evento.ctrlKey ||
    evento.metaKey ||
    evento.altKey ||
    evento.shiftKey ||
    !(evento.target instanceof Element)
  )
    return;
  const link = evento.target.closest<HTMLAnchorElement>(
    'a[data-atalho-da-visao], a[data-atalho-do-portal]',
  );
  if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
  const destino = link.getAttribute('href');
  const rota = lerRotaFicha(destino ?? '');
  const origem = ficha?.secaoAtual();
  const atalhoPortal = link.hasAttribute('data-atalho-do-portal');
  const naOrigem = atalhoPortal
    ? origem === 'dados' || origem === 'mensagens-familia'
    : origem === 'visao';
  if (!destino || !rota || rota.id !== fichaPaciente?.id || !naOrigem) return;
  evento.preventDefault();
  if (atalhoPortal && !secoesDisponiveisDaFicha()?.includes(rota.secao)) return;
  const registro = link.dataset.registroDiario;
  retornoEmDestaque =
    rota.secao === 'diario' && registro ? { pacienteId: rota.id, registroId: registro } : undefined;
  seguirDestino(destino, link);
});
elemento('administracao-abas').addEventListener('click', (evento) => {
  if (
    evento.defaultPrevented ||
    evento.button !== 0 ||
    evento.ctrlKey ||
    evento.metaKey ||
    evento.altKey ||
    evento.shiftKey ||
    !(evento.target instanceof Element)
  )
    return;
  const alvo = (evento.target as HTMLElement | null)?.closest('#administracao-abas a');
  if (!(alvo instanceof HTMLAnchorElement)) return;
  evento.preventDefault();
  // Escolher no índice leva o foco ao título da área quando ela monta (revisão do #203).
  executarNaCasca(() => irPara(alvo.hash, true));
});
newPatientLink.addEventListener('click', (evento) => {
  evento.preventDefault();
  if (registration.hidden || patientsView.hidden) return;
  conviteNoCadastro.hidden = true;
  if (sessao?.usuario.perfil === 'administrador') {
    void criarServicoConviteFamiliaHttp(identidadeAtual)
      .disponivel()
      .then(
        (canais) => {
          canalConviteNoCadastro = canais.includes('link') ? 'link' : 'caixa';
          const porLink = canalConviteNoCadastro === 'link';
          elemento('cadastro-convite-autorizar-texto').textContent = porLink
            ? 'Autorizar esta pessoa da família e criar um link de convite'
            : 'Autorizar este responsável a acompanhar o novo caso';
          elemento('cadastro-convite-link-dica').hidden = !porLink;
          emailConviteNoCadastro.placeholder = porLink ? 'exemplo: maria.silva@email.com' : '';
          conviteNoCadastro.hidden = false;
          atualizarConviteNoCadastro();
        },
        () => {
          // A origem de bancada sozinha não habilita a entrega.
        },
      );
  }
  if (!cadastroLiberado && !cadastroOcupado) void consultarCadastro();
  atualizarEquipeDoCadastro(comandoCasoNovo.current);
  elemento('create-title').focus();
  registration.scrollIntoView?.({ block: 'start' });
});
document.addEventListener('visibilitychange', () => {
  fecharGavetaLateral();
  if (sessao) {
    const ativo = document.activeElement;
    if (document.hidden && ativo instanceof HTMLElement && fichaView.contains(ativo)) {
      focoDaFichaOculta = ativo;
    }
    patientsView.hidden = true;
    iniciarEsperaDeAcesso('retomada');
    fecharDialogosProtegidos();
    casca.atualizarNavegacao({ visivel: false });
    acoesRevalidacao.hidden = true;
    if (document.hidden) {
      retomadaFinanceiraEmVoo?.abort();
      painelFinanceiroSuspender?.();
      contatoRapido?.prova?.abort();
      fecharAgendaOperacao();
      fecharAgenda();
      fecharHome(true);
      fecharCarteiraEditorial();
      fecharSondagensCadastro();
      interromperLeiturasCarteira();
      descarteDaVolta ??= { desde: Date.now() };
      leituraFicha?.abort();
      leituraFicha = null;
      pacientesDaPagina = [];
      renderizarLista();
    }
  }
  if (document.hidden && ficha && fichaPaciente) {
    edicaoDaAbertura = undefined;
    if (sessao?.usuario.perfil !== 'familia') suspenderLeituraDaVisao(true);
    const secao = ficha.secaoAtual();
    if (secao === 'visao' && ficha.pendencia()?.secao === 'visao') {
      // A Etapa conserva a intenção no mesmo caso. As outras fontes só reaparecem depois que
      // a casca e o editor reconfirmarem o acesso, mostrando o guardado (até 60 s) e relendo.
      if (descarteDaVolta) descarteDaVolta.pacienteComEtapa = fichaPaciente.id;
    } else if (
      secao === 'visao' ||
      (sessao?.usuario.perfil === 'familia' && secao !== 'diario' && secao !== 'falar-com-equipe')
    )
      ficha.limparSecao();
  }
  if (!document.hidden) conferirDescarteDaVolta();
  void revalidarAcesso();
});
homeView.addEventListener('click', (evento) => {
  if (
    !leituraHome ||
    evento.metaKey ||
    evento.ctrlKey ||
    evento.altKey ||
    evento.shiftKey ||
    !(evento.target instanceof Element)
  )
    return;
  const link = evento.target.closest<HTMLAnchorElement>('a[data-paciente-id]');
  if (!link) return;
  const rota = lerRotaFicha(link.hash);
  if (rota?.id)
    retornoHome = {
      id: rota.id,
      hash: link.hash,
      topoAtalho: topoDoAtalhoNaPagina(link),
      posicao: { x: window.scrollX, y: window.scrollY },
    };
});
window.addEventListener('beforeunload', (evento) => {
  if (!cadastroPendente && !cadastroEmRevalidacao && !pendenciaFicha() && !modeloAdminPendente)
    return;
  // Aviso é apenas mitigação: o navegador pode ignorá-lo e não há recuperação
  // após fechamento sem reconciliação autorizada no servidor.
  evento.preventDefault();
  evento.returnValue = '';
});

function operacaoPendenteParaAtualizar(): boolean {
  return Boolean(
    loginOcupado ||
      cadastroOcupado ||
      cadastroPendente ||
      cadastroEmRevalidacao ||
      pendenciaFicha() ||
      modeloAdminPendente ||
      document.querySelector('form[aria-busy="true"]'),
  );
}
window.addEventListener('pagehide', (evento) => {
  // Evita restaurar dados protegidos e credenciais pelo back/forward cache.
  if (cadastroEmRevalidacao) usuariosComCadastroIncerto.add(cadastroEmRevalidacao.usuarioId);
  cadastroEmRevalidacao = null;
  mostrarAcesso();
  if (!evento.persisted) desmontarCamposDeCadastro();
});

async function restaurarSessao(): Promise<void> {
  if (sessao || loginOcupado || logoutOcupado || !logoutView.hidden) return;
  if (retornoInvalido) {
    mostrarAcesso('Não foi possível entrar com Google. Tente novamente.', 'error');
    return;
  }
  const versao = revisao;
  loginOcupado = true;
  loginFields.disabled = true;
  loginView.hidden = true;
  if (document.documentElement.dataset.abertura || api.sessaoPresumida())
    iniciarEsperaDeAcesso('abertura');
  try {
    const confirmando = api.consultarSessao();
    // A resposta da sessão determina a audiência dos dados: as leituras antecipadas só são
    // entregues depois dela, e só se for a sessão da equipe que esta aba já confirmou.
    anteciparAbertura();
    const rota = lerRota();
    if (rota.tipo === 'ficha') {
      const secao = rota.ficha.secao ?? 'visao';
      if (secao === 'visao' || secao === 'diario') precarregarSecao(secao);
    } else if (rota.tipo === 'carteira' && modoDeAcessoAtual() !== 'familiar') {
      prepararTelaCarteira();
      if (listaRicaHabilitada && !atalhoDaRota(window.location.hash)) prepararListaCasos();
    }
    // Carregamento progressivo (Orca 29), só código: a tela de entrada provável desce junto com
    // a confirmação, em vez de depois dela. O Hoje do Profissional e o Portal da família são
    // módulos à parte; nenhum dado sai antes da sessão.
    if (modoDeAcessoAtual() === 'familiar') {
      void import('./portal-familia.js').catch(() => undefined);
      precarregarSecao('dados');
    } else if (
      rota.tipo === 'home' &&
      modoDeAcessoAtual() !== 'tecnica' &&
      perfilPresumidoDaEquipe() === 'profissional'
    )
      void import('./hoje-profissional-vinculo.js').catch(() => undefined);
    const atual = await confirmando;
    if (versao !== revisao) return;
    aplicarSessao(atual);
    if (medirSessaoGoogle) {
      medirSessaoGoogle = false;
      marcarSessaoGooglePronta(temposGoogle);
    }
    if (falhaGoogle || semAutorizacaoGoogle) {
      aviso(
        'workspace-feedback',
        semAutorizacaoGoogle
          ? 'A conta Google escolhida não tem acesso liberado. Sua sessão anterior continua ativa.'
          : 'Não foi possível concluir a entrada com Google. Sua sessão anterior continua ativa.',
        'error',
      );
    }
    if (document.hidden) {
      focoAposLoginOculto = true;
      return;
    }
    revalidacaoStatus.hidden = true;
    acoesRevalidacao.hidden = true;
    patientsView.hidden = false;
    encerrarEsperaDeAcesso('abertura');
    casca.atualizarNavegacao({ visivel: true });
    document.title = 'FFCMApp | Casos';
    await abrirPelaRota();
  } catch (erro) {
    if (versao !== revisao) return;
    medirSessaoGoogle = false;
    mostrarAcesso(
      erro instanceof FalhaApi && erro.status === 401
        ? semAutorizacaoGoogle
          ? 'A conta Google escolhida não tem acesso liberado neste sistema. Confira se você entrou com a conta da organização e fale com a administração.'
          : falhaGoogle
            ? 'Não foi possível entrar com Google. Tente novamente.'
            : ''
        : exigeNovoAcesso(erro)
          ? 'Sua conta não possui acesso autorizado. Confira a liberação com a administração.'
          : 'Não foi possível verificar seu acesso. Tente novamente quando o serviço estiver disponível.',
      'error',
    );
  } finally {
    loginOcupado = false;
    loginFields.disabled = false;
    // A rota inicial pode ter aguardado o Financeiro enquanto a aba já começou uma retomada.
    if (versao === revisao) encerrarEsperaDeAcesso('abertura');
  }
}

window.addEventListener('pageshow', (evento) => {
  if (evento.persisted) void restaurarSessao();
});

// Casca offline (FR-071). O aviso de falta de rede é estado da casca; nenhuma área mostra dado
// anterior porque nenhuma resposta de API é guardada no aparelho. O registro do worker não
// bloqueia nada: sem suporte ou com falha, o produto segue igual pelo navegador.
const alvoAtualizacao = document.getElementById('atualizacao-raiz');
const raizAtualizacao = alvoAtualizacao ? createRoot(alvoAtualizacao) : null;
const atualizacaoCasca = iniciarAtualizacaoCasca({
  operacaoPendente: operacaoPendenteParaAtualizar,
  confirmarDescarte: () =>
    confirmar({
      titulo: 'Atualizar e descartar as alterações?',
      detalhe:
        'Você tem campos preenchidos nesta tela. Conclua o preenchimento para continuar com ele.',
      acao: 'Atualizar e descartar',
      cancelar: 'Continuar preenchendo',
    }),
  exibir: (estado) =>
    raizAtualizacao?.render(
      createElement(AvisoAtualizacao, {
        estado,
        atualizar: () => void atualizacaoCasca.atualizar(),
      }),
    ),
});
let enderecoParaAtualizacao = window.location.href;
assinarRota(() => {
  const destino = window.location.href;
  if (destino === enderecoParaAtualizacao) return;
  enderecoParaAtualizacao = destino;
  atualizacaoCasca.aoNavegar();
});
raizAtualizacao?.render(
  createElement(AvisoAtualizacao, {
    estado: 'oculto',
    atualizar: () => void atualizacaoCasca.atualizar(),
  }),
);
if (import.meta.env.VITE_FFCM_SEM_SW === '1') void desativarCascaOffline();
else void registrarCascaOffline(navigator, window, atualizacaoCasca.observar);
escutarAberturaDeAviso((rota) => {
  window.location.hash = rota;
});

const casca = iniciarCasca(
  elemento('raiz-react'),
  aoHistorico,
  {
    barra: elemento('casca-barra'),
    lateral: elemento('casca-lateral'),
    aoNavegar: seguirDestino,
    aoSair: () => void sair(),
    aoCadastrar: () => executarNaCasca(abrirCadastroEditorial),
    aoAbrirAgenda: () => executarNaCasca(abrirAgendaDetalhada),
    buscarGlobal: (consulta, sinal) => api.buscarGlobal(consulta, sinal),
  },
  {
    raiz: listaPacientes,
    abrir: abrirPacienteDaCarteira,
    destinoFiltros: elemento('filtros-carteira'),
  },
  elemento('agenda-individual'),
  {
    destinoLogin: acessoInterno,
    destinoRede: elemento('estado-rede-raiz'),
    destinoCadastro: elemento('cadastro-campos-erro'),
    focarCadastro: () => elemento('create-title').focus(),
    cadastro: createElement(CamposCasoNovo, {
      destinos: {
        contatos: elemento('contacts-list'),
        adicionar: elemento('add-contact-controle'),
        erroContatos: elemento('contacts-error'),
        nascimento: elemento('birth-date-controle'),
        situacao: elemento('case-status-controle'),
        responsavel: elemento('case-manager-controle'),
        estadoResponsavel: elemento('manager-state'),
        tentarNovamente: elemento('manager-retry-controle'),
      },
      comando: comandoCasoNovo,
      listarResponsaveis: () =>
        !catalogoCasoNovo
          ? Promise.reject(new Error('Sem sessão'))
          : confirmarAcessoDoGuia.checked
            ? listarCandidatosDoGuia()
            : catalogoCasoNovo(),
      aoMontar: () => {
        const controle = comandoCasoNovo.current;
        const identidade = equipeCasoNovoPara;
        queueMicrotask(() => {
          if (
            identidade &&
            equipeCasoNovoPara === identidade &&
            comandoCasoNovo.current === controle &&
            document.querySelector<HTMLDialogElement>('#cadastro-dialogo')?.open
          )
            atualizarEquipeDoCadastro(controle);
        });
      },
    }),
    login: createElement(TelaLoginInterno, {
      api,
      aoEntrar: entrarNaCasca,
      comando: loginInterno,
      opcoes: {
        podeIniciar: () => !loginOcupado,
        ocupacao: (valor) => {
          loginOcupado = valor;
          loginFields.disabled = familiarFields.disabled = valor;
          acessoInterno.setAttribute('aria-busy', String(valor));
          botaoGoogle.disabled = valor;
        },
      },
    }),
  },
);
const camposComErro: Record<string, { chave: string; erro: string }> = {
  'patient-name': { chave: 'nome', erro: 'name-error' },
  'preferred-name': { chave: 'nome_preferencia', erro: 'preferred-error' },
  'birth-date': { chave: 'data_nascimento', erro: 'birth-error' },
  'case-status': { chave: 'situacao', erro: 'status-error' },
  'case-manager': { chave: 'responsavel_id', erro: 'manager-error' },
};
createForm.addEventListener(
  'input',
  (evento) => {
    const alvo = evento.target;
    if (!(alvo instanceof HTMLInputElement || alvo instanceof HTMLSelectElement)) return;
    const campo = camposComErro[alvo.id];
    if (!campo || !alvo.hasAttribute('aria-invalid')) return;
    const cadastro = lerFormularioCadastro();
    if (!cadastro.success && cadastro.error.issues.some((item) => item.path[0] === campo.chave))
      return;
    marcarInvalidezCadastro(alvo, false);
    elemento(campo.erro).textContent = '';
  },
  true,
);
// Os contatos são linhas dinâmicas: corrigir uma delas limpa a marca de erro sem esperar novo envio.
for (const evento of ['input', 'change'])
  elemento('contacts-list').addEventListener(evento, () => {
    if (!elemento('contacts-error').textContent) return;
    const cadastro = lerFormularioCadastro();
    comandoCasoNovo.current?.marcarContatos(
      !cadastro.success && cadastro.error.issues.some((item) => item.path[0] === 'contatos'),
    );
  });

void restaurarSessao();
