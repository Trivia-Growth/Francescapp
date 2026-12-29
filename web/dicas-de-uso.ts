export const dicasDeUso = {
  pedemAtencao:
    'Casos com pendência vencida, família esperando resposta ou sem registro da equipe há mais de 7 dias.',
  ajustarRegra: 'Muda quantos dias sem registro fazem um caso pedir atenção.',
  cargaResponsavel: 'Soma o peso dos casos de cada responsável: leve 1, moderado 2, intenso 3.',
  casosPorEtapa:
    'Fase do acompanhamento de cada caso. Casos sem etapa marcada aparecem em Sem etapa.',
  aCompletar: 'Cadastro com dados faltando. Abra o caso para completar.',
  periodicidade: 'Ainda não foi combinado de quanto em quanto tempo este caso deve ser atualizado.',
  diasEntreAtualizacoes:
    'De quantos em quantos dias alguém da equipe deve registrar algo. Em branco, o sistema não cobra.',
  antecedenciaAvisoRevisao:
    'Quantos dias antes da próxima revisão acordada aparece o aviso em Pendências.',
  intervaloRevisaoPlano:
    'Define de quanto em quanto tempo o plano deve ser revisto. A próxima data é calculada pelo sistema.',
  diasRetornoEncaminhamento:
    'Quantos dias esperar a resposta de um encaminhamento antes de avisar.',
  alterarEtapa:
    'Mude quando o caso passar de fase: diagnóstico, planejamento, implementação, coordenação ou monitoramento.',
  perfilConvite:
    'Profissional atende casos. O Case Manager é um Profissional escolhido como responsável dentro do caso. Financeiro vê só valores.',
  metodoAcesso: 'Pela conta Google da empresa ou por e-mail e senha.',
  motivoAcesso: 'Por que esta pessoa precisa de acesso. Fica guardado no histórico.',
  emailFamilia: 'Use o e-mail que o familiar cadastrou e confirmou no aplicativo.',
  linkConvite:
    'O link é pessoal: quem abrir cria a senha e passa a acompanhar este caso como família. Gerar outro link desativa o anterior.',
  audienciaDiario:
    '"Equipe do caso": só a equipe lê. "Equipe e família": a família também lê no aplicativo.',
  indicarAtencao: 'Coloca o caso em "Pedem atenção" para a coordenação olhar.',
  observacoesDiario: 'O que pode ser mostrado à família, se você escolher compartilhar.',
  registroTurno: 'Liga este registro ao turno que você abriu hoje.',
  ditarRegistro: 'Fale até 15 segundos. O texto aparece para você conferir antes de enviar.',
  passagemTurno: 'Deixe um resumo para quem assume o próximo turno e encerre o seu.',
  revisarRelatorio:
    'Confirma que você leu e corrigiu o texto. Só depois disso dá para publicar à família.',
  saldoMes: 'Quanto foi cobrado e ainda não foi recebido neste mês.',
  fecharMes:
    'Um passo de cada vez: cobranças, recebimentos, turnos, despesas, apuração, notas e o resumo. Dá para voltar e corrigir depois.',
  semDecisaoCobranca: 'Turno que ainda não foi marcado como cobrado ou não cobrado da família.',
  avulsos: 'Cobranças fora da mensalidade, como uma sessão extra.',
  apuracao:
    'Soma os turnos encerrados de um profissional no período para calcular o pagamento dele.',
  valorTurno:
    'Quanto cada profissional recebe por turno a partir de uma data. Mudou o valor? Registre um novo, o antigo fica no histórico.',
  relatoEquipe:
    'Responda só ao que quiser. A equipe recebe o relato quando você enviar para revisão.',
  avisosFamilia: 'Respostas e novidades da equipe aparecem aqui.',
  diarioFamilia:
    'Conte à equipe algo que você observou. Não é para emergências: nesses casos, ligue.',
} as const;

export type DicaDeUso = keyof typeof dicasDeUso;
