/** Consulta a passagem anterior, registra ciência e publica a síntese. O comando
 *  de encerramento pertence ao turno e exige publicação e confirmação explícita. */
import { tituloObjetivoDiario } from './evolucao-objetivo.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { conteudoEvolucaoDiarioSchema } from '../packages/contracts/src/diario.js';
import { statusErroHttp } from '../packages/contracts/src/erros.js';
import { publicarPassagemSchema } from '../packages/contracts/src/turno-passagem.js';
import type {
  PassagemTurno,
  PublicarPassagem,
  ReferenciaPassagem,
} from '../packages/contracts/src/turno-passagem.js';
import type { Turno } from '../packages/contracts/src/turno.js';
import { FalhaApi } from './api.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { confirmarDescarte } from './confirmacao.js';
import './estilos/tema.css';
import {
  CAMPOS_SINTESE,
  CamposSintese,
  type ValoresSintese,
  controleSintese,
  lerSintese,
} from './modelo-sintese.js';
import type { ServicoTurnoHttp } from './servico-turno-http.js';
import { Formulario } from './telas/formulario.js';

type OpcoesPassagem = {
  acessoPerdido(erro?: unknown): void;
  alteracaoPendente?(valor: boolean): void;
  acompanharRevalidacao?(revalidar: (sinal: AbortSignal) => Promise<void>): () => void;
  informarLeitura?(leitura: LeituraPassagemAnterior): void;
  encerrar(registroId: string): Promise<void>;
};

export type LeituraPassagemAnterior =
  | { estado: 'consultando' | 'indisponivel' | 'sem-pendencia' }
  | { estado: 'pendente'; autor: string; inicio: string };

function Linha({ children }: { children: React.ReactNode }) {
  return <p className="m-0 max-w-[68ch] text-(length:--texto-2)">{children}</p>;
}

function TrechoPassagem({ titulo, texto }: { titulo: string; texto?: string }) {
  if (!texto?.trim()) return null;
  return (
    <div className="grid min-w-0 gap-sistema-1">
      <strong>{titulo}</strong>
      <p className="m-0 whitespace-pre-wrap break-words">{texto}</p>
    </div>
  );
}

function data(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });
}

function Referencia({
  valor,
  nome,
}: {
  valor: ReferenciaPassagem;
  nome: (id: string) => string;
}) {
  const campos: ReadonlyArray<[string, string | undefined]> = [
    ['Área', valor.conteudo.area],
    ['Data do atendimento', valor.conteudo.data?.split('-').reverse().join('/')],
    ['Atividade', valor.conteudo.atividade],
    ['Observações compartilháveis', valor.conteudo.observacoesCompartilhaveis],
    ['Progresso', valor.conteudo.progresso],
    ['Orientação', valor.conteudo.orientacao],
    ['Próximo passo', valor.conteudo.proximoPasso],
    ['Objetivo relacionado', tituloObjetivoDiario(valor.conteudo.objetivoRelacionado)],
  ];
  return (
    <>
      <Linha>
        {`Turno iniciado em ${data(valor.turno_aberto_em)}${
          valor.turno_encerrado_em
            ? ` e encerrado em ${data(valor.turno_encerrado_em)}`
            : ' · Ainda aberto'
        }.`}
      </Linha>
      <Linha>
        {`Autor: ${nome(valor.autor_usuario_id)} · Publicada em ${data(valor.publicado_em)} · Versão de passagem ${valor.versao_passagem}`}
      </Linha>
      {campos.map(([rotulo, conteudo]) =>
        conteudo ? <Linha key={rotulo}>{`${rotulo}: ${conteudo}`}</Linha> : null,
      )}
    </>
  );
}

/** Caixa de confirmação do encerramento.
 *
 *  O `change` é ouvido no próprio nó, não pela delegação do React, pela mesma razão de
 *  `web/telas/formulario.tsx`: a prova de tela dispara `new Event('change')` sem
 *  `bubbles`, e o botão precisa destravar NA HORA para quem marca e clica em seguida. */
function ConfirmacaoEncerramento({ aoMudar }: { aoMudar: (marcado: boolean) => void }) {
  const caixa = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const controle = caixa.current;
    if (!controle) return;
    const ouvir = () => flushSync(() => aoMudar(controle.checked));
    controle.addEventListener('change', ouvir);
    return () => controle.removeEventListener('change', ouvir);
  }, [aoMudar]);
  return (
    <div className="flex min-h-controle-md items-center gap-2">
      <input
        id="passagem-confirmar-encerramento"
        type="checkbox"
        ref={caixa}
        className="h-5 w-5 flex-none accent-primaria"
      />
      <label
        htmlFor="passagem-confirmar-encerramento"
        className="m-0 cursor-pointer text-(length:--texto-2) leading-[1.4]"
      >
        Confirmo o encerramento com esta síntese publicada.
      </label>
    </div>
  );
}

export function PassagemTurnoTela({
  pacienteId,
  turno,
  servico,
  encerramentoGuiado = false,
  opcoes,
}: {
  pacienteId: string;
  turno: Turno;
  servico: ServicoTurnoHttp;
  encerramentoGuiado?: boolean;
  opcoes: OpcoesPassagem;
}) {
  const [status, definirStatus] = useState('Consultando passagem…');
  const [passagem, definirPassagem] = useState<PassagemTurno | null>(null);
  const [leituraConfirmada, definirLeituraConfirmada] = useState(false);
  const passagemRef = useRef<PassagemTurno | null>(null);
  const [perdido, definirPerdido] = useState(false);

  const [ocupada, marcarOcupada] = useState(false);
  const ocupadaRef = useRef(false);
  const definirOcupada = useCallback((valor: boolean) => {
    ocupadaRef.current = valor;
    marcarOcupada(valor);
  }, []);

  /* Os botões do conteúdo ficam inertes enquanto a operação corre, e voltam quando uma
     consulta bem-sucedida redesenha — exatamente o que a versão imperativa fazia
     percorrendo `conteudo.querySelectorAll('button')`. */
  const [travado, definirTravado] = useState(false);
  const [confirmado, definirConfirmado] = useState(false);

  /** A tentativa sem confirmação: mesma entrada, MESMA CHAVE, até confirmar ou descartar. */
  const publicacaoRef = useRef<{ entrada: PublicarPassagem; chave: string } | null>(null);
  const rascunhoRef = useRef<PublicarPassagem['conteudo'] | null>(null);
  const camposRascunhoRef = useRef<Record<string, string> | null>(null);
  const [editado, definirEditado] = useState(false);
  const novaVersaoRef = useRef(false);
  const recusaDefinitivaRef = useRef(false);
  const consultaAposRecusaRef = useRef(false);
  const [podeDescartar, definirPodeDescartar] = useState(false);
  const chaveCienciaRef = useRef(crypto.randomUUID());

  /** Troca a chave do editor e o remonta: cada consulta reconstrói os campos, como antes. */
  const [carga, definirCarga] = useState(0);
  const editorRef = useRef<HTMLDivElement>(null);
  const tituloEtapa = useRef<HTMLHeadingElement>(null);
  const [etapa, definirEtapa] = useState<1 | 2 | 3>(1);
  const [erroResumo, definirErroResumo] = useState('');
  const [diaPassagem, definirDiaPassagem] = useState('');

  function mudarEtapa(proxima: 1 | 2 | 3) {
    flushSync(() => definirEtapa(proxima));
    tituloEtapa.current?.focus();
  }

  const controladorRef = useRef<AbortController | null>(null);
  controladorRef.current ??= new AbortController();
  const atualizacaoPendente = useRef<AbortSignal | null>(null);

  /** Só propaga efeitos ao turno enquanto a passagem estiver aberta. */
  const fora = useCallback(
    <T,>(acao: (destino: OpcoesPassagem) => T): T | undefined =>
      controladorRef.current?.signal.aborted ? undefined : acao(opcoes),
    [opcoes],
  );

  /** O antigo `capturarEditor()`: guarda o que está digitado antes de o editor ser
   *  remontado pela consulta seguinte. */
  const capturarEditor = useCallback(() => {
    const destino = editorRef.current;
    if (!destino) return;
    camposRascunhoRef.current = Object.fromEntries(
      [
        ...destino.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
          'input,textarea,select',
        ),
      ].map((controle) => [controle.id, controle.value]),
    );
  }, []);

  const falhou = useCallback(
    (erro: unknown) => {
      const codigo =
        erro && typeof erro === 'object' && 'codigo' in erro ? String(erro.codigo) : '';
      if (codigo === 'sem_permissao' || codigo === 'nao_autenticado') {
        atualizacaoPendente.current = null;
        passagemRef.current = null;
        definirPassagem(null);
        definirPerdido(true);
        fora((destino) => destino.acessoPerdido(erro));
        return;
      }
      recusaDefinitivaRef.current =
        erro instanceof FalhaApi &&
        !erro.exigeReautenticacao &&
        ((codigo === 'conflito_versao' && erro.status === statusErroHttp.conflito_versao) ||
          (codigo === 'entrada_invalida' && erro.status === statusErroHttp.entrada_invalida));
      consultaAposRecusaRef.current = false;
      definirStatus(
        codigo === 'conflito_versao'
          ? 'A síntese ou o vínculo mudou. Consulte a passagem e publique nova versão explicitamente se necessário. O turno não foi tratado como encerrado.'
          : 'Resultado não confirmado. Consulte a passagem antes de repetir; nenhuma ciência ou publicação foi presumida.',
      );
    },
    [fora],
  );

  const carregar = useCallback(
    async (revalidacao?: AbortSignal) => {
      if (!publicacaoRef.current) capturarEditor();
      definirLeituraConfirmada(false);
      definirStatus('Consultando passagem…');
      fora((destino) => destino.informarLeitura?.({ estado: 'consultando' }));
      const montagem = controladorRef.current?.signal;
      const sinal = revalidacao && montagem ? AbortSignal.any([montagem, revalidacao]) : montagem;
      let consultada: PassagemTurno;
      try {
        consultada = await servico.consultarPassagem(pacienteId, turno.turno_id, sinal);
      } catch (erro) {
        if (!sinal?.aborted)
          fora((destino) => destino.informarLeitura?.({ estado: 'indisponivel' }));
        throw erro;
      }
      sinal?.throwIfAborted();
      if (publicacaoRef.current && recusaDefinitivaRef.current)
        consultaAposRecusaRef.current = true;
      const pendente = publicacaoRef.current;
      if (
        consultada.propria &&
        pendente &&
        consultada.propria.versao_passagem === pendente.entrada.versao_esperada + 1 &&
        JSON.stringify(conteudoEvolucaoDiarioSchema.parse(consultada.propria.conteudo)) ===
          JSON.stringify(conteudoEvolucaoDiarioSchema.parse(pendente.entrada.conteudo))
      ) {
        publicacaoRef.current = null;
        rascunhoRef.current = null;
        camposRascunhoRef.current = null;
        novaVersaoRef.current = false;
        definirEditado(false);
        fora((destino) => destino.alteracaoPendente?.(false));
      }
      // Uma atualização solicitada depois deste GET exige a projeção mais recente.
      if (atualizacaoPendente.current?.aborted === false) return consultada;
      const publicarLeitura = () => {
        passagemRef.current = consultada;
        definirPassagem(consultada);
        definirLeituraConfirmada(true);
        definirCarga((valor) => valor + 1);
        definirTravado(false);
        definirStatus('Passagem consultada. Ciência exige confirmação própria.');
        const anterior = consultada.anterior;
        const resumo: LeituraPassagemAnterior =
          anterior && !anterior.ciencia
            ? {
                estado: 'pendente',
                autor:
                  consultada.identidades.find(
                    (pessoa) => pessoa.usuario_id === anterior.referencia.autor_usuario_id,
                  )?.rotulo ?? 'Identidade histórica indisponível',
                inicio: data(anterior.referencia.turno_aberto_em),
              }
            : { estado: 'sem-pendencia' };
        fora((destino) => destino.informarLeitura?.(resumo));
      };
      if (revalidacao) flushSync(publicarLeitura);
      else publicarLeitura();
      return consultada;
    },
    [capturarEditor, fora, pacienteId, servico, turno.turno_id],
  );

  const executar = useCallback(
    async (acao: () => Promise<unknown>, sinal?: AbortSignal) => {
      if (ocupadaRef.current || sinal?.aborted) return;
      definirOcupada(true);
      definirTravado(true);
      try {
        let tarefa = acao;
        let sinalDaTarefa = sinal;
        for (;;) {
          try {
            await tarefa();
          } catch (erro) {
            if (!sinalDaTarefa?.aborted && !controladorRef.current?.signal.aborted) falhou(erro);
          }
          const proxima = atualizacaoPendente.current;
          atualizacaoPendente.current = null;
          if (!proxima || proxima.aborted || controladorRef.current?.signal.aborted) break;
          sinalDaTarefa = proxima;
          tarefa = () => carregar(proxima);
        }
      } finally {
        definirOcupada(false);
        definirPodeDescartar(
          Boolean(publicacaoRef.current) &&
            recusaDefinitivaRef.current &&
            consultaAposRecusaRef.current,
        );
      }
    },
    [carregar, definirOcupada, falhou],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: é a montagem da tela, e só ela. As funções são estáveis por caso, e listá-las aqui só criaria releitura a cada repintura.
  useEffect(() => {
    const controlador = controladorRef.current;
    void executar(carregar);
    return () => {
      atualizacaoPendente.current = null;
      controlador?.abort();
    };
  }, []);

  const acompanharRevalidacao = opcoes.acompanharRevalidacao;
  useEffect(
    () =>
      acompanharRevalidacao?.(async (sinal) => {
        if (sinal.aborted || controladorRef.current?.signal.aborted) return;
        if (ocupadaRef.current) {
          atualizacaoPendente.current = sinal;
          return;
        }
        await executar(() => carregar(sinal), sinal);
      }),
    [acompanharRevalidacao, carregar, executar],
  );

  const areaPassagem = passagem?.area_passagem ?? null;
  const mostraEditor =
    passagem !== null &&
    (!passagem.propria || novaVersaoRef.current || publicacaoRef.current !== null) &&
    turno.situacao === 'aberto' &&
    areaPassagem !== null;
  const prefixoSintese = `passagem-${turno.turno_id}`;
  /* Os campos nascem de novo a cada consulta (a chave é `carga`), preenchidos pela mesma
     ordem de precedência de antes: a tentativa pendente, depois o rascunho descartado,
     depois o que estava digitado. A área não vem do rascunho: é a configurada agora, e um
     valor guardado só vale se ainda for uma das opções. */
  function valoresIniciais(): ValoresSintese {
    const pendente = publicacaoRef.current;
    const valores = pendente?.entrada.conteudo ?? rascunhoRef.current;
    const iniciais: ValoresSintese = valores
      ? {
          data: valores.data,
          atividade: valores.atividade ?? '',
          observacoes: valores.observacoesCompartilhaveis ?? '',
          progresso: valores.progresso ?? '',
          orientacao: valores.orientacao ?? '',
          proximo: valores.proximoPasso ?? '',
          objetivo: valores.objetivoRelacionado ?? '',
        }
      : {};
    const guardado = camposRascunhoRef.current;
    if (!pendente && guardado)
      for (const campo of CAMPOS_SINTESE) {
        const valor = guardado[`${prefixoSintese}-${campo}`];
        if (valor !== undefined) iniciais[campo] = valor;
      }
    return iniciais;
  }

  if (perdido) return null;

  const nome = (id: string) =>
    passagem?.identidades.find((p) => p.usuario_id === id)?.rotulo ??
    'Identidade histórica indisponível';

  const pendente = publicacaoRef.current;
  const valoresPendentes = pendente?.entrada.conteudo ?? rascunhoRef.current;
  const avisoArea =
    valoresPendentes && areaPassagem !== null && valoresPendentes.area !== areaPassagem
      ? `Área anterior: ${valoresPendentes.area}. Confira a área atual antes de enviar nova tentativa.`
      : null;
  const versaoDivergente = Boolean(
    pendente &&
      passagem?.propria &&
      passagem.propria.versao_passagem !== pendente.entrada.versao_esperada,
  );
  const semModelo =
    passagem !== null &&
    (!passagem.propria || novaVersaoRef.current || pendente !== null) &&
    areaPassagem === null;

  function registrarCiencia() {
    void executar(async () => {
      await servico.registrarCiencia(pacienteId, turno.turno_id, chaveCienciaRef.current);
      chaveCienciaRef.current = crypto.randomUUID();
      await carregar();
    });
  }

  function publicar() {
    if (ocupadaRef.current || turno.situacao !== 'aberto') return;
    const resumo = controleSintese(editorRef.current, prefixoSintese, 'atividade');
    const pendencias = controleSintese(editorRef.current, prefixoSintese, 'proximo')?.value.trim();
    const versao = passagemRef.current?.propria?.versao_passagem ?? 0;
    const orientada = encerramentoGuiado
      ? publicarPassagemSchema.safeParse({
          versao_esperada: versao,
          conteudo: {
            area: areaPassagem,
            data: diaPassagem,
            atividade: resumo?.value.trim(),
            ...(pendencias ? { proximoPasso: pendencias } : {}),
          },
        }).data?.conteudo
      : undefined;
    const valor = encerramentoGuiado ? orientada : lerSintese(editorRef.current, prefixoSintese);
    if (!publicacaoRef.current && (!valor || !valor.atividade)) {
      if (encerramentoGuiado) {
        definirErroResumo('Informe o resumo para quem assume.');
        mudarEtapa(1);
      } else {
        definirStatus('Informe data, área e atividade para publicar.');
      }
      resumo?.focus();
      return;
    }
    if (!publicacaoRef.current && valor) {
      definirEditado(true);
      recusaDefinitivaRef.current = false;
      consultaAposRecusaRef.current = false;
      publicacaoRef.current = {
        entrada: {
          conteudo: valor,
          versao_esperada: versao,
        },
        chave: crypto.randomUUID(),
      };
    }
    const comando = publicacaoRef.current;
    if (!comando) return;
    void executar(async () => {
      const publicada = await servico.publicarPassagem(
        pacienteId,
        turno.turno_id,
        comando.entrada,
        comando.chave,
      );
      const consultada = await carregar();
      if (encerramentoGuiado) {
        const vigente = consultada.propria;
        if (
          vigente?.registro_id !== publicada.registro_id ||
          vigente.versao_passagem !== publicada.versao_passagem
        ) {
          throw new FalhaApi('conflito_versao', statusErroHttp.conflito_versao);
        }
        await fora((destino) => destino.encerrar(publicada.registro_id));
      }
    });
  }

  function avancar() {
    if (!encerramentoGuiado || pendente || etapa === 3) {
      publicar();
      return;
    }
    if (etapa === 1) {
      const resumo = controleSintese(editorRef.current, prefixoSintese, 'atividade');
      if (!resumo?.value.trim()) {
        definirErroResumo('Informe o resumo para quem assume.');
        resumo?.focus();
        return;
      }
    }
    if (etapa === 2) {
      definirDiaPassagem(
        new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()),
      );
    }
    mudarEtapa(etapa === 1 ? 2 : 3);
  }

  const iniciais = valoresIniciais();
  const rascunhoEncerrado = turno.situacao === 'encerrado' && editado;
  const rascunhoParaRevisar = rascunhoEncerrado ? valoresIniciais() : null;

  async function descartarRascunhoEncerrado() {
    if (ocupadaRef.current || !(await confirmarDescarte('o rascunho da síntese'))) return;
    if (controladorRef.current?.signal.aborted || ocupadaRef.current) return;
    publicacaoRef.current = null;
    camposRascunhoRef.current = null;
    rascunhoRef.current = null;
    novaVersaoRef.current = false;
    definirEditado(false);
    definirPodeDescartar(false);
    fora((destino) => destino.alteracaoPendente?.(false));
    definirStatus('Rascunho local descartado.');
  }

  return (
    <div className="grid min-w-0 gap-5" aria-busy={ocupada}>
      <p
        // biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o que as telas e as provas já usam; `<output>` muda a semântica de formulário e o gancho que as provas procuram.
        role="status"
        className="m-0 text-(length:--texto-1) text-texto-suave"
      >
        {status}
      </p>
      {rascunhoParaRevisar ? (
        <section className="grid min-w-0 gap-3">
          <h4 className="m-0 font-serifada text-secao">Rascunho da síntese encerrada</h4>
          <Linha>O turno foi encerrado. Revise sua cópia local antes de descartá-la.</Linha>
          {pendente ? (
            <Linha>
              O envio ficou sem confirmação. Consulte a síntese publicada antes de descartar a
              cópia.
            </Linha>
          ) : null}
          <dl className="grid min-w-0 gap-2">
            {(
              [
                ['data', 'Data do atendimento'],
                ['area', 'Área'],
                ['atividade', 'Atividade'],
                ['observacoes', 'Observações compartilháveis'],
                ['progresso', 'Progresso'],
                ['orientacao', 'Orientação'],
                ['proximo', 'Próximo passo'],
                ['objetivo', 'Objetivo relacionado'],
              ] as const
            ).map(([campo, rotulo]) => {
              const valor = rascunhoParaRevisar[campo];
              return valor ? (
                <div key={campo}>
                  <dt className="font-semibold">{rotulo}</dt>
                  <dd className="m-0 whitespace-pre-wrap">{valor}</dd>
                </div>
              ) : null;
            })}
          </dl>
          <div>
            <Botao
              disabled={ocupada || (pendente !== null && !leituraConfirmada)}
              aoAtivar={() => void descartarRascunhoEncerrado()}
            >
              Descartar rascunho da síntese
            </Botao>
          </div>
        </section>
      ) : null}
      <Esqueleto ocupado={ocupada} className="grid min-w-0 gap-5">
        {!leituraConfirmada || passagem === null ? null : (
          <>
            <Linha>
              Identificação exibida conforme cadastro disponível; não comprova o nome usado na época
              do registro.
            </Linha>
            {passagem.anterior ? (
              <section className="grid min-w-0 gap-2">
                <h4 className="m-0 font-serifada text-(length:--texto-4) font-semibold leading-[1.2]">
                  Passagem do turno anterior
                </h4>
                <Referencia valor={passagem.anterior.referencia} nome={nome} />
                {passagem.anterior.ciencia ? (
                  <Linha>
                    {`Ciência registrada por ${nome(passagem.anterior.ciencia.usuario_id)} em ${data(
                      passagem.anterior.ciencia.registrada_em,
                    )}.`}
                  </Linha>
                ) : (
                  <>
                    <Linha>
                      Passagem consultada. Ciência ainda pendente; ler esta tela não registra
                      ciência.
                    </Linha>
                    <div>
                      <Botao peso="principal" disabled={travado} aoAtivar={registrarCiencia}>
                        Registrar minha ciência
                      </Botao>
                    </div>
                  </>
                )}
              </section>
            ) : (
              <Linha>Nenhuma passagem anterior destinada a este turno.</Linha>
            )}
            <h4 className="m-0 font-serifada text-(length:--texto-4) font-semibold leading-[1.2]">
              Minha síntese de passagem
            </h4>
            {passagem.propria ? (
              <div className="grid min-w-0 gap-2">
                <Referencia
                  valor={{ ...passagem.propria, turno_encerrado_em: turno.encerrado_em }}
                  nome={nome}
                />
                {passagem.recebimento ? (
                  <Linha>{`Destinatário: ${nome(passagem.recebimento.usuario_id)}.`}</Linha>
                ) : null}
                <Linha>
                  {!passagem.recebimento
                    ? 'Aguardando o próximo turno.'
                    : passagem.recebimento.ciencia
                      ? `Consultada${passagem.recebimento.consultado_em ? ` em ${data(passagem.recebimento.consultado_em)}` : ''}. Ciência registrada por ${nome(passagem.recebimento.ciencia.usuario_id)} em ${data(passagem.recebimento.ciencia.registrada_em)}.`
                      : passagem.recebimento.consultado_em
                        ? `Consultada em ${data(passagem.recebimento.consultado_em)}. Ciência ainda não registrada.`
                        : `Enviada a ${nome(passagem.recebimento.usuario_id)} no turno seguinte; ainda não consultada.`}
                </Linha>
                {turno.situacao === 'aberto' && !novaVersaoRef.current && pendente === null ? (
                  <div className="grid min-w-0 justify-items-start gap-3">
                    <Botao
                      disabled={travado}
                      aoAtivar={() => {
                        novaVersaoRef.current = true;
                        definirEtapa(1);
                        void executar(carregar);
                      }}
                    >
                      Publicar nova versão de passagem
                    </Botao>
                    <ConfirmacaoEncerramento aoMudar={definirConfirmado} />
                    <Botao
                      peso="principal"
                      disabled={!confirmado || travado}
                      aoAtivar={() => {
                        const registroId = passagem.propria?.registro_id;
                        if (!confirmado || !registroId) return;
                        void executar(
                          () =>
                            fora((destino) => destino.encerrar(registroId)) ?? Promise.resolve(),
                        );
                      }}
                    >
                      Encerrar meu turno
                    </Botao>
                  </div>
                ) : null}
              </div>
            ) : null}
            {semModelo ? (
              <Linha>
                O modelo por área de passagem ainda não foi configurado pela equipe. Publicação e
                encerramento indisponíveis.
              </Linha>
            ) : null}
            {mostraEditor ? (
              <Formulario
                noValidate
                className="grid min-w-0 gap-4"
                onInput={() => {
                  definirErroResumo('');
                  capturarEditor();
                  definirEditado(true);
                  fora((destino) => destino.alteracaoPendente?.(true));
                }}
                aoEnviar={avancar}
              >
                <div ref={editorRef} className="meu-turno-passagem-campos grid min-w-0 gap-4">
                  {encerramentoGuiado ? (
                    <div key={carga} className="grid min-w-0 gap-sistema-3">
                      <h5 ref={tituloEtapa} tabIndex={-1} className="m-0 text-item">
                        {etapa === 1
                          ? '1 de 3 · Resumo'
                          : etapa === 2
                            ? '2 de 3 · Pendências'
                            : '3 de 3 · Confirmar encerramento'}
                      </h5>
                      <div hidden={etapa !== 1}>
                        <AreaTexto
                          id={`${prefixoSintese}-atividade`}
                          rotulo="O que quem assume precisa saber?"
                          placeholder="Ex.: A rotina foi tranquila e a equipe já recebeu a orientação de hoje."
                          defaultValue={iniciais.atividade}
                          maxLength={2000}
                          required
                          disabled={pendente !== null}
                          erro={erroResumo}
                        />
                      </div>
                      <div hidden={etapa !== 2}>
                        <AreaTexto
                          id={`${prefixoSintese}-proximo`}
                          rotulo="O que ficou pendente? (opcional)"
                          placeholder="Ex.: Conferir se o material combinado já chegou."
                          defaultValue={iniciais.proximo}
                          maxLength={2000}
                          disabled={pendente !== null}
                        />
                      </div>
                      {etapa === 3 ? (
                        <>
                          <TrechoPassagem titulo="Resumo" texto={iniciais.atividade} />
                          <TrechoPassagem titulo="Pendências" texto={iniciais.proximo} />
                          <Linha>{`Passagem de ${(pendente?.entrada.conteudo.data ?? diaPassagem).split('-').reverse().join('/')} · ${pendente?.entrada.conteudo.area ?? areaPassagem}`}</Linha>
                          <Linha>
                            Ao confirmar, a equipe receberá o resumo e o turno será encerrado.
                          </Linha>
                        </>
                      ) : null}
                    </div>
                  ) : areaPassagem !== null ? (
                    <CamposSintese
                      key={carga}
                      areas={[areaPassagem]}
                      prefixo={prefixoSintese}
                      iniciais={iniciais}
                      desabilitado={pendente !== null}
                    />
                  ) : null}
                </div>
                {avisoArea ? <Linha>{avisoArea}</Linha> : null}
                {!encerramentoGuiado ? (
                  <Linha>
                    A síntese será publicada no Diário para a equipe e vinculada a este turno na
                    mesma operação.
                  </Linha>
                ) : null}
                {pendente ? (
                  <Linha>
                    Publicação anterior sem confirmação. A repetição usa os mesmos dados e a mesma
                    chave; consulte antes de repetir.
                  </Linha>
                ) : null}
                {versaoDivergente ? (
                  <Linha>
                    Outra versão está vigente. A tentativa pendente não será reapresentada com
                    versão alterada automaticamente.
                  </Linha>
                ) : null}
                <div className="meu-turno-passagem-acao">
                  {encerramentoGuiado && etapa !== 1 && !pendente ? (
                    <Botao aoAtivar={() => mudarEtapa(etapa === 3 ? 2 : 1)}>Voltar</Botao>
                  ) : null}
                  <Botao peso="principal" tipo="submit" disabled={versaoDivergente || travado}>
                    {encerramentoGuiado
                      ? pendente
                        ? 'Repetir publicação e encerrar'
                        : etapa === 3
                          ? 'Confirmar encerramento'
                          : 'Continuar'
                      : pendente
                        ? 'Repetir publicação pendente'
                        : 'Publicar resumo para o próximo turno'}
                  </Botao>
                </div>
              </Formulario>
            ) : null}
          </>
        )}
      </Esqueleto>
      <div className="flex min-w-0 flex-wrap gap-3">
        <Botao disabled={ocupada} aoAtivar={() => void executar(carregar)}>
          Consultar passagem
        </Botao>
        <Botao
          hidden={!podeDescartar || turno.situacao !== 'aberto'}
          disabled={ocupada}
          aoAtivar={() => {
            if (
              ocupadaRef.current ||
              !publicacaoRef.current ||
              !recusaDefinitivaRef.current ||
              !consultaAposRecusaRef.current
            )
              return;
            rascunhoRef.current = publicacaoRef.current.entrada.conteudo;
            camposRascunhoRef.current = null;
            publicacaoRef.current = null;
            novaVersaoRef.current = true;
            definirPodeDescartar(false);
            void executar(carregar);
          }}
        >
          Descartar tentativa e editar síntese
        </Botao>
      </div>
    </div>
  );
}
