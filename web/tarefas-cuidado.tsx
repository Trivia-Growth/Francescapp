import { nomeConta, rotuloExibicao } from './rotulo-exibicao.js';
/* Tarefas de cuidado no painel React da ficha.
 *
 * O que NÃO mudou, de propósito (VIS-018):
 *
 * - As frases da barreira mudaram no caderno v2 (07/12/2026); as demais seguem iguais.
 * - O protocolo de barreira (`ciclo-tarefa-cuidado.ts`: consultar, encerrar, reconhecer,
 *   liberar) é o mesmo. Desde o caderno v2 (07/12/2026) a conferência roda sozinha
 *   (`conferirBarreiraTarefas`) ao abrir e depois de cada gravação: reconhece os resultados
 *   já definidos e diz à pessoa o que foi reconhecido, sem "Conferir e liberar" a cada
 *   salvamento. Só pede clique quando não conclui (outro envio em curso ou falha).
 * - Uma tarefa alterada mas não enviada continua bloqueando o ENVIO de qualquer outra
 *   tarefa (`permitirAtualizacao`) com a mesma pergunta de descarte, e uma tarefa em
 *   envio continua travando os campos de TODAS as demais e dos filtros
 *   (`bloquearOutrosFormularios`) — aqui obtido por os dois lerem o mesmo estado
 *   `enviando`, em vez de uma função que percorre o DOM.
 * - Resultado incerto ou conflito de versão — e TODA falha, quando o serviço tem
 *   `ciclo`, mesmo sem ser conflito — oferece "Consultar tarefas novamente" com os
 *   campos em leitura (não desabilitados: dá para copiar o texto) e seleção/botões
 *   trancados, sem decidir nada sozinho.
 * - O formulário de criação não desliga a validação nativa do navegador (sem
 *   `noValidate`); o de edição desliga, como na versão imperativa — assimetria herdada,
 *   não corrigida aqui.
 *
 * **O DOM continua dono do valor dos campos.** Os controles de cada tarefa são NÃO
 * controlados, como na versão imperativa; a leitura no envio é por `name`, via `valorDe`
 * de `web/telas/formulario.tsx`, que também resolve o `submit` sem bubble que as provas
 * despacham.
 */
import { HistoricoNotas } from './historico-notas.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type {
  RegistroTarefaCuidado as RegistroTarefa,
  TarefaCuidado,
} from '../packages/contracts/src/tarefa-cuidado.js';
import type {
  AtribuirTarefa,
  ResponsaveisTarefas,
} from '../packages/contracts/src/tarefa-atribuicao.js';
import { conferirBarreiraTarefas, type criarCicloTarefaCuidado } from './ciclo-tarefa-cuidado.js';
import { confirmar, confirmarDescarte } from './confirmacao.js';
import { FalhaApi, exigeNovoAcesso, mensagemFalha, resultadoIncerto } from './api.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { LoaderCircle } from 'lucide-react';
import { Botao } from './componentes/ui/botao.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import './estilos/tema.css';
import { Formulario, valorDe } from './telas/formulario.js';

type MetaPlano = { id: string; descricao: string };
export type ServicoTarefasCuidado = {
  consultarObjetivos?(pacienteId: string, sinal: AbortSignal): Promise<MetaPlano[]>;
  consultarTarefas(pacienteId: string, sinal?: AbortSignal): Promise<RegistroTarefa[]>;
  consultarHistorico?(
    pacienteId: string,
    tarefaId: string,
    sinal: AbortSignal,
  ): Promise<readonly RegistroTarefa[]>;
  ciclo?: ReturnType<typeof criarCicloTarefaCuidado>;
  atualizarTarefa?(
    pacienteId: string,
    tarefaId: string,
    versao: number,
    chave: string,
    tarefa: TarefaCuidado,
  ): Promise<void>;
  criarTarefa?(
    pacienteId: string,
    tarefaId: string,
    chave: string,
    tarefa: TarefaCuidado,
  ): Promise<void>;
  /** Responsável por conta (06/12/2026). Ausente: a tela mostra só o texto antigo. */
  responsaveis?: {
    consultar(pacienteId: string, sinal?: AbortSignal): Promise<ResponsaveisTarefas>;
    atribuir(pacienteId: string, entrada: AtribuirTarefa): Promise<ResponsaveisTarefas>;
  };
};

/** O que a tarefa mostra como responsável: a conta atribuída; sem ela, o texto das tarefas
 * antigas, exatamente como foi escrito; sem nenhum dos dois, que ainda não há responsável. */
function rotuloResponsavel(
  registro: RegistroTarefa,
  responsaveis: ResponsaveisTarefas | null,
): string {
  const atribuicao = responsaveis?.atribuicoes.find(
    (item) => item.tarefa_id === registro.tarefa_id,
  );
  if (atribuicao) {
    const conta = responsaveis?.contas.find(
      (item) => item.id === atribuicao.responsavel_usuario_id,
    );
    const exibido =
      conta && responsaveis ? nomeConta(conta, responsaveis.contas) : 'Conta da equipe';
    return atribuicao.com_acesso ? exibido : `${exibido} (sem acesso ao caso)`;
  }
  return registro.tarefa.responsavel
    ? rotuloExibicao(registro.tarefa.responsavel)
    : 'Sem responsável';
}

function AtribuirResponsavel({
  registro,
  responsaveis,
  travado,
  aoAtribuir,
}: {
  registro: RegistroTarefa;
  responsaveis: ResponsaveisTarefas;
  travado: boolean;
  aoAtribuir: (responsavelId: string, versao: number) => Promise<string | null>;
}) {
  const atual = responsaveis.atribuicoes.find((item) => item.tarefa_id === registro.tarefa_id);
  const elegiveis = responsaveis.contas.filter((conta) => conta.elegivel);
  const [escolhido, definirEscolhido] = useState(atual?.responsavel_usuario_id ?? '');
  const [ocupado, definirOcupado] = useState(false);
  const [status, definirStatus] = useState('');
  const id = `atribuir-${registro.tarefa_id}`;
  if (!elegiveis.length)
    return (
      <p className="m-0 text-(length:--texto-1) text-texto-suave">
        Nenhuma conta da equipe com acesso ao caso para atribuir.
      </p>
    );
  return (
    <Formulario
      aoEnviar={() => {
        if (!escolhido || ocupado) return;
        definirOcupado(true);
        definirStatus('Atribuindo responsável…');
        void aoAtribuir(escolhido, atual?.versao ?? 0).then((falha) => {
          definirOcupado(false);
          definirStatus(falha ?? 'Responsável atribuído.');
        });
      }}
      className="m-0 flex min-w-0 flex-wrap items-end gap-sistema-2"
    >
      <SelecaoAprimorada
        id={id}
        classeEnvelope="min-w-0 flex-1 basis-56"
        rotulo="Responsável (conta da equipe)"
        value={escolhido}
        disabled={travado || ocupado}
        onChange={(evento) => definirEscolhido(evento.currentTarget.value)}
      >
        <option value="">Selecione</option>
        {elegiveis.map((conta) => (
          <option key={conta.id} value={conta.id}>
            {nomeConta(conta, responsaveis.contas)}
          </option>
        ))}
      </SelecaoAprimorada>
      <div>
        <Botao
          tipo="submit"
          peso="secundario"
          disabled={travado || ocupado || !escolhido || escolhido === atual?.responsavel_usuario_id}
          aria-busy={ocupado || undefined}
        >
          {atual ? 'Trocar responsável' : 'Atribuir responsável'}
          {ocupado ? <Indicador /> : null}
        </Botao>
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
      <p
        role="status"
        className="m-0 basis-full text-(length:--texto-1) text-texto-suave empty:hidden"
      >
        {status}
      </p>
    </Formulario>
  );
}

const ESTADOS: Record<RegistroTarefa['tarefa']['estado'], string> = {
  pendente: 'Pendente',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};
const PRIORIDADES: Record<RegistroTarefa['tarefa']['prioridade'], string> = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
};

function prazoCivil(valor: string): string {
  return valor.split('-').reverse().join('/');
}

/** O indicador de ação em curso. A mensagem acessível continua no `role="status"` do
 *  próprio formulário; isto é só a pintura. */
function Indicador() {
  return (
    <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  );
}

const classeCartao =
  'min-w-0 rounded-superficie border border-sistema-divisor bg-sistema-superficie p-sistema-4 sm:p-sistema-5';

type ValoresTarefa = {
  objetivoId?: string;
  descricao: string;
  /** Texto das tarefas antigas, mantido como está ao editar; tarefas novas não o têm. */
  responsavel?: string;
  prazo: string;
  prioridade: RegistroTarefa['tarefa']['prioridade'];
  estado?: RegistroTarefa['tarefa']['estado'];
  acaoRealizada?: string;
  justificativa?: string;
};

/** Um formulário de tarefa — criação ou edição, pela presença de `mostrarEstado`.
 *
 *  Faz só duas coisas: valida os campos localmente (as mesmas mensagens de antes) e,
 *  quando a validação passa, entrega a tarefa pronta ao chamador — que decide reservar
 *  a gravação, falar com o serviço e tratar o resultado. O formulário não sabe de
 *  barreira nem de conflito; só de campo. */
function FormularioTarefa({
  idForm,
  titulo,
  rotuloSalvar,
  mostrarEstado,
  valoresIniciais,
  validarNativo,
  travado,
  meuEnvio,
  recuperacaoAtiva,
  mostrarRecuperarAqui,
  status,
  onDirty,
  aoMudarStatus,
  contas,
  objetivos,
  onValidado,
  onConsultarNovamente,
}: {
  idForm: string;
  titulo: string;
  rotuloSalvar: string;
  mostrarEstado: boolean;
  valoresIniciais: ValoresTarefa;
  /** A criação não desliga a validação nativa do navegador; a edição desliga — herdado. */
  validarNativo: boolean;
  travado: boolean;
  meuEnvio: boolean;
  recuperacaoAtiva: boolean;
  mostrarRecuperarAqui: boolean;
  status: string;
  onDirty: () => void;
  /** Mensagem de validação LOCAL de campo — mesmo canal de status que o envio usa, mas
   *  escrita aqui porque só o formulário sabe se descrição/prazo/prioridade
   *  estão preenchidos. */
  aoMudarStatus: (texto: string) => void;
  contas?: ResponsaveisTarefas['contas'];
  objetivos?: MetaPlano[];
  onValidado: (tarefa: TarefaCuidado, contaId?: string) => void;
  onConsultarNovamente: () => void;
}) {
  const [responsavelEscolhido, escolherResponsavel] = useState('');
  const metaAtual = valoresIniciais.objetivoId;
  const podeAtribuir = !mostrarEstado && contas?.some((conta) => conta.elegivel);
  function enviar(formulario: HTMLFormElement) {
    // Uma leitura incompleta ou sem permissão não deve apagar o vínculo recebido.
    const objetivoId =
      objetivos && formulario.elements.namedItem('objetivo_id')
        ? valorDe(formulario, 'objetivo_id')
        : metaAtual;
    const vinculo = objetivoId ? { objetivo_id: objetivoId } : {};
    const texto = valorDe(formulario, 'descricao').trim();
    const descricao =
      texto === rotuloExibicao(valoresIniciais.descricao) ? valoresIniciais.descricao : texto;
    const responsavel = valoresIniciais.responsavel;
    const prazo = valorDe(formulario, 'prazo');
    const prioridade = valorDe(formulario, 'prioridade');
    if (!descricao || !prazo || !Object.hasOwn(PRIORIDADES, prioridade)) {
      aoMudarStatus('Preencha descrição, prazo e prioridade.');
      return;
    }
    const justificativaLimpa = valorDe(formulario, 'justificativa').trim();
    if (!mostrarEstado) {
      onValidado(
        {
          descricao,
          ...vinculo,
          prazo,
          prioridade: prioridade as TarefaCuidado['prioridade'],
          estado: 'pendente',
          ...(justificativaLimpa ? { justificativa: justificativaLimpa } : {}),
        },
        valorDe(formulario, 'conta'),
      );
      return;
    }
    const estado = valorDe(formulario, 'estado');
    const acaoLimpa = valorDe(formulario, 'acaoRealizada').trim();
    if (estado === 'concluida' && !acaoLimpa && !justificativaLimpa) {
      aoMudarStatus('Informe a ação realizada ou a justificativa para concluir.');
      return;
    }
    if (!Object.hasOwn(ESTADOS, estado)) return;
    onValidado({
      descricao,
      ...vinculo,
      ...(responsavel ? { responsavel } : {}),
      prazo,
      prioridade: prioridade as TarefaCuidado['prioridade'],
      estado: estado as TarefaCuidado['estado'],
      acaoRealizada: acaoLimpa || undefined,
      justificativa: justificativaLimpa || undefined,
    });
  }

  return (
    <Formulario
      aoEnviar={enviar}
      noValidate={validarNativo ? undefined : true}
      className="@container m-0 grid min-w-0 gap-sistema-3"
    >
      <fieldset
        disabled={travado && !recuperacaoAtiva}
        className="m-0 grid min-w-0 gap-sistema-3 border-0 p-0"
      >
        <legend className="mb-sistema-3 p-0 wrap-anywhere text-controle">{titulo}</legend>
        <div className="grid min-w-0 gap-sistema-3 @3xl:grid-cols-2">
          {podeAtribuir ? (
            <div className="grid min-w-0 content-start gap-sistema-2">
              {podeAtribuir && contas ? (
                <SelecaoAprimorada
                  id={`${idForm}-conta`}
                  name="conta"
                  rotulo="Responsável"
                  defaultValue=""
                  disabled={travado || recuperacaoAtiva}
                  onChange={(evento) => {
                    escolherResponsavel(evento.currentTarget.value);
                    onDirty();
                  }}
                >
                  <option value="">Atribuir depois</option>
                  {contas
                    .filter((conta) => conta.elegivel)
                    .map((conta) => (
                      <option key={conta.id} value={conta.id}>
                        {nomeConta(conta, contas)}
                      </option>
                    ))}
                </SelecaoAprimorada>
              ) : null}
              {podeAtribuir && !responsavelEscolhido ? (
                <p className="m-0 text-meta text-sistema-aviso">
                  Escolha quem vai executar a tarefa. Sem uma conta, ela não aparece em Minhas
                  tarefas.
                </p>
              ) : null}
            </div>
          ) : null}
          <div
            className={
              podeAtribuir
                ? 'grid min-w-0 gap-sistema-3'
                : 'grid min-w-0 gap-sistema-3 @3xl:col-span-2'
            }
          >
            <AreaTexto
              linhas={3}
              id={`${idForm}-descricao`}
              name="descricao"
              rotulo="Descrição"
              placeholder="Confirmar o horário da próxima consulta"
              required
              maxLength={4000}
              readOnly={recuperacaoAtiva}
              defaultValue={rotuloExibicao(valoresIniciais.descricao)}
              onInput={onDirty}
            />
            <div className="grid min-w-0 gap-sistema-3 @md:grid-cols-2">
              <CampoData
                id={`${idForm}-prazo`}
                name="prazo"
                rotulo="Prazo"
                placeholder="ex.: dd/mm/aaaa"
                required
                readOnly={recuperacaoAtiva}
                defaultValue={valoresIniciais.prazo}
                onInput={onDirty}
              />
              <SelecaoAprimorada
                id={`${idForm}-prioridade`}
                name="prioridade"
                rotulo="Prioridade"
                disabled={travado || recuperacaoAtiva}
                defaultValue={valoresIniciais.prioridade}
                onChange={onDirty}
              >
                {Object.entries(PRIORIDADES).map(([valor, texto]) => (
                  <option key={valor} value={valor}>
                    {texto}
                  </option>
                ))}
              </SelecaoAprimorada>
            </div>
          </div>
        </div>
        {objetivos && (objetivos.length || metaAtual) ? (
          <SelecaoAprimorada
            id={`${idForm}-objetivo`}
            name="objetivo_id"
            rotulo="Objetivo do plano"
            defaultValue={metaAtual ?? ''}
            disabled={travado || recuperacaoAtiva}
            onChange={onDirty}
          >
            <option value="">Sem vínculo com objetivo</option>
            {metaAtual && !objetivos.some((o) => o.id === metaAtual) ? (
              <option value={metaAtual}>Manter vínculo atual</option>
            ) : null}
            {objetivos.map(({ id, descricao }) => (
              <option key={id} value={id}>
                {rotuloExibicao(descricao)}
              </option>
            ))}
          </SelecaoAprimorada>
        ) : metaAtual ? (
          <p className="m-0 text-meta">O vínculo com o objetivo será mantido.</p>
        ) : null}
        {mostrarEstado ? (
          <>
            <SelecaoAprimorada
              id={`${idForm}-estado`}
              name="estado"
              rotulo="Estado"
              disabled={travado || recuperacaoAtiva}
              defaultValue={valoresIniciais.estado}
              onChange={onDirty}
            >
              {Object.entries(ESTADOS).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </SelecaoAprimorada>
            <AreaTexto
              id={`${idForm}-acao-realizada`}
              name="acaoRealizada"
              rotulo="Ação realizada"
              linhas={2}
              placeholder="Confirmei a consulta para quinta às 14h"
              maxLength={4000}
              readOnly={recuperacaoAtiva}
              defaultValue={valoresIniciais.acaoRealizada ?? ''}
              onInput={onDirty}
            />
          </>
        ) : null}
        <AreaTexto
          id={`${idForm}-justificativa`}
          name="justificativa"
          rotulo="Justificativa e anotações"
          linhas={2}
          placeholder="A consulta precisou ser remarcada"
          maxLength={4000}
          readOnly={recuperacaoAtiva}
          defaultValue={valoresIniciais.justificativa ?? ''}
          onInput={onDirty}
        />
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Botao
          peso="principal"
          tipo="submit"
          disabled={travado || recuperacaoAtiva}
          aria-busy={meuEnvio || undefined}
        >
          {rotuloSalvar}
          {meuEnvio ? <Indicador /> : null}
        </Botao>
        {mostrarRecuperarAqui ? (
          <Botao peso="secundario" aoAtivar={onConsultarNovamente}>
            Consultar tarefas novamente
          </Botao>
        ) : null}
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as provas e os leitores de tela procuram. */}
      <p
        role="status"
        className="m-0 max-w-[68ch] text-(length:--texto-1) text-texto-suave empty:hidden"
      >
        {status}
      </p>
    </Formulario>
  );
}

/** Texto do que a conferência reconheceu, para a pessoa saber o que aconteceu com envios
 *  anteriores. Depois de um salvamento desta tela, o próprio salvamento confirmado vira
 *  "Tarefa salva." em vez do aviso genérico. */
function textoReconhecidos(
  reconhecidos: readonly { resultado: 'confirmada' | 'cancelada' }[],
  depoisDeSalvar: boolean,
): string {
  if (!reconhecidos.length) return '';
  if (depoisDeSalvar && reconhecidos.length === 1 && reconhecidos[0]?.resultado === 'confirmada')
    return 'Tarefa salva.';
  const naoSalvas = reconhecidos.filter((r) => r.resultado === 'cancelada').length;
  if (!naoSalvas) return 'A alteração enviada antes foi salva e já aparece na lista.';
  return naoSalvas === reconhecidos.length && naoSalvas === 1
    ? 'A alteração enviada antes não foi salva. Confira a tarefa na lista antes de repetir.'
    : 'Alguma alteração enviada antes não foi salva. Confira a lista antes de repetir.';
}

/** A barreira de conferência (`ciclo-tarefa-cuidado.ts`). Caderno v2 (CM-05, PRO-06, JOR-02):
 *  a conferência roda sozinha ao abrir e depois de cada salvamento, com as mesmas chamadas do
 *  protocolo, e informa o que reconheceu sem pedir clique. O botão só aparece quando a
 *  conferência não conclui: outro envio em curso (talvez noutra aba) ou falha de rede. */
function BarreiraTarefas({
  ciclo,
  descartarAcesso,
  aoLiberar,
  depoisDeSalvar,
}: {
  ciclo: ReturnType<typeof criarCicloTarefaCuidado>;
  descartarAcesso: (erro: unknown) => boolean;
  aoLiberar: (aviso: string) => void;
  depoisDeSalvar: boolean;
}) {
  const [aviso, definirAviso] = useState('Conferindo tarefas…');
  const [ocupado, definirOcupado] = useState(true);
  const emCurso = useRef(false);

  const conferir = useCallback(
    (encerrarAberta = false) => {
      if (emCurso.current) return;
      emCurso.current = true;
      void conferirBarreiraTarefas(ciclo, { encerrarAberta }).then(
        ({ liberada, reconhecidos }) => {
          emCurso.current = false;
          if (liberada) {
            aoLiberar(textoReconhecidos(reconhecidos, depoisDeSalvar));
            return;
          }
          flushSync(() => {
            definirAviso(
              'Há um envio de tarefa em andamento, talvez em outra aba. Aguarde e confira de novo; conferir agora encerra esse envio, que não será salvo.',
            );
            definirOcupado(false);
          });
        },
        (erro: unknown) => {
          emCurso.current = false;
          if (descartarAcesso(erro)) return;
          flushSync(() => {
            definirAviso('Não foi possível conferir agora. Tente novamente.');
            definirOcupado(false);
          });
        },
      );
    },
    [ciclo, aoLiberar, descartarAcesso, depoisDeSalvar],
  );

  useEffect(() => {
    conferir();
  }, [conferir]);

  return (
    <div className="grid min-w-0 gap-3 rounded-cartao border border-borda p-4">
      {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
      <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
        {aviso}
      </p>
      {ocupado ? null : (
        <div>
          <Botao
            peso="secundario"
            aoAtivar={() => {
              flushSync(() => {
                definirOcupado(true);
                definirAviso('Conferindo tarefas…');
              });
              conferir(true);
            }}
          >
            Conferir de novo
          </Botao>
        </div>
      )}
    </div>
  );
}

type Fase =
  | { fase: 'carregando' }
  | { fase: 'pronta'; registros: readonly RegistroTarefa[] }
  | { fase: 'erro'; erro: unknown };

/** Consulta vinculada ao paciente; o servidor determina o acesso. */
export type TarefaSugerida = {
  objetivoId?: string;
  descricao: string;
  titulo?: string;
  tarefaId: string;
  confirmada: () => void;
  cancelar: () => void;
};

export function TelaTarefasCuidado({
  pacienteId,
  servico,
  acessoPerdido,
  alteracaoPendente,
  sugestao,
  tarefaInicialId,
}: {
  pacienteId: string;
  servico: ServicoTarefasCuidado;
  acessoPerdido: (erro: unknown) => void;
  alteracaoPendente: (pendente: boolean) => void;
  sugestao?: TarefaSugerida;
  tarefaInicialId?: string;
}) {
  const [descartada, definirDescartada] = useState(false);
  const [fase, definirFase] = useState<Fase>({ fase: 'carregando' });
  const [tentativa, definirTentativa] = useState(0);
  const [bloqueada, definirBloqueada] = useState(() => !!servico.ciclo);
  const [depoisDeSalvar, definirDepoisDeSalvar] = useState(false);
  const [avisoConferencia, definirAvisoConferencia] = useState('');
  const [enviando, definirEnviando] = useState<string | null>(null);
  const [recuperacaoFormId, definirRecuperacaoFormId] = useState<string | null>(null);
  const [statusPorForm, definirStatusPorForm] = useState<Record<string, string>>({});
  const [filtroEstado, definirFiltroEstado] = useState('');
  const [objetivos, definirObjetivos] = useState<MetaPlano[]>();
  const [falhaObjetivos, avisarFalhaObjetivos] = useState(false);
  const [filtroResponsavel, filtrarResponsavel] = useState('');
  const [filtroPrazo, filtrarPrazo] = useState('');
  const [filtroPrioridade, definirFiltroPrioridade] = useState('');
  const [responsaveis, definirResponsaveis] = useState<ResponsaveisTarefas | null>(null);
  const [avisoAtribuicao, definirAvisoAtribuicao] = useState('');
  const [responsaveisFalharam, definirResponsaveisFalharam] = useState(false);

  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;
  const avisarPerda = useRef(acessoPerdido);
  avisarPerda.current = acessoPerdido;
  const avisarPendente = useRef(alteracaoPendente);
  avisarPendente.current = alteracaoPendente;
  const formulariosAlteradosRef = useRef(new Set<string>());
  const tarefaDoModelo = useRef<string | null>(null);

  const destinoInicial = useRef<HTMLElement>(null);
  const destinoAtendido = useRef(false);

  useEffect(() => {
    if (
      !tarefaInicialId ||
      sugestao ||
      descartada ||
      fase.fase !== 'pronta' ||
      destinoAtendido.current
    )
      return;
    const artigo = destinoInicial.current;
    if (!artigo) return;
    // A conferência pode remontar a lista. Até lá só o cartão de leitura está disponível.
    const editor = artigo.querySelector('details[data-edicao-tarefa]');
    if (editor) editor.setAttribute('open', '');
    const foco = editor?.querySelector<HTMLElement>('[name="estado"]:not(:disabled)') ?? artigo;
    foco.focus();
    foco.scrollIntoView?.({ block: 'center' });
    destinoAtendido.current = !bloqueada;
  }, [tarefaInicialId, sugestao, descartada, fase, bloqueada]);

  const definirStatusDoForm = useCallback((idForm: string, texto: string) => {
    definirStatusPorForm((atual) => ({ ...atual, [idForm]: texto }));
  }, []);

  /** Revalidação de acesso: a raiz é esvaziada ANTES de avisar. */
  const descartarAcesso = useCallback((erro: unknown): boolean => {
    if (!exigeNovoAcesso(erro)) return false;
    flushSync(() => definirDescartada(true));
    avisarPerda.current(erro);
    return true;
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tentativa` não é lida no corpo de propósito — é o GATILHO de recarga que o "Tentar novamente" e as gravações bem-sucedidas incrementam.
  useEffect(() => {
    let valida = true;
    // SEM `flushSync` aqui: na MONTAGEM este efeito roda dentro do `flushSync` da
    // própria `ilha()`, e um `flushSync` aninhado derruba o React ("React cannot flush
    // when React is already rendering"). O estado inicial já nasce `carregando`
    // (`useState` acima), então a atualização síncrona nem é necessária; só as
    // continuações assíncronas abaixo precisam de `flushSync`.
    definirFase({ fase: 'carregando' });
    // O responsável por conta é complementar: se a leitura falhar, as tarefas seguem com o texto.
    // A leitura anterior não vale para outro caso nem para a nova tentativa.
    definirResponsaveis(null);
    definirResponsaveisFalharam(false);
    const controle = new AbortController();
    definirObjetivos(undefined);
    avisarFalhaObjetivos(false);
    if (!bloqueada && (!sugestao || sugestao.objetivoId)) {
      servicoAtual.current.consultarObjetivos?.(pacienteId, controle.signal).then(
        (metas) => {
          if (valida) definirObjetivos(metas);
        },
        (erro: unknown) => {
          if (valida && !descartarAcesso(erro)) avisarFalhaObjetivos(true);
        },
      );
    }
    const porta = servicoAtual.current.responsaveis;
    if (porta && (!sugestao || sugestao.titulo))
      porta.consultar(pacienteId).then(
        (dados) => {
          if (valida) flushSync(() => definirResponsaveis(dados));
        },
        (erro: unknown) => {
          if (valida && !descartarAcesso(erro)) flushSync(() => definirResponsaveisFalharam(true));
        },
      );
    servicoAtual.current.consultarTarefas(pacienteId).then(
      (registros) => {
        if (!valida) return;
        if (
          sugestao &&
          tarefaDoModelo.current &&
          registros.some((registro) => registro.tarefa_id === tarefaDoModelo.current)
        ) {
          avisarPendente.current(false);
          sugestao.confirmada();
          return;
        }
        flushSync(() => definirFase({ fase: 'pronta', registros }));
      },
      (erro: unknown) => {
        if (!valida || descartarAcesso(erro)) return;
        flushSync(() => definirFase({ fase: 'erro', erro }));
      },
    );
    return () => {
      valida = false;
      controle.abort();
    };
  }, [pacienteId, tentativa, descartarAcesso, sugestao, bloqueada]);

  const atribuir = useCallback(
    async (tarefaId: string, responsavelId: string, versao: number): Promise<string | null> => {
      const porta = servicoAtual.current.responsaveis;
      if (!porta) return 'Atribuição indisponível.';
      try {
        const dados = await porta.atribuir(pacienteId, {
          tarefa_id: tarefaId,
          versao,
          responsavel_usuario_id: responsavelId,
        });
        flushSync(() => definirResponsaveis(dados));
        return null;
      } catch (erro) {
        if (descartarAcesso(erro)) return null;
        if (erro instanceof FalhaApi && erro.codigo === 'conflito_versao') {
          const dados = await porta.consultar(pacienteId).catch(() => null);
          if (dados) flushSync(() => definirResponsaveis(dados));
          return 'O responsável foi alterado por outra pessoa. Confira e tente de novo.';
        }
        return mensagemFalha(erro);
      }
    },
    [pacienteId, descartarAcesso],
  );

  const marcarAlterado = useCallback((idForm: string) => {
    formulariosAlteradosRef.current.add(idForm);
    avisarPendente.current(true);
  }, []);

  const permitirAtualizacao = useCallback(async (idAtual: string): Promise<boolean> => {
    const outraAlterada = [...formulariosAlteradosRef.current].some((outro) => outro !== idAtual);
    if (!outraAlterada) return true;
    return confirmarDescarte('as alterações não salvas em outra tarefa');
  }, []);

  const aoLiberarBarreira = useCallback((aviso: string) => {
    flushSync(() => {
      definirBloqueada(false);
      definirDepoisDeSalvar(false);
      definirAvisoConferencia(aviso);
      definirTentativa((valor) => valor + 1);
    });
  }, []);

  const consultarNovamente = useCallback(() => {
    void (async () => {
      if (
        !(await confirmar({
          titulo: 'Consultar de novo e descartar o que não foi salvo nesta tela?',
          detalhe:
            'A consulta substitui o que está na tela pelos dados do serviço. Copie o que precisar antes de seguir.',
          acao: 'Consultar de novo',
          cancelar: 'Continuar nesta tela',
        }))
      )
        return;
      formulariosAlteradosRef.current.clear();
      avisarPendente.current(false);
      flushSync(() => {
        definirRecuperacaoFormId(null);
        definirBloqueada(!!servicoAtual.current.ciclo);
        definirTentativa((valor) => valor + 1);
      });
    })();
  }, []);

  const salvar = useCallback(
    async (
      idForm: string,
      tarefa: TarefaCuidado,
      chamar: () => Promise<void>,
      mensagemEmCurso: string,
      modo: 'criar' | 'editar',
      atribuicaoInicial?: AtribuirTarefa,
    ) => {
      if (!(await permitirAtualizacao(idForm))) return;
      flushSync(() => {
        definirEnviando(idForm);
        definirAvisoConferencia('');
        avisarPendente.current(true);
        definirStatusDoForm(idForm, mensagemEmCurso);
      });
      const portaContas = servicoAtual.current.responsaveis;
      try {
        await chamar();
        // A criação já foi confirmada. Uma falha da atribuição não pode repetir esse envio.
        let avisoConta = '';
        if (atribuicaoInicial && portaContas) {
          try {
            await portaContas.atribuir(pacienteId, atribuicaoInicial);
          } catch (erro) {
            if (descartarAcesso(erro)) return;
            avisoConta =
              'Tarefa criada. Não foi possível confirmar o responsável. Confira a atribuição em Tarefas.';
          }
        }
        if (!avisoConta && modo === 'criar' && portaContas && !atribuicaoInicial && !sugestao) {
          avisoConta =
            'Tarefa criada sem responsável. Escolha uma conta no cartão da tarefa para incluí-la em Minhas tarefas.';
        }
        definirAvisoAtribuicao(avisoConta);
        formulariosAlteradosRef.current.clear();
        avisarPendente.current(false);
        if (sugestao) {
          if (avisoConta) return;
          sugestao.confirmada();
          return;
        }
        flushSync(() => {
          definirEnviando(null);
          // Com `ciclo`, a conferência roda sozinha e diz "Tarefa salva." ao liberar.
          definirDepoisDeSalvar(true);
          definirBloqueada(!!servicoAtual.current.ciclo);
          definirTentativa((valor) => valor + 1);
        });
      } catch (erro) {
        if (descartarAcesso(erro)) return;
        const cicloOuConflito =
          !!servicoAtual.current.ciclo ||
          resultadoIncerto(erro) ||
          (erro instanceof FalhaApi &&
            ['conflito_versao', 'conflito_idempotencia'].includes(erro.codigo));
        if (cicloOuConflito) {
          const mensagem =
            modo === 'criar'
              ? 'Não foi possível confirmar a criação. Copie os dados e consulte as tarefas antes de tentar novamente.'
              : resultadoIncerto(erro)
                ? 'Não foi possível confirmar a atualização. Copie os dados e consulte a tarefa antes de tentar novamente.'
                : 'A tarefa foi alterada. Copie os dados e consulte a versão atual antes de tentar novamente.';
          flushSync(() => {
            definirEnviando(null);
            definirRecuperacaoFormId(idForm);
            definirStatusDoForm(idForm, mensagem);
          });
          return;
        }
        flushSync(() => {
          definirEnviando(null);
          definirStatusDoForm(idForm, mensagemFalha(erro));
        });
      }
    },
    [permitirAtualizacao, descartarAcesso, definirStatusDoForm, sugestao, pacienteId],
  );

  const cabecalho = sugestao ? (
    <div className="flex flex-wrap items-center justify-between gap-sistema-2">
      <h4 className="m-0 text-item">{sugestao.titulo ?? 'Tarefa do modelo'}</h4>
      <Botao
        peso="discreto"
        disabled={
          enviando !== null ||
          recuperacaoFormId !== null ||
          (!!tarefaDoModelo.current && (bloqueada || fase.fase !== 'pronta'))
        }
        aoAtivar={() => {
          void (async () => {
            if (
              formulariosAlteradosRef.current.size &&
              !(await confirmarDescarte('as alterações não salvas desta tarefa'))
            )
              return;
            avisarPendente.current(false);
            sugestao.cancelar();
          })();
        }}
      >
        Fechar tarefa
      </Botao>
    </div>
  ) : (
    <h2 className="m-0 wrap-anywhere text-secao">Tarefas da equipe</h2>
  );

  if (descartada) return null;

  if (sugestao && avisoAtribuicao)
    return (
      <div className={classeCartao}>
        <p role="alert" className="mt-0 text-corpo">
          {avisoAtribuicao}
        </p>
        <Botao peso="principal" aoAtivar={sugestao.confirmada}>
          Voltar ao plano
        </Botao>
      </div>
    );

  if (fase.fase === 'carregando')
    return (
      <div className="grid min-w-0 gap-4">
        {sugestao ? cabecalho : null}
        <Esqueleto ocupado />
        {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as provas procuram. */}
        <p role="status" className="sr-only">
          Carregando tarefas…
        </p>
      </div>
    );

  if (fase.fase === 'erro')
    return (
      <div className="grid min-w-0 justify-items-start gap-4">
        {sugestao ? cabecalho : null}
        {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
        <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
          {mensagemFalha(fase.erro)}
        </p>
        <Botao peso="secundario" aoAtivar={() => definirTentativa((valor) => valor + 1)}>
          Tentar novamente
        </Botao>
      </div>
    );

  const { registros } = fase;
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(
    new Date(),
  );
  const nomes = [
    ...new Set(registros.map((registro) => rotuloResponsavel(registro, responsaveis))),
  ].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const metas = new Map(objetivos?.map((item) => [item.id, rotuloExibicao(item.descricao)]));
  const corresponde = (registro: RegistroTarefa) =>
    (!filtroResponsavel || rotuloResponsavel(registro, responsaveis) === filtroResponsavel) &&
    (!filtroPrazo ||
      (filtroPrazo === 'hoje' && registro.tarefa.prazo === hoje) ||
      (filtroPrazo === 'futuro' && registro.tarefa.prazo > hoje) ||
      (filtroPrazo === 'atrasada' &&
        registro.tarefa.prazo < hoje &&
        ['pendente', 'em_andamento'].includes(registro.tarefa.estado))) &&
    (!filtroEstado || registro.tarefa.estado === filtroEstado) &&
    (!filtroPrioridade || registro.tarefa.prioridade === filtroPrioridade);
  const visiveis = registros.filter(corresponde).length;
  const ciclo = servico.ciclo;

  return (
    <section className="grid min-w-0 gap-5">
      {cabecalho}

      {!servico.criarTarefa && !servico.atualizarTarefa ? (
        <p className="m-0 text-(length:--texto-1) text-texto-suave">
          {responsaveis?.pode_atribuir
            ? 'Você consulta as tarefas e escolhe o responsável. Criar e editar fica com a equipe do caso.'
            : 'Consulta disponível. Criação e edição ainda indisponíveis.'}
        </p>
      ) : null}

      {falhaObjetivos ? (
        <p className="m-0 text-meta text-sistema-texto-secundario">
          Não foi possível consultar os objetivos. Os vínculos atuais serão preservados.
        </p>
      ) : null}
      {responsaveisFalharam ? (
        <p className="m-0 text-(length:--texto-1) text-texto-suave">
          Não foi possível carregar os responsáveis por conta agora. Tente novamente para ver ou
          atribuir.
        </p>
      ) : null}

      {ciclo && bloqueada ? (
        <BarreiraTarefas
          ciclo={ciclo}
          descartarAcesso={descartarAcesso}
          aoLiberar={aoLiberarBarreira}
          depoisDeSalvar={depoisDeSalvar && !avisoAtribuicao}
        />
      ) : avisoConferencia && !avisoAtribuicao ? (
        // biome-ignore lint/a11y/useSemanticElements: idem.
        <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
          {avisoConferencia}
        </p>
      ) : null}

      {avisoAtribuicao ? (
        <p
          role="alert"
          className="m-0 rounded-superficie bg-sistema-fundo-aviso p-sistema-3 text-sistema-aviso"
        >
          {avisoAtribuicao}
        </p>
      ) : null}
      {servico.criarTarefa && !bloqueada ? (
        <details
          className="min-w-0"
          open={Boolean(sugestao || !registros.length || recuperacaoFormId === 'criar')}
        >
          <summary className="w-fit cursor-pointer rounded-cartao border border-sistema-divisor bg-sistema-superficie px-sistema-3 py-sistema-2 text-controle text-sistema-acao">
            {sugestao ? 'Dados da tarefa' : 'Nova tarefa'}
          </summary>
          <div className={`mt-sistema-2 ${classeCartao}`}>
            <FormularioTarefa
              idForm="criar"
              objetivos={objetivos}
              titulo="Nova tarefa · Pendente"
              rotuloSalvar="Criar tarefa"
              mostrarEstado={false}
              validarNativo
              valoresIniciais={{
                descricao: sugestao?.descricao ?? '',
                objetivoId: sugestao?.objetivoId,
                prazo: '',
                prioridade: 'baixa',
              }}
              travado={enviando !== null}
              meuEnvio={enviando === 'criar'}
              recuperacaoAtiva={recuperacaoFormId !== null}
              mostrarRecuperarAqui={recuperacaoFormId === 'criar'}
              status={statusPorForm.criar ?? ''}
              onDirty={() => marcarAlterado('criar')}
              aoMudarStatus={(texto) => definirStatusDoForm('criar', texto)}
              contas={responsaveis?.pode_atribuir ? responsaveis.contas : undefined}
              onValidado={(tarefa, contaId) => {
                const criar = servicoAtual.current.criarTarefa;
                if (!criar) return;
                const tarefaId = sugestao?.tarefaId ?? crypto.randomUUID();
                if (sugestao) tarefaDoModelo.current = tarefaId;
                const chave = crypto.randomUUID();
                void salvar(
                  'criar',
                  tarefa,
                  () => criar(pacienteId, tarefaId, chave, tarefa),
                  'Criando tarefa…',
                  'criar',
                  contaId
                    ? { tarefa_id: tarefaId, versao: 0, responsavel_usuario_id: contaId }
                    : undefined,
                );
              }}
              onConsultarNovamente={consultarNovamente}
            />
          </div>
        </details>
      ) : null}

      {sugestao && !recuperacaoFormId ? null : !registros.length ? (
        <EstadoVazio titulo="Nenhuma tarefa neste caso." />
      ) : (
        <>
          <div className="@container grid min-w-0 gap-sistema-3">
            <h3 className="m-0 mr-auto text-item">
              Acompanhamento ({visiveis} de {registros.length})
            </h3>
            <div className="grid min-w-0 gap-sistema-3 @sm:grid-cols-2 @4xl:grid-cols-4">
              <SelecaoAprimorada
                id="tarefas-filtro-responsavel"
                rotulo="Filtrar por responsável"
                value={filtroResponsavel}
                disabled={enviando !== null}
                onChange={(evento) => filtrarResponsavel(evento.currentTarget.value)}
              >
                <option value="">Todos</option>
                {nomes.map((nome) => (
                  <option key={nome} value={nome}>
                    {nome}
                  </option>
                ))}
              </SelecaoAprimorada>
              <SelecaoAprimorada
                id="tarefas-filtro-prazo"
                rotulo="Filtrar por prazo"
                value={filtroPrazo}
                disabled={enviando !== null}
                onChange={(evento) => filtrarPrazo(evento.currentTarget.value)}
              >
                <option value="">Todos</option>
                <option value="atrasada">Em atraso</option>
                <option value="hoje">Vence hoje</option>
                <option value="futuro">Após hoje</option>
              </SelecaoAprimorada>
              <SelecaoAprimorada
                id="tarefas-filtro-estado"
                rotulo="Filtrar por estado"
                value={filtroEstado}
                disabled={enviando !== null}
                onChange={(evento) => definirFiltroEstado(evento.currentTarget.value)}
              >
                <option value="">Todos</option>
                {Object.entries(ESTADOS).map(([valor, texto]) => (
                  <option key={valor} value={valor}>
                    {texto}
                  </option>
                ))}
              </SelecaoAprimorada>
              <SelecaoAprimorada
                id="tarefas-filtro-prioridade"
                rotulo="Filtrar por prioridade"
                value={filtroPrioridade}
                disabled={enviando !== null}
                onChange={(evento) => definirFiltroPrioridade(evento.currentTarget.value)}
              >
                <option value="">Todos</option>
                {Object.entries(PRIORIDADES).map(([valor, texto]) => (
                  <option key={valor} value={valor}>
                    {texto}
                  </option>
                ))}
              </SelecaoAprimorada>
            </div>
          </div>
          {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
          <p
            role="status"
            hidden={visiveis > 0}
            className="m-0 text-(length:--texto-1) text-texto-suave"
          >
            Nenhuma tarefa corresponde aos filtros selecionados.
          </p>
          <div className="grid min-w-0 gap-4">
            {registros.map((registro) => (
              <article
                key={registro.tarefa_id}
                ref={registro.tarefa_id === tarefaInicialId ? destinoInicial : undefined}
                tabIndex={registro.tarefa_id === tarefaInicialId ? -1 : undefined}
                hidden={!corresponde(registro)}
                className={`grid gap-sistema-2 wrap-anywhere ${classeCartao}`}
              >
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-sistema-2">
                  <h3 className="m-0 whitespace-pre-line wrap-anywhere text-item">
                    {rotuloExibicao(registro.tarefa.descricao)}
                  </h3>
                  <MarcaEstado
                    tom={
                      registro.tarefa.estado === 'pendente'
                        ? 'aguardando'
                        : registro.tarefa.estado === 'em_andamento'
                          ? 'padrao'
                          : 'contorno'
                    }
                  >
                    {`Estado: ${ESTADOS[registro.tarefa.estado]}`}
                  </MarcaEstado>
                </div>
                <div className="flex min-w-0 flex-wrap gap-x-sistema-4 gap-y-sistema-1 text-controle">
                  <p className="m-0">{`Responsável: ${rotuloResponsavel(registro, responsaveis)}`}</p>
                  <p className="m-0">{`Prazo: ${prazoCivil(registro.tarefa.prazo)}`}</p>
                  <p className="m-0">{`Prioridade: ${PRIORIDADES[registro.tarefa.prioridade]}`}</p>
                </div>
                {registro.tarefa.objetivo_id ? (
                  <p className="m-0 rounded-cartao bg-sistema-hoje p-sistema-3 text-corpo wrap-anywhere">
                    <strong>Objetivo do plano · </strong>
                    {metas.get(registro.tarefa.objetivo_id) ??
                      (objetivos || falhaObjetivos || !servico.consultarObjetivos
                        ? 'Vínculo mantido'
                        : 'Consultando objetivo…')}
                  </p>
                ) : null}
                <p className="m-0 text-meta text-sistema-texto-secundario">
                  Atualização de{' '}
                  <time dateTime={registro.data}>
                    {new Date(registro.data).toLocaleString('pt-BR', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </time>{' '}
                  · Versão {registro.versao}
                </p>
                {registro.tarefa.acaoRealizada ? (
                  <p className="m-0 whitespace-pre-wrap text-corpo">
                    <strong>Ação realizada</strong>
                    <br />
                    {rotuloExibicao(registro.tarefa.acaoRealizada)}
                  </p>
                ) : null}
                {registro.tarefa.justificativa ? (
                  <p className="m-0 whitespace-pre-wrap text-corpo">
                    <strong>Justificativa e anotações</strong>
                    <br />
                    {rotuloExibicao(registro.tarefa.justificativa)}
                  </p>
                ) : null}
                {!sugestao && servico.consultarHistorico && registro.versao > 1 ? (
                  <HistoricoNotas
                    key={`${pacienteId}:${registro.tarefa_id}:${registro.versao}`}
                    registro={registro}
                    pacienteId={pacienteId}
                    consultar={servico.consultarHistorico}
                    acessoPerdido={descartarAcesso}
                  />
                ) : null}
                {!sugestao && responsaveis?.pode_atribuir ? (
                  <AtribuirResponsavel
                    key={
                      responsaveis.atribuicoes.find((item) => item.tarefa_id === registro.tarefa_id)
                        ?.versao ?? 0
                    }
                    registro={registro}
                    responsaveis={responsaveis}
                    travado={enviando !== null || recuperacaoFormId !== null}
                    aoAtribuir={(responsavel, versao) =>
                      atribuir(registro.tarefa_id, responsavel, versao)
                    }
                  />
                ) : null}
                {!sugestao && servico.atualizarTarefa && !bloqueada ? (
                  <details
                    data-edicao-tarefa
                    className="min-w-0 border-t border-sistema-divisor pt-sistema-2"
                  >
                    <summary className="w-fit cursor-pointer py-sistema-2 text-controle text-sistema-acao">
                      Editar tarefa e anotar andamento
                    </summary>
                    <FormularioTarefa
                      idForm={registro.tarefa_id}
                      objetivos={objetivos}
                      titulo={`Editar tarefa: ${rotuloExibicao(registro.tarefa.descricao)}`}
                      rotuloSalvar="Salvar tarefa"
                      mostrarEstado
                      validarNativo={false}
                      valoresIniciais={{
                        descricao: registro.tarefa.descricao,
                        objetivoId: registro.tarefa.objetivo_id,
                        ...(registro.tarefa.responsavel
                          ? { responsavel: registro.tarefa.responsavel }
                          : {}),
                        prazo: registro.tarefa.prazo,
                        prioridade: registro.tarefa.prioridade,
                        estado: registro.tarefa.estado,
                        acaoRealizada: registro.tarefa.acaoRealizada ?? '',
                        justificativa: registro.tarefa.justificativa ?? '',
                      }}
                      travado={enviando !== null}
                      meuEnvio={enviando === registro.tarefa_id}
                      recuperacaoAtiva={recuperacaoFormId !== null}
                      mostrarRecuperarAqui={recuperacaoFormId === registro.tarefa_id}
                      status={statusPorForm[registro.tarefa_id] ?? ''}
                      onDirty={() => marcarAlterado(registro.tarefa_id)}
                      aoMudarStatus={(texto) => definirStatusDoForm(registro.tarefa_id, texto)}
                      onValidado={(tarefa) => {
                        const atualizar = servicoAtual.current.atualizarTarefa;
                        if (!atualizar) return;
                        void salvar(
                          registro.tarefa_id,
                          tarefa,
                          () =>
                            atualizar(
                              pacienteId,
                              registro.tarefa_id,
                              registro.versao,
                              crypto.randomUUID(),
                              tarefa,
                            ),
                          'Salvando atualização…',
                          'editar',
                        );
                      }}
                      onConsultarNovamente={consultarNovamente}
                    />
                  </details>
                ) : null}
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
