import type { CapituloManual } from './manual-uso-catalogo.js';

export const PROPOSITO_MANUAL =
  'O Francescapp reúne o acompanhamento de cada pessoa entre atendimentos. O Case Manager organiza os próximos passos, a equipe registra o cuidado e a família acompanha o que foi compartilhado e conta o que observa no dia a dia.';

export const ORIENTACAO_MANUAL =
  'Entre com sua própria conta. O menu mostra as áreas disponíveis para o seu perfil. No celular, abra Mais para localizar os outros destinos.';

export const ROTEIROS_INICIAIS = [
  {
    titulo: 'Case Manager',
    objetivo: 'Preparar a entrevista',
    passos: [
      'Abra a ficha em Casos e confira o motivo do acompanhamento na Visão.',
      'Na Anamnese, escolha uma seção e confira a fonte das respostas antes de salvar.',
    ],
    acao: 'Ver roteiro da Anamnese',
    tarefa: 'anamnese',
  },
  {
    titulo: 'Case Manager',
    objetivo: 'Combinar o próximo passo',
    passos: [
      'Confira as tarefas em aberto na ficha antes de criar outra.',
      'Registre a ação e o prazo. Se puder atribuir a tarefa, escolha a conta responsável.',
    ],
    acao: 'Ver roteiro de tarefas',
    tarefa: 'tarefas',
  },
  {
    titulo: 'Profissional',
    objetivo: 'Registrar um atendimento',
    passos: [
      'Em Casos, confira o nome na ficha e abra o Diário.',
      'Registre a evolução com data e hora. Confira quem verá o texto antes de publicar.',
    ],
    acao: 'Ver roteiro do Diário da equipe',
    tarefa: 'diario',
  },
  {
    titulo: 'Paciente e família',
    objetivo: 'Contar como foi o dia ou pedir retorno',
    passos: [
      'No portal, confira o nome da pessoa e abra Contar como foi o dia.',
      'Descreva o que observou e quando aconteceu. Para solicitar contato, use Pedir retorno se disponível.',
    ],
    acao: 'Ver roteiro do relato familiar',
    tarefa: 'familia-diario',
  },
  {
    titulo: 'Administração',
    objetivo: 'Dar acesso a uma pessoa',
    passos: [
      'Em Administração › Pessoas e acessos › Contas e permissões, procure o e-mail da pessoa e confira se a conta já existe.',
      'Revise a função e os casos autorizados antes de confirmar qualquer concessão.',
    ],
    acao: 'Ver roteiro de acessos',
    tarefa: 'acessos',
  },
  {
    titulo: 'Financeiro',
    objetivo: 'Conferir uma cobrança',
    passos: [
      'Abra Cobranças do mês e selecione o período.',
      'Compare o valor e a situação do lançamento com o Extrato da família.',
    ],
    acao: 'Ver roteiro de cobranças',
    tarefa: 'financeiro',
  },
] satisfies readonly {
  titulo: string;
  objetivo: string;
  passos: readonly string[];
  acao: string;
  tarefa: string;
}[];

// Conteúdo editorial do item LittleDev #53, conferido com os caminhos do app.
export const CAPITULOS_MANUAL: readonly CapituloManual[] = [
  {
    id: 'comecar-a-usar',
    titulo: 'Começar a usar',
    tarefas: [
      {
        id: 'entrar',
        titulo: 'Entrar, ativar o acesso e recuperar a senha',
        perfis: ['administracao', 'cm', 'profissional', 'familia', 'financeiro'],
        resumo:
          'Abra o Francescapp com sua própria conta. A identidade e as concessões da equipe determinam quais menus, casos e ações aparecem.',
        quando:
          'No primeiro acesso, ao trocar de aparelho ou quando a entrada pedir nova autenticação.',
        caminho: 'Tela de entrada do Francescapp.',
        passos: [
          'Para usar a conta institucional autorizada, escolha Entrar com Google da organização. Se recebeu uma senha temporária da Administração, abra Entrar com e-mail e senha, digite o e-mail cadastrado e essa senha e toque em Entrar com e-mail e senha.',
          'Quando aparecer Nova senha, escolha uma senha pessoal diferente da temporária, com pelo menos 12 caracteres. Repita em Confirme a nova senha e escolha Trocar senha e entrar. O aplicativo abre sua sessão automaticamente. Nos próximos acessos, use a senha pessoal.',
          'Se recebeu um link de convite da equipe, abra-o dentro da validade. Para confirmar o convite, crie sua senha ou entre com a conta Família que já usa para o e-mail convidado.',
          'Se esqueceu a senha do acesso por e-mail, use a recuperação na tela de entrada e siga o link recebido. No acesso com Google, recupere a conta pelo Google.',
        ],
        configurar: [
          'A Administração define o perfil. Se a conta Família foi criada com senha temporária, a equipe pode vinculá-la ao caso após a troca da senha. A pessoa que aceitou um convite por link já tem o vínculo com o caso autorizado.',
        ],
        conferir: [
          'Confira a identificação da conta e abra um destino compatível com sua função. Em aparelho compartilhado, use Sair ao terminar.',
        ],
        duvidas: [
          {
            pergunta: 'Recebi uma senha temporária. Preciso esperar um e-mail?',
            resposta:
              'Você já pode usar Entrar com e-mail e senha. A troca acontece no próprio formulário, sem código por e-mail. Se a senha temporária não chegou, procure a pessoa que criou a conta por um canal autorizado.',
          },
          {
            pergunta: 'Entrei, mas não vejo meu caso.',
            resposta:
              'Confira o e-mail usado, o caso atribuído e se a equipe já confirmou o vínculo. A recuperação de senha só recupera a entrada.',
          },
          {
            pergunta: 'Por que a tela ficou em espera quando voltei?',
            resposta:
              'Ao abrir com uma sessão guardada, voltar à aba ou retornar do Google, o Francescapp pode mostrar uma tela neutra enquanto confirma seu acesso. O leitor de tela anuncia Verificando seu acesso… Nome, menus e dados aparecem após a confirmação, de acordo com a sessão e as permissões. Se voltar à entrada, siga a mensagem e use uma conta autorizada. Se a conferência ficar inconclusiva, use Tentar novamente quando aparecer.',
          },
        ],
        relacionados: ['acessos', 'acesso-familia', 'ajuda'],
      },
      {
        id: 'perfis',
        titulo: 'Entender o que cada perfil consegue fazer',
        perfis: ['administracao', 'cm', 'profissional', 'familia', 'financeiro'],
        resumo:
          'As permissões da plataforma distinguem coordenação, execução do cuidado, participação da família e gestão financeira.',
        quando:
          'Antes de pedir acesso, compartilhar um registro ou procurar um menu que não aparece.',
        caminho: 'Menu principal e abas da ficha. No celular, confira Mais.',
        passos: [
          'A Administração acompanha a operação e gerencia cadastros, acessos e configurações conforme suas concessões. A existência de um botão de leitura na ficha não implica edição.',
          'O Case Manager coordena o caso pelo vínculo e pelas atribuições vigentes. O CM titular retoma o cadastro guiado, e a Administradora com permissão de administrar cadastro atualiza a identificação em Cadastro.',
          'O Profissional abre os casos vinculados e usa a agenda, o Diário ou o plantão conforme seu papel. A Família vê o que foi disponibilizado para seu próprio acesso, além dos próprios relatos.',
          'O Financeiro usa a área de cobranças, repasses e documentos financeiros. Na Administração, a entrada Financeiro pode aparecer em Operação financeira, conforme a concessão.',
        ],
        configurar: [
          'Defina a menor concessão suficiente para a tarefa. A Administração pode administrar acesso à agenda global e ao Financeiro separadamente.',
        ],
        conferir: [
          'A pessoa abre a área esperada com a própria conta e identifica quais ações aparecem com seu perfil e vínculo.',
        ],
        duvidas: [
          {
            pergunta: 'Cadastrei alguém na rede do caso. Essa pessoa já pode entrar?',
            resposta:
              'A relação na rede registra quem a pessoa é no cuidado. Conceda acesso explicitamente quando ela precisar usar o sistema.',
          },
        ],
        relacionados: ['rede', 'acessos', 'financeiro'],
      },
      {
        id: 'navegar',
        titulo: 'Navegar, buscar e consultar avisos',
        perfis: ['administracao', 'cm', 'profissional', 'familia', 'financeiro'],
        resumo:
          'A navegação principal leva à rotina do dia. Dentro da ficha, as abas organizam o trabalho do caso.',
        quando: 'Para achar uma tela, uma informação do caso ou algo que a equipe compartilhou.',
        caminho:
          'Menu principal. No celular, abra Mais. As ações e áreas exibidas dependem do perfil e do acesso concedido.',
        passos: [
          'Para a equipe, comece em Seu dia ou Casos. Consulte a Agenda quando disponível. Em Casos, clique no nome da pessoa para abrir a ficha e confira o cabeçalho.',
          'A Família acompanha a pessoa vinculada no portal. Quem tem acesso administrativo entra em Administração. Quem atua no Financeiro abre Financeiro, quando disponível.',
          'Abra Como funciona para consultar o Manual de uso, as regras publicadas e os canais de ajuda.',
          'Na ficha da equipe, abra a aba desejada. Se não estiver visível, use Seções ao lado das abas e procure em Seções da ficha ou nos grupos. A família usa Mais seções. O menu Mais na barra inferior do celular reúne destinos do aplicativo. Mais ações no cabeçalho reúne atalhos da pessoa selecionada.',
          'Na busca, digite o nome ou termo conhecido. Verifique caso, tipo de resultado e seção antes de selecionar.',
          'Abra Avisos pelo sino. Leia a atualização e confira na ficha ou na agenda o item a que ela se refere.',
          'Em uma conta da equipe, abra Conta › Minha foto. No celular, encontre Conta em Mais. Use Escolher foto ou Escolher outra foto e depois Salvar foto. Use Remover foto se preferir ficar sem imagem.',
        ],
        configurar: [
          'Quando o aplicativo oferecer avisos no aparelho, autorize no navegador se quiser recebê-los. A configuração da organização pode habilitar essa opção.',
        ],
        conferir: [
          'A tela abre no caso e na seção corretos. Os avisos mostram apenas os conteúdos disponíveis ao perfil.',
        ],
        duvidas: [
          {
            pergunta: 'A busca não achou um documento.',
            resposta:
              'Confirme o termo e tente pelo nome do caso e pela aba Documentos. Resultados dependem do vínculo e da audiência.',
          },
        ],
        relacionados: ['seu-dia', 'ajuda', 'documentos'],
      },
      {
        id: 'ajuda',
        titulo: 'Instalar o app, rever o tour e buscar ajuda',
        perfis: ['administracao', 'cm', 'profissional', 'familia', 'financeiro'],
        resumo:
          'Como funciona reúne os canais de apoio, as regras publicadas e o guia para instalar o app.',
        quando:
          'No primeiro acesso, para instalar em outro aparelho ou quando precisar contatar a equipe.',
        caminho: 'Como funciona. No celular, abra Mais.',
        passos: [
          'Abra Como funciona e localize as regras e os canais de ajuda da Francescato.',
          'Escolha um objetivo ou use Buscar no manual. Filtre pelo que você quer fazer e abra um roteiro para ver o caminho, os passos e como conferir o resultado.',
          'Para consultar uma IA autorizada pela organização, use Baixar guia para IA (.md) em Como funciona. Substitua a edição anterior pelo arquivo novo na base da IA. O arquivo inclui instruções de uso, sem prontuários nem valores configurados pela instituição.',
          'Durante a demonstração, abra Conta e escolha Ativar anotações de ajustes, se essa opção aparecer. Na tela que precisa de correção, use Anotar ajuste. Descreva o problema e o resultado esperado sem incluir nomes, dados de pacientes, senhas ou conteúdo clínico.',
          'Confira o aviso antes de escolher Salvar anotação. O aplicativo envia automaticamente à Administração o texto, a tela, a data e a identificação da sua conta. Anotações antigas continuam privadas neste navegador.',
          'Se o envio falhar, a anotação fica pendente neste navegador. Antes de sair da conta, abra Conta › Reenviar anotações pendentes e confira o resultado. Use Exportar anotações para guardar uma cópia das suas notas deste navegador. Sair apaga as cópias locais.',
          'Se você administra o aplicativo, abra Conta › Anotações da apresentação. Use Carregar mais quando disponível para conferir outros ajustes enviados.',
          'Use Instalar o app e siga as instruções do seu navegador e aparelho.',
          'Se aparecer Rever o tour, siga o roteiro do seu perfil. Abra o módulo desejado para praticar a tarefa.',
        ],
        configurar: [
          'A Administração publica os textos e canais em Administração › Regras de funcionamento › Configuração do sistema. Uma opção de instalação depende do navegador.',
        ],
        conferir: [
          'O atalho abre o mesmo Francescapp. O canal de ajuda mostrado corresponde ao que a equipe publicou.',
        ],
        duvidas: [
          {
            pergunta: 'O que mando quando uma tela fica indisponível?',
            resposta:
              'Informe o horário, a tela, seu perfil, o que tentou fazer e a mensagem exibida. Use um canal autorizado e evite enviar dados do caso em anexos de suporte.',
          },
        ],
        relacionados: ['entrar', 'configuracao'],
      },
    ],
  },
  {
    id: 'rotina-de-trabalho-e-agenda',
    titulo: 'Rotina de trabalho e agenda',
    tarefas: [
      {
        id: 'seu-dia',
        titulo: 'Organizar o dia e a carteira',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo:
          'Seu dia reúne o trabalho que pede ação. Casos mantém a lista das pessoas que você pode acompanhar.',
        quando: 'Ao iniciar o expediente e antes de assumir um turno ou revisar um caso.',
        caminho:
          'Seu dia › Pedem atenção ou Meus casos, conforme o perfil. Para pesquisar a carteira, abra Casos.',
        passos: [
          'Veja os casos, prazos e turnos que o painel apresenta. Abra a pessoa pelo nome para entender o contexto.',
          'Confira o motivo da pendência e vá até a seção correspondente da ficha.',
          'Para encontrar outro caso, procure na carteira e ajuste os filtros. Compare nome, situação e responsável.',
          'Para ler o texto completo em Casos, use o botão ao lado do nome. Com mouse, passe sobre as reticências para ver a prévia ou clique para mantê-la aberta. Em telas de toque, o botão mostra Ler.',
          'No teclado, vá até o botão com o nome acessível Ler linha de [nome] e pressione Enter. Pressione Esc para fechar o painel e voltar ao botão. No celular, toque em Ler e toque fora do painel para fechar.',
          'No painel Texto completo da linha, confira o nome e, quando disponíveis para seu acesso, o motivo de atenção e o responsável. Para abrir a ficha, use o nome da pessoa. Para abrir Pendências, use o atalho quando ele aparecer.',
        ],
        configurar: [
          'Em Administração › Regras de funcionamento › Configuração do sistema, o ajuste Dias sem registro para pedir atenção regula um dos sinais da Central.',
        ],
        conferir: [
          'Depois de resolver a tarefa ou atualizar a situação do caso, confira o motivo mostrado na fila.',
        ],
        duvidas: [
          {
            pergunta: 'A tarefa do caso não aparece em Minhas tarefas. Foi apagada?',
            resposta:
              'Minhas tarefas reúne as abertas atribuídas à sua conta. Em Casos, abra a ficha e entre em Tarefas. Confira estado, filtros e responsável. Se estiver concluída ou atribuída a outra conta, acompanhe pela lista do caso.',
          },
          {
            pergunta: 'Preciso falar com quem está com revisões atrasadas. Onde começo?',
            resposta:
              'Abra Revisões vencidas, escolha um caso e confira a data em Plano de cuidado › Reavaliação. Leia a última revisão antes de combinar uma nova data. Uma data passada é um motivo para conferir o registro.',
          },
          {
            pergunta: 'Pedem atenção indica urgência clínica?',
            resposta:
              'É uma fila operacional. Diante de uma urgência, siga os canais e o plano de assistência da organização.',
          },
        ],
        relacionados: ['visao', 'pendencias', 'agenda'],
      },
      {
        id: 'agenda',
        titulo: 'Consultar e organizar compromissos e turnos na Agenda',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo: 'A Agenda reúne horários, compromissos e turnos disponíveis para a sua conta.',
        quando:
          'Para planejar atendimento, conferir a semana, verificar disponibilidade ou organizar a cobertura.',
        caminho:
          'Agenda no menu principal. Na ficha, use Verificar disponibilidade para agendar quando presente.',
        passos: [
          'Escolha Dia, Semana ou Lista. Use Hoje para voltar à data atual. Confira o recorte de equipe, caso ou agenda que o seu perfil oferece.',
          'Abra um evento para confirmar dia, horário, responsável e caso vinculado. Antes de cadastrar, verifique se o compromisso já existe.',
          'Se puder editar, abra Novo compromisso. Use título genérico, confira Início e Fim no horário de São Paulo e escolha Salvar compromisso. Se houver dúvida sobre o envio, use Verificar situação no Google quando oferecido, antes de repetir. Para plantões, use a Escala do caso.',
        ],
        configurar: [
          'A Administração pode conceder consulta ou edição da agenda global separadamente do vínculo clínico. Para conectar a agenda pessoal ou conferir a conexão da conta institucional, consulte Conectar ou desconectar Google Agenda.',
        ],
        conferir: [
          'Reabra o dia escolhido e veja o evento na agenda correspondente. Confirme horários e profissional responsável.',
        ],
        duvidas: [
          {
            pergunta: 'Vejo a agenda, mas não consigo editar.',
            resposta:
              'A equipe pode ter liberado somente consulta. Peça ajuste à Administração se a edição fizer parte da sua função.',
          },
        ],
        relacionados: ['escala', 'google-agenda', 'acessos'],
      },
      {
        id: 'google-agenda',
        titulo: 'Conectar ou desconectar Google Agenda',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo:
          'O vínculo individual é oferecido ao CM e ao Profissional elegíveis que entram com Google. A Administração autorizada configura a agenda global em um fluxo próprio.',
        quando:
          'Para consultar ou sincronizar compromissos em uma agenda autorizada, se essa configuração estiver disponível.',
        caminho:
          'Agenda individual: Seu dia › Conectar agenda, quando o cartão estiver disponível. Agenda global: Administração › Regras de funcionamento › Configuração do sistema › Espelho no Google Agenda, quando o ajuste estiver disponível.',
        passos: [
          'Confira qual conta e qual agenda pretende vincular antes de autorizar o Google.',
          'Use Conectar agenda Google no painel individual, siga a autorização e volte ao Francescapp. Confira o estado do vínculo antes de depender de sincronização.',
          'Para interromper o vínculo individual, abra Desconectar agenda Google, leia o efeito mostrado e confirme apenas para a agenda certa.',
          'Para a conta institucional, a Administradora autorizada confere o ajuste Espelho no Google Agenda e, com ele habilitado, usa Conectar agenda@ ou Renovar conexão da agenda@. No Google, autorize a conta institucional indicada pela organização.',
        ],
        configurar: [
          'O espelho institucional tem uma conexão própria e depende da implantação e da autorização administrativa. Consulta e edição da agenda global têm permissões próprias, separadas do vínculo Google individual.',
        ],
        conferir: [
          'Na agenda individual, confira o estado do vínculo e o compromisso na conta autorizada. No espelho institucional, procure Consentimento da agenda@ registrado e confira o estado do despacho quando ele for exibido.',
        ],
        duvidas: [
          {
            pergunta: 'Todo evento do Google deve entrar no Francescapp?',
            resposta:
              'Considere apenas os fluxos disponíveis e autorizados na tela. Este manual não pressupõe importação automática da sua agenda pessoal.',
          },
        ],
        relacionados: ['agenda', 'configuracao'],
      },
      {
        id: 'escala',
        titulo: 'Montar escala de turnos',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo:
          'A escala organiza o horário previsto e quem cobre o plantão. O registro de execução é feito durante o turno.',
        quando: 'Ao distribuir plantões, verificar uma cobertura ou preparar uma substituição.',
        caminho: 'Casos › abra o caso › Seções › Trabalho e plantão › Escala de turnos.',
        passos: [
          'Confira caso, datas e turnos já previstos. Abra os detalhes antes de confirmar qualquer troca.',
          'Se tiver alçada de edição, indique o profissional e a janela prevista na ação de escala e salve.',
          'Confira a agenda e oriente o profissional a abrir o plantão no próprio acesso.',
        ],
        configurar: [
          'Garanta que o profissional esteja na equipe com acesso vigente e que a conta que organiza a escala possa editar.',
        ],
        conferir: [
          'A atribuição aparece na escala do caso com data e profissional esperados. A pessoa convocada confere em Seu dia ou Agenda.',
        ],
        duvidas: [
          {
            pergunta: 'Coloquei alguém na escala. Isso registra que cumpriu o turno?',
            resposta:
              'A escala representa o planejado. O profissional deve registrar a execução no plantão.',
          },
        ],
        relacionados: ['agenda', 'turno', 'equipe-caso'],
      },
    ],
  },
  {
    id: 'abrir-e-acompanhar-um-caso',
    titulo: 'Abrir e acompanhar um caso',
    tarefas: [
      {
        id: 'novo-caso',
        titulo: 'Cadastrar novo caso e conferir as etapas',
        perfis: ['administracao'],
        resumo:
          'Cria a ficha da pessoa acompanhada e registra quem acompanha o caso. Quando autorizado, pode repassar o cadastro guiado ao Case Manager escolhido.',
        quando:
          'Quando a Francescato iniciar um acompanhamento e ainda não existir o caso correspondente.',
        caminho: 'Botão Novo caso, em Casos ou em Seu dia.',
        passos: [
          'Pesquise a pessoa em Casos antes de cadastrar para evitar duplicidade.',
          'Preencha Identificação, incluindo nome, nome de preferência e nascimento, e informe pelo menos um contato.',
          'Em Acompanhamento, selecione a situação e quem acompanha o caso. Para repassar o cadastro, escolha uma conta ativa da função Case Manager, marque Conceder acesso a este novo caso ao CM indicado e enviar a tarefa de cadastro e informe o Prazo para completar o cadastro.',
          'Se quiser convidar um familiar e a opção estiver disponível em Convite da família, marque Autorizar esta pessoa da família e criar um link de convite. Preencha E-mail do responsável e confira se o endereço é da pessoa autorizada.',
          'Revise as etapas indicadas no modal e escolha Cadastrar caso. Aguarde a confirmação.',
          'Se pediu o convite, confira a validade em Link de convite pronto e use Copiar link antes de fechar. O link aparece uma só vez. Envie-o pelo canal combinado apenas à pessoa autorizada.',
          'Abra a ficha criada.',
        ],
        configurar: [
          'O repasse depende da permissão da Administradora e da disponibilidade do cadastro guiado. Se a opção de criar o link não aparecer, consulte Acesso da família na ficha para vincular uma conta ativa.',
        ],
        conferir: [
          'Identifique o caso pelo nome e confira a situação e o responsável. Quando houver repasse, confira a confirmação de acesso concedido e de tarefa enviada ao CM com o prazo informado.',
        ],
        duvidas: [
          {
            pergunta: 'Cliquei em cadastrar e a confirmação demorou.',
            resposta:
              'Aguarde o retorno e confira a carteira ou a confirmação de cadastro pendente antes de enviar de novo.',
          },
        ],
        relacionados: ['continuar', 'cadastro', 'acesso-familia'],
      },
      {
        id: 'continuar',
        titulo: 'Retomar o cadastro guiado',
        perfis: ['cm'],
        resumo:
          'O guia que acompanha a ficha ajuda o CM titular a voltar ao primeiro passo obrigatório pendente. A Administração acompanha o cadastro e pode repassá-lo no fluxo de Novo caso.',
        quando:
          'Depois de criar o caso, ao receber a tarefa de cadastro ou ao continuar um preenchimento em outro dia.',
        caminho:
          'Casos › abra o caso › Visão do caso › Continuar cadastro, quando oferecido ao CM titular. Você também pode abrir a tarefa de cadastro recebida.',
        passos: [
          'Confira o nome e o progresso do cadastro. Abra a ação de continuidade.',
          'A Identificação é administrativa. A Administradora confirma os dados e indica quem coordena o caso. Como CM titular, registre Responsáveis e rede próxima e use Anexar termo assinado em Consentimentos e autorizações. No guia, o arquivo é classificado como Termo e fica com audiência Só a equipe.',
          'Preencha os blocos obrigatórios de Anamnese, Rotina e recursos e Síntese e prioridades conforme o roteiro. Saúde é facultativa. Quando houver informações de saúde, registre fonte e situação de confirmação. Salve o conteúdo de cada etapa antes de seguir.',
          'Ao retornar, use a ação novamente para localizar a próxima pendência. A sequência e os mínimos podem variar com as informações do caso.',
        ],
        configurar: [
          'O repasse em Novo caso pode conceder o acesso ao CM ativo e enviar a tarefa com o prazo informado. Para corrigir a Identificação, procure uma Administradora com permissão de administrar cadastro. A Anamnese usa o roteiro configurado pela Administração.',
        ],
        conferir: [
          'O passo completo aparece registrado e a próxima pendência corresponde ao que ainda precisa de preenchimento.',
        ],
        duvidas: [
          {
            pergunta: 'Um link de pré-anamnese já preenche a etapa?',
            resposta:
              'O relato recebido passa por revisão. Incorpore apenas informações analisadas pelo profissional.',
          },
        ],
        relacionados: ['novo-caso', 'anamnese', 'pre-anamnese', 'visao'],
      },
      {
        id: 'visao',
        palavrasChave: ['360', 'visão 360', 'progresso do plano', 'próximos passos'],
        titulo: 'Ler a Visão do caso',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo:
          'É a primeira leitura da ficha para reconhecer a pessoa e descobrir o que precisa de ação.',
        quando:
          'Ao receber um caso, antes de registrar atendimento ou para preparar uma revisão com a equipe.',
        caminho: 'Casos › selecione a pessoa › Visão do caso.',
        passos: [
          'Confirme a pessoa no cabeçalho e observe a situação, o responsável, as pendências e a próxima revisão, quando exibidos.',
          'Em Progresso do plano, compare os valores de Inicial, Atual e Meta. Confira quem acompanha e a data prevista de revisão. Quando faltarem medidas, consulte o registro de origem. Use Ver plano completo para consultar os demais objetivos ou Novo objetivo para preparar uma meta, se o botão estiver disponível.',
          'Para registrar uma observação da equipe, toque no título do objetivo em Progresso do plano. Em Registrar evolução, confira a Data da observação e escolha Área do atendimento. Preencha Valor observado e Medida ou unidade usando a mesma escala do plano. Por exemplo, para uma meta de 10 minutos, registre 8 no valor e minutos na medida.',
          'Em Detalhes da evolução, descreva a atividade e o apoio necessário. Use Salvar evolução. Confira o valor em Atual, a data e a origem Diário da equipe. Para ver o histórico, abra Diário e confira as evoluções do objetivo. A anotação é restrita à equipe e preserva a versão aprovada da família. A avaliação formal do plano continua em Registrar revisão.',
          'Em Próximos passos, selecione Atualizar tarefa na tarefa desejada para conferir o andamento e registrar o que mudou. Confira o prazo, a prioridade e quem recebeu a tarefa. Use Ver tarefas para abrir a lista completa. Em História do cuidado, consulte o motivo e o foco atual. Abra Contatos para conferir os canais registrados na rede.',
          'Para consultar um plano individualizado, abra Relatórios e escolha PTI · Terapêutico ou PFI · Funcional, quando disponível. Confira a classificação, o responsável, a intervenção, a frequência e a aprovação de cada versão. A prévia interna indica quantos objetivos ainda estão sem classificação.',
          'Para uma reunião, abra Relatórios e escolha Reunião e pendências ou Evolução dos objetivos. Em Evolução dos objetivos, compare as revisões com data passada, de hoje e futuras. Confira o histórico no Plano antes de concluir que uma revisão está pendente. A prévia identifica as fontes e pode ser fechada sem gravar. Para imprimir a síntese é preciso autorizar a exportação do caso completo, com destinatário e propósito. O histórico é preservado mesmo se a impressão for cancelada.',
          'Para entender o contexto, consulte os blocos de histórico, rede e documentos, conforme seu acesso. Use Ver histórico completo, Ver rede completa ou Ver documentos para abrir os registros de origem. Em História do cuidado, use Ver em Anamnese para consultar a entrevista completa.',
          'Para combinar um horário, abra Mensagem para WhatsApp, se disponível. Escolha Família ou Profissional e o motivo. Revise a prévia sem incluir nomes ou informações de saúde. Use Copiar mensagem e confira a conversa antes de colar. Para o Resumo da semana, substitua os três trechos entre colchetes pela atividade, pelo avanço e pelo próximo passo. Ao fechar, as edições são descartadas.',
          'Quando disponível, a ação Continuar cadastro é exclusiva do CM titular e retoma o próximo passo obrigatório pendente. Para conferir acontecimentos recentes, use Diário ou Linha do tempo.',
        ],
        configurar: [
          'Salve os dados nas seções de origem. O conteúdo visível depende do papel, do vínculo e da disponibilidade de cada seção.',
        ],
        conferir: [
          'Confira a origem indicada para o foco: Síntese e prioridades na Anamnese ou um objetivo em andamento no Plano de cuidado. Consulte as pendências e a próxima revisão antes de combinar uma ação com a equipe.',
        ],
        duvidas: [
          {
            pergunta: 'Como mostrar avanço sem expor uma anotação interna?',
            resposta:
              'Para a equipe, use Progresso do plano na Visão do caso. Para a família, abra Plano de cuidado › Validação e família › Relatório para a família › No Portal. Confira o conteúdo publicado antes de mostrar a tela. Evite projetar a ficha interna.',
          },
          {
            pergunta: 'Copiar mensagem avisa a família automaticamente?',
            resposta:
              'A mensagem vai para a área de transferência. Confira a conversa correta no WhatsApp, cole, revise e decida se deseja enviar. Não há confirmação de entrega no Francescapp. Para orientar a consulta, você pode escrever “Os detalhes compartilhados estão no portal, em Plano de cuidado”.',
          },
          {
            pergunta: 'Onde leio o motivo e o foco atual?',
            resposta:
              'O motivo vem de Demanda na Anamnese ou, se esse campo não estiver informado, de O que trouxe a família quando esse campo estiver informado. O foco usa a primeira resposta informada de Síntese e prioridades, na ordem Prioridades, Objetivos e Necessidades. Se nenhuma estiver informada, pode mostrar o primeiro objetivo em andamento da consulta autorizada ao Plano de cuidado.',
          },
          {
            pergunta: 'Por que o motivo ou o foco está indisponível?',
            resposta:
              'O bloco usa as leituras autorizadas para seu perfil e vínculo. Se aparecer Indisponível para este acesso, use as seções que a ficha oferece. Se o Foco atual mostrar Serviço temporariamente indisponível, use Tentar ler o Plano novamente quando a opção aparecer.',
          },
        ],
        relacionados: ['continuar', 'anamnese', 'plano', 'linha-tempo'],
      },
      {
        id: 'cadastro',
        titulo: 'Atualizar identificação e situação',
        perfis: ['administracao'],
        resumo:
          'A Administradora com permissão de administrar cadastro atualiza o nome, os contatos, a situação do acompanhamento e quem acompanha o caso.',
        quando:
          'Quando houver mudança confirmada de contato, nome de preferência, situação ou profissional responsável.',
        caminho: 'Casos › abra o caso › Seções › Configuração do caso › Cadastro.',
        passos: [
          'Identifique a pessoa e confira os dados atuais e o motivo da alteração.',
          'A Administradora edita os campos que a sua conta oferece. Se a alteração envolver situação, siga as confirmações que a tela pedir.',
          'Salve e reabra o caso para conferir o cabeçalho e a carteira.',
          'Em Foto do paciente, escolha uma imagem e use Salvar foto, ou use Remover foto. A foto é opcional e fica neste Cadastro, disponível a quem pode editar a identificação.',
        ],
        configurar: [
          'Se mudar quem acompanha, confira em Equipe com acesso se o vínculo também precisa de ajuste. O CM titular segue o roteiro clínico pela ação Continuar cadastro na Visão do caso.',
        ],
        conferir: ['Identificação, situação ou contato aparecem como planejado após recarregar.'],
        duvidas: [
          {
            pergunta: 'Troquei o responsável e o acesso não mudou.',
            resposta:
              'Confira as concessões de cada pessoa no caso e faça os ajustes explícitos necessários.',
          },
        ],
        relacionados: ['novo-caso', 'continuar', 'equipe-caso', 'acessos'],
      },
      {
        id: 'rede',
        titulo: 'Cadastrar responsáveis e a rede próxima',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo:
          'A Rede de cuidado explica quem participa e qual é sua relação com a pessoa acompanhada.',
        quando:
          'Na chegada do caso ou ao mudar familiar, cuidador, profissional de referência ou contato de emergência.',
        caminho:
          'Casos › abra o caso › Rede de cuidado. Confira Seções › Saúde e contexto se a aba estiver recolhida.',
        passos: [
          'Em Círculo de relações, consulte as indicações da família. Use Identificar conta autora para distinguir as contribuições. Confira os dados com a família antes de incluí-los na rede.',
          'Veja se a pessoa já aparece na rede. Compare o nome, a relação e o contato.',
          'Se puder editar, registre a pessoa e o papel correspondente. Use a identificação necessária para o cuidado.',
          'Se ela também precisar acessar o app, abra Equipe com acesso ou Acesso da família e faça a concessão explícita adequada.',
        ],
        configurar: [
          'A Administração mantém o catálogo Papéis declarados. Crie ou escolha papéis conforme as orientações da equipe.',
        ],
        conferir: [
          'A pessoa aparece com a relação correta. Se recebeu acesso, confira a concessão na tela própria.',
        ],
        duvidas: [
          {
            pergunta: 'Responsável legal, pagador e familiar recebem as mesmas telas?',
            resposta:
              'A relação registrada na rede tem finalidade cadastral. A concessão individual determina as telas.',
          },
        ],
        relacionados: ['acessos', 'acesso-familia', 'continuar'],
      },
      {
        id: 'anamnese',
        palavrasChave: [
          'entrevista',
          'fonte e data',
          'resumo da entrevista',
          'necessidades prioritárias',
          'matriz de autonomia',
          'observação adicional',
          'escolha única',
          'múltipla escolha',
        ],
        titulo: 'Preencher Anamnese, Saúde e Rotina',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo:
          'A Anamnese registra o contexto do cuidado, o motivo, informações de saúde, rotina, rede e prioridades, com autoria e origem.',
        quando:
          'No início do acompanhamento, após conversa com a família e quando houver informação nova relevante.',
        caminho:
          'Casos › abra o caso › aba Anamnese, que fica fixa logo depois da Visão. Use Saúde e Rotina e recursos no guia ou nas seções disponíveis.',
        passos: [
          'Confirme a pessoa e leia o Resumo da entrevista. Nas respostas salvas, use Ir para uma seção e abra Fontes e datas para conferir a origem. Para alterar, escolha Editar esta seção ou Editar respostas. Ver respostas salvas conserva o rascunho enquanto você consulta a versão salva.',
          'Na ficha completa, escreva ou escolha uma resposta para marcar Informado. Para registrar Desconhecido ou Não se aplica, escolha o estado e indique a fonte e a data. Deixe como Pendente o que ainda precisa perguntar. O contador de cada seção mostra quantas perguntas estão concluídas.',
          'Se a origem for a mesma, informe fonte e data em uma resposta nova e escolha Reutilizar fonte e data na entrevista. Confira os valores e use Aplicar a esta resposta, Aplicar nesta seção ou Aplicar em toda a entrevista. A aplicação preserva registros anteriores, perguntas pendentes e respostas com fonte ou data já preenchida. Use Encerrar entrevista para parar de reutilizar esses dados.',
          'Use Avaliar autonomia para começar ou Ver avaliação de autonomia para consultar o apoio por atividade. Escolha Independente, Parcial, Intensivo ou Não avaliado. Um campo em branco indica ausência de resposta. Registre a fonte e a data da avaliação. Em cada atividade, descreva o que observou e abra Contexto, responsável, meta e datas para completar o acompanhamento. A meta da entrevista não cria um objetivo no plano.',
          'Confira a origem de cada relato. Use Salvar e continuar no cadastro guiado ou Salvar anamnese na ficha. Reabra a seção e confira as respostas.',
          'Para levar uma necessidade ao Plano, salve a resposta em Síntese e prioridades. No Resumo da entrevista, use Criar objetivo a partir desta necessidade, quando disponível. Revise o texto no Plano de cuidado e escolha Salvar objetivo. Se houver um rascunho da entrevista, salve as alterações antes de sair.',
          'Use Saúde para organizar os registros disponíveis sobre condições e tratamentos. No cadastro guiado, Saúde é facultativa. Use Rotina e recursos para registrar hábitos, apoios e barreiras relevantes.',
        ],
        configurar: [
          'Administração › Modelos de cuidado › Roteiro de anamnese. O roteiro oferece perguntas por seção, com complemento por faixa etária conforme o nascimento conhecido. Sem nascimento aplicável, confirme o roteiro comum indicado.',
        ],
        conferir: [
          'Reabra a versão atual e confira estado, fonte e data. Na Anamnese completa, use Consultar histórico e Versão anterior quando estiverem disponíveis para o seu acesso. Se o histórico apresentar falha, consulte a versão atual e informe o erro à equipe.',
        ],
        duvidas: [
          {
            pergunta: 'A entrevista abre em leitura. Como completo uma resposta?',
            resposta:
              'Use Ir para uma seção e Editar esta seção. Revise a pergunta, selecione as opções válidas e complete apenas o necessário. Confira a fonte e a data, salve e volte às respostas salvas. Para verificar a origem, abra Fontes e datas.',
          },
          {
            pergunta: 'O que faço se outra pessoa alterou a entrevista enquanto eu escrevia?',
            resposta:
              'Proteja seu rascunho no ambiente autorizado antes de recarregar. Confira a versão atual, compare as respostas com a equipe e reaplique somente o que ainda falta. Não cole o relato no chat.',
          },
          {
            pergunta: 'Qual a diferença entre Pendente, Desconhecido e Não se aplica?',
            resposta:
              'Pendente indica que a resposta ainda precisa ser obtida. Desconhecido registra que a fonte consultada não soube responder. Não se aplica indica que a pergunta é inadequada à situação. Use fonte e data nos estados informados. Uma resposta em branco nunca prova independência ou ausência de necessidade.',
          },
          {
            pergunta: 'Não tenho confirmação do diagnóstico.',
            resposta:
              'Registre a informação com sua origem e estado. A confirmação clínica cabe ao responsável habilitado.',
          },
        ],
        relacionados: ['continuar', 'pre-anamnese', 'plano', 'configuracao'],
      },
      {
        id: 'pre-anamnese',
        titulo: 'Enviar e revisar a pré-anamnese por link',
        perfis: ['cm', 'familia'],
        resumo:
          'O CM titular pode coletar relatos iniciais em texto, revisar a origem e aproveitar informações pertinentes na Anamnese.',
        quando:
          'Antes de uma entrevista ou para complementar contexto com a família ou com paciente adulto, dentro das regras da equipe.',
        caminho:
          'Case Manager › Casos › Anamnese › painel Pré-anamnese. No cadastro guiado, a opção aparece depois de Consentimentos e autorizações quando disponível. Pessoa convidada › link recebido.',
        passos: [
          'Confira o caso e escolha Gerar link para a família. Para paciente adulto, use a opção correspondente quando elegível e confirme a autorização explícita solicitada no formulário.',
          'Use Copiar link e envie somente ao destinatário autorizado pelo canal combinado com a equipe.',
          'A pessoa convidada abre o link, preenche o relato em texto, revisa as respostas e confirma o envio. Se expirou ou já foi utilizado, deve falar com a equipe.',
          'De volta à Anamnese, o CM abre o relato recebido, compara com o conteúdo profissional e seleciona o que realmente aproveitar. Confira a origem antes de confirmar.',
        ],
        configurar: [
          'A emissão depende da função do CM e do vínculo vigente. O link é individual, de uso único, e a coleta publicada é textual.',
        ],
        conferir: [
          'O envio apresenta confirmação à pessoa convidada. O CM vê o relato para revisão e, quando o incorpora, confere a procedência na Anamnese.',
        ],
        duvidas: [
          {
            pergunta: 'Posso usar esse link para criar o login da família?',
            resposta:
              'O link de pré-anamnese serve ao relato solicitado e é de uso único. Para entrar no portal, consulte Vincular ou revisar o acesso da família.',
          },
        ],
        relacionados: ['anamnese', 'acesso-familia', 'documentos'],
      },
      {
        id: 'linha-tempo',
        titulo: 'Conferir a Linha do tempo',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo:
          'Reúne acontecimentos e registros do caso numa sequência para localizar o que aconteceu e abrir a fonte.',
        quando:
          'Ao preparar uma passagem de cuidado, revisar uma mudança ou verificar se uma informação foi publicada.',
        caminho: 'Casos › abra o caso › Linha do tempo.',
        passos: [
          'Localize o período de interesse e ajuste os filtros disponíveis.',
          'Confira o tipo do evento, a data e a autoria exibida. Abra o registro de origem para entender o contexto.',
          'Se faltar algo, confira filtros e audiência e depois procure na seção de origem.',
        ],
        configurar: [
          'O conteúdo vem das seções que registram eventos. Use o vínculo e a audiência previstos para cada documento ou registro.',
        ],
        conferir: ['O evento abre no mesmo caso e na fonte esperada.'],
        duvidas: [
          {
            pergunta: 'A data em que ocorreu o fato é a mesma da publicação?',
            resposta:
              'Ao revisar, confira os campos exibidos e preserve a data do acontecimento no registro original.',
          },
        ],
        relacionados: ['visao', 'diario', 'documentos'],
      },
    ],
  },
  {
    id: 'registrar-acompanhamento-e-plantao',
    titulo: 'Registrar acompanhamento e plantão',
    tarefas: [
      {
        id: 'diario',
        titulo: 'Registrar evolução e publicar no Diário',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo:
          'O Diário guarda o registro datado do acompanhamento e pode informar a equipe ou a família conforme a audiência selecionada.',
        quando:
          'Depois de um atendimento, para registrar algo observado ou relatar uma mudança relevante no cuidado.',
        caminho: 'Casos › abra o caso › Diário. O cabeçalho pode oferecer Registrar evolução.',
        passos: [
          'Para comparar atendimentos, abra Evoluções por período. Escolha Semana ou Mês e a Data de referência. Ver registro no Diário leva à evolução original. A consulta é interna e reúne somente as evoluções profissionais vigentes pela data do atendimento.',
          'Confira o caso e a data do acontecimento. Descreva de forma objetiva o que ocorreu, o que foi feito e o que pede atenção.',
          'Se usar áudio ou ditado onde disponível, confira o texto resultante e corrija nomes, horários e sentidos antes de enviar.',
          'Use Salvar rascunho para retomar depois. Para compartilhar, confira a audiência declarada e use Publicar.',
          'Se precisar corrigir uma entrada publicada, procure a ação de correção que a tela autoriza e confira a versão resultante.',
        ],
        configurar: [
          'Audiência depende do tipo de registro e do seu acesso. A Administração pode configurar políticas do áudio e orientações de uso do Diário.',
        ],
        conferir: [
          'A entrada publicada aparece no Diário com caso, data, autoria e audiência esperados. Registros internos devem seguir a audiência informada.',
        ],
        duvidas: [
          {
            pergunta: 'Posso deixar uma tarefa urgente só no Diário?',
            resposta:
              'Use também o canal de retorno combinado com a equipe e registre a ação ou pendência adequada.',
          },
        ],
        relacionados: ['turno', 'plantaoficha', 'familia-diario', 'pendencias'],
      },
      {
        id: 'turno',
        titulo: 'Abrir, registrar e encerrar Meu turno',
        perfis: ['cm', 'profissional'],
        resumo:
          'Registra a execução do plantão, o que foi feito e o que precisa passar à próxima pessoa.',
        quando: 'Ao assumir um plantão e antes de encerrar a cobertura.',
        caminho: 'Seu dia › Meu turno ou Casos › abra o caso › Meu turno.',
        passos: [
          'Abra a atribuição correta e confira caso e janela de execução. Inicie ou retome o turno.',
          'Em Registrar turno, preencha o que foi executado, observações e pendências. Salve antes de encerrar.',
          'Prepare a Passagem de turno para sinalizar o que continua pendente ou requer atenção da próxima pessoa.',
          'Revise e confirme o encerramento. Se o horário executado divergir do previsto, use os campos de justificativa ou declaração oferecidos.',
        ],
        configurar: [
          'A Administração ou quem tem alçada prepara a escala e as opções do modelo de ficha. O acesso ao turno depende da atribuição e do vínculo.',
        ],
        conferir: [
          'O registro salvo, a situação do turno e o resumo de passagem aparecem nos espaços destinados à execução e à equipe.',
        ],
        duvidas: [
          {
            pergunta: 'Acho que o turno ficou aberto.',
            resposta:
              'Reabra Meu turno e confira a situação e se o registro foi salvo antes de repetir a confirmação.',
          },
        ],
        relacionados: ['escala', 'plantaoficha', 'relatorios-cuidado'],
      },
      {
        id: 'plantaoficha',
        titulo: 'Preencher a ficha de plantão e os registros da AT',
        perfis: ['cm', 'profissional'],
        resumo:
          'O modelo de ficha organiza o registro detalhado do plantão, com campos de observação, fontes e pendências disponíveis à função.',
        quando:
          'Quando a sua rotina de atendimento exigir ficha de plantão ou complemento ao registro do turno.',
        caminho:
          'Casos › caso › Meu turno ou Seções › Trabalho e plantão › Execução e relatórios. Abra a ficha associada ao turno quando disponível.',
        passos: [
          'Abra a ficha do turno correto. Preencha os campos obrigatórios e indique como obteve a informação.',
          'Use as opções de nota interna e de conteúdo marcado para compartilhamento conforme a orientação da equipe.',
          'Salve o rascunho se precisar continuar. Use Publicar ficha do plantão depois de conferir datas, campos e audiência.',
          'Em uma correção, preserve o registro publicado e use Publicar correção quando disponível.',
        ],
        configurar: [
          'Administração › Modelos de cuidado › Modelo da ficha de plantão e Opções de estado emocional.',
        ],
        conferir: [
          'A equipe autorizada consegue abrir a ficha publicada para o mesmo turno. Confirme a audiência do conteúdo antes de compartilhá-lo com a família.',
        ],
        duvidas: [
          {
            pergunta: 'Um campo esperado não aparece.',
            resposta:
              'Confira o modelo vigente e o estado da ficha com a Administração. Um modelo editado tem seu próprio fluxo de publicação.',
          },
        ],
        relacionados: ['turno', 'diario', 'modelos', 'relatorios-cuidado'],
      },
      {
        id: 'relatorios-cuidado',
        titulo: 'Consultar execução, passagens e relatórios do cuidado',
        perfis: ['administracao', 'cm', 'profissional', 'familia'],
        resumo:
          'Permite à equipe revisar o trabalho executado e à família consultar relatórios que recebeu.',
        quando:
          'Para passagem de equipe, supervisão, conferência do período ou acompanhamento familiar.',
        caminho:
          'Na equipe, ficha › Execução e relatórios ou Relatórios do cuidado. Na família, abra Relatórios do cuidado na área da pessoa.',
        passos: [
          'Abra a pessoa antes de consultar. Em Relatórios do cuidado › Relatório, escolha Consolidado diário ou Consolidado de sete dias, informe Início do período e use Consultar relatório. Para ver um turno do período consultado, escolha Relatório de um turno, selecione Turno consultado e consulte novamente.',
          'Confira os registros que sustentam o relatório, a autoria, o estado da publicação e a audiência.',
          'Se a equipe tiver autorização de exportação, confira o intervalo, preencha Destinatário da exportação e Propósito da exportação e escolha Emitir PDF do período consultado. Se a resposta demorar, use Conferir emissão anterior de PDF antes de repetir a emissão.',
        ],
        configurar: [
          'O que chega à família depende da audiência e da publicação pela equipe. Os formatos de relatório obedecem aos modelos e permissões disponíveis.',
        ],
        conferir: [
          'O relatório mostra o paciente, o período e a situação esperados. A família confere somente o que recebeu.',
        ],
        duvidas: [
          {
            pergunta: 'Posso baixar um PDF clínico da Anamnese por aqui?',
            resposta:
              'Cada relatório tem uma finalidade. A amostra de PDF interno da Anamnese está em demonstração, com dados fictícios.',
          },
        ],
        relacionados: ['plantaoficha', 'documentos', 'relatorio-familia'],
      },
    ],
  },
  {
    id: 'planejamento-pendencias-e-comunicacao',
    titulo: 'Planejamento, pendências e comunicação',
    tarefas: [
      {
        id: 'plano',
        palavrasChave: [
          'PTI',
          'PFI',
          'área terapêutica',
          'área funcional',
          'plano guiado',
          'aprovar selecionadas',
          'publicar para a família',
          'tarefas por objetivo',
        ],
        titulo: 'Montar e revisar o Plano de cuidado',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo: 'Organiza objetivos, acompanhamento e trabalho combinado para o caso.',
        quando:
          'Após reunir contexto suficiente, em revisões periódicas ou ao mudar a prioridade do cuidado.',
        caminho: 'Casos › caso › Plano de cuidado.',
        passos: [
          'Em Contexto, confira o que veio da entrevista, a fonte e a data. Use Abrir Anamnese para consultar a ficha ou Usar como ponto de partida para abrir um rascunho de objetivo. Revise o texto e retire informações reservadas antes de compartilhar.',
          'Em Planejamento, escolha Montar o primeiro objetivo ou Adicionar objetivo. Confira o resultado de envios pendentes. Preencha a área, a situação inicial, o resultado esperado, a forma de acompanhar e o responsável. Diferencie o prazo da meta da data prevista de revisão. Use Salvar objetivo.',
          'Quando aparecer “A qual plano pertence?”, escolha PTI ou PFI. Use Sem classificação e Revisar objetivo para classificar uma meta existente. Confira a área antes de salvar.',
          'Em Validação e família, a Administração ou a coordenação habilitada do caso pode publicar metas. Abra Conferir conteúdo e confira o número da versão de cada meta interna. Marque as que deseja aprovar, use Aprovar selecionadas e confira a lista antes de usar Confirmar aprovação. As metas aprovadas continuam internas até a publicação.',
          'Para liberar o acesso, selecione apenas as versões aprovadas que a família deve ler. Use Publicar para a família, confira as metas e versões na confirmação e escolha Publicar no portal. Se a operação parar, confira o resultado de cada meta antes de repetir. Se houver várias páginas, confira cada uma.',
          'Em Relatório para a família, escolha No Portal para conferir o conteúdo publicado. Simular com metas internas mostra uma prévia restrita à equipe. A simulação não libera o conteúdo para a família.',
          'Em Execução, confira as tarefas, os prazos e os responsáveis. No objetivo, use Criar tarefa deste objetivo. Revise a descrição, o vínculo e o prazo antes de criar. Use Gerenciar tarefas para atribuir ou atualizar o andamento.',
          'Em Reavaliação, compare as medidas registradas e a próxima revisão. Para mudar a meta, use Revisar objetivo. Para registrar a avaliação do plano, volte a Planejamento e use Registrar revisão quando disponível.',
        ],
        configurar: [
          'A Administração mantém Modelos de plano e Campos do plano de cuidado em Modelos de cuidado. Use modelos como ponto de partida e adapte objetivos ao caso.',
        ],
        conferir: [
          'Objetivos ativos, estado e próximos prazos aparecem no caso. A revisão tem uma próxima ação identificável.',
        ],
        duvidas: [
          {
            pergunta: 'Como escrevo uma meta que dê para acompanhar?',
            resposta:
              'Exemplo fictício de organização, sujeito à validação da equipe. Em Objetivo, escreva “Realizar uma rotina combinada”. Em Situação inicial, registre “2 dias por semana”. Em Como observar o progresso, descreva a contagem semanal. Em Valor atual observado, informe 3 somente se medido. Em Resultado esperado, indique “4 dias por semana”. Escolha Responsável, Data de revisão e Prazo do resultado conforme o combinado. Compare valores na mesma unidade.',
          },
          {
            pergunta: 'PTI, PFI, plano de crise ou tarefa?',
            resposta:
              'PTI organiza objetivos terapêuticos e PFI organiza objetivos funcionais. A equipe decide a classificação. O Plano de crise tem fluxo e aprovação próprios. Para uma ação com prazo e responsável que contribui para a meta, crie uma tarefa do objetivo.',
          },
          {
            pergunta: 'Se eu revisar uma meta, a família vê o novo texto imediatamente?',
            resposta:
              'Confira a versão em Validação e família. Uma revisão interna precisa de nova aprovação e publicação para aparecer no portal. Confira No Portal antes de informar à família qual versão está disponível. A aprovação não envia a revisão.',
          },
          {
            pergunta: 'Como compartilhar uma meta ou várias? Quem recebe?',
            resposta:
              'No objetivo individual, procure Compartilhar com a família se disponível. Em lote, selecione as versões aprovadas em Validação e família e use Publicar para a família. Confira cada descrição e versão antes de Publicar no portal. Todas as famílias vinculadas ao caso poderão ler. Se houver informação reservada, suspenda a publicação e revise com a equipe.',
          },
          {
            pergunta: 'A publicação parou depois da segunda meta. Posso repetir todas?',
            resposta:
              'Confira quantas foram confirmadas e quais aparecem em No Portal. Compare as versões e as páginas. Retome apenas as que ficaram internas e ainda devem ser publicadas. Se o resultado estiver incerto, consulte novamente antes de repetir.',
          },
          {
            pergunta: 'Concluir todas as tarefas encerra o plano?',
            resposta:
              'Confira as tarefas em Execução e as medidas em Reavaliação. Uma atividade concluída não comprova o resultado do objetivo. Registre com a equipe a medida observada e a decisão sobre o plano na revisão.',
          },
          {
            pergunta: 'Objetivo e tarefa significam a mesma coisa?',
            resposta:
              'O objetivo é o resultado a atingir. A tarefa é um trabalho concreto que pode contribuir para ele.',
          },
        ],
        relacionados: ['tarefas', 'pendencias', 'anamnese', 'visao', 'modelos'],
      },
      {
        id: 'tarefas',
        palavrasChave: ['objetivo do plano', 'vincular tarefa', 'ação realizada'],
        titulo: 'Atribuir e acompanhar tarefas',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo:
          'A equipe vinculada ao caso cria e edita tarefas. O CM que gere o caso e a Administradora autorizada podem atribuir uma conta responsável.',
        quando: 'Para repartir trabalho e acompanhar ações que precisam de execução e confirmação.',
        caminho: 'Casos › caso › Tarefas. Confira também tarefas apresentadas em Seu dia.',
        passos: [
          'Abra a lista e confira se já existe uma tarefa para a mesma ação.',
          'Abra Nova tarefa, preencha descrição, prazo, prioridade e anotações. Em Objetivo do plano, quando disponível, escolha a meta relacionada ou Sem vínculo com objetivo. Confira a conta responsável e use Criar tarefa. Se a atribuição falhar, abra a tarefa já criada para tentar atribuir novamente.',
          'Para acompanhar a execução, use Editar tarefa e anotar andamento. Registre a Ação realizada, confira o estado e use Salvar tarefa. No Plano de cuidado, abra Execução para consultar a meta, o responsável e o prazo de cada tarefa.',
          'Em Tarefas, abra Histórico de alterações na tarefa para consultar as versões disponíveis à equipe. No Plano de cuidado › Execução, expanda Progresso e anotações. Confira o estado e a data de cada registro antes de repetir uma anotação. O histórico interno fica restrito à equipe autorizada.',
          'Para atribuir, a Administradora autorizada ou o CM que gere o caso seleciona Responsável (conta da equipe) numa tarefa já criada e usa Atribuir responsável. Se já houver alguém escolhido, use Trocar responsável.',
          'Ao executar, atualize o estado e registre a informação necessária para que a coordenação confira o resultado.',
        ],
        configurar: [
          'Escolha uma conta elegível da equipe com acesso ao caso. A Administradora consulta e atribui, enquanto a equipe vinculada cria e edita o conteúdo. Para a tarefa de cadastro guiado, use o repasse ou a ação do fluxo original.',
        ],
        conferir: ['A tarefa aparece no caso certo, com responsável, estado e prazo esperados.'],
        duvidas: [
          {
            pergunta: 'Como vinculo uma tarefa já existente sem criar outra?',
            resposta:
              'Abra Tarefas e localize a ação. Em Editar tarefa e anotar andamento, confira Objetivo do plano, escolha a meta do mesmo caso e use Salvar tarefa. Reabra Execução no plano e confira o vínculo. Se a opção estiver indisponível, confira a leitura dos objetivos com o CM.',
          },
          {
            pergunta: 'A tarefa foi criada, mas ficou sem responsável. Como corrigir?',
            resposta:
              'Mantenha a tarefa criada. A Administração autorizada ou o CM que gerencia o caso pode selecionar Responsável (conta da equipe) e usar Atribuir responsável. Se a pessoa faltar na lista, confirme a conta e o vínculo com o caso antes de tentar novamente.',
          },
          {
            pergunta: 'Onde encontro o que estava anotado antes?',
            resposta:
              'Para a equipe autorizada, abra Histórico de alterações na tarefa. Compare as versões disponíveis com o estado atual. O histórico é limitado e pode não conter todas as versões antigas. A família não recebe essas notas pelo relatório do plano.',
          },
          {
            pergunta: 'A tarefa saiu da minha lista.',
            resposta: 'Confira o estado, os filtros e o responsável atual no caso.',
          },
        ],
        relacionados: ['plano', 'pendencias', 'continuar'],
      },
      {
        id: 'pendencias',
        titulo: 'Tratar pendências, configurar periodicidade e acompanhar etapas',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo:
          'Mostra o que precisa de retorno, quando revisar e em que etapa está o acompanhamento.',
        quando:
          'Na triagem do dia, ao combinar ritmo de atualizações ou ao revisar tarefas atrasadas.',
        caminho:
          'Casos › caso › Pendências. Na Visão, confira Pendências e próxima revisão e Etapa atual.',
        passos: [
          'Leia o motivo da pendência, o responsável e o prazo. Abra a seção de origem antes de marcar como tratada.',
          'Em Casos, a etiqueta Frequência a combinar indica que ainda falta combinar de quanto em quanto tempo atualizar o caso. Abra a ajuda Frequência de atualização junto da etiqueta para entender o aviso.',
          'Em Pessoas e ajustes › Preferências do caso, ajuste a frequência de atualização, a próxima revisão acordada, a antecedência do aviso e o prazo de retorno de encaminhamentos, conforme a permissão da sua conta.',
          'Use a ação de etapa na Visão se o acompanhamento mudou de fase. Consulte o histórico quando precisar entender uma passagem.',
        ],
        configurar: [
          'A regra geral de dias sem registro fica em Administração › Regras de funcionamento › Configuração do sistema. Em Preferências do caso também se ajusta o intervalo de revisão do plano, conforme a permissão da conta.',
        ],
        conferir: [
          'Próxima revisão, etapa e motivos de atenção refletem apenas o que foi confirmado.',
        ],
        duvidas: [
          {
            pergunta: 'Baixei uma pendência, mas a fila ainda chama atenção.',
            resposta:
              'Abra o caso e verifique se há outro motivo ativo, como atraso, falta de registro ou retorno da equipe.',
          },
        ],
        relacionados: ['seu-dia', 'plano', 'orientacoes'],
      },
      {
        id: 'orientacoes',
        titulo: 'Registrar orientações e encaminhamentos',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo:
          'Orientações documentam o que foi combinado. Encaminhamentos registram uma ação ou retorno esperado de outra pessoa ou serviço.',
        quando: 'Depois de orientar a família ou encaminhar uma demanda durante o acompanhamento.',
        caminho: 'Casos › caso › Seções › Acompanhamento › Orientações ou Encaminhamentos.',
        passos: [
          'Abra a seção apropriada e confira o contexto e as pendências já existentes.',
          'Registre o conteúdo autorizado, a data, quem recebeu e o retorno esperado nos campos disponíveis.',
          'Para orientação à família, confira a audiência e a ação de compartilhamento. Nos encaminhamentos, atualize o retorno quando ele acontecer.',
        ],
        configurar: [
          'Se houver um prazo de retorno aplicável ao caso, confira o prazo em Preferências do caso.',
        ],
        conferir: [
          'A orientação aparece no caso e o encaminhamento indica a situação. Se foi compartilhado, confira o destino previsto.',
        ],
        duvidas: [
          {
            pergunta: 'Onde a família lê a orientação?',
            resposta:
              'Na área de Orientações da pessoa acompanhada, quando a equipe publica conteúdo para esse acesso.',
          },
        ],
        relacionados: ['pendencias', 'familia-portal', 'diario'],
      },
      {
        id: 'crise',
        titulo: 'Consultar ou atualizar o Plano de crise',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo: 'Reúne combinados, sinais e contatos do plano de crise para a equipe autorizada.',
        quando: 'Em revisões de planejamento e ao consultar a conduta registrada para o caso.',
        caminho:
          'Casos › caso › Seções › Saúde e contexto › Plano de crise, quando habilitado para o caso e o perfil.',
        passos: [
          'Confira se o caso está correto e leia a situação do plano.',
          'Se tiver alçada, revise sinais, ações, contatos e demais campos conforme o padrão da organização.',
          'Encaminhe a aprovação no fluxo indicado e confira a versão que ficou vigente.',
        ],
        configurar: [
          'Administração › Pessoas e acessos › Contas e permissões › Plano de crise. A disponibilidade também depende da habilitação no caso.',
        ],
        conferir: ['A versão vigente e seu estado de aprovação aparecem na ficha autorizada.'],
        duvidas: [
          {
            pergunta: 'Preciso de atendimento agora.',
            resposta:
              'Siga o plano e acione os canais de urgência definidos pela Francescato. A atualização do registro serve à coordenação.',
          },
        ],
        relacionados: ['plano', 'modelos', 'ajuda'],
      },
    ],
  },
  {
    id: 'documentos-e-informacao-para-a-familia',
    titulo: 'Documentos e informação para a família',
    tarefas: [
      {
        id: 'documentos',
        titulo: 'Anexar, encontrar e compartilhar documentos',
        perfis: ['administracao', 'cm', 'profissional', 'familia'],
        resumo:
          'A ficha mantém documentos do caso com tipo e audiência. Para a família, mostra os documentos compartilhados.',
        quando:
          'Ao registrar um termo, referência de cuidado ou arquivo relevante, ou para recuperar um documento que a equipe publicou.',
        caminho:
          'Casos › caso › Documentos. A equipe pode usar Anexar documento no cabeçalho. A família abre Documentos no próprio portal.',
        passos: [
          'Confira caso, finalidade e tipo de documento. Procure uma versão já existente antes de anexar.',
          'Se sua conta puder anexar, selecione o arquivo e preencha título, tipo e demais campos solicitados. Confira quem poderá ver antes de confirmar.',
          'Abra o documento pela ficha e confira se o conteúdo e a versão correspondem ao que queria registrar.',
          'Para compartilhar, use o fluxo e a audiência previstos na tela. No cadastro guiado, Consentimentos e autorizações fixa a categoria Termo e a audiência Só a equipe para o termo assinado.',
        ],
        configurar: [
          'Administração › Regras de funcionamento › Configuração do sistema › Pasta raiz dos documentos e Administração › Regras de funcionamento › Integrações, conforme o acesso. A pasta institucional e as credenciais são gerenciadas pela organização.',
        ],
        conferir: ['O documento aparece no caso correto e abre para a audiência autorizada.'],
        duvidas: [
          {
            pergunta: 'Por que a opção de envio está indisponível?',
            resposta:
              'Confira o perfil, o vínculo, a configuração da pasta e a mensagem apresentada. Compartilhar via app e conceder acesso externo ao Drive são ações distintas.',
          },
        ],
        relacionados: ['consentimentos', 'relatorio-familia', 'integracoes'],
      },
      {
        id: 'consentimentos',
        titulo: 'Arquivar consentimentos e autorizações',
        perfis: ['administracao', 'cm', 'profissional'],
        resumo:
          'Guarda a evidência de autorizações já obtidas e ajuda a localizar o documento na ficha.',
        quando: 'Ao iniciar o atendimento ou ao receber um termo novo ou atualizado.',
        caminho:
          'Casos › caso › Documentos. Para o Case Manager (CM) titular, também Cadastro guiado › Consentimentos e autorizações.',
        passos: [
          'Confira pessoa, finalidade, período e se o termo que recebeu está assinado.',
          'Se você for o CM titular, abra Anexar termo assinado na etapa Consentimentos e autorizações, selecione o arquivo e use Anexar e continuar. A etapa fixa a categoria Termo e a audiência Só a equipe.',
          'Na seção Documentos fora do guia, selecione o arquivo e confira a categoria e a audiência conforme o documento e sua autorização.',
          'Abra o comprovante salvo. Se usou Documentos, confira a audiência escolhida. Se anexou pelo cadastro guiado como CM titular, volte ao guia e confirme o estado da etapa.',
        ],
        configurar: [
          'Use os modelos e a política da Francescato. O envio de documento depende da configuração de armazenamento.',
        ],
        conferir: [
          'Em Documentos, confira se o termo está no caso correto e se a audiência corresponde à selecionada. O CM titular que anexou pelo guia também confirma o Termo interno na etapa.',
        ],
        duvidas: [
          {
            pergunta: 'Anexar um pedido de assinatura já vale como consentimento?',
            resposta:
              'Confirme a assinatura e o conteúdo conforme a política antes de registrar o termo como concluído.',
          },
        ],
        relacionados: ['documentos', 'continuar', 'pre-anamnese'],
      },
      {
        id: 'relatorio-familia',
        titulo: 'Preparar e publicar o Relatório à família',
        perfis: ['cm', 'familia'],
        resumo:
          'Permite ao CM reunir o que a família deve receber sobre um período de acompanhamento.',
        quando: 'Na revisão periódica ou para entregar à família o resumo previsto pela equipe.',
        caminho:
          'Equipe › caso › Seções › Documentos e relatórios › Relatório à família. Família › área da pessoa › relatório disponibilizado.',
        passos: [
          'Confira o caso, o período e o que a família já recebeu.',
          'Revise as informações que serão apresentadas e confirme o conteúdo com a equipe quando necessário.',
          'Após revisar, use Publicar para a família quando a ação estiver disponível. A família consulta pela sua própria conta.',
        ],
        configurar: ['A publicação depende da função de CM no caso e das opções habilitadas.'],
        conferir: [
          'Data, período e público do relatório estão corretos, e o estado indica que a publicação foi concluída.',
        ],
        duvidas: [
          {
            pergunta: 'Qual relatório devo escolher para uma reunião?',
            resposta:
              'Para discutir prioridades com a equipe, use Visão do caso › Relatórios › Reunião e pendências. Para metas já compartilhadas, use o Relatório para a família no Plano de cuidado. Para a devolutiva do mês, use Relatório à família. Para plantões, use Relatórios do cuidado. Antes de projetar ou exportar, confira o público de cada documento.',
          },
          {
            pergunta: 'O rascunho fica visível à família?',
            resposta:
              'Siga a indicação de audiência e de estado. A entrega ocorre pelo fluxo explícito de publicação.',
          },
        ],
        relacionados: ['relatorios-cuidado', 'familia-portal', 'documentos'],
      },
      {
        id: 'exportar',
        titulo: 'Exportar dados autorizados do caso',
        perfis: ['administracao', 'cm'],
        resumo:
          'Permite preparar uma cópia dos dados e documentos que o fluxo de exportação autoriza para o caso.',
        quando: 'Em uma solicitação justificada de cópia ou tratamento formal de dados.',
        caminho:
          'Casos › caso › Seções › Documentos e relatórios › Exportação, quando disponível ao perfil.',
        passos: [
          'Confira caso, finalidade, pessoa solicitante e direitos de acesso antes de abrir a exportação.',
          'Se autorizado, indique as opções de escopo oferecidas, siga a confirmação e aguarde o resultado.',
          'Confira o conteúdo e registre a entrega no fluxo institucional. Use o canal e o destinatário autorizados.',
        ],
        configurar: [
          'A exportação depende de vínculo ou alçada e da finalidade. Solicitações formais seguem Administração › Registros e privacidade › Pedidos de dados pessoais.',
        ],
        conferir: [
          'O pacote gerado corresponde ao caso, à finalidade e às categorias autorizadas.',
        ],
        duvidas: [
          {
            pergunta: 'Exportação é o mesmo que compartilhar um arquivo no portal?',
            resposta:
              'Para entregar um documento específico à família, use a função apropriada de Documentos. A exportação atende pedidos de cópia em escopo controlado.',
          },
        ],
        relacionados: ['documentos', 'governanca'],
      },
      {
        id: 'familia-portal',
        palavrasChave: ['paciente', 'familiar', 'falar com a equipe'],
        titulo: 'Navegar no portal da família',
        perfis: ['familia'],
        resumo:
          'É a área em que a família acompanha o que a equipe disponibilizou e comunica acontecimentos sobre a pessoa vinculada.',
        quando:
          'Para consultar orientação, documento, agenda, aviso ou relatório e falar com a equipe.',
        caminho:
          'Após entrar, abra a pessoa acompanhada. Use as opções da área familiar, como Documentos, Orientações, Agenda e Relatórios do cuidado.',
        passos: [
          'Se houver mais de uma pessoa na carteira, escolha a correta e confirme o nome.',
          'Abra Avisos para ver novidades. Acesse Documentos ou Orientações para consultar o conteúdo publicado.',
          'Em Círculo de relações, informe o nome, selecione Escola, Familiar ou Amigo e use Registrar relação. A indicação fica disponível para você e a equipe autorizada. Ela não cria uma conta ou um convite.',
          'Quando aparecer Pedir acesso para outra pessoa, confira o caso, informe E-mail da pessoa e use Enviar pedido. Acompanhe pelo recibo. A equipe avalia o pedido e a pessoa convidada precisa aceitar o convite para obter acesso.',
          'Em Agenda, confira a data e o horário do compromisso compartilhado.',
          'Em Objetivos do Plano, abra Ver Plano de cuidado ou Ver mais objetivos no Plano. Compare No início, Último registro e Nossa meta. A revisão prevista indica quando a equipe planeja reavaliar o objetivo. Em Relatório do plano, consulte os objetivos que a equipe publicou para você.',
          'Para registrar um acontecimento, abra Contar como foi o dia. Para solicitar contato, abra Pedir retorno, escreva o motivo e use Enviar mensagem. Confira a resposta no Diário junto do pedido. Essas opções dependem do acesso ao Diário.',
        ],
        configurar: [
          'A equipe pode vincular a conta Família ativa pelo e-mail cadastrado, depois do aceite do convite ou da troca da senha temporária. Cada conteúdo aparece conforme o público escolhido pela equipe.',
        ],
        conferir: [
          'Você vê os itens enviados para o seu acesso. Confirme a pessoa no cabeçalho antes de enviar um relato.',
        ],
        duvidas: [
          {
            pergunta: 'Sou familiar. Onde vejo as metas e os próximos passos?',
            resposta:
              'Abra Meu acompanhamento, confira a pessoa e use Ver plano ou Plano de cuidado. Em cada objetivo publicado, compare No início, Último registro e Nossa meta. Consulte a revisão prevista e o que foi combinado. O Relatório do plano reúne os objetivos compartilhados.',
          },
          {
            pergunta: 'Outra pessoa da família pode usar meu acesso?',
            resposta:
              'Cada pessoa deve usar a própria conta. Se estiver disponível, abra Pedir acesso para outra pessoa. Registrar uma relação no Círculo informa a equipe e não autoriza a entrada. Se a opção faltar, peça à equipe que confira o vínculo pelo canal institucional.',
          },
          {
            pergunta: 'Não vejo uma orientação que me disseram ter sido enviada.',
            resposta:
              'Confira a pessoa e peça à equipe para verificar se a orientação foi concluída e compartilhada com o seu acesso.',
          },
        ],
        relacionados: ['familia-diario', 'acesso-familia', 'entrar', 'ajuda'],
      },
      {
        id: 'familia-diario',
        palavrasChave: ['paciente', 'pedir retorno', 'mandar mensagem'],
        titulo: 'Enviar relato familiar',
        perfis: ['familia'],
        resumo: 'Registra um acontecimento do dia a dia no Diário para a equipe acompanhar.',
        quando:
          'Quando o paciente ou familiar com conta vinculada quiser registrar uma mudança de rotina ou pedir contato à equipe.',
        caminho: 'Portal da família › selecione a pessoa › Contar como foi o dia.',
        passos: [
          'Se quiser conversar com a equipe, abra Pedir retorno no portal e use Enviar mensagem. A resposta fica junto do pedido no Diário. Para registrar um acontecimento, continue em Contar como foi o dia.',
          'Confira a pessoa e a data. Escreva o que aconteceu, quando, e o que você observou ou fez.',
          'No Diário, preencha Quando aconteceu? e O que aconteceu?. Se quiser resposta, marque Gostaria de um retorno da coordenação quando disponível.',
          'A equipe do caso poderá ler o relato publicado. Escolha Salvar rascunho para continuar depois ou Publicar para enviar o relato.',
          'Abra o Diário novamente para confirmar o registro. Em caso de urgência, siga as orientações de atendimento em Como funciona.',
        ],
        configurar: [
          'As opções disponíveis dependem do vínculo e da configuração da equipe. O acesso de cada familiar é individual.',
        ],
        conferir: [
          'O relato aparece no Diário da pessoa correta com data e autoria do seu acesso.',
        ],
        duvidas: [
          {
            pergunta: 'Qual a diferença entre o Diário e a pré-anamnese?',
            resposta:
              'Use o Diário para fatos durante o acompanhamento. Use o link enviado pelo CM para responder ao levantamento prévio solicitado.',
          },
        ],
        relacionados: ['familia-portal', 'pre-anamnese', 'ajuda'],
      },
    ],
  },
  {
    id: 'administrar-acessos-e-configuracao',
    titulo: 'Administrar acessos e configuração',
    tarefas: [
      {
        id: 'acessos',
        titulo: 'Dar acesso à equipe e revisar concessões',
        perfis: ['administracao'],
        resumo:
          'Concede funções e casos aprovados a uma pessoa identificada e permite revisar ou revogar sua autorização.',
        quando: 'Na entrada, troca de papel, reorganização de equipe ou desligamento.',
        caminho:
          'Administração › Pessoas e acessos › Contas e permissões. Para incluir uma pessoa, escolha Dar acesso a alguém no índice.',
        passos: [
          'Identifique o e-mail exato da pessoa e confira se já existe uma conta ou concessão.',
          'Em Dar acesso a alguém, selecione a função, os casos e as permissões necessárias. Para uma conta interna nova, escolha E-mail e senha. Se o perfil for Família, o assistente já usa esse método.',
          'Use Gerar senha temporária ou digite uma senha forte de pelo menos 12 caracteres. Use Copiar senha temporária antes de avançar. Confira a pessoa e o resumo antes de confirmar. Após o envio, o aplicativo descarta a senha.',
          'Depois da criação, use Copiar instruções de acesso. Confira o endereço do aplicativo e o e-mail de destino. Envie as instruções à pessoa pelo canal autorizado. Entregue a senha temporária pessoalmente, em separado, e substitua o conteúdo da área de transferência.',
          'Enquanto aparecer Aguardando troca de senha, a pessoa deve entrar com a senha temporária, criar e confirmar a senha pessoal e escolher Trocar senha e entrar. Para uma conta Família, aguarde essa etapa antes de fazer o vínculo ao caso.',
          'Em Pessoas e contas, revise o cadastro e os vínculos. Na troca de função ou desligamento, retire a concessão correspondente e confira quais outras continuam válidas.',
          'Peça para a pessoa entrar com a própria conta e verificar a tarefa esperada.',
          'Na mesma central, em Equipe, use Gerenciar foto na conta interna desejada. Escolha uma imagem e salve, ou use Remover foto. A ação só muda a foto da conta selecionada.',
        ],
        configurar: [
          'Trate acesso global, agenda, Financeiro e vínculo com caso conforme as telas apropriadas. Evite ampliar o perfil só para fazer aparecer uma aba.',
        ],
        conferir: [
          'A concessão tem pessoa, papel e casos corretos. A lista de acessos reflete a alteração, e o usuário confirma a visão no próprio login.',
        ],
        duvidas: [
          {
            pergunta: 'A pessoa entrou com Google e não recebeu o caso.',
            resposta:
              'A identidade Google autentica a conta. Confira separadamente a concessão do caso e o e-mail cadastrado.',
          },
        ],
        relacionados: ['equipe-caso', 'acesso-familia', 'financeiro-acesso', 'perfis'],
      },
      {
        id: 'equipe-caso',
        titulo: 'Conferir a Equipe com acesso ao caso',
        perfis: ['administracao', 'cm'],
        resumo: 'Identifica a equipe vinculada a um caso e o contexto de suas atribuições.',
        quando:
          'Ao planejar cobertura, repassar uma tarefa ou conferir quem ainda precisa de acesso.',
        caminho: 'Casos › caso › Seções › Configuração do caso › Equipe com acesso.',
        passos: [
          'Confira o nome do caso e compare a equipe vinculada com as pessoas que executam o cuidado.',
          'Identifique o Case Manager de referência e os profissionais responsáveis. Use os comandos oferecidos para os ajustes que seu perfil permite.',
          'Se o vínculo depende de concessão administrativa, solicite ou execute o ajuste em Administração › Pessoas e acessos › Dar acesso a alguém ou Contas e permissões.',
        ],
        configurar: [
          'Quem acompanha o caso, papel declarado e concessão podem ser campos ou ações separados. Faça cada ajuste no lugar correspondente.',
        ],
        conferir: [
          'Uma pessoa vinculada abre o caso com a própria conta. Ao retirar o vínculo, confira a nova situação na gestão de acessos.',
        ],
        duvidas: [
          {
            pergunta: 'Posso usar a conta de um colega para conferir?',
            resposta:
              'A equipe testa com o próprio perfil ou com contas fictícias autorizadas, preservando identidade e autoria.',
          },
        ],
        relacionados: ['acessos', 'rede', 'escala'],
      },
      {
        id: 'acesso-familia',
        titulo: 'Vincular ou revisar o acesso da família',
        perfis: ['administracao', 'cm', 'familia'],
        resumo:
          'A equipe autorizada pode convidar uma pessoa da família por link, quando disponível, ou vincular uma conta ativa ao caso. Também pode conferir ou encerrar o acesso.',
        quando:
          'Quando alguém da família precisa acompanhar o cuidado no app, ou quando o acesso precisa ser atualizado.',
        caminho:
          'Casos › abra o caso › Pessoas e ajustes › Acesso da família. No celular, abra Mais. Para administrar contas, abra Administração › Pessoas e acessos › Contas e permissões.',
        passos: [
          'Se a família já usa o portal, inclusive após um convite, escolha Vincular uma conta existente no caso. Em Dar acesso, a Administradora também pode marcar Vincular familiar que já usa o portal, informar o e-mail da conta ativa e escolher os casos. Não crie outra senha.',
          'Se houver Pedidos de acesso familiar, a Administração ou o CM titular confere o destinatário e escolhe Aprovar ou Recusar. Após aprovação, a Administradora reabre Acesso da família, verifica a pessoa e copia o link individual para entrega pelo canal autorizado.',
          'Se a opção estiver disponível em Acesso da família, a Administradora confere o caso, informa o e-mail da pessoa da família, marca a autorização e escolhe Autorizar e criar link de convite.',
          'Confira a validade e use Copiar link antes de fechar a janela. Envie o link pessoal pelo canal combinado somente à pessoa convidada. Quem tiver o link poderá usá-lo.',
          'A pessoa abre o link. Se a conta é nova, cria uma senha, confirma o convite e entra com o e-mail indicado. Se já tem conta Família nesse e-mail, entra com a senha habitual para confirmar o convite. O aceite vincula a conta ao caso autorizado e o link não pode ser reutilizado.',
          'Antes do aceite, a Administradora pode escolher Desativar link ou Gerar novo link de convite em Acesso da família. Gerar outro invalida o anterior.',
          'Sem convite, a Administradora autorizada pode usar Criar conta da família na ficha. Confira a pessoa e o caso e siga as etapas do assistente. Se a conta já existe e está ativa, vá direto a Vincular uma conta existente.',
          'Use Gerar senha temporária ou digite uma senha de pelo menos 12 caracteres. Antes de enviar o cadastro, use Copiar senha temporária. Entregue a senha pessoalmente. Após criar a conta, use Copiar instruções de acesso para enviar em separado o endereço do aplicativo e o e-mail de entrada.',
          'A pessoa abre Entrar com e-mail e senha e informa o e-mail cadastrado e a senha temporária. Em Nova senha, cria uma senha pessoal diferente, com pelo menos 12 caracteres. Repete em Confirme a nova senha e escolhe Trocar senha e entrar. A sessão abre automaticamente.',
          'Depois da troca de senha, a Administradora autorizada ou o CM responsável abre Acesso da família no caso, preenche E-mail da conta da família e Motivo e aciona Dar acesso ao caso. Confira o endereço e o caso antes de confirmar. Use Revisar acessos para verificar o vínculo.',
          'Se precisar retirar o vínculo, use Encerrar acesso e informe o motivo. A retirada do acesso ao caso tem efeito imediato.',
        ],
        configurar: [
          'Cada familiar usa a própria conta e tem um vínculo individual ao caso. O link de pré-anamnese permite enviar um relato e tem finalidade separada do acesso ao portal.',
        ],
        conferir: [
          'A família enxerga a pessoa vinculada e os itens compartilhados. A equipe confere o estado da concessão.',
        ],
        duvidas: [
          {
            pergunta:
              'A pessoa já acompanha outro caso e o e-mail não foi localizado. Crio outra conta?',
            resposta:
              'Confira no sistema se a conta é do perfil Família, está ativa e usa o mesmo e-mail cadastrado. Se aparecer Aguardando troca de senha, oriente a pessoa a concluir a primeira entrada. Verifique Revisar acessos no caso correto. Se persistir a dúvida, peça ajuda à Administração sem divulgar o endereço ou a senha no chat.',
          },
          {
            pergunta: 'Já registrei o e-mail do contato em Novo caso. Ele já recebe acesso?',
            resposta:
              'O contato cadastrado serve à ficha. O acesso depende do aceite do convite ou do vínculo concedido em Dar acesso ao caso.',
          },
        ],
        relacionados: ['entrar', 'rede', 'familia-portal', 'pre-anamnese'],
      },
      {
        id: 'modelos',
        titulo: 'Configurar os modelos de cuidado',
        perfis: ['administracao'],
        resumo:
          'Padroniza opções e estruturas para o plano, a ficha de plantão e as funções relacionadas ao cuidado.',
        quando: 'Ao ajustar o padrão de coleta ou adicionar uma opção aprovada para a equipe.',
        caminho:
          'Administração › Modelos de cuidado › Roteiro de anamnese, Modelos de plano, Campos do plano de cuidado, Modelo da ficha de plantão, Papéis na rede de cuidado ou Opções de estado emocional. Para definir quem aprova o plano de crise, abra Administração › Pessoas e acessos › Contas e permissões › Plano de crise.',
        passos: [
          'Abra o modelo adequado e leia o estado vigente e o alcance da alteração.',
          'No Roteiro de anamnese, escolha a Pergunta do roteiro ou Nova pergunta. Confira Seção, Pergunta, Tipo de resposta e Aplicável a. Para listas, revise as Opções. Observe a Prévia para o profissional antes de decidir.',
          'Se aparecer Em validação, Permitir complemento e Obrigatoriedade fazem parte da simulação. Use Baixar proposta para revisão antes de sair. A prévia é temporária e mantém o roteiro em uso.',
          'Edite os itens aprovados com a coordenação. Antes de salvar ou publicar, confira quais campos são obrigatórios e as consequências para a equipe.',
          'Confira como o modelo aparece na tela que o usa, com caso e conta fictícios quando estiver homologando.',
        ],
        configurar: [
          'Modelo do plano define referências reutilizáveis. Modelo da ficha orienta o plantão. Papéis declarados, estado emocional e alçada de crise têm telas próprias.',
        ],
        conferir: [
          'O modelo ou catálogo aparece com o nome e o estado esperados na origem. A equipe vê as opções quando abre o fluxo correspondente.',
        ],
        duvidas: [
          {
            pergunta: 'Alterar um modelo muda automaticamente todas as fichas já publicadas?',
            resposta:
              'Confira o alcance e o aviso da ação exibida. Use uma jornada de conferência antes de comunicar uma mudança à equipe.',
          },
        ],
        relacionados: ['plano', 'plantaoficha', 'rede', 'crise'],
      },
      {
        id: 'configuracao',
        titulo: 'Ajustar a Configuração do sistema',
        perfis: ['administracao'],
        resumo:
          'Altera parâmetros da operação, sugestões do roteiro e conteúdo institucional que a equipe consulta.',
        quando:
          'Ao manter as regras de atendimento, ajustar catálogos ou habilitar funções autorizadas.',
        caminho: 'Administração › Regras de funcionamento › Configuração do sistema.',
        passos: [
          'Localize o ajuste e leia sua descrição antes de mudar. Confira o valor atual e quem registrou a última alteração, quando exibido.',
          'Para o Roteiro sugerido da anamnese, escreva uma pergunta por linha, com Seção :: Pergunta. Para sugestão etária, siga o formato mostrado na própria tela para infantil, adolescente ou adulto.',
          'Para a Central, configure Dias sem registro para pedir atenção conforme o combinado. Para Como funciona, publique horários, canais e regras reais da organização.',
          'Salve o ajuste específico e confirme o valor na mesma tela. Abra a área de destino para verificar o efeito.',
        ],
        configurar: [
          'Cada chave controla um ajuste. Pasta de documentos, áudio, avisos, auditoria e outros interruptores exigem conferência de alcance e autorização antes de mudar.',
        ],
        conferir: [
          'O valor gravado permanece após recarga, e a função relacionada reflete a mudança sem depender de repetir o salvamento.',
        ],
        duvidas: [
          {
            pergunta: 'Um ajuste da configuração dá acesso a alguém?',
            resposta:
              'A configuração define comportamento geral. Use Pessoas e acessos › Contas e permissões para concessões individuais.',
          },
        ],
        relacionados: ['modelos', 'anamnese', 'seu-dia', 'integracoes', 'ajuda'],
      },
      {
        id: 'integracoes',
        titulo: 'Verificar integrações e armazenamento',
        perfis: ['administracao'],
        resumo:
          'A área de integrações ajuda a acompanhar serviços externos habilitados. A Configuração reúne parâmetros da operação associados.',
        quando:
          'Se documentos, agenda ou áudio estiverem indisponíveis ou antes de mudar uma configuração institucional.',
        caminho:
          'Administração › Regras de funcionamento › Integrações, quando disponível, e Administração › Regras de funcionamento › Configuração do sistema.',
        passos: [
          'Identifique qual função falhou e a mensagem apresentada. Compare com o estado da integração na área autorizada.',
          'Para documentos, confira a pasta raiz e se a equipe responsável pelo Drive já atribuiu as permissões institucionais necessárias.',
          'Para a agenda institucional, confira o ajuste Espelho no Google Agenda em Configuração, quando disponível. A agenda individual é vinculada no painel da própria pessoa. Para transcrição ou alterações de credenciais, encaminhe ao responsável autorizado.',
          'Depois da confirmação técnica, repita a tarefa prevista com dados fictícios em ambiente de validação ou confira o estado permitido na operação.',
        ],
        configurar: [
          'Google, armazenamento e áudio têm escopos e permissões próprios. Encaminhe mudanças de credenciais ao responsável autorizado.',
        ],
        conferir: [
          'A função original apresenta o resultado esperado no caso ou agenda selecionados, com permissões e destino conferidos.',
        ],
        duvidas: [
          {
            pergunta: 'Posso anexar uma captura com link ou segredo para suporte?',
            resposta:
              'Envie contexto e erro por canal autorizado, com endereços, códigos e dados sensíveis ocultados.',
          },
        ],
        relacionados: ['configuracao', 'documentos', 'google-agenda', 'diario'],
      },
      {
        id: 'governanca',
        titulo: 'Consultar auditoria e tratar solicitações de titular',
        perfis: ['administracao'],
        resumo:
          'A auditoria permite conferir ações do sistema. Solicitações de titular organizam pedidos formais relacionados aos dados.',
        quando:
          'Ao investigar mudança de acesso, esclarecer autoria ou receber um pedido que precise de registro institucional.',
        caminho:
          'Administração › Registros e privacidade › Histórico de ações ou Pedidos de dados pessoais.',
        passos: [
          'Em Auditoria, selecione período e filtros disponíveis. Confira a ação, a pessoa responsável e a referência do caso ou recurso permitido.',
          'Se houver pedido formal, registre ou abra a solicitação do titular correspondente, com finalidade e identificação necessárias.',
          'Encaminhe conforme o fluxo da Francescato. Confirme decisão e andamento antes de exportar ou entregar documentos.',
        ],
        configurar: [
          'A consulta da trilha pode depender do ajuste em Configuração, além da alçada administrativa. A política institucional define os procedimentos e canais.',
        ],
        conferir: [
          'O evento ou solicitação consta com data, autoria e estado esperado. Registre o encaminhamento final no fluxo próprio.',
        ],
        duvidas: [
          {
            pergunta: 'Preciso dar permissão de auditoria para consultar uma cobrança?',
            resposta:
              'Use a área Financeiro para a tarefa financeira. A trilha de auditoria atende investigações e governança.',
          },
        ],
        relacionados: ['acessos', 'exportar', 'financeiro'],
      },
    ],
  },
  {
    id: 'operacao-financeira',
    titulo: 'Operação financeira',
    tarefas: [
      {
        id: 'financeiro-acesso',
        titulo: 'Abrir o Financeiro e configurar quem pode ver',
        perfis: ['administracao', 'financeiro'],
        resumo:
          'A área financeira reúne cobranças, extrato, valores, despesas, apuração e notas. A concessão determina quem consegue abri-la.',
        quando: 'Para começar a operação financeira ou resolver ausência de acesso.',
        caminho:
          'Administração › Operação financeira › Financeiro. No perfil Financeiro, use a própria navegação financeira. Para concessões, Administração › Pessoas e acessos › Contas e permissões › Financeiro (Delegar acesso financeiro).',
        passos: [
          'Abra a área pelo caminho do seu perfil e confira a conta identificada.',
          'Se a função não aparecer, peça à Administração para conferir a concessão e a disponibilidade para o seu e-mail.',
          'A Administração autorizada usa Quem vê o financeiro para revisar as pessoas habilitadas e confirmar a menor concessão necessária.',
        ],
        configurar: [
          'A concessão Financeiro tem finalidade própria e deve ser explícita. A entrada pela Administração segue as autorizações vigentes da conta.',
        ],
        conferir: [
          'A pessoa autorizada abre Financeiro no próprio login e vê os módulos correspondentes. A conferência de uma conta específica deve ser feita na sessão dela.',
        ],
        duvidas: [
          {
            pergunta: 'Sou Administração. Onde procuro na lateral?',
            resposta:
              'Abra Administração e procure Operação financeira no índice. Para delegar, abra Pessoas e acessos › Contas e permissões › Financeiro.',
          },
        ],
        relacionados: ['financeiro', 'acessos', 'perfis'],
      },
      {
        id: 'financeiro',
        titulo: 'Conferir cobranças e extrato da família',
        perfis: ['administracao', 'financeiro'],
        resumo:
          'Cobranças do mês mostra operações do período. Extrato da família ajuda a conferir os lançamentos de uma família ou caso.',
        quando:
          'Para conferir vencimentos, cobrança e recebimento antes do fechamento ou para responder uma dúvida financeira.',
        caminho: 'Financeiro › Cobranças do mês ou Extrato da família.',
        passos: [
          'Escolha o mês e confirme os filtros de família, caso ou situação.',
          'Abra os lançamentos para conferir origem, valor, competência e status. Registre recebimentos ou ajustes apenas pela ação que a tela oferece à sua conta.',
          'Confira o extrato antes de afirmar que um valor foi cobrado ou recebido.',
        ],
        configurar: [
          'Os resultados dependem dos registros de turnos e lançamentos válidos e das permissões. Cadastre valores na tela apropriada.',
        ],
        conferir: [
          'A competência, os lançamentos e seus estados coincidem com a conferência. Use a informação do caso correto.',
        ],
        duvidas: [
          {
            pergunta: 'Posso corrigir um valor lançando de novo?',
            resposta:
              'Confira competência, filtros, caso, vigência e situação. Compare Cobranças do mês e Extrato da família. Se a origem for um turno, verifique o valor vigente na data. Se for despesa, confira o comprovante. Evite duplicar a cobrança e peça ao responsável financeiro para decidir o ajuste.',
          },
          {
            pergunta: 'Uma cobrança não apareceu.',
            resposta:
              'Confira mês, filtros, elegibilidade do turno e situação. Investigue antes de cadastrar um lançamento adicional.',
          },
        ],
        relacionados: ['financeiro-acesso', 'valores-despesas', 'fechamento'],
      },
      {
        id: 'valores-despesas',
        titulo: 'Configurar valor por turno e lançar despesas',
        perfis: ['administracao', 'financeiro'],
        resumo: 'Registra o valor combinado de turnos e as despesas vinculadas ao caso.',
        quando:
          'Ao formalizar um valor novo ou receber um comprovante de despesa reconhecida pela operação.',
        caminho: 'Financeiro › Valor por turno ou Despesas do caso.',
        passos: [
          'Para valor por turno, use Registrar novo valor por turno e confira o alvo, vigência e valor nos campos disponíveis.',
          'Para despesas, selecione o caso e informe responsável, descrição, data e valor. Confira Comprovante e Autorização aplicável antes de usar Registrar despesa.',
          'Revise o que já existe para evitar lançamentos duplicados. Salve e confira na lista correspondente.',
        ],
        configurar: [
          'Defina a vigência e os critérios apenas conforme o combinado com a equipe financeira. Use os campos e categorias aprovados.',
        ],
        conferir: [
          'A linha gravada aparece em Valores combinados ou Despesas lançadas com caso, valor e data corretos.',
        ],
        duvidas: [
          {
            pergunta: 'Alterar valor por turno corrige uma competência já encerrada?',
            resposta:
              'Confira vigência e o estado do período. Trate acertos de fechamento pelo procedimento da equipe.',
          },
        ],
        relacionados: ['financeiro', 'fechamento', 'notas'],
      },
      {
        id: 'fechamento',
        titulo: 'Apurar e fechar o mês',
        perfis: ['administracao', 'financeiro'],
        resumo:
          'Apuração permite conferir valores e repasses do período. Fechar o mês organiza as etapas de conferência e confirmação.',
        quando: 'Conforme o calendário de fechamento da Francescato.',
        caminho: 'Financeiro › Apuração e Fechar o mês.',
        passos: [
          'Selecione a competência e confira cobranças, recebimentos, despesas e turnos considerados.',
          'Na Apuração, compare a lista de profissionais e valores com as bases de conferência autorizadas. Abra divergências antes de confirmar.',
          'Em Fechar o mês, percorra as etapas e abra os itens com divergência para corrigir na origem. É um roteiro de conferência. A conclusão dessa lista não bloqueia novos lançamentos na competência.',
          'Registre comprovantes ou notas na área correspondente conforme o fluxo da equipe.',
        ],
        configurar: [
          'Perfil e permissões devem permitir a operação, e a competência precisa estar preparada. A equipe financeira valida critérios de cobrança e repasse.',
        ],
        conferir: [
          'O período aparece com o estado esperado e o resumo corresponde à competência conferida.',
        ],
        duvidas: [
          {
            pergunta: 'O total difere do esperado.',
            resposta:
              'Compare filtros, turnos, valores por vigência, despesas e estados de cobrança. Resolva a diferença antes de concluir o fechamento.',
          },
        ],
        relacionados: ['financeiro', 'valores-despesas', 'notas'],
      },
      {
        id: 'notas',
        titulo: 'Registrar notas fiscais e recibos',
        perfis: ['administracao', 'financeiro'],
        resumo:
          'Mantém a referência da nota ou recibo ligado ao pagamento ou período, conforme os campos oferecidos.',
        quando:
          'Quando chegar um documento fiscal ou comprovante de emissão que precisa constar na conferência.',
        caminho: 'Financeiro › Notas fiscais › Registrar nota ou recibo.',
        passos: [
          'Localize a competência e o profissional ou lançamento correspondente.',
          'Abra Registrar nota ou recibo e preencha os campos solicitados. Em Anexo, inclua o documento em PDF, JPEG, PNG ou WebP de até 5 MB.',
          'Use Salvar registro fiscal. Confira a situação e a associação na lista antes do fechamento.',
        ],
        configurar: [
          'Use as categorias e as regras fiscais da organização. A permissão de Financeiro limita a operação aos fluxos autorizados.',
        ],
        conferir: [
          'Documento, competência e valor aparecem reconciliados com a conferência do mês.',
        ],
        duvidas: [
          {
            pergunta: 'Registrar uma nota é o mesmo que emitir no órgão fiscal?',
            resposta:
              'Registre a referência e o comprovante pelo fluxo indicado. A emissão fiscal segue o procedimento da organização.',
          },
        ],
        relacionados: ['fechamento', 'financeiro', 'documentos'],
      },
    ],
  },
  {
    id: 'resolver-duvidas-sem-abrir-um-novo-chamado',
    titulo: 'Resolver dúvidas sem abrir um novo chamado',
    tarefas: [
      {
        id: 'solucionar',
        titulo: 'Diagnosticar menu ausente, tela vazia ou erro',
        perfis: ['administracao', 'cm', 'profissional', 'familia', 'financeiro'],
        resumo:
          'Uma verificação curta resolve dúvidas frequentes e ajuda a equipe de suporte a entender um problema.',
        quando: 'Quando você perdeu uma ação, não encontrou um caso ou o salvamento ficou incerto.',
        caminho: 'Confira a conta, o menu Mais, os filtros e Como funciona.',
        passos: [
          'Confirme e-mail, perfil e pessoa acompanhada. No celular, procure o item em Mais. No caso, abra Seções na equipe ou Mais seções na área familiar.',
          'Se a lista estiver vazia, confira os filtros, o período e o vínculo. Se a mensagem pedir recarregar ou entrar de novo, siga somente a ação indicada.',
          'Se a gravação ficou incerta, verifique a lista ou o status da operação antes de repetir. Preserve rascunhos e observe avisos ao sair.',
          'Se persistir, relate horário, caminho percorrido, perfil, comportamento esperado e mensagem recebida ao canal autorizado. Use um exemplo fictício quando possível.',
        ],
        configurar: [
          'A Administração revisa concessões, vínculos, regras institucionais e disponibilidade de integrações nas telas pertinentes.',
        ],
        conferir: [
          'Você consegue identificar a próxima ação ou encaminhar um relato reproduzível à equipe certa.',
        ],
        duvidas: [
          {
            pergunta: 'Que dados posso mandar para a equipe de suporte?',
            resposta:
              'Envie apenas os necessários pelo canal oficial. Em prints, oculte nomes, informações clínicas, links privados e credenciais.',
          },
        ],
        relacionados: ['entrar', 'navegar', 'acessos', 'ajuda', 'financeiro-acesso'],
      },
    ],
  },
];
