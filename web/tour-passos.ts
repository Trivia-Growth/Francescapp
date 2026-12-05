import type { Tour } from '../packages/contracts/src/tour.js';

/** J13 (FR-111, tarefa 15.1): passos do tour de primeiro acesso, de 3 a 5 por perfil, no tom de
 * `docs/projeto/tom-por-perfil.md`. A equipe lê frases objetivas, no vocabulário do processo; a
 * família lê frases calorosas, em "você" e "a equipe", sem sigla. Cada passo nomeia só o que
 * existe na tela de hoje. O último passo leva à primeira ação do perfil. */

export type PassoTour = { titulo: string; texto: string };

export type DefinicaoTour = {
  /** Título do diálogo, estável durante os passos (o leitor de tela o anuncia uma vez). */
  titulo: string;
  passos: readonly PassoTour[];
  /** Primeira ação do perfil: rótulo do botão final e destino. Sem destino, só conclui. */
  primeiraAcao: { rotulo: string; hash?: string };
};

export const tours: Record<Tour, DefinicaoTour> = {
  administrador: {
    titulo: 'Primeiros passos na coordenação',
    passos: [
      {
        titulo: 'Seu dia começa pela atenção',
        texto:
          'Em "Seu dia", o bloco "Pedem atenção" lista os casos com pendência vencida, plano vencido, família sem retorno ou sem registro recente, cada um com o motivo e a data.',
      },
      {
        titulo: 'Operação em números',
        texto:
          'Abaixo, "Operação hoje" mostra casos por situação e etapa, turnos de hoje e turnos não encerrados, além da carga de cada Case Manager.',
      },
      {
        titulo: 'Pessoas acompanhadas',
        texto:
          'Em "Pessoas acompanhadas" você abre a carteira, filtra por responsável e entra na ficha de cada caso.',
      },
      {
        titulo: 'Ajustes ficam em Administração',
        texto:
          'Acessos, equipe, valores e o prazo de "sem registro" ficam em "Administração". Este tour pode ser revisto em "Como funciona".',
      },
    ],
    primeiraAcao: { rotulo: 'Ver os casos em atenção', hash: '#home' },
  },
  case_manager: {
    titulo: 'Primeiros passos como Case Manager',
    passos: [
      {
        titulo: 'Seus casos primeiro',
        texto:
          'Em "Pessoas acompanhadas" ficam os casos com acesso para você. Os que pedem atenção aparecem com o motivo.',
      },
      {
        titulo: 'Plano e revisão',
        texto:
          'Na ficha, o Plano de cuidado mostra objetivos e a próxima revisão. Revisão vencida vira lembrete em "Seu dia".',
      },
      {
        titulo: 'Família e equipe do caso',
        texto:
          'Na ficha, a gestão do caso concede e revoga o acesso da família e organiza a equipe com vínculo.',
      },
    ],
    primeiraAcao: { rotulo: 'Abrir meus casos', hash: '#carteira' },
  },
  profissional: {
    titulo: 'Primeiros passos no plantão',
    passos: [
      {
        titulo: 'Seu dia',
        texto:
          'Em "Seu dia" ficam os próximos compromissos, os lembretes e os casos com pendência.',
      },
      {
        titulo: 'Pessoas acompanhadas',
        texto:
          'Você vê só os casos com vínculo ativo. Abra o caso para ver a ficha, o plano e o Diário.',
      },
      {
        titulo: 'Turno e Diário',
        texto:
          'Dentro do caso, "Meu turno" abre, registra e encerra o plantão. O Diário guarda a evolução; o que a família vê é publicado à parte.',
      },
    ],
    primeiraAcao: { rotulo: 'Ver pessoas acompanhadas', hash: '#carteira' },
  },
  financeiro: {
    titulo: 'Primeiros passos no financeiro',
    passos: [
      {
        titulo: 'Valor por turno',
        texto:
          'Defina o valor acordado de cada profissional, com vigência. Ele alimenta a apuração.',
      },
      {
        titulo: 'Despesas do caso',
        texto:
          'Registre despesas com comprovante. Correções ficam no histórico, sem apagar o original.',
      },
      {
        titulo: 'Apuração',
        texto:
          'A apuração soma turnos encerrados por profissional no período. Sua conta não abre dados clínicos.',
      },
    ],
    primeiraAcao: { rotulo: 'Abrir o valor por turno', hash: '#administracao/financeiro/valores' },
  },
  familia: {
    titulo: 'Boas-vindas ao acompanhamento',
    passos: [
      {
        titulo: 'Tudo sobre o cuidado, num só lugar',
        texto:
          'Aqui você acompanha o dia a dia de quem você ama: atualizações, orientações e documentos que a equipe compartilha com você.',
      },
      {
        titulo: 'Os avisos chegam aqui',
        texto:
          'Quando a equipe responde a um relato ou compartilha algo novo, um aviso aparece no sino. Nada é enviado fora do aplicativo.',
      },
      {
        titulo: 'Conte o que você observa',
        texto:
          'Em "Relatar no Diário" você conta quando e o que aconteceu, e a coordenação lê. Não é um canal de urgência.',
      },
      {
        titulo: 'Dúvidas? Estamos por perto',
        texto:
          'Em "Como funciona" você encontra como pedir ajuda e pode rever estes passos quando quiser.',
      },
    ],
    primeiraAcao: { rotulo: 'Começar' },
  },
};
