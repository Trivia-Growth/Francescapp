import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import type {
  CampoExtraCatalogoGeneralizado,
  VisibilidadeCampoExtra,
} from '../packages/contracts/src/campo-extra-catalogo.ts';
import {
  CAMPOS_FICHA_PLANTAO,
  excedeLimiteConteudoFicha,
  LIMITE_PENDENCIAS_FICHA as LIMITE_PENDENCIAS,
  LIMITE_TEXTO_FICHA as LIMITE_TEXTO,
  MENSAGEM_LIMITE_FICHA,
  type CampoDeFabrica,
  type ConteudoFichaPlantao,
  type FonteInformacao,
  type RespostaPlantao,
  type SnapshotModeloFicha,
  type SubmissaoFichaPlantao,
} from '../packages/contracts/src/ficha-plantao.ts';
import type {
  FichaPlantaoProjetada,
  PendenciaPlantaoHttp,
} from '../packages/contracts/src/ficha-plantao-http.ts';
import type { PapelDeclarado } from '../packages/contracts/src/papel-declarado.ts';
import type { Turno } from '../packages/contracts/src/turno.ts';
import { FalhaApi, resultadoIncerto } from './api.ts';
import { Botao } from './componentes/ui/botao.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import './estilos/tema.css';
import type {
  ServicoEstadoEmocional,
  ServicoModeloFormulario,
  ServicoPapelDeclarado,
} from './servico-catalogo-administrado-http.ts';
import type { ServicoFichaPlantao } from './servico-ficha-plantao-http.ts';
import { Formulario, valorDe } from './telas/formulario.js';
import {
  CampoTurno,
  EstadoTurno,
  SelecaoTurno,
  dataLocalTurno,
  instanteTurno,
  usarProtocoloTurno,
} from './turno-execucao-campos.js';

const EXEMPLOS: Partial<Record<CampoDeFabrica, string>> = {
  rotina: 'Ex.: Acordou às 8h e precisou de ajuda para se vestir.',
  atividades: 'Ex.: Fez uma caminhada curta depois do almoço.',
  alimentacao: 'Ex.: Almoçou bem e bebeu um copo de água.',
  medicacao: 'Ex.: Relatou ter tomado a medicação habitual pela manhã.',
  intercorrencias: 'Ex.: Queixou-se de náusea após o almoço.',
  observacoes: 'Ex.: Preferiu ficar em um local mais silencioso.',
  encaminhamentos: 'Ex.: Informei à coordenação sobre a queixa.',
};

const FONTES: readonly { valor: FonteInformacao; rotulo: string }[] = [
  { valor: 'observacao_direta', rotulo: 'Observei diretamente' },
  { valor: 'relato_paciente', rotulo: 'Relato da pessoa acompanhada' },
  { valor: 'relato_familiar', rotulo: 'Relato de familiar' },
  { valor: 'documento', rotulo: 'Documento' },
];

const VISIBILIDADES: readonly { valor: RespostaPlantao['visibilidade']; rotulo: string }[] = [
  { valor: 'interna', rotulo: 'Nota interna da equipe' },
  { valor: 'compartilhavel', rotulo: 'Marcada para compartilhar com a família' },
];

const PERIODOS = [
  { valor: 'diurno', rotulo: 'Diurno' },
  { valor: 'noturno', rotulo: 'Noturno' },
] as const;

const DECLARACAO = [
  { valor: 'nao', rotulo: 'Não' },
  { valor: 'sim', rotulo: 'Sim — declarar a janela real que cumpri' },
] as const;

function rotuloVisibilidade(valor: VisibilidadeCampoExtra): string {
  return valor === 'compartilhavel'
    ? 'Marcada como compartilhável com a família.'
    : 'Nota interna da equipe. A família não lê este campo.';
}

export type ServicosFichaPlantao = {
  ficha: ServicoFichaPlantao;
  modelo: ServicoModeloFormulario;
  papeis: ServicoPapelDeclarado;
  estados: ServicoEstadoEmocional;
};

type Opcoes = {
  pacienteId: string;
  nomeCaso?: string;
  aoPublicar?(): Promise<unknown>;
  turno: Turno | null;
  acessoPerdido(erro: unknown): void;
  alteracaoPendente?(valor: boolean): void;
};

/** Limites do contrato, aplicados no próprio controle: a tela não pode aceitar — nem
 * oferecer — valor que ela mesma vai recusar depois, porque a recusa chegaria à pessoa como
 * um "serviço indisponível" enganoso em vez de um erro legível. */
const LIMITE_ROTULO = 80;

type Carregada = {
  modelo: CampoExtraCatalogoGeneralizado[];
  estados: string[];
  autorNome: string | null;
  revisaoRascunho: string | null;
  motivo: string;
  catalogoEstadosDisponivel: boolean;
  papeis: PapelDeclarado[] | null;
  publicada: FichaPlantaoProjetada | null;
  pendencias: PendenciaPlantaoHttp[];
  rascunho: ConteudoFichaPlantao | null;
};
type Tentativa = { entrada: SubmissaoFichaPlantao; chave: string };
type ConflitoDeEdicao = { remoto: Carregada; local: ConteudoFichaPlantao; motivo: string };

function itensParaComparar(dados: Carregada, conteudo: ConteudoFichaPlantao | null) {
  const mostraResposta = (resposta?: RespostaPlantao | null) =>
    resposta
      ? `${resposta.texto}
${FONTES.find(({ valor }) => valor === resposta.fonte)?.rotulo} · ${rotuloVisibilidade(resposta.visibilidade)}`
      : '';
  const mapa = new Map<string, { rotulo: string; texto: string }>();
  const item = (id: string, rotulo: string, texto?: string) => {
    if (texto) mapa.set(id, { rotulo, texto });
  };
  const ficha = dados.publicada;
  const c = conteudo ?? ficha;
  item('periodo', 'Plantão', PERIODOS.find(({ valor }) => valor === c?.periodo)?.rotulo);
  item('papel', 'Papel declarado', c?.papel_declarado ?? undefined);
  item(
    'estado',
    'Estado emocional',
    conteudo ? conteudo.estado_emocional?.estado : (ficha?.estado_emocional ?? undefined),
  );
  const janela = c?.janela_declarada;
  if (janela) {
    const { inicio, fim } = janela;
    item('janela', 'Janela real', `${horarioDaJanela(inicio)} a ${horarioDaJanela(fim)}`);
  }
  item('atividades', 'Atividades', mostraResposta(c?.atividades));
  item('observacoes', 'Observações', mostraResposta(c?.observacoes));
  for (const resposta of c?.respostas ?? []) {
    const rotulo = dados.modelo.find(({ campo_id }) => campo_id === resposta.campo_id)?.nome;
    item(resposta.campo_id, rotulo ?? 'Campo removido do modelo', mostraResposta(resposta));
  }
  for (const [indice, pendencia] of dados.pendencias.entries()) {
    item(pendencia.pendencia_id, `Pendência publicada ${indice + 1}`, mostraResposta(pendencia));
  }
  for (const [indice, pendencia] of (conteudo?.pendencias ?? []).entries()) {
    item(pendencia.pendencia_id, `Pendência ${indice + 1}`, mostraResposta(pendencia.conteudo));
  }
  return mapa;
}

const chaveDe = (campo: CampoExtraCatalogoGeneralizado): CampoDeFabrica | null =>
  CAMPOS_FICHA_PLANTAO[campo.campo_id as keyof typeof CAMPOS_FICHA_PLANTAO] ?? null;

/** A resposta que o formulário mostra para um campo: o rascunho do servidor, quando há, por
 *  cima do que foi publicado. */
function respostaInicial(
  campo: CampoExtraCatalogoGeneralizado,
  chave: CampoDeFabrica | null,
  dados: Carregada,
): RespostaPlantao | null {
  const { publicada, rascunho } = dados;
  if (chave === 'atividades')
    return (rascunho ? rascunho.atividades : publicada?.atividades) ?? null;
  if (chave === 'observacoes')
    return (rascunho ? rascunho.observacoes : publicada?.observacoes) ?? null;
  if (chave !== 'estado_emocional' && chave !== 'pendencias')
    return (
      (rascunho ? rascunho.respostas : publicada?.respostas)?.find(
        (item) => item.campo_id === campo.campo_id,
      ) ?? null
    );
  return null;
}

function manterPendenciasLocais(
  conteudo: ConteudoFichaPlantao,
  publicadas: PendenciaPlantaoHttp[],
) {
  if (!conteudo.pendencias?.length) return conteudo;
  const porId = new Map(publicadas.map((pendencia) => [pendencia.pendencia_id, pendencia]));
  const pendencias = conteudo.pendencias.flatMap((local) => {
    const publicada = porId.get(local.pendencia_id);
    if (!publicada) return [local];
    const resposta = local.conteudo;
    if (
      resposta.texto === publicada.texto &&
      resposta.fonte === publicada.fonte &&
      resposta.visibilidade === publicada.visibilidade
    )
      return [];
    return [{ ...local, pendencia_id: crypto.randomUUID() }];
  });
  return { ...conteudo, pendencias };
}

/** Leitura única do formulário, usada pelo rascunho e pela publicação. */
function coletar(formulario: HTMLFormElement, dados: Carregada, publicar = false) {
  const { modelo, rascunho } = dados;
  const ativos = modelo.filter((campo) => campo.ativo);
  const conteudo: ConteudoFichaPlantao = {};
  const periodo = valorDe(formulario, 'periodo');
  if (periodo === 'diurno' || periodo === 'noturno') conteudo.periodo = periodo;
  const papel = valorDe(formulario, 'papel');
  if (papel) conteudo.papel_declarado = papel;
  if (valorDe(formulario, 'declarar') === 'sim') {
    const inicio = valorDe(formulario, 'janela_inicio');
    const fim = valorDe(formulario, 'janela_fim');
    if (publicar && (!inicio || !fim))
      throw new Error('Informe o início e o fim da janela declarada.');
    if (inicio && fim)
      conteudo.janela_declarada = { inicio: instanteTurno(inicio), fim: instanteTurno(fim) };
  }
  const escritas: NonNullable<ConteudoFichaPlantao['pendencias']> = [];
  const acrescentadas: NonNullable<ConteudoFichaPlantao['respostas']> = [];
  if (!publicar && rascunho) {
    const campos = new Set(ativos.map(({ campo_id }) => campo_id));
    const nativos = new Set(ativos.map(chaveDe));
    acrescentadas.push(
      ...(rascunho.respostas ?? []).filter(({ campo_id }) => !campos.has(campo_id)),
    );
    if (!nativos.has('atividades') && rascunho.atividades)
      conteudo.atividades = rascunho.atividades;
    if (!nativos.has('observacoes') && rascunho.observacoes)
      conteudo.observacoes = rascunho.observacoes;
    if (!nativos.has('estado_emocional') && rascunho.estado_emocional)
      conteudo.estado_emocional = rascunho.estado_emocional;
    if (!nativos.has('pendencias')) escritas.push(...(rascunho.pendencias ?? []));
  }
  for (const campo of ativos) {
    const chave = chaveDe(campo);
    const ler = (id: string) => ({
      texto: valorDe(formulario, `texto-${id}`).trim(),
      fonte: (valorDe(formulario, `fonte-${id}`) || 'observacao_direta') as FonteInformacao,
      visibilidade: (valorDe(formulario, `visibilidade-${id}`) ||
        campo.visibilidade) as RespostaPlantao['visibilidade'],
    });
    if (chave === 'pendencias') {
      for (const controle of formulario.querySelectorAll<HTMLInputElement>(
        'input[name="pendencia-id"]',
      )) {
        const detalhe = ler(controle.value);
        if (detalhe.texto) escritas.push({ pendencia_id: controle.value, conteudo: detalhe });
      }
      if (publicar && campo.obrigatorio && !escritas.length && !dados.pendencias.length)
        throw new Error(`Preencha o campo obrigatório: ${campo.nome}.`);
      continue;
    }
    if (chave === 'estado_emocional') {
      const estado =
        formulario.querySelector<HTMLInputElement>('input[name="estado-emocional"]:checked')
          ?.value ?? valorDe(formulario, 'estado-anterior');
      if (publicar && campo.obrigatorio && !estado)
        throw new Error(`Preencha o campo obrigatório: ${campo.nome}.`);
      if (estado && (!publicar || estado !== dados.publicada?.estado_emocional)) {
        conteudo.estado_emocional = {
          estado,
          instante_ocorrencia:
            rascunho?.estado_emocional?.estado === estado
              ? rascunho.estado_emocional.instante_ocorrencia
              : new Date().toISOString(),
        };
      }
      continue;
    }
    const detalhe = ler(campo.campo_id);
    if (publicar && campo.obrigatorio && !detalhe.texto)
      throw new Error(`Preencha o campo obrigatório: ${campo.nome}.`);
    if (!detalhe.texto) continue;
    if (chave === 'atividades') conteudo.atividades = detalhe;
    else if (chave === 'observacoes') conteudo.observacoes = detalhe;
    else acrescentadas.push({ campo_id: campo.campo_id, ...detalhe });
  }
  if (escritas.length) conteudo.pendencias = escritas;
  if (acrescentadas.length) conteudo.respostas = acrescentadas;
  return conteudo;
}

const classeGrupo = 'm-0 grid min-w-0 gap-sistema-3 border-0 p-0';
const classeLegenda = 'mb-sistema-3 p-0 wrap-anywhere text-controle';
const classeTexto = 'm-0 max-w-[68ch]';
const formatoJanela = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
const horarioDaJanela = (instante: string) => formatoJanela.format(new Date(instante));

function Grupo({ legenda, children }: { legenda: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-superficie border border-sistema-divisor bg-sistema-superficie p-sistema-4 sm:p-sistema-5">
      <fieldset className={classeGrupo}>
        <legend className={classeLegenda}>{legenda}</legend>
        {children}
      </fieldset>
    </div>
  );
}

function Resposta({
  campo,
  valor,
  longo,
  id = campo.campo_id,
  rotulo = campo.nome,
  placeholder,
}: {
  campo: CampoExtraCatalogoGeneralizado;
  valor: RespostaPlantao | null;
  longo: boolean;
  id?: string;
  rotulo?: string;
  placeholder?: string;
}) {
  return (
    <div className="grid min-w-0 gap-sistema-2">
      <CampoTurno
        rotulo={rotulo}
        nome={`texto-${id}`}
        longo={longo}
        linhas={2}
        obrigatorio={campo.obrigatorio && id === campo.campo_id}
        maxLength={LIMITE_TEXTO}
        placeholder={placeholder}
        valor={valor?.texto ?? ''}
      />
      <details className="min-w-0 text-(length:--texto-1) text-texto-suave">
        <summary className="min-h-11 cursor-pointer py-3">Fonte e visibilidade</summary>
        <div className="grid min-w-0 gap-sistema-3">
          <SelecaoTurno
            rotulo="De onde veio a informação"
            nome={`fonte-${id}`}
            opcoes={FONTES}
            valor={valor?.fonte ?? 'observacao_direta'}
          />
          <SelecaoTurno
            rotulo="Quem pode ler"
            nome={`visibilidade-${id}`}
            opcoes={VISIBILIDADES}
            valor={valor?.visibilidade ?? campo.visibilidade}
          />
        </div>
      </details>
    </div>
  );
}

export function FichaPlantao({
  servicos,
  pacienteId,
  nomeCaso,
  aoPublicar,
  turno,
  acessoPerdido,
  alteracaoPendente,
}: Opcoes & { servicos: ServicosFichaPlantao }) {
  const { viva, ocupadaRef, ocupada, definirOcupada, perdida, falha, status, definirStatus } =
    usarProtocoloTurno('Carregando a ficha do plantão…', acessoPerdido);
  const turnoId = turno?.turno_id;
  const turnoAberto = turno?.situacao === 'aberto';
  const pendente = useRef(alteracaoPendente);
  pendente.current = alteracaoPendente;
  const [dados, definirDados] = useState<Carregada | null>(null);
  const dadosRef = useRef<Carregada | null>(null);
  const [geracao, definirGeracao] = useState(0);
  const [carregando, definirCarregando] = useState(false);
  const [retro, definirRetro] = useState(false);
  const [historica, definirHistorica] = useState<Carregada | null>(null);
  const conflitoRef = useRef<ConflitoDeEdicao | null>(null);
  const [conflito, mostrarConflito] = useState<ConflitoDeEdicao | null>(null);
  const definirConflito = useCallback((valor: ConflitoDeEdicao | null) => {
    conflitoRef.current = valor;
    mostrarConflito(valor);
  }, []);
  const formularioRef = useRef<HTMLDivElement>(null);
  const timerRascunho = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const salvando = useRef<Promise<void> | null>(null);
  const edicao = useRef(0);
  const confirmada = useRef(0);
  const tentativaRef = useRef<Tentativa | null>(null);
  const [tentativa, espelharTentativa] = useState<Tentativa | null>(null);
  const definirTentativa = useCallback((valor: Tentativa | null) => {
    tentativaRef.current = valor;
    espelharTentativa(valor ? { ...valor } : null);
  }, []);

  const aplicarFicha = useCallback((carregada: Carregada) => {
    dadosRef.current = carregada;
    definirDados(carregada);
    definirHistorica(null);
    definirRetro(Boolean(carregada.rascunho?.janela_declarada));
    definirGeracao((anterior) => anterior + 1);
  }, []);

  const carregar = useCallback(async () => {
    if (!viva() || ocupadaRef.current || tentativaRef.current || conflitoRef.current || !turnoId)
      return;
    await salvando.current;
    if (!viva() || ocupadaRef.current || tentativaRef.current) return;
    const atuais = dadosRef.current;
    const alvo = formularioRef.current?.querySelector('form');
    const preservarEdicao = Boolean(atuais && alvo && edicao.current !== confirmada.current);
    clearTimeout(timerRascunho.current);
    const edicaoLocal = atuais && alvo && preservarEdicao ? coletar(alvo, atuais) : null;
    const motivo = alvo && preservarEdicao ? valorDe(alvo, 'motivo') : '';
    definirOcupada(true);
    definirCarregando(true);
    definirStatus('Carregando a ficha do plantão…');
    try {
      const [modelo, papeis, estados, resultado, rascunho] = await Promise.all([
        servicos.modelo.consultar(),
        servicos.papeis.consultar().catch((erro: unknown) => {
          if (erro instanceof FalhaApi && erro.codigo === 'nao_autenticado') throw erro;
          return null;
        }),
        servicos.estados.consultar().catch((erro: unknown) => {
          if (erro instanceof FalhaApi && erro.codigo === 'nao_autenticado') throw erro;
          return null;
        }),
        servicos.ficha.consultar(pacienteId, turnoId),
        servicos.ficha.consultarRascunho(pacienteId, turnoId),
      ]);
      if (!viva()) return;
      const carregada: Carregada = {
        modelo,
        papeis,
        estados: estados?.filter((item) => item.ativo).map((item) => item.estado) ?? [],
        catalogoEstadosDisponivel: estados !== null,
        autorNome: resultado.autor_nome ?? null,
        publicada: resultado.ficha,
        pendencias: resultado.pendencias,
        revisaoRascunho: rascunho?.revisao ?? null,
        rascunho: rascunho?.conteudo ?? null,
        motivo: '',
      };
      if (
        atuais &&
        edicaoLocal &&
        (carregada.revisaoRascunho !== atuais.revisaoRascunho ||
          carregada.publicada?.versao !== atuais.publicada?.versao)
      ) {
        definirConflito({ remoto: carregada, local: edicaoLocal, motivo });
        definirStatus('Há duas versões da ficha. Compare e escolha antes de continuar.');
        return;
      }
      aplicarFicha(edicaoLocal ? { ...carregada, rascunho: edicaoLocal, motivo } : carregada);
      definirStatus(
        preservarEdicao
          ? 'Versão e modelo atualizados. Suas edições continuam na ficha. Confira os campos e guarde o rascunho.'
          : rascunho
            ? `Rascunho não publicado recuperado, guardado em ${new Date(rascunho.atualizado_em).toLocaleString('pt-BR')}. Nada foi publicado nesse intervalo.`
            : resultado.ficha
              ? turnoAberto
                ? 'Ficha publicada carregada. Qualquer correção cria uma versão nova com motivo.'
                : 'Ficha publicada neste plantão. Consulta somente leitura.'
              : turnoAberto
                ? 'Ficha em branco. Nada foi publicado neste plantão ainda.'
                : 'Nenhuma ficha publicada neste plantão.',
      );
    } catch (erro) {
      falha(erro);
    } finally {
      definirCarregando(false);
      definirOcupada(false);
    }
  }, [
    viva,
    ocupadaRef,
    turnoId,
    turnoAberto,
    definirOcupada,
    definirStatus,
    definirConflito,
    aplicarFicha,
    servicos,
    pacienteId,
    falha,
  ]);

  const salvarRascunho = useCallback(
    async function salvar(forcar = false): Promise<void> {
      clearTimeout(timerRascunho.current);
      if (salvando.current) {
        await salvando.current;
        if (edicao.current !== confirmada.current) await salvar(forcar);
        return;
      }
      const atuais = dadosRef.current;
      const alvo = formularioRef.current?.querySelector('form');
      if (
        !viva() ||
        ocupadaRef.current ||
        tentativaRef.current ||
        conflitoRef.current ||
        !turnoAberto ||
        !turnoId ||
        !atuais ||
        !alvo
      )
        return;
      const revisao = edicao.current;
      if (!forcar && confirmada.current === revisao) return;
      const conteudo = coletar(alvo, atuais);
      if (excedeLimiteConteudoFicha(conteudo)) {
        definirStatus(MENSAGEM_LIMITE_FICHA);
        return;
      }
      definirStatus('Salvando rascunho…');
      const pedido = (async () => {
        try {
          const salvo = await servicos.ficha.salvarRascunho(pacienteId, turnoId, conteudo, {
            revisao: atuais.revisaoRascunho,
            versaoFicha: atuais.publicada?.versao ?? 0,
          });
          atuais.revisaoRascunho = salvo?.revisao ?? null;

          if (!viva() || revisao !== edicao.current) return;
          confirmada.current = revisao;
          pendente.current?.(false);
          definirStatus('Rascunho salvo.');
        } catch (erro) {
          falha(erro);
          if (erro instanceof FalhaApi && erro.codigo === 'conflito_versao')
            definirStatus(
              'O rascunho mudou em outra aba. Recarregue a ficha para atualizar a versão e manter suas edições nesta aba.',
            );
        }
      })();
      salvando.current = pedido;
      try {
        await pedido;
      } finally {
        salvando.current = null;
      }
    },
    [definirStatus, falha, ocupadaRef, pacienteId, servicos, turnoId, turnoAberto, viva],
  );

  function agendarRascunho() {
    edicao.current += 1;
    pendente.current?.(true);
    definirStatus('Alterações por salvar…');
    clearTimeout(timerRascunho.current);
    timerRascunho.current = setTimeout(() => void salvarRascunho(), 700);
  }

  useEffect(() => {
    const salvarAoOcultar = () => {
      if (document.visibilityState === 'hidden') void salvarRascunho();
    };
    document.addEventListener('visibilitychange', salvarAoOcultar);
    return () => {
      document.removeEventListener('visibilitychange', salvarAoOcultar);
      clearTimeout(timerRascunho.current);
    };
  }, [salvarRascunho]);

  async function publicarFicha(alvo: HTMLFormElement | null, repetindo = false) {
    const atuais = dadosRef.current;
    if (
      !viva() ||
      ocupadaRef.current ||
      conflitoRef.current ||
      (!repetindo && !turnoAberto) ||
      !turno ||
      !atuais
    )
      return;
    if (!repetindo && tentativaRef.current) return;
    let enviada = tentativaRef.current;
    let conteudoLocal: ConteudoFichaPlantao | undefined;
    let publicacaoEnviada = false;
    if (!repetindo) {
      if (!alvo) return;
      try {
        conteudoLocal = coletar(alvo, atuais);
        const conteudo = coletar(alvo, atuais, true);
        if (excedeLimiteConteudoFicha(conteudo) || excedeLimiteConteudoFicha(conteudoLocal)) {
          definirStatus(MENSAGEM_LIMITE_FICHA);
          return;
        }
        const versaoEsperada = atuais.publicada?.versao ?? 0;
        const motivo = valorDe(alvo, 'motivo').trim();
        if (versaoEsperada > 0 && !motivo) {
          definirStatus('A correção de ficha publicada exige motivo. Nada foi alterado.');
          return;
        }
        enviada = {
          chave: crypto.randomUUID(),
          entrada: {
            turno_id: turno.turno_id,
            registro_id: turno.turno_id,
            versao_esperada: versaoEsperada,
            conteudo,
            campos_extras_catalogo: Object.fromEntries(
              atuais.modelo.map((campo) => [campo.campo_id.toLowerCase(), campo.versao]),
            ),
            rascunho_esperado: atuais.revisaoRascunho,
            ...(versaoEsperada > 0 ? { motivo } : {}),
          },
        };
      } catch (erro) {
        definirStatus(erro instanceof Error ? erro.message : 'Confira os campos da ficha.');
        return;
      }
    }
    if (!enviada) return;
    definirOcupada(true);
    clearTimeout(timerRascunho.current);
    definirStatus('Publicando a ficha…');
    try {
      await salvando.current;
      if (!viva()) return;
      if (conteudoLocal && edicao.current !== confirmada.current) {
        const salvo = await servicos.ficha.salvarRascunho(
          pacienteId,
          turno.turno_id,
          conteudoLocal,
          {
            revisao: atuais.revisaoRascunho,
            versaoFicha: atuais.publicada?.versao ?? 0,
          },
        );
        if (!viva()) return;
        atuais.revisaoRascunho = salvo?.revisao ?? null;
        // Uma recusa posterior deve manter estas edições ao atualizar o modelo.
        pendente.current?.(false);
      }
      if (!repetindo) enviada.entrada.rascunho_esperado = atuais.revisaoRascunho;
      definirTentativa(enviada);
      pendente.current?.(true);
      publicacaoEnviada = true;
      await servicos.ficha.publicar(pacienteId, enviada.entrada, enviada.chave);
      if (!viva()) return;
      definirTentativa(null);
      confirmada.current = edicao.current;
      pendente.current?.(false);
      definirStatus('Ficha publicada.');
      definirOcupada(false);
      await carregar();
      await aoPublicar?.().catch(falha);
      return;
    } catch (erro) {
      if (!publicacaoEnviada || !resultadoIncerto(erro)) {
        definirTentativa(null);
        if (
          erro instanceof FalhaApi &&
          erro.codigo === 'conflito_versao' &&
          edicao.current === confirmada.current
        )
          edicao.current += 1;
        pendente.current?.(edicao.current !== confirmada.current);
      }
      falha(erro);
      // A submissão é atômica: ou toda a ficha grava, ou nada grava. Quando o servidor
      // recusa, dizer o que provavelmente causou a recusa vale mais do que repetir o
      // código — e o texto não afirma o que a tela não tem como conferir sozinha.
      if (viva() && erro instanceof FalhaApi) {
        if (erro.codigo === 'conflito_versao')
          definirStatus(
            (atual) =>
              `${atual} O modelo da ficha ou a versão publicada mudou desde que esta tela carregou. Recarregue a ficha: nada foi gravado.`,
          );
        else if (erro.codigo === 'entrada_invalida')
          definirStatus(
            (atual) =>
              `${atual} Nada foi gravado. Confira o estado emocional — ele precisa ser um termo do catálogo administrado — e os campos obrigatórios do modelo.`,
          );
      }
    } finally {
      definirOcupada(false);
    }
  }

  function escolherEdicao(manterLocal: boolean) {
    const escolha = conflitoRef.current;
    if (!escolha || ocupadaRef.current) return;
    aplicarFicha(
      manterLocal
        ? {
            ...escolha.remoto,
            rascunho: manterPendenciasLocais(escolha.local, escolha.remoto.pendencias),
            motivo: escolha.motivo,
          }
        : escolha.remoto,
    );
    definirConflito(null);
    if (!manterLocal) confirmada.current = edicao.current;
    pendente.current?.(manterLocal);
    definirStatus(
      manterLocal
        ? 'Versão e modelo atualizados. Sua edição está na ficha. Use Guardar rascunho para substituir a outra versão.'
        : 'Versão da outra aba carregada.',
    );
  }

  async function consultarVersao(versao: number) {
    const atuais = dadosRef.current;
    if (
      !turnoId ||
      !atuais ||
      ocupadaRef.current ||
      conflitoRef.current ||
      tentativaRef.current ||
      edicao.current !== confirmada.current
    )
      return;
    definirOcupada(true);
    try {
      const resultado = await servicos.ficha.consultar(pacienteId, turnoId, versao);
      if (!viva()) return;
      if (!resultado.ficha) {
        definirStatus('Esta versão não está disponível.');
        return;
      }
      definirHistorica({
        ...atuais,
        publicada: resultado.ficha,
        pendencias: resultado.pendencias,
        rascunho: null,
        motivo: '',
      });
      definirGeracao((anterior) => anterior + 1);
      definirStatus(`Versão ${versao} da ficha. Consulta somente leitura.`);
    } catch (erro) {
      falha(erro);
    } finally {
      definirOcupada(false);
    }
  }

  async function resolverPendencia(item: PendenciaPlantaoHttp, alvo: HTMLFormElement) {
    if (
      !viva() ||
      ocupadaRef.current ||
      conflitoRef.current ||
      salvando.current ||
      edicao.current !== confirmada.current
    )
      return;
    const texto = valorDe(alvo, 'motivo').trim();
    if (!texto) {
      definirStatus('Descreva o que foi feito. Sem isso a resolução é recusada.');
      return;
    }
    definirOcupada(true);
    definirStatus('Registrando a resolução…');
    try {
      await servicos.ficha.resolverPendencia(
        pacienteId,
        { pendencia_id: item.pendencia_id, versao_esperada: item.versao, motivo: texto },
        crypto.randomUUID(),
      );
      if (!viva()) return;
      definirOcupada(false);
      await carregar();
      if (viva()) definirStatus('Resolução registrada com autor e instante.');
    } catch (erro) {
      falha(erro);
    } finally {
      definirOcupada(false);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: a primeira consulta é só na montagem.
  useEffect(() => {
    // Fora do efeito: `carregar` trava os controles com `flushSync`, que não roda dentro
    // de um ciclo de vida do React.
    if (turno) queueMicrotask(() => void carregar());
  }, []);

  if (perdida) return null;
  const exibida = historica ?? dados;
  const versaoAnterior = (exibida?.publicada?.versao ?? 0) - 1;

  return (
    <section className="grid min-w-0 gap-sistema-4 wrap-anywhere">
      <h3 className="m-0 font-serifada text-(length:--texto-4) font-semibold leading-[1.2]">
        Ficha do plantão
      </h3>
      <EstadoTurno>{turno ? status : 'Nenhum turno aberto para este caso.'}</EstadoTurno>
      {turno ? (
        <div>
          <Botao
            disabled={ocupada || Boolean(tentativa) || Boolean(conflito)}
            aoAtivar={() => void carregar()}
          >
            Recarregar a ficha
          </Botao>
        </div>
      ) : null}
      {conflito ? <CompararEdicoes conflito={conflito} aoEscolher={escolherEdicao} /> : null}
      {!conflito && !tentativa && dados?.publicada && edicao.current === confirmada.current ? (
        <div className="flex flex-wrap gap-2">
          {historica ? (
            <Botao disabled={ocupada} aoAtivar={() => void carregar()}>
              Voltar à ficha atual
            </Botao>
          ) : !turnoAberto && dados.rascunho ? (
            <Botao
              disabled={ocupada}
              aoAtivar={() => void consultarVersao(dados.publicada?.versao ?? 1)}
            >
              Ver ficha publicada
            </Botao>
          ) : null}
          {versaoAnterior >= 1 ? (
            <Botao disabled={ocupada} aoAtivar={() => void consultarVersao(versaoAnterior)}>
              Ver versão {versaoAnterior}
            </Botao>
          ) : null}
        </div>
      ) : null}
      {tentativa ? (
        <div className="grid min-w-0 gap-2">
          <p className={classeTexto}>
            O resultado ainda precisa ser confirmado. O reenvio consulta o recibo usando a mesma
            chave e os mesmos dados.
          </p>
          <div>
            <Botao disabled={ocupada} aoAtivar={() => void publicarFicha(null, true)}>
              Confirmar publicação
            </Botao>
          </div>
        </div>
      ) : null}
      {/* Sem `aria-busy` o corpo ficava em branco até a consulta responder, sem aviso. */}
      <div
        ref={formularioRef}
        inert={ocupada || Boolean(tentativa) || Boolean(conflito)}
        aria-busy={carregando || undefined}
        className="grid min-w-0 gap-4"
      >
        {!turno ? (
          <>
            <p className={classeTexto}>
              A ficha pertence a um plantão aberto: sem turno não há janela, nem vínculo conferido
              no momento do registro, nem a quem atribuir o plantão.
            </p>
            <p className={classeTexto}>
              Se o turno ficou sem abrir, abra-o na tela do turno e declare a janela real que você
              cumpriu. O instante do servidor fica gravado ao lado do que você declarar, e quem ler
              o relatório vê que a abertura foi retroativa.
            </p>
          </>
        ) : exibida ? (
          <CorpoFicha
            key={geracao}
            turno={turno}
            nomeCaso={nomeCaso}
            nomeProfissional={exibida.autorNome ?? undefined}
            leitura={!turnoAberto || Boolean(historica)}
            dados={exibida}
            retro={retro}
            aoMudarRetro={definirRetro}
            aoPublicar={(alvo) => void publicarFicha(alvo)}
            aoGuardar={() => void salvarRascunho(true)}
            aoResolver={(item, alvo) => void resolverPendencia(item, alvo)}
            aoDigitar={agendarRascunho}
          />
        ) : null}
      </div>
    </section>
  );
}

function CompararEdicoes({
  conflito,
  aoEscolher,
}: {
  conflito: ConflitoDeEdicao;
  aoEscolher(manterLocal: boolean): void;
}) {
  const local = itensParaComparar(conflito.remoto, conflito.local);
  const remoto = itensParaComparar(conflito.remoto, conflito.remoto.rascunho);
  const ids = new Set([...local.keys(), ...remoto.keys()]);
  const temPendenciaPublicada = conflito.local.pendencias?.some(({ pendencia_id }) =>
    conflito.remoto.pendencias.some((publicada) => publicada.pendencia_id === pendencia_id),
  );
  return (
    <Grupo legenda="Comparar edições da ficha">
      <p className={classeTexto}>
        A ficha mudou em outra aba. Compare as diferenças e escolha qual versão usar.
      </p>
      {[...ids].map((id) => {
        const minha = local.get(id);
        const outra = remoto.get(id);
        if (minha?.texto === outra?.texto) return null;
        return (
          <div key={id} className="min-w-0 border-t border-sistema-divisor py-2">
            <strong>{minha?.rotulo ?? outra?.rotulo}</strong>
            <dl className="grid gap-2 sm:grid-cols-2">
              <div className="min-w-0">
                <dt>Nesta aba</dt>
                <dd className="m-0 whitespace-pre-wrap wrap-anywhere">
                  {minha?.texto ?? 'Em branco'}
                </dd>
              </div>
              <div className="min-w-0">
                <dt>No servidor</dt>
                <dd className="m-0 whitespace-pre-wrap wrap-anywhere">
                  {outra?.texto ?? 'Em branco'}
                </dd>
              </div>
            </dl>
          </div>
        );
      })}
      {temPendenciaPublicada ? (
        <p className={classeTexto}>
          Pendências publicadas são preservadas. Se você mantiver uma alteração em uma delas, a
          edição fica como nova pendência.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Botao aoAtivar={() => aoEscolher(false)}>Usar versão do servidor</Botao>
        <Botao aoAtivar={() => aoEscolher(true)}>Manter minha edição</Botao>
      </div>
    </Grupo>
  );
}

function CorpoFicha({
  turno,
  nomeCaso,
  nomeProfissional,
  leitura,
  dados,
  retro,
  aoMudarRetro,
  aoPublicar,
  aoGuardar,
  aoResolver,
  aoDigitar,
}: {
  turno: Turno;
  nomeCaso?: string;
  nomeProfissional?: string;
  leitura: boolean;
  dados: Carregada;
  retro: boolean;
  aoMudarRetro(valor: boolean): void;
  aoPublicar(alvo: HTMLFormElement): void;
  aoGuardar(): void;
  aoResolver(item: PendenciaPlantaoHttp, alvo: HTMLFormElement): void;
  aoDigitar(): void;
}) {
  const { modelo, papeis, estados, publicada, pendencias, rascunho } = dados;
  const [linhas, definirLinhas] = useState(() =>
    (rascunho?.pendencias ?? []).map(({ pendencia_id }) => pendencia_id),
  );
  const estadoInicial = rascunho?.estado_emocional?.estado ?? publicada?.estado_emocional ?? '';

  // O catálogo e a ficha já estão alinhados no mesmo limite; o filtro aqui é a garantia de
  // que um rótulo longo herdado nunca seja oferecido só para ser recusado na publicação.
  const papeisOferecidos = (papeis ?? []).filter(
    (item) => item.ativo && item.nome.trim().length <= LIMITE_ROTULO,
  );
  const papeisLongos = (papeis ?? []).filter(
    (item) => item.ativo && item.nome.trim().length > LIMITE_ROTULO,
  );
  const papelExibido =
    (papeis === null
      ? (rascunho?.papel_declarado ?? publicada?.papel_declarado)
      : rascunho
        ? rascunho.papel_declarado
        : publicada?.papel_declarado) ?? '';
  const opcoesPapeis = papeisOferecidos.map(({ nome }) => ({ valor: nome, rotulo: nome }));
  if (papelExibido && !opcoesPapeis.some(({ valor }) => valor === papelExibido))
    opcoesPapeis.push({ valor: papelExibido, rotulo: `${papelExibido} (já registrado)` });
  const janelaExibida = rascunho ? rascunho.janela_declarada : publicada?.janela_declarada;
  const ativos = modelo.filter((campo) => campo.ativo);
  const desativados = modelo.filter((campo) => !campo.ativo);
  const orfas = (publicada?.respostas ?? []).filter(
    (antiga) =>
      !antiga.campo_ativo && !desativados.some((campo) => campo.campo_id === antiga.campo_id),
  );

  return (
    <>
      {leitura && rascunho ? (
        <p className={classeTexto}>Rascunho não publicado · Consulta somente leitura.</p>
      ) : null}
      <Formulario
        className="grid min-w-0 gap-4"
        aoEnviar={leitura ? () => undefined : aoPublicar}
        onInput={aoDigitar}
      >
        <fieldset className={classeGrupo} disabled={leitura}>
          <Grupo legenda="Identificação">
            <dl className="m-0 grid grid-cols-2 gap-sistema-3">
              <div className="min-w-0">
                <dt className="text-texto-suave">Paciente</dt>
                <dd className="m-0">{nomeCaso ?? 'Caso aberto'}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-texto-suave">Data</dt>
                <dd className="m-0">
                  <time dateTime={turno.aberto_em}>
                    {new Date(turno.aberto_em).toLocaleDateString('pt-BR', {
                      timeZone: 'America/Sao_Paulo',
                    })}
                  </time>
                </dd>
              </div>
              <div className="col-span-full min-w-0">
                <dt className="text-texto-suave">Profissional</dt>
                <dd className="m-0">{nomeProfissional ?? 'Você'}</dd>
              </div>
            </dl>
            {leitura || papeis === null ? (
              <div>
                <p>Papel declarado: {papelExibido || 'Não informado'}</p>
                {!leitura ? (
                  <>
                    <input type="hidden" name="papel" value={papelExibido} />
                    <p className={classeTexto}>
                      Catálogo de papéis indisponível. O papel registrado é mantido.
                    </p>
                  </>
                ) : null}
              </div>
            ) : (
              <SelecaoOpcional
                rotulo="Seu papel neste plantão"
                nome="papel"
                opcoes={opcoesPapeis}
                valor={papelExibido}
              />
            )}
            <SelecaoOpcional
              rotulo="Plantão"
              nome="periodo"
              opcoes={PERIODOS}
              valor={(rascunho ? rascunho.periodo : publicada?.periodo) ?? undefined}
            />
            {turno.sem_escala ? <p className="m-0 text-texto-suave">Aberto sem escala</p> : null}
            {!leitura && papeisLongos.length ? (
              <p className={classeTexto}>
                Há papéis no catálogo com nomes que precisam ser encurtados pela administração.
              </p>
            ) : null}
          </Grupo>
          {ativos.map((campo) => {
            const chave = chaveDe(campo);
            if (chave === 'estado_emocional')
              return (
                <Grupo key={campo.campo_id} legenda="Estado emocional">
                  <div className="flex flex-wrap gap-sistema-2">
                    {estados.map((estado) => (
                      <label key={estado} className="relative inline-flex min-h-11 cursor-pointer">
                        <input
                          type="radio"
                          className="peer absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-2"
                          name="estado-emocional"
                          value={estado}
                          defaultChecked={estado === estadoInicial}
                          required={campo.obrigatorio}
                        />
                        <span className="pointer-events-none relative z-10 inline-flex min-h-11 items-center rounded-full border border-sistema-divisor px-4 peer-checked:border-current peer-checked:bg-sistema-hoje peer-checked:font-semibold">
                          {estado}
                        </span>
                      </label>
                    ))}
                  </div>
                  {!estados.length ? (
                    <p className={classeTexto}>
                      {dados.catalogoEstadosDisponivel
                        ? 'Nenhum estado ativo no catálogo.'
                        : 'Catálogo de estado emocional indisponível. Os demais campos podem ser preenchidos.'}
                    </p>
                  ) : null}
                  {estadoInicial && !estados.includes(estadoInicial) ? (
                    <input type="hidden" name="estado-anterior" value={estadoInicial} />
                  ) : null}
                  {estadoInicial && !estados.includes(estadoInicial) ? (
                    <p className={classeTexto}>Estado registrado anteriormente: {estadoInicial}</p>
                  ) : null}
                </Grupo>
              );
            if (chave === 'pendencias')
              return (
                <Grupo key={campo.campo_id} legenda={campo.nome}>
                  {linhas.map((id, indice) => (
                    <div key={id} className="grid min-w-0 gap-1">
                      <input type="hidden" name="pendencia-id" value={id} />
                      <Resposta
                        campo={campo}
                        id={id}
                        rotulo={`Pendência ${indice + 1}`}
                        placeholder="Ex.: Confirmar a visita de amanhã."
                        valor={
                          rascunho?.pendencias?.find((item) => item.pendencia_id === id)
                            ?.conteudo ?? null
                        }
                        longo
                      />
                      <div>
                        <Botao
                          aoAtivar={() => {
                            definirLinhas((lista) => lista.filter((item) => item !== id));
                            aoDigitar();
                          }}
                        >
                          Remover pendência {indice + 1}
                        </Botao>
                      </div>
                    </div>
                  ))}
                  <div>
                    <Botao
                      disabled={linhas.length >= LIMITE_PENDENCIAS}
                      aoAtivar={() => {
                        const id = crypto.randomUUID();
                        definirLinhas((lista) => [...lista, id]);
                      }}
                    >
                      Adicionar pendência
                    </Botao>
                  </div>
                </Grupo>
              );
            return (
              <Resposta
                key={campo.campo_id}
                campo={campo}
                valor={respostaInicial(campo, chave, dados)}
                longo={chave !== null || campo.tipo === 'texto_longo'}
                placeholder={chave ? EXEMPLOS[chave] : undefined}
              />
            );
          })}
          {leitura ? (
            janelaExibida || (!rascunho && publicada?.retroativo) ? (
              <Grupo legenda="Janela do plantão">
                <p className={classeTexto}>Abertura retroativa registrada.</p>
                <dl className="grid gap-2 sm:grid-cols-3">
                  <div>
                    <dt>Abertura registrada pelo servidor</dt>
                    <dd className="m-0">
                      <time dateTime={turno.aberto_em}>{horarioDaJanela(turno.aberto_em)}</time>
                    </dd>
                  </div>
                  {janelaExibida ? (
                    <>
                      <div>
                        <dt>Início declarado</dt>
                        <dd className="m-0">
                          <time dateTime={janelaExibida.inicio}>
                            {horarioDaJanela(janelaExibida.inicio)}
                          </time>
                        </dd>
                      </div>
                      <div>
                        <dt>Fim declarado</dt>
                        <dd className="m-0">
                          <time dateTime={janelaExibida.fim}>
                            {horarioDaJanela(janelaExibida.fim)}
                          </time>
                        </dd>
                      </div>
                    </>
                  ) : null}
                </dl>
                {!janelaExibida ? (
                  <p className={classeTexto}>Janela histórica indisponível para esta versão.</p>
                ) : null}
              </Grupo>
            ) : null
          ) : (
            <details className="min-w-0">
              <summary className="min-h-11 cursor-pointer py-3">
                Preenchimento fora do horário
              </summary>
              <Grupo legenda="Janela do plantão">
                {/* Seleção em vez de caixa de marcação: a caixa nativa fica em 24px e não alcança o
              alvo de toque de 44px do projeto, medido em navegador real na prova de celular. */}
                <SelecaoOpcional
                  rotulo="Preenchi fora do horário do plantão"
                  nome="declarar"
                  opcoes={DECLARACAO}
                  valor={retro ? 'sim' : 'nao'}
                  aoMudar={(valor) => aoMudarRetro(valor === 'sim')}
                />
                <CampoTurno
                  rotulo="Início real do plantão"
                  nome="janela_inicio"
                  tipo="datetime-local"
                  obrigatorio={false}
                  disabled={!retro}
                  valor={dataLocalTurno(rascunho?.janela_declarada?.inicio ?? turno.aberto_em)}
                />
                <CampoTurno
                  rotulo="Fim real do plantão"
                  nome="janela_fim"
                  tipo="datetime-local"
                  obrigatorio={false}
                  disabled={!retro}
                  valor={
                    rascunho?.janela_declarada
                      ? dataLocalTurno(rascunho.janela_declarada.fim)
                      : undefined
                  }
                />
                <p className={classeTexto}>
                  O instante registrado pelo servidor continua gravado ao lado do que você declarar,
                  e o relatório mostra que a ficha foi retroativa. A tolerância é a administrada do
                  turno.
                </p>
              </Grupo>
            </details>
          )}
          {desativados.length || orfas.length ? (
            <Grupo legenda="Campos desativados">
              <p className={classeTexto}>
                Não são oferecidos em ficha nova. As respostas já gravadas continuam legíveis nas
                fichas antigas.
              </p>
              {desativados.map((campo) => {
                const chave = chaveDe(campo);
                const antiga = respostaInicial(campo, chave, dados);
                return (
                  <div key={campo.campo_id} className="grid min-w-0 gap-1">
                    <p className={classeTexto}>{campo.nome}</p>
                    {chave === 'estado_emocional' && estadoInicial ? (
                      <p className={classeTexto}>{estadoInicial}</p>
                    ) : null}
                    {antiga ? (
                      <>
                        <p className={classeTexto}>{antiga.texto}</p>
                        <p className={classeTexto}>{rotuloVisibilidade(antiga.visibilidade)}</p>
                      </>
                    ) : null}
                  </div>
                );
              })}
              {/* Resposta de campo que saiu do modelo continua legível mesmo quando o catálogo
                já não devolve a definição: ela não depende do estado corrente do modelo. */}
              {orfas.map((antiga) => (
                <p key={antiga.campo_id} className={classeTexto}>
                  {`${antiga.campo_nome ?? 'Campo removido do modelo'}: ${antiga.texto}`}
                </p>
              ))}
            </Grupo>
          ) : null}
          {publicada && !leitura ? (
            <Grupo legenda="Correção de ficha já publicada">
              <p className={classeTexto}>
                {`Versão vigente: ${publicada.versao}. A correção cria uma versão nova e preserva a anterior.`}
              </p>
              <CampoTurno
                rotulo="Motivo da correção"
                placeholder="O horário do almoço foi digitado errado"
                nome="motivo"
                valor={dados.motivo}
                longo
                ajuda="Sem motivo a correção é recusada e nada muda."
              />
            </Grupo>
          ) : null}
          {leitura ? null : (
            <>
              <p className="m-0 text-(length:--texto-1) text-texto-suave">
                Até 4.000 caracteres por texto e 64 KiB no total da ficha.
              </p>
              <div className="flex min-w-0 flex-wrap items-center gap-sistema-3">
                <Botao aoAtivar={aoGuardar}>Guardar rascunho</Botao>
                <Botao tipo="submit" peso="principal">
                  {publicada ? 'Publicar correção' : 'Publicar ficha do plantão'}
                </Botao>
              </div>
            </>
          )}
        </fieldset>
      </Formulario>
      {modelo.length ? null : (
        <p className={classeTexto}>
          O modelo da ficha está vazio. O Administrador precisa montá-lo.
        </p>
      )}
      <div className="grid min-w-0 gap-3">
        <h4 className="m-0 font-serifada text-(length:--texto-3) font-semibold leading-[1.2]">
          Pendências escritas do plantão
        </h4>
        {pendencias.length ? null : (
          <p className={classeTexto}>Nenhuma pendência escrita neste plantão até agora.</p>
        )}
        {pendencias.map((item) => (
          <article
            key={item.pendencia_id}
            className="grid min-w-0 gap-sistema-1 border-t border-sistema-divisor pt-sistema-3"
          >
            <h4 className="m-0 text-(length:--texto-2) font-semibold">
              {item.situacao === 'aberta' ? 'Pendência aberta' : 'Pendência resolvida'}
            </h4>
            <p className={classeTexto}>Origem: escrita por pessoa, não deduzida pelo sistema.</p>
            <p className={classeTexto}>{item.texto}</p>
            <p className={classeTexto}>
              {`Registrada em ${new Date(item.registrado_em).toLocaleString('pt-BR')}.`}
            </p>
            <p className={classeTexto}>{rotuloVisibilidade(item.visibilidade)}</p>
            {item.situacao === 'aberta' ? (
              <Formulario
                className="grid min-w-0 gap-2"
                aoEnviar={(alvo) => aoResolver(item, alvo)}
              >
                <Grupo legenda="Resolver esta pendência">
                  <CampoTurno
                    rotulo="O que foi feito"
                    nome="motivo"
                    placeholder="Revisei o registro com a equipe"
                    maxLength={LIMITE_TEXTO}
                    longo
                  />
                  <div>
                    <Botao tipo="submit">Registrar a resolução</Botao>
                  </div>
                </Grupo>
              </Formulario>
            ) : null}
          </article>
        ))}
      </div>
    </>
  );
}

/** Seleção cujo valor vazio é aceito: período, papel e declaração não são obrigatórios. */
function SelecaoOpcional({
  rotulo,
  nome,
  opcoes,
  valor,
  aoMudar,
}: {
  rotulo: string;
  nome: string;
  opcoes: readonly { valor: string; rotulo: string }[];
  valor?: string;
  aoMudar?(valor: string): void;
}) {
  const id = `ficha-plantao-${nome}-${useId()}`;
  return (
    <SelecaoAprimorada
      id={id}
      name={nome}
      rotulo={rotulo}
      defaultValue={valor ?? ''}
      onChange={aoMudar ? (evento) => aoMudar(evento.currentTarget.value) : undefined}
    >
      <option value="">Selecione</option>
      {opcoes.map((item) => (
        <option key={item.valor} value={item.valor}>
          {item.rotulo}
        </option>
      ))}
    </SelecaoAprimorada>
  );
}
