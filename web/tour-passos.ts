import type { Tour } from '../packages/contracts/src/tour.js';

export type PassoTour = { id: string; alvo: string; titulo: string; texto: string };
export type DefinicaoTour = {
  titulo: string;
  /** Destino que apresenta o roteiro completo ao reabrir em Como funciona. */
  entrada: string;
  /** O sinal de que a tela de entrada já renderizou os alvos. */
  pronto: string;
  passos: readonly PassoTour[];
  primeiraAcao: { rotulo: string; hash?: string };
};

const carteira: PassoTour = {
  id: 'carteira',
  alvo: '#nav-carteira',
  titulo: 'Pessoas acompanhadas',
  texto: 'Abra a lista de pessoas para consultar a ficha e as áreas do caso disponíveis para você.',
};
const busca: PassoTour = {
  id: 'busca',
  alvo: '.casca-busca-abrir, .casca-busca-campo',
  titulo: 'Buscar no Francescato',
  texto: 'Use a busca para encontrar um destino ou um item do cuidado que você pode acessar.',
};
const agenda: PassoTour = {
  id: 'agenda',
  alvo: '#nav-agenda',
  titulo: 'Agenda',
  texto: 'Consulte os compromissos e turnos da operação disponíveis para você.',
};
const avisos: PassoTour = {
  id: 'avisos',
  alvo: '#avisos-sino',
  titulo: 'Avisos',
  texto: 'Abra o sino para ler as atualizações enviadas à sua conta.',
};
const ajuda: PassoTour = {
  id: 'ajuda',
  alvo: '#nav-regras, .casca-barra-movel button[aria-controls="patients-sidebar"]',
  titulo: 'Como funciona',
  texto:
    'Encontre as regras do serviço e reveja este tour em Como funciona. No celular, abra o menu Mais para chegar lá.',
};
const fila: PassoTour = {
  id: 'fila',
  alvo: '#home-fila',
  titulo: 'Casos que precisam de atenção',
  texto: 'Consulte o motivo de cada pendência e abra o caso para dar continuidade ao cuidado.',
};

/** J13 (FR-111). Cada passo explica um controle ou área que já existe na interface. */
export const tours: Record<Tour, DefinicaoTour> = {
  administrador: {
    titulo: 'Primeiros passos na coordenação',
    entrada: '#home',
    pronto: '#central-atencao',
    passos: [
      {
        id: 'atencao',
        alvo: '#central-atencao',
        titulo: 'Pedem atenção',
        texto:
          'Veja os casos que precisam de acompanhamento e o motivo de cada alerta. Abra um caso para tratar a pendência.',
      },
      {
        id: 'operacao',
        alvo: '#central-operacao',
        titulo: 'Operação hoje',
        texto: 'Confira os números de casos e turnos e acompanhe a carga de cada Case Manager.',
      },
      carteira,
      {
        id: 'novo-caso',
        alvo: '[data-tour-alvo="novo-caso"]',
        titulo: 'Novo caso',
        texto: 'Cadastre uma pessoa para iniciar o acompanhamento.',
      },
      agenda,
      {
        id: 'administracao',
        alvo: '#nav-administracao, #toggle-sidebar',
        titulo: 'Administração',
        texto:
          'Abra Administração para ajustar configurações e gerenciar acessos. No celular, essa opção fica no menu.',
      },
      ajuda,
    ],
    primeiraAcao: { rotulo: 'Ver os casos em atenção', hash: '#home' },
  },
  case_manager: {
    titulo: 'Primeiros passos como Case Manager',
    entrada: '#home',
    pronto: '#home-fila, #hoje-turno',
    passos: [
      {
        id: 'meus-casos',
        alvo: '#meus-casos-titulo',
        titulo: 'Meus casos',
        texto:
          'Acompanhe os casos sob sua responsabilidade, as revisões do plano e os próximos turnos. A ficha abre pelo nome da pessoa.',
      },
      fila,
      {
        ...carteira,
        texto:
          'Abra a ficha da pessoa para acompanhar o plano, conferir os objetivos e registrar a revisão quando for a hora.',
      },
      agenda,
      avisos,
      busca,
      ajuda,
    ],
    primeiraAcao: { rotulo: 'Abrir pessoas acompanhadas', hash: '#carteira' },
  },
  profissional: {
    titulo: 'Primeiros passos no plantão',
    entrada: '#home',
    pronto: '#hoje-turno, #home-fila',
    passos: [
      {
        id: 'turno',
        alvo: '#hoje-turno',
        titulo: 'Meu turno',
        texto: 'Veja seu plantão de hoje e abra ou retome o turno quando ele estiver disponível.',
      },
      {
        id: 'registro',
        alvo: '#hoje-registro',
        titulo: 'Registrar atendimento',
        texto: 'Escolha a pessoa atendida e registre o que aconteceu durante o cuidado.',
      },
      {
        ...carteira,
        texto:
          'Abra a ficha da pessoa para consultar o plano e registrar a evolução no Diário. Em Meu turno, você abre e encerra o plantão.',
      },
      agenda,
      fila,
      avisos,
      busca,
      ajuda,
    ],
    primeiraAcao: { rotulo: 'Ver pessoas acompanhadas', hash: '#carteira' },
  },
  financeiro: {
    titulo: 'Primeiros passos no financeiro',
    entrada: '#administracao/financeiro/valores',
    pronto: '#tour-financeiro-titulo',
    passos: [
      {
        id: 'financeiro',
        alvo: '#tour-financeiro-titulo',
        titulo: 'Financeiro do cuidado',
        texto: 'Use as abas para consultar registros financeiros e conferir a apuração do cuidado.',
      },
      {
        id: 'mensal',
        alvo: '[data-tour-aba-financeiro="mensal"]',
        titulo: 'Cobranças do mês',
        texto: 'Confira as cobranças da competência e acompanhe o recebimento.',
      },
      {
        id: 'familias',
        alvo: '[data-tour-aba-financeiro="familias"]',
        titulo: 'Extrato da família',
        texto: 'Consulte o histórico financeiro por família.',
      },
      {
        id: 'valores',
        alvo: '[data-tour-aba-financeiro="valores"]',
        titulo: 'Valor por turno',
        texto:
          'Consulte ou registre o valor acordado para um profissional e a data em que ele passa a valer.',
      },
      {
        id: 'despesas',
        alvo: '[data-tour-aba-financeiro="despesas"]',
        titulo: 'Despesas do caso',
        texto:
          'Registre despesas do cuidado e inclua o comprovante. O histórico guarda as correções.',
      },
      {
        id: 'apuracao',
        alvo: '[data-tour-aba-financeiro="apuracao"]',
        titulo: 'Apuração',
        texto: 'Confira o valor dos turnos encerrados por profissional no período escolhido.',
      },
      {
        id: 'notas',
        alvo: '[data-tour-aba-financeiro="notas-fiscais"]',
        titulo: 'Notas fiscais',
        texto: 'Consulte e registre as notas fiscais das cobranças.',
      },
      ajuda,
    ],
    primeiraAcao: { rotulo: 'Abrir o valor por turno', hash: '#administracao/financeiro/valores' },
  },
  familia: {
    titulo: 'Boas-vindas ao acompanhamento',
    entrada: '',
    pronto:
      '.portal-familia-acolhimento, #list-empty, #list-status[data-tone=error], #patients-body',
    passos: [
      {
        id: 'acompanhamento',
        alvo: '#nav-carteira',
        titulo: 'Meu acompanhamento',
        texto:
          'Aqui você abre o acompanhamento de quem você cuida e encontra o que a equipe compartilha.',
      },
      {
        id: 'relatar',
        alvo: '[data-atalho-do-portal][href$="/diario"], #nav-diario',
        titulo: 'Diário',
        texto: 'Leia as atualizações da equipe e conte o que você observou no dia a dia.',
      },
      {
        id: 'documentos',
        alvo: '[data-atalho-do-portal][href$="/documentos"], #nav-documentos',
        titulo: 'Documentos',
        texto: 'Encontre os documentos que a equipe disponibilizou para você.',
      },
      {
        id: 'agenda',
        alvo: '[data-atalho-do-portal][href$="/agenda-familiar"], #portal-agenda',
        titulo: 'Agenda',
        texto: 'Veja os próximos compromissos que a equipe compartilhou com você.',
      },
      {
        id: 'plano',
        alvo: '#portal-plano, #nav-plano',
        titulo: 'Plano de cuidado',
        texto: 'Acompanhe os objetivos que a equipe compartilhou com você.',
      },
      {
        id: 'atualizacoes',
        alvo: '#portal-atualizacoes',
        titulo: 'Atualizações do cuidado',
        texto: 'Leia o que a equipe publicou sobre o cuidado em ordem de data.',
      },
      busca,
      ajuda,
    ],
    primeiraAcao: { rotulo: 'Começar' },
  },
};
