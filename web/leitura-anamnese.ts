import { rotuloExibicao } from './rotulo-exibicao.js';

// A mesma palavra pode ter significados diferentes em seções distintas do roteiro.
const perguntas = new Map([
  ['História clínica :: Sintomas relatados', 'Quais sintomas foram relatados?'],
  ['História clínica :: Alergias relatadas', 'Quais alergias foram relatadas?'],
  ['História clínica :: Antecedentes familiares', 'Que antecedentes familiares foram informados?'],
  [
    'História clínica :: Gestação e desenvolvimento',
    'O que foi informado sobre a gestação e o desenvolvimento?',
  ],
  ['História clínica :: Documentos informados', 'Quais documentos foram mencionados?'],
  [
    'Emocional e comportamental :: Gatilhos relatados',
    'Quais situações foram apontadas como gatilhos?',
  ],
  [
    'Família e ambiente :: História social',
    'O que a família conta sobre a história social da pessoa?',
  ],
  ['Síntese do case manager :: Resumo', 'Como a Case Manager resume o caso?'],
  ['Síntese do case manager :: Alertas', 'O que exige atenção da equipe?'],
  ['Funcionalidade :: Sono · Observações', 'Que detalhes ajudam a entender o sono?'],
  ['Funcionalidade :: Alimentação · Observações', 'Que detalhes ajudam a entender a alimentação?'],
  ['Rede de cuidado :: Frequência · Observações', 'A quais atualizações esse intervalo se aplica?'],
  ['Identificação e contexto :: Identificação', 'Como a pessoa está identificada no registro?'],
  [
    'Identificação e contexto :: Responsáveis',
    'Quem participa das decisões e como se envolve no cuidado?',
  ],
  ['Identificação e contexto :: Encaminhamento', 'Como a pessoa chegou ao acompanhamento?'],
  [
    'Identificação e contexto :: Expectativas',
    'O que a pessoa e a família esperam mudar com o acompanhamento?',
  ],
  [
    'Identificação e contexto :: Demanda',
    'O que motivou a busca por acompanhamento neste momento?',
  ],
  [
    'História clínica :: Condições e diagnósticos informados',
    'Quais condições e diagnósticos foram relatados?',
  ],
  [
    'História clínica :: Tratamentos',
    'Que acompanhamentos já foram realizados e quais continuam em curso?',
  ],
  ['História clínica :: Medicações', 'O que foi informado sobre o uso de medicações?'],
  ['História clínica :: Adesão', 'Como a pessoa tem seguido os cuidados combinados?'],
  ['História clínica :: Exames e documentos', 'Quais exames e documentos foram apresentados?'],
  ['Emocional e comportamental :: Humor', 'Como foi descrito o humor da pessoa?'],
  [
    'Emocional e comportamental :: Regulação · Observações',
    'O que mais ajuda na regulação emocional?',
  ],
  [
    'Família e ambiente :: Sobrecarga · Observações',
    'O que foi observado sobre a sobrecarga de quem cuida?',
  ],
  ['Emocional e comportamental :: Regulação', 'O que ajuda a pessoa a se regular?'],
  [
    'Emocional e comportamental :: Impulsividade',
    'Em que situações se percebe impulsividade e com que frequência?',
  ],
  [
    'Emocional e comportamental :: Riscos',
    'Quais riscos foram relatados e que encaminhamentos foram combinados?',
  ],
  [
    'Emocional e comportamental :: Fatores de proteção',
    'Com quais pessoas e recursos de proteção a pessoa pode contar?',
  ],
  [
    'Emocional e comportamental :: Estratégias de enfrentamento',
    'Como a pessoa enfrenta momentos difíceis?',
  ],
  ['Funcionalidade :: Autocuidado', 'Quais atividades de autocuidado foram mencionadas?'],
  ['Funcionalidade :: Sono', 'Como é o sono da pessoa?'],
  ['Funcionalidade :: Alimentação', 'O que foi relatado sobre a alimentação?'],
  ['Funcionalidade :: Organização', 'Quais aspectos da organização das tarefas foram mencionados?'],
  ['Funcionalidade :: Participação', 'De quais atividades a pessoa participa?'],
  ['Funcionalidade :: Autonomia', 'Qual é o grau de autonomia nas atividades diárias?'],
  ['Funcionalidade :: Suporte necessário', 'Em quais atividades a pessoa precisa de apoio?'],
  [
    'Família e ambiente :: Vínculos',
    'Quem são as pessoas de confiança e como participam da rotina?',
  ],
  ['Família e ambiente :: Comunicação', 'Como a pessoa se comunica?'],
  ['Família e ambiente :: Responsabilidades', 'Quem assume cada cuidado e em quais horários?'],
  [
    'Família e ambiente :: Conflitos',
    'Há situações que dificultam a convivência ou os combinados?',
  ],
  ['Família e ambiente :: Recursos', 'Quais recursos estão disponíveis para apoiar a família?'],
  [
    'Família e ambiente :: Sobrecarga',
    'Com que frequência há relatos de sobrecarga entre os cuidadores?',
  ],
  ['Rede de cuidado :: Profissionais', 'Quais profissionais acompanham a pessoa e em que áreas?'],
  ['Rede de cuidado :: Serviços', 'Quais serviços participam do cuidado?'],
  ['Rede de cuidado :: Papéis', 'Que parte do acompanhamento cabe a cada pessoa ou serviço?'],
  ['Rede de cuidado :: Frequência', 'Com que frequência são feitas as atualizações do cuidado?'],
  [
    'Rede de cuidado :: Autorizações de comunicação',
    'Quais combinados foram relatados sobre o contato com a rede?',
  ],
  [
    'Síntese e prioridades :: Potencialidades',
    'O que a pessoa faz bem e quais recursos já ajudam no dia a dia?',
  ],
  [
    'Síntese e prioridades :: Necessidades',
    'Quais necessidades a pessoa, a família e a equipe consideram prioritárias?',
  ],
  [
    'Síntese e prioridades :: Hipóteses a verificar',
    'O que ainda precisa ser esclarecido e quem pode ajudar a confirmar?',
  ],
  ['Síntese e prioridades :: Objetivos', 'Que mudança a pessoa deseja alcançar?'],
  ['Síntese e prioridades :: Próximos passos', 'Qual ação foi combinada, com quem e para quando?'],
]);

export function perguntaParaLeitura(secao: string, campo: string) {
  const rotulo = rotuloExibicao(campo);
  if (secao === 'Avaliação de autonomia' && rotulo.startsWith('Observações · '))
    return `O que foi observado em “${rotulo.slice('Observações · '.length)}”?`;
  return perguntas.get(`${rotuloExibicao(secao)} :: ${rotulo}`) ?? rotulo;
}
