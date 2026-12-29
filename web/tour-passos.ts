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

const casos: PassoTour = {
  id: 'carteira',
  alvo: '#nav-carteira',
  titulo: 'Casos',
  texto:
    'Escolha a pessoa acompanhada para abrir a ficha do caso e consultar as áreas disponíveis para você.',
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
  alvo: 'section[aria-labelledby="home-fila"]',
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
        alvo: 'section[aria-labelledby="central-atencao"]',
        titulo: 'Pedem atenção',
        texto:
          'Veja quem tem pendência vencida, espera retorno da equipe ou está há mais tempo sem registro. Abra o caso para tratar a pendência.',
      },
      {
        id: 'ajustar-regra',
        alvo: '[data-tour-alvo="ajustar-regra"]',
        titulo: 'Ajustar regra',
        texto: 'Mude quantos dias sem registro fazem um caso pedir atenção.',
      },
      {
        id: 'operacao',
        alvo: 'section[aria-labelledby="central-operacao"]',
        titulo: 'Operação hoje',
        texto: 'Confira os números de casos e turnos e acompanhe a carga de cada Case Manager.',
      },
      casos,
      {
        id: 'novo-caso',
        alvo: '[data-tour-alvo="novo-caso"]',
        titulo: 'Novo caso',
        texto: 'Cadastre uma pessoa para iniciar o acompanhamento.',
      },
      agenda,
      {
        id: 'equipe',
        alvo: '#nav-equipe, #toggle-sidebar',
        titulo: 'Equipe',
        texto:
          'Em Equipe você vê quem tem acesso. Para criar a conta de alguém e escolher os casos, use Administração › Dar acesso a alguém. No celular, abra o menu.',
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
        alvo: 'section[aria-labelledby="meus-casos-titulo"]',
        titulo: 'Meus casos',
        texto:
          'Acompanhe os casos sob sua responsabilidade, as revisões do plano e os próximos turnos. A ficha abre pelo nome da pessoa.',
      },
      fila,
      {
        ...casos,
        texto:
          'Abra a ficha da pessoa para acompanhar o plano, conferir os objetivos e registrar a revisão quando for a hora.',
      },
      agenda,
      avisos,
      busca,
      ajuda,
    ],
    primeiraAcao: { rotulo: 'Abrir casos', hash: '#carteira' },
  },
  profissional: {
    titulo: 'Primeiros passos no plantão',
    entrada: '#home',
    pronto: '#hoje-turno, #home-fila',
    passos: [
      {
        id: 'turno',
        alvo: 'section[aria-labelledby="hoje-turno"]',
        titulo: 'Meu turno',
        texto:
          'Abra ou retome o plantão pelo Seu dia. Quando terminar, deixe um resumo para quem assume o próximo turno.',
      },
      {
        id: 'registro',
        alvo: 'section[aria-labelledby="hoje-registro"]',
        titulo: 'Registrar atendimento',
        texto: 'Escolha a pessoa atendida e registre o que aconteceu durante o cuidado.',
      },
      {
        ...casos,
        texto:
          'Abra a ficha da pessoa para consultar o plano e registrar a evolução no Diário. Em Meu turno, você abre e encerra o plantão.',
      },
      agenda,
      fila,
      avisos,
      busca,
      ajuda,
    ],
    primeiraAcao: { rotulo: 'Abrir casos', hash: '#carteira' },
  },
  financeiro: {
    titulo: 'Primeiros passos no financeiro',
    entrada: '#administracao/financeiro/mensal',
    pronto: '#tour-financeiro-titulo',
    passos: [
      {
        id: 'financeiro',
        alvo: '.administracao-cabecalho:has(#tour-financeiro-titulo)',
        titulo: 'Financeiro do cuidado',
        texto:
          'No fechamento do mês, confira as cobranças e os recebimentos, apure o repasse e consulte as notas fiscais.',
      },
      {
        id: 'mensal',
        alvo: '[data-tour-aba-financeiro="mensal"]',
        titulo: 'Cobranças do mês',
        texto:
          'Escolha o mês, revise os turnos que serão cobrados e confira o que ainda falta receber.',
      },
      {
        id: 'familias',
        alvo: '[data-tour-aba-financeiro="familias"]',
        titulo: 'Extrato da família',
        texto: 'Escolha a família para consultar cobranças e registrar o que foi recebido.',
      },
      {
        id: 'valores',
        alvo: '[data-tour-aba-financeiro="valores"]',
        titulo: 'Valor por turno',
        texto:
          'Consulte quanto cada profissional recebe por turno. Se o valor mudar, registre o novo com a data em que começa a valer.',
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
        texto:
          'Escolha o profissional e o período. A apuração soma os turnos encerrados para calcular o pagamento.',
      },
      {
        id: 'notas',
        alvo: '[data-tour-aba-financeiro="notas-fiscais"]',
        titulo: 'Notas fiscais',
        texto: 'Consulte e registre as notas fiscais das cobranças.',
      },
      ajuda,
    ],
    primeiraAcao: { rotulo: 'Ver cobranças do mês', hash: '#administracao/financeiro/mensal' },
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
          'Aqui você acompanha o cuidado de quem você ama e vê o que a equipe compartilha com você.',
      },
      {
        id: 'relatar',
        alvo: '[data-atalho-do-portal][href$="/diario"]',
        titulo: 'Contar como foi o dia',
        texto: 'Conte à equipe algo que você observou no dia a dia do cuidado.',
      },
      {
        id: 'documentos',
        alvo: '[data-atalho-do-portal][href$="/documentos"], #nav-documentos',
        titulo: 'Documentos',
        texto: 'Encontre os documentos que a equipe disponibilizou para você.',
      },
      {
        id: 'agenda',
        alvo: '[data-atalho-do-portal][href$="/agenda-familiar"], section[aria-labelledby="portal-agenda"]',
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
        alvo: 'section[aria-labelledby="portal-atualizacoes"]',
        titulo: 'Atualizações do cuidado',
        texto: 'Leia o que a equipe publicou sobre o cuidado em ordem de data.',
      },
      {
        id: 'avisos',
        alvo: '.avisos-familia-sino',
        titulo: 'Avisos',
        texto: 'Abra Avisos para ler as respostas e novidades da equipe.',
      },
      ajuda,
    ],
    primeiraAcao: { rotulo: 'Começar' },
  },
};
