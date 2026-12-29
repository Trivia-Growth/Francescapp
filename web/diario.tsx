import { tituloObjetivoDiario } from './evolucao-objetivo.js';
import { EvolucoesPeriodo } from './evolucoes-periodo.js';
import { rotuloExibicao } from './rotulo-exibicao.js';
import { DicaContextual } from './componentes/ui/dica-contextual.js';
/* Diário e evolução na ficha (FR-008, FR-009, FR-012, FR-013 e FR-014).
 *
 * Leituras antigas são descartadas ao trocar de caso ou iniciar outra consulta.
 * O editor e a conversão carregam o próprio rascunho na árvore React.
 *
 * O que NÃO mudou, de propósito:
 *
 * - Os textos da família seguem `docs/projeto/tom-por-perfil.md` (FR-113); os da equipe
 *   mantêm a redação objetiva.
 * - Família só grava `relato_familiar`, audiência sempre `equipe`; nunca o vocabulário da
 *   evolução profissional.
 * - A alternativa por texto (FR-010) continua SEMPRE disponível e anunciada: o campo de
 *   texto nunca é desabilitado por causa do áudio, e funciona sozinho sem microfone.
 * - Troca de editor familiar (retomar rascunho / retificar) exige confirmação de descarte
 *   quando há alteração pendente; salvamento em curso bloqueia a troca.
 * - Conversão em tarefa é por registro publicado/retificado, nunca rascunho, nunca para
 *   família. Versão de origem alterada invalida a conversão em andamento e oferece
 *   "Descartar campos e usar versão atual", com confirmação só quando há campo preenchido.
 * - Diário oculta a lista ao ocultar a aba (família) e reconsulta ao voltar, sem perder
 *   edição em curso.
 *
 */
import { Phone } from 'lucide-react';
import { dialogosDaSessaoBloqueados } from './bloqueio-dialogos-sessao.js';
import type { PortasContato } from './contato-coordenacao.js';
import {
  areaContatoCoordenacao,
  modeloContatoCoordenacao,
  rotulosMeioContato,
} from '../packages/contracts/src/contato-coordenacao.js';
import { LoaderCircle } from 'lucide-react';
import {
  lazy,
  Suspense,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import type {
  AudienciaDiario,
  ConteudoEvolucaoDiario,
  ConteudoRelatoDiario,
  OrigemConteudoDiario,
  RegistroDiario,
  SalvarRegistroDiario,
} from '../packages/contracts/src/diario.ts';
import { limiteDataAcontecimentoDiario } from '../packages/contracts/src/diario.ts';
import { relatoTextualSchema } from '../packages/contracts/src/relato-textual.ts';
import { exigeNovoAcesso, mensagemFalha } from './api.js';
import { mensagemFalhaFamilia } from './tom-familia.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { confirmar, confirmarDescarte } from './confirmacao.js';
import type { ComandoConversaoDiario } from './conversao-diario.js';
import {
  CAMPOS_SINTESE,
  CamposSintese,
  type ValoresSintese,
  controleSintese,
  lerSintese,
} from './modelo-sintese.js';
import { CaixaDeMarcacao } from './telas/caixa-de-marcacao.js';
import { Formulario } from './telas/formulario.js';

export type ServicoDiarioTela = {
  consultar(pacienteId: string, sinal?: AbortSignal): Promise<RegistroDiario[]>;
  salvar(
    pacienteId: string,
    entrada: SalvarRegistroDiario,
    chaveIdempotencia?: string,
  ): Promise<RegistroDiario>;
};

/** Compõe a jornada da conversão, cuja gravação atômica é executada pelo servidor. */
export type ConversaoEmTarefa = (
  origem: RegistroDiario,
  pendente: (valor: boolean) => void,
  aoConcluir: () => void,
  comando: Ref<ComandoConversaoDiario>,
) => ReactNode;

/** FR-010: ditar o registro em vez de digitá-lo. A gravação, o envio e a transcrição
 * pertencem à fatia de áudio; o diário só recebe o texto já revisado e confirmado pelo
 * autor. Desde 27/11/2026 a entrada chega como componente, composto na árvore do
 * formulário — antes era uma função que montava DOM numa `div` de ref. */
export type EntradaPorAudio = (aoConfirmar: (texto: string) => void) => ReactNode;

type AudioDoDiario = {
  compor: EntradaPorAudio;
  consultarDisponibilidade: (sinal: AbortSignal) => Promise<boolean>;
};

const rotuloEstado: Record<RegistroDiario['estado'], string> = {
  rascunho: 'Rascunho',
  publicado: 'Publicado',
  retificado: 'Retificado',
};
const rotuloAudiencia: Record<AudienciaDiario, string> = {
  equipe: 'Equipe do caso',
  equipe_e_familia: 'Equipe do caso e família',
};

/** FR-013: envio, consulta e retorno são situações distintas, e consultar não encerra a
 * solicitação de retorno. A frase é montada só para quem enviou. */
function situacaoDoRemetente(registro: RegistroDiario, respostas: number): string {
  if (registro.estado === 'rascunho') return 'Rascunho: ainda não enviado.';
  const partes = ['Enviado'];
  partes.push(registro.consultas > 0 ? 'consultado pela equipe' : 'ainda não consultado');
  if (respostas > 0) partes.push('retorno registrado');
  else if (registro.retorno_solicitado) partes.push('retorno solicitado e ainda não registrado');
  return `${partes.join(' · ')}.`;
}

/** Data civil "AAAA-MM-DD" como "DD/MM/AAAA" (caderno v2, CM-09/FAM-02: o Diário mostrava ISO
 *  para a equipe e para a família). Outro formato passa como veio. */
function diaCivil(valor: string | undefined): string | undefined {
  const partes = valor ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor) : null;
  return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : valor;
}

function diaDoRegistro(registro: RegistroDiario) {
  const conteudo = registro.conteudo;
  return 'data' in conteudo ? conteudo.data : conteudo.dataAcontecimento;
}

function dataLegivel(iso: string): string {
  const instante = new Date(iso);
  return Number.isNaN(instante.getTime()) ? iso : instante.toLocaleString('pt-BR');
}

/** O indicador de ação em curso; a mensagem acessível continua no `role="status"` da
 *  tela, isto é só a pintura. Substitui `iniciarAcao` (`web/esqueleto.ts`), que mutava o
 *  nó do botão direto no DOM — um botão React reconciliaria por cima na pintura seguinte. */
function Indicador() {
  return (
    <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  );
}

const classeFormulario =
  'm-0 grid min-w-0 max-w-none gap-sistema-3 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5';
const classeCampos =
  'm-0 grid min-w-0 max-w-formulario gap-sistema-3 border-0 p-0 [&_label:has(>input[type=checkbox])]:justify-start';
const classeLegenda = 'mb-sistema-3 p-0 text-controle';
const classeAcoes = 'flex min-w-0 flex-wrap justify-end gap-sistema-3';

/** VIS-017: campo secundário de um registro publicado, em `Rótulo: valor`. */
function CamposCurtos({ itens }: { itens: readonly [string, string | undefined][] }) {
  return (
    <dl className="m-0 grid max-w-texto gap-sistema-2 border-t border-sistema-divisor pt-sistema-3 text-meta">
      {itens
        .filter((item): item is [string, string] => Boolean(item[1]))
        .map(([titulo, valor]) => (
          <div
            key={titulo}
            className="grid min-w-0 gap-sistema-1 intermediaria:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
          >
            <dt className="text-controle text-sistema-texto-secundario">{titulo}</dt>
            <dd className="m-0 min-w-0 wrap-anywhere text-corpo">{valor}</dd>
          </div>
        ))}
    </dl>
  );
}

/** Texto livre de um registro publicado: o que a pessoa de fato escreveu, como prosa. */
function Trecho({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="grid min-w-0 gap-sistema-1">
      <h4 className="m-0 text-controle text-sistema-texto">{titulo}</h4>
      <p className="m-0 max-w-texto wrap-anywhere whitespace-pre-wrap text-corpo text-sistema-texto">
        {texto}
      </p>
    </div>
  );
}

/** Entrada por áudio (FR-010), composta no formulário. `onTexto` passa por ref: a entrada
 *  recebe uma função estável e não nasce de novo a cada repintura do formulário. */
function AudioOuAtalho({
  montar,
  onTexto,
}: {
  montar?: EntradaPorAudio;
  onTexto: (texto: string) => void;
}) {
  const onTextoRef = useRef(onTexto);
  onTextoRef.current = onTexto;
  const [confirmar] = useState(() => (texto: string) => onTextoRef.current(texto));
  if (!montar) return null;
  return <div className="min-w-0">{montar(confirmar)}</div>;
}

type Gravar = (
  entrada: SalvarRegistroDiario,
  chaveIdempotencia?: string,
) => Promise<RegistroDiario>;

/** FR-008: relato da família. Audiência é sempre "equipe" — é a coordenação/equipe que
 * decide ampliar para "equipe e família" ao responder, não quem relata. Sem atenção
 * sinalizada e sem resposta: isso é vocabulário da equipe, não da família. */
function FormularioRelatoFamiliar({
  rascunhoExistente,
  solicitarRetorno = false,
  montarEntradaPorAudio,
  gravar,
  aoConcluir,
  onAlterar,
  onAlterarTopoFamiliar,
  onEstadoEnviandoMudar,
  descartarAcesso,
}: {
  rascunhoExistente?: RegistroDiario;
  solicitarRetorno?: boolean;
  montarEntradaPorAudio?: EntradaPorAudio;
  gravar: Gravar;
  aoConcluir: (aviso: string) => void;
  onAlterar: (pendente: boolean) => void;
  onAlterarTopoFamiliar: (pendente: boolean) => void;
  onEstadoEnviandoMudar: (enviando: boolean) => void;
  descartarAcesso: (erro: unknown) => boolean;
}) {
  const idBase = useId();
  const envelope = useRef<HTMLDivElement>(null);
  const origemConteudoRef = useRef<OrigemConteudoDiario>(
    rascunhoExistente?.origem_conteudo ?? 'texto',
  );
  const mensagem = solicitarRetorno && !rascunhoExistente;
  const dataInvalida = useRef(false);
  const detalhesData = useRef<HTMLDetailsElement>(null);
  const [erroMensagem, definirErroMensagem] = useState('');
  const [erroData, definirErroData] = useState('');
  const [aviso, definirAviso] = useState('');
  const [enviando, definirEnviando] = useState<'rascunho' | 'publicado' | null>(null);

  const idData = `${idBase}-data`;
  const idDescricao = `${idBase}-descricao`;
  const idCategoria = `${idBase}-categoria`;
  const idContexto = `${idBase}-contexto`;
  const idAcao = `${idBase}-acao`;
  const idRetorno = `${idBase}-retorno`;

  const conteudoExistente = rascunhoExistente?.conteudo as ConteudoRelatoDiario | undefined;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `onAlterar`/`onAlterarTopoFamiliar` são callbacks fixos desta montagem.
  useEffect(() => {
    const no = envelope.current;
    if (!no) return;
    const aoEditar = () => {
      onAlterar(true);
      onAlterarTopoFamiliar(true);
      definirAviso('');
      definirErroMensagem('');
      definirErroData('');
    };
    no.addEventListener('input', aoEditar);
    return () => no.removeEventListener('input', aoEditar);
  }, []);

  function aoReceberDitado(texto: string) {
    const campo = envelope.current?.querySelector<HTMLTextAreaElement>(`[id="${idDescricao}"]`);
    if (campo) campo.value = texto;
    origemConteudoRef.current = 'audio_transcrito';
    onAlterar(true);
    onAlterarTopoFamiliar(true);
    campo?.focus();
  }

  async function enviar(estado: 'rascunho' | 'publicado') {
    const no = envelope.current;
    const dataEl = no?.querySelector<HTMLInputElement>(`[id="${idData}"]`);
    const descricaoEl = no?.querySelector<HTMLTextAreaElement>(`[id="${idDescricao}"]`);
    const categoriaEl = no?.querySelector<HTMLInputElement>(`[id="${idCategoria}"]`);
    const contextoEl = no?.querySelector<HTMLTextAreaElement>(`[id="${idContexto}"]`);
    const acaoEl = no?.querySelector<HTMLTextAreaElement>(`[id="${idAcao}"]`);
    const retornoEl = no?.querySelector<HTMLInputElement>(`[id="${idRetorno}"]`);
    if (mensagem && !descricaoEl?.value.trim()) {
      definirErroMensagem('Escreva uma mensagem para enviar.');
      descricaoEl?.focus();
      return;
    }
    if (mensagem && dataInvalida.current) {
      if (detalhesData.current) detalhesData.current.open = true;
      definirErroData('Informe uma data válida ou deixe em branco.');
      dataEl?.focus();
      return;
    }
    const dataPadrao = mensagem
      ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date())
      : '';
    const resultado = relatoTextualSchema.safeParse({
      dataAcontecimento: dataEl?.value || dataPadrao,
      descricao: descricaoEl?.value ?? '',
      ...(categoriaEl?.value.trim() ? { categoria: categoriaEl.value.trim() } : {}),
      ...(contextoEl?.value.trim() ? { contexto: contextoEl.value.trim() } : {}),
      ...(acaoEl?.value.trim() ? { acaoTomada: acaoEl.value.trim() } : {}),
    });
    if (!resultado.success) {
      definirAviso('Conte quando aconteceu e o que aconteceu para enviar.');
      (dataEl?.value ? descricaoEl : dataEl)?.focus();
      return;
    }
    if (resultado.data.dataAcontecimento > limiteDataAcontecimentoDiario()) {
      if (detalhesData.current) detalhesData.current.open = true;
      definirErroData('A data não pode ser depois de hoje.');
      dataEl?.focus();
      return;
    }
    definirEnviando(estado);
    onEstadoEnviandoMudar(true);
    definirAviso(
      estado === 'rascunho' ? 'Salvando rascunho…' : mensagem ? 'Enviando…' : 'Publicando…',
    );
    try {
      await gravar({
        ...(rascunhoExistente ? { diario_registro_id: rascunhoExistente.diario_registro_id } : {}),
        versao_esperada: rascunhoExistente?.versao ?? 0,
        tipo: 'relato_familiar',
        estado,
        audiencia: 'equipe',
        atencao: false,
        retorno_solicitado: mensagem || (retornoEl?.checked ?? false),
        origem_conteudo: origemConteudoRef.current,
        conteudo: resultado.data,
      });
      onAlterar(false);
      onAlterarTopoFamiliar(false);
      aoConcluir(
        estado === 'rascunho'
          ? 'Rascunho guardado. Você pode continuar depois.'
          : mensagem
            ? 'Mensagem enviada. Você pode acompanhar o pedido no Diário.'
            : retornoEl?.checked
              ? 'Relato enviado com pedido de retorno.'
              : 'Recebemos seu relato. A coordenação vai ler.',
      );
    } catch (erro) {
      if (descartarAcesso(erro)) return;
      definirAviso(mensagemFalhaFamilia(erro));
      definirEnviando(null);
      onEstadoEnviandoMudar(false);
      return;
    }
    definirEnviando(null);
    onEstadoEnviandoMudar(false);
  }

  if (mensagem)
    return (
      <div ref={envelope}>
        <Formulario
          noValidate
          className={classeFormulario}
          aoEnviar={() => void enviar('publicado')}
        >
          <h3 className="m-0 font-sans text-item">Pedir retorno</h3>
          <p className="m-0 text-corpo text-sistema-texto-secundario">
            A equipe do caso recebe sua mensagem. Você verá a resposta no Diário, junto do seu
            pedido.
          </p>
          <fieldset disabled={enviando !== null} className={classeCampos}>
            <AreaTexto
              id={idDescricao}
              rotulo="Sua mensagem"
              placeholder="Ex.: Olá, como foi a semana?"
              required
              erro={erroMensagem}
            />
            {montarEntradaPorAudio ? (
              <AudioOuAtalho montar={montarEntradaPorAudio} onTexto={aoReceberDitado} />
            ) : null}
            <details ref={detalhesData}>
              <summary className="w-fit cursor-pointer text-controle text-sistema-texto-secundario">
                Informar data (opcional)
              </summary>
              <CampoData
                id={idData}
                rotulo="Data do acontecimento"
                aoEditarData={(estado) => {
                  dataInvalida.current = estado === 'invalida';
                }}
                dica="Em branco, fica a data de hoje."
                erro={erroData}
              />
            </details>
          </fieldset>
          <output aria-live="polite">{aviso}</output>
          <div className={classeAcoes}>
            <Botao peso="principal" tipo="submit" disabled={enviando !== null}>
              {enviando ? 'Enviando…' : 'Enviar mensagem'}
            </Botao>
          </div>
        </Formulario>
      </div>
    );

  return (
    <div ref={envelope}>
      <Formulario noValidate className={classeFormulario} aoEnviar={() => void enviar('publicado')}>
        <h3 className="m-0 font-sans text-item">Contar como foi o dia</h3>
        <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">
          A equipe do caso pode ler seu relato. Para pedir uma resposta, marque a opção de retorno
          abaixo.
        </p>
        <fieldset disabled={enviando !== null} className={classeCampos}>
          <legend className={classeLegenda}>O que aconteceu</legend>
          <CampoData
            id={idData}
            rotulo="Quando aconteceu? (obrigatória)"
            placeholder="ex.: dd/mm/aaaa"
            required
            defaultValue={conteudoExistente?.dataAcontecimento}
            erro={erroData}
          />
          <AreaTexto
            id={idDescricao}
            rotulo="O que aconteceu? (obrigatória)"
            placeholder="ex.: Participou de uma atividade pela manhã"
            required
            defaultValue={conteudoExistente?.descricao}
          />
          {montarEntradaPorAudio ? (
            <AudioOuAtalho montar={montarEntradaPorAudio} onTexto={aoReceberDitado} />
          ) : null}
        </fieldset>
        <fieldset disabled={enviando !== null} className={classeCampos}>
          <legend className={classeLegenda}>Detalhes, se quiser contar</legend>
          <Campo
            id={idCategoria}
            rotulo="Categoria (opcional)"
            placeholder="Alimentação"
            defaultValue={conteudoExistente?.categoria ?? ''}
          />
          <AreaTexto
            id={idContexto}
            rotulo="O que ajudou? (opcional)"
            placeholder="Fez a refeição num lugar tranquilo"
            defaultValue={conteudoExistente?.contexto ?? ''}
          />
          <AreaTexto
            id={idAcao}
            rotulo="Ação tomada (opcional)"
            placeholder="Avisei a equipe de plantão"
            defaultValue={conteudoExistente?.acaoTomada ?? ''}
          />
        </fieldset>
        <fieldset disabled={enviando !== null} className={classeCampos}>
          <legend className={classeLegenda}>Retorno da coordenação</legend>
          <CaixaDeMarcacao
            id={idRetorno}
            className="min-h-0"
            rotulo="Gostaria de um retorno da coordenação"
            defaultChecked={rascunhoExistente?.retorno_solicitado ?? solicitarRetorno}
          />
        </fieldset>
        {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as provas já usam. */}
        <p className="m-0" role="status" aria-live="polite">
          {aviso}
        </p>
        <div className={classeAcoes}>
          <Botao
            className="m-0"
            peso="discreto"
            disabled={enviando !== null}
            aria-busy={enviando === 'rascunho' || undefined}
            aoAtivar={() => void enviar('rascunho')}
          >
            Salvar rascunho
            {enviando === 'rascunho' ? <Indicador /> : null}
          </Botao>
          <Botao
            className="m-0"
            peso="principal"
            tipo="submit"
            disabled={enviando !== null}
            aria-busy={enviando === 'publicado' || undefined}
          >
            Publicar
            {enviando === 'publicado' ? <Indicador /> : null}
          </Botao>
        </div>
      </Formulario>
    </div>
  );
}

/** FR-009: modelo curto por área. As áreas vêm da configuração da equipe; quando a leitura
 * falha, o campo continua existindo como texto livre em vez de sumir da tela — garantia de
 * `CamposSintese`. Os campos são compostos nesta árvore desde 27/11/2026; antes eram montados
 * à mão num contêiner com ref, a direção que produziu os `NotFoundError` da migração. */
function FormularioEvolucao({
  responde,
  aoCancelar,
  obterAreas,
  montarEntradaPorAudio,
  gravar,
  aoConcluir,
  onAlterar,
  descartarAcesso,
}: {
  responde?: RegistroDiario;
  aoCancelar?: () => void;
  obterAreas: () => readonly string[];
  montarEntradaPorAudio?: EntradaPorAudio;
  gravar: Gravar;
  aoConcluir: (aviso: string) => void;
  onAlterar: (pendente: boolean) => void;
  descartarAcesso: (erro: unknown) => boolean;
}) {
  const idBase = useId();
  const envelope = useRef<HTMLDivElement>(null);
  // As áreas são lidas uma vez por formulário, como antes: trocar no meio da redação mudaria
  // as opções debaixo de quem escreve.
  const [areas] = useState(obterAreas);
  const destinatariosRef = useRef<HTMLParagraphElement>(null);
  const origemAtividadeRef = useRef<OrigemConteudoDiario>('texto');
  const chaveDaEvolucao = useRef<string | null>(null);

  const audienciaForcada = responde?.tipo === 'relato_familiar';
  const audienciaInicial: AudienciaDiario = audienciaForcada ? 'equipe_e_familia' : 'equipe';

  const [aviso, definirAviso] = useState('');
  const [enviando, definirEnviando] = useState<'rascunho' | 'publicado' | null>(null);

  const idAudiencia = `${idBase}-audiencia`;
  const [erros, definirErros] = useState<ValoresSintese>({});
  const [hoje] = useState(() =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()),
  );
  const idAtencao = `${idBase}-atencao`;

  function respostaEditada() {
    const no = envelope.current;
    if (no?.querySelector<HTMLInputElement>(`[id="${idAtencao}"]`)?.checked) return true;
    return CAMPOS_SINTESE.some((campo) => {
      const atual = controleSintese(no, idBase, campo)?.value ?? '';
      if (campo === 'data') return atual !== hoje;
      if (campo === 'area') return atual !== (areas[0] ?? '');
      return atual.trim() !== '';
    });
  }

  async function cancelarResposta() {
    if (respostaEditada() && !(await confirmarDescarte('as alterações da resposta'))) return;
    if (!envelope.current) return;
    onAlterar(false);
    aoCancelar?.();
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: `onAlterar` é callback fixo desta montagem; `idAudiencia` é derivado de `idBase`, estável.
  useEffect(() => {
    const no = envelope.current;
    if (!no) return;
    const aoEditar = () => {
      onAlterar(!responde || respostaEditada());
      definirAviso('');
    };
    const aoTrocarAudiencia = (evento: Event) => {
      const alvo = evento.target;
      if (
        !(alvo instanceof HTMLSelectElement) ||
        alvo.id !== idAudiencia ||
        !destinatariosRef.current
      )
        return;
      destinatariosRef.current.textContent = `Ao publicar, este registro ficará visível para: ${rotuloAudiencia[alvo.value as AudienciaDiario]}.`;
    };
    no.addEventListener('input', aoEditar);
    if (responde) no.addEventListener('change', aoEditar);
    no.addEventListener('change', aoTrocarAudiencia);
    return () => {
      no.removeEventListener('input', aoEditar);
      no.removeEventListener('change', aoEditar);
      no.removeEventListener('change', aoTrocarAudiencia);
    };
  }, []);

  function aoReceberDitado(texto: string) {
    const campo = controleSintese(envelope.current, idBase, 'atividade');
    if (campo) campo.value = texto;
    origemAtividadeRef.current = 'audio_transcrito';
    onAlterar(true);
    campo?.focus();
  }

  async function enviar(estado: 'rascunho' | 'publicado') {
    const no = envelope.current;
    const conteudo = lerSintese(no, idBase);
    const data = controleSintese(no, idBase, 'data');
    const area = controleSintese(no, idBase, 'area');
    const atividade = controleSintese(no, idBase, 'atividade');
    const novosErros: ValoresSintese = {
      data: !data?.value
        ? // Caderno v2, CM-09: 31/02 dizia "Informe a data", como se estivesse vazia.
          data
            ?.closest('[data-aprimorada="data"]')
            ?.querySelector<HTMLInputElement>('[data-valor-visivel]')
            ?.value.trim()
          ? 'Data inválida. Confira dia, mês e ano (dd/mm/aaaa).'
          : 'Informe a data do atendimento.'
        : data.value > limiteDataAcontecimentoDiario()
          ? 'A data do atendimento não pode ser depois de hoje.'
          : undefined,
      area: area?.value.trim() ? undefined : 'Informe a área do atendimento.',
      atividade:
        estado === 'publicado' && !atividade?.value.trim()
          ? 'Descreva a atividade realizada.'
          : undefined,
    };
    if (novosErros.data || novosErros.area || novosErros.atividade) {
      flushSync(() => definirErros(novosErros));
      (novosErros.data ? data : novosErros.area ? area : atividade)?.focus();
      return;
    }
    if (!conteudo) {
      definirAviso('Confira os campos do atendimento antes de salvar.');
      return;
    }
    definirErros({});
    const audienciaEl = no?.querySelector<HTMLSelectElement>(`[id="${idAudiencia}"]`);
    const atencaoEl = no?.querySelector<HTMLInputElement>(`[id="${idAtencao}"]`);
    definirEnviando(estado);
    definirAviso(estado === 'rascunho' ? 'Salvando rascunho…' : 'Publicando…');
    try {
      chaveDaEvolucao.current ??= crypto.randomUUID();
      await gravar(
        {
          versao_esperada: 0,
          tipo: 'evolucao_profissional',
          estado,
          audiencia: (audienciaEl?.value ?? audienciaInicial) as AudienciaDiario,
          atencao: atencaoEl?.checked ?? false,
          retorno_solicitado: false,
          origem_conteudo: origemAtividadeRef.current,
          ...(responde ? { responde_registro_id: responde.diario_registro_id } : {}),
          conteudo,
        },
        chaveDaEvolucao.current,
      );
      onAlterar(false);
      aoConcluir(
        estado === 'rascunho'
          ? 'Rascunho salvo.'
          : responde
            ? 'Resposta publicada para a equipe e para quem escreveu o relato.'
            : 'Evolução publicada para a audiência escolhida.',
      );
    } catch (erro) {
      if (descartarAcesso(erro)) return;
      definirAviso(mensagemFalha(erro));
      definirEnviando(null);
      return;
    }
    definirEnviando(null);
  }

  // Caderno v2, JOR-01: "Responder" abria este formulário abaixo do relato sem levar a pessoa
  // até ele, e era fácil preencher o formulário geral do topo. O foco vai para o título dele.
  const tituloResposta = useRef<HTMLHeadingElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: só na abertura da resposta.
  useEffect(() => {
    if (!responde) return;
    const suave = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    tituloResposta.current?.scrollIntoView?.({
      block: 'start',
      behavior: suave ? 'smooth' : 'auto',
    });
    tituloResposta.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div ref={envelope}>
      <Formulario noValidate className={classeFormulario} aoEnviar={() => void enviar('publicado')}>
        <h3
          ref={tituloResposta}
          tabIndex={responde ? -1 : undefined}
          className="m-0 font-sans text-item"
        >
          {responde ? 'Responder ao relato da família' : 'Registrar evolução profissional'}
        </h3>
        <fieldset
          disabled={enviando !== null}
          className={classeCampos}
          onChange={(evento) => {
            const id = (evento.target as HTMLElement).id;
            if (id.startsWith(idBase)) {
              const campo = id
                .slice(idBase.length + 1)
                .replace(/-texto$/, '') as keyof ValoresSintese;
              if (erros[campo]) definirErros({ ...erros, [campo]: undefined });
            }
          }}
        >
          {responde ? (
            <p className="m-0 text-corpo">
              A equipe e quem escreveu o relato de {dataLegivel(responde.criado_em)} verão sua
              resposta.
            </p>
          ) : null}
          <CamposSintese areas={areas} prefixo={idBase} iniciais={{ data: hoje }} erros={erros} />
          {montarEntradaPorAudio ? (
            <AudioOuAtalho montar={montarEntradaPorAudio} onTexto={aoReceberDitado} />
          ) : null}
          {audienciaForcada ? null : (
            <SelecaoAprimorada
              id={idAudiencia}
              rotulo="Quem verá este registro"
              dicaContextual="audienciaDiario"
              defaultValue={audienciaInicial}
            >
              <option value="equipe">{rotuloAudiencia.equipe}</option>
              <option value="equipe_e_familia">{rotuloAudiencia.equipe_e_familia}</option>
            </SelecaoAprimorada>
          )}
          {audienciaForcada ? null : (
            // biome-ignore lint/a11y/useSemanticElements: gancho das provas de audiência.
            <p className="m-0 text-corpo" role="status" ref={destinatariosRef}>
              {`Ao publicar, este registro ficará visível para: ${rotuloAudiencia[audienciaInicial]}.`}
            </p>
          )}
          <div className="flex flex-wrap items-center">
            <CaixaDeMarcacao id={idAtencao} rotulo="Indicar necessidade de atenção" />
            <DicaContextual dica="indicarAtencao" rotulo="Indicar necessidade de atenção" />
          </div>
        </fieldset>
        {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
        <p className="m-0" role="status" aria-live="polite">
          {aviso}
        </p>
        <div className={classeAcoes}>
          {responde ? (
            <Botao
              className="m-0"
              peso="discreto"
              disabled={enviando !== null}
              aoAtivar={() => void cancelarResposta()}
            >
              Cancelar
            </Botao>
          ) : (
            <Botao
              className="m-0"
              peso="discreto"
              disabled={enviando !== null}
              aria-busy={enviando === 'rascunho' || undefined}
              aoAtivar={() => void enviar('rascunho')}
            >
              Salvar rascunho
              {enviando === 'rascunho' ? <Indicador /> : null}
            </Botao>
          )}
          <Botao
            className="m-0"
            peso="principal"
            tipo="submit"
            disabled={enviando !== null}
            aria-busy={enviando === 'publicado' || undefined}
          >
            {responde ? 'Publicar resposta' : 'Publicar'}
            {enviando === 'publicado' ? <Indicador /> : null}
          </Botao>
        </div>
      </Formulario>
    </div>
  );
}

/** FR-012: retificar preserva o histórico e exige justificativa. */
function FormularioRetificacao({
  registro,
  gravar,
  aoConcluir,
  onAlterar,
  onAlterarTopoFamiliar,
  onEstadoEnviandoMudar,
  descartarAcesso,
  textoDeFalha = mensagemFalha,
}: {
  registro: RegistroDiario;
  gravar: Gravar;
  aoConcluir: (aviso: string) => void;
  onAlterar: (pendente: boolean) => void;
  onAlterarTopoFamiliar?: (pendente: boolean) => void;
  onEstadoEnviandoMudar?: (enviando: boolean) => void;
  descartarAcesso: (erro: unknown) => boolean;
  /** A família recebe o tom do Portal (FR-113); a equipe, a mensagem objetiva. */
  textoDeFalha?: (erro: unknown) => string;
}) {
  const idBase = useId();
  const envelope = useRef<HTMLDivElement>(null);
  const [aviso, definirAviso] = useState('');
  const [enviando, definirEnviando] = useState(false);
  const idCorrecao = `${idBase}-correcao`;
  const idMotivo = `${idBase}-motivo`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: callbacks fixos desta montagem.
  useEffect(() => {
    const no = envelope.current;
    if (!no) return;
    const aoEditar = () => {
      onAlterarTopoFamiliar?.(true);
      onAlterar(true);
      definirAviso('');
    };
    no.addEventListener('input', aoEditar);
    return () => no.removeEventListener('input', aoEditar);
  }, []);

  async function enviar() {
    const no = envelope.current;
    const correcaoEl = no?.querySelector<HTMLTextAreaElement>(`[id="${idCorrecao}"]`);
    const motivoEl = no?.querySelector<HTMLTextAreaElement>(`[id="${idMotivo}"]`);
    const texto = correcaoEl?.value.trim() ?? '';
    const justificativa = motivoEl?.value.trim() ?? '';
    if (!texto || !justificativa) {
      definirAviso('Informe o texto corrigido e o motivo da retificação.');
      (texto ? motivoEl : correcaoEl)?.focus();
      return;
    }
    const conteudo =
      registro.tipo === 'relato_familiar'
        ? ({ ...(registro.conteudo as ConteudoRelatoDiario), descricao: texto } as const)
        : ({ ...(registro.conteudo as ConteudoEvolucaoDiario), atividade: texto } as const);
    definirEnviando(true);
    onEstadoEnviandoMudar?.(true);
    definirAviso('Registrando retificação…');
    try {
      await gravar({
        diario_registro_id: registro.diario_registro_id,
        versao_esperada: registro.versao,
        tipo: registro.tipo,
        estado: 'retificado',
        audiencia: registro.audiencia,
        atencao: registro.atencao,
        retorno_solicitado: registro.retorno_solicitado,
        origem_conteudo: registro.origem_conteudo,
        conteudo,
        ...((registro.conteudo as ConteudoEvolucaoDiario).contatoCoordenacao && registro.tarefa_id
          ? { tarefa_id: registro.tarefa_id }
          : {}),
        justificativa,
      } as SalvarRegistroDiario);
      onAlterarTopoFamiliar?.(false);
      onAlterar(false);
      aoConcluir('Retificação registrada; a versão anterior continua no histórico.');
    } catch (erro) {
      if (descartarAcesso(erro)) return;
      definirAviso(textoDeFalha(erro));
      definirEnviando(false);
      onEstadoEnviandoMudar?.(false);
      return;
    }
    onEstadoEnviandoMudar?.(false);
  }

  return (
    <div ref={envelope}>
      <Formulario noValidate className={classeFormulario} aoEnviar={() => void enviar()}>
        <h4 className="m-0 font-sans text-item">Retificar registro publicado</h4>
        <p>
          A versão publicada continua no histórico. A correção entra como nova versão, com data,
          autoria e motivo.
        </p>
        <fieldset disabled={enviando} className={classeCampos}>
          <AreaTexto
            id={idCorrecao}
            rotulo="Texto corrigido (obrigatório)"
            placeholder="A caminhada durou 10 minutos"
            required
          />
          <AreaTexto
            id={idMotivo}
            rotulo="Motivo da retificação (obrigatório)"
            placeholder="Corrigi a duração da caminhada"
            required
          />
          {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as provas já usam. */}
          <p role="status">{aviso}</p>
        </fieldset>
        <div className={classeAcoes}>
          <Botao
            className="m-0"
            peso="principal"
            tipo="submit"
            disabled={enviando}
            aria-busy={enviando || undefined}
          >
            Registrar retificação
            {enviando ? <Indicador /> : null}
          </Botao>
        </div>
      </Formulario>
    </div>
  );
}

type AcaoInline = 'retificar' | 'responder';

/** Um registro lido, com suas ações e o bloco de conversão (quando elegível). */
type PropsConversao = {
  registro: RegistroDiario;
  compor: ConversaoEmTarefa;
  aoAlterar: (valor: boolean) => void;
  aoConcluir: () => void;
};

function ConversaoDaVersao({
  registro,
  compor,
  aoAlterar,
  aoConcluir,
  comando,
}: PropsConversao & { comando: Ref<ComandoConversaoDiario> }) {
  const [tela] = useState(() => compor(registro, aoAlterar, aoConcluir, comando));
  return <div>{tela}</div>;
}

function ConversaoDoRegistro({ registro, compor, aoAlterar, aoConcluir }: PropsConversao) {
  const [origem, definirOrigem] = useState(registro);
  const comando = useRef<ComandoConversaoDiario>(null);
  const pendente = useRef(false);
  const atual = useRef(registro);
  atual.current = registro;
  const alterada = origem.versao !== registro.versao;
  useLayoutEffect(() => {
    if (alterada) comando.current?.invalidarOrigem();
  }, [alterada]);

  const registrarPendencia = (valor: boolean) => {
    pendente.current = valor;
    aoAlterar(valor);
  };

  async function reabrir() {
    if (
      pendente.current &&
      !(await confirmar({
        titulo: 'Descartar os campos da conversão anterior?',
        detalhe:
          'A versão atual do registro abre no lugar, e o que foi digitado na conversão anterior se perde.',
        acao: 'Descartar e abrir a versão atual',
        cancelar: 'Manter os campos',
      }))
    )
      return;
    if (!comando.current) return;
    registrarPendencia(false);
    definirOrigem(atual.current);
  }

  return (
    <>
      <ConversaoDaVersao
        key={origem.versao}
        registro={origem}
        compor={compor}
        aoAlterar={registrarPendencia}
        aoConcluir={aoConcluir}
        comando={comando}
      />
      {alterada ? (
        <Botao peso="secundario" aoAtivar={() => void reabrir()}>
          Descartar campos e usar versão atual
        </Botao>
      ) : null}
    </>
  );
}

function aguardaRetorno(registro: RegistroDiario, respostas: number) {
  return (
    registro.tipo === 'relato_familiar' &&
    registro.estado !== 'rascunho' &&
    registro.retorno_solicitado &&
    respostas === 0
  );
}

function focarRegistro(id: string) {
  const artigo = document.getElementById(`diario-registro-${id}`);
  artigo?.focus({ preventScroll: true });
  artigo?.scrollIntoView?.({ block: 'center' });
}

function RegistroArtigo({
  registro,
  respostas,
  usuarioId,
  ehFamilia,
  gravar,
  obterAreas,
  montarEntradaPorAudio,
  conversao,
  onTrocarEditorFamiliar,
  onAlterar,
  onConcluirInline,
  descartarAcesso,
  destaque = false,
}: {
  destaque?: boolean;
  registro: RegistroDiario;
  respostas: number;
  usuarioId: string;
  ehFamilia: boolean;
  gravar: Gravar;
  obterAreas: () => readonly string[];
  montarEntradaPorAudio?: EntradaPorAudio;
  conversao: ReactNode;
  onTrocarEditorFamiliar: (tipo: 'retomar' | 'retificar', registro: RegistroDiario) => void;
  onAlterar: (pendente: boolean) => void;
  onConcluirInline: (aviso: string) => void;
  descartarAcesso: (erro: unknown) => boolean;
}) {
  const [inlineAberto, definirInlineAberto] = useState<AcaoInline | null>(null);
  const conteudoRelato = registro.conteudo as ConteudoRelatoDiario;
  const conteudoEvolucao = registro.conteudo as ConteudoEvolucaoDiario;
  const contato = conteudoEvolucao.contatoCoordenacao;
  const ehProprio = registro.autor_usuario_id === usuarioId;
  const dia = diaDoRegistro(registro);

  function aoConcluirLocal(aviso: string) {
    definirInlineAberto(null);
    onConcluirInline(aviso);
    if (inlineAberto === 'responder') focarRegistro(registro.diario_registro_id);
  }

  return (
    <li className="min-w-0">
      <article
        id={`diario-registro-${registro.diario_registro_id}`}
        className="grid min-w-0 gap-sistema-3 rounded-superficie border border-sistema-divisor bg-sistema-superficie p-sistema-4 lateral:p-sistema-5 data-[destaque]:bg-sistema-hoje focus:outline-none focus-visible:outline-2 focus-visible:outline-sistema-foco"
        data-destaque={destaque || undefined}
        tabIndex={-1}
        aria-label={
          destaque
            ? registro.tipo === 'relato_familiar'
              ? 'Relato destacado no Diário'
              : 'Retorno destacado no Diário'
            : undefined
        }
      >
        <header className="grid min-w-0 gap-sistema-2 border-b border-sistema-divisor pb-sistema-3">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-sistema-2">
            <h3 className="m-0 font-sans text-item">
              {contato
                ? modeloContatoCoordenacao
                : registro.tipo === 'relato_familiar'
                  ? ehFamilia && ehProprio
                    ? 'Seu relato'
                    : 'Relato da família'
                  : registro.responde_registro_id
                    ? 'Resposta da equipe'
                    : 'Evolução profissional'}
            </h3>

            <MarcaEstado tom={registro.estado === 'rascunho' ? 'suave' : 'padrao'}>
              {rotuloEstado[registro.estado]}
            </MarcaEstado>
          </div>
          <div className="flex flex-wrap items-center gap-x-sistema-3 gap-y-sistema-1 text-meta text-sistema-texto-secundario">
            <strong className="text-sistema-acao">
              {registro.tipo === 'relato_familiar'
                ? 'Aconteceu em'
                : contato
                  ? 'Contato em'
                  : registro.responde_registro_id
                    ? 'Resposta em'
                    : 'Data do atendimento'}{' '}
              <time dateTime={dia}>{diaCivil(dia)}</time>
            </strong>
            {registro.tipo === 'evolucao_profissional' && !contato ? (
              <span>{rotuloExibicao(conteudoEvolucao.area)}</span>
            ) : null}
            <span>
              Registrado em{' '}
              <time dateTime={registro.criado_em}>{dataLegivel(registro.criado_em)}</time>
            </span>
            {ehProprio ? <span>Por você</span> : null}
            <span>
              {registro.estado === 'rascunho' ? 'Ao publicar' : 'Visível para'}:{' '}
              {registro.responde_registro_id
                ? 'Equipe e autor do relato'
                : rotuloAudiencia[registro.audiencia]}
            </span>
          </div>
          {registro.atencao ? (
            <p className="m-0 rounded-superficie bg-sistema-hoje px-sistema-3 py-sistema-2 text-controle">
              Atenção sinalizada por quem registrou.
            </p>
          ) : null}
        </header>
        {!ehFamilia && registro.tipo === 'relato_familiar' && registro.estado !== 'rascunho' ? (
          <div className="flex flex-wrap items-center gap-sistema-2">
            <MarcaEstado tom={aguardaRetorno(registro, respostas) ? 'padrao' : 'suave'}>
              {respostas
                ? 'Retorno publicado'
                : registro.retorno_solicitado
                  ? 'Aguardando retorno'
                  : 'Sem pedido de retorno'}
            </MarcaEstado>
            {inlineAberto !== 'responder' ? (
              <Botao
                className="m-0"
                peso={aguardaRetorno(registro, respostas) ? 'principal' : 'discreto'}
                aoAtivar={() => definirInlineAberto('responder')}
              >
                Responder
              </Botao>
            ) : null}
          </div>
        ) : null}
        {registro.origem_conteudo === 'audio_transcrito' ? (
          <p className="m-0 text-meta text-sistema-texto-secundario">
            Texto obtido de transcrição de áudio e revisado pelo autor.
          </p>
        ) : null}
        {registro.tipo === 'relato_familiar' ? (
          <>
            <Trecho
              titulo="O que aconteceu"
              texto={conteudoRelato.descricao ?? 'Descrição não informada'}
            />
            {conteudoRelato.contexto ? (
              <Trecho titulo="O que ajudou" texto={conteudoRelato.contexto} />
            ) : null}
            {conteudoRelato.acaoTomada ? (
              <Trecho titulo="Ação tomada" texto={conteudoRelato.acaoTomada} />
            ) : null}
            <CamposCurtos itens={[['Categoria', conteudoRelato.categoria]]} />
          </>
        ) : (
          <>
            {conteudoEvolucao.atividade ? (
              <Trecho
                titulo={contato ? 'O que foi conversado?' : 'Qual atividade foi realizada?'}
                texto={conteudoEvolucao.atividade}
              />
            ) : null}
            {conteudoEvolucao.observacoesCompartilhaveis ? (
              <Trecho
                titulo="Quais observações podem ser compartilhadas?"
                texto={conteudoEvolucao.observacoesCompartilhaveis}
              />
            ) : null}
            {conteudoEvolucao.progresso ? (
              <Trecho titulo="Que progresso foi observado?" texto={conteudoEvolucao.progresso} />
            ) : null}
            {conteudoEvolucao.orientacao ? (
              <Trecho titulo="Qual foi a orientação?" texto={conteudoEvolucao.orientacao} />
            ) : null}
            {conteudoEvolucao.proximoPasso ? (
              <Trecho titulo="Qual é o próximo passo?" texto={conteudoEvolucao.proximoPasso} />
            ) : null}
            {contato ? (
              <CamposCurtos
                itens={[
                  ['Com quem', contato.comQuem],
                  ['Meio', rotulosMeioContato[contato.meio]],
                  [
                    'Quando',
                    new Date(contato.quando).toLocaleString('pt-BR', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                      timeZone: 'America/Sao_Paulo',
                    }),
                  ],
                  ['Duração', contato.duracaoMinutos ? `${contato.duracaoMinutos} min` : undefined],
                ]}
              />
            ) : (
              <CamposCurtos
                itens={[
                  [
                    'Objetivo relacionado',
                    conteudoEvolucao.objetivoRelacionado
                      ? rotuloExibicao(
                          tituloObjetivoDiario(conteudoEvolucao.objetivoRelacionado) ?? '',
                        )
                      : undefined,
                  ],
                ]}
              />
            )}
          </>
        )}
        {registro.justificativa ? (
          <Trecho titulo="Motivo da retificação" texto={registro.justificativa} />
        ) : null}
        {registro.tarefa_id ? (
          <p className="m-0 text-meta text-sistema-texto-secundario">
            Convertido em tarefa da equipe.
          </p>
        ) : null}
        {ehProprio ? (
          <>
            {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as provas já usam. */}
            <p className="m-0 text-meta text-sistema-texto-secundario" role="status">
              {situacaoDoRemetente(registro, respostas)}
            </p>
            {ehFamilia && registro.tipo === 'relato_familiar' && registro.estado === 'rascunho' ? (
              <Botao
                className="m-0 justify-self-start"
                peso="discreto"
                aoAtivar={() => onTrocarEditorFamiliar('retomar', registro)}
              >
                Retomar rascunho
              </Botao>
            ) : registro.estado !== 'rascunho' ? (
              ehFamilia ? (
                <Botao
                  className="m-0 justify-self-start"
                  peso="discreto"
                  aoAtivar={() => onTrocarEditorFamiliar('retificar', registro)}
                >
                  Retificar
                </Botao>
              ) : inlineAberto === 'retificar' ? (
                <FormularioRetificacao
                  registro={registro}
                  gravar={gravar}
                  aoConcluir={aoConcluirLocal}
                  onAlterar={onAlterar}
                  descartarAcesso={descartarAcesso}
                />
              ) : (
                <Botao
                  className="m-0 justify-self-start"
                  peso="discreto"
                  aoAtivar={() => definirInlineAberto('retificar')}
                >
                  Retificar
                </Botao>
              )
            ) : null}
          </>
        ) : inlineAberto === 'responder' &&
          !ehFamilia &&
          registro.tipo === 'relato_familiar' &&
          registro.estado !== 'rascunho' ? (
          <FormularioEvolucao
            responde={registro}
            aoCancelar={() => {
              definirInlineAberto(null);
              focarRegistro(registro.diario_registro_id);
            }}
            obterAreas={obterAreas}
            montarEntradaPorAudio={montarEntradaPorAudio}
            gravar={gravar}
            aoConcluir={aoConcluirLocal}
            onAlterar={onAlterar}
            descartarAcesso={descartarAcesso}
          />
        ) : null}
        {contato ? null : conversao}
      </article>
    </li>
  );
}

const DialogoContatoCoordenacao = lazy(async () => ({
  default: (await import('./contato-coordenacao.js')).DialogoContatoCoordenacao,
}));

type EditorFamiliar =
  | { tipo: 'novo' }
  | { tipo: 'retomar'; registro: RegistroDiario }
  | { tipo: 'retificar'; registro: RegistroDiario };

type EstadoLeituras = 'carregando' | 'pronto' | 'erro';

/** Aba de diário e evolução da ficha, ligada ao serviço autorizado no servidor. A
 *  audiência mostrada é informativa: quem decide quem enxerga cada registro é o banco. */
export function TelaDiario({
  pacienteId,
  usuarioId,
  servico,
  obterAreas,
  acessoPerdido,
  alteracaoPendente,
  converterEmTarefa,
  audio,
  ehFamilia,
  retidos,
  focarEvolucao = false,
  solicitarRetorno = false,
  areasProntas,
  destacarRegistro: destaqueInicial,
  contato,
  registrarRevalidacao,
}: {
  contato?: PortasContato;
  registrarRevalidacao?: (
    revalidar: (sinal: AbortSignal) => Promise<void>,
    destacar: (item: string | undefined) => void,
  ) => () => void;
  /** Entrada aberta a partir de Mensagens da equipe; recebe foco quando estiver na lista. */
  destacarRegistro?: string;
  pacienteId: string;
  usuarioId: string;
  servico: ServicoDiarioTela;
  obterAreas: () => readonly string[];
  acessoPerdido: (erro: unknown) => void;
  alteracaoPendente: (pendente: boolean) => void;
  converterEmTarefa?: ConversaoEmTarefa;
  audio?: AudioDoDiario;
  ehFamilia: boolean;
  /** O que esta sessão já leu deste diário (até 60 s, `lerGuardado` em `main.ts`). Só para a
   *  equipe: a família esvazia o diário ao esconder a aba, de propósito, e nunca recebe. A
   *  lista aparece recuada pelo Esqueleto enquanto a releitura não chega. */
  retidos?: readonly RegistroDiario[];
  focarEvolucao?: boolean;
  solicitarRetorno?: boolean;
  areasProntas?: Promise<void>;
}) {
  const [contatoAberto, abrirContato] = useState(false);
  const [porOcorrencia, ordenarPorOcorrencia] = useState(false);
  const guardados = ehFamilia ? undefined : retidos;
  const ativaRef = useRef(true);
  const geracaoRef = useRef(0);
  const salvosDuranteConsultaRef = useRef<Map<string, RegistroDiario> | undefined>(undefined);
  const pendenteEditorRef = useRef(false);
  const pendenciasInlineRef = useRef(new Set<string>());
  const pendenteTopoFamiliarRef = useRef(false);
  const salvandoTopoFamiliarRef = useRef(false);
  const envelopeEditorRef = useRef<HTMLDivElement>(null);
  const confirmacaoMensagemRef = useRef<HTMLParagraphElement>(null);
  const focarConfirmacaoMensagem = useRef(false);
  const primeiraTrocaFamiliarRef = useRef(true);
  const focoInicialEvolucao = useRef(focarEvolucao);
  // Uma reconsulta em segundo plano mantém a lista e os editores abertos.
  const jaCarregouRef = useRef(guardados !== undefined);

  const [descartado, definirDescartado] = useState(false);
  const [estadoLeituras, definirEstadoLeituras] = useState<EstadoLeituras>(
    guardados ? 'pronto' : 'carregando',
  );
  const [erroInicial, definirErroInicial] = useState<unknown>(undefined);
  const [avisoLeituras, definirAvisoLeituras] = useState(guardados ? '' : 'Carregando o diário…');
  const [registros, definirRegistros] = useState<readonly RegistroDiario[]>(guardados ?? []);
  // O guardado está à vista e a primeira releitura ainda não voltou.
  const [relendo, definirRelendo] = useState(guardados !== undefined);
  const [leituraConfirmada, confirmarLeitura] = useState(false);
  const [mensagemTopo, definirMensagemTopo] = useState<string | undefined>(undefined);
  const [chaveEditor, definirChaveEditor] = useState(0);
  const [editorFamiliar, definirEditorFamiliar] = useState<EditorFamiliar>({ tipo: 'novo' });
  const [audioConfirmado, definirAudioConfirmado] = useState<AudioDoDiario | null>(null);
  const [areasCarregadas, definirAreasCarregadas] = useState(!areasProntas);

  useEffect(() => {
    if (!areasProntas) return;
    let ativa = true;
    void areasProntas.then(() => {
      if (ativa) definirAreasCarregadas(true);
    });
    return () => {
      ativa = false;
    };
  }, [areasProntas]);

  useLayoutEffect(() => {
    if (
      ehFamilia ||
      estadoLeituras !== 'pronto' ||
      relendo ||
      !areasCarregadas ||
      !focoInicialEvolucao.current
    )
      return;
    focoInicialEvolucao.current = false;
    if (document.activeElement === document.body || document.activeElement?.id === 'ficha-title')
      envelopeEditorRef.current?.querySelector<HTMLElement>('input, textarea')?.focus();
  }, [ehFamilia, estadoLeituras, relendo, areasCarregadas]);

  const [destacarRegistro, definirDestaque] = useState(destaqueInicial);
  const destaqueId = registros.find(
    (r) =>
      destacarRegistro &&
      (r.diario_registro_id === destacarRegistro || r.registro_id === destacarRegistro),
  )?.diario_registro_id;
  const destaquePendente = useRef(destacarRegistro);
  useLayoutEffect(() => {
    const alvo = destaquePendente.current;
    if (!alvo || alvo !== destacarRegistro || estadoLeituras !== 'pronto' || relendo) return;
    destaquePendente.current = undefined;
    if (destaqueId) focarRegistro(destaqueId);
  }, [estadoLeituras, destaqueId, relendo, destacarRegistro]);

  useEffect(() => {
    if (ehFamilia || !audio) return;
    const cancelamento = new AbortController();
    void audio.consultarDisponibilidade(cancelamento.signal).then(
      (disponivel) => {
        if (!cancelamento.signal.aborted) definirAudioConfirmado(disponivel ? audio : null);
      },
      () => {
        if (!cancelamento.signal.aborted) definirAudioConfirmado(null);
      },
    );
    return () => cancelamento.abort();
  }, [audio, ehFamilia]);

  const montarEntradaPorAudio = !ehFamilia && audioConfirmado === audio ? audio?.compor : undefined;

  function registrarPendencia(valor: boolean) {
    pendenteEditorRef.current = valor;
    alteracaoPendente(valor || pendenciasInlineRef.current.size > 0);
  }

  function descartarAcesso(erro: unknown): boolean {
    if (!exigeNovoAcesso(erro)) return false;
    ativaRef.current = false;
    geracaoRef.current++;
    flushSync(() => definirDescartado(true));
    acessoPerdido(erro);
    return true;
  }

  const gravar: Gravar = async (entrada, chaveIdempotencia) => {
    const salvo =
      chaveIdempotencia === undefined
        ? await servico.salvar(pacienteId, entrada)
        : await servico.salvar(pacienteId, entrada, chaveIdempotencia);
    salvosDuranteConsultaRef.current?.set(salvo.diario_registro_id, salvo);
    definirRegistros((atuais) => [
      salvo,
      ...atuais.filter((r) => r.diario_registro_id !== salvo.diario_registro_id),
    ]);
    return salvo;
  };

  function aoConcluirEdicaoPrincipal(aviso: string) {
    focarConfirmacaoMensagem.current = solicitarRetorno && editorFamiliar.tipo === 'novo';
    flushSync(() => {
      definirMensagemTopo(aviso);
      if (ehFamilia) definirEditorFamiliar({ tipo: 'novo' });
      definirChaveEditor((n) => n + 1);
    });
  }

  async function trocarEditorFamiliar(tipo: 'retomar' | 'retificar', registro: RegistroDiario) {
    if (salvandoTopoFamiliarRef.current) return;
    if (
      pendenteTopoFamiliarRef.current &&
      !(await confirmarDescarte('as alterações não salvas do relato atual'))
    )
      return;
    if (salvandoTopoFamiliarRef.current) return;
    pendenteTopoFamiliarRef.current = false;
    registrarPendencia(false);
    flushSync(() => {
      definirEditorFamiliar({ tipo, registro });
      definirChaveEditor((n) => n + 1);
    });
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: `editorFamiliar` não é lido no corpo de propósito — é o GATILHO: a cada troca de editor familiar (retomar/retificar/novo), o primeiro campo do formulário recém-montado recebe foco.
  useEffect(() => {
    if (primeiraTrocaFamiliarRef.current) {
      primeiraTrocaFamiliarRef.current = false;
      return;
    }
    if (focarConfirmacaoMensagem.current) {
      focarConfirmacaoMensagem.current = false;
      const confirmacao = confirmacaoMensagemRef.current;
      confirmacao?.focus({ preventScroll: true });
      confirmacao?.scrollIntoView?.({ block: 'center' });
      return;
    }
    const no = envelopeEditorRef.current?.querySelector<HTMLElement>('input, textarea');
    no?.focus();
  }, [editorFamiliar]);

  const consultar = async (sinal?: AbortSignal) => {
    const geracao = ++geracaoRef.current;
    confirmarLeitura(false);
    const salvos = new Map<string, RegistroDiario>();
    salvosDuranteConsultaRef.current = salvos;
    if (ehFamilia || !jaCarregouRef.current) {
      definirEstadoLeituras('carregando');
      definirAvisoLeituras('Carregando o diário…');
    }
    try {
      const recebidos = sinal
        ? await servico.consultar(pacienteId, sinal)
        : await servico.consultar(pacienteId);
      if (sinal?.aborted || !ativaRef.current || geracao !== geracaoRef.current) return;
      salvosDuranteConsultaRef.current = undefined;
      jaCarregouRef.current = true;
      flushSync(() => {
        definirRegistros([
          ...salvos.values(),
          ...recebidos.filter((r) => !salvos.has(r.diario_registro_id)),
        ]);
        confirmarLeitura(true);
        definirEstadoLeituras('pronto');
        definirAvisoLeituras('');
        definirRelendo(false);
      });
    } catch (erro) {
      if (sinal) throw erro;
      if (!ativaRef.current || geracao !== geracaoRef.current || descartarAcesso(erro)) return;
      salvosDuranteConsultaRef.current = undefined;
      flushSync(() => {
        definirRelendo(false);
        definirEstadoLeituras('erro');
        definirErroInicial(erro);
        definirAvisoLeituras(ehFamilia ? mensagemFalhaFamilia(erro) : '');
      });
    }
  };

  const consultarNaRetomada = useRef(consultar);
  consultarNaRetomada.current = consultar;
  useLayoutEffect(
    () =>
      registrarRevalidacao?.(
        (sinal) => consultarNaRetomada.current(sinal),
        (item) => {
          destaquePendente.current = item;
          definirDestaque(item);
        },
      ),
    [registrarRevalidacao],
  );

  const aoMudarVisibilidadeRef = useRef<() => void>(() => {});
  aoMudarVisibilidadeRef.current = () => {
    if (document.visibilityState === 'hidden') {
      geracaoRef.current++;
      salvosDuranteConsultaRef.current = undefined;
      flushSync(() => {
        definirRegistros([]);
        definirEstadoLeituras('carregando');
        definirAvisoLeituras('');
      });
    } else if (!registrarRevalidacao || !document.documentElement.hasAttribute('data-retomada')) {
      void consultar();
    }
  };

  useEffect(() => {
    if (!ehFamilia) return;
    const ouvir = () => aoMudarVisibilidadeRef.current();
    document.addEventListener('visibilitychange', ouvir);
    return () => document.removeEventListener('visibilitychange', ouvir);
  }, [ehFamilia]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: consulta inicial, uma vez por montagem; `consultar`/`ehFamilia`/`registrarPendencia` são estáveis nesta montagem.
  useEffect(() => {
    if (ehFamilia) {
      if (document.visibilityState !== 'hidden') void consultar();
    } else {
      void consultar();
    }
    return () => {
      ativaRef.current = false;
      geracaoRef.current++;
      registrarPendencia(false);
    };
  }, []);

  function registrarPendenciaInline(id: string, valor: boolean) {
    if (valor) pendenciasInlineRef.current.add(id);
    else pendenciasInlineRef.current.delete(id);
    alteracaoPendente(pendenteEditorRef.current || pendenciasInlineRef.current.size > 0);
  }

  if (descartado) return null;

  if (!ehFamilia && estadoLeituras === 'carregando') {
    return (
      <>
        {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as provas já usam. */}
        <p role="status">Carregando o diário…</p>
      </>
    );
  }
  if (!ehFamilia && estadoLeituras === 'erro') {
    // biome-ignore lint/a11y/useSemanticElements: idem.
    return <p role="status">{mensagemFalha(erroInicial)}</p>;
  }

  // Agrupe somente respostas e relatos que a consulta deste caso já autorizou.
  const relatos = new Set(
    registros.filter((r) => r.tipo === 'relato_familiar').map((r) => r.diario_registro_id),
  );
  const respostasPorRelato = new Map<string, RegistroDiario[]>();
  const principais = registros.filter((r) => {
    const origem = r.responde_registro_id;
    if (!origem || !relatos.has(origem) || r.estado === 'rascunho') return true;
    const respostas = respostasPorRelato.get(origem) ?? [];
    respostas.push(r);
    respostasPorRelato.set(origem, respostas);
    return false;
  });
  // Cada resposta permanece junto ao relato que a originou.
  if (porOcorrencia) {
    principais.sort(
      (a, b) =>
        diaDoRegistro(b).localeCompare(diaDoRegistro(a)) ||
        Date.parse(b.criado_em) - Date.parse(a.criado_em),
    );
  }
  const pendentes = ehFamilia
    ? []
    : principais.filter((r) =>
        aguardaRetorno(r, respostasPorRelato.get(r.diario_registro_id)?.length ?? 0),
      );
  const carregandoLeituras = estadoLeituras === 'carregando';
  const chaveEditorTexto = `${chaveEditor}:${editorFamiliar.tipo}`;

  return (
    <div className="grid min-w-0 gap-sistema-3">
      <h2 className="m-0 font-sans text-secao">{ehFamilia ? 'Diário' : 'Diário e evolução'}</h2>
      <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">
        O diário registra o acompanhamento entre atendimentos. Ele não é canal de emergência e não
        garante resposta imediata.
      </p>
      {destacarRegistro && !destaqueId && estadoLeituras === 'pronto' && !relendo ? (
        <p className="m-0 text-corpo">O registro indicado não está disponível nesta lista.</p>
      ) : null}
      {mensagemTopo ? (
        // biome-ignore lint/a11y/useSemanticElements: idem.
        <p ref={confirmacaoMensagemRef} tabIndex={-1} role="status">
          {mensagemTopo}
        </p>
      ) : null}
      {!ehFamilia && leituraConfirmada && estadoLeituras === 'pronto' && !relendo ? (
        <EvolucoesPeriodo key={pacienteId} registros={registros} abrirRegistro={focarRegistro} />
      ) : null}
      {!ehFamilia && contato ? (
        <div>
          <Botao peso="secundario" aoAtivar={() => abrirContato(true)}>
            <Phone size={17} aria-hidden="true" /> Registrar contato
          </Botao>
          {contatoAberto ? (
            <Suspense fallback={<output>Abrindo registro de contato…</output>}>
              <DialogoContatoCoordenacao
                pacienteId={pacienteId}
                portas={contato}
                aoAlterar={(pendente) => registrarPendenciaInline('contato-coordenacao', pendente)}
                aoCancelar={() => abrirContato(false)}
                aoConcluir={(aviso) => {
                  definirMensagemTopo(aviso);
                  abrirContato(false);
                  if (!dialogosDaSessaoBloqueados()) void consultar();
                }}
              />
            </Suspense>
          ) : null}
        </div>
      ) : null}
      {pendentes.length > 0 && !relendo && estadoLeituras === 'pronto' ? (
        <nav
          aria-label="Pedidos aguardando retorno"
          className="grid min-w-0 gap-sistema-2 rounded-superficie bg-sistema-hoje p-sistema-3"
        >
          <h3 className="m-0 font-sans text-item">Aguardando retorno ({pendentes.length})</h3>
          {pendentes.map((pedido) => (
            <Botao
              key={pedido.diario_registro_id}
              className="m-0 justify-self-start"
              peso="secundario"
              aoAtivar={() => focarRegistro(pedido.diario_registro_id)}
            >
              Ver pedido de {dataLegivel(pedido.criado_em)}
            </Botao>
          ))}
        </nav>
      ) : null}
      <div ref={envelopeEditorRef}>
        {ehFamilia ? (
          editorFamiliar.tipo === 'retificar' ? (
            <FormularioRetificacao
              key={chaveEditorTexto}
              registro={editorFamiliar.registro}
              gravar={gravar}
              textoDeFalha={mensagemFalhaFamilia}
              aoConcluir={aoConcluirEdicaoPrincipal}
              onAlterar={registrarPendencia}
              onAlterarTopoFamiliar={(valor) => {
                pendenteTopoFamiliarRef.current = valor;
              }}
              onEstadoEnviandoMudar={(valor) => {
                salvandoTopoFamiliarRef.current = valor;
              }}
              descartarAcesso={descartarAcesso}
            />
          ) : (
            <FormularioRelatoFamiliar
              key={chaveEditorTexto}
              rascunhoExistente={
                editorFamiliar.tipo === 'retomar' ? editorFamiliar.registro : undefined
              }
              solicitarRetorno={solicitarRetorno}
              montarEntradaPorAudio={montarEntradaPorAudio}
              gravar={gravar}
              aoConcluir={aoConcluirEdicaoPrincipal}
              onAlterar={registrarPendencia}
              onAlterarTopoFamiliar={(valor) => {
                pendenteTopoFamiliarRef.current = valor;
              }}
              onEstadoEnviandoMudar={(valor) => {
                salvandoTopoFamiliarRef.current = valor;
              }}
              descartarAcesso={descartarAcesso}
            />
          )
        ) : areasCarregadas ? (
          <FormularioEvolucao
            key={chaveEditorTexto}
            obterAreas={obterAreas}
            montarEntradaPorAudio={montarEntradaPorAudio}
            gravar={gravar}
            aoConcluir={aoConcluirEdicaoPrincipal}
            onAlterar={registrarPendencia}
            descartarAcesso={descartarAcesso}
          />
        ) : (
          <output>Preparando o formulário de evolução…</output>
        )}
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
      <p className="m-0" role="status">
        {avisoLeituras}
      </p>
      <Esqueleto ocupado={relendo} aria-busy={carregandoLeituras || relendo}>
        {ehFamilia && document.visibilityState === 'hidden' ? null : (
          <>
            {estadoLeituras === 'pronto' && registros.length === 0 ? (
              <EstadoVazio titulo="Ainda não há registros no diário deste caso." />
            ) : null}
            {estadoLeituras === 'pronto' && principais.length > 1 ? (
              <div className="mb-sistema-3 flex min-w-0 flex-wrap items-center justify-between gap-sistema-2">
                <h3 className="m-0 font-sans text-item">Histórico do diário</h3>
                <SelecaoAprimorada
                  id={`ordem-diario-${pacienteId}`}
                  rotulo="Ordenar o diário por"
                  classeEnvelope="mb-0 min-w-0 max-w-full"
                  value={porOcorrencia ? 'ocorrencia' : 'registro'}
                  onChange={(evento) =>
                    ordenarPorOcorrencia(evento.currentTarget.value === 'ocorrencia')
                  }
                >
                  <option value="registro">Registro mais recente</option>
                  <option value="ocorrencia">
                    {ehFamilia ? 'Quando aconteceu' : 'Data do atendimento ou relato'}
                  </option>
                </SelecaoAprimorada>
              </div>
            ) : null}
            {estadoLeituras === 'pronto' && registros.length > 0 ? (
              <ul
                className="m-0 grid min-w-0 list-none gap-sistema-3 p-0"
                aria-label="Registros no diário"
              >
                {principais
                  .flatMap((r) => [r, ...(respostasPorRelato.get(r.diario_registro_id) ?? [])])
                  .map((registro) => (
                    <RegistroArtigo
                      key={registro.diario_registro_id}
                      registro={registro}
                      respostas={respostasPorRelato.get(registro.diario_registro_id)?.length ?? 0}
                      usuarioId={usuarioId}
                      ehFamilia={ehFamilia}
                      gravar={gravar}
                      obterAreas={obterAreas}
                      montarEntradaPorAudio={montarEntradaPorAudio}
                      conversao={
                        !ehFamilia && registro.estado !== 'rascunho' && converterEmTarefa ? (
                          <ConversaoDoRegistro
                            registro={registro}
                            compor={converterEmTarefa}
                            aoAlterar={(valor) =>
                              registrarPendenciaInline(registro.diario_registro_id, valor)
                            }
                            aoConcluir={() => void consultar()}
                          />
                        ) : null
                      }
                      onTrocarEditorFamiliar={(tipo, reg) => void trocarEditorFamiliar(tipo, reg)}
                      onAlterar={(valor) =>
                        registrarPendenciaInline(`edicao-${registro.diario_registro_id}`, valor)
                      }
                      onConcluirInline={definirMensagemTopo}
                      descartarAcesso={descartarAcesso}
                      destaque={registro.diario_registro_id === destaqueId}
                    />
                  ))}
              </ul>
            ) : null}
          </>
        )}
      </Esqueleto>
    </div>
  );
}

/** Aba de diário e evolução da ficha (FR-008, FR-009, FR-012, FR-013, FR-014), ligada ao
 * serviço autorizado no servidor. A audiência mostrada aqui é informativa: quem decide quem
 * enxerga cada registro é o banco. */
