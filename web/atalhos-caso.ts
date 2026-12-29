/** Destinos já montados pela Ficha. O seletor resolve somente a pessoa e a intenção. */
export const atalhosCaso = {
  documentos: {
    secao: 'documentos',
    rotulo: 'Consultar documentos',
    acao: 'consultar documentos',
    foco: 'documentos',
  },
  'anexar-documento': {
    secao: 'documentos',
    rotulo: 'Anexar documento',
    acao: 'anexar documento',
    foco: 'anexar-documento',
  },
  diario: { secao: 'diario', rotulo: 'Abrir Diário', acao: 'abrir o Diário', foco: 'diario' },
  'registrar-evolucao': {
    secao: 'diario',
    rotulo: 'Registrar evolução',
    acao: 'registrar evolução',
    foco: 'registrar-evolucao',
  },
  'meu-turno': { secao: 'meu-turno', rotulo: 'Meu turno', acao: 'abrir meu turno', foco: 'turno' },
  tarefas: { secao: 'tarefas', rotulo: 'Tarefas', acao: 'ver tarefas', foco: 'tarefas' },
  rede: { secao: 'rede', rotulo: 'Rede de cuidado', acao: 'ver a rede de cuidado', foco: 'rede' },
  'execucao-cuidado': {
    secao: 'execucao-cuidado',
    rotulo: 'Execução e relatórios',
    acao: 'ver execução e relatórios',
    foco: 'relatorios',
  },
} as const;

export type AtalhoCaso = keyof typeof atalhosCaso;
export const ROTA_PENDENCIAS = '#carteira/pendencias';
export const ROTA_REVISOES = '#carteira/revisoes';
export type RotaAcompanhamento = typeof ROTA_PENDENCIAS | typeof ROTA_REVISOES;

export function rotaAcompanhamento(hash: string): RotaAcompanhamento | undefined {
  return hash === ROTA_PENDENCIAS || hash === ROTA_REVISOES ? hash : undefined;
}

export function filtroAcompanhamento(rota: RotaAcompanhamento) {
  return rota === ROTA_PENDENCIAS
    ? ({ pendencia: 'abertas' } as const)
    : ({ revisao: 'vencida' } as const);
}

export function rotaSeletor(atalho: AtalhoCaso): `#carteira/${AtalhoCaso}` {
  return `#carteira/${atalho}`;
}

export function atalhoDaRota(hash: string): AtalhoCaso | undefined {
  const atalho = hash.slice('#carteira/'.length);
  if (hash.startsWith('#carteira/') && Object.hasOwn(atalhosCaso, atalho))
    return atalho as AtalhoCaso;
}

export function atalhosDoPerfil(perfil: string): AtalhoCaso[] {
  const comuns = [
    'documentos',
    'anexar-documento',
    'diario',
    'registrar-evolucao',
    'rede',
  ] as const;
  if (perfil === 'profissional') return [...comuns, 'meu-turno', 'tarefas'];
  if (perfil === 'administrador') return [...comuns, 'execucao-cuidado'];
  return [];
}
