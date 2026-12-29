import { PublicacaoPlano } from './publicacao-plano.js';
import { MarcosFamilia, estadoParaFamilia } from './marcos-familia.js';
import { JornadaPlano, type PassoPlano } from './jornada-plano.js';
import { RelatorioPlanoFamilia } from './relatorio-plano-familia.js';
import { TarefaDoObjetivo } from './tarefa-do-objetivo.js';
import {
  PanoramaPlano,
  campoInformado,
  indicadorDoPlano,
  unidadeDoPlano,
  valorDoPlano,
} from './panorama-plano.js';
import {
  areasPorPlano,
  campoDePlano,
  nomePlano,
  planoAmbiguo,
  planoDaArea,
  planoIndividual,
  PlanosIndividuais,
  type VisaoPlano,
} from './planos-individuais.js';
import { definirValorNativo } from './componentes/ui/valor-nativo.js';
import './roteiro-plano.css';
import { rotuloExibicao } from './rotulo-exibicao.js';
/* Plano de cuidado no painel React da ficha, com objetivos, campos extras (ESP-06),
 * aprovação, histórico e registro temporário do painel da equipe para revalidação.
 *
 * O que NÃO mudou, de propósito (VIS-018):
 *
 * - A data de revisão é civil. A leitura mostra dia/mês/ano e a gravação usa o valor ISO
 *   do formulário, sem conversão de fuso horário.
 * - Só a CRIAÇÃO de objetivo passa pela barreira (`ciclo-plano.ts`); revisão nunca passa.
 *   Resultado pendente de OUTRO paciente nunca é reconhecido aqui — o botão de conferência
 *   fica oculto e a tela não repete o `paciente_id` recebido (linha "outro paciente" sem o
 *   valor), para não tratar um aviso de outro caso como prova de identidade.
 * - Existem DOIS caminhos de "descartar rascunho", com efeitos DIFERENTES e de propósito:
 *   o botão imediato de uma criação incerta ("Descartar rascunho e confirmar criação")
 *   só limpa o aviso de alteração pendente e reconsulta — a trava de escrita permanece,
 *   porque o resultado daquele envio específico pode ainda se confirmar sozinho; o botão
 *   de "Consultar versão atual" → "Descartar rascunho e abrir plano atual" reconsulta E
 *   libera a trava E zera a paginação, porque ali a pessoa já conferiu o plano vigente.
 * - Resultado incerto mantém Salvar e Cancelar travados (só os campos reabrem, para
 *   copiar); conflito de versão também trava os dois; falha comum reabre os dois para
 *   nova tentativa — a mesma assimetria da versão imperativa.
 * - Campo extra desativado ou removido do catálogo nunca vira campo editável: continua
 *   como texto fixo, a revisão fica bloqueada até a regularização no catálogo, e o valor
 *   não se perde. Mudança de tipo no catálogo que tornaria o valor antigo inválido mantém
 *   o campo como texto, em vez de truncar o valor (`type=number`/`date` descartaria
 *   silenciosamente um valor incompatível).
 * - Reprovação de aprovação por falta de permissão NUNCA bloqueia revisão — são
 *   autorizações independentes; a tela reconsulta para distinguir "não é aprovador" de
 *   "perdeu acesso ao caso".
 * - Família só lê: sem catálogo, sem revisão, sem aprovação, sem histórico, mas com os
 *   mesmos campos extras do objetivo público que o servidor já filtrou.
 *
 */
import type { ReactElement } from 'react';
import type { ObjetivoSugerido } from '../packages/contracts/src/modelos-plano.js';
import { AplicarModeloPlano } from './aplicar-modelo-plano.js';
import { RevisaoPlanoAssincrona } from './revisao-plano-assincrona.js';
import { LoaderCircle } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import {
  objetivoSchema,
  validarCamposExtras,
  type AprovadorPlano,
  type CampoExtraCatalogo,
  type Objetivo,
  type RevisaoObjetivo,
  type VisibilidadeObjetivo,
} from '../packages/contracts/src/plano-cuidado.js';
import type { criarCicloPlano } from './ciclo-plano.js';
import type { PrimeiroCompartilhamentoPlano } from '../packages/contracts/src/plano-http.js';
import {
  type ClienteFFCM,
  FalhaApi,
  exigeNovoAcesso,
  mensagemFalha,
  resultadoIncerto,
  semPermissao,
} from './api.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { Campo } from './componentes/ui/campo.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { confirmar, confirmarDescarte } from './confirmacao.js';
import './estilos/tema.css';
import { Formulario, valorDe } from './telas/formulario.js';

export type ObjetivoAtual = {
  registro_id?: string;
  aprovacoes?: { registro_id: string; aprovador_usuario_id: string; aprovado_em: string }[];
  objetivo_id: string;
  versao: number;
  objetivo: Objetivo;
  visibilidade: VisibilidadeObjetivo;
};
export type VersaoHistoricoObjetivo = ObjetivoAtual & {
  ator_usuario_id: string;
  data: string;
  motivo?: string;
};
export type Pagina<T> = { itens: T[]; proximo_cursor: string | null };
export type ServicoPlanoCuidado = {
  consultarCatalogo?(): Promise<CampoExtraCatalogo[]>;
  gravarCampoExtra?(
    entrada: Omit<CampoExtraCatalogo, 'versao'> & { versao_esperada: number },
    chave: string,
  ): Promise<void>;
  consultarAprovadores?(): Promise<AprovadorPlano[]>;
  gravarAprovador?(
    entrada: { usuario_id_aprovador: string; ativo: boolean; versao_esperada: number },
    chave: string,
  ): Promise<void>;
  aprovarObjetivo?(
    registroId: string,
  ): Promise<{ registro_id: string; aprovador_usuario_id: string; aprovado_em: string }>;
  consultarPrimeiroCompartilhamento?(
    pacienteId: string,
    sinal: AbortSignal,
  ): Promise<PrimeiroCompartilhamentoPlano>;
  prepararPrimeiroCompartilhamento?(
    pacienteId: string,
    sinal: AbortSignal,
  ): Promise<PrimeiroCompartilhamentoPlano>;
  compartilharObjetivo?(
    pacienteId: string,
    objetivoId: string,
    versao: number,
    registroAprovadoId: string,
    sinal: AbortSignal,
  ): Promise<void>;
  consultarHistorico(
    pacienteId: string,
    objetivoId: string,
    cursor?: string,
  ): Promise<Pagina<VersaoHistoricoObjetivo>>;
  consultarObjetivos(
    pacienteId: string,
    cursor?: string,
    sinal?: AbortSignal,
  ): Promise<Pagina<ObjetivoAtual>>;
  ciclo: ReturnType<typeof criarCicloPlano>;
  revisarObjetivo(
    pacienteId: string,
    objetivoId: string,
    versaoEsperada: number,
    revisao: RevisaoObjetivo & { visibilidade: VisibilidadeObjetivo },
  ): Promise<void>;
};

const ESTADOS_OBJETIVO = [
  'proposto',
  'em andamento',
  'atingido',
  'pausado',
  'revisar',
  'encerrado',
] as const;

function mostrarDataDeRevisao(iso: string): string {
  const [ano, mes, dia] = iso.split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : iso;
}

const cartaoObjetivo =
  'grid min-w-0 gap-sistema-3 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5';
const camposObjetivo = 'm-0 grid min-w-0 max-w-formulario gap-sistema-2 border-0 p-0';
const classeTituloObjetivo = 'm-0 wrap-anywhere font-sans text-item';

function Indicador() {
  return (
    <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  );
}

function CampoObjetivo({
  tipo = 'text',
  area,
  required = true,
  step,
  ...resto
}: {
  rotulo: string;
  name: string;
  defaultValue?: string;
  placeholder?: string;
  onInput: () => void;
  tipo?: 'text' | 'number';
  area?: boolean;
  required?: boolean;
  step?: 'any';
}) {
  const id = useId();
  return area ? (
    <AreaTexto {...resto} id={id} required={required} linhas={3} classeEnvelope="mb-0" />
  ) : (
    <Campo {...resto} id={id} tipo={tipo} required={required} step={step} classeEnvelope="mb-0" />
  );
}

function SelecaoObjetivo({
  rotulo,
  children,
  ...resto
}: { rotulo: string; children: React.ReactNode } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <SelecaoAprimorada {...resto} id={id} rotulo={rotulo}>
      {children}
    </SelecaoAprimorada>
  );
}

/* --- Campos extras (ESP-06): preparo para desenho e reconstrução no envio. --- */

type CampoExtraRenderizavel = {
  campo: CampoExtraCatalogo;
  valorInicial: string;
  comoTexto: boolean;
  opcaoAntiga?: string;
};

function prepararExtras(
  valoresAnteriores: Record<string, string>,
  catalogo: readonly CampoExtraCatalogo[],
): { bloqueios: { id: string; nome: string; valor: string }[]; ativos: CampoExtraRenderizavel[] } {
  const bloqueios: { id: string; nome: string; valor: string }[] = [];
  for (const [id, valor] of Object.entries(valoresAnteriores)) {
    const campo = catalogo.find((item) => item.campo_id === id);
    if (!campo?.ativo) bloqueios.push({ id, nome: campo?.nome ?? 'Campo indisponível', valor });
  }
  const ativos: CampoExtraRenderizavel[] = catalogo
    .filter((campo) => campo.ativo)
    .map((campo) => {
      const valorAnterior = valoresAnteriores[campo.campo_id];
      const comoTexto =
        campo.tipo !== 'lista' &&
        valorAnterior !== undefined &&
        !validarCamposExtras({ [campo.campo_id]: valorAnterior }, [campo]).ok;
      const opcaoAntiga =
        campo.tipo === 'lista' && valorAnterior && !campo.opcoes?.includes(valorAnterior)
          ? valorAnterior
          : undefined;
      return { campo, valorInicial: valorAnterior ?? '', comoTexto, opcaoAntiga };
    });
  return { bloqueios, ativos };
}

function reconstruirCamposExtras(
  formulario: HTMLFormElement,
  valoresAnteriores: Record<string, string>,
  ativos: readonly CampoExtraRenderizavel[],
): Record<string, string> {
  const resultado = { ...valoresAnteriores };
  for (const { campo } of ativos) {
    const valor = valorDe(formulario, `extra-${campo.campo_id}`);
    if (valor === '') delete resultado[campo.campo_id];
    else resultado[campo.campo_id] = valor;
  }
  return resultado;
}

function ListaAdicional({
  campo,
  valorInicial,
  opcaoAntiga,
  onDirty,
}: Pick<CampoExtraRenderizavel, 'campo' | 'valorInicial' | 'opcaoAntiga'> & {
  onDirty: () => void;
}) {
  return (
    <SelecaoObjetivo
      rotulo={rotuloExibicao(campo.nome)}
      name={`extra-${campo.campo_id}`}
      defaultValue={valorInicial}
      onChange={onDirty}
    >
      <option value="">Não preenchido</option>
      {(campo.opcoes ?? []).map((valor) => (
        <option key={valor} value={valor}>
          {valor}
        </option>
      ))}
      {opcaoAntiga ? (
        <option value={opcaoAntiga}>{`${opcaoAntiga} (opção indisponível)`}</option>
      ) : null}
    </SelecaoObjetivo>
  );
}

function CamposExtras({
  bloqueios,
  ativos,
  onDirty,
}: {
  bloqueios: readonly { id: string; nome: string; valor: string }[];
  ativos: readonly CampoExtraRenderizavel[];
  onDirty: () => void;
}) {
  const id = useId();
  return (
    <fieldset className={camposObjetivo}>
      <legend className="mb-sistema-3 p-0 text-controle">Campos adicionais (opcionais)</legend>
      {ativos.length ? (
        <p className="m-0 text-meta text-sistema-texto-secundario">
          Se houver campos de intervenção e frequência, descreva o que a equipe fará e quantas vezes
          por dia ou por semana.
        </p>
      ) : null}
      {bloqueios.map(({ id, nome, valor }) => (
        <p key={id} className="m-0">{`${nome}: ${valor}`}</p>
      ))}
      {ativos.map(({ campo, valorInicial, comoTexto, opcaoAntiga }) =>
        campo.tipo === 'lista' ? (
          <ListaAdicional
            key={campo.campo_id}
            campo={campo}
            valorInicial={valorInicial}
            opcaoAntiga={opcaoAntiga}
            onDirty={onDirty}
          />
        ) : campo.tipo === 'data' && !comoTexto ? (
          <CampoData
            key={campo.campo_id}
            id={`${id}-${campo.campo_id}`}
            rotulo={rotuloExibicao(campo.nome)}
            name={`extra-${campo.campo_id}`}
            placeholder="ex.: dd/mm/aaaa"
            defaultValue={valorInicial}
            onInput={onDirty}
          />
        ) : (
          <CampoObjetivo
            key={campo.campo_id}
            rotulo={rotuloExibicao(campo.nome)}
            name={`extra-${campo.campo_id}`}
            tipo={!comoTexto && campo.tipo === 'numero' ? 'number' : 'text'}
            step={!comoTexto && campo.tipo === 'numero' ? 'any' : undefined}
            required={false}
            defaultValue={valorInicial}
            onInput={onDirty}
          />
        ),
      )}
      {bloqueios.length ? (
        <p className="m-0 max-w-[68ch] text-(length:--texto-1) text-texto-suave">
          Este objetivo contém campos desativados ou indisponíveis. A revisão está bloqueada para
          preservar os valores. Solicite a regularização do catálogo.
        </p>
      ) : null}
    </fieldset>
  );
}

/* --- O visualizador embutido de "Consultar versão atual". --- */

type ConteudoRecuperacao =
  | { tipo: 'imediato' }
  | {
      tipo: 'consulta';
      carregando: boolean;
      erro?: string;
      itens: ObjetivoAtual[];
      proximoCursor: string | null;
    }
  | null;

function VisualizadorAtual({
  conteudo,
  onProximaPagina,
  onDescartarEAbrirAtual,
}: {
  conteudo: Extract<ConteudoRecuperacao, { tipo: 'consulta' }>;
  onProximaPagina: () => void;
  onDescartarEAbrirAtual: () => void;
}) {
  return (
    <div className="grid min-w-0 gap-3">
      <h4 className="m-0 font-serifada text-(length:--texto-3) font-semibold leading-[1.2]">
        Plano atual
      </h4>
      {conteudo.carregando ? (
        // biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho que as provas e os leitores de tela procuram.
        <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
          Consultando plano de cuidado…
        </p>
      ) : conteudo.erro ? (
        // biome-ignore lint/a11y/useSemanticElements: idem.
        <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
          {conteudo.erro}
        </p>
      ) : (
        <>
          {conteudo.itens.length ? null : <p className="m-0">Nenhum objetivo nesta página.</p>}
          {conteudo.itens.map((registro) => (
            <article key={registro.objetivo_id} className="grid min-w-0 gap-1">
              <h5 className="m-0 font-semibold">{rotuloExibicao(registro.objetivo.descricao)}</h5>
              <p className="m-0">{`Área: ${rotuloExibicao(registro.objetivo.area)}`}</p>
              <p className="m-0">{`Responsável: ${rotuloExibicao(registro.objetivo.responsavel)}`}</p>
              <p className="m-0">{`Situação inicial: ${rotuloExibicao(registro.objetivo.situacaoInicial)}`}</p>
              <p className="m-0">{`Como observar o progresso: ${rotuloExibicao(registro.objetivo.observacaoProgresso)}`}</p>
              <p className="m-0">{`Data de revisão: ${mostrarDataDeRevisao(registro.objetivo.dataRevisao)}`}</p>
              <p className="m-0">{`Estado: ${registro.objetivo.estado}`}</p>
            </article>
          ))}
          {conteudo.proximoCursor ? (
            <Botao className="m-0 justify-self-start" peso="discreto" aoAtivar={onProximaPagina}>
              Próxima página do plano atual
            </Botao>
          ) : null}
          <Botao
            className="m-0 justify-self-start"
            peso="secundario"
            aoAtivar={onDescartarEAbrirAtual}
          >
            Descartar rascunho e abrir plano atual
          </Botao>
        </>
      )}
    </div>
  );
}

/* --- O histórico por objetivo, carregado sob demanda. --- */

type EstadoHistorico = {
  linhas: VersaoHistoricoObjetivo[];
  proximoCursor: string | null;
  carregando: boolean;
  erro?: string;
};

const horaVersao = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
const listaDeMudancas = new Intl.ListFormat('pt-BR');

function mudancasNoObjetivo(antes: VersaoHistoricoObjetivo, depois: VersaoHistoricoObjetivo) {
  const a = antes.objetivo;
  const b = depois.objetivo;
  const mudancas: string[] = [];
  if (a.descricao !== b.descricao) mudancas.push('objetivo');
  if (a.area !== b.area) mudancas.push('área');
  if (a.responsavel !== b.responsavel) mudancas.push('responsável');
  if (a.situacaoInicial !== b.situacaoInicial) mudancas.push('situação inicial');
  if (a.observacaoProgresso !== b.observacaoProgresso) mudancas.push('indicador ou medida');
  if (a.medida?.resultadoEsperado !== b.medida?.resultadoEsperado)
    mudancas.push('resultado esperado');
  if (a.medida?.prazo !== b.medida?.prazo) mudancas.push('prazo da meta');
  if (a.dataRevisao !== b.dataRevisao) mudancas.push('data de revisão');
  if (a.estado !== b.estado) mudancas.push('situação');
  if (antes.visibilidade !== depois.visibilidade) mudancas.push('visibilidade');
  const extras = new Set([
    ...Object.keys(a.camposExtras ?? {}),
    ...Object.keys(b.camposExtras ?? {}),
  ]);
  if ([...extras].some((id) => a.camposExtras?.[id] !== b.camposExtras?.[id]))
    mudancas.push('campos adicionais');
  const texto = listaDeMudancas.format(mudancas);
  return texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
}

function HistoricoObjetivo({
  nomeDoUsuario,
  pacienteId,
  objetivoId,
  catalogo,
  consultarHistorico,
  descartarAcesso,
  children,
}: {
  pacienteId: string;
  objetivoId: string;
  catalogo: readonly CampoExtraCatalogo[];
  nomeDoUsuario: (id: string) => string | undefined;
  consultarHistorico: ServicoPlanoCuidado['consultarHistorico'];
  descartarAcesso: (erro: unknown) => boolean;
  children: React.ReactNode;
}) {
  const [estado, definirEstado] = useState<EstadoHistorico | null>(null);
  const [carregando, definirCarregando] = useState(false);

  const carregar = useCallback(
    (cursor?: string) => {
      flushSync(() => {
        definirCarregando(true);
        definirEstado((atual) => ({
          linhas: cursor ? (atual?.linhas ?? []) : [],
          proximoCursor: atual?.proximoCursor ?? null,
          carregando: true,
          ...(atual?.erro === undefined ? {} : {}),
        }));
      });
      consultarHistorico(pacienteId, objetivoId, cursor).then(
        (pagina) => {
          flushSync(() => {
            definirCarregando(false);
            definirEstado((atual) => ({
              linhas: [...(atual?.linhas ?? []), ...pagina.itens],
              proximoCursor: pagina.proximo_cursor,
              carregando: false,
            }));
          });
        },
        (erro: unknown) => {
          if (descartarAcesso(erro)) return;
          flushSync(() => {
            definirCarregando(false);
            definirEstado((atual) => ({
              linhas: atual?.linhas ?? [],
              proximoCursor: atual?.proximoCursor ?? null,
              carregando: false,
              erro: mensagemFalha(erro),
            }));
          });
        },
      );
    },
    [consultarHistorico, pacienteId, objetivoId, descartarAcesso],
  );

  const rotuloBotao = estado?.proximoCursor ? 'Carregar mais versões' : 'Consultar histórico';

  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid w-fit min-w-0 max-w-full grid-cols-[repeat(2,minmax(0,max-content))] gap-x-sistema-2">
        {children}
        <Botao
          className="m-0 min-w-0 whitespace-normal max-intermediaria:px-sistema-2"
          peso="discreto"
          disabled={carregando}
          aria-busy={carregando || undefined}
          aoAtivar={() => carregar(estado?.proximoCursor ?? undefined)}
        >
          {rotuloBotao}
          {carregando ? <Indicador /> : null}
        </Botao>
      </div>
      {estado ? (
        <div className="grid min-w-0 gap-3">
          {estado.linhas.length ? (
            <h4 className="m-0 font-serifada text-(length:--texto-3) font-semibold leading-[1.2]">
              Histórico do objetivo
            </h4>
          ) : null}
          {carregando && !estado.linhas.length ? (
            // biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho que as provas e os leitores de tela procuram.
            <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
              Carregando histórico…
            </p>
          ) : null}
          {!carregando && !estado.linhas.length && !estado.erro ? (
            <p className="m-0">Nenhuma versão encontrada.</p>
          ) : null}
          {estado.erro ? (
            // biome-ignore lint/a11y/useSemanticElements: idem.
            <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
              {estado.erro}
            </p>
          ) : null}
          {estado.linhas.map((versao) => {
            const anterior = estado.linhas.find(
              (v) => v.objetivo_id === versao.objetivo_id && v.versao === versao.versao - 1,
            );
            const mudancas = anterior && mudancasNoObjetivo(anterior, versao);
            const autor = nomeDoUsuario(versao.ator_usuario_id);
            return (
              <section key={`${versao.objetivo_id}-${versao.versao}`} className="historico-meta">
                <h5 className="m-0 text-item font-semibold">Versão {versao.versao}</h5>
                <p className="m-0 text-meta text-sistema-texto-secundario">
                  <time dateTime={versao.data}>
                    {horaVersao.format(new Date(versao.data))} (Brasília)
                  </time>
                </p>
                <details data-autoria="">
                  <summary>
                    Autoria ·{' '}
                    {autor && autor !== versao.ator_usuario_id
                      ? rotuloExibicao(autor)
                      : 'Consultar identificador'}
                  </summary>
                  <span>Identificador da conta · {versao.ator_usuario_id}</span>
                </details>
                {mudancas ? (
                  <div>
                    <strong>Mudou desde a versão {versao.versao - 1}</strong>
                    <p className="m-0">{mudancas}</p>
                  </div>
                ) : null}
                {versao.motivo ? (
                  <div>
                    <strong>Por que foi revisado?</strong>
                    <p className="m-0">{rotuloExibicao(versao.motivo)}</p>
                  </div>
                ) : null}
                <details data-registro="">
                  <summary>Ver objetivo na versão {versao.versao}</summary>
                  <DadosObjetivo
                    registro={versao}
                    catalogo={catalogo}
                    mostrarVisibilidade
                    historico
                  />
                </details>
              </section>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* --- O formulário único (criar OU revisar) — só um pode estar aberto por vez. --- */

type SugestaoObjetivo = { sugestao: ObjetivoSugerido; confirmada: () => void };
type CriacaoObjetivo = 'novo' | SugestaoObjetivo;
type AlvoObjetivo = CriacaoObjetivo | ObjetivoAtual;

type FaseFormulario = 'editando' | 'enviando' | 'incerto' | 'conflito';

function FormularioObjetivo({
  pacienteId,
  atual,
  sugestao,
  necessidadeInicial,
  catalogo,
  servico,
  descartarAcesso,
  aoFechar,
  aoDescartarEAbrirAtual,
  aoGravado,
  aoBloquear,
  aoCriacaoIncerta,
  aoReservar,
  aoGravandoMudou,
  aoAlterado,

  focarAoAbrir = false,
}: {
  pacienteId: string;
  atual?: ObjetivoAtual;
  sugestao?: ObjetivoSugerido;
  necessidadeInicial?: string;
  catalogo: readonly CampoExtraCatalogo[];
  servico: Pick<ServicoPlanoCuidado, 'consultarObjetivos' | 'revisarObjetivo' | 'ciclo'>;
  descartarAcesso: (erro: unknown) => boolean;
  /** Fecha o formulário sem mais nenhum efeito colateral — usado pelo cancelamento comum. */
  aoFechar: () => void;
  /** "Descartar rascunho e abrir plano atual": reconsulta, libera a trava de escrita E
   *  zera a paginação — diferente de `aoGravado`, que não mexe na trava. */
  aoDescartarEAbrirAtual: () => void;
  /** Gravação confirmada: `criacaoIncerta` volta a `true` quando é uma criação nova. */
  aoGravado: (eraNovo: boolean, salvo: boolean) => void;
  aoBloquear: (bloqueado: boolean) => void;
  /** Criação incerta: a barreira tranca de novo IMEDIATAMENTE, antes mesmo de
   *  "Descartar rascunho" — o envio ainda pode se confirmar sozinho no servidor. */
  aoCriacaoIncerta: () => void;
  aoReservar?: (reservaId: string) => void;
  aoGravandoMudou: (emCurso: boolean) => void;
  aoAlterado: () => void;

  focarAoAbrir?: boolean;
}) {
  const id = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const campoArea = useRef<HTMLInputElement>(null);
  const observacaoAnterior = atual?.objetivo.observacaoProgresso ?? sugestao?.indicador ?? '';
  const progresso = indicadorDoPlano(observacaoAnterior);
  useLayoutEffect(() => {
    if (focarAoAbrir) {
      titulo.current?.focus({ preventScroll: true });
      titulo.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [focarAoAbrir]);
  const { bloqueios, ativos } = useMemo(
    () => prepararExtras(atual?.objetivo.camposExtras ?? {}, catalogo),
    [atual, catalogo],
  );
  const valoresAnteriores = atual?.objetivo.camposExtras ?? {};
  const ambiguo = planoAmbiguo(valoresAnteriores, catalogo);
  const campoPlano = ambiguo ? undefined : campoDePlano(catalogo);
  const legado = planoDaArea(atual?.objetivo.area ?? sugestao?.area ?? '');
  const selecaoPlano = ativos.find(({ campo }) => campo === campoPlano);
  const preservados = ambiguo ? ativos.filter(({ campo }) => campo.nome === nomePlano) : [];
  const editaveis = ativos.filter((item) => !preservados.includes(item));
  const demaisCampos = editaveis.filter((item) => item !== selecaoPlano);

  const [fase, definirFase] = useState<FaseFormulario>('editando');
  const [aviso, definirAviso] = useState('');
  const [recuperacao, definirRecuperacao] = useState<ConteudoRecuperacao>(null);
  const rascunhoAlteradoRef = useRef(false);
  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;

  function onDirty() {
    rascunhoAlteradoRef.current = true;
    aoAlterado();
  }

  async function cancelar() {
    if (
      rascunhoAlteradoRef.current &&
      !(await confirmarDescarte('as alterações não salvas deste objetivo'))
    )
      return;
    aoFechar();
  }

  function enviar(formulario: HTMLFormElement) {
    if (fase !== 'editando') return;
    const camposExtras = reconstruirCamposExtras(formulario, valoresAnteriores, editaveis);
    if (!ambiguo && planoAmbiguo(camposExtras, catalogo)) {
      definirAviso(
        'Regularize os campos de plano duplicados ou incompatíveis no catálogo antes de salvar.',
      );
      return;
    }
    const area = valorDe(formulario, 'area').trim();
    const planoDaAreaAtual = planoDaArea(area);
    if (
      campoPlano &&
      valoresAnteriores[campoPlano.campo_id] &&
      !camposExtras[campoPlano.campo_id] &&
      planoDaAreaAtual
    ) {
      definirAviso(
        `Para usar o plano da área, escolha ${planoDaAreaAtual} explicitamente. Para retirar a classificação, escreva uma área livre e deixe o plano em branco.`,
      );
      return;
    }
    if (bloqueios.length || !validarCamposExtras(camposExtras, catalogo).ok) {
      definirAviso(
        'Confira os campos adicionais. Valores desativados precisam ser regularizados no catálogo antes da revisão.',
      );
      return;
    }
    const medida = Object.fromEntries(
      (
        [
          ['resultadoEsperado', valorDe(formulario, 'medidaResultadoEsperado').trim()],
          ['prazo', valorDe(formulario, 'medidaPrazo').trim()],
        ] as const
      ).filter(([, valor]) => valor !== ''),
    );
    const indicador = valorDe(formulario, 'observacaoProgresso').trim();
    const observado = valorDe(formulario, 'valorAtual').trim();
    const manterOrigem = progresso.observado === observado && progresso.indicador === indicador;
    const validado = objetivoSchema.safeParse({
      ...(Object.keys(camposExtras).length ? { camposExtras } : {}),
      ...(Object.keys(medida).length ? { medida } : {}),
      descricao:
        atual &&
        valorDe(formulario, 'descricao').trim() === rotuloExibicao(atual.objetivo.descricao)
          ? atual.objetivo.descricao
          : valorDe(formulario, 'descricao'),
      area: valorDe(formulario, 'area'),
      responsavel: valorDe(formulario, 'responsavel'),
      situacaoInicial: valorDe(formulario, 'situacaoInicial'),
      observacaoProgresso: manterOrigem
        ? observacaoAnterior
        : indicador && observado
          ? `${indicador} · Valor atual informado: ${observado}`
          : indicador,
      dataRevisao: valorDe(formulario, 'dataRevisao'),
      estado: valorDe(formulario, 'estado'),
    });
    const motivo = atual ? valorDe(formulario, 'motivo').trim() : undefined;
    const audiencia = 'interna';
    if (!validado.success || (atual && !motivo)) {
      const nome = validado.success ? 'motivo' : validado.error.issues[0]?.path.join('.');
      const campos: Record<string, [string, string]> = {
        descricao: ['descricao', 'Objetivo'],
        area: ['area', 'Área'],
        responsavel: ['responsavel', 'Responsável'],
        situacaoInicial: ['situacaoInicial', 'Situação inicial'],
        observacaoProgresso: ['observacaoProgresso', 'Como observar o progresso'],
        dataRevisao: ['dataRevisao', 'Data de revisão'],
        'medida.prazo': ['medidaPrazo', 'Prazo do resultado'],
        'medida.resultadoEsperado': ['medidaResultadoEsperado', 'Resultado esperado'],
        motivo: ['motivo', 'Motivo da revisão'],
      };
      const campo = nome && campos[nome];
      definirAviso(
        campo
          ? `Confira o campo “${campo[1]}” antes de salvar.`
          : 'Preencha os campos obrigatórios e confira as datas.',
      );
      const controle = campo && formulario.elements.namedItem(campo[0]);
      if (controle instanceof HTMLElement) {
        controle.focus({ preventScroll: true });
        controle.scrollIntoView?.({ block: 'center' });
      }
      return;
    }
    flushSync(() => {
      definirFase('enviando');
      definirAviso('Salvando objetivo…');
    });
    aoGravandoMudou(true);
    const operacao = atual
      ? servicoAtual.current.revisarObjetivo(pacienteId, atual.objetivo_id, atual.versao, {
          objetivo: validado.data,
          motivo: motivo ?? '',
          visibilidade: audiencia,
        })
      : aoReservar
        ? servicoAtual.current.ciclo.criar(pacienteId, validado.data, audiencia, aoReservar)
        : servicoAtual.current.ciclo.criar(pacienteId, validado.data, audiencia);
    operacao.then(
      () => {
        aoGravandoMudou(false);
        aoGravado(!atual, true);
      },
      (erro: unknown) => {
        aoGravandoMudou(false);
        if (descartarAcesso(erro)) return;
        if (!atual || resultadoIncerto(erro)) {
          flushSync(() => {
            definirFase('incerto');
            definirAviso(
              'Não foi possível confirmar o salvamento. Preserve seu rascunho e consulte a versão atual antes de tentar novamente.',
            );
            if (!atual) {
              definirRecuperacao({ tipo: 'imediato' });
              // Criação incerta re-trava IMEDIATAMENTE a barreira — o envio ainda pode
              // se confirmar sozinho no servidor, e permitir outra criação enquanto
              // isso é exatamente o que a conferência existe para impedir.
              aoCriacaoIncerta();
            }
          });
          aoBloquear(true);
          return;
        }
        const conflito = erro instanceof FalhaApi && erro.codigo === 'conflito_versao';
        flushSync(() => {
          definirFase(conflito ? 'conflito' : 'editando');
          definirAviso(
            conflito
              ? 'O objetivo foi alterado por outra pessoa. Preserve seu rascunho e consulte a versão atual antes de revisar novamente.'
              : mensagemFalha(erro),
          );
        });
        aoBloquear(conflito);
      },
    );
  }

  function consultarVersaoAtual(cursor?: string) {
    flushSync(() =>
      definirRecuperacao((atual2) => ({
        tipo: 'consulta',
        carregando: true,
        itens: atual2 && atual2.tipo === 'consulta' && cursor ? atual2.itens : [],
        proximoCursor: atual2 && atual2.tipo === 'consulta' ? atual2.proximoCursor : null,
      })),
    );
    servicoAtual.current.consultarObjetivos(pacienteId, cursor).then(
      (pagina) => {
        flushSync(() =>
          definirRecuperacao((atual2) => ({
            tipo: 'consulta',
            carregando: false,
            itens: [
              ...(atual2 && atual2.tipo === 'consulta' && cursor ? atual2.itens : []),
              ...pagina.itens,
            ],
            proximoCursor: pagina.proximo_cursor,
          })),
        );
      },
      (erro: unknown) => {
        if (descartarAcesso(erro)) return;
        flushSync(() =>
          definirRecuperacao((atual2) => ({
            tipo: 'consulta',
            carregando: false,
            erro: mensagemFalha(erro),
            itens: atual2 && atual2.tipo === 'consulta' ? atual2.itens : [],
            proximoCursor: atual2 && atual2.tipo === 'consulta' ? atual2.proximoCursor : null,
          })),
        );
      },
    );
  }

  // `campos` só trava DURANTE o envio — resultado incerto e conflito reabrem os campos
  // para copiar, e só mantêm Salvar/Cancelar travados (ver cabeçalho do arquivo).
  const camposTravados = fase === 'enviando';
  const acoesTravadas = fase !== 'editando';
  const mostrarConsultarAtual = fase === 'incerto' || fase === 'conflito';

  return (
    <Formulario
      aoEnviar={enviar}
      noValidate
      className="editor-objetivo m-0 grid max-w-none min-w-0 gap-sistema-4 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5"
    >
      <h3 ref={titulo} tabIndex={-1} className={`${classeTituloObjetivo} scroll-mt-28`}>
        {atual ? 'Revisar objetivo' : 'Novo objetivo'}
      </h3>
      <fieldset disabled={camposTravados} className={camposObjetivo}>
        <legend className="mb-sistema-3 p-0 text-controle">1 · Objetivo e responsável</legend>
        <CampoObjetivo
          rotulo="Objetivo"
          placeholder="Caminhar até o jardim com apoio"
          area
          name="descricao"
          defaultValue={
            atual
              ? rotuloExibicao(atual.objetivo.descricao)
              : sugestao?.descricao
                ? rotuloExibicao(sugestao.descricao)
                : necessidadeInicial && rotuloExibicao(necessidadeInicial)
          }
          onInput={onDirty}
        />
        <div className="grid gap-sistema-1">
          <Campo
            id={`${id}-area`}
            rotulo="Área"
            placeholder="Fisioterapia"
            name="area"
            required
            classeEnvelope="mb-0"
            defaultValue={atual?.objetivo.area ?? sugestao?.area}
            onInput={onDirty}
            dica={
              campoPlano
                ? 'Informe a área de atuação. Os atalhos abaixo escolhem o plano e preservam a área.'
                : 'Para usar um atalho, deixe a área vazia. Uma área preenchida será preservada.'
            }
            ref={campoArea}
          />
          {selecaoPlano ? <ListaAdicional {...selecaoPlano} onDirty={onDirty} /> : null}
          {ambiguo ? (
            <p className="m-0 text-meta">
              Há campos de plano duplicados ou incompatíveis. Regularize o catálogo para classificar
              o objetivo.
              {preservados
                .filter((item) => item.valorInicial)
                .map(({ campo, valorInicial }) => (
                  <span className="block" key={campo.campo_id}>
                    Valor preservado · {valorInicial}
                  </span>
                ))}
            </p>
          ) : null}
          {legado && campoPlano ? (
            <p className="m-0 text-meta">
              A área original indica {legado}. A escolha do campo de plano tem prioridade.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-sistema-2">
            {!ambiguo &&
              Object.entries(areasPorPlano).map(([sigla, area]) => (
                <Botao
                  key={area}
                  peso="secundario"
                  tamanho="linha"
                  aoAtivar={() => {
                    const campo = campoArea.current;
                    if (!campo) return;
                    if (campoPlano) {
                      const selecao = campo.form?.elements.namedItem(
                        `extra-${campoPlano.campo_id}`,
                      );
                      if (selecao instanceof HTMLSelectElement && selecao.value !== sigla) {
                        definirValorNativo(selecao, sigla);
                        onDirty();
                      }
                      return;
                    }
                    if (campo.value.trim() && campo.value !== area) {
                      definirAviso(
                        'A área foi preservada. Para usar o atalho, apague a área atual.',
                      );
                    } else if (campo.value !== area) {
                      definirAviso('');
                      campo.value = area;
                      onDirty();
                    }
                    campo.focus();
                  }}
                >
                  {area}
                </Botao>
              ))}
          </div>
        </div>
        <CampoObjetivo
          rotulo="Responsável"
          placeholder="Nome ou função de quem acompanha"
          name="responsavel"
          defaultValue={atual?.objetivo.responsavel}
          onInput={onDirty}
        />
      </fieldset>
      <fieldset disabled={camposTravados} className={camposObjetivo}>
        <legend className="mb-sistema-3 p-0 text-controle">2 · Como acompanhar o resultado</legend>
        <CampoObjetivo
          rotulo="Situação inicial"
          placeholder="Caminha 5 minutos com apoio"
          area
          name="situacaoInicial"
          defaultValue={atual?.objetivo.situacaoInicial ?? sugestao?.situacaoInicial}
          onInput={onDirty}
        />
        <p className="m-0 text-meta text-sistema-texto-secundario">
          Defina um indicador que a equipe possa comparar entre revisões, como tempo, quantidade ou
          frequência.
        </p>
        <CampoObjetivo
          rotulo="Como observar o progresso"
          placeholder="Registrar o tempo de caminhada"
          area
          name="observacaoProgresso"
          defaultValue={progresso.indicador}
          onInput={onDirty}
        />
        <CampoObjetivo
          rotulo="Valor atual observado (opcional)"
          placeholder="Última medida disponível, na mesma unidade"
          name="valorAtual"
          required={false}
          defaultValue={progresso.observado}
          onInput={onDirty}
        />
        <CampoData
          id={`${id}-revisao`}
          rotulo="Data de revisão"
          placeholder="ex.: dd/mm/aaaa"
          required
          name="dataRevisao"
          defaultValue={atual?.objetivo.dataRevisao}
          onInput={onDirty}
        />
        <fieldset className={camposObjetivo}>
          <legend className="mb-sistema-1 p-0 text-controle">Medida do resultado (opcional)</legend>
          <p className="m-0 text-corpo text-sistema-texto-secundario">
            Qual resultado vai mostrar que o objetivo foi alcançado? O prazo é a data esperada para
            esse resultado. A data de revisão indica quando avaliar o progresso.
          </p>
          <CampoObjetivo
            rotulo="Resultado esperado"
            placeholder="ex.: 10 minutos com apoio"
            name="medidaResultadoEsperado"
            required={false}
            defaultValue={
              atual?.objetivo.medida?.resultadoEsperado ?? sugestao?.medida?.resultadoEsperado
            }
            onInput={onDirty}
          />
          <CampoData
            id={`${id}-prazo-medida`}
            rotulo="Prazo do resultado"
            placeholder="ex.: dd/mm/aaaa"
            name="medidaPrazo"
            defaultValue={atual?.objetivo.medida?.prazo}
            onInput={onDirty}
          />
        </fieldset>
      </fieldset>
      <fieldset disabled={camposTravados} className={camposObjetivo}>
        <legend className="mb-sistema-3 p-0 text-controle">3 · Situação do objetivo</legend>
        <SelecaoObjetivo
          rotulo="Estado"
          name="estado"
          defaultValue={atual?.objetivo.estado ?? ESTADOS_OBJETIVO[0]}
          onChange={onDirty}
        >
          {ESTADOS_OBJETIVO.map((valor) => (
            <option key={valor} value={valor}>
              {valor}
            </option>
          ))}
        </SelecaoObjetivo>
        <p className="m-0 rounded-cartao bg-sistema-hoje p-sistema-3 text-corpo">
          {atual?.visibilidade === 'publica'
            ? 'Ao salvar, este objetivo sai do Portal da família. A nova versão fica interna até outra aprovação e publicação.'
            : 'A equipe salva esta versão como rascunho interno. Após a aprovação, escolha se quer publicá-la no Portal da família.'}
        </p>
        {demaisCampos.length || bloqueios.length ? (
          <CamposExtras bloqueios={bloqueios} ativos={demaisCampos} onDirty={onDirty} />
        ) : null}
        {atual ? (
          <CampoObjetivo
            rotulo="Motivo da revisão"
            placeholder="Já alcançou o tempo combinado"
            area
            name="motivo"
            onInput={onDirty}
          />
        ) : null}
      </fieldset>
      <div className="flex min-w-0 flex-wrap justify-end gap-sistema-3">
        <Botao
          className="m-0 justify-self-start"
          peso="principal"
          tipo="submit"
          disabled={acoesTravadas}
          aria-busy={fase === 'enviando' || undefined}
        >
          {atual ? 'Salvar revisão' : 'Salvar objetivo'}
          {fase === 'enviando' ? <Indicador /> : null}
        </Botao>
        <Botao
          className="m-0 justify-self-start"
          peso="secundario"
          disabled={acoesTravadas}
          aoAtivar={() => void cancelar()}
        >
          Cancelar
        </Botao>
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho que as provas e os leitores de tela procuram. */}
      <p
        role="status"
        className="m-0 max-w-[68ch] text-(length:--texto-1) text-texto-suave empty:hidden"
      >
        {aviso}
      </p>
      {mostrarConsultarAtual ? (
        <Botao
          className="m-0 justify-self-start"
          peso="secundario"
          aoAtivar={() => consultarVersaoAtual()}
        >
          Consultar versão atual
        </Botao>
      ) : null}
      {recuperacao?.tipo === 'imediato' ? (
        // Só limpa o aviso de alteração pendente e reconsulta — a trava de escrita
        // (`bloqueada`) permanece, porque o envio incerto ainda pode se confirmar sozinho.
        // Diferente do "Descartar rascunho e abrir plano atual", que o solicitante só vê
        // depois de CONFERIR o plano vigente (ver cabeçalho do arquivo).
        <Botao
          className="m-0 justify-self-start"
          peso="secundario"
          aoAtivar={() => aoGravado(false, false)}
        >
          Descartar rascunho e confirmar criação
        </Botao>
      ) : null}
      {recuperacao?.tipo === 'consulta' ? (
        <VisualizadorAtual
          conteudo={recuperacao}
          onProximaPagina={() => consultarVersaoAtual(recuperacao.proximoCursor ?? undefined)}
          onDescartarEAbrirAtual={aoDescartarEAbrirAtual}
        />
      ) : null}
    </Formulario>
  );
}

function DadosObjetivo({
  registro,
  catalogo,
  mostrarVisibilidade = false,
  historico = false,
}: {
  registro: ObjetivoAtual;
  catalogo: readonly CampoExtraCatalogo[];
  mostrarVisibilidade?: boolean;
  historico?: boolean;
}) {
  const { objetivo } = registro;
  const adicionais = Object.entries(objetivo.camposExtras ?? {});
  const medida = objetivo.medida;
  const { indicador, observado } = indicadorDoPlano(objetivo.observacaoProgresso);
  const unidade = unidadeDoPlano(indicador);
  const sufixo = observado && unidade !== 'Assinatura do plano' ? unidade : null;
  return (
    <div className="roteiro-plano">
      <div className="flex flex-wrap items-center gap-sistema-2">
        <MarcaEstado>{objetivo.estado}</MarcaEstado>
        {historico || campoInformado(objetivo.area) ? (
          <small>Área · {rotuloExibicao(objetivo.area)}</small>
        ) : null}
        {mostrarVisibilidade ? (
          <small>{registro.visibilidade === 'publica' ? 'No Portal' : 'Somente equipe'}</small>
        ) : null}
      </div>
      <div>
        <small>O que queremos alcançar?</small>
        <h3 className={classeTituloObjetivo}>{rotuloExibicao(objetivo.descricao)}</h3>
      </div>
      <dl className="marcos-plano" data-medida={observado ? 'sim' : undefined}>
        <div>
          <dt>De onde partimos?</dt>
          <dd>
            {valorDoPlano(indicador, objetivo.situacaoInicial)} {sufixo}
          </dd>
        </div>
        {observado ? (
          <div>
            <dt>
              {objetivo.observacaoProgresso.includes(' · Valor atual informado: ')
                ? 'Valor atual observado'
                : 'Última medida informada na origem'}
            </dt>
            <dd>
              {valorDoPlano(indicador, observado)} {sufixo}
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Qual é o marco esperado?</dt>
          <dd>
            {(medida?.resultadoEsperado && valorDoPlano(indicador, medida.resultadoEsperado)) ||
              (mostrarVisibilidade ? 'Sem medida definida' : 'Sem resultado informado')}{' '}
            {medida?.resultadoEsperado ? sufixo : null}
          </dd>
          {medida?.prazo ? (
            <dd>Prazo do resultado · {mostrarDataDeRevisao(medida.prazo)}</dd>
          ) : null}
        </div>
        <div>
          <dt>Quando revisar o objetivo?</dt>
          <dd>
            <time dateTime={objetivo.dataRevisao}>
              {mostrarDataDeRevisao(objetivo.dataRevisao)}
            </time>
          </dd>
        </div>
      </dl>
      <dl>
        <div>
          <dt>Quem acompanha este objetivo?</dt>
          <dd>
            {historico
              ? rotuloExibicao(objetivo.responsavel)
              : campoInformado(objetivo.responsavel) || 'Responsável a definir'}
          </dd>
        </div>
        <div>
          <dt>Como observar o progresso?</dt>
          <dd>{unidade || 'A definir'}</dd>
        </div>
        {adicionais.map(([id, valor]) => (
          <div key={id} className="min-w-0">
            <dt className="wrap-anywhere text-sistema-texto-secundario">
              {rotuloExibicao(
                catalogo.find((campo) => campo.campo_id === id)?.nome ?? 'Campo adicional',
              )}
            </dt>
            <dd className="m-0 min-w-0 wrap-anywhere">{rotuloExibicao(valor)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* --- Um objetivo da lista: exibição, aprovação e histórico. --- */

function ItemObjetivo({
  oculto,
  pacienteId,
  registro,
  catalogo,
  nomeDoUsuario,
  servico,
  descartarAcesso,
  onAbrir,
  aoCompartilhar,
  compartilhamentoOcupado,
  acaoTarefa,
  tarefaAberta,
}: {
  acaoTarefa?: ReactElement;
  tarefaAberta: boolean;
  oculto: boolean;
  pacienteId: string;
  registro: ObjetivoAtual;
  catalogo: readonly CampoExtraCatalogo[];
  nomeDoUsuario: (usuarioId: string) => string | undefined;
  servico: Pick<
    ServicoPlanoCuidado,
    'aprovarObjetivo' | 'consultarObjetivos' | 'consultarHistorico'
  >;
  descartarAcesso: (erro: unknown) => boolean;
  /** `abrir()` (como "Revisar objetivo") checa gravação/trava/barreira/formulário aberto
   *  no pai, em `tentarAbrir` — "Revisar objetivo" nunca fica com o atributo `disabled`,
   *  igual à versão imperativa; o clique simplesmente não abre nada enquanto bloqueado. */
  onAbrir: () => void;
  aoCompartilhar?: () => void;
  compartilhamentoOcupado?: boolean;
}) {
  const [aprovando, definirAprovando] = useState(false);
  const [resultadoAprovacao, definirResultadoAprovacao] = useState('');
  const [aprovado, definirAprovado] = useState(false);
  const aprovacoesAtuais = (registro.aprovacoes ?? []).filter(
    (aprovacao) => aprovacao.registro_id === registro.registro_id,
  );
  const versaoAprovada = aprovado || aprovacoesAtuais.length > 0;

  function legendaAprovacao(dados: { aprovador_usuario_id: string; aprovado_em: string }) {
    const nome = nomeDoUsuario(dados.aprovador_usuario_id);
    const autor = nome ? ` por ${rotuloExibicao(nome)}` : '';
    const data = new Date(dados.aprovado_em).toLocaleString('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
    return `Versão ${registro.versao} aprovada${autor} em ${data}.`;
  }

  function aprovar() {
    flushSync(() => {
      definirAprovando(true);
      definirResultadoAprovacao('Registrando aprovação…');
    });
    const aprovarObjetivo = servico.aprovarObjetivo;
    const registroId = registro.registro_id;
    if (!aprovarObjetivo || !registroId) return;
    aprovarObjetivo(registroId).then(
      (carimbo) => {
        flushSync(() => {
          definirAprovado(true);
          definirResultadoAprovacao(legendaAprovacao(carimbo));
        });
      },
      (erro: unknown) => {
        if (erro instanceof FalhaApi && erro.status === 403 && erro.codigo === 'sem_permissao') {
          // Não ser aprovador não revoga permissão de trabalhar no plano.
          // Reconsultar para distinguir perda de acesso ao caso de negativa do carimbo.
          servico.consultarObjetivos(pacienteId).then(
            () => {
              flushSync(() => {
                definirAprovando(false);
                definirResultadoAprovacao(
                  'Você não possui permissão vigente para aprovar esta versão.',
                );
              });
            },
            (falha: unknown) => {
              if (descartarAcesso(falha)) return;
              flushSync(() => {
                definirAprovando(false);
                definirResultadoAprovacao(
                  'Você não possui permissão vigente para aprovar esta versão.',
                );
              });
            },
          );
          return;
        }
        if (descartarAcesso(erro)) return;
        flushSync(() => {
          definirAprovando(false);
          definirResultadoAprovacao(mensagemFalha(erro));
        });
      },
    );
  }

  return (
    <article
      id={`objetivo-plano-${registro.objetivo_id}`}
      tabIndex={-1}
      hidden={oculto}
      className={oculto ? 'hidden' : cartaoObjetivo}
    >
      <div className="flex flex-wrap gap-sistema-2 text-meta text-sistema-acao">
        <strong>Versão {registro.versao}</strong>
        {versaoAprovada ? (
          <span>Aprovada</span>
        ) : registro.visibilidade === 'interna' ? (
          <span>Rascunho interno</span>
        ) : null}
        <span>
          {registro.visibilidade === 'publica' ? 'No Portal da família' : 'Somente equipe'}
        </span>
      </div>
      <DadosObjetivo registro={registro} catalogo={catalogo} />
      {aprovacoesAtuais.map((aprovacao) => (
        <p key={`${aprovacao.registro_id}:${aprovacao.aprovador_usuario_id}`} className="m-0">
          {legendaAprovacao(aprovacao)}
        </p>
      ))}
      {servico.aprovarObjetivo && registro.registro_id && !aprovacoesAtuais.length ? (
        <div className="flex flex-wrap items-center gap-3">
          <Botao
            className="m-0 justify-self-start"
            peso="secundario"
            disabled={aprovando || aprovado || tarefaAberta}
            aria-busy={aprovando || undefined}
            aoAtivar={aprovar}
          >
            Aprovar esta versão
            {aprovando ? <Indicador /> : null}
          </Botao>
          {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
          <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave empty:hidden">
            {resultadoAprovacao}
          </p>
        </div>
      ) : null}
      {aoCompartilhar &&
      registro.registro_id &&
      registro.visibilidade === 'interna' &&
      versaoAprovada ? (
        <Botao
          peso="secundario"
          className="m-0 justify-self-start"
          disabled={compartilhamentoOcupado}
          aoAtivar={aoCompartilhar}
        >
          Compartilhar com a família
        </Botao>
      ) : null}
      <HistoricoObjetivo
        nomeDoUsuario={nomeDoUsuario}
        pacienteId={pacienteId}
        objetivoId={registro.objetivo_id}
        catalogo={catalogo}
        consultarHistorico={servico.consultarHistorico}
        descartarAcesso={descartarAcesso}
      >
        <Botao
          className="m-0 min-w-0 whitespace-normal max-intermediaria:px-sistema-2"
          peso="discreto"
          disabled={tarefaAberta}
          aoAtivar={onAbrir}
        >
          Revisar objetivo
        </Botao>
      </HistoricoObjetivo>
      {acaoTarefa}
    </article>
  );
}

/* --- A barreira de criação (`ciclo-plano.ts`). Só a CRIAÇÃO passa por ela. --- */

type FaseBarreira = 'inicial' | 'pendente-mesmo' | 'pendente-outro';

function BarreiraPlano({
  direta,
  ciclo,
  pacienteId,
  descartarAcesso,
  formAberto,
  ocupado,
  definirOcupado,
  aoLiberar,
  aoResolverModelo,
  iniciar,
}: {
  direta: boolean;
  iniciar: React.Ref<(alvo: CriacaoObjetivo) => boolean>;
  ciclo: ReturnType<typeof criarCicloPlano>;
  pacienteId: string;
  descartarAcesso: (erro: unknown) => boolean;
  formAberto: boolean;
  /** Levantado para o pai: `abrir()` (Adicionar/Revisar objetivo) e a navegação de
   *  páginas também precisam saber se a conferência está em curso, não só este botão. */
  ocupado: boolean;
  definirOcupado: (valor: boolean) => void;
  aoLiberar: (alvo?: CriacaoObjetivo) => void;
  aoResolverModelo: (reservaId: string, confirmada: boolean) => void;
}) {
  const [iniciada, sinalizarInicio] = useState(false);
  const [fase, definirFase] = useState<FaseBarreira>('inicial');
  const [aviso, definirAviso] = useState(
    'Quer adicionar um objetivo? Selecione Continuar para verificar se há algum envio pendente e liberar a criação.',
  );
  const reconhecidoRef = useRef(false);
  // Retomar a intenção explícita sem recriar uma sugestão de modelo já processada.
  const criacaoPedida = useRef<'novo' | undefined>(undefined);
  const painel = useRef<HTMLDivElement>(null);

  const concluirSemPendencia = useCallback(
    (alvo?: CriacaoObjetivo) => {
      ciclo.liberar();
      aoLiberar(alvo);
    },
    [ciclo, aoLiberar],
  );

  const conferirPrimeiraVez = useCallback(
    (alvo?: CriacaoObjetivo) => {
      flushSync(() => {
        definirOcupado(true);
        sinalizarInicio(true);
        definirAviso('Conferindo se há um objetivo enviado antes…');
      });
      (async () => {
        let situacao = await ciclo.consultar();
        if (!situacao.resultado_pendente) {
          await ciclo.encerrar();
          situacao = await ciclo.consultar();
        }
        if (situacao.resultado_pendente) {
          if (situacao.resultado_pendente.paciente_id.toLowerCase() !== pacienteId.toLowerCase()) {
            flushSync(() => {
              definirAviso(
                'O envio aguardando resposta é de outro caso. Abra o plano desse caso para conferir antes de continuar aqui.',
              );
              definirFase('pendente-outro');
              definirOcupado(false);
            });
            return;
          }
          const { resultado, reserva_id } = situacao.resultado_pendente;
          aoResolverModelo(reserva_id, resultado === 'confirmada');
          flushSync(() => {
            definirAviso(
              resultado === 'confirmada'
                ? 'O objetivo enviado antes foi salvo. Confira-o na lista abaixo.'
                : 'O objetivo enviado antes não foi salvo.',
            );
            definirFase('pendente-mesmo');
            definirOcupado(false);
          });
          return;
        }
        concluirSemPendencia(alvo);
      })().catch((erro: unknown) => {
        if (descartarAcesso(erro)) return;
        flushSync(() => {
          definirAviso('Não foi possível conferir agora. Tente novamente.');
          definirOcupado(false);
        });
      });
    },
    [ciclo, pacienteId, descartarAcesso, concluirSemPendencia, definirOcupado, aoResolverModelo],
  );

  // Uma pendência nunca é reconhecida pelo atalho de criação.
  useImperativeHandle(
    iniciar,
    () => (alvo) => {
      const podeIniciar = fase === 'inicial' && !ocupado && !formAberto;
      if (podeIniciar) {
        criacaoPedida.current = alvo === 'novo' ? 'novo' : undefined;
        conferirPrimeiraVez(alvo);
      }
      painel.current?.focus({ preventScroll: true });
      painel.current?.scrollIntoView?.({ block: 'start' });
      return podeIniciar;
    },
    [fase, ocupado, formAberto, conferirPrimeiraVez],
  );

  const reconhecerPendente = useCallback(() => {
    flushSync(() => definirOcupado(true));
    (async () => {
      if (!reconhecidoRef.current) {
        await ciclo.reconhecer();
        reconhecidoRef.current = true;
      }
      await ciclo.consultar();
      concluirSemPendencia(criacaoPedida.current);
    })()
      .catch((erro: unknown) => {
        if (descartarAcesso(erro)) return;
        flushSync(() => {
          definirAviso('Não foi possível concluir. Tente novamente.');
          definirOcupado(false);
        });
      })
      .finally(() => {
        definirOcupado(false);
      });
  }, [ciclo, descartarAcesso, concluirSemPendencia, definirOcupado]);

  if (direta && !iniciada) return null;
  return (
    <div
      ref={painel}
      tabIndex={-1}
      className="grid min-w-0 scroll-mt-28 gap-3 rounded-cartao border border-borda p-4"
    >
      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho que as provas e os leitores de tela procuram. */}
      <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
        {aviso}
      </p>
      <div>
        {/* O botão permanece no DOM, só OCULTO, quando o pendente é de outro paciente:
            reconhecer o resultado errado exigiria repetir o `paciente_id` recebido como
            prova de identidade, e a tela nunca faz isso (ver cabeçalho do arquivo). */}
        <Botao
          className="m-0 justify-self-start"
          peso="secundario"
          data-recuperacao-plano=""
          hidden={fase === 'pendente-outro'}
          disabled={formAberto || ocupado}
          aria-busy={ocupado || undefined}
          aoAtivar={
            fase === 'pendente-mesmo'
              ? reconhecerPendente
              : () => conferirPrimeiraVez(criacaoPedida.current)
          }
        >
          Continuar
          {ocupado ? <Indicador /> : null}
        </Botao>
      </div>
    </div>
  );
}

/* --- A tela. --- */

type Fase =
  | { fase: 'carregando'; revalidarPublicacao?: true }
  | { fase: 'pronta'; pagina: Pagina<ObjetivoAtual>; cursorAtual?: string }
  | { fase: 'erro'; erro: unknown; cursor?: string; revalidarPublicacao?: true };

export function TelaPlanoCuidado({
  pacienteId,
  servico,
  acessoPerdido,
  alteracaoPendente,
  ehFamilia,
  nomeDoUsuario,
  acompanharRevalidacao,
  abrirCriacao = false,
  necessidadeInicial,
  publicacaoGuiada = false,
  contexto,
  prepararDevolutiva,
  execucao,
  modelos,
}: {
  pacienteId: string;
  servico: ServicoPlanoCuidado;
  acessoPerdido: (erro: unknown) => void;
  alteracaoPendente: (pendente: boolean) => void;
  ehFamilia: boolean;
  nomeDoUsuario: (usuarioId: string) => string | undefined;
  acompanharRevalidacao?: () => () => void;
  abrirCriacao?: boolean;
  necessidadeInicial?: string;
  publicacaoGuiada?: boolean;
  contexto?: ReactElement;
  prepararDevolutiva?: () => void;
  execucao?: ReactElement;
  modelos?: {
    api: ClienteFFCM;
    mostrarEquipe?: boolean;
    comporTarefa: (
      descricao: string,
      tarefaId: string,
      confirmada: () => void,
      cancelar: () => void,
      titulo?: string,
      objetivoId?: string,
    ) => Promise<ReactElement>;
  };
}) {
  useLayoutEffect(() => acompanharRevalidacao?.(), [acompanharRevalidacao]);
  const [descartada, definirDescartada] = useState(false);
  const [fase, definirFase] = useState<Fase>({ fase: 'carregando' });
  const [catalogo, definirCatalogo] = useState<CampoExtraCatalogo[]>([]);
  const iniciarBarreira = useRef<(alvo: CriacaoObjetivo) => boolean>(null);
  const [visao, selecionarVisao] = useState<VisaoPlano>('todos');
  const guiado = publicacaoGuiada && !ehFamilia;
  const [passo, mudarPasso] = useState<PassoPlano>('planejamento');
  const descricaoInicial = useRef(abrirCriacao ? necessidadeInicial : undefined);
  const reservaEnviada = useRef<string | null>(null);
  const [salvo, avisarSalvo] = useState('');
  const [criacaoIncerta, definirCriacaoIncerta] = useState(true);
  const [bloqueada, definirBloqueada] = useState(false);
  const [gravando, definirGravando] = useState(false);
  const [ocupadoBarreira, definirOcupadoBarreira] = useState(false);
  const [primeiroPlano, definirPrimeiroPlano] = useState<PrimeiroCompartilhamentoPlano>();
  const [alterandoPublicacao, definirAlterandoPublicacao] = useState(false);
  const [avisoPublicacao, definirAvisoPublicacao] = useState('');
  const [estadoPublicacaoIncerto, definirEstadoPublicacaoIncerto] = useState(false);
  const pedidoPublicacao = useRef<AbortController | null>(null);
  const saidaPublicacao = useRef<HTMLOutputElement>(null);
  const focarAvisoPublicacao = useRef(false);
  const [formAberto, definirFormAberto] = useState<AlvoObjetivo | null>(null);
  const [podeAplicar, definirPodeAplicar] = useState(false);
  const [tarefaAberta, definirTarefaAberta] = useState(false);
  const atualizarAplicacaoDeModelo = useCallback((permitido: boolean) => {
    definirPodeAplicar(permitido);
    if (!permitido) definirTarefaAberta(false);
  }, []);
  const intencaoCriacao = useRef<{ pacienteId: string; alvo: CriacaoObjetivo } | null>(
    abrirCriacao ? { pacienteId, alvo: 'novo' } : null,
  );
  const focarAoAbrir = useRef(false);
  const reservaModelo = useRef<{ id: string; confirmada: () => void } | undefined>(undefined);
  const resolverModelo = useCallback((reservaId: string, confirmada: boolean) => {
    const reserva = reservaModelo.current;
    if (!reserva || reserva.id !== reservaId) return;
    reservaModelo.current = undefined;
    if (confirmada) reserva.confirmada();
  }, []);
  const cursoresAnterioresRef = useRef<(string | undefined)[]>([]);

  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;
  const avisarPerda = useRef(acessoPerdido);
  avisarPerda.current = acessoPerdido;
  const avisarPendente = useRef(alteracaoPendente);
  avisarPendente.current = alteracaoPendente;

  const descartarAcesso = useCallback((erro: unknown): boolean => {
    if (!exigeNovoAcesso(erro)) return false;
    pedidoPublicacao.current?.abort();
    flushSync(() => definirDescartada(true));
    avisarPerda.current(erro);
    return true;
  }, []);

  useEffect(() => {
    if (ehFamilia) return;
    const controle = new AbortController();
    void servicoAtual.current.consultarPrimeiroCompartilhamento?.(pacienteId, controle.signal).then(
      (estado) => {
        if (!controle.signal.aborted) definirPrimeiroPlano(estado);
      },
      () => {
        // Uma versão anterior do servidor continua oferecendo o Plano.
      },
    );
    return () => {
      controle.abort();
      pedidoPublicacao.current?.abort();
    };
  }, [ehFamilia, pacienteId]);

  /** Busca a página e, quando aplicável, o catálogo — sem mexer em `fase` antes. Usada
   *  direto na montagem, onde o estado já nasce `carregando` (`useState` acima): um
   *  `flushSync` aqui ficaria aninhado dentro do `flushSync` da própria `ilha()` e
   *  derrubaria o React ("React cannot flush when React is already rendering"). */
  const buscarPagina = useCallback(
    (cursor?: string) => {
      Promise.all([
        servicoAtual.current.consultarObjetivos(pacienteId, cursor),
        !ehFamilia && servicoAtual.current.consultarCatalogo
          ? servicoAtual.current.consultarCatalogo()
          : Promise.resolve<CampoExtraCatalogo[] | null>(null),
      ]).then(
        ([pagina, catalogoNovo]) => {
          flushSync(() => {
            if (catalogoNovo) definirCatalogo(catalogoNovo);
            definirFase({ fase: 'pronta', pagina, cursorAtual: cursor });
          });
        },
        (erro: unknown) => {
          if (descartarAcesso(erro)) return;
          flushSync(() => definirFase({ fase: 'erro', erro, cursor }));
        },
      );
    },
    [pacienteId, ehFamilia, descartarAcesso],
  );

  /** Recarrega a partir de um clique comum (recuperação, paginação, "Tentar novamente",
   *  gravação concluída): aqui o `flushSync` é seguro — e necessário, porque o clique real
   *  de uma prova de tela não garante, por si só, o repintar síncrono que as provas
   *  conferem logo na linha seguinte. */
  const consultar = useCallback(
    (cursor?: string) => {
      flushSync(() => definirFase({ fase: 'carregando' }));
      buscarPagina(cursor);
    },
    [buscarPagina],
  );

  function anunciarPublicacao(mensagem: string) {
    focarAvisoPublicacao.current = true;
    definirAvisoPublicacao(mensagem);
  }

  useEffect(() => {
    if (fase.fase === 'pronta' && !alterandoPublicacao && focarAvisoPublicacao.current) {
      focarAvisoPublicacao.current = false;
      saidaPublicacao.current?.focus({ preventScroll: true });
    }
  }, [fase.fase, alterandoPublicacao]);

  async function comPedidoPublicacao(executar: (signal: AbortSignal) => Promise<void>) {
    if (pedidoPublicacao.current) return;
    const controle = new AbortController();
    pedidoPublicacao.current = controle;
    definirAlterandoPublicacao(true);
    try {
      await executar(controle.signal);
    } finally {
      if (pedidoPublicacao.current === controle) {
        pedidoPublicacao.current = null;
        if (!controle.signal.aborted) definirAlterandoPublicacao(false);
      }
    }
  }

  async function revalidarPublicacao(
    cursor: string | undefined,
    signal: AbortSignal,
    resultado?: string,
  ) {
    definirFase({ fase: 'carregando', revalidarPublicacao: true });
    try {
      let estado: PrimeiroCompartilhamentoPlano | undefined;
      try {
        estado = await servico.consultarPrimeiroCompartilhamento?.(pacienteId, signal);
      } catch (falhaEstado) {
        if (signal.aborted || (!semPermissao(falhaEstado) && descartarAcesso(falhaEstado))) return;
      }
      if (signal.aborted) return;
      const pagina = await servico.consultarObjetivos(pacienteId, cursor, signal);
      if (signal.aborted) return;
      definirPrimeiroPlano(
        (anterior) => estado ?? (anterior && { ...anterior, pode_publicar: false }),
      );
      definirEstadoPublicacaoIncerto(estado === undefined);
      const mensagem =
        estado?.estado === 'compartilhado'
          ? 'O Plano já está compartilhado. Confira a versão atual.'
          : estado?.pode_publicar
            ? 'Plano atualizado. Confira a versão e a aprovação antes de compartilhar.'
            : estado
              ? 'Plano atualizado. Sua conta não pode compartilhar este objetivo.'
              : 'Plano atualizado. Não foi possível confirmar a permissão de publicar.';
      anunciarPublicacao(resultado ?? mensagem);
      definirFase({ fase: 'pronta', pagina, cursorAtual: cursor });
    } catch (falhaLeitura) {
      if (signal.aborted || descartarAcesso(falhaLeitura)) return;
      definirFase({ fase: 'erro', erro: falhaLeitura, cursor, revalidarPublicacao: true });
    }
  }

  async function alterarPublicacao(registro?: ObjetivoAtual) {
    if (
      formAberto !== null ||
      gravando ||
      ocupadoBarreira ||
      tarefaAberta ||
      fase.fase !== 'pronta'
    )
      return;
    const cursor = fase.cursorAtual;
    await comPedidoPublicacao(async (signal) => {
      try {
        const aceitou = await confirmar(
          registro
            ? {
                titulo: 'Compartilhar esta versão com a família?',
                detalhe:
                  'A família vinculada poderá ler este objetivo aprovado e receberá um aviso.',
                acao: 'Compartilhar',
              }
            : {
                titulo: 'Preparar o primeiro compartilhamento deste caso?',
                detalhe:
                  'As edições ficam internas. Depois da aprovação, publique o primeiro objetivo com a ação de compartilhamento.',
                acao: 'Preparar compartilhamento',
              },
          signal,
        );
        if (!aceitou || signal.aborted) return;
        definirAvisoPublicacao('');
        if (registro) {
          if (!registro.registro_id || !servico.compartilharObjetivo) return;
          await servico.compartilharObjetivo(
            pacienteId,
            registro.objetivo_id,
            registro.versao,
            registro.registro_id,
            signal,
          );
          if (signal.aborted) return;
          definirPrimeiroPlano({ estado: 'compartilhado', pode_publicar: true });
          anunciarPublicacao('Objetivo compartilhado com a família.');
          consultar(cursor);
        } else if (servico.prepararPrimeiroCompartilhamento) {
          const estado = await servico.prepararPrimeiroCompartilhamento(pacienteId, signal);
          if (signal.aborted) return;
          definirPrimeiroPlano(estado);
          definirAvisoPublicacao(
            estado.estado === 'preparando'
              ? 'Caso pronto para escolher e aprovar o primeiro objetivo.'
              : 'Este caso já tem um Plano compartilhado.',
          );
        }
      } catch (erro) {
        if (signal.aborted || (!semPermissao(erro) && descartarAcesso(erro))) return;
        // A recusa da escrita só encerra a seção se a leitura também for recusada.
        await revalidarPublicacao(cursor, signal);
      }
    });
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: dispara só na montagem.
  useEffect(() => {
    buscarPagina();
  }, []);

  // Mesmas quatro condições de `abrir()` na versão imperativa: gravação em curso,
  // trava de escrita, conferência da barreira em curso, ou já há um formulário aberto.
  const tentarAbrir = useCallback(
    (alvo: AlvoObjetivo, peloAtalho = false) => {
      if (
        ehFamilia ||
        alterandoPublicacao ||
        ((alvo === 'novo' || 'sugestao' in alvo) && criacaoIncerta) ||
        tarefaAberta ||
        gravando ||
        bloqueada ||
        ocupadoBarreira ||
        formAberto !== null
      )
        return false;
      focarAoAbrir.current = true;
      if (guiado) {
        avisarSalvo('');
        definirAvisoPublicacao('');
        mudarPasso('planejamento');
      }
      if (peloAtalho) definirFormAberto(alvo);
      else flushSync(() => definirFormAberto(alvo));
      return true;
    },
    [
      ehFamilia,
      guiado,
      alterandoPublicacao,
      criacaoIncerta,
      gravando,
      bloqueada,
      ocupadoBarreira,
      formAberto,
      tarefaAberta,
    ],
  );

  useEffect(() => {
    const pedido = intencaoCriacao.current;
    if (pedido?.pacienteId !== pacienteId || fase.fase !== 'pronta' || descartada) return;
    if (criacaoIncerta && iniciarBarreira.current) {
      let vigente = true;
      queueMicrotask(() => {
        if (vigente && intencaoCriacao.current === pedido) {
          intencaoCriacao.current = null;
          iniciarBarreira.current?.(pedido.alvo);
        }
      });
      return () => {
        vigente = false;
      };
    }
    if (tentarAbrir(pedido.alvo, true)) intencaoCriacao.current = null;
  }, [pacienteId, fase.fase, descartada, tentarAbrir, criacaoIncerta]);

  // A paginação NÃO confere `bloqueada` — ela trava escrita, não leitura — só formulário
  // aberto, conferência em curso e gravação, como na versão imperativa.
  function avancarPagina() {
    if (
      tarefaAberta ||
      formAberto !== null ||
      ocupadoBarreira ||
      gravando ||
      alterandoPublicacao ||
      fase.fase !== 'pronta'
    )
      return;
    cursoresAnterioresRef.current.push(fase.cursorAtual);
    consultar(fase.pagina.proximo_cursor ?? undefined);
  }

  function voltarPagina() {
    if (tarefaAberta || formAberto !== null || ocupadoBarreira || gravando || alterandoPublicacao)
      return;
    consultar(cursoresAnterioresRef.current.pop());
  }

  const fecharFormulario = useCallback(() => {
    descricaoInicial.current = undefined;
    avisarPendente.current(false);
    flushSync(() => definirFormAberto(null));
  }, []);

  const aoGravado = useCallback(
    async (eraNovo: boolean, salvo: boolean) => {
      descricaoInicial.current = undefined;
      const reserva = reservaEnviada.current;
      reservaEnviada.current = null;
      let conferirCriacao = eraNovo;
      if (eraNovo && reserva) {
        definirOcupadoBarreira(true);
        try {
          const ciclo = servicoAtual.current.ciclo;
          const { resultado_pendente: recibo } = await ciclo.consultar();
          // Apenas o envio desta tela, com sucesso explícito e o recibo da mesma reserva.
          if (
            recibo?.resultado === 'confirmada' &&
            recibo.reserva_id === reserva &&
            recibo.paciente_id.toLowerCase() === pacienteId.toLowerCase()
          ) {
            await ciclo.reconhecer();
            await ciclo.consultar();
            ciclo.liberar();
            conferirCriacao = false;
          }
        } catch (erro) {
          if (descartarAcesso(erro)) return;
          // A próxima criação exige a conferência normal da barreira.
        } finally {
          definirOcupadoBarreira(false);
        }
      }
      avisarPendente.current(false);
      if (salvo) avisarSalvo('Versão salva para a equipe. Confira os objetivos antes de validar.');
      flushSync(() => {
        definirFormAberto(null);
        if (conferirCriacao) definirCriacaoIncerta(true);
      });
      consultar();
    },
    [consultar, pacienteId, descartarAcesso],
  );

  const descartarEAbrirAtual = useCallback(() => {
    avisarPendente.current(false);
    cursoresAnterioresRef.current = [];
    flushSync(() => {
      definirFormAberto(null);
      definirBloqueada(false);
    });
    consultar();
  }, [consultar]);

  const aoLiberarBarreira = useCallback(
    (alvo?: CriacaoObjetivo) => {
      reservaModelo.current = undefined;
      flushSync(() => {
        definirCriacaoIncerta(false);
        definirBloqueada(false);
        // `ocupadoBarreira` foi levantado para o pai (`tentarAbrir`/paginação também
        // precisam dele) — ao contrário da versão com estado só local, ele NÃO some
        // sozinho quando `BarreiraPlano` desmonta por `criacaoIncerta` virar falso.
        definirOcupadoBarreira(false);
      });
      if (alvo) intencaoCriacao.current = { pacienteId, alvo };
      consultar();
    },
    [consultar, pacienteId],
  );

  const itens = fase.fase === 'pronta' ? fase.pagina.itens : [];
  const objetivos =
    ehFamilia || visao === 'todos'
      ? itens
      : itens.filter(({ objetivo }) => planoIndividual(objetivo, catalogo) === visao);

  const visiveis = objetivos === itens ? null : new Set(objetivos);

  const acaoOcupada =
    formAberto !== null || gravando || alterandoPublicacao || ocupadoBarreira || tarefaAberta;
  function montarObjetivo(alvo: CriacaoObjetivo, peloModelo = false) {
    if (ehFamilia || acaoOcupada || bloqueada) return false;
    if (guiado) mudarPasso('planejamento');
    if (criacaoIncerta) return iniciarBarreira.current?.(alvo) ?? false;
    return tentarAbrir(alvo, peloModelo);
  }

  function comModelos(conteudo: ReactElement, editor?: ReactElement) {
    return (
      <div className="grid min-w-0 gap-sistema-4">
        {guiado && fase.fase === 'pronta' ? (
          <>
            <JornadaPlano
              passo={passo}
              selecionar={(destino) => {
                if (acaoOcupada) return;
                definirAvisoPublicacao('');
                avisarSalvo('');
                selecionarVisao('todos');
                mudarPasso(destino);
              }}
              itens={itens}
              parcial={Boolean(fase.cursorAtual || fase.pagina.proximo_cursor)}
              ocupado={acaoOcupada}
              contexto={Boolean(contexto)}
              execucao={Boolean(execucao)}
            />
            <output
              className="empty:hidden text-corpo rounded-cartao bg-sistema-hoje p-sistema-3"
              ref={saidaPublicacao}
              tabIndex={-1}
            >
              {avisoPublicacao || salvo}
            </output>
            {passo === 'contexto' ? contexto : null}
            {passo === 'planejamento' && modelos && !formAberto ? (
              <div className="flex flex-wrap items-center gap-sistema-3">
                <Botao
                  peso="principal"
                  disabled={acaoOcupada || bloqueada}
                  aoAtivar={() => montarObjetivo('novo')}
                >
                  {itens.length ? 'Adicionar objetivo' : 'Montar o primeiro objetivo'}
                </Botao>
                <span className="text-meta text-sistema-texto-secundario">
                  Cada objetivo começa como rascunho da equipe.
                </span>
              </div>
            ) : null}
            {passo === 'validacao' && cursoresAnterioresRef.current.length ? (
              <Botao
                className="m-0 justify-self-start"
                peso="discreto"
                disabled={acaoOcupada}
                aoAtivar={voltarPagina}
              >
                Página anterior de objetivos
              </Botao>
            ) : null}
            {passo === 'validacao' && fase.pagina.proximo_cursor ? (
              <Botao
                className="m-0 justify-self-start"
                peso="discreto"
                disabled={acaoOcupada}
                aoAtivar={avancarPagina}
              >
                Próxima página de objetivos
              </Botao>
            ) : null}
            {passo === 'execucao' ? execucao : null}
            {passo === 'validacao' && (estadoPublicacaoIncerto || !primeiroPlano) ? (
              <Botao
                peso="secundario"
                className="m-0 justify-self-start"
                disabled={acaoOcupada}
                aoAtivar={() =>
                  void comPedidoPublicacao((signal) =>
                    revalidarPublicacao(fase.cursorAtual, signal),
                  )
                }
              >
                Conferir permissão de publicar
              </Botao>
            ) : null}
            {passo === 'validacao' && servico.compartilharObjetivo && !formAberto ? (
              <PublicacaoPlano
                key={pacienteId}
                previa={(registro) => <DadosObjetivo registro={registro} catalogo={catalogo} />}
                pacienteId={pacienteId}
                itens={itens}
                servico={servico}
                ocupado={acaoOcupada || bloqueada}
                aoOcupar={definirAlterandoPublicacao}
                aoAtualizar={(mensagem: string) =>
                  void comPedidoPublicacao((signal) =>
                    revalidarPublicacao(fase.cursorAtual, signal, mensagem),
                  )
                }
                descartarAcesso={descartarAcesso}
                primeiroPlano={primeiroPlano}
                temMais={Boolean(fase.cursorAtual || fase.pagina.proximo_cursor)}
              />
            ) : null}
            {(passo === 'validacao' || passo === 'reavaliacao') && prepararDevolutiva ? (
              <Botao
                className="m-0 justify-self-start"
                peso="secundario"
                disabled={acaoOcupada}
                aoAtivar={prepararDevolutiva}
              >
                Preparar devolutiva
              </Botao>
            ) : null}
          </>
        ) : null}
        {guiado ? editor : null}
        {!ehFamilia &&
        (!guiado || passo === 'planejamento' || passo === 'reavaliacao') &&
        fase.fase === 'pronta' &&
        (itens.length || visao !== 'todos') ? (
          <PlanosIndividuais
            itens={itens}
            catalogo={catalogo}
            visao={visao}
            selecionar={selecionarVisao}
            parcial={Boolean(fase.cursorAtual || fase.pagina.proximo_cursor)}
            bloqueado={acaoOcupada}
          />
        ) : null}
        {fase.fase === 'pronta' && (!guiado || passo === 'validacao') ? (
          <RelatorioPlanoFamilia
            itens={itens}
            parcial={Boolean(fase.cursorAtual || fase.pagina.proximo_cursor)}
            familia={ehFamilia}
            pacienteId={pacienteId}
            servico={servico}
            perder={acessoPerdido}
          />
        ) : null}
        {modelos &&
        !ehFamilia &&
        (!guiado || passo === 'planejamento' || passo === 'reavaliacao') &&
        fase.fase === 'pronta' ? (
          <PanoramaPlano
            key={pacienteId}
            api={modelos.api}
            pacienteId={pacienteId}
            mostrarEquipe={modelos.mostrarEquipe}
            abrirMontagem={guiado ? undefined : () => montarObjetivo('novo')}
            ocupado={acaoOcupada || bloqueada}
            revisar={(item) => tentarAbrir(item)}
            itens={objetivos}
            visao={visao}
            catalogo={catalogo}
            parcial={Boolean(fase.cursorAtual || fase.pagina.proximo_cursor)}
            perder={descartarAcesso}
          />
        ) : null}
        <div
          className={guiado && passo !== 'planejamento' ? 'hidden' : 'grid min-w-0 gap-sistema-3'}
        >
          {modelos && !ehFamilia ? (
            <RevisaoPlanoAssincrona
              api={modelos.api}
              pacienteId={pacienteId}
              nomeDoUsuario={nomeDoUsuario}
              aoConsultar={atualizarAplicacaoDeModelo}
            />
          ) : null}
          {podeAplicar && modelos && !ehFamilia ? (
            <AplicarModeloPlano
              api={modelos.api}
              pacienteId={pacienteId}
              objetivoAberto={acaoOcupada || !!reservaModelo.current || bloqueada}
              abrirObjetivo={(sugestao, confirmada) =>
                fase.fase === 'pronta' && montarObjetivo({ sugestao, confirmada }, true)
              }
              aoAlterarTarefa={definirTarefaAberta}
              comporTarefa={modelos.comporTarefa}
            />
          ) : null}
        </div>
        <div
          className={
            guiado &&
            fase.fase === 'pronta' &&
            passo !== 'planejamento' &&
            passo !== 'reavaliacao' &&
            passo !== 'execucao'
              ? 'hidden'
              : 'grid min-w-0 gap-sistema-4'
          }
        >
          {!guiado ? editor : null}
          {conteudo}
        </div>
      </div>
    );
  }

  if (descartada) return null;

  if (fase.fase === 'carregando') {
    const painel = (
      <div className="grid min-w-0 gap-4">
        <Esqueleto ocupado />
        {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho que as provas procuram. */}
        <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
          Carregando plano de cuidado…
        </p>
      </div>
    );
    return fase.revalidarPublicacao ? painel : comModelos(painel);
  }

  if (fase.fase === 'erro') {
    const painel = (
      <div className="grid min-w-0 justify-items-start gap-4">
        {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
        <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
          {mensagemFalha(fase.erro)}
        </p>
        <Botao
          className="m-0 justify-self-start"
          peso="secundario"
          aoAtivar={() => {
            if (fase.revalidarPublicacao)
              void comPedidoPublicacao((signal) => revalidarPublicacao(fase.cursor, signal));
            else consultar(fase.cursor);
          }}
        >
          Tentar novamente
        </Botao>
      </div>
    );
    return fase.revalidarPublicacao ? painel : comModelos(painel);
  }

  const { pagina } = fase;
  let vazio = 'Nenhum objetivo nesta página.';
  if (visao === '') vazio = 'Todos os objetivos desta página já têm plano.';
  if (visao === 'PTI' || visao === 'PFI') vazio = `Nenhum objetivo do ${visao} nesta página.`;

  const servicoComumItem = {
    aprovarObjetivo: guiado && servico.compartilharObjetivo ? undefined : servico.aprovarObjetivo,
    consultarObjetivos: servico.consultarObjetivos,
    consultarHistorico: servico.consultarHistorico,
  };
  const servicoComumForm = {
    consultarObjetivos: servico.consultarObjetivos,
    revisarObjetivo: servico.revisarObjetivo,
    ciclo: servico.ciclo,
  };

  return comModelos(
    <section className="grid min-w-0 gap-sistema-4 lateral:gap-sistema-5">
      {!guiado ? (
        <h2 className="m-0 scroll-mt-24 font-sans text-secao">
          {modelos && !ehFamilia ? 'Objetivos e responsáveis' : 'Plano de cuidado'}
        </h2>
      ) : null}
      {!guiado ? (
        <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">
          {ehFamilia
            ? 'Confira o que foi combinado e quando a equipe vai rever cada objetivo.'
            : 'Defina a mudança desejada, quem vai acompanhá-la e como medir o resultado. Para ajustar uma meta existente, escolha Revisar objetivo.'}
        </p>
      ) : null}

      {!objetivos.length ? (
        <EstadoVazio
          titulo={vazio}
          texto={
            visao !== 'todos' && itens.length
              ? 'Selecione “Todos” para ver os demais objetivos desta página.'
              : undefined
          }
        />
      ) : null}
      {!guiado &&
      primeiroPlano?.estado === 'disponivel' &&
      primeiroPlano.pode_publicar &&
      servico.prepararPrimeiroCompartilhamento ? (
        <Botao
          peso="secundario"
          className="m-0 justify-self-start"
          disabled={acaoOcupada}
          aoAtivar={() => void alterarPublicacao()}
        >
          Preparar primeiro compartilhamento
        </Botao>
      ) : null}
      {!guiado ? (
        <output ref={saidaPublicacao} tabIndex={-1} className="text-corpo empty:hidden">
          {avisoPublicacao}
        </output>
      ) : null}
      {estadoPublicacaoIncerto && !guiado ? (
        <Botao
          peso="secundario"
          className="m-0 justify-self-start"
          disabled={acaoOcupada}
          aoAtivar={() =>
            void comPedidoPublicacao((signal) => revalidarPublicacao(fase.cursorAtual, signal))
          }
        >
          Confirmar permissão de publicar
        </Botao>
      ) : null}

      <div className="grid min-w-0 gap-4">
        {/* Manter o cartão montado preserva o resultado da aprovação durante a troca de plano. */}
        {itens.map((registro) =>
          ehFamilia ? (
            <article key={registro.objetivo_id} className={cartaoObjetivo}>
              <h3 className={classeTituloObjetivo}>
                {rotuloExibicao(registro.objetivo.descricao)}
              </h3>
              <MarcaEstado>{estadoParaFamilia[registro.objetivo.estado]}</MarcaEstado>
              <p className="m-0 text-meta">Área · {rotuloExibicao(registro.objetivo.area)}</p>
              <MarcosFamilia objetivo={registro.objetivo} />
              <p className="m-0">
                Quem acompanha · {campoInformado(registro.objetivo.responsavel) || 'A definir'}
              </p>
              {Object.keys(registro.objetivo.camposExtras ?? {}).length ? (
                <div className="grid min-w-0 gap-sistema-1">
                  <strong>O que mais ficou combinado?</strong>
                  <ul className="m-0 grid gap-sistema-1 pl-sistema-4">
                    {Object.entries(registro.objetivo.camposExtras ?? {}).map(([id, valor]) => (
                      <li className="wrap-anywhere" key={id}>
                        {valor === 'PTI'
                          ? 'Plano terapêutico (PTI)'
                          : valor === 'PFI'
                            ? 'Plano funcional (PFI)'
                            : rotuloExibicao(valor)}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </article>
          ) : (
            <ItemObjetivo
              key={registro.objetivo_id}
              oculto={Boolean(visiveis && !visiveis.has(registro))}
              pacienteId={pacienteId}
              registro={registro}
              catalogo={catalogo}
              nomeDoUsuario={nomeDoUsuario}
              servico={servicoComumItem}
              descartarAcesso={descartarAcesso}
              onAbrir={() => tentarAbrir(registro)}
              tarefaAberta={tarefaAberta}
              acaoTarefa={
                modelos ? (
                  <TarefaDoObjetivo
                    registro={registro}
                    catalogo={catalogo}
                    compor={modelos.comporTarefa}
                    aoAlterar={definirTarefaAberta}
                    bloqueado={acaoOcupada || bloqueada}
                  />
                ) : undefined
              }
              aoCompartilhar={
                !guiado &&
                primeiroPlano?.estado === 'preparando' &&
                primeiroPlano.pode_publicar &&
                servico.compartilharObjetivo
                  ? () => void alterarPublicacao(registro)
                  : undefined
              }
              compartilhamentoOcupado={acaoOcupada}
            />
          ),
        )}
      </div>

      {cursoresAnterioresRef.current.length && !(guiado && passo === 'validacao') ? (
        <Botao className="m-0 justify-self-start" peso="discreto" aoAtivar={voltarPagina}>
          Página anterior de objetivos
        </Botao>
      ) : null}
      {pagina.proximo_cursor && !(guiado && passo === 'validacao') ? (
        <Botao className="m-0 justify-self-start" peso="discreto" aoAtivar={avancarPagina}>
          Próxima página de objetivos
        </Botao>
      ) : null}
    </section>,
    <>
      {criacaoIncerta && !ehFamilia && (!guiado || passo === 'planejamento') ? (
        <BarreiraPlano
          direta={Boolean(modelos || guiado) && !bloqueada}
          ciclo={servico.ciclo}
          iniciar={iniciarBarreira}
          pacienteId={pacienteId}
          descartarAcesso={descartarAcesso}
          formAberto={formAberto !== null || tarefaAberta || alterandoPublicacao}
          ocupado={ocupadoBarreira}
          definirOcupado={definirOcupadoBarreira}
          aoLiberar={aoLiberarBarreira}
          aoResolverModelo={resolverModelo}
        />
      ) : null}

      {ehFamilia || (guiado && passo !== 'planejamento') ? null : (
        <>
          {guiado && modelos ? null : (
            <Botao
              className="m-0 justify-self-start"
              peso="principal"
              disabled={(!modelos && !guiado && criacaoIncerta) || acaoOcupada || bloqueada}
              aoAtivar={() => montarObjetivo('novo')}
            >
              Adicionar objetivo
            </Botao>
          )}
          {formAberto !== null ? (
            <FormularioObjetivo
              pacienteId={pacienteId}
              atual={
                typeof formAberto === 'object' && 'objetivo' in formAberto ? formAberto : undefined
              }
              sugestao={
                typeof formAberto === 'object' && 'sugestao' in formAberto
                  ? formAberto.sugestao
                  : undefined
              }
              necessidadeInicial={formAberto === 'novo' ? descricaoInicial.current : undefined}
              focarAoAbrir={focarAoAbrir.current || guiado}
              catalogo={catalogo}
              servico={servicoComumForm}
              descartarAcesso={descartarAcesso}
              aoFechar={fecharFormulario}
              aoDescartarEAbrirAtual={descartarEAbrirAtual}
              aoGravado={(eraNovo, salvo) => {
                if (eraNovo && typeof formAberto === 'object' && 'confirmada' in formAberto)
                  formAberto.confirmada();
                if (eraNovo) reservaModelo.current = undefined;
                void aoGravado(eraNovo, salvo);
              }}
              aoBloquear={definirBloqueada}
              aoCriacaoIncerta={() => {
                reservaEnviada.current = null;
                definirCriacaoIncerta(true);
              }}
              aoReservar={(id) => {
                reservaEnviada.current = id;
                if (formAberto && typeof formAberto === 'object' && 'confirmada' in formAberto)
                  reservaModelo.current = { id, confirmada: formAberto.confirmada };
              }}
              aoGravandoMudou={definirGravando}
              aoAlterado={() => avisarPendente.current(true)}
            />
          ) : null}
        </>
      )}
    </>,
  );
}
