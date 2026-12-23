import type { AtribuicaoTarefa } from '../packages/contracts/src/tarefa-atribuicao.js';
import type { SugestaoAnamnese } from '../packages/contracts/src/roteiro-anamnese.js';
import type { Anamnese } from '../packages/contracts/src/anamnese.js';
import type { ElementoContexto } from '../packages/contracts/src/contexto-cuidado.js';
import type { DocumentoCaso } from '../packages/contracts/src/documento-caso.js';
import type { PessoaRede } from '../packages/contracts/src/rede-cuidado.js';
import type { Saude } from '../packages/contracts/src/saude.js';

export const PASSOS_CADASTRO = [
  { id: 'identificacao', rotulo: 'Identificação', secao: 'cadastro' },
  { id: 'responsaveis', rotulo: 'Responsáveis e rede próxima', secao: 'rede' },
  { id: 'consentimentos', rotulo: 'Consentimentos e autorizações', secao: 'documentos' },
  { id: 'historia', rotulo: 'Anamnese — Contexto e história clínica', secao: 'anamnese' },
  {
    id: 'funcionalidade',
    rotulo: 'Anamnese — Emoções, funcionalidade e família',
    secao: 'anamnese',
  },
  { id: 'saude', rotulo: 'Saúde', secao: 'saude' },
  { id: 'rotina', rotulo: 'Rotina e recursos', secao: 'contexto' },
  { id: 'sintese', rotulo: 'Síntese e prioridades', secao: 'anamnese' },
] as const;

export type PassoCadastro = (typeof PASSOS_CADASTRO)[number]['id'];
export const passoPreAnamnese = 'pre-anamnese';
export type PassoGuia = PassoCadastro | typeof passoPreAnamnese;
export type PassoAnamnese = 'historia' | 'funcionalidade' | 'sintese';
export type PerguntaAnamnese = SugestaoAnamnese;

export const CATEGORIA_TERMO = 'Termo';

export function termoInterno(documento: DocumentoCaso): boolean {
  return documento.categoria === CATEGORIA_TERMO && documento.audiencia === 'equipe';
}

export function termoInternoDisponivel(documento: DocumentoCaso): boolean {
  return termoInterno(documento) && documento.estado === 'disponivel';
}

const secoesAnamnese: Record<PassoAnamnese, readonly string[]> = {
  historia: [
    'identificacao e contexto',
    'historia clinica',
    'motivo e expectativa',
    'historia e marcos',
    'saude e cuidados continuos',
  ],
  funcionalidade: [
    'emocional e comportamental',
    'funcionalidade',
    'familia e ambiente',
    'rede de cuidado',
    'rotina e autonomia',
    'comunicacao e relacoes',
    'pontos fortes e barreiras',
  ],
  sintese: ['sintese e prioridades'],
};

export function secaoAnamneseDoPasso(passo: PassoAnamnese, secao: string): boolean {
  const nome = secao.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
  return secoesAnamnese[passo].includes(nome);
}

export function roteiroConfiguradoDoGuia(
  perguntas: readonly PerguntaAnamnese[],
): readonly PerguntaAnamnese[] {
  const extras: PerguntaAnamnese[] = [];
  if (
    !perguntas.some(
      ({ secao, campo }) => secaoAnamneseDoPasso('historia', secao) && /encaminh/i.test(campo),
    )
  )
    extras.push({ secao: 'Identificação e contexto', campo: 'Quem encaminhou' });
  for (const [campo, termo] of [
    ['Potencialidades', /potencial|pontos fortes/i],
    ['Necessidades', /necessidade/i],
    ['Próximos passos', /pr[oó]xim|passos/i],
  ] as const) {
    if (
      !perguntas.some(
        ({ secao, campo: pergunta }) =>
          secaoAnamneseDoPasso('sintese', secao) && termo.test(pergunta),
      )
    )
      extras.push({ secao: 'Síntese e prioridades', campo });
  }
  return [...perguntas, ...extras];
}

export function perguntaObrigatoriaNoGuia(
  { secao, campo, esperado, sugestao_etaria }: PerguntaAnamnese & { esperado: boolean },
  roteiro: readonly PerguntaAnamnese[],
): boolean {
  return (
    (esperado && !sugestao_etaria) ||
    roteiro.some((pergunta) => pergunta.secao === secao && pergunta.campo === campo)
  );
}

function anamneseRespondida(
  passo: PassoAnamnese,
  anamnese: Anamnese | null,
  roteiro: readonly PerguntaAnamnese[],
): boolean {
  const secoes = (anamnese?.secoes ?? []).filter(({ id }) => secaoAnamneseDoPasso(passo, id));
  const perguntas = roteiro.filter(({ secao }) => secaoAnamneseDoPasso(passo, secao));
  const esperadas = [
    ...perguntas,
    ...secoes.flatMap(({ id, camposEsperados, respostas }) =>
      camposEsperados
        .map((campo) => ({
          secao: id,
          campo,
          esperado: true,
          sugestao_etaria: respostas.find((resposta) => resposta.campo === campo)?.sugestao_etaria,
        }))
        .filter((pergunta) => perguntaObrigatoriaNoGuia(pergunta, perguntas)),
    ),
  ];
  return (
    esperadas.length > 0 &&
    esperadas.every(({ secao, campo }) =>
      secoes
        .find(({ id }) => id === secao)
        ?.respostas.some((resposta) => resposta.campo === campo && resposta.estado !== 'pendente'),
    )
  );
}

export type EvidenciasCadastro = {
  identificacao?: boolean;
  rede?: readonly PessoaRede[];
  documentos?: readonly DocumentoCaso[];
  anamnese?: Anamnese | null;
  roteiro?: readonly PerguntaAnamnese[];
  saude?: Saude | null;
  contexto?: readonly ElementoContexto[];
};

export type EstadoPassoCadastro = 'concluido' | 'pendente' | 'indisponivel';
export type ProgressoCadastro = ReturnType<typeof progressoCadastro>;

/** Ausência de uma leitura é diferente de uma leitura confirmada sem registros. */
export function progressoCadastro(dados: EvidenciasCadastro) {
  const estado = (feito: boolean | undefined): EstadoPassoCadastro =>
    feito === undefined ? 'indisponivel' : feito ? 'concluido' : 'pendente';
  const anamnese = (passo: PassoAnamnese) =>
    dados.anamnese === undefined || dados.roteiro === undefined
      ? undefined
      : anamneseRespondida(passo, dados.anamnese, dados.roteiro);
  const passos: Record<PassoCadastro, EstadoPassoCadastro> = {
    identificacao: estado(dados.identificacao),
    responsaveis: estado(
      dados.rede?.some(({ vinculos }) => vinculos.includes('responsavel_legal')),
    ),
    consentimentos: estado(dados.documentos?.some(termoInternoDisponivel)),
    historia: estado(anamnese('historia')),
    funcionalidade: estado(anamnese('funcionalidade')),
    saude: estado(dados.saude === undefined ? undefined : Boolean(dados.saude?.registros.length)),
    rotina: estado(
      dados.contexto &&
        ['rotina', 'pontos_fortes'].every((categoria) =>
          dados.contexto?.some((elemento) => elemento.categoria === categoria),
        ),
    ),
    sintese: estado(anamnese('sintese')),
  };

  return resumirProgressoCadastro(passos);
}

export function resumirProgressoCadastro(passos: Record<PassoCadastro, EstadoPassoCadastro>) {
  const clinicos = PASSOS_CADASTRO.filter(({ id }) => id !== 'saude' && id !== 'identificacao');
  const identificacaoConfirmada = passos.identificacao === 'concluido';
  return {
    passos,
    concluidos:
      clinicos.filter(({ id }) => passos[id] === 'concluido').length +
      Number(identificacaoConfirmada),
    total: clinicos.length + Number(identificacaoConfirmada),
    identificacaoConfirmada,
    retomar: clinicos.find(({ id }) => passos[id] !== 'concluido')?.id,
  };
}

export type ModoPassoCadastro = {
  passo: PassoCadastro;
  aoSalvar: (dados: EvidenciasCadastro) => void;
};

export function passoDaAnamnese(passo: PassoCadastro | undefined): passo is PassoAnamnese {
  return passo === 'historia' || passo === 'funcionalidade' || passo === 'sintese';
}

export function secaoDoCadastroGuiado(secao: string): boolean {
  return secao === secaoInicialCadastroGuiado || passoDaSecaoCadastro(secao) !== undefined;
}

export const secaoInicialCadastroGuiado = 'cadastro-guiado';

export function secaoDoPassoCadastro(passo: PassoGuia): string {
  return `guia-${passo}`;
}

export function passoDaSecaoCadastro(secao: string): PassoGuia | undefined {
  if (secao === secaoDoPassoCadastro(passoPreAnamnese)) return passoPreAnamnese;
  return PASSOS_CADASTRO.find(({ id }) => secaoDoPassoCadastro(id) === secao)?.id;
}

export function atribuicaoInicialDoRepasse(
  atribuicoes: readonly AtribuicaoTarefa[],
  pacienteId: string,
  usuarioId: string,
) {
  const atribuicao = atribuicoes.find((item) => item.tarefa_id === pacienteId);
  if (
    !atribuicao?.com_acesso ||
    atribuicao.versao !== 1 ||
    atribuicao.responsavel_usuario_id !== usuarioId
  )
    return;
  const instante = Date.parse(atribuicao.atribuida_em);
  if (!Number.isFinite(instante) || instante > Date.now()) return;
  return atribuicao.atribuida_em;
}
