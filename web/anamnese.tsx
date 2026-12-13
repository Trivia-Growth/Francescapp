import type { FaixaEtariaAnamnese } from '../packages/contracts/src/anamnese.js';
import {
  lerRoteiroAnamnese,
  type SugestaoAnamnese,
} from '../packages/contracts/src/roteiro-anamnese.js';
import {
  perguntaObrigatoriaNoGuia,
  roteiroConfiguradoDoGuia,
  secaoAnamneseDoPasso,
  type PassoAnamnese,
} from './cadastro-guiado.js';
/* Anamnese de coordenação (FR-003), composta pela ficha em React.
 * `lerRoteiroAnamnese` interpreta as sugestões de roteiro.
 *
 * 1. VIS-012. A ficha desmonta a seção ao sair. Os efeitos usam geração para impedir que
 *    a resposta de uma tentativa anterior sobrescreva a seguinte.
 * 2. A moldura deixa de sumir durante a consulta (VIS-014).
 * 3. Superfície plana do `DESIGN.md`: um assunto, uma superfície.
 *
 * O que NÃO mudou, de propósito (VIS-018):
 *
 * - O protocolo de gravação é idêntico: validação por `salvarAnamneseSchema`, chave de
 *   idempotência por tentativa REAPROVEITADA no "Tentar confirmar salvamento", trava do
 *   envio em conflito de versão, e recusa de salvar com "Outra seção"/"Outro campo"
 *   preenchidos mas não adicionados.
 * - `exigeNovoAcesso` continua esvaziando a raiz ANTES de chamar `acessoPerdido`: o fluxo
 *   de nova entrada nunca pode encontrar conteúdo clínico na tela por trás dele.
 * - `alteracaoPendente` continua avisada nos mesmos pontos.
 * - O histórico só aparece quando a integração está habilitada E o serviço o oferece.
 *
 * **O DOM continua dono do valor dos campos.** Os controles são NÃO controlados, como na
 * versão imperativa. Isso não é preguiça de migração: as provas de tela atribuem `.value`
 * direto e despacham o evento, e campo controlado as quebraria — o próximo render
 * sobrescreveria o valor e o módulo nunca o veria. Por isso o resumo de pendências é
 * recalculado LENDO O DOM, e por isso os ouvintes de `input` e `change` são NATIVOS, num
 * invólucro próprio: a delegação do React não enxerga a atribuição crua de `.value`,
 * porque o rastreador dele já considera o valor conhecido e não anuncia mudança nenhuma.
 */
import { LoaderCircle } from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  salvarAnamneseSchema,
  type Anamnese,
  type SalvarAnamnese,
} from '../packages/contracts/src/anamnese.js';
import { FalhaApi, exigeNovoAcesso, mensagemFalha, resultadoIncerto } from './api.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { Campo } from './componentes/ui/campo.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { PainelPreAnamnese, type OperarPreAnamnese } from './painel-pre-anamnese.js';
import './estilos/tema.css';
import { Formulario } from './telas/formulario.js';

type Servico = (
  | { consultarAnamnese(pacienteId: string): Promise<Anamnese | null> }
  | {
      consultarAnamneseParaFicha(pacienteId: string): Promise<{
        dados: Anamnese | null;
        podeEditar: boolean;
        faixa?: FaixaEtariaAnamnese | null;
      }>;
    }
) & {
  consultarHistoricoAnamnese?(pacienteId: string, antesVersao?: number): Promise<Anamnese | null>;
  salvarAnamnese(pacienteId: string, entrada: SalvarAnamnese, chave: string): Promise<Anamnese>;
};

type SecaoServidor = NonNullable<Anamnese['secoes']>[number];
type RespostaServidor = SecaoServidor['respostas'][number];

/** Uma pergunta no rascunho. `inicial` só alimenta os `defaultValue`; o valor corrente mora
 *  no DOM, e é lido de lá pelos identificadores abaixo. */
type Entrada = {
  id: string;
  secao: string;
  campo: string;
  esperado: boolean;
  inicial?: RespostaServidor;
  sugestao_etaria?: true;
};

const ESTADOS = [
  ['pendente', 'Pendente'],
  ['informado', 'Informado'],
  ['desconhecido', 'Desconhecido'],
  ['nao_se_aplica', 'Não se aplica'],
] as const;

const PREFIXO_ESTADO = 'anamnese-estado-';
const ID_NOVA_SECAO = 'anamnese-nova-secao';
const ID_NOVO_CAMPO = 'anamnese-novo-campo';
const AVISO_RESPOSTA_INVALIDA =
  'Preencha resposta, fonte e data para os estados informados; confira as datas.';

/** Um controle da tela, pelo identificador.
 *
 *  A busca parte do invólucro desta tela, e NÃO de `document`: `main.ts` monta a seção da
 *  ficha numa raiz que já está no documento, mas as provas montam num `div` solto — e
 *  `document.getElementById` não enxerga árvore destacada. Procurar a partir da própria
 *  raiz funciona nos dois casos. */
function controle(raiz: HTMLElement | null, id: string): HTMLElement | null {
  return raiz?.querySelector<HTMLElement>(`[id="${id}"]`) ?? null;
}

/** O valor corrente de um controle, lido do DOM — que é quem o tem. */
function leitura(raiz: HTMLElement | null, id: string): string {
  const no = controle(raiz, id);
  return no instanceof HTMLInputElement ||
    no instanceof HTMLSelectElement ||
    no instanceof HTMLTextAreaElement
    ? no.value
    : '';
}

function entradaDe(
  secao: string,
  campo: string,
  esperado: boolean,
  inicial?: RespostaServidor,
  sugestao_etaria = inicial?.sugestao_etaria,
): Entrada {
  return { id: crypto.randomUUID(), secao, campo, esperado, inicial, sugestao_etaria };
}

/** O indicador de ação em curso que `iniciarAcao` acrescentava ao botão. A mensagem
 *  acessível continua no `role="status"` da tela; isto é só a pintura. */
function Indicador() {
  return (
    <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  );
}

const formatoDaVersao = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'America/Sao_Paulo',
});

function exibirDataCivil(iso: string): string {
  const [ano, mes, dia] = iso.split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : iso;
}

type Consulta =
  | { fase: 'carregando' }
  | { fase: 'pronta'; podeEditar: boolean; faixa: FaixaEtariaAnamnese | null }
  | { fase: 'erro'; erro: unknown };
type LinhaHistorico = { chave: string; tipo: 'secao' | 'resposta'; texto: string };

export function TelaAnamnese({
  pacienteId,
  servico,
  operarPreAnamnese,
  acessoPerdido,
  alteracaoPendente,
  historicoHabilitado,
  roteiroSugerido,
  passoCadastro,
  aoSalvarNoGuia,
}: {
  pacienteId: string;
  servico: Servico;
  operarPreAnamnese?: OperarPreAnamnese;
  acessoPerdido: (erro: unknown) => void;
  alteracaoPendente: (pendente: boolean) => void;
  historicoHabilitado: boolean | Promise<boolean>;
  roteiroSugerido: readonly string[] | Promise<readonly string[]>;
  passoCadastro?: PassoAnamnese;
  aoSalvarNoGuia?: (salvo: Anamnese, faixa: FaixaEtariaAnamnese | null) => void;
}) {
  const [consulta, definirConsulta] = useState<Consulta>({ fase: 'carregando' });
  const [tentativaConsulta, definirTentativaConsulta] = useState(0);
  const [descartada, definirDescartada] = useState(false);
  const [rascunhoAberto, definirRascunhoAberto] = useState(false);
  const [emRevisao, definirEmRevisao] = useState(false);
  const [edicaoIncorporada, definirEdicaoIncorporada] = useState(0);

  const [secoes, definirSecoes] = useState<readonly SecaoServidor[]>([]);
  const [entradas, definirEntradas] = useState<Entrada[]>([]);
  /** Espelho do `select` de estado de cada pergunta. Governa só o que fica desabilitado;
   *  o valor continua sendo o do DOM, e o espelho é alimentado LENDO o DOM no evento. */
  const [estados, definirEstados] = useState<Record<string, string>>({});
  const [resumo, definirResumo] = useState('');
  const [aviso, definirAviso] = useState('');
  const [roteiro, definirRoteiro] = useState<readonly string[]>([]);
  const faixa = consulta.fase === 'pronta' ? consulta.faixa : null;
  const sugestoes = useMemo(() => {
    const vigente = lerRoteiroAnamnese(roteiro, faixa);
    return passoCadastro ? roteiroConfiguradoDoGuia(vigente) : vigente;
  }, [roteiro, faixa, passoCadastro]);
  const [historicoDisponivel, definirHistoricoDisponivel] = useState(false);

  const [enviando, definirEnviando] = useState(false);
  const [retryVisivel, definirRetryVisivel] = useState(false);
  const [conflitoVersao, definirConflitoVersao] = useState(false);

  const [historicoStatus, definirHistoricoStatus] = useState('');
  const [historicoLinhas, definirHistoricoLinhas] = useState<LinhaHistorico[]>([]);
  const [historicoRotulo, definirHistoricoRotulo] = useState('Consultar histórico');
  const [historicoTravado, definirHistoricoTravado] = useState(false);
  const [historicoOcupado, definirHistoricoOcupado] = useState(false);
  const cursorHistorico = useRef<number | undefined>(undefined);

  /* Decisões SÍNCRONAS no meio de fluxo assíncrono: lidas dentro de tratadores e de
     continuações de promessa, onde o `useState` devolveria o valor do render anterior. */
  const versaoRef = useRef(0);
  const pendenteRef = useRef<{ entrada: SalvarAnamnese; chave: string } | null>(null);
  const [temPendente, marcarPendente] = useState(false);
  const definirPendente = useCallback(
    (valor: { entrada: SalvarAnamnese; chave: string } | null) => {
      pendenteRef.current = valor;
      marcarPendente(valor !== null);
    },
    [],
  );

  /* O invólucro é a raiz de busca desta tela: tudo que lê o DOM parte daqui, nunca de
     `document`, porque a raiz pode estar destacada do documento. */
  const envelope = useRef<HTMLDivElement>(null);

  const avisarPendente = useRef(alteracaoPendente);
  avisarPendente.current = (pendente) => {
    if (operarPreAnamnese) definirRascunhoAberto(pendente);
    alteracaoPendente(pendente);
  };
  const avisarPerda = useRef(acessoPerdido);
  avisarPerda.current = acessoPerdido;
  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;

  /** Revalidação de acesso: a raiz é esvaziada ANTES de avisar. */
  const descartarAcesso = useCallback((erro: unknown): boolean => {
    if (!exigeNovoAcesso(erro)) return false;
    pendenteRef.current = null;
    flushSync(() => definirDescartada(true));
    avisarPerda.current(erro);
    return true;
  }, []);

  /** A resposta corrente de uma pergunta, montada a partir do DOM. */
  const respostaDe = useCallback((entrada: Entrada) => {
    const estado = leitura(envelope.current, `${PREFIXO_ESTADO}${entrada.id}`);
    const campo = { campo: entrada.campo, sugestao_etaria: entrada.sugestao_etaria };
    if (estado === 'pendente') return { ...campo, estado: 'pendente' };
    const fonte = leitura(envelope.current, `anamnese-fonte-${entrada.id}`);
    const data = leitura(envelope.current, `anamnese-data-${entrada.id}`);
    if (estado !== 'informado') return { ...campo, estado, fonte, data };
    const valor = leitura(envelope.current, `anamnese-valor-${entrada.id}`);
    return { ...campo, estado, valor, fonte, data };
  }, []);

  const somenteLeitura = consulta.fase === 'pronta' && !consulta.podeEditar;

  /** O rascunho vive no DOM. Na leitura, as entradas vêm da versão persistida. */
  const calcularResumo = useCallback((): string => {
    if (somenteLeitura && !entradas.length) return '';
    if (!entradas.length && !secoes.length)
      return 'Escolha uma pergunta sugerida ou crie a sua para começar.';
    const secoesPendentes = [
      ...new Set(
        entradas
          .filter((entrada) => {
            const esperada = passoCadastro
              ? perguntaObrigatoriaNoGuia(entrada, sugestoes)
              : entrada.esperado;
            if (!esperada) return false;
            if (somenteLeitura) return (entrada.inicial?.estado ?? 'pendente') === 'pendente';
            return (
              leitura(envelope.current, `${PREFIXO_ESTADO}${entrada.id}`) === 'pendente' ||
              !salvarAnamneseSchema.safeParse({
                versao_esperada: versaoRef.current,
                secoes: [
                  {
                    id: entrada.secao,
                    camposEsperados: [entrada.campo],
                    respostas: [respostaDe(entrada)],
                  },
                ],
              }).success
            );
          })
          .map((entrada) => entrada.secao),
      ),
    ];
    return secoesPendentes.length
      ? `Seções com pendências: ${secoesPendentes.join(', ')}.`
      : 'Nenhuma pendência identificada nos campos informados.';
  }, [somenteLeitura, entradas, secoes, respostaDe, passoCadastro, sugestoes]);

  const resumoAgora = useRef(calcularResumo);
  resumoAgora.current = calcularResumo;

  /* A edição recalcula o resumo depois que os novos controles estão montados. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: os valores disparam o recálculo pela referência viva quando mudam as entradas, o roteiro ou o modo de leitura.
  useEffect(() => {
    definirResumo(resumoAgora.current());
  }, [entradas, secoes, sugestoes, somenteLeitura]);

  /* Os ouvintes NATIVOS. Ficam no invólucro de fora, e não no `<form>`, porque assim
     alcançam qualquer controle da tela sem depender de uma referência ao formulário; e
     são nativos porque a atribuição crua de `.value` que as provas fazem não chega à
     delegação do React. `flushSync` porque a prova afirma o resultado na linha seguinte
     ao `dispatchEvent`, e o agendador do React o deixaria para depois. */
  useEffect(() => {
    const no = envelope.current;
    if (!no) return;
    const aoDigitar = (evento: Event) => {
      // O editor de data também dispara input no controle nativo, já com o ISO atualizado.
      const alvo = evento.target;
      if (alvo instanceof HTMLInputElement && alvo.hasAttribute('data-valor-visivel')) return;
      avisarPendente.current(true);
      flushSync(() => definirResumo(resumoAgora.current()));
    };
    const aoTrocar = (evento: Event) => {
      avisarPendente.current(true);
      const alvo = evento.target;
      if (!(alvo instanceof HTMLSelectElement) || !alvo.id.startsWith(PREFIXO_ESTADO)) return;
      const id = alvo.id.slice(PREFIXO_ESTADO.length);
      const valor = alvo.value;
      flushSync(() => {
        definirEstados((atuais) => ({ ...atuais, [id]: valor }));
        definirResumo(resumoAgora.current());
      });
    };
    no.addEventListener('input', aoDigitar);
    no.addEventListener('change', aoTrocar);
    return () => {
      no.removeEventListener('input', aoDigitar);
      no.removeEventListener('change', aoTrocar);
    };
  }, []);

  /** Carrega a anamnese. Também é o redesenho depois de um salvamento confirmado. */
  const aplicar = useCallback(
    (resultado: Anamnese | null) => {
      versaoRef.current = resultado?.versao ?? 0;
      const recebidas = resultado?.secoes ?? [];
      const novas: Entrada[] = [];
      const marcas: Record<string, string> = {};
      for (const secao of recebidas) {
        if (passoCadastro && !secaoAnamneseDoPasso(passoCadastro, secao.id)) continue;
        const campos = new Set([
          ...secao.camposEsperados,
          ...secao.respostas.map((resposta) => resposta.campo),
        ]);
        for (const campo of campos) {
          const inicial = secao.respostas.find((resposta) => resposta.campo === campo);
          const entrada = entradaDe(
            secao.id,
            campo,
            secao.camposEsperados.includes(campo),
            inicial,
          );
          novas.push(entrada);
          marcas[entrada.id] = inicial?.estado ?? 'pendente';
        }
      }
      definirSecoes(recebidas);
      definirEntradas(novas);
      definirEstados(marcas);
    },
    [passoCadastro],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tentativaConsulta` não é lida no corpo de propósito — é o GATILHO de recarga que o botão "Tentar novamente" incrementa. Tirá-la daqui faria a nova tentativa não acontecer.
  useEffect(() => {
    let valida = true;
    definirConsulta({ fase: 'carregando' });
    const servico = servicoAtual.current;
    const leitura =
      'consultarAnamneseParaFicha' in servico
        ? servico.consultarAnamneseParaFicha(pacienteId)
        : servico
            .consultarAnamnese(pacienteId)
            .then((dados) => ({ dados, podeEditar: true, faixa: null }));
    leitura
      .then(({ dados, podeEditar, faixa = null }) => {
        if (!valida) return;
        flushSync(() => {
          aplicar(dados);
          definirAviso('');
          definirRetryVisivel(false);
          definirConflitoVersao(false);
          definirConsulta({ fase: 'pronta', podeEditar, faixa });
        });
      })
      .catch((erro: unknown) => {
        if (!valida || descartarAcesso(erro)) return;
        flushSync(() => definirConsulta({ fase: 'erro', erro }));
      });
    return () => {
      valida = false;
    };
  }, [pacienteId, tentativaConsulta, aplicar, descartarAcesso]);

  /* Disponibilidade do histórico e roteiro sugerido chegam depois do primeiro desenho, e
     cada um atualiza a sua região sem recarregar a aba nem tocar no rascunho. */
  useEffect(() => {
    let valida = true;
    void Promise.resolve(historicoHabilitado)
      .then((disponivel) => {
        if (valida) flushSync(() => definirHistoricoDisponivel(disponivel));
      })
      .catch(() => {});
    return () => {
      valida = false;
    };
  }, [historicoHabilitado]);

  useEffect(() => {
    let valida = true;
    void Promise.resolve(roteiroSugerido)
      .then((linhas) => {
        if (valida) flushSync(() => definirRoteiro(linhas));
      })
      .catch(() => {});
    return () => {
      valida = false;
    };
  }, [roteiroSugerido]);

  function existe(secao: string, campo: string): boolean {
    return entradas.some((entrada) => entrada.secao === secao && entrada.campo === campo);
  }

  function revelarCampo(id: string) {
    const campo = controle(envelope.current, id);
    const grupo = campo?.closest('details');
    if (grupo) grupo.open = true;
    return campo;
  }

  /* `flushSync` porque a versão imperativa acrescentava a pergunta NA HORA, e quem a usa
     conta com isso: adicionar e salvar em seguida — na tela ou na prova — não pode pegar
     a lista do render anterior e gravar uma anamnese sem o campo recém-criado. */
  function acrescentar(novas: readonly SugestaoAnamnese[]) {
    const criadas = novas.map(({ secao, campo, sugestao_etaria }) =>
      entradaDe(secao, campo, true, undefined, sugestao_etaria),
    );
    flushSync(() => {
      definirEntradas((atuais) => [...atuais, ...criadas]);
      definirEstados((atuais) => {
        const proximos = { ...atuais };
        for (const entrada of criadas) proximos[entrada.id] = 'pendente';
        return proximos;
      });
      definirAviso('');
    });
    avisarPendente.current(true);
    if (!passoCadastro) {
      for (const { id } of criadas) revelarCampo(`${PREFIXO_ESTADO}${id}`);
      const primeira = criadas[0];
      if (primeira) controle(envelope.current, `${PREFIXO_ESTADO}${primeira.id}`)?.focus();
    }
  }

  const faltantes = sugestoes.filter(
    ({ secao, campo }) =>
      (!passoCadastro || secaoAnamneseDoPasso(passoCadastro, secao)) && !existe(secao, campo),
  );

  function adicionarDigitado() {
    const secao = leitura(envelope.current, ID_NOVA_SECAO).trim();
    const campo = leitura(envelope.current, ID_NOVO_CAMPO).trim();
    if (!secao || !campo || existe(secao, campo)) {
      definirAviso('Informe seção e campo ainda não cadastrado.');
      return;
    }
    if (passoCadastro && !secaoAnamneseDoPasso(passoCadastro, secao)) {
      definirAviso(
        'Escolha uma seção deste passo. Para editar outra seção, abra a Anamnese na ficha.',
      );
      return;
    }
    acrescentar([{ secao, campo }]);
    const novaSecao = controle(envelope.current, ID_NOVA_SECAO);
    const novoCampo = controle(envelope.current, ID_NOVO_CAMPO);
    if (novaSecao instanceof HTMLInputElement) novaSecao.value = '';
    if (novoCampo instanceof HTMLInputElement) novoCampo.value = '';
  }

  const enviar = useCallback(async () => {
    const reservado = pendenteRef.current;
    if (!reservado) return;
    definirEnviando(true);
    definirAviso('Salvando anamnese…');
    try {
      const salvo = await servicoAtual.current.salvarAnamnese(
        pacienteId,
        reservado.entrada,
        reservado.chave,
      );
      definirPendente(null);
      avisarPendente.current(false);
      flushSync(() => {
        definirEnviando(false);
        aplicar(salvo);
        definirRetryVisivel(false);
        definirConflitoVersao(false);
        definirAviso('Anamnese salva.');
      });
      aoSalvarNoGuia?.(salvo, faixa);
    } catch (erro: unknown) {
      if (descartarAcesso(erro)) return;
      if (resultadoIncerto(erro)) {
        /* A reserva CONTINUA de pé: o envio pode ter sido gravado e a resposta se perdido.
           Salvar e Adicionar seguem travados e o rascunho inerte, para a confirmação usar
           a MESMA chave de idempotência e não duplicar versão. */
        flushSync(() => {
          definirEnviando(false);
          definirRetryVisivel(true);
          definirAviso(
            'Não foi possível confirmar o salvamento. Tente confirmar antes de editar novamente.',
          );
        });
        return;
      }
      definirPendente(null);
      const conflito = erro instanceof FalhaApi && erro.codigo === 'conflito_versao';
      flushSync(() => {
        definirEnviando(false);
        definirConflitoVersao(conflito);
        definirRetryVisivel(false);
        definirAviso(
          conflito
            ? 'A anamnese foi alterada por outra pessoa. Copie seu rascunho antes de recarregar a página para consultar a versão atual; suas alterações ainda não foram salvas.'
            : mensagemFalha(erro),
        );
      });
    }
  }, [pacienteId, definirPendente, descartarAcesso, aplicar, aoSalvarNoGuia, faixa]);

  function enviarFormulario(_formulario: HTMLFormElement) {
    if (consulta.fase !== 'pronta' || !consulta.podeEditar) return;
    if (pendenteRef.current || conflitoVersao) return;
    const novaSecao = leitura(envelope.current, ID_NOVA_SECAO).trim();
    const novoCampo = leitura(envelope.current, ID_NOVO_CAMPO).trim();
    if (novaSecao || novoCampo) {
      definirAviso('Adicione o campo preenchido ou limpe seção e campo antes de salvar.');
      controle(envelope.current, novaSecao ? ID_NOVO_CAMPO : ID_NOVA_SECAO)?.focus();
      return;
    }
    const agrupadas = new Map<
      string,
      { id: string; camposEsperados: string[]; respostas: unknown[] }
    >();
    for (const secao of secoes) {
      const foraDoPasso = passoCadastro && !secaoAnamneseDoPasso(passoCadastro, secao.id);
      agrupadas.set(secao.id, {
        id: secao.id,
        camposEsperados: foraDoPasso ? [...secao.camposEsperados] : [],
        respostas: foraDoPasso ? [...secao.respostas] : [],
      });
    }
    for (const entrada of entradas) {
      const secao = agrupadas.get(entrada.secao) ?? {
        id: entrada.secao,
        camposEsperados: [],
        respostas: [],
      };
      if (entrada.esperado) secao.camposEsperados.push(entrada.campo);
      const resposta = respostaDe(entrada);
      if (!passoCadastro && resposta.estado !== 'pendente') {
        const campoInvalido =
          'valor' in resposta && !resposta.valor.trim()
            ? 'valor'
            : 'fonte' in resposta && !resposta.fonte.trim()
              ? 'fonte'
              : 'data' in resposta && !resposta.data
                ? 'data'
                : null;
        if (campoInvalido) {
          definirAviso(AVISO_RESPOSTA_INVALIDA);
          revelarCampo(`anamnese-${campoInvalido}-${entrada.id}`)?.focus();
          return;
        }
      }
      secao.respostas.push(resposta);
      agrupadas.set(entrada.secao, secao);
    }
    const validada = salvarAnamneseSchema.safeParse({
      versao_esperada: versaoRef.current,
      secoes: [...agrupadas.values()],
    });
    if (!validada.success) {
      definirAviso(AVISO_RESPOSTA_INVALIDA);
      return;
    }
    definirPendente({ entrada: validada.data, chave: crypto.randomUUID() });
    avisarPendente.current(true);
    void enviar();
  }

  function consultarHistorico() {
    // Chamado como método do serviço: extraí-lo perdia o `this` do `ClienteFFCM` real.
    if (!servicoAtual.current.consultarHistoricoAnamnese) return;
    definirHistoricoTravado(true);
    definirHistoricoOcupado(true);
    definirHistoricoStatus('Carregando histórico…');
    void servicoAtual.current
      .consultarHistoricoAnamnese(pacienteId, cursorHistorico.current)
      .then((pagina) => {
        flushSync(() => {
          definirHistoricoOcupado(false);
          definirHistoricoLinhas([]);
          if (!pagina) {
            /* Sem página o botão PERMANECE travado: a navegação chegou ao fim e repetir a
               consulta devolveria o mesmo nada. Comportamento idêntico ao de antes. */
            definirHistoricoStatus('Não há outras versões.');
            return;
          }
          cursorHistorico.current = pagina.versao;
          const instante = pagina.criado_em ? new Date(pagina.criado_em) : null;
          const dataDaVersao =
            instante && !Number.isNaN(instante.getTime()) ? formatoDaVersao.format(instante) : null;
          const metadados = [
            `Versão ${pagina.versao}`,
            ...(dataDaVersao ? [dataDaVersao] : []),
            ...(pagina.criado_por_usuario_id ? [`autor ${pagina.criado_por_usuario_id}`] : []),
          ];
          definirHistoricoStatus(metadados.join(' — '));
          const linhas: LinhaHistorico[] = [];
          for (const secao of pagina.secoes) {
            linhas.push({ chave: `s-${secao.id}`, tipo: 'secao', texto: secao.id });
            for (const resposta of secao.respostas) {
              const detalhe =
                resposta.estado === 'pendente'
                  ? 'Pendente'
                  : `${resposta.estado}${resposta.estado === 'informado' ? `: ${resposta.valor}` : ''} — ${resposta.fonte} — ${exibirDataCivil(resposta.data)}`;
              linhas.push({
                chave: `r-${secao.id}-${resposta.campo}`,
                tipo: 'resposta',
                texto: `${resposta.campo}: ${detalhe}`,
              });
            }
          }
          definirHistoricoLinhas(linhas);
          definirHistoricoRotulo('Versão anterior');
          definirHistoricoTravado(false);
        });
      })
      .catch((erro: unknown) => {
        if (descartarAcesso(erro)) return;
        flushSync(() => {
          definirHistoricoOcupado(false);
          definirHistoricoStatus(mensagemFalha(erro));
          definirHistoricoTravado(false);
        });
      });
  }

  function desenharEntrada(entrada: Entrada, podeEditar: boolean) {
    const estado = estados[entrada.id] ?? 'pendente';
    const tituloDoGrupo = `${entrada.secao} — ${entrada.campo}`;
    return (
      <fieldset
        key={entrada.id}
        data-estado={estado}
        className={
          passoCadastro
            ? 'm-0 grid min-w-0 gap-sistema-2 rounded-superficie border-0 bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5'
            : 'm-0 grid min-w-0 gap-sistema-2 border-0 p-0'
        }
      >
        <legend className="sr-only">{tituloDoGrupo}</legend>
        <p aria-hidden="true" className="m-0 wrap-anywhere text-item">
          {passoCadastro ? tituloDoGrupo : entrada.campo}
        </p>
        {!podeEditar ? (
          <div className="grid min-w-0 gap-sistema-2 text-corpo">
            <p className="m-0">{ESTADOS.find(([valor]) => valor === estado)?.[1]}</p>
            {entrada.inicial?.estado === 'informado' ? (
              <p className="m-0 whitespace-pre-wrap wrap-anywhere">{entrada.inicial.valor}</p>
            ) : null}
            {entrada.inicial && entrada.inicial.estado !== 'pendente' ? (
              <p className="m-0 wrap-anywhere text-sistema-texto-secundario">
                {entrada.inicial.fonte} · {exibirDataCivil(entrada.inicial.data)}
              </p>
            ) : null}
          </div>
        ) : (
          <>
            <SelecaoAprimorada
              id={`${PREFIXO_ESTADO}${entrada.id}`}
              classeEnvelope="mb-0 max-w-formulario"
              rotulo="Estado"
              defaultValue={entrada.inicial?.estado ?? 'pendente'}
            >
              {ESTADOS.map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </SelecaoAprimorada>
            <AreaTexto
              id={`anamnese-valor-${entrada.id}`}
              rotulo="Resposta"
              classeEnvelope="mb-0 max-w-formulario"
              linhas={3}
              disabled={estado !== 'informado'}
              defaultValue={entrada.inicial?.estado === 'informado' ? entrada.inicial.valor : ''}
            />
            <Campo
              id={`anamnese-fonte-${entrada.id}`}
              rotulo="Fonte"
              classeEnvelope="mb-0 max-w-formulario"
              disabled={estado === 'pendente'}
              defaultValue={
                entrada.inicial && entrada.inicial.estado !== 'pendente'
                  ? entrada.inicial.fonte
                  : ''
              }
            />
            <CampoData
              id={`anamnese-data-${entrada.id}`}
              rotulo="Data"
              classeEnvelope="mb-0 max-w-formulario"
              disabled={estado === 'pendente'}
              defaultValue={
                entrada.inicial && entrada.inicial.estado !== 'pendente' ? entrada.inicial.data : ''
              }
            />
          </>
        )}
      </fieldset>
    );
  }

  if (descartada) return null;

  const travado = temPendente || enviando;
  const oferecerHistorico =
    !passoCadastro && historicoDisponivel && Boolean(servico.consultarHistoricoAnamnese);

  /* Um invólucro SÓ, o mesmo nó nas três fases. Isso não é detalhe de arrumação: os
     ouvintes nativos de `input` e `change` nascem nele na montagem, e trocar o nó ao sair
     do carregamento os deixaria pendurados num elemento que saiu da árvore. */
  const conteudo = () => {
    if (consulta.fase === 'carregando')
      return (
        <div className="grid min-w-0 gap-4">
          {/* Vazio de propósito: a regra global de `web/styles.css` desenha a forma do
              que vem para a região `[aria-busy] :empty`. */}
          <Esqueleto ocupado />
          {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as telas e as provas já usam. */}
          <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
            Carregando anamnese…
          </p>
        </div>
      );

    if (consulta.fase === 'erro')
      return (
        <div className="grid min-w-0 justify-items-start gap-4">
          {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
          <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
            {mensagemFalha(consulta.erro)}
          </p>
          <Botao
            className="m-0"
            peso="secundario"
            aoAtivar={() => definirTentativaConsulta((valor) => valor + 1)}
          >
            Tentar novamente
          </Botao>
        </div>
      );

    const { podeEditar } = consulta;
    type Grupo = { secao: string; perguntas: Entrada[]; disponiveis: SugestaoAnamnese[] };
    const grupos = new Map<string, Grupo>();
    if (!passoCadastro) {
      function grupo(secao: string) {
        const existente = grupos.get(secao);
        if (existente) return existente;
        const novo: Grupo = { secao, perguntas: [], disponiveis: [] };
        grupos.set(secao, novo);
        return novo;
      }
      // O roteiro vem primeiro. As demais seções registradas seguem a ordem recebida.
      if (podeEditar) {
        for (const { secao } of sugestoes) grupo(secao);
        for (const { id } of secoes) grupo(id);
      }
      for (const entrada of entradas) grupo(entrada.secao).perguntas.push(entrada);
      if (podeEditar)
        for (const sugestao of faltantes) grupo(sugestao.secao).disponiveis.push(sugestao);
    }

    return (
      <div className="grid min-w-0 gap-sistema-4">
        <header className="grid min-w-0 gap-sistema-2">
          {passoCadastro ? null : (
            <h2 className="m-0 font-sans text-secao">Anamnese de coordenação</h2>
          )}
          {!somenteLeitura || resumo ? (
            <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">{resumo}</p>
          ) : null}
          {consulta.podeEditar && !faixa ? (
            <p className="m-0 text-corpo text-sistema-texto-secundario">
              Nascimento indisponível. As sugestões seguem o roteiro comum.
            </p>
          ) : null}
          {!consulta.podeEditar ? (
            <p className="m-0 text-corpo text-sistema-texto-secundario">
              Consulta administrativa. A edição exige vínculo ativo com o caso.
            </p>
          ) : null}
          {secoes.length ? null : (
            <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">
              Nenhuma pergunta registrada ainda.
            </p>
          )}
        </header>
        <Formulario
          aoEnviar={enviarFormulario}
          noValidate
          className="m-0 grid min-w-0 max-w-none gap-sistema-4 lateral:gap-sistema-5"
        >
          {/* `inert` enquanto há gravação reservada: o rascunho não pode mudar entre a
              reserva e a confirmação, senão a chave de idempotência deixaria de descrever
              o que foi enviado. */}
          <div className="grid min-w-0 gap-sistema-4" inert={temPendente}>
            {passoCadastro
              ? entradas.map((entrada) => desenharEntrada(entrada, podeEditar))
              : [...grupos.values()].map(({ secao, perguntas, disponiveis }) => (
                  <details
                    key={secao}
                    className="min-w-0 rounded-superficie border border-sistema-divisor bg-sistema-superficie"
                  >
                    <summary className="min-h-alvo-toque cursor-pointer rounded-superficie px-sistema-4 py-sistema-3 wrap-anywhere font-semibold text-item text-sistema-acao">
                      {secao}
                    </summary>
                    <div className="grid min-w-0 gap-sistema-4 border-t border-sistema-divisor p-sistema-4 lateral:p-sistema-5">
                      {!perguntas.length && !disponiveis.length ? (
                        <p className="m-0 text-corpo text-sistema-texto-secundario">
                          Nenhuma pergunta registrada nesta seção.
                        </p>
                      ) : null}
                      {perguntas.map((entrada) => desenharEntrada(entrada, podeEditar))}
                      {disponiveis.length ? (
                        <div className="grid min-w-0 gap-sistema-2">
                          <h3 className="m-0 font-sans text-controle">Perguntas sugeridas</h3>
                          <ul className="m-0 grid min-w-0 list-none gap-sistema-2 p-0">
                            {disponiveis.map((sugestao) => (
                              <li key={sugestao.campo}>
                                <Botao
                                  peso="secundario"
                                  className="m-0 max-w-full justify-start wrap-anywhere text-left"
                                  disabled={travado}
                                  aoAtivar={() => acrescentar([sugestao])}
                                >
                                  Adicionar {sugestao.campo}
                                </Botao>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  </details>
                ))}
          </div>

          {consulta.podeEditar ? (
            <>
              {faltantes.length ? (
                <div className="grid min-w-0 justify-items-start gap-3">
                  {passoCadastro ? (
                    <SelecaoAprimorada
                      id="anamnese-sugeridas"
                      rotulo="Perguntas sugeridas"
                      classeEnvelope="mb-0 w-full max-w-formulario"
                      value=""
                      disabled={travado}
                      onChange={(evento) => {
                        const escolhida = faltantes[Number(evento.currentTarget.value)];
                        if (escolhida && !existe(escolhida.secao, escolhida.campo))
                          acrescentar([escolhida]);
                      }}
                    >
                      <option value="">Escolha uma pergunta sugerida</option>
                      {faltantes.map(({ secao, campo }, indice) => (
                        <option key={`${secao}::${campo}`} value={String(indice)}>
                          {`${secao} — ${campo}`}
                        </option>
                      ))}
                    </SelecaoAprimorada>
                  ) : null}
                  <Botao
                    className="m-0"
                    peso="secundario"
                    disabled={travado}
                    aoAtivar={() => acrescentar(faltantes)}
                  >
                    Adicionar todas as sugeridas
                  </Botao>
                </div>
              ) : null}

              <div className="grid min-w-0 gap-sistema-3 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5">
                <Campo
                  id={ID_NOVA_SECAO}
                  rotulo="Outra seção"
                  classeEnvelope="mb-0 max-w-formulario"
                  disabled={temPendente}
                />
                <Campo
                  id={ID_NOVO_CAMPO}
                  rotulo="Outro campo"
                  classeEnvelope="mb-0 max-w-formulario"
                  disabled={temPendente}
                />
              </div>

              <div className="flex min-w-0 flex-wrap justify-end gap-sistema-3">
                <Botao
                  className="m-0"
                  peso="secundario"
                  disabled={travado}
                  aoAtivar={adicionarDigitado}
                >
                  Adicionar campo
                </Botao>
                <Botao
                  className="m-0"
                  id="anamnese-salvar"
                  peso="principal"
                  tipo="submit"
                  disabled={travado || conflitoVersao}
                  aria-busy={(enviando && !retryVisivel) || undefined}
                >
                  {passoCadastro ? 'Salvar e continuar' : 'Salvar anamnese'}
                  {enviando && !retryVisivel ? <Indicador /> : null}
                </Botao>
                {retryVisivel ? (
                  <Botao
                    className="m-0"
                    peso="secundario"
                    disabled={enviando}
                    aria-busy={enviando || undefined}
                    aoAtivar={() => void enviar()}
                  >
                    Tentar confirmar salvamento
                    {enviando ? <Indicador /> : null}
                  </Botao>
                ) : null}
              </div>

              {/* Um recado por vez, no mesmo nó de antes: é onde as provas e os leitores de
              tela já procuram. */}
              {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as provas procuram dentro do formulário. */}
              <p
                role="status"
                aria-live="polite"
                data-tone={conflitoVersao ? 'error' : undefined}
                className="m-0 max-w-texto wrap-anywhere text-meta text-sistema-texto-secundario empty:hidden"
              >
                {aviso}
              </p>
            </>
          ) : null}
          {consulta.podeEditar && oferecerHistorico ? (
            <section data-historico="" className="grid min-w-0 justify-items-start gap-3">
              <h3 className="m-0 font-sans text-item">Histórico de versões</h3>
              <Botao
                className="m-0"
                peso="discreto"
                disabled={historicoTravado}
                aria-busy={historicoOcupado || undefined}
                aoAtivar={consultarHistorico}
              >
                {historicoRotulo}
                {historicoOcupado ? <Indicador /> : null}
              </Botao>
              {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
              <p
                role="status"
                aria-live="polite"
                className="m-0 text-(length:--texto-1) text-texto-suave empty:hidden"
              >
                {historicoStatus}
              </p>
              <div className="grid w-full min-w-0 gap-sistema-2 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao empty:hidden lateral:p-sistema-5">
                {historicoLinhas.map((linha) =>
                  linha.tipo === 'secao' ? (
                    <h4
                      key={linha.chave}
                      className="m-0 mt-sistema-2 wrap-anywhere text-item first:mt-0"
                    >
                      {linha.texto}
                    </h4>
                  ) : (
                    <p
                      key={linha.chave}
                      className="m-0 max-w-texto wrap-anywhere whitespace-pre-wrap text-corpo"
                    >
                      {linha.texto}
                    </p>
                  ),
                )}
              </div>
            </section>
          ) : null}
        </Formulario>
      </div>
    );
  };

  return (
    <>
      {operarPreAnamnese && (!passoCadastro || passoCadastro === 'historia') ? (
        <PainelPreAnamnese
          operar={operarPreAnamnese}
          acessoPerdido={descartarAcesso}
          clinica={{
            versao: versaoRef.current,
            secoes,
            podeRevisar:
              consulta.fase === 'pronta' && consulta.podeEditar && !rascunhoAberto && !travado,
            emRevisao: definirEmRevisao,
            aoIncorporar: (resultado) => {
              aplicar(resultado);
              definirEdicaoIncorporada((versao) => versao + 1);
            },
            aoRecarregar: () => definirTentativaConsulta((tentativa) => tentativa + 1),
          }}
        />
      ) : null}
      <div ref={envelope} className="min-w-0" inert={emRevisao}>
        <Fragment key={edicaoIncorporada}>{conteudo()}</Fragment>
      </div>
    </>
  );
}

/** Interface isolada; montagem depende da integração segura do servidor. */
