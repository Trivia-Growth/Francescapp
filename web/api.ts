import {
  caminhoPedidos,
  caminhoFila,
  pedidoSchema,
  decisaoSchema,
  recibosSchema,
  filaSchema,
  type Decisao,
} from '../packages/contracts/src/pedido-familiar.js';
import {
  pedidoImportacaoAgendaSchema,
  respostaImportacaoAgendaSchema,
  type PedidoImportacaoAgenda,
} from '../packages/contracts/src/agenda-google-importacao.js';
import {
  caminhoAlteracoesContatosFamilia,
  caminhoContatosFamilia,
  type ComandoContatoFamilia,
  comandoContatoFamiliaSchema,
  contatosFamiliaSchema,
  type DesfazerContatoFamilia,
  desfazerContatoFamiliaSchema,
  historicoContatosFamiliaSchema,
} from '../packages/contracts/src/contato-familia.js';
import {
  alterarCadastroFamiliaSchema,
  type AlterarCadastroFamilia,
  cadastroFamiliaSchema,
  caminhoAlteracoesCadastroFamilia,
  caminhoCadastroFamilia,
  desfazerAlteracaoFamiliaSchema,
  type DesfazerAlteracaoFamilia,
  historicoCadastroFamiliaSchema,
} from '../packages/contracts/src/cadastro-familia.js';
import {
  andamentoCadastroRelatoPortalSchema,
  caminhoCadastroRelatoPortal,
  caminhoDisponibilidadeRelatoPortal,
  caminhoIncorporacaoRelatoPortal,
  caminhoOriginalRelatoPortal,
  caminhoRelatosPortalCm,
  incorporacaoRelatoPortalSchema,
  listaRelatosPortalSchema,
  pedidoIncorporacaoRelatoPortalSchema,
  relatoParaIncorporarSchema,
  comandoCadastroRelatoPortalHttpSchema,
  disponibilidadeRelatoPortalSchema,
  originalRelatoPortalSchema,
  type ComandoCadastroRelatoPortal,
} from '../packages/contracts/src/cadastro-relato-portal.js';
import {
  type ProvaConviteFamiliar,
  provaConviteFamiliarSchema,
} from '../packages/contracts/src/identidade.ts';
import {
  faixaEtariaAnamneseSchema,
  type FaixaEtariaAnamnese,
} from '../packages/contracts/src/anamnese.js';
import {
  caminhoAvisosAparelho,
  type EstadoAvisosAparelho,
  estadoAvisosAparelhoSchema,
  type PedidoAvisosAparelho,
  pedidoAvisosAparelhoSchema,
} from '../packages/contracts/src/avisos-aparelho.js';
import {
  blocosFichaSchema,
  caminhosTelaFicha,
  type NomeBlocoSobDemanda,
  telaFichaSchema,
} from '../packages/contracts/src/tela-ficha.js';
import {
  caminhoCirculo,
  consultaCirculoSchema,
  caminhoCirculoEquipe,
  circuloSchema,
  circuloEquipeSchema,
  relacaoSchema,
  type Relacao,
} from '../packages/contracts/src/circulo-familiar.js';
import { caminhoRedeFamilia, redeFamiliaSchema } from '../packages/contracts/src/rede-cuidado.js';
import {
  caminhoPreAnamneseCm,
  pedidoPreAnamneseCmSchema,
  respostaPreAnamneseCmSchema,
  type PedidoPreAnamneseCm,
} from '../packages/contracts/src/pre-anamnese.js';
import {
  caminhoContatoCoordenacao,
  entradaContatoSchema,
  reciboContatoSchema,
  type EntradaContato,
} from '../packages/contracts/src/contato-coordenacao.js';
import {
  caminhoComplexidadeCaso,
  classificarComplexidadeSchema,
  complexidadeCasoSchema,
  type ClassificarComplexidade,
} from '../packages/contracts/src/complexidade-caso.js';
import {
  type AtribuirTarefa,
  atribuirTarefaSchema,
  caminhoMinhasTarefas,
  caminhoResponsaveisTarefas,
  minhasTarefasSchema,
  responsaveisTarefasSchema,
} from '../packages/contracts/src/tarefa-atribuicao.js';
import {
  caminhosRelatorioMensal,
  comandoRelatorioMensalSchema,
  gravacaoRelatorioMensalSchema,
  lembreteRelatorioMensalSchema,
  listaRelatorioMensalSchema,
  relatorioMensalFamiliaSchema,
  type ComandoRelatorioMensal,
} from '../packages/contracts/src/relatorio-mensal.ts';
import {
  caminhosModelosPlano,
  comandoModeloPlanoSchema,
  modeloPlanoSchema,
  selecionarModeloPlanoSchema,
  type ComandoModeloPlano,
} from '../packages/contracts/src/modelos-plano.ts';
import {
  caminhoBuscaGlobal,
  consultaBuscaSchema,
  respostaBuscaSchema,
  type ConsultaBusca,
} from '../packages/contracts/src/busca-global.js';
import {
  caminhoTour,
  estadoTourSchema,
  marcarTourSchema,
  type EstadoTour,
  type MarcarTour,
} from '../packages/contracts/src/tour.js';
import {
  caminhosRevisaoPlano,
  comandoRevisaoPlanoSchema,
  lembreteRevisaoPlanoSchema,
  revisaoPlanoSchema,
  type ComandoRevisaoPlano,
} from '../packages/contracts/src/revisao-plano.ts';
import {
  caminhosProgressoObjetivos,
  comandoProgressoObjetivosSchema,
  progressoObjetivosSchema,
  registroProgressoObjetivosSchema,
  type ComandoProgressoObjetivos,
} from '../packages/contracts/src/progresso-objetivos.ts';
import { contratosBarreiraEquipeHttp } from '../packages/contracts/src/barreira-equipe-servidor.ts';
import { contratosBarreiraTarefaHttp } from '../packages/contracts/src/barreira-tarefa-cuidado-servidor.ts';
import { z } from 'zod';
import {
  caminhoAvisosFamilia,
  listaAvisosFamiliaSchema,
  marcarAvisoFamiliaSchema,
  type CursorAvisosFamilia,
  type MarcarAvisoFamilia,
} from '../packages/contracts/src/aviso-familia.js';
import {
  caminhosFichaEquipe,
  relatosEquipeSchema,
  retratoEquipeSchema,
} from '../packages/contracts/src/ficha-equipe.js';
import { entrarInternoSchema } from '../packages/contracts/src/acessos.ts';
import {
  consultarHistoricoAnamneseSchema,
  anamneseSchema,
} from '../packages/contracts/src/anamnese.js';
import {
  consultaVinculosProfissionaisSchema,
  paginaVinculosProfissionaisSchema,
} from '../packages/contracts/src/vinculos-profissionais.js';
import { criarContatoReservadoHttpSchema } from '../packages/contracts/src/barreira-contato-servidor.js';
import type { FiltrosCarteira } from '../packages/contracts/src/cadastro.js';
import {
  criarAcessoReservadoHttpSchema,
  revogarAcessoReservadoHttpSchema,
  contratosBarreiraAcessoHttp,
} from '../packages/contracts/src/barreira-acesso-servidor.js';
import type { SalvarAnamnese } from '../packages/contracts/src/anamnese.js';
import { contratosBarreiraContatoHttp } from '../packages/contracts/src/barreira-contato-servidor.js';
import { contratosBarreiraHttp } from '../packages/contracts/src/barreira-http.js';
import {
  pacienteEdicaoSchema,
  pacienteBasicoSchema,
  type novoContatoSchema,
  type AtualizarPaciente,
  type CriarPaciente,
} from '../packages/contracts/src/cadastro.js';
import {
  erroRespostaSchema,
  sucessoRespostaSchema,
  chaveIdempotenciaSchema,
  uuidSchema,
} from '../packages/contracts/src/comum.js';
import {
  andamentoCasoSchema,
  caminhosEtapasCaso,
  etapaCasoEquipeSchema,
  etapaCasoRegistradaSchema,
  historicoEtapaCasoEntradaSchema,
  historicoEtapaCasoSchema,
  registrarEtapaCasoSchema,
} from '../packages/contracts/src/etapas-caso.js';
import { mensagensErro, statusErroHttp } from '../packages/contracts/src/erros.js';
import {
  caminhosFotoPerfil,
  fotoPerfilSchema,
  gravarFotoPerfilSchema,
  type AlvoFotoPerfil,
  type GravarFotoPerfil,
} from '../packages/contracts/src/foto-perfil.ts';
import {
  renovacaoAcessoSchema,
  sessaoNativaSchema,
  entrarTecnicoSchema,
  entrarFamiliarSchema,
  type CriarConcessaoEquipe,
} from '../packages/contracts/src/identidade.js';
import {
  caminhoEquipeCatalogo,
  equipeCatalogoSchema,
} from '../packages/contracts/src/equipe-caso.js';
import {
  agendaOperacaoSchema,
  caminhoAgendaOperacao,
  filtrosAgendaOperacaoSchema,
  type FiltrosAgendaOperacao,
} from '../packages/contracts/src/agenda-operacao.js';
import {
  type AlterarCompromissoCaso,
  alterarCompromissoCasoSchema,
  caminhosCompromissosCaso,
  compromissosCasoSchema,
  confirmacaoCompromissoSchema,
  confirmacaoDecisaoSchema,
  confirmacaoPedidoSchema,
  type CriarCompromissoCaso,
  criarCompromissoCasoSchema,
  type DecidirRemarcacao,
  decidirRemarcacaoSchema,
  type FiltrosCompromissosCaso,
  filtrosCompromissosCasoSchema,
  type PedirRemarcacao,
  pedirRemarcacaoSchema,
  remarcacoesCasoSchema,
} from '../packages/contracts/src/compromisso-caso.js';
import {
  type ConsultaMeusCasos,
  caminhoMeusCasos,
  consultaMeusCasosSchema,
  meusCasosSchema,
} from '../packages/contracts/src/meus-casos.js';
import {
  atencaoOperacaoSchema,
  caminhosCentralOperacao,
  consultaAtencaoSchema,
  type ConsultaAtencao,
  indicadoresOperacaoProjetadosSchema,
} from '../packages/contracts/src/central-operacao.js';
import { contratosRotas } from '../packages/contracts/src/rotas.js';
import type { consultaListaCasosSchema } from '../packages/contracts/src/lista-casos.js';
import type { consultaTelaListaSchema } from '../packages/contracts/src/tela-lista.js';
import { pendenciaHttp } from '../packages/contracts/src/pendencia-http.js';
import {
  acompanhamentoFamiliaSchema,
  caminhoAcompanhamentoFamilia,
  caminhoUltimoTurnoCompartilhado,
  ultimoTurnoCompartilhadoSchema,
  caminhoPortalFamilia,
  feedPortalFamiliaSchema,
  instantePortalFamiliaSchema,
  marcaPortalFamiliaSchema,
} from '../packages/contracts/src/portal-familia.js';
import { substituicaoCaseManagerHttp } from '../packages/contracts/src/substituicao-case-manager-http.js';

import { RenovadorSessao } from './renovacao-sessao.js';
import { buscarComVersaoFront, observarVersaoFront } from './versao-front.js';

/** Item 32: renovação do token de acesso em segundo plano. Desligada por padrão; `main.ts`
 * liga por `VITE_FFCM_RENOVACAO_SESSAO`, só junto com `FFCM_TOKEN_LOCAL` na Edge (sem ela
 * `/api/auth/renovar` responde 503). */
let renovacaoAtiva = false;
export function ligarRenovacaoSessao(ligada: boolean): void {
  renovacaoAtiva = ligada;
}
function renovacaoLigada(): boolean {
  return renovacaoAtiva;
}

/** Renovador da página (o `ClienteFFCM` de `main.ts`), para os serviços HTTP que chamam a API
 * fora do cliente. */
let renovadorDaPagina: RenovadorSessao | null = null;

/**
 * `fetch` dos serviços protegidos (`servico-*-http.ts`, agenda) com a mesma regra do
 * `ClienteFFCM` (item 32; decisão de 06/12/2026, ninguém perde o que digitou):
 * - escrita com o token perto de vencer renova ANTES de sair;
 * - 401 com a sessão confirmada: uma renovação compartilhada; leitura repete UMA vez;
 * - escrita repete UMA vez só com `x-chave-idempotencia`; sem chave, não repete e lança
 *   `sessao_renovada` (a tela mantém o formulário e avisa para enviar de novo);
 * - renovação recusada devolve o 401 original, e a tela segue o fluxo de nova entrada.
 * Desligada (`VITE_FFCM_RENOVACAO_SESSAO`), é o `fetch` puro. Só repete corpo reutilizável
 * (texto, `FormData`, `Blob`), que é o que os serviços enviam.
 */
export async function buscarProtegido(entrada: string | URL, init: RequestInit): Promise<Response> {
  const renovador = renovacaoAtiva ? renovadorDaPagina : null;
  if (!renovador) return buscarComVersaoFront(entrada, init);
  const metodo = (init.method ?? 'GET').toUpperCase();
  const escrita = metodo !== 'GET' && metodo !== 'HEAD';
  if (escrita) await renovador.garantirAntesDeEscrever();
  init.signal?.throwIfAborted();
  const enviadoEm = Date.now();
  const resposta = await buscarComVersaoFront(entrada, init);
  if (resposta.status !== 401) return resposta;
  const renovacao = await renovador.renovarAoRecusar(enviadoEm);
  if (renovacao !== 'renovada') return resposta;
  if (resposta.body) void resposta.body.cancel().catch(() => undefined);
  // Só chave com valor repete (R3-6): cabeçalho vazio não é idempotência.
  if (escrita && !new Headers(init.headers).get('x-chave-idempotencia')?.trim())
    throw new FalhaApi(CODIGO_SESSAO_RENOVADA, 428);
  return buscarComVersaoFront(entrada, init);
}

export class FalhaApi extends Error {
  constructor(
    readonly codigo: string,
    readonly status = 0,
    readonly exigeReautenticacao = false,
    /** O pedido não recebeu resposta nenhuma (rede caiu). Distinto de resposta inválida,
     *  que também sai com status 0 nas mutações protegidas. */
    readonly semResposta = false,
  ) {
    super('Não foi possível concluir a solicitação.');
  }
}

/** Item 35, I4: a conexão caiu antes de qualquer resposta do servidor. */
export function semRespostaDaRede(erro: unknown): boolean {
  return erro instanceof FalhaApi && erro.semResposta;
}

const lerFoto = { metodo: 'GET', entrada: z.object({}).strict(), saida: fotoPerfilSchema } as const;
const gravarFoto = {
  metodo: 'PUT',
  entrada: gravarFotoPerfilSchema,
  saida: fotoPerfilSchema,
} as const;
const rotas = {
  lerFotoPropria: { ...lerFoto, caminho: caminhosFotoPerfil.propria },
  lerFotoEquipe: { ...lerFoto, caminho: caminhosFotoPerfil.equipe },
  lerFotoPaciente: { ...lerFoto, caminho: caminhosFotoPerfil.paciente },
  gravarFotoPropria: { ...gravarFoto, caminho: caminhosFotoPerfil.propria },
  gravarFotoEquipe: { ...gravarFoto, caminho: caminhosFotoPerfil.equipe },
  gravarFotoPaciente: { ...gravarFoto, caminho: caminhosFotoPerfil.paciente },
  registrarContatoCoordenacao: {
    metodo: 'POST',
    caminho: caminhoContatoCoordenacao,
    entrada: entradaContatoSchema,
    saida: reciboContatoSchema,
  },

  consultarResponsaveisTarefas: {
    metodo: 'GET',
    caminho: caminhoResponsaveisTarefas,
    entrada: z.strictObject({}),
    saida: responsaveisTarefasSchema,
  },
  atribuirTarefa: {
    metodo: 'POST',
    caminho: caminhoResponsaveisTarefas,
    entrada: atribuirTarefaSchema,
    saida: responsaveisTarefasSchema,
  },
  consultarMinhasTarefas: {
    metodo: 'GET',
    caminho: caminhoMinhasTarefas,
    entrada: z.strictObject({}),
    saida: minhasTarefasSchema,
  },

  consultarComplexidadeCaso: {
    metodo: 'GET',
    caminho: caminhoComplexidadeCaso,
    entrada: z.strictObject({}),
    saida: complexidadeCasoSchema,
  },
  classificarComplexidadeCaso: {
    metodo: 'POST',
    caminho: caminhoComplexidadeCaso,
    entrada: classificarComplexidadeSchema,
    saida: complexidadeCasoSchema,
  },

  listarModelosPlano: {
    metodo: 'GET',
    caminho: caminhosModelosPlano.biblioteca,
    entrada: z.strictObject({}),
    saida: modeloPlanoSchema.array(),
  },
  gravarModeloPlano: {
    metodo: 'POST',
    caminho: caminhosModelosPlano.biblioteca,
    entrada: comandoModeloPlanoSchema,
    saida: modeloPlanoSchema,
  },
  rascunharModeloPlano: {
    metodo: 'POST',
    caminho: caminhosModelosPlano.rascunho,
    entrada: selecionarModeloPlanoSchema,
    saida: modeloPlanoSchema,
  },
  buscarGlobal: {
    metodo: 'POST',
    caminho: caminhoBuscaGlobal,
    entrada: consultaBuscaSchema,
    saida: respostaBuscaSchema,
  },
  consultarRevisaoPlano: {
    metodo: 'GET',
    caminho: caminhosRevisaoPlano.plano,
    entrada: z.strictObject({}),
    saida: revisaoPlanoSchema,
  },
  gravarRevisaoPlano: {
    metodo: 'POST',
    caminho: caminhosRevisaoPlano.plano,
    entrada: comandoRevisaoPlanoSchema,
    saida: revisaoPlanoSchema,
  },
  consultarProgressoObjetivos: {
    metodo: 'GET',
    caminho: caminhosProgressoObjetivos.equipe,
    entrada: z.strictObject({}),
    saida: progressoObjetivosSchema,
  },
  consultarProgressoFamilia: {
    metodo: 'GET',
    caminho: caminhosProgressoObjetivos.familia,
    entrada: z.strictObject({}),
    saida: progressoObjetivosSchema,
  },
  registrarProgressoObjetivos: {
    metodo: 'POST',
    caminho: caminhosProgressoObjetivos.equipe,
    entrada: comandoProgressoObjetivosSchema,
    saida: registroProgressoObjetivosSchema,
  },
  lembretesRevisaoPlano: {
    metodo: 'GET',
    caminho: caminhosRevisaoPlano.lembretes,
    entrada: z.strictObject({}),
    saida: lembreteRevisaoPlanoSchema.array(),
  },
  listarRelatorioMensal: {
    metodo: 'GET',
    caminho: caminhosRelatorioMensal.equipe,
    entrada: z.strictObject({}),
    saida: listaRelatorioMensalSchema,
  },
  gravarRelatorioMensal: {
    metodo: 'POST',
    caminho: caminhosRelatorioMensal.equipe,
    entrada: comandoRelatorioMensalSchema,
    saida: gravacaoRelatorioMensalSchema,
  },
  lembretesRelatorioMensal: {
    metodo: 'GET',
    caminho: caminhosRelatorioMensal.lembretes,
    entrada: z.strictObject({}),
    saida: lembreteRelatorioMensalSchema.array(),
  },
  relatorioMensalFamilia: {
    metodo: 'GET',
    caminho: caminhosRelatorioMensal.familia,
    entrada: z.strictObject({}),
    saida: relatorioMensalFamiliaSchema.array(),
  },

  sessaoAtual: { ...contratosRotas.sessaoAtual, saida: sessaoNativaSchema },
  renovarAcesso: {
    metodo: 'POST',
    caminho: '/api/auth/renovar',
    entrada: z.strictObject({}),
    saida: renovacaoAcessoSchema,
  },
  entrarInterno: {
    metodo: 'POST',
    caminho: '/api/auth/interno',
    entrada: entrarInternoSchema.extend({ convite: provaConviteFamiliarSchema.optional() }),
    saida: sessaoNativaSchema,
  },
  entrarTecnico: {
    metodo: 'POST',
    caminho: '/api/auth/tecnica',
    entrada: entrarTecnicoSchema,
    saida: sessaoNativaSchema,
  },
  entrarFamiliar: {
    metodo: 'POST',
    caminho: '/api/auth/familiar',
    entrada: entrarFamiliarSchema.extend({ convite: provaConviteFamiliarSchema.optional() }),
    saida: sessaoNativaSchema,
  },
  sessaoFamiliar: {
    ...contratosRotas.sessaoAtual,
    caminho: '/api/familiar/sessao',
    saida: sessaoNativaSchema,
  },
  sairFamiliar: { ...contratosRotas.sairSessao, caminho: '/api/familiar/sessao/sair' },
  listarPacientes: contratosRotas.listarPacientes,
  consultarResumoCarteira: contratosRotas.consultarResumoCarteira,
  consultarAgendaOperacao: {
    metodo: 'GET',
    caminho: caminhoAgendaOperacao,
    entrada: filtrosAgendaOperacaoSchema,
    saida: agendaOperacaoSchema,
  },
  consultarCompromissosCaso: {
    metodo: 'GET',
    caminho: caminhosCompromissosCaso.lista,
    entrada: filtrosCompromissosCasoSchema,
    saida: compromissosCasoSchema,
  },
  criarCompromissoCaso: {
    metodo: 'POST',
    caminho: caminhosCompromissosCaso.lista,
    entrada: criarCompromissoCasoSchema,
    saida: confirmacaoCompromissoSchema,
  },
  alterarCompromissoCaso: {
    metodo: 'POST',
    caminho: caminhosCompromissosCaso.item,
    entrada: alterarCompromissoCasoSchema,
    saida: confirmacaoCompromissoSchema,
  },
  consultarRemarcacoes: {
    metodo: 'GET',
    caminho: caminhosCompromissosCaso.remarcacoes,
    entrada: z.object({}).strict(),
    saida: remarcacoesCasoSchema,
  },
  decidirRemarcacao: {
    metodo: 'POST',
    caminho: caminhosCompromissosCaso.decisao,
    entrada: decidirRemarcacaoSchema,
    saida: confirmacaoDecisaoSchema,
  },
  pedirRemarcacaoFamilia: {
    metodo: 'POST',
    caminho: caminhosCompromissosCaso.pedidoFamilia,
    entrada: pedirRemarcacaoSchema,
    saida: confirmacaoPedidoSchema,
  },
  consultarAtencaoOperacao: {
    metodo: 'GET',
    caminho: caminhosCentralOperacao.atencao,
    entrada: consultaAtencaoSchema,
    saida: atencaoOperacaoSchema,
  },
  consultarIndicadoresOperacao: {
    metodo: 'GET',
    caminho: caminhosCentralOperacao.indicadores,
    entrada: z.object({}).strict(),
    saida: indicadoresOperacaoProjetadosSchema,
  },
  confirmarVinculoPaciente: contratosRotas.confirmarVinculoPaciente,
  consultarMeusCasos: {
    metodo: 'GET',
    caminho: caminhoMeusCasos,
    entrada: consultaMeusCasosSchema,
    saida: meusCasosSchema,
  },
  etapaDaEquipe: {
    metodo: 'GET',
    caminho: caminhosEtapasCaso.etapa,
    entrada: z.object({}).strict(),
    saida: etapaCasoEquipeSchema,
  },
  andamentoDoCaso: {
    metodo: 'GET',
    caminho: caminhosEtapasCaso.andamento,
    entrada: z.object({}).strict(),
    saida: andamentoCasoSchema,
  },
  historicoDaEtapa: {
    metodo: 'GET',
    caminho: caminhosEtapasCaso.historico,
    entrada: historicoEtapaCasoEntradaSchema,
    saida: historicoEtapaCasoSchema,
  },
  registrarEtapa: {
    metodo: 'POST',
    caminho: caminhosEtapasCaso.etapa,
    entrada: registrarEtapaCasoSchema,
    saida: etapaCasoRegistradaSchema,
  },
  listarConcessoes: contratosRotas.listarConcessoes,
  criarConcessao: {
    ...contratosRotas.criarConcessao,
    entrada: z
      .object({
        entrada: contratosRotas.criarConcessao.entrada,
        reserva_id: z.string().uuid(),
        geracao_reserva: z.number().int().positive().safe(),
      })
      .strict(),
  },
  consultarBarreiraEquipe: {
    ...contratosBarreiraEquipeHttp.consultar,
    saida: contratosBarreiraEquipeHttp.consultar.saida.shape.dados,
  },
  reservarBarreiraEquipe: {
    ...contratosBarreiraEquipeHttp.reservar,
    saida: contratosBarreiraEquipeHttp.reservar.saida.shape.dados,
  },
  encerrarBarreiraEquipe: {
    ...contratosBarreiraEquipeHttp.encerrar,
    saida: contratosBarreiraEquipeHttp.encerrar.saida.shape.dados,
  },
  reconhecerBarreiraEquipe: {
    ...contratosBarreiraEquipeHttp.reconhecer,
    saida: contratosBarreiraEquipeHttp.reconhecer.saida.shape.dados,
  },
  disponibilidadeHistoricoAnamnese: {
    metodo: 'GET',
    caminho: '/api/anamnese/historico/disponibilidade',
    entrada: z.object({}).strict(),
    // `roteiro` é opcional de propósito: o caminho de emergência da rota (banco fora do ar)
    // responde sem ele, e a tela não deve quebrar por causa de uma sugestão.
    saida: z.object({ disponivel: z.boolean(), roteiro: z.array(z.string()).optional() }).strict(),
  },
  disponibilidadeEdicao: {
    metodo: 'GET',
    caminho: '/api/pacientes/edicao/disponibilidade',
    entrada: z.object({}).strict(),
    saida: z.object({ disponivel: z.boolean() }).strict(),
  },
  disponibilidadeSubstituicao: substituicaoCaseManagerHttp.disponibilidade,
  consultarPendenciasDoCaso: pendenciaHttp.consultar,
  agendaImportacao: {
    metodo: 'POST',
    caminho: '/api/agenda/google/importacao',
    entrada: pedidoImportacaoAgendaSchema,
    saida: respostaImportacaoAgendaSchema,
  },
  conectarAgendaImportacao: {
    metodo: 'POST',
    caminho: '/api/agenda/google/conectar',
    entrada: z.strictObject({}),
    saida: z.strictObject({ url: z.url() }),
  },
  conexaoAgenda: {
    metodo: 'GET',
    caminho: '/api/agenda/google/conexao',
    entrada: z.object({}).strict(),
    saida: z.object({ estado: z.enum(['conectado', 'desconectado']) }),
  },
  compromissosAgenda: {
    metodo: 'GET',
    caminho: '/api/agenda/google/compromissos',
    entrada: z
      .object({ inicio: z.iso.datetime({ offset: true }), fim: z.iso.datetime({ offset: true }) })
      .strict(),
    saida: z.object({
      dados: z.array(
        z.object({
          id: z.string().min(1),
          titulo: z.string(),
          inicio: z.union([z.iso.date(), z.iso.datetime({ offset: true })]),
        }),
      ),
    }),
  },
  listarVinculosProfissionais: {
    metodo: 'GET',
    caminho: '/api/pacientes/:paciente_id/vinculos-profissionais',
    entrada: consultaVinculosProfissionaisSchema,
    saida: paginaVinculosProfissionaisSchema,
  },
  listarEquipeCatalogo: {
    metodo: 'GET',
    caminho: caminhoEquipeCatalogo,
    entrada: z.object({}).strict(),
    saida: equipeCatalogoSchema,
  },
  listarPacientesFamiliar: {
    ...contratosRotas.listarPacientes,
    caminho: '/api/familiar/pacientes',
  },
  consultarPaciente: { ...contratosRotas.consultarPaciente, saida: pacienteEdicaoSchema },
  consultarPacienteFamiliar: {
    ...contratosRotas.consultarPaciente,
    caminho: '/api/familiar/pacientes/:paciente_id',
    saida: pacienteBasicoSchema,
  },
  // 2C-1 (jornada #59): a família corrige o nome de preferência; a equipe vê e desfaz.
  consultarCadastroFamilia: {
    metodo: 'GET',
    caminho: caminhoCadastroFamilia,
    entrada: z.object({}).strict(),
    saida: cadastroFamiliaSchema,
  },
  alterarCadastroFamilia: {
    metodo: 'POST',
    caminho: caminhoCadastroFamilia,
    entrada: alterarCadastroFamiliaSchema,
    saida: cadastroFamiliaSchema,
  },
  // 2C-2 (jornada #59): a família mantém os próprios contatos; a equipe vê e desfaz.
  consultarContatosFamilia: {
    metodo: 'GET',
    caminho: caminhoContatosFamilia,
    entrada: z.object({}).strict(),
    saida: contatosFamiliaSchema,
  },
  operarContatoFamilia: {
    metodo: 'POST',
    caminho: caminhoContatosFamilia,
    entrada: comandoContatoFamiliaSchema,
    saida: contatosFamiliaSchema,
  },
  consultarAlteracoesContatosFamilia: {
    metodo: 'GET',
    caminho: caminhoAlteracoesContatosFamilia,
    entrada: z.object({}).strict(),
    saida: historicoContatosFamiliaSchema,
  },
  desfazerContatoFamilia: {
    metodo: 'POST',
    caminho: caminhoAlteracoesContatosFamilia,
    entrada: desfazerContatoFamiliaSchema,
    saida: historicoContatosFamiliaSchema,
  },
  consultarAlteracoesFamilia: {
    metodo: 'GET',
    caminho: caminhoAlteracoesCadastroFamilia,
    entrada: z.object({}).strict(),
    saida: historicoCadastroFamiliaSchema,
  },
  desfazerAlteracaoFamilia: {
    metodo: 'POST',
    caminho: caminhoAlteracoesCadastroFamilia,
    entrada: desfazerAlteracaoFamiliaSchema,
    saida: historicoCadastroFamiliaSchema,
  },
  consultarCadastroRelatoPortal: {
    metodo: 'GET',
    caminho: caminhoCadastroRelatoPortal,
    entrada: z.object({}).strict(),
    saida: andamentoCadastroRelatoPortalSchema,
  },
  operarCadastroRelatoPortal: {
    metodo: 'POST',
    caminho: caminhoCadastroRelatoPortal,
    entrada: comandoCadastroRelatoPortalHttpSchema,
    saida: andamentoCadastroRelatoPortalSchema,
  },
  disponibilidadeRelatoPortal: {
    metodo: 'GET',
    caminho: caminhoDisponibilidadeRelatoPortal,
    entrada: z.object({}).strict(),
    saida: disponibilidadeRelatoPortalSchema,
  },
  lerOriginalRelatoPortal: {
    metodo: 'GET',
    caminho: caminhoOriginalRelatoPortal,
    entrada: z.object({}).strict(),
    saida: originalRelatoPortalSchema,
  },
  // 2B (jornada #59): o CM lista, lê e incorpora relatos do Portal à Anamnese.
  listarRelatosPortal: {
    metodo: 'GET',
    caminho: caminhoRelatosPortalCm,
    entrada: z.object({}).strict(),
    saida: listaRelatosPortalSchema,
  },
  lerRelatoParaIncorporar: {
    metodo: 'GET',
    caminho: caminhoIncorporacaoRelatoPortal,
    entrada: z.object({}).strict(),
    saida: relatoParaIncorporarSchema,
  },
  incorporarRelatoPortal: {
    metodo: 'POST',
    caminho: caminhoIncorporacaoRelatoPortal,
    entrada: pedidoIncorporacaoRelatoPortalSchema,
    saida: incorporacaoRelatoPortalSchema,
  },
  consultarRetratoEquipe: {
    metodo: 'GET',
    caminho: caminhosFichaEquipe.retrato,
    entrada: z.object({}).strict(),
    saida: retratoEquipeSchema,
  },
  consultarRelatosEquipe: {
    metodo: 'GET',
    caminho: caminhosFichaEquipe.relatos,
    entrada: z.object({}).strict(),
    saida: relatosEquipeSchema,
  },
  // bff-ficha: a Visão do caso em um pedido por tela, com os blocos de baixo sob demanda.
  consultarTelaFicha: {
    metodo: 'GET',
    caminho: caminhosTelaFicha.ficha,
    entrada: z.object({}).strict(),
    saida: telaFichaSchema,
  },
  consultarBlocosFicha: {
    metodo: 'GET',
    caminho: caminhosTelaFicha.blocos,
    entrada: z.object({ nomes: z.string().regex(/^[a-z_]+(,[a-z_]+){0,5}$/) }).strict(),
    saida: blocosFichaSchema,
  },
  consultarAcompanhamentoFamilia: {
    metodo: 'GET',
    caminho: caminhoAcompanhamentoFamilia,
    entrada: z.object({}).strict(),
    saida: acompanhamentoFamiliaSchema,
  },
  consultarUltimoTurnoCompartilhado: {
    metodo: 'GET',
    caminho: caminhoUltimoTurnoCompartilhado,
    entrada: z.object({}).strict(),
    saida: z.object({ dados: ultimoTurnoCompartilhadoSchema }),
  },
  consultarPortalFamilia: {
    metodo: 'GET',
    caminho: caminhoPortalFamilia,
    entrada: z.object({ cursor: z.string().min(1).max(400).optional() }).strict(),
    saida: feedPortalFamiliaSchema,
  },
  avisosAparelho: {
    metodo: 'POST',
    caminho: caminhoAvisosAparelho,
    entrada: pedidoAvisosAparelhoSchema,
    saida: estadoAvisosAparelhoSchema,
  },
  consultarTour: {
    metodo: 'GET',
    caminho: caminhoTour,
    entrada: z.object({}).strict(),
    saida: estadoTourSchema,
  },
  marcarTour: {
    metodo: 'POST',
    caminho: caminhoTour,
    entrada: marcarTourSchema,
    saida: estadoTourSchema,
  },
  consultarAvisosFamilia: {
    metodo: 'GET',
    caminho: caminhoAvisosFamilia,
    entrada: z.object({ cursor: z.string().max(200).optional() }).strict(),
    saida: listaAvisosFamiliaSchema,
  },
  recibosAcesso: {
    metodo: 'GET',
    caminho: caminhoPedidos,
    entrada: z.strictObject({}),
    saida: recibosSchema,
  },
  pedirAcesso: {
    metodo: 'POST',
    caminho: caminhoPedidos,
    entrada: pedidoSchema,
    saida: recibosSchema,
  },
  filaAcesso: {
    metodo: 'GET',
    caminho: caminhoFila,
    entrada: z.strictObject({}),
    saida: filaSchema,
  },
  decidirAcesso: {
    metodo: 'POST',
    caminho: caminhoFila,
    entrada: decisaoSchema,
    saida: filaSchema,
  },
  consultarCirculo: {
    metodo: 'GET',
    caminho: caminhoCirculo,
    entrada: consultaCirculoSchema,
    saida: circuloSchema,
  },
  registrarRelacao: {
    metodo: 'POST',
    caminho: caminhoCirculo,
    entrada: relacaoSchema,
    saida: circuloSchema,
  },
  consultarCirculoEquipe: {
    metodo: 'GET',
    caminho: caminhoCirculoEquipe,
    entrada: consultaCirculoSchema,
    saida: circuloEquipeSchema,
  },
  consultarRedeFamilia: {
    metodo: 'GET',
    caminho: caminhoRedeFamilia,
    entrada: z.object({}).strict(),
    saida: redeFamiliaSchema,
  },
  marcarAvisoFamilia: {
    metodo: 'POST',
    caminho: caminhoAvisosFamilia,
    entrada: marcarAvisoFamiliaSchema.extend({ cursor: z.string().max(200).optional() }),
    saida: listaAvisosFamiliaSchema,
  },
  marcarPortalFamilia: {
    metodo: 'POST',
    caminho: caminhoPortalFamilia,
    entrada: z.object({ corte: instantePortalFamiliaSchema }).strict(),
    saida: marcaPortalFamiliaSchema,
  },
  atualizarPaciente: contratosRotas.atualizarPaciente,
  criarContato: { ...contratosRotas.criarContato, entrada: criarContatoReservadoHttpSchema },
  criarAcessoPaciente: {
    ...contratosRotas.criarAcessoPaciente,
    entrada: criarAcessoReservadoHttpSchema,
  },
  revogarAcessoPaciente: {
    ...contratosRotas.revogarAcessoPaciente,
    entrada: revogarAcessoReservadoHttpSchema,
  },
  consultarBarreiraTarefa: {
    ...contratosBarreiraTarefaHttp.consultar,
    saida: contratosBarreiraTarefaHttp.consultar.saida.shape.dados,
  },
  reservarBarreiraTarefa: {
    ...contratosBarreiraTarefaHttp.reservar,
    saida: contratosBarreiraTarefaHttp.reservar.saida.shape.dados,
  },
  encerrarBarreiraTarefa: {
    ...contratosBarreiraTarefaHttp.encerrar,
    saida: contratosBarreiraTarefaHttp.encerrar.saida.shape.dados,
  },
  reconhecerBarreiraTarefa: {
    ...contratosBarreiraTarefaHttp.reconhecer,
    saida: contratosBarreiraTarefaHttp.reconhecer.saida.shape.dados,
  },
  consultarBarreiraAcesso: {
    ...contratosBarreiraAcessoHttp.consultar,
    saida: contratosBarreiraAcessoHttp.consultar.saida.shape.dados,
  },
  reservarBarreiraAcesso: {
    ...contratosBarreiraAcessoHttp.reservar,
    saida: contratosBarreiraAcessoHttp.reservar.saida.shape.dados,
  },
  encerrarBarreiraAcesso: {
    ...contratosBarreiraAcessoHttp.encerrar,
    saida: contratosBarreiraAcessoHttp.encerrar.saida.shape.dados,
  },
  reconhecerBarreiraAcesso: {
    ...contratosBarreiraAcessoHttp.reconhecer,
    saida: contratosBarreiraAcessoHttp.reconhecer.saida.shape.dados,
  },
  consultarAnamnese: contratosRotas.consultarAnamnese,
  consultarHistoricoAnamnese: {
    metodo: 'GET',
    caminho: '/api/pacientes/:paciente_id/anamnese/historico',
    entrada: consultarHistoricoAnamneseSchema,
    saida: anamneseSchema.nullable(),
  },
  salvarAnamnese: contratosRotas.salvarAnamnese,
  preAnamneseCm: {
    metodo: 'POST',
    caminho: caminhoPreAnamneseCm,
    entrada: pedidoPreAnamneseCmSchema,
    saida: respostaPreAnamneseCmSchema,
  },
  criarPaciente: contratosRotas.criarPaciente,
  sairSessao: contratosRotas.sairSessao,
  consultarBarreiraContato: {
    ...contratosBarreiraContatoHttp.consultar,
    saida: contratosBarreiraContatoHttp.consultar.saida.shape.dados,
  },
  reservarBarreiraContato: {
    ...contratosBarreiraContatoHttp.reservar,
    saida: contratosBarreiraContatoHttp.reservar.saida.shape.dados,
  },
  encerrarBarreiraContato: {
    ...contratosBarreiraContatoHttp.encerrar,
    saida: contratosBarreiraContatoHttp.encerrar.saida.shape.dados,
  },
  reconhecerBarreiraContato: {
    ...contratosBarreiraContatoHttp.reconhecer,
    saida: contratosBarreiraContatoHttp.reconhecer.saida.shape.dados,
  },
  consultarBarreira: {
    ...contratosBarreiraHttp.consultar,
    saida: contratosBarreiraHttp.consultar.saida.shape.dados,
  },
  reservarBarreira: {
    ...contratosBarreiraHttp.reservar,
    saida: contratosBarreiraHttp.reservar.saida.shape.dados,
  },
  encerrarBarreira: {
    ...contratosBarreiraHttp.encerrar,
    saida: contratosBarreiraHttp.encerrar.saida.shape.dados,
  },
  reconhecerBarreira: {
    ...contratosBarreiraHttp.reconhecer,
    saida: contratosBarreiraHttp.reconhecer.saida.shape.dados,
  },
} as const;
async function contratoListaCasos() {
  const { caminhoListaCasos, consultaListaCasosSchema, paginaListaCasosSchema } = await import(
    '../packages/contracts/src/lista-casos.js'
  );
  return {
    metodo: 'POST' as const,
    caminho: caminhoListaCasos,
    entrada: consultaListaCasosSchema,
    saida: paginaListaCasosSchema,
  };
}

async function contratoTelaLista() {
  const { caminhoTelaLista, consultaTelaListaSchema, telaListaSchema } = await import(
    '../packages/contracts/src/tela-lista.js'
  );
  return {
    metodo: 'POST' as const,
    caminho: caminhoTelaLista,
    entrada: consultaTelaListaSchema,
    saida: telaListaSchema,
  };
}

async function contratoDistribuicaoEtapas() {
  const { caminhosEtapasCaso, distribuicaoEtapasCasoSchema } = await import(
    '../packages/contracts/src/etapas-caso.js'
  );
  return {
    metodo: 'GET' as const,
    caminho: caminhosEtapasCaso.distribuicao,
    entrada: z.strictObject({}),
    saida: distribuicaoEtapasCasoSchema,
  };
}

/** Prepara apenas a validação do destino. Cada leitura continua a exigir a sessão confirmada. */
export function prepararListaCasos(): void {
  void contratoListaCasos().catch(() => undefined);
}

export type ConsultaListaCasos = z.input<typeof consultaListaCasosSchema>;
export type ConsultaTelaLista = z.input<typeof consultaTelaListaSchema>;

type Rotas = typeof rotas & {
  listarCasos: Awaited<ReturnType<typeof contratoListaCasos>>;
  abrirTelaLista: Awaited<ReturnType<typeof contratoTelaLista>>;
  consultarDistribuicaoEtapas: Awaited<ReturnType<typeof contratoDistribuicaoEtapas>>;
};
type Rota = keyof Rotas;
type Dados<R extends Rota> = ReturnType<Rotas[R]['saida']['parse']>;

/** Formato do id de sessão guardado na aba; outro formato não é endereçado. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const limiteResposta = 1_048_576;

async function lerJsonLimitado(resposta: Response, sinal: AbortSignal): Promise<unknown> {
  if (!resposta.body) throw new Error();
  const leitor = resposta.body.getReader();
  const partes: Uint8Array[] = [];
  let tamanho = 0;
  let abortar!: () => void;
  const expiracao = new Promise<never>((_, rejeitar) => {
    abortar = () => rejeitar(new Error());
    sinal.addEventListener('abort', abortar, { once: true });
  });
  try {
    if (sinal.aborted) throw new Error();
    while (true) {
      const parte = await Promise.race([leitor.read(), expiracao]);
      if (sinal.aborted) throw new Error();
      if (parte.done) break;
      tamanho += parte.value.byteLength;
      if (tamanho > limiteResposta) throw new Error();
      partes.push(parte.value);
    }
    const bytes = new Uint8Array(tamanho);
    let posicao = 0;
    for (const parte of partes) {
      bytes.set(parte, posicao);
      posicao += parte.length;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (erro) {
    void leitor.cancel().catch(() => undefined);
    throw erro;
  } finally {
    sinal.removeEventListener('abort', abortar);
    leitor.releaseLock();
  }
}

/** Escrita sem chave de idempotência recusada por token vencido, com a sessão já renovada:
 * nada foi repetido, o formulário continua preenchido e a pessoa envia de novo. Não pede
 * nova entrada (`exigeNovoAcesso` falso) nem é resultado incerto. */
export const CODIGO_SESSAO_RENOVADA = 'sessao_renovada';

export function mensagemFalha(erro: unknown): string {
  if (erro instanceof FalhaApi && erro.codigo === CODIGO_SESSAO_RENOVADA)
    return 'Sua sessão foi renovada, envie de novo.';
  if (erro instanceof FalhaApi && Object.hasOwn(mensagensErro, erro.codigo)) {
    return mensagensErro[erro.codigo as keyof typeof mensagensErro];
  }
  return 'Serviço indisponível. Tente novamente em alguns instantes.';
}

/** Recusa de permissão com a sessão viva: o servidor respondeu `sem_permissao`, não
 * `nao_autenticado`. Continua dentro de `exigeNovoAcesso` para que as 53 leituras que
 * dependem disso sigam limpando o conteúdo negado — o que muda é só quem decide expulsar. */
export function semPermissao(erro: unknown): boolean {
  return erro instanceof FalhaApi && erro.status === 403 && !erro.exigeReautenticacao;
}

export function exigeNovoAcesso(erro: unknown): boolean {
  return (
    erro instanceof FalhaApi &&
    (erro.exigeReautenticacao || erro.status === 401 || erro.status === 403)
  );
}

export function resultadoIncerto(erro: unknown): boolean {
  return (
    !(erro instanceof FalhaApi) ||
    erro.status === 0 ||
    erro.status === 408 ||
    erro.status === 429 ||
    erro.status >= 500
  );
}

/* Leituras guardadas em memória por outros módulos (hoje só `web/consultas.ts`) se
 * registram aqui para serem esquecidas junto com a sessão. O registro existe para o cache
 * não entrar no caminho crítico: este módulo é carregado na abertura, o cache só com a
 * tela que o usa. Quem não registrou nada não tem nada guardado. */
const esquecimentos = new Set<() => void>();

/** Registra o que precisa ser apagado sempre que a sessão desta página é descartada. */
export function aoEsquecerSessao(esquecer: () => void): void {
  esquecimentos.add(esquecer);
}

function esquecerLeituras(): void {
  for (const esquecer of esquecimentos) esquecer();
}

/** Uma instância por página. Credenciais e respostas nunca entram em armazenamento ou logs. */
/* Consulta de sessão disparada por `abertura.ts` antes deste pacote (carregamento progressivo,
 * Orca 29). É adotada UMA vez, pela primeira consulta de sessão da página, e só se o caminho, o
 * modo e o fluxo forem os que esta consulta usaria agora e em até 15 s; em qualquer outro caso é
 * descartada e a consulta sai normalmente. A resposta passa por toda a validação de `#enviar`. */
const SESSAO_ANTECIPADA = Symbol.for('ffcm.sessao-antecipada');
const PRAZO_SESSAO_ANTECIPADA_MS = 15_000;

function descartarSessaoAntecipada(): void {
  delete (globalThis as Record<symbol, unknown>)[SESSAO_ANTECIPADA];
}

function adotarSessaoAntecipada(
  caminho: string,
  fluxo: string | null,
): Promise<Response> | undefined {
  const registro = (globalThis as Record<symbol, unknown>)[SESSAO_ANTECIPADA];
  if (!registro || typeof registro !== 'object') return undefined;
  descartarSessaoAntecipada();
  const {
    caminho: pedido,
    modo,
    fluxo: enviado,
    criada,
    resposta,
  } = registro as Record<string, unknown>;
  let modoAtual: string | null;
  try {
    modoAtual = sessionStorage.getItem('modo-acesso');
  } catch {
    return undefined;
  }
  if (
    pedido !== caminho ||
    !fluxo ||
    enviado !== fluxo ||
    modo !== modoAtual ||
    typeof criada !== 'number' ||
    Date.now() - criada > PRAZO_SESSAO_ANTECIPADA_MS ||
    !(resposta instanceof Promise)
  )
    return undefined;
  return resposta as Promise<Response>;
}

export type EventoFotoPropria = 'alterada' | 'sessao_recusada';

export class ClienteFFCM {
  #sessionId: string | null = null;
  #usuarioId: string | null = null;
  #familiaConta = false;
  // Contador de respostas da interface; não é credencial nem geração de sessão.
  #revisao = 0;
  #tentativaEntrada = 0;
  #saindo = false;
  /* Leitura antecipada (diagnóstico de carregamento de 01/12/2026, F1): enquanto
   * `/api/sessao` não responde, um GET pode sair com o id que a aba já guardou. O id não
   * autoriza nada sozinho — o servidor confere cookie e `x-sessao` juntos — e a resposta só é
   * entregue depois da confirmação, se a sessão confirmada for a mesma do pedido. */
  #presumida: string | null = null;
  #confirmacao: Promise<void> | null = null;
  #vinculosPaciente = new Map<string, { pacienteId: string; sessionId: string }>();
  #vinculosContato = new Map<string, { pacienteId: string; sessionId: string }>();
  #vinculosAnamnese = new Map<string, { pacienteId: string; sessionId: string }>();
  #ouvintesFotoPropria = new Set<(evento: EventoFotoPropria) => void>();
  #geracaoFotos = 0;
  #recusaFotos: { usuario_id: string; session_id: string } | null = null;

  #notificarFotoPropria(evento: EventoFotoPropria): void {
    for (const notificar of this.#ouvintesFotoPropria) notificar(evento);
  }

  #recusarFotosDaSessao(): void {
    const identidade = this.identidadeAtual();
    if (!identidade) return;
    const jaRecusada =
      this.#recusaFotos?.usuario_id === identidade.usuario_id &&
      this.#recusaFotos.session_id === identidade.session_id;
    // Outra recusa invalida as confirmações pendentes mesmo com as fotos já bloqueadas.
    this.#geracaoFotos += 1;
    this.#recusaFotos = identidade;
    if (!jaRecusada) this.#notificarFotoPropria('sessao_recusada');
  }

  /** Renovação com alvo explícito, para a aba que ainda não confirmou a sessão. Consultas de
   * sessão simultâneas compartilham a mesma renovação (um giro só do refresh). */
  #renovacaoAlvo: Promise<boolean> | null = null;
  #renovarParaAlvo(alvo: string): Promise<boolean> {
    this.#renovacaoAlvo ??= this.#enviar('renovarAcesso', {}, { protegido: true, sessaoAlvo: alvo })
      .then((r) => r.renovado)
      .catch(() => false)
      .finally(() => {
        this.#renovacaoAlvo = null;
      });
    return this.#renovacaoAlvo;
  }

  readonly #renovador = new RenovadorSessao(
    () => this.#enviar('renovarAcesso', {}, { protegido: true }),
    (erro) => {
      if (!exigeNovoAcesso(erro)) return false;
      this.#recusarFotosDaSessao();
      return true;
    },
  );

  constructor(private readonly aoConfirmarMudancaDeAcesso?: (pacienteId: string) => void) {
    renovadorDaPagina = this.#renovador;
  }

  limpar(): void {
    this.#renovador.parar();
    descartarSessaoAntecipada();
    this.#sessionId = null;
    this.#usuarioId = null;
    this.#recusaFotos = null;
    this.#familiaConta = false;
    this.#saindo = false;
    this.#revisao += 1;
    try {
      sessionStorage.removeItem('sessao-google');
    } catch {
      /* Sem armazenamento não há id guardado. */
    }
    esquecerLeituras();
  }

  /** O id de sessão que esta aba guardou para o modo de acesso atual, antes de qualquer
   *  confirmação. Serve só para endereçar `x-sessao`; nunca é tratado como sessão válida. */
  sessaoPresumida(): string | null {
    try {
      const modo = sessionStorage.getItem('modo-acesso');
      const chave =
        modo === 'google'
          ? 'sessao-google'
          : modo === 'interno'
            ? 'sessao-interno'
            : modo === 'tecnica'
              ? 'sessao-tecnica'
              : modo === 'familiar'
                ? 'sessao-familiar'
                : null;
      const id = chave ? sessionStorage.getItem(chave) : null;
      return id && UUID.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  /** Dispara um GET protegido durante a confirmação da sessão, com o id presumido. Devolve
   *  `null` quando não há confirmação em curso, quando a sessão já está confirmada ou quando a
   *  aba não guardou id. A resposta espera a confirmação: sessão diferente, recusa ou nova
   *  entrada no meio do caminho viram `nao_autenticado`, e nada do pedido chega à tela. */
  anteciparLeitura<T>(ler: () => Promise<T>): Promise<T> | null {
    if (this.#sessionId || !this.#confirmacao || this.#saindo) return null;
    const presumida = this.sessaoPresumida();
    if (!presumida) return null;
    this.#presumida = presumida;
    try {
      return ler();
    } finally {
      this.#presumida = null;
    }
  }

  async #enviar<R extends Rota>(
    rota: R,
    entrada: unknown = {},
    opcoes: {
      chave?: string;
      protegido?: boolean;
      encerramento?: boolean;
      pacienteId?: string;
      acessoId?: string;
      parametros?: Readonly<Record<string, string>>;
      fluxoEntrada?: string;
      /** Só `renovarAcesso` antes da confirmação: o id que a aba guardou. */
      sessaoAlvo?: string;
      sinal?: AbortSignal | undefined;
      respostaDireta?: boolean;
      aoReceberDataHttp?: (data: string | null) => void;
      aoLerMetadados?: (headers: Headers) => void;
    } = {},
  ): Promise<Dados<R>> {
    const revisao = this.#revisao;
    const sessaoConfirmada = this.#sessionId;
    const contrato =
      rota === 'listarCasos'
        ? await contratoListaCasos()
        : rota === 'abrirTelaLista'
          ? await contratoTelaLista()
          : rota === 'consultarDistribuicaoEtapas'
            ? await contratoDistribuicaoEtapas()
            : rotas[rota as keyof typeof rotas];
    opcoes.sinal?.throwIfAborted();
    if (revisao !== this.#revisao) throw new FalhaApi('nao_autenticado', 401);
    // A busca de Casos envia o termo no corpo. Ela continua sujeita às
    // garantias de uma leitura confirmada, sem aceitar sessão presumida.
    const mutacaoProtegida =
      opcoes.protegido &&
      contrato.metodo !== 'GET' &&
      rota !== 'listarCasos' &&
      rota !== 'abrirTelaLista' &&
      rota !== 'buscarGlobal';
    const falhaRespostaInvalida = (status: number): FalhaApi => {
      if (mutacaoProtegida)
        return new FalhaApi('servico_indisponivel', 0, status === 401 || status === 403);
      return new FalhaApi('servico_indisponivel', status);
    };
    const validada = contrato.entrada.safeParse(entrada);
    if (!validada.success) throw new FalhaApi('entrada_invalida', 422);
    // Só GET protegido pode sair com o id presumido, e só dentro de `anteciparLeitura`.
    const antecipada =
      opcoes.protegido && contrato.metodo === 'GET' && !sessaoConfirmada ? this.#presumida : null;
    const confirmacao = antecipada ? this.#confirmacao : null;
    const alvoRenovacao =
      rota === 'renovarAcesso' &&
      !sessaoConfirmada &&
      opcoes.sessaoAlvo &&
      UUID.test(opcoes.sessaoAlvo)
        ? opcoes.sessaoAlvo
        : null;
    const sessionId = sessaoConfirmada ?? antecipada ?? alvoRenovacao;
    const conferirGeracao = () => {
      if (
        revisao !== this.#revisao ||
        (opcoes.protegido && !alvoRenovacao && sessionId !== this.#sessionId)
      ) {
        if (mutacaoProtegida) throw new FalhaApi('servico_indisponivel');
        throw new FalhaApi('nao_autenticado', 401);
      }
    };
    let caminho: string = contrato.caminho;
    if (caminho.includes(':paciente_id')) {
      const parametros = contratosRotas.consultarAnamnese.parametros.safeParse({
        paciente_id: opcoes.pacienteId,
      });
      if (!parametros.success) throw new FalhaApi('entrada_invalida', 422);
      caminho = caminho.replace(':paciente_id', encodeURIComponent(parametros.data.paciente_id));
    }
    if (rota === 'revogarAcessoPaciente') {
      const parametros = contratosRotas.revogarAcessoPaciente.parametros.safeParse({
        paciente_id: opcoes.pacienteId,
        acesso_id: opcoes.acessoId,
      });
      if (!parametros.success) throw new FalhaApi('entrada_invalida', 422);
      caminho = caminho.replace(':acesso_id', encodeURIComponent(parametros.data.acesso_id));
    }
    for (const [nome, valor] of Object.entries(opcoes.parametros ?? {})) {
      if (!uuidSchema.safeParse(valor).success) throw new FalhaApi('entrada_invalida', 422);
      caminho = caminho.replace(`:${nome}`, encodeURIComponent(valor));
    }
    // Rota com marcador nunca sai literal: parâmetro novo sem substituição falha aqui,
    // em vez de pedir `/:paciente_id/...` ao servidor.
    if (/\/:[a-z_]+/.test(caminho)) throw new FalhaApi('entrada_invalida', 422);
    const url = new URL(caminho, window.location.origin);
    const headers = new Headers({ Accept: 'application/json' });
    if (rota === 'consultarAvisosFamilia' || rota === 'marcarAvisoFamilia')
      headers.set('x-ffcm-avisos-plano', '1');
    if (opcoes.protegido) {
      if (!sessionId || (this.#saindo && !opcoes.encerramento))
        throw new FalhaApi('nao_autenticado', 401);
      // Compara o alvo com o cookie atual no servidor; nunca concede autorização.
      headers.set('x-sessao', sessionId);
    }
    if (rota === 'entrarInterno' || rota === 'entrarTecnico' || rota === 'entrarFamiliar') {
      if (!opcoes.fluxoEntrada || !/^[A-Za-z0-9_-]{22}$/.test(opcoes.fluxoEntrada))
        throw new FalhaApi('nao_autenticado', 401);
      headers.set('x-fluxo', opcoes.fluxoEntrada);
    } else {
      let fluxo: string | null;
      let modo: string | null;
      try {
        modo = sessionStorage.getItem('modo-acesso');
        fluxo = sessionStorage.getItem(
          modo === 'familiar' || modo === 'saindo-familiar'
            ? 'fluxo-familiar'
            : modo === 'interno' || modo === 'saindo-interno'
              ? 'fluxo-interno'
              : modo === 'tecnica' || modo === 'saindo-tecnica'
                ? 'fluxo-tecnico'
                : 'fluxo-google',
        );
      } catch {
        throw new FalhaApi('nao_autenticado', 401);
      }
      const google = modo === 'google' || (opcoes.encerramento && modo === 'saindo-google');
      const interno = modo === 'interno' || (opcoes.encerramento && modo === 'saindo-interno');
      const tecnica = modo === 'tecnica' || (opcoes.encerramento && modo === 'saindo-tecnica');
      const familiar = modo === 'familiar' || (opcoes.encerramento && modo === 'saindo-familiar');
      const rotaFamiliar =
        rota === 'sessaoFamiliar' ||
        rota === 'sairFamiliar' ||
        rota === 'listarPacientesFamiliar' ||
        rota === 'consultarPacienteFamiliar' ||
        rota === 'consultarCadastroFamilia' ||
        rota === 'alterarCadastroFamilia' ||
        rota === 'consultarContatosFamilia' ||
        rota === 'operarContatoFamilia' ||
        rota === 'consultarCadastroRelatoPortal' ||
        rota === 'operarCadastroRelatoPortal' ||
        rota === 'consultarPortalFamilia' ||
        rota === 'consultarAvisosFamilia' ||
        rota === 'recibosAcesso' ||
        rota === 'pedirAcesso' ||
        rota === 'consultarCirculo' ||
        rota === 'registrarRelacao' ||
        rota === 'consultarRedeFamilia' ||
        rota === 'relatorioMensalFamilia' ||
        rota === 'marcarAvisoFamilia' ||
        rota === 'consultarProgressoFamilia' ||
        rota === 'consultarAcompanhamentoFamilia' ||
        rota === 'pedirRemarcacaoFamilia' ||
        rota === 'consultarUltimoTurnoCompartilhado' ||
        rota === 'marcarPortalFamilia';
      // O tour de primeiro acesso (J13) atende qualquer perfil, inclusive a família.
      // Os avisos no aparelho (item 36) também, para a família inscrever e sair do aparelho.
      const rotaTour =
        rota === 'consultarTour' || rota === 'marcarTour' || rota === 'avisosAparelho';
      // A renovação do token (item 32) vale para a sessão familiar dedicada também.
      // A sondagem da 2A serve ao Portal (família) e ao painel do CM; não traz dado do caso.
      if (
        familiar &&
        !rotaFamiliar &&
        !rotaTour &&
        rota !== 'buscarGlobal' &&
        rota !== 'renovarAcesso' &&
        rota !== 'disponibilidadeRelatoPortal'
      )
        throw new FalhaApi('servico_indisponivel', 503);
      if (
        (!google && !interno && !tecnica && !familiar) ||
        (!familiar && !((interno || google) && this.#familiaConta) && rotaFamiliar)
      )
        throw new FalhaApi('nao_autenticado', 401);
      if (!fluxo || !/^[A-Za-z0-9_-]{22}$/.test(fluxo)) throw new FalhaApi('nao_autenticado', 401);
      headers.set('x-fluxo', fluxo);
    }
    if (rota === 'conectarAgendaImportacao') headers.set('x-ffcm-agenda-importacao', '1');
    if (opcoes.chave) headers.set('x-chave-idempotencia', opcoes.chave);
    let corpo: string | undefined;
    if (contrato.metodo === 'GET') {
      for (const [campo, valor] of Object.entries(validada.data)) {
        if (valor === undefined) continue;
        // Os filtros da carteira viajam achatados como `filtro_<nome>`, porque é assim que
        // o servidor os lê e os assina; serializar o objeto inteiro mandaria um valor que
        // nenhum dos dois lados entende.
        if (campo === 'filtros' && valor !== null && typeof valor === 'object') {
          for (const [nome, escolha] of Object.entries(valor as Record<string, unknown>)) {
            if (escolha !== undefined) url.searchParams.set(`filtro_${nome}`, String(escolha));
          }
          continue;
        }
        url.searchParams.set(campo, String(valor));
      }
    } else if (rota === 'marcarPortalFamilia') {
      // O #178 recebe o corte na URL. O vínculo e a identidade vêm da sessão.
      if (!('corte' in validada.data) || typeof validada.data.corte !== 'string')
        throw new FalhaApi('entrada_invalida', 422);
      url.searchParams.set('corte', validada.data.corte);
    } else {
      headers.set('Content-Type', 'application/json');
      if (rota === 'marcarAvisoFamilia' && 'cursor' in validada.data) {
        const { cursor, ...aviso } = validada.data;
        if (typeof cursor === 'string') url.searchParams.set('cursor', cursor);
        corpo = JSON.stringify(aviso);
      } else corpo = JSON.stringify(validada.data);
    }
    let resposta: Response;
    let envelope: unknown;
    const prazo = AbortSignal.timeout(20_000);
    const sinal = opcoes.sinal ? AbortSignal.any([prazo, opcoes.sinal]) : prazo;
    opcoes.sinal?.throwIfAborted();
    // A consulta de sessão pode já ter saído em `abertura.ts`, antes deste pacote ser avaliado.
    const sessaoAntecipada =
      rota === 'sessaoAtual' || rota === 'sessaoFamiliar'
        ? adotarSessaoAntecipada(url.pathname, headers.get('x-fluxo'))
        : undefined;
    const enviar = () =>
      buscarComVersaoFront(url, {
        method: contrato.metodo,
        headers,
        body: corpo,
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: sinal,
      });
    const alteraCookies =
      rota === 'entrarInterno' ||
      rota === 'entrarTecnico' ||
      rota === 'entrarFamiliar' ||
      rota === 'renovarAcesso' ||
      rota === 'sairSessao' ||
      rota === 'sairFamiliar';
    const buscar = () => {
      if (!alteraCookies) return enviar();
      if (!navigator.locks) {
        // Compatibilidade de clientes sem a API. O servidor ainda valida o alvo e o orçamento.
        return enviar();
      }
      return navigator.locks.request('ffcm-cookies-sessao', { signal: sinal }, () => {
        conferirGeracao();
        headers.set('x-ffcm-cookies-coordenados', '1');
        return enviar();
      });
    };
    const escrita =
      contrato.metodo !== 'GET' &&
      rota !== 'listarCasos' &&
      rota !== 'abrirTelaLista' &&
      rota !== 'buscarGlobal';
    const escritaRenovavel =
      escrita &&
      renovacaoLigada() &&
      opcoes.protegido &&
      !opcoes.encerramento &&
      rota !== 'renovarAcesso' &&
      sessaoConfirmada !== null;
    // Item 32 (decisão de 06/12/2026, ninguém perde o que digitou): escrita com o token perto
    // de vencer espera a renovação antes de sair.
    if (escritaRenovavel) {
      await this.#renovador.garantirAntesDeEscrever();
      opcoes.sinal?.throwIfAborted();
    }
    const enviadoEm = Date.now();
    try {
      resposta = sessaoAntecipada ? observarVersaoFront(await sessaoAntecipada) : await buscar();
    } catch {
      opcoes.sinal?.throwIfAborted();
      throw new FalhaApi('servico_indisponivel', 0, false, true);
    }
    // Item 32: pedido recusado com a sessão confirmada pode ser token vencido. Renova uma vez
    // (compartilhada entre pedidos). Leitura repete UMA vez. Escrita repete UMA vez só com
    // chave de idempotência (o servidor devolve o resultado já gravado, sem duplicar); sem
    // chave, não repete e avisa para enviar de novo, sem tirar a pessoa da tela.
    if (
      resposta.status === 401 &&
      renovacaoLigada() &&
      opcoes.protegido &&
      !opcoes.encerramento &&
      !sessaoAntecipada &&
      !confirmacao &&
      sessaoConfirmada !== null &&
      sessaoConfirmada === this.#sessionId &&
      rota !== 'renovarAcesso'
    ) {
      const renovacao = await this.#renovador.renovarAoRecusar(enviadoEm);
      if (escrita && renovacao === 'renovada' && revisao === this.#revisao && !opcoes.chave) {
        if (resposta.body) void resposta.body.cancel().catch(() => undefined);
        throw new FalhaApi(CODIGO_SESSAO_RENOVADA, 428);
      }
      if (renovacao === 'renovada' && revisao === this.#revisao) {
        if (resposta.body) void resposta.body.cancel().catch(() => undefined);
        try {
          resposta = await buscar();
        } catch {
          opcoes.sinal?.throwIfAborted();
          throw new FalhaApi('servico_indisponivel', 0, false, true);
        }
      }
    }
    // A resposta antecipada espera a sessão: sem confirmação do MESMO id, `conferirGeracao`
    // recusa abaixo, porque `#sessionId` continua vazio ou é outro.
    if (confirmacao) await confirmacao;
    try {
      opcoes.sinal?.throwIfAborted();
      conferirGeracao();
    } catch (erro) {
      if (resposta.body) void resposta.body.cancel().catch(() => undefined);
      throw erro;
    }
    if (resposta.ok) opcoes.aoReceberDataHttp?.(resposta.headers.get('date'));
    // 202 confirma apenas aceitação, não conclusão da mutação.
    if (opcoes.protegido && contrato.metodo !== 'GET' && resposta.status === 202) {
      if (resposta.body) void resposta.body.cancel().catch(() => undefined);
      throw new FalhaApi('servico_indisponivel');
    }
    if (!resposta.headers.get('content-type')?.includes('application/json')) {
      if (resposta.body) void resposta.body.cancel().catch(() => undefined);
      throw falhaRespostaInvalida(resposta.ok ? 0 : resposta.status);
    }
    try {
      envelope = await lerJsonLimitado(resposta, sinal);
    } catch {
      opcoes.sinal?.throwIfAborted();
      conferirGeracao();
      throw falhaRespostaInvalida(resposta.ok ? 0 : resposta.status);
    }
    // Resposta atrasada não pode restaurar uma sessão ou tela já descartada.
    opcoes.sinal?.throwIfAborted();
    conferirGeracao();
    if (!resposta.ok) {
      const falha = erroRespostaSchema.safeParse(envelope);
      if (!falha.success) throw falhaRespostaInvalida(resposta.status);
      if (mutacaoProtegida && statusErroHttp[falha.data.erro.codigo] !== resposta.status)
        throw falhaRespostaInvalida(resposta.status);
      throw new FalhaApi(falha.data.erro.codigo, resposta.status);
    }
    if (opcoes.respostaDireta) {
      const resultado = contrato.saida.safeParse(envelope);
      if (!resultado.success) throw new FalhaApi('servico_indisponivel');
      return resultado.data as Dados<R>;
    }
    const resultado = sucessoRespostaSchema(contrato.saida).safeParse(envelope);
    if (!resultado.success) throw new FalhaApi('servico_indisponivel');
    opcoes.aoLerMetadados?.(resposta.headers);
    return resultado.data.dados as Dados<R>;
  }

  async entrar(email: string, senha: string): Promise<Dados<'sessaoAtual'>> {
    return this.#entrar(email, senha, 'tecnica');
  }

  async entrarInterno(
    email: string,
    senha: string,
    convite?: ProvaConviteFamiliar,
    confirmarCaso?: (pacienteId: string) => void,
    novaSenha?: string,
  ): Promise<Dados<'sessaoAtual'>> {
    return this.#entrar(email, senha, 'interno', convite, confirmarCaso, novaSenha);
  }

  async entrarFamiliar(
    email: string,
    senha: string,
    convite?: ProvaConviteFamiliar,
    confirmarCaso?: (pacienteId: string) => void,
  ): Promise<Dados<'sessaoFamiliar'>> {
    return this.#entrar(email, senha, 'familiar', convite, confirmarCaso);
  }

  async #entrar(
    email: string,
    senha: string,
    modo: 'tecnica' | 'familiar' | 'interno',
    convite?: ProvaConviteFamiliar,
    confirmarCaso?: (pacienteId: string) => void,
    novaSenha?: string,
  ): Promise<Dados<'sessaoAtual'>> {
    const tentativa = ++this.#tentativaEntrada;
    this.limpar();
    try {
      sessionStorage.setItem('modo-acesso', 'bloqueada');
      sessionStorage.removeItem('fluxo-google');
      sessionStorage.removeItem('sessao-tecnica');
      sessionStorage.removeItem('sessao-interno');
      sessionStorage.removeItem('sessao-google');
      sessionStorage.removeItem('fluxo-interno');
      sessionStorage.removeItem('fluxo-familiar');
      sessionStorage.removeItem('sessao-familiar');
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const fluxo = btoa(String.fromCharCode(...bytes))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replaceAll('=', '');
      const chaveFluxo =
        modo === 'interno'
          ? 'fluxo-interno'
          : modo === 'tecnica'
            ? 'fluxo-tecnico'
            : 'fluxo-familiar';
      sessionStorage.setItem(chaveFluxo, fluxo);
      if (sessionStorage.getItem(chaveFluxo) !== fluxo) throw new Error();
      let casoDoConvite: string | null = null;
      const entrada = await this.#enviar(
        modo === 'interno'
          ? 'entrarInterno'
          : modo === 'tecnica'
            ? 'entrarTecnico'
            : 'entrarFamiliar',
        {
          email,
          senha,
          ...(convite ? { convite } : {}),
          ...(modo === 'interno' && novaSenha !== undefined ? { nova_senha: novaSenha } : {}),
        },
        {
          fluxoEntrada: fluxo,
          aoLerMetadados: (cabecalhos) => {
            casoDoConvite = cabecalhos.get('x-ffcm-caso-convite');
          },
        },
      );
      sessionStorage.setItem('modo-acesso', modo);
      this.#familiaConta = entrada.usuario.perfil === 'familia';
      // Consulta independente confirma concessão e perfil atuais; não confia só no login.
      const sessaoConfirmada = await this.#consultarSessao(entrada, modo === 'familiar');
      const destino = uuidSchema.safeParse(casoDoConvite);
      if (convite && sessaoConfirmada.usuario.perfil === 'familia' && destino.success)
        confirmarCaso?.(destino.data);
      return sessaoConfirmada;
    } catch (erro) {
      try {
        if (tentativa === this.#tentativaEntrada) {
          // `bloqueada` continua: sem entrada concluída não há sessão, e afrouxar isso é
          // justamente o que deixaria uma sessão ambígua passar por válida. O que sai são as
          // marcas da tentativa que falhou — não valem mais, e deixá-las para trás atrapalha a
          // próxima entrada (smoke de 13/11/2026: sobrou `fluxo-google` órfão de uma tentativa
          // abandonada). A entrada pelo Google segue se recuperando sozinha: o envio do
          // formulário grava um fluxo novo.
          sessionStorage.setItem('modo-acesso', 'bloqueada');
          sessionStorage.removeItem('fluxo-tecnico');
          sessionStorage.removeItem('fluxo-familiar');
          sessionStorage.removeItem('sessao-tecnica');
          sessionStorage.removeItem('sessao-interno');
          sessionStorage.removeItem('fluxo-interno');
          sessionStorage.removeItem('sessao-familiar');
        }
      } catch {
        /* falha fechada */
      }
      throw erro;
    }
  }

  async consultarSessao(sinal?: AbortSignal): Promise<Dados<'sessaoAtual'>> {
    let familiar: boolean;
    try {
      familiar = sessionStorage.getItem('modo-acesso') === 'familiar';
    } catch {
      throw new FalhaApi('nao_autenticado', 401);
    }
    return this.#consultarSessao(undefined, familiar, sinal);
  }

  async consultarSessaoFamiliar(): Promise<Dados<'sessaoFamiliar'>> {
    return this.#consultarSessao(undefined, true);
  }

  async #consultarSessao(
    entrada?: Dados<'sessaoAtual'>,
    familiar = false,
    sinal?: AbortSignal,
  ): Promise<Dados<'sessaoAtual'>> {
    if (this.#saindo) throw new FalhaApi('nao_autenticado', 401);
    let confirmar = () => {};
    const confirmacao = new Promise<void>((resolver) => {
      confirmar = resolver;
    });
    this.#confirmacao = confirmacao;
    try {
      return await this.#confirmarSessao(entrada, familiar, sinal);
    } finally {
      if (this.#confirmacao === confirmacao) this.#confirmacao = null;
      confirmar();
    }
  }

  async #confirmarSessao(
    entrada: Dados<'sessaoAtual'> | undefined,
    familiar: boolean,
    sinal?: AbortSignal,
  ): Promise<Dados<'sessaoAtual'>> {
    const revisao = this.#revisao;
    const anterior = this.#sessionId;
    const geracaoFotos = this.#geracaoFotos;
    let modo: string | null;
    let esperada: string | null;
    try {
      modo = sessionStorage.getItem('modo-acesso');
      esperada = sessionStorage.getItem(
        modo === 'interno' ? 'sessao-interno' : familiar ? 'sessao-familiar' : 'sessao-tecnica',
      );
    } catch {
      throw new FalhaApi('nao_autenticado', 401);
    }
    if (
      (familiar ? modo !== 'familiar' : modo === 'familiar') ||
      ((modo === 'interno' || modo === 'tecnica' || modo === 'familiar') && !entrada && !esperada)
    )
      throw new FalhaApi('nao_autenticado', 401);
    let atual: Dados<'sessaoAtual'>;
    const consultar = () =>
      this.#enviar(familiar ? 'sessaoFamiliar' : 'sessaoAtual', {}, { sinal });
    try {
      try {
        atual = await consultar();
      } catch (erro) {
        // Item 32: aba reaberta depois do `exp`. Uma renovação com o id que a aba guardou
        // e uma nova consulta; o servidor confere o id contra o token do cookie.
        const alvo = anterior ?? this.sessaoPresumida();
        if (
          !(erro instanceof FalhaApi && erro.status === 401) ||
          !renovacaoLigada() ||
          entrada ||
          !alvo ||
          revisao !== this.#revisao ||
          this.#saindo ||
          !(await this.#renovarParaAlvo(alvo)) ||
          revisao !== this.#revisao
        )
          throw erro;
        atual = await consultar();
      }
    } catch (erro) {
      if (
        erro instanceof FalhaApi &&
        (erro.status === 401 || erro.status === 403) &&
        revisao === this.#revisao &&
        !this.#saindo
      )
        this.limpar();
      throw erro;
    }
    if (revisao !== this.#revisao) throw new FalhaApi('nao_autenticado', 401);
    if (
      !atual.usuario.ativo ||
      ((modo === 'interno' || modo === 'tecnica' || modo === 'familiar') &&
        !entrada &&
        atual.session_id !== esperada) ||
      (entrada &&
        (atual.session_id !== entrada.session_id || atual.usuario.id !== entrada.usuario.id)) ||
      (anterior && (atual.session_id !== anterior || atual.usuario.id !== this.#usuarioId))
    ) {
      this.limpar();
      throw new FalhaApi('nao_autenticado', 401);
    }
    if ((modo === 'interno' || modo === 'tecnica' || modo === 'familiar') && entrada) {
      try {
        const chaveSessao =
          modo === 'interno' ? 'sessao-interno' : familiar ? 'sessao-familiar' : 'sessao-tecnica';
        sessionStorage.setItem(chaveSessao, atual.session_id);
        if (sessionStorage.getItem(chaveSessao) !== atual.session_id) throw new Error();
      } catch {
        this.limpar();
        throw new FalhaApi('nao_autenticado', 401);
      }
    }
    if (modo === 'google') {
      // Como nos outros modos, a aba guarda o id para endereçar `x-sessao` na próxima
      // abertura (leitura antecipada). Não é credencial: sem o cookie da sessão o servidor
      // recusa. Sai em `limpar()` (recusa, nova entrada, troca de identidade) e na saída.
      try {
        sessionStorage.setItem('sessao-google', atual.session_id);
      } catch {
        /* Sem armazenamento a próxima abertura apenas não antecipa. */
      }
    }
    this.#familiaConta = atual.usuario.perfil === 'familia';
    const novaSessao = this.#sessionId !== atual.session_id;
    this.#sessionId = atual.session_id;
    this.#usuarioId = atual.usuario.id;
    if (renovacaoLigada() && (novaSessao || !this.#renovador.ativo)) this.#renovador.iniciar();
    if (
      geracaoFotos === this.#geracaoFotos &&
      this.#recusaFotos?.usuario_id === atual.usuario.id &&
      this.#recusaFotos.session_id === atual.session_id
    ) {
      this.#recusaFotos = null;
      this.#notificarFotoPropria('alterada');
    }
    return atual;
  }

  listarPacientes(
    cursor?: string,
    filtros?: FiltrosCarteira,
    sinal?: AbortSignal,
  ): Promise<Dados<'listarPacientes'>> {
    let familiar: boolean;
    try {
      familiar = sessionStorage.getItem('modo-acesso') === 'familiar' || this.#familiaConta;
    } catch {
      throw new FalhaApi('nao_autenticado', 401);
    }
    const recorte = filtros && Object.keys(filtros).length > 0 ? { filtros } : {};
    return this.#enviar(
      familiar ? 'listarPacientesFamiliar' : 'listarPacientes',
      { limite: 25, ...(cursor ? { cursor } : {}), ...recorte },
      { protegido: true, sinal },
    );
  }

  listarCasos(entrada: ConsultaListaCasos, sinal: AbortSignal) {
    return this.#enviar('listarCasos', entrada, { protegido: true, sinal });
  }

  consultarAtencaoOperacao(consulta: ConsultaAtencao, sinal: AbortSignal) {
    return this.#enviar('consultarAtencaoOperacao', consulta, { protegido: true, sinal });
  }

  consultarIndicadoresOperacao(sinal: AbortSignal) {
    return this.#enviar('consultarIndicadoresOperacao', {}, { protegido: true, sinal });
  }

  consultarDistribuicaoEtapas(sinal: AbortSignal) {
    return this.#enviar('consultarDistribuicaoEtapas', {}, { protegido: true, sinal });
  }

  operarImportacaoAgenda(entrada: PedidoImportacaoAgenda, sinal: AbortSignal) {
    return this.#enviar('agendaImportacao', entrada, {
      protegido: true,
      respostaDireta: true,
      sinal,
    });
  }

  conectarAgendaImportacao(sinal: AbortSignal) {
    return this.#enviar(
      'conectarAgendaImportacao',
      {},
      { protegido: true, respostaDireta: true, sinal },
    );
  }

  consultarAgendaOperacao(filtros: FiltrosAgendaOperacao, sinal: AbortSignal) {
    return this.#enviar('consultarAgendaOperacao', filtros, { protegido: true, sinal });
  }

  consultarCompromissosCaso(filtros: FiltrosCompromissosCaso, sinal: AbortSignal) {
    return this.#enviar('consultarCompromissosCaso', filtros, { protegido: true, sinal });
  }

  criarCompromissoCaso(entrada: CriarCompromissoCaso) {
    return this.#enviar('criarCompromissoCaso', entrada, { protegido: true });
  }

  alterarCompromissoCaso(compromissoId: string, entrada: AlterarCompromissoCaso) {
    return this.#enviar('alterarCompromissoCaso', entrada, {
      protegido: true,
      parametros: { compromisso_id: compromissoId },
    });
  }

  consultarRemarcacoes(sinal: AbortSignal) {
    return this.#enviar('consultarRemarcacoes', {}, { protegido: true, sinal });
  }

  decidirRemarcacao(pedidoId: string, entrada: DecidirRemarcacao) {
    return this.#enviar('decidirRemarcacao', entrada, {
      protegido: true,
      parametros: { pedido_id: pedidoId },
    });
  }

  pedirRemarcacaoFamilia(pacienteId: string, compromissoId: string, entrada: PedirRemarcacao) {
    return this.#enviar('pedirRemarcacaoFamilia', entrada, {
      protegido: true,
      pacienteId,
      parametros: { compromisso_id: compromissoId },
    });
  }

  /** J4a: casos do Case Manager por atenção; com `paciente_id`, só o papel naquele caso. */
  consultarMeusCasos(consulta: ConsultaMeusCasos, sinal: AbortSignal) {
    return this.#enviar('consultarMeusCasos', consulta, { protegido: true, sinal });
  }

  /** bff-lista: primeira dobra da Lista em um pedido (página, resumo e distribuição). 404 é o
   * interruptor sem o perfil; quem chama decide a reserva pelas rotas atuais. */
  async abrirTelaLista(entrada: ConsultaTelaLista, sinal: AbortSignal) {
    let horaHttp: { utc: number; recebidaEm: number } | undefined;
    const dados = await this.#enviar('abrirTelaLista', entrada, {
      protegido: true,
      sinal,
      aoReceberDataHttp: (data) => {
        const utc = Date.parse(data ?? '');
        if (Number.isFinite(utc)) horaHttp = { utc, recebidaEm: performance.now() };
      },
    });
    return { dados, horaHttp };
  }

  async consultarResumoCarteira(sinal: AbortSignal) {
    let horaHttp: { utc: number; recebidaEm: number } | undefined;
    const dados = await this.#enviar(
      'consultarResumoCarteira',
      {},
      {
        protegido: true,
        sinal,
        aoReceberDataHttp: (data) => {
          const utc = Date.parse(data ?? '');
          if (Number.isFinite(utc)) horaHttp = { utc, recebidaEm: performance.now() };
        },
      },
    );
    return { dados, horaHttp };
  }

  async confirmarVinculoPaciente(pacienteId: string, sinal: AbortSignal) {
    const vinculo = await this.#enviar(
      'confirmarVinculoPaciente',
      {},
      { protegido: true, pacienteId, sinal },
    );
    if (vinculo.paciente_id.toLowerCase() !== pacienteId.toLowerCase())
      throw new FalhaApi('servico_indisponivel');
    return vinculo;
  }

  consultarEtapaDaEquipe(pacienteId: string, sinal: AbortSignal) {
    return this.#enviar('etapaDaEquipe', {}, { protegido: true, pacienteId, sinal });
  }

  consultarAndamentoDoCaso(pacienteId: string, sinal: AbortSignal) {
    return this.#enviar('andamentoDoCaso', {}, { protegido: true, pacienteId, sinal });
  }

  consultarHistoricoDaEtapa(pacienteId: string, antes: number | undefined, sinal: AbortSignal) {
    const pagina = antes === undefined ? {} : { antes_da_versao: String(antes) };
    return this.#enviar('historicoDaEtapa', pagina, { protegido: true, pacienteId, sinal });
  }

  async registrarEtapa(
    pacienteId: string,
    entrada: z.input<typeof registrarEtapaCasoSchema>,
    chave: string,
    sinal: AbortSignal,
  ) {
    if (!chaveIdempotenciaSchema.safeParse(chave).success)
      throw new FalhaApi('entrada_invalida', 422);
    const resultado = await this.#enviar('registrarEtapa', entrada, {
      protegido: true,
      pacienteId,
      chave,
      sinal,
    });
    if (resultado.etapa !== entrada.etapa || resultado.versao !== entrada.versao_esperada + 1)
      throw new FalhaApi('servico_indisponivel');
    return resultado;
  }

  listarVinculosProfissionais(pacienteId: string, cursor?: string) {
    return this.#enviar('listarVinculosProfissionais', cursor ? { cursor } : {}, {
      protegido: true,
      pacienteId,
    });
  }

  /** J4b: profissionais ativos para o CM responsável escolher; o banco confere a alçada. */
  listarEquipeCatalogo(pacienteId: string) {
    return this.#enviar('listarEquipeCatalogo', {}, { protegido: true, pacienteId });
  }

  disponibilidadeEdicao(sinal?: AbortSignal) {
    return this.#enviar('disponibilidadeEdicao', {}, { protegido: true, sinal });
  }

  disponibilidadeSubstituicao(sinal?: AbortSignal) {
    return this.#enviar('disponibilidadeSubstituicao', {}, { protegido: true, sinal });
  }

  conexaoAgenda(sinal: AbortSignal) {
    return this.#enviar('conexaoAgenda', {}, { protegido: true, respostaDireta: true, sinal });
  }

  compromissosAgenda(inicio: string, fim: string, sinal: AbortSignal) {
    return this.#enviar(
      'compromissosAgenda',
      { inicio, fim },
      { protegido: true, respostaDireta: true, sinal },
    );
  }

  listarProfissionais(cursor?: string): Promise<Dados<'listarConcessoes'>> {
    return this.#enviar(
      'listarConcessoes',
      { limite: 25, ...(cursor ? { cursor } : {}) },
      { protegido: true },
    );
  }

  criarConcessaoEquipe(
    entrada: CriarConcessaoEquipe,
    chave: string,
    reserva: { reserva_id: string; geracao_reserva: number },
  ) {
    if (!chaveIdempotenciaSchema.safeParse(chave).success)
      return Promise.reject(new FalhaApi('entrada_invalida', 422));
    return this.#enviar('criarConcessao', { entrada, ...reserva }, { protegido: true, chave });
  }

  consultarBarreiraEquipe() {
    return this.#enviar('consultarBarreiraEquipe', {}, { protegido: true });
  }
  reservarBarreiraEquipe(entrada: { epoca: number; reserva_id: string }) {
    return this.#enviar('reservarBarreiraEquipe', entrada, { protegido: true });
  }
  encerrarBarreiraEquipe(entrada: {
    epoca: number;
    reserva_id: string | null;
    comando_id: string;
  }) {
    return this.#enviar('encerrarBarreiraEquipe', entrada, { protegido: true });
  }
  reconhecerBarreiraEquipe(entrada: { comando_id: string }) {
    return this.#enviar('reconhecerBarreiraEquipe', entrada, { protegido: true });
  }

  consultarPacienteFamiliar(
    pacienteId: string,
    sinal?: AbortSignal,
  ): Promise<Dados<'consultarPacienteFamiliar'>> {
    return this.#enviar('consultarPacienteFamiliar', {}, { protegido: true, pacienteId, sinal });
  }

  consultarCadastroFamilia(pacienteId: string, sinal?: AbortSignal) {
    return this.#enviar('consultarCadastroFamilia', {}, { protegido: true, pacienteId, sinal });
  }

  alterarCadastroFamilia(pacienteId: string, entrada: AlterarCadastroFamilia, sinal?: AbortSignal) {
    return this.#enviar('alterarCadastroFamilia', entrada, { protegido: true, pacienteId, sinal });
  }

  consultarContatosFamilia(pacienteId: string, sinal?: AbortSignal) {
    return this.#enviar('consultarContatosFamilia', {}, { protegido: true, pacienteId, sinal });
  }

  operarContatoFamilia(pacienteId: string, entrada: ComandoContatoFamilia, sinal?: AbortSignal) {
    return this.#enviar('operarContatoFamilia', entrada, { protegido: true, pacienteId, sinal });
  }

  consultarAlteracoesContatosFamilia(pacienteId: string, sinal?: AbortSignal) {
    return this.#enviar(
      'consultarAlteracoesContatosFamilia',
      {},
      {
        protegido: true,
        pacienteId,
        sinal,
      },
    );
  }

  desfazerContatoFamilia(pacienteId: string, entrada: DesfazerContatoFamilia, sinal?: AbortSignal) {
    return this.#enviar('desfazerContatoFamilia', entrada, { protegido: true, pacienteId, sinal });
  }

  consultarAlteracoesFamilia(pacienteId: string, sinal?: AbortSignal) {
    return this.#enviar('consultarAlteracoesFamilia', {}, { protegido: true, pacienteId, sinal });
  }

  desfazerAlteracaoFamilia(
    pacienteId: string,
    entrada: DesfazerAlteracaoFamilia,
    sinal?: AbortSignal,
  ) {
    return this.#enviar('desfazerAlteracaoFamilia', entrada, {
      protegido: true,
      pacienteId,
      sinal,
    });
  }

  consultarCadastroRelatoPortal(pacienteId: string, sinal?: AbortSignal) {
    return this.#enviar(
      'consultarCadastroRelatoPortal',
      {},
      { protegido: true, pacienteId, sinal },
    );
  }

  operarCadastroRelatoPortal(
    pacienteId: string,
    entrada: ComandoCadastroRelatoPortal,
    sinal?: AbortSignal,
  ) {
    return this.#enviar('operarCadastroRelatoPortal', entrada, {
      protegido: true,
      pacienteId,
      sinal,
    });
  }

  /** Decide se alguma interface da 2A pode montar. Falha fechada: 404 (entrada desligada) e
   * qualquer outra falha devolvem `false`, sem tratar como perda de acesso. */
  async disponibilidadeRelatoPortal(sinal?: AbortSignal): Promise<boolean> {
    try {
      return (
        (await this.#enviar('disponibilidadeRelatoPortal', {}, { protegido: true, sinal }))
          .disponivel === true
      );
    } catch {
      return false;
    }
  }

  async lerOriginalRelatoPortal(pacienteId: string, relatoId: string, sinal?: AbortSignal) {
    const relato = await this.#enviar(
      'lerOriginalRelatoPortal',
      {},
      {
        protegido: true,
        pacienteId,
        parametros: { relato_id: relatoId },
        sinal,
      },
    );
    if (relato.paciente_id !== pacienteId.toLowerCase() || relato.id !== relatoId.toLowerCase()) {
      throw new FalhaApi('servico_indisponivel');
    }
    return relato;
  }

  listarRelatosPortal(pacienteId: string, sinal?: AbortSignal) {
    return this.#enviar('listarRelatosPortal', {}, { protegido: true, pacienteId, sinal });
  }

  async lerRelatoParaIncorporar(pacienteId: string, relatoId: string, sinal?: AbortSignal) {
    const lido = await this.#enviar(
      'lerRelatoParaIncorporar',
      {},
      { protegido: true, pacienteId, parametros: { relato_id: relatoId }, sinal },
    );
    if (
      lido.relato.paciente_id !== pacienteId.toLowerCase() ||
      lido.relato.id !== relatoId.toLowerCase()
    )
      throw new FalhaApi('servico_indisponivel');
    return lido;
  }

  incorporarRelatoPortal(pacienteId: string, relatoId: string, sinal?: AbortSignal) {
    return this.#enviar(
      'incorporarRelatoPortal',
      {},
      { protegido: true, pacienteId, parametros: { relato_id: relatoId }, sinal },
    );
  }

  consultarRetratoEquipe(pacienteId: string, sinal: AbortSignal) {
    return this.#enviar('consultarRetratoEquipe', {}, { protegido: true, pacienteId, sinal });
  }

  servicoFotoPerfil(alvo: AlvoFotoPerfil) {
    const inicial = this.identidadeAtual();
    const revisao = this.#revisao;
    const mesmaSessao = () => {
      const atual = this.identidadeAtual();
      return (
        revisao === this.#revisao &&
        inicial !== null &&
        inicial.usuario_id === atual?.usuario_id &&
        inicial.session_id === atual.session_id
      );
    };
    const conferir = (geracaoFotos: number) => {
      const recusa = this.#recusaFotos;
      if (
        !mesmaSessao() ||
        geracaoFotos !== this.#geracaoFotos ||
        (recusa &&
          recusa.usuario_id === inicial?.usuario_id &&
          recusa.session_id === inicial.session_id)
      )
        throw new FalhaApi('nao_autenticado', 401);
    };
    const propagarRecusa = (erro: unknown): never => {
      if (mesmaSessao() && exigeNovoAcesso(erro) && !semPermissao(erro)) {
        this.#recusarFotosDaSessao();
      }
      throw erro;
    };
    const parametros =
      alvo.escopo === 'paciente'
        ? { pacienteId: alvo.id }
        : alvo.escopo === 'equipe'
          ? { parametros: { usuario_id: alvo.id } }
          : {};
    const leitura =
      alvo.escopo === 'paciente'
        ? 'lerFotoPaciente'
        : alvo.escopo === 'equipe'
          ? 'lerFotoEquipe'
          : 'lerFotoPropria';
    const escrita =
      alvo.escopo === 'paciente'
        ? 'gravarFotoPaciente'
        : alvo.escopo === 'equipe'
          ? 'gravarFotoEquipe'
          : 'gravarFotoPropria';
    return {
      ler: async (sinal: AbortSignal) => {
        const geracaoFotos = this.#geracaoFotos;
        conferir(geracaoFotos);
        const resultado = await this.#enviar(
          leitura,
          {},
          { ...parametros, protegido: true, sinal },
        ).catch(propagarRecusa);
        conferir(geracaoFotos);
        return resultado;
      },
      gravar: async (entrada: GravarFotoPerfil, sinal: AbortSignal) => {
        const geracaoFotos = this.#geracaoFotos;
        conferir(geracaoFotos);
        const resultado = await this.#enviar(escrita, entrada, {
          ...parametros,
          protegido: true,
          sinal,
          chave: entrada.operacao_id,
        }).catch(propagarRecusa);
        conferir(geracaoFotos);
        if (
          alvo.escopo === 'propria' ||
          (alvo.escopo === 'equipe' && alvo.id === inicial?.usuario_id)
        ) {
          this.#notificarFotoPropria('alterada');
        }
        return resultado;
      },
      aoAlterarFotoPropria: (notificar: (evento: EventoFotoPropria) => void) => {
        const ouvinte = (evento: EventoFotoPropria) => {
          if (mesmaSessao()) notificar(evento);
        };
        this.#ouvintesFotoPropria.add(ouvinte);
        return () => {
          this.#ouvintesFotoPropria.delete(ouvinte);
        };
      },
    };
  }

  consultarTelaFicha(pacienteId: string, sinal: AbortSignal) {
    return this.#enviar('consultarTelaFicha', {}, { protegido: true, pacienteId, sinal });
  }

  consultarBlocosFicha(
    pacienteId: string,
    nomes: readonly NomeBlocoSobDemanda[],
    sinal: AbortSignal,
  ) {
    return this.#enviar(
      'consultarBlocosFicha',
      { nomes: nomes.join(',') },
      { protegido: true, pacienteId, sinal },
    );
  }

  consultarRelatosEquipe(pacienteId: string, sinal: AbortSignal) {
    return this.#enviar('consultarRelatosEquipe', {}, { protegido: true, pacienteId, sinal });
  }

  async consultarAcompanhamentoFamilia(pacienteId: string, sinal: AbortSignal) {
    const dados = await this.#enviar(
      'consultarAcompanhamentoFamilia',
      {},
      {
        protegido: true,
        pacienteId,
        sinal,
      },
    );
    if (dados.paciente_id !== pacienteId) throw new FalhaApi('servico_indisponivel');
    return dados;
  }

  async consultarUltimoTurnoCompartilhado(pacienteId: string, sinal: AbortSignal) {
    const { dados } = await this.#enviar(
      'consultarUltimoTurnoCompartilhado',
      {},
      {
        protegido: true,
        pacienteId,
        sinal,
        respostaDireta: true,
      },
    );
    return dados;
  }

  async consultarPortalFamilia(pacienteId: string, sinal: AbortSignal, cursor?: string) {
    const feed = await this.#enviar(
      'consultarPortalFamilia',
      cursor === undefined ? {} : { cursor },
      { protegido: true, pacienteId, sinal },
    );
    if (feed.paciente_id !== pacienteId) throw new FalhaApi('servico_indisponivel');
    return feed;
  }

  async marcarPortalFamilia(pacienteId: string, corte: string, sinal: AbortSignal) {
    const marca = await this.#enviar(
      'marcarPortalFamilia',
      { corte },
      {
        protegido: true,
        pacienteId,
        sinal,
      },
    );
    if (marca.paciente_id !== pacienteId) throw new FalhaApi('servico_indisponivel');
    return marca;
  }

  avisosAparelho(pedido: PedidoAvisosAparelho, sinal?: AbortSignal): Promise<EstadoAvisosAparelho> {
    return this.#enviar('avisosAparelho', pedido, { protegido: true, sinal });
  }

  consultarTour(sinal?: AbortSignal): Promise<EstadoTour> {
    return this.#enviar('consultarTour', {}, { protegido: true, sinal });
  }

  marcarTour(acao: MarcarTour['acao'], sinal?: AbortSignal): Promise<EstadoTour> {
    return this.#enviar('marcarTour', { acao }, { protegido: true, sinal });
  }

  consultarAvisosFamilia(
    pacienteId: string,
    cursor: CursorAvisosFamilia | null,
    sinal: AbortSignal,
  ) {
    return this.#enviar(
      'consultarAvisosFamilia',
      cursor ? { cursor: JSON.stringify(cursor) } : {},
      { protegido: true, pacienteId, sinal },
    );
  }

  pedidosFamilia(pacienteId: string, sinal: AbortSignal, email?: string) {
    const opcoes = { protegido: true, pacienteId, sinal } as const;
    return email === undefined
      ? this.#enviar('recibosAcesso', {}, opcoes)
      : this.#enviar('pedirAcesso', { email }, opcoes);
  }
  pedidosEquipe(pacienteId: string, sinal: AbortSignal, decisao?: Decisao) {
    const opcoes = { protegido: true, pacienteId, sinal } as const;
    return decisao
      ? this.#enviar('decidirAcesso', decisao, opcoes)
      : this.#enviar('filaAcesso', {}, opcoes);
  }
  consultarCirculo(pacienteId: string, sinal: AbortSignal, cursor?: string) {
    return this.#enviar('consultarCirculo', { cursor }, { protegido: true, pacienteId, sinal });
  }
  registrarRelacao(pacienteId: string, entrada: Relacao, sinal: AbortSignal) {
    return this.#enviar('registrarRelacao', entrada, { protegido: true, pacienteId, sinal });
  }
  consultarCirculoEquipe(pacienteId: string, sinal: AbortSignal, cursor?: string) {
    return this.#enviar(
      'consultarCirculoEquipe',
      { cursor },
      { protegido: true, pacienteId, sinal },
    );
  }
  consultarRedeFamilia(pacienteId: string, sinal: AbortSignal) {
    return this.#enviar('consultarRedeFamilia', {}, { protegido: true, pacienteId, sinal });
  }

  marcarAvisoFamilia(
    pacienteId: string,
    aviso: MarcarAvisoFamilia,
    cursor: CursorAvisosFamilia | null,
    sinal: AbortSignal,
  ) {
    return this.#enviar(
      'marcarAvisoFamilia',
      { ...aviso, ...(cursor && { cursor: JSON.stringify(cursor) }) },
      { protegido: true, pacienteId, sinal },
    );
  }

  consultarPaciente(pacienteId: string, sinal?: AbortSignal): Promise<Dados<'consultarPaciente'>> {
    return this.#enviar('consultarPaciente', {}, { protegido: true, pacienteId, sinal });
  }

  consultarPendenciasDoCaso(pacienteId: string, sinal: AbortSignal) {
    return this.#enviar('consultarPendenciasDoCaso', {}, { protegido: true, pacienteId, sinal });
  }

  atualizarPaciente(
    pacienteId: string,
    entrada: AtualizarPaciente,
    chave: string,
  ): Promise<Dados<'atualizarPaciente'>> {
    if (!chaveIdempotenciaSchema.safeParse(chave).success)
      return Promise.reject(new FalhaApi('entrada_invalida', 422));
    if (!this.#sessionId) return Promise.reject(new FalhaApi('nao_autenticado', 401));
    const vinculo = this.#vinculosPaciente.get(chave);
    if (vinculo && (vinculo.pacienteId !== pacienteId || vinculo.sessionId !== this.#sessionId))
      return Promise.reject(new FalhaApi('nao_autenticado', 401));
    this.#vinculosPaciente.set(chave, { pacienteId, sessionId: this.#sessionId });
    return this.#enviar('atualizarPaciente', entrada, { protegido: true, pacienteId, chave });
  }

  criarContato(
    pacienteId: string,
    entrada: ReturnType<typeof novoContatoSchema.parse>,
    chave: string,
    reserva: { reserva_id: string; geracao_reserva: number },
  ): Promise<Dados<'criarContato'>> {
    if (!chaveIdempotenciaSchema.safeParse(chave).success)
      return Promise.reject(new FalhaApi('entrada_invalida', 422));
    if (!this.#sessionId) return Promise.reject(new FalhaApi('nao_autenticado', 401));
    const vinculo = this.#vinculosContato.get(chave);
    if (vinculo && (vinculo.pacienteId !== pacienteId || vinculo.sessionId !== this.#sessionId))
      return Promise.reject(new FalhaApi('nao_autenticado', 401));
    this.#vinculosContato.set(chave, { pacienteId, sessionId: this.#sessionId });
    return this.#enviar(
      'criarContato',
      { entrada, ...reserva },
      { protegido: true, pacienteId, chave },
    );
  }

  async criarAcessoPaciente(
    pacienteId: string,
    entrada: { acesso_id: string; usuario_id: string; motivo: string },
    chave: string,
    reserva: { reserva_id: string; geracao_reserva: number },
  ) {
    const acesso = await this.#enviar(
      'criarAcessoPaciente',
      { entrada, ...reserva },
      { protegido: true, pacienteId, chave },
    );
    if (acesso.id.toLowerCase() === entrada.acesso_id.toLowerCase())
      this.aoConfirmarMudancaDeAcesso?.(pacienteId);
    return acesso;
  }
  async revogarAcessoPaciente(
    pacienteId: string,
    acessoId: string,
    entrada: { versao_esperada: number; motivo: string },
    chave: string,
    reserva: { reserva_id: string; geracao_reserva: number },
  ) {
    const acesso = await this.#enviar(
      'revogarAcessoPaciente',
      { entrada, ...reserva },
      {
        protegido: true,
        pacienteId,
        acessoId,
        chave,
      },
    );
    if (acesso.id.toLowerCase() === acessoId.toLowerCase())
      this.aoConfirmarMudancaDeAcesso?.(pacienteId);
    return acesso;
  }
  consultarBarreiraTarefa() {
    return this.#enviar('consultarBarreiraTarefa', {}, { protegido: true });
  }
  reservarBarreiraTarefa(entrada: {
    epoca: number;
    reserva_id: string;
    paciente_id: string;
    tarefa_id: string;
    versao_esperada: number;
  }) {
    return this.#enviar('reservarBarreiraTarefa', entrada, { protegido: true });
  }
  encerrarBarreiraTarefa(entrada: {
    epoca: number;
    reserva_id: string | null;
    comando_id: string;
  }) {
    return this.#enviar('encerrarBarreiraTarefa', entrada, { protegido: true });
  }
  reconhecerBarreiraTarefa(entrada: { comando_id: string }) {
    return this.#enviar('reconhecerBarreiraTarefa', entrada, { protegido: true });
  }
  async consultarBarreiraAcesso() {
    const resposta = await this.#enviar('consultarBarreiraAcesso', {}, { protegido: true });
    const recibo = resposta.resultado_pendente;
    if (recibo?.resultado === 'confirmada') this.aoConfirmarMudancaDeAcesso?.(recibo.paciente_id);
    return resposta;
  }
  reservarBarreiraAcesso(
    entrada:
      | { epoca: number; reserva_id: string; paciente_id: string; acao: 'conceder' }
      | {
          epoca: number;
          reserva_id: string;
          paciente_id: string;
          acao: 'revogar';
          acesso_id: string;
          versao_esperada: number;
        },
  ) {
    return this.#enviar('reservarBarreiraAcesso', entrada, { protegido: true });
  }
  encerrarBarreiraAcesso(entrada: {
    epoca: number;
    reserva_id: string | null;
    comando_id: string;
  }) {
    return this.#enviar('encerrarBarreiraAcesso', entrada, { protegido: true });
  }
  reconhecerBarreiraAcesso(entrada: { comando_id: string }) {
    return this.#enviar('reconhecerBarreiraAcesso', entrada, { protegido: true });
  }

  disponibilidadeHistoricoAnamnese() {
    return this.#enviar('disponibilidadeHistoricoAnamnese', {}, { protegido: true });
  }

  consultarAnamnese(pacienteId: string, sinal?: AbortSignal): Promise<Dados<'consultarAnamnese'>> {
    return this.#enviar('consultarAnamnese', {}, { protegido: true, pacienteId, sinal });
  }

  async consultarAnamneseParaFicha(pacienteId: string, sinal?: AbortSignal) {
    // Resposta legada só autoriza a leitura quando o próprio vínculo já foi provado.
    let podeEditar = true;
    let faixa: FaixaEtariaAnamnese | null = null;
    const dados = await this.#enviar(
      'consultarAnamnese',
      {},
      {
        protegido: true,
        pacienteId,
        sinal,
        aoLerMetadados: (headers) => {
          podeEditar = headers.get('x-ffcm-anamnese-edicao') !== 'false';
          const lida = faixaEtariaAnamneseSchema.safeParse(headers.get('x-ffcm-anamnese-faixa'));
          faixa = lida.success ? lida.data : null;
        },
      },
    );
    return { dados, podeEditar, faixa };
  }

  consultarHistoricoAnamnese(pacienteId: string, antesVersao?: number) {
    return this.#enviar(
      'consultarHistoricoAnamnese',
      antesVersao === undefined ? {} : { antes_versao: antesVersao },
      { protegido: true, pacienteId },
    );
  }

  operarPreAnamnese(pacienteId: string, entrada: PedidoPreAnamneseCm, sinal?: AbortSignal) {
    return this.#enviar('preAnamneseCm', entrada, {
      protegido: true,
      pacienteId,
      sinal,
      ...(entrada.acao === 'revisar' ? { chave: crypto.randomUUID() } : {}),
    });
  }

  salvarAnamnese(
    pacienteId: string,
    entrada: SalvarAnamnese,
    chave: string,
  ): Promise<Dados<'salvarAnamnese'>> {
    if (!chaveIdempotenciaSchema.safeParse(chave).success)
      return Promise.reject(new FalhaApi('entrada_invalida', 422));
    if (!this.#sessionId) return Promise.reject(new FalhaApi('nao_autenticado', 401));
    const vinculo = this.#vinculosAnamnese.get(chave);
    if (vinculo && (vinculo.pacienteId !== pacienteId || vinculo.sessionId !== this.#sessionId))
      return Promise.reject(new FalhaApi('nao_autenticado', 401));
    this.#vinculosAnamnese.set(chave, { pacienteId, sessionId: this.#sessionId });
    return this.#enviar('salvarAnamnese', entrada, { protegido: true, pacienteId, chave });
  }

  criarPaciente(
    entrada: CriarPaciente,
    chave: string,
    reserva: { reserva_id: string; geracao_reserva: number },
  ): Promise<Dados<'criarPaciente'>> {
    if (!chaveIdempotenciaSchema.safeParse(chave).success)
      return Promise.reject(new FalhaApi('entrada_invalida', 422));
    return this.#enviar('criarPaciente', { entrada, ...reserva }, { chave, protegido: true });
  }

  consultarBarreira(): Promise<Dados<'consultarBarreira'>> {
    return this.#enviar('consultarBarreira', {}, { protegido: true });
  }

  reservarBarreira(entrada: { epoca: number; reserva_id: string }): Promise<
    Dados<'reservarBarreira'>
  > {
    return this.#enviar('reservarBarreira', entrada, { protegido: true });
  }

  encerrarBarreira(entrada: {
    epoca: number;
    reserva_id: string | null;
    comando_id: string;
  }): Promise<Dados<'encerrarBarreira'>> {
    return this.#enviar('encerrarBarreira', entrada, { protegido: true });
  }

  reconhecerBarreira(entrada: { comando_id: string }): Promise<Dados<'reconhecerBarreira'>> {
    return this.#enviar('reconhecerBarreira', entrada, { protegido: true });
  }

  registrarContatoCoordenacao(
    pacienteId: string,
    entrada: EntradaContato,
    chave: string,
    sinal: AbortSignal,
  ) {
    return this.#enviar('registrarContatoCoordenacao', entrada, {
      protegido: true,
      pacienteId,
      chave,
      sinal,
    });
  }

  consultarResponsaveisTarefas(pacienteId: string, sinal?: AbortSignal) {
    return this.#enviar('consultarResponsaveisTarefas', {}, { protegido: true, pacienteId, sinal });
  }

  atribuirTarefa(pacienteId: string, entrada: AtribuirTarefa, sinal?: AbortSignal) {
    return this.#enviar('atribuirTarefa', entrada, { protegido: true, pacienteId, sinal });
  }

  consultarMinhasTarefas(sinal?: AbortSignal) {
    return this.#enviar('consultarMinhasTarefas', {}, { protegido: true, sinal });
  }

  consultarComplexidadeCaso(pacienteId: string, sinal: AbortSignal) {
    return this.#enviar('consultarComplexidadeCaso', {}, { protegido: true, pacienteId, sinal });
  }

  classificarComplexidadeCaso(
    pacienteId: string,
    entrada: ClassificarComplexidade,
    sinal: AbortSignal,
  ) {
    return this.#enviar('classificarComplexidadeCaso', entrada, {
      protegido: true,
      pacienteId,
      sinal,
    });
  }

  listarModelosPlano(sinal?: AbortSignal) {
    return this.#enviar('listarModelosPlano', {}, { protegido: true, sinal });
  }

  gravarModeloPlano(comando: ComandoModeloPlano) {
    return this.#enviar('gravarModeloPlano', comando, { protegido: true });
  }

  rascunharModeloPlano(
    pacienteId: string,
    modelo: { id: string; versao: number },
    sinal?: AbortSignal,
  ) {
    return this.#enviar('rascunharModeloPlano', modelo, { protegido: true, pacienteId, sinal });
  }

  buscarGlobal(consulta: ConsultaBusca, sinal: AbortSignal) {
    return this.#enviar('buscarGlobal', consulta, { protegido: true, sinal });
  }

  consultarRevisaoPlano(pacienteId: string, sinal?: AbortSignal) {
    return this.#enviar('consultarRevisaoPlano', {}, { protegido: true, pacienteId, sinal });
  }

  gravarRevisaoPlano(pacienteId: string, entrada: ComandoRevisaoPlano, sinal?: AbortSignal) {
    return this.#enviar('gravarRevisaoPlano', entrada, { protegido: true, pacienteId, sinal });
  }

  consultarProgressoObjetivos(pacienteId: string, familia: boolean, sinal?: AbortSignal) {
    return this.#enviar(
      familia ? 'consultarProgressoFamilia' : 'consultarProgressoObjetivos',
      {},
      {
        protegido: true,
        pacienteId,
        sinal,
      },
    );
  }

  registrarProgressoObjetivos(
    pacienteId: string,
    entrada: ComandoProgressoObjetivos,
    sinal?: AbortSignal,
  ) {
    return this.#enviar('registrarProgressoObjetivos', entrada, {
      protegido: true,
      pacienteId,
      sinal,
    });
  }

  lembretesRevisaoPlano(sinal?: AbortSignal) {
    return this.#enviar('lembretesRevisaoPlano', {}, { protegido: true, sinal });
  }

  listarRelatorioMensal(pacienteId: string, sinal?: AbortSignal) {
    return this.#enviar('listarRelatorioMensal', {}, { protegido: true, pacienteId, sinal });
  }

  gravarRelatorioMensal(pacienteId: string, entrada: ComandoRelatorioMensal, sinal?: AbortSignal) {
    return this.#enviar('gravarRelatorioMensal', entrada, { protegido: true, pacienteId, sinal });
  }

  lembretesRelatorioMensal(sinal?: AbortSignal) {
    return this.#enviar('lembretesRelatorioMensal', {}, { protegido: true, sinal });
  }

  relatorioMensalFamilia(pacienteId: string, sinal?: AbortSignal) {
    return this.#enviar('relatorioMensalFamilia', {}, { protegido: true, pacienteId, sinal });
  }

  identidadeAtual(): { usuario_id: string; session_id: string } | null {
    return this.#usuarioId && this.#sessionId && !this.#saindo
      ? { usuario_id: this.#usuarioId, session_id: this.#sessionId }
      : null;
  }

  consultarBarreiraContato() {
    return this.#enviar('consultarBarreiraContato', {}, { protegido: true });
  }
  reservarBarreiraContato(entrada: { epoca: number; reserva_id: string; paciente_id: string }) {
    return this.#enviar('reservarBarreiraContato', entrada, { protegido: true });
  }
  encerrarBarreiraContato(entrada: {
    epoca: number;
    reserva_id: string | null;
    comando_id: string;
  }) {
    return this.#enviar('encerrarBarreiraContato', entrada, { protegido: true });
  }
  reconhecerBarreiraContato(entrada: { comando_id: string }) {
    return this.#enviar('reconhecerBarreiraContato', entrada, { protegido: true });
  }

  async sair(): Promise<Dados<'sairSessao'>> {
    let familiar: boolean;
    try {
      const modo = sessionStorage.getItem('modo-acesso');
      familiar = modo === 'familiar' || modo === 'saindo-familiar';
    } catch {
      throw new FalhaApi('nao_autenticado', 401);
    }
    return this.#sair(familiar);
  }

  async sairFamiliar(): Promise<Dados<'sairFamiliar'>> {
    return this.#sair(true);
  }

  async #sair(familiar: boolean): Promise<Dados<'sairSessao'>> {
    // A saída começou: nada lido por esta sessão continua em memória — nem se uma guarda
    // abaixo recusar, nem se o servidor não confirmar e a pessoa precisar tentar de novo.
    esquecerLeituras();
    if (!this.#sessionId) throw new FalhaApi('nao_autenticado', 401);
    try {
      const modo = sessionStorage.getItem('modo-acesso');
      if (
        familiar
          ? modo === 'familiar'
          : modo === 'google' || modo === 'tecnica' || modo === 'interno'
      )
        sessionStorage.setItem('modo-acesso', `saindo-${modo}`);
      else if (
        familiar
          ? modo !== 'saindo-familiar'
          : modo !== 'saindo-google' && modo !== 'saindo-tecnica' && modo !== 'saindo-interno'
      )
        throw new Error();
    } catch {
      throw new FalhaApi('nao_autenticado', 401);
    }
    this.#saindo = true;
    this.#revisao += 1;
    // Rede incerta preserva somente o alvo para nova tentativa, sem liberar consultas.
    const enviarSaida = () =>
      this.#enviar(
        familiar ? 'sairFamiliar' : 'sairSessao',
        {},
        {
          protegido: true,
          encerramento: true,
        },
      );
    let resultado: Dados<'sairSessao'>;
    try {
      resultado = await enviarSaida();
    } catch (erro) {
      // Item 32: com o token já vencido, a saída é recusada (401) sem encerrar nada, e a
      // sessão ficaria viva no servidor com o refresh no cookie. Renova uma vez e repete.
      if (
        !renovacaoLigada() ||
        !(erro instanceof FalhaApi && (erro.status === 401 || erro.exigeReautenticacao))
      )
        throw erro;
      // O agendamento não pode girar o mesmo refresh ao mesmo tempo.
      this.#renovador.parar();
      let renovou = false;
      try {
        renovou = (await this.#enviar('renovarAcesso', {}, { protegido: true, encerramento: true }))
          .renovado;
      } catch {
        /* Sessão já encerrada ou serviço fora: devolve a recusa original. */
      }
      if (!renovou) throw erro;
      resultado = await enviarSaida();
    }
    try {
      sessionStorage.setItem('modo-acesso', 'bloqueada');
      sessionStorage.removeItem('fluxo-google');
      sessionStorage.removeItem('sessao-tecnica');
      sessionStorage.removeItem('sessao-interno');
      sessionStorage.removeItem('sessao-google');
      sessionStorage.removeItem('fluxo-interno');
      sessionStorage.removeItem('fluxo-tecnico');
      sessionStorage.removeItem('fluxo-familiar');
      sessionStorage.removeItem('sessao-familiar');
    } catch {
      throw new FalhaApi('nao_autenticado', 401);
    }
    this.limpar();
    return resultado;
  }
}
