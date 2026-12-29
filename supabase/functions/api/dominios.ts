import { caminhoTelaLista } from '../../../packages/contracts/src/tela-lista-caminhos.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import type { CatalogoDeDominios, AtenderDominio } from '../_shared/edge/agregadora.ts';
import type { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';

/** Domínios da agregadora `api` (design E11): um carregador por função de domínio publicada,
 * com especificador literal para que o pacote publicado inclua o código, que só é avaliado no
 * primeiro pedido assinado ao domínio. */

type CriarRotaNetlify = (
  fonte: FonteDeConfiguracao,
  configurar: typeof configurarDependenciasEdge,
) => (request: Request) => Promise<Response>;

/** Domínio cuja função de domínio monta `criarRotaX(fonte, configurarDependenciasEdge)`, sem gate
 * próprio no `index.ts`: a agregadora monta igual. */
async function comRota(
  fonte: FonteDeConfiguracao,
  rota: Promise<CriarRotaNetlify>,
): Promise<AtenderDominio> {
  const [criar, { configurarDependenciasEdge }] = await Promise.all([
    rota,
    import('../_shared/edge/dependencias-edge.ts'),
  ]);
  return criar(fonte, configurarDependenciasEdge);
}

const carregarFinanceiro = (fonte: FonteDeConfiguracao) =>
  comRota(
    fonte,
    import('../../../netlify/functions/_shared/rota-financeiro.ts').then(
      (m) => m.criarRotaFinanceiro,
    ),
  );

/** Um carregador por domínio, com especificador literal para que o pacote publicado o inclua. */
export const dominiosDaApi: CatalogoDeDominios = Object.freeze({
  // Identidade: leitura da sessão (3b) e, desde o lote 7, entrada e saída
  auth: (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-auth.ts').then((m) => m.criarRotaAuth),
    ),
  agenda: async (fonte) => {
    const [{ atenderAgendaOperacao }, { configurarDependenciasEdge }] = await Promise.all([
      import('../../../netlify/functions/_shared/agenda-operacao.ts'),
      import('../_shared/edge/dependencias-edge.ts'),
    ]);
    let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
    return (request) =>
      atenderAgendaOperacao(request, () => {
        dependencias ??= configurarDependenciasEdge(fonte);
        return dependencias;
      });
  },
  // J3 (E12): domínio novo, sem função legada.
  operacao: async (fonte) => {
    const [{ atenderCentralOperacao }, { configurarDependenciasEdge }] = await Promise.all([
      import('../../../netlify/functions/_shared/central-operacao.ts'),
      import('../_shared/edge/dependencias-edge.ts'),
    ]);
    let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
    return (request) =>
      atenderCentralOperacao(request, () => {
        dependencias ??= configurarDependenciasEdge(fonte);
        return dependencias;
      });
  },
  // bff-ficha: telas montadas em um pedido (BFF por tela), sem função legada.
  telas: async (fonte) => {
    const [{ atenderTelaFichaEdge }, { configurarDependenciasEdge }, { decidirServicoAtivo }] =
      await Promise.all([
        import('../../../netlify/functions/_shared/tela-ficha-dependencias.ts'),
        import('../_shared/edge/dependencias-edge.ts'),
        import('../_shared/edge/ambiente-isolate.ts'),
      ]);
    let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
    // bff-lista: a Lista reaproveita a composição de pacientes (autenticação, cofre, projeção).
    let lista: ((request: Request) => Promise<Response>) | undefined;
    return async (request) => {
      if (new URL(request.url).pathname === caminhoTelaLista) {
        lista ??= (
          await import('../../../netlify/functions/_shared/rota-pacientes.ts')
        ).criarRotaPacientes(fonte, configurarDependenciasEdge);
        return lista(request);
      }
      return atenderTelaFichaEdge(
        request,
        () => {
          dependencias ??= configurarDependenciasEdge(fonte);
          return dependencias;
        },
        (pool, chave, variavel) => decidirServicoAtivo(pool, chave, fonte, variavel),
      );
    };
  },
  // J4a (E12): domínio novo, sem função legada.
  'meus-casos': async (fonte) => {
    const [
      { atenderMeusCasos },
      { configurarDependenciasEdge },
      { criarRotaTarefaAtribuicao, ehRotaTarefaAtribuicao },
    ] = await Promise.all([
      import('../../../netlify/functions/_shared/meus-casos.ts'),
      import('../_shared/edge/dependencias-edge.ts'),
      import('./tarefa-atribuicao.ts'),
    ]);
    let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
    // Minhas tarefas (06/12/2026) no mesmo prefixo de Meus casos.
    const minhasTarefas = criarRotaTarefaAtribuicao(fonte);
    return (request) =>
      ehRotaTarefaAtribuicao(request.url)
        ? minhasTarefas(request)
        : atenderMeusCasos(request, () => {
            dependencias ??= configurarDependenciasEdge(fonte);
            return dependencias;
          });
  },
  // J4b (E12): catálogo da Equipe do caso para o CM responsável, sem função legada.
  'equipe-caso': async (fonte) => {
    const [{ atenderEquipeCaso }, { configurarDependenciasEdge }] = await Promise.all([
      import('../../../netlify/functions/_shared/equipe-caso.ts'),
      import('../_shared/edge/dependencias-edge.ts'),
    ]);
    let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
    return (request) =>
      atenderEquipeCaso(request, () => {
        dependencias ??= configurarDependenciasEdge(fonte);
        return dependencias;
      });
  },
  // E12: J5 e J6, servido somente pela agregadora.
  compromissos: async (fonte) => {
    const [{ atenderCompromissosCaso }, { configurarDependenciasEdge }] = await Promise.all([
      import('../../../netlify/functions/_shared/compromissos-caso.ts'),
      import('../_shared/edge/dependencias-edge.ts'),
    ]);
    let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
    return (request) =>
      atenderCompromissosCaso(request, () => {
        dependencias ??= configurarDependenciasEdge(fonte);
        return dependencias;
      });
  },
  // Orca 27 (E12): domínio novo, sem função legada.
  'vinculo-familia': async (fonte) => {
    const [{ atenderVinculoFamilia }, { configurarDependenciasEdge }] = await Promise.all([
      import('../../../netlify/functions/_shared/vinculo-familia.ts'),
      import('../_shared/edge/dependencias-edge.ts'),
    ]);
    let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
    return (request) =>
      atenderVinculoFamilia(request, () => {
        dependencias ??= configurarDependenciasEdge(fonte);
        return dependencias;
      });
  },
  // Lote 1
  'configuracao-sistema': async () => (await import('../configuracao-sistema/rota.ts')).atender,
  'regras-atendimento': async () => (await import('../regras-atendimento/rota.ts')).atender,
  auditoria: async () => (await import('../auditoria/rota.ts')).atender,
  'preautorizacoes-familiares': async () =>
    (await import('../preautorizacoes-familiares/rota.ts')).atender,
  'solicitacoes-titular': async () => (await import('../solicitacoes-titular/rota.ts')).atender,
  // Lote 2
  'barreira-acesso': async () => (await import('../barreira-acesso/rota.ts')).atender,
  'barreira-contato': async () => (await import('../barreira-contato/rota.ts')).atender,
  'barreira-equipe': async () => (await import('../barreira-equipe/rota.ts')).atender,
  'barreira-tarefa': async () => (await import('../barreira-tarefa/rota.ts')).atender,
  'contatos-coordenacao': async (fonte) =>
    (await import('./contatos-coordenacao.ts')).criarRotaContatoCoordenacao(fonte),
  'anotacoes-ajustes': async (fonte) =>
    (await import('./anotacoes-ajustes.ts')).criarRotaAnotacoes(fonte),
  'complexidade-caso': async (fonte) =>
    (await import('./complexidade-caso.ts')).criarRotaComplexidadeCaso(fonte),
  'modelos-plano': async (fonte) =>
    (await import('./modelos-plano.ts')).criarRotaModelosPlano(fonte),
  busca: async (fonte) => (await import('./busca.ts')).criarRotaBusca(fonte),
  'revisao-plano': async (fonte) =>
    (await import('./revisao-plano.ts')).criarRotaRevisaoPlano(fonte),
  // J11 (E12): domínio novo, sem função legada.
  'relatorio-mensal': async (fonte) =>
    (await import('./relatorio-mensal.ts')).criarRotaRelatorioMensal(fonte),
  'progresso-objetivos': async (fonte) =>
    (await import('./progresso-objetivos.ts')).criarRotaProgressoObjetivos(fonte),
  // Item 27 (ecomapa) · E12: rede publicada para a família, domínio exclusivo.
  'pedido-familiar': async (fonte) =>
    (await import('./pedido-familiar.ts')).criarRotaPedidos(fonte),
  'circulo-familiar': async (fonte) =>
    (await import('./circulo-familiar.ts')).criarRotaCirculo(fonte),
  'rede-familia': async (fonte) => (await import('./rede-familia.ts')).criarRotaRedeFamilia(fonte),
  // Lote 3
  plano: async () => (await import('../plano/rota.ts')).atender,
  'aprovador-plano': async () => (await import('../aprovador-plano/rota.ts')).atender,
  'aprovar-objetivo': async () => (await import('../aprovar-objetivo/rota.ts')).atender,
  'campo-extra-plano': async () => (await import('../campo-extra-plano/rota.ts')).atender,
  'habilitacao-plano-crise': async () =>
    (await import('../habilitacao-plano-crise/rota.ts')).atender,
  'plano-crise': async () => (await import('../plano-crise/rota.ts')).atender,
  orientacao: async () => (await import('../orientacao/rota.ts')).atender,
  encaminhamento: async () => (await import('../encaminhamento/rota.ts')).atender,
  'tarefas-cuidado': async () => (await import('../tarefas-cuidado/rota.ts')).atender,
  // Lote 4
  pacientes: async (fonte) => (await import('../pacientes/rota.ts')).criarRotaPacientesEdge(fonte),
  'edicao-paciente': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-edicao-paciente.ts').then(
        (m) => m.criarRotaEdicaoPaciente,
      ),
    ),
  contato: (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-contato.ts').then((m) => m.criarRotaContato),
    ),
  'acesso-paciente': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-acesso-paciente.ts').then(
        (m) => m.criarRotaAcessoPaciente,
      ),
    ),
  'vinculos-profissionais': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-vinculos-profissionais.ts').then(
        (m) => m.criarRotaVinculosProfissionais,
      ),
    ),
  'concessoes-equipe': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-concessoes-equipe.ts').then(
        (m) => m.criarRotaConcessoesEquipe,
      ),
    ),
  'convites-familiares': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-convites-familiares.ts').then(
        (m) => m.criarRotaConvitesFamiliares,
      ),
    ),
  'cancelar-convite-familiar': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-cancelar-convite-familiar.ts').then(
        (m) => m.criarRotaCancelarConviteFamiliar,
      ),
    ),
  'consulta-convite-familiar': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-consulta-convite-familiar.ts').then(
        (m) => m.criarRotaConsultaConviteFamiliar,
      ),
    ),
  // Lote 5
  anamnese: async () => (await import('../anamnese/rota.ts')).atender,
  'pre-anamnese': async (fonte) => (await import('./pre-anamnese.ts')).criarRotaPreAnamnese(fonte),
  'relato-portal-cm': async (fonte) =>
    (await import('./relato-portal-cm.ts')).criarRotaRelatoPortalCm(fonte),
  'contato-familia': async (fonte) =>
    (await import('./contato-familia.ts')).criarRotaContatoFamilia(fonte),
  'cadastro-familia': async (fonte) =>
    (await import('./cadastro-familia.ts')).criarRotaCadastroFamilia(fonte),
  'cadastro-relato-portal': async (fonte) =>
    (await import('./cadastro-relato-portal.ts')).criarRotaCadastroRelatoPortal(fonte),
  diario: async () => (await import('../diario/rota.ts')).atender,
  documentos: async () => (await import('../documentos/rota.ts')).atender,
  'linha-tempo': async () => (await import('../linha-tempo/rota.ts')).atender,
  pendencias: async () => (await import('../pendencias/rota.ts')).atender,
  saude: async () => (await import('../saude/rota.ts')).atender,
  'contexto-cuidado': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-documento-paciente.ts').then(
        (m) => m.criarRotaContextoCuidado,
      ),
    ),
  'rede-cuidado': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-documento-paciente.ts').then(
        (m) => m.criarRotaRedeCuidado,
      ),
    ),
  // Lote 6
  'agenda-google': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-agenda-google.ts').then(
        (m) => m.criarRotaAgendaGoogle,
      ),
    ),
  transcricao: (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-transcricao.ts').then(
        (m) => m.criarRotaTranscricao,
      ),
    ),
  exportacoes: (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-exportacoes.ts').then(
        (m) => m.criarRotaExportacoes,
      ),
    ),
  // Lote 8
  acessos: (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-acessos.ts').then((m) => m.criarRotaAcessos),
    ),
  avisos: (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-avisos.ts').then((m) => m.criarRotaAvisos),
    ),
  // E12: domínio novo, servido somente pela agregadora.
  'avisos-familia': async (fonte) =>
    (
      await import('../../../netlify/functions/_shared/rota-avisos-familia.ts')
    ).criarRotaAvisosFamilia(fonte),
  // E12: domínio novo (J13), servido somente pela agregadora.
  tour: async (fonte) =>
    (await import('../../../netlify/functions/_shared/rota-tour.ts')).criarRotaTour(fonte),
  // E12: domínio novo (item 36), servido somente pela agregadora.
  'avisos-aparelho': async (fonte) =>
    (
      await import('../../../netlify/functions/_shared/rota-avisos-aparelho.ts')
    ).criarRotaAvisosAparelho(fonte),
  'conversao-diario-tarefa': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-conversao-diario-tarefa.ts').then(
        (m) => m.criarRotaConversaoDiarioTarefa,
      ),
    ),
  'estado-emocional': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-estado-emocional.ts').then(
        (m) => m.criarRotaEstadoEmocional,
      ),
    ),
  turnos: (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-turnos.ts').then((m) => m.criarRotaTurnos),
    ),
  'ficha-plantao': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-ficha-plantao.ts').then(
        (m) => m.criarRotaFichaPlantao,
      ),
    ),
  financeiro: carregarFinanceiro,
  'financeiro-notas-fiscais': carregarFinanceiro,
  'papel-declarado': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-papel-declarado.ts').then(
        (m) => m.criarRotaPapelDeclarado,
      ),
    ),
  'realizacao-compromisso': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-realizacao-compromisso.ts').then(
        (m) => m.criarRotaRealizacaoCompromisso,
      ),
    ),
  'segredos-integracoes': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-segredos-integracoes.ts').then(
        (m) => m.criarRotaSegredosIntegracoes,
      ),
    ),
  'substituicao-case-manager': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-substituicao-case-manager.ts').then(
        (m) => m.criarRotaSubstituicaoCaseManager,
      ),
    ),
  'turno-execucao': (fonte) =>
    comRota(
      fonte,
      import('../../../netlify/functions/_shared/rota-turno-execucao.ts').then(
        (m) => m.criarRotaTurnoExecucao,
      ),
    ),
});
