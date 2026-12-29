import { nomeExibicao } from './rotulo-exibicao.js';
import { CalendarClock, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type {
  ComandoRevisaoPlano,
  LembreteRevisaoPlano,
  RevisaoPlano,
} from '../packages/contracts/src/revisao-plano.js';
import type { ProgressoObjetivos } from '../packages/contracts/src/progresso-objetivos.js';
import { type ClienteFFCM, exigeNovoAcesso, FalhaApi, semPermissao } from './api.js';
import { Botao, classesBotao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { hashFicha } from './ficha-paciente.js';
import {
  type EscolhaNivel,
  type EstadoProgresso,
  NiveisDaRevisao,
  objetivosAvaliaveis,
  ProgressoDosObjetivos,
} from './progresso-objetivos.js';

function dataCurta(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

function ignoraAusencia(erro: unknown): boolean {
  return erro instanceof FalhaApi && [401, 403, 404].includes(erro.status);
}

export function LembretesDeRevisao({ api }: { api: ClienteFFCM }) {
  const titulo = useId();
  const [expandido, definirExpandido] = useState(false);
  const [lembretes, definirLembretes] = useState<LembreteRevisaoPlano[]>([]);
  const [falhou, definirFalha] = useState(false);
  const [tentativa, tentar] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: A contagem aciona uma nova consulta.
  useEffect(() => {
    const controle = new AbortController();
    definirFalha(false);
    api.lembretesRevisaoPlano(controle.signal).then(
      (dados) => {
        if (!controle.signal.aborted) definirLembretes(dados);
      },
      (erro: unknown) => {
        if (!controle.signal.aborted) {
          definirLembretes([]);
          definirFalha(!ignoraAusencia(erro));
        }
      },
    );
    const atualizarAoVoltar = () => {
      if (document.visibilityState === 'hidden') {
        controle.abort();
        definirLembretes([]);
        definirExpandido(false);
        definirFalha(false);
      } else {
        tentar((valor) => valor + 1);
      }
    };
    document.addEventListener('visibilitychange', atualizarAoVoltar);
    return () => {
      controle.abort();
      document.removeEventListener('visibilitychange', atualizarAoVoltar);
    };
  }, [api, tentativa]);

  if (!lembretes.length && !falhou) return null;
  const visiveis = expandido ? lembretes : lembretes.slice(0, 3);
  const restantes = lembretes.length - 3;

  return (
    <section className="francescato-painel grid gap-sistema-2" aria-labelledby={titulo}>
      <header className="francescato-painel-cabecalho">
        <h3 id={titulo}>
          <CalendarClock size={18} aria-hidden="true" /> Revisões do plano
        </h3>
      </header>
      {falhou ? (
        <div className="flex flex-wrap items-center gap-sistema-2">
          <output>Não foi possível consultar os lembretes.</output>
          <Botao aoAtivar={() => tentar((valor) => valor + 1)}>Tentar novamente</Botao>
        </div>
      ) : (
        <ul id={`${titulo}-lista`} className="m-0 list-none divide-y divide-sistema-divisor p-0">
          {visiveis.map((item) => (
            <li key={item.paciente_id}>
              <a
                className="flex min-h-alvo-toque items-center justify-between gap-sistema-3 rounded-sistema-controle p-sistema-2 no-underline hover:bg-francescato-areia"
                href={hashFicha(item.paciente_id, 'plano')}
              >
                <span className="grid gap-sistema-1">
                  <strong>{nomeExibicao(item.nome)}</strong>
                  <span className="text-corpo text-sistema-texto-secundario">
                    {item.estado === 'vencida' ? 'Vencida. Prazo em ' : 'Prevista para '}
                    <time dateTime={item.proxima_revisao}>{dataCurta(item.proxima_revisao)}</time>
                  </span>
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {restantes > 0 ? (
        <div>
          <Botao
            peso="discreto"
            aria-expanded={expandido}
            aria-controls={`${titulo}-lista`}
            aoAtivar={() => definirExpandido((aberto) => !aberto)}
          >
            {expandido
              ? 'Mostrar menos'
              : `Ver mais ${restantes} ${restantes === 1 ? 'revisão' : 'revisões'}`}
          </Botao>
        </div>
      ) : null}
    </section>
  );
}

export function RevisaoDoPlano({
  api,
  pacienteId,
  aoConsultar,
  progresso,
  aoRegistrarProgresso,
  preferencias = false,
  acessoPerdido,
}: {
  api: ClienteFFCM;
  pacienteId: string;
  progresso?: ProgressoObjetivos;
  preferencias?: boolean;
  acessoPerdido?: (erro: unknown) => void;
  aoConsultar?: (podeAplicar: boolean) => void;
  aoRegistrarProgresso?: (progresso: ProgressoObjetivos) => void;
}) {
  const titulo = useId();
  const rotuloDias = useId();
  const [dados, definirDados] = useState<RevisaoPlano | undefined>();
  const [dias, definirDias] = useState('');
  const [aviso, avisar] = useState('');
  const [carregando, definirCarregando] = useState(true);
  const [reler, definirReleitura] = useState(0);
  const [ocupada, definirOcupada] = useState(false);
  const [confirmar, definirConfirmacao] = useState(false);
  const [escolhas, definirEscolhas] = useState<Record<string, EscolhaNivel>>({});
  const operacao = useRef<AbortController | null>(null);
  const botaoRegistro = useRef<HTMLButtonElement>(null);
  const botaoConfirmar = useRef<HTMLButtonElement>(null);
  const voltandoDaConfirmacao = useRef(false);

  useEffect(() => {
    if (confirmar) botaoConfirmar.current?.focus();
    else if (voltandoDaConfirmacao.current) botaoRegistro.current?.focus();
    voltandoDaConfirmacao.current = confirmar;
  }, [confirmar]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: A contagem aciona uma nova consulta.
  useEffect(() => {
    const controle = new AbortController();
    definirCarregando(true);
    api.consultarRevisaoPlano(pacienteId, controle.signal).then(
      (resultado) => {
        if (controle.signal.aborted) return;
        definirDados(resultado);
        definirDias(String(resultado.intervalo_dias));
        definirCarregando(false);
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        const acessoIndisponivel = ignoraAusencia(erro);
        if (acessoIndisponivel) aoConsultar?.(false);
        definirDados(undefined);
        if (exigeNovoAcesso(erro) && !semPermissao(erro)) acessoPerdido?.(erro);
        avisar(acessoIndisponivel ? '' : 'Não foi possível consultar a revisão do plano.');
        definirCarregando(false);
      },
    );
    return () => {
      controle.abort();
      operacao.current?.abort();
    };
  }, [api, pacienteId, reler, aoConsultar, acessoPerdido]);

  async function gravar(comando: ComandoRevisaoPlano) {
    if (operacao.current) return;
    const controle = new AbortController();
    operacao.current = controle;
    definirOcupada(true);
    avisar('');
    const avaliaveis = new Set(
      objetivosAvaliaveis(progresso?.objetivos ?? []).map((o) => o.objetivo_id),
    );
    const niveis = Object.entries(escolhas)
      .filter(([objetivoId]) => avaliaveis.has(objetivoId))
      .map(([objetivo_id, { nivel, observacao }]) => ({
        objetivo_id,
        nivel,
        ...(observacao.trim() ? { observacao: observacao.trim() } : {}),
      }));
    try {
      let resultado: RevisaoPlano;
      if (comando.acao === 'registrar' && niveis.length) {
        // FR-117: a revisão e os níveis gravam juntos, na mesma transação.
        const registro = await api.registrarProgressoObjetivos(
          pacienteId,
          { versao: comando.versao, niveis },
          controle.signal,
        );
        resultado = registro.revisao;
        if (!controle.signal.aborted) aoRegistrarProgresso?.(registro.progresso);
      } else resultado = await api.gravarRevisaoPlano(pacienteId, comando, controle.signal);
      if (controle.signal.aborted) return;
      if (comando.acao === 'registrar') definirEscolhas({});
      definirDados(resultado);
      definirDias(String(resultado.intervalo_dias));
      definirConfirmacao(false);
      avisar(
        comando.acao === 'ajustar'
          ? 'Cadência atualizada.'
          : niveis.length
            ? `Revisão registrada com ${niveis.length} ${niveis.length === 1 ? 'nível' : 'níveis'} de alcance.`
            : 'Revisão registrada.',
      );
    } catch (erro) {
      if (controle.signal.aborted) return;
      definirDados(undefined);
      definirConfirmacao(false);
      if (exigeNovoAcesso(erro) && !semPermissao(erro)) acessoPerdido?.(erro);
      avisar(
        erro instanceof FalhaApi && erro.status === 409
          ? 'O plano foi atualizado em outra sessão. Confira o novo prazo.'
          : 'Não foi possível confirmar a alteração. Confira o prazo antes de tentar novamente.',
      );
      definirReleitura((valor) => valor + 1);
    } finally {
      operacao.current = null;
      if (!controle.signal.aborted) definirOcupada(false);
    }
  }

  const podeAplicar = dados?.pode_registrar;
  useEffect(() => {
    if (podeAplicar !== undefined) aoConsultar?.(podeAplicar);
  }, [aoConsultar, podeAplicar]);

  if (!preferencias && !carregando && !dados && !aviso) return null;

  return (
    <section
      className="francescato-painel grid gap-sistema-3 [--francescato-recuo:var(--espaco-4)] lateral:[--francescato-recuo:var(--espaco-5)]"
      aria-labelledby={titulo}
      aria-busy={carregando || ocupada}
    >
      <header className="francescato-painel-cabecalho">
        <h3 id={titulo}>
          <CalendarClock size={18} aria-hidden="true" />{' '}
          {preferencias ? 'Intervalo de revisão do plano' : 'Revisão do plano'}
        </h3>
      </header>
      {carregando ? <output>Consultando prazo de revisão…</output> : null}
      {preferencias && !carregando && !dados && !aviso ? (
        <p>Intervalo indisponível para este caso.</p>
      ) : null}
      {dados ? (
        <>
          {!preferencias ? (
            <div className="grid gap-sistema-1">
              <p className="font-semibold">
                {dados.ultima_revisao ? 'Próxima revisão em ' : 'Primeira revisão prevista para '}
                <time dateTime={dados.proxima_revisao}>{dataCurta(dados.proxima_revisao)}</time>
              </p>
              <div className="flex flex-wrap items-center gap-sistema-2">
                {dados.estado !== 'em_dia' ? (
                  <MarcaEstado
                    tom="suave"
                    className={
                      dados.estado === 'vencida'
                        ? 'bg-sistema-fundo-aviso text-sistema-aviso'
                        : undefined
                    }
                  >
                    {dados.estado === 'vencida' ? 'Revisão vencida' : 'Revisão se aproximando'}
                  </MarcaEstado>
                ) : null}
                <p className="text-corpo text-sistema-texto-secundario">
                  A cada {dados.intervalo_dias} {dados.intervalo_dias === 1 ? 'dia' : 'dias'}.
                </p>
              </div>
            </div>
          ) : null}
          {preferencias && dados.pode_ajustar ? (
            <form
              className="m-0 grid gap-sistema-3"
              onSubmit={(evento) => {
                evento.preventDefault();
                if (Number(dias) === dados.intervalo_dias) return;
                void gravar({
                  acao: 'ajustar',
                  versao: dados.cadencia_versao,
                  intervalo_dias: Number(dias),
                });
              }}
            >
              <p>A cada quantos dias a equipe deve reavaliar o plano?</p>
              <Campo
                id={rotuloDias}
                rotulo="Intervalo em dias"
                tipo="number"
                placeholder="ex.: 30"
                dicaContextual="intervaloRevisaoPlano"
                inputMode="numeric"
                min={1}
                max={36500}
                required
                value={dias}
                disabled={ocupada}
                classeEnvelope="mb-0"
                className="max-w-formulario rounded-sistema-controle"
                onChange={(evento) => definirDias(evento.currentTarget.value)}
              />
              <div className="flex justify-end">
                <Botao
                  tipo="submit"
                  aria-disabled={ocupada || Number(dias) === dados.intervalo_dias}
                >
                  Salvar intervalo
                </Botao>
              </div>
            </form>
          ) : null}
          {preferencias && !dados.pode_ajustar ? (
            <p>
              A cada {dados.intervalo_dias} {dados.intervalo_dias === 1 ? 'dia' : 'dias'}.
            </p>
          ) : null}
          {!preferencias && dados.pode_ajustar ? (
            <div>
              <a
                className={classesBotao({ peso: 'discreto' })}
                href={hashFicha(pacienteId, 'preferencias')}
              >
                Editar intervalo de revisão
              </a>
            </div>
          ) : null}
          {!preferencias && dados.pode_registrar ? (
            confirmar ? (
              <div className="grid gap-sistema-2">
                <p>
                  Ao confirmar, você registra a revisão de hoje com as avaliações preenchidas e
                  recalcula o próximo prazo do plano.
                </p>
                {progresso ? (
                  <NiveisDaRevisao
                    objetivos={progresso.objetivos}
                    escolhas={escolhas}
                    desabilitado={ocupada}
                    alterar={(objetivoId, escolha) =>
                      definirEscolhas((atuais) => {
                        const { [objetivoId]: _anterior, ...resto } = atuais;
                        return escolha ? { ...resto, [objetivoId]: escolha } : resto;
                      })
                    }
                  />
                ) : null}
                <div className="flex flex-wrap gap-sistema-2">
                  <Botao
                    peso="principal"
                    ref={botaoConfirmar}
                    salvando={ocupada}
                    aoAtivar={() =>
                      void gravar({ acao: 'registrar', versao: dados.revisao_versao })
                    }
                  >
                    Confirmar revisão
                  </Botao>
                  <Botao
                    aria-disabled={ocupada}
                    aoAtivar={() => {
                      definirEscolhas({});
                      definirConfirmacao(false);
                    }}
                  >
                    Cancelar
                  </Botao>
                </div>
              </div>
            ) : (
              <div>
                <Botao
                  ref={botaoRegistro}
                  peso="principal"
                  aria-disabled={ocupada}
                  aoAtivar={() => definirConfirmacao(true)}
                >
                  Registrar revisão
                </Botao>
                {progresso && objetivosAvaliaveis(progresso.objetivos).length > 0 ? (
                  <p className="mt-sistema-2 text-corpo text-sistema-texto-secundario">
                    Para registrar o progresso, abra a revisão e avalie os objetivos. Ao confirmar,
                    o próximo prazo do plano será recalculado.
                  </p>
                ) : null}
              </div>
            )
          ) : null}
        </>
      ) : null}
      {aviso ? <output>{aviso}</output> : null}
      {!carregando && !dados && aviso ? (
        <div>
          <Botao aoAtivar={() => definirReleitura((valor) => valor + 1)}>Tentar novamente</Botao>
        </div>
      ) : null}
    </section>
  );
}

function useProgresso(api: ClienteFFCM, pacienteId: string, familia: boolean) {
  const [estado, definirEstado] = useState<EstadoProgresso>({ fase: 'lendo' });
  const [tentativa, tentar] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: A contagem aciona uma nova consulta.
  useEffect(() => {
    const controle = new AbortController();
    definirEstado({ fase: 'lendo' });
    api.consultarProgressoObjetivos(pacienteId, familia, controle.signal).then(
      (dados) => {
        if (!controle.signal.aborted) definirEstado({ fase: 'pronto', dados });
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        // Sem acesso, flag desligada ou rota ausente: o painel some sem afetar o Plano.
        definirEstado(
          ignoraAusencia(erro) ? { fase: 'pronto', dados: { objetivos: [] } } : { fase: 'erro' },
        );
      },
    );
    return () => controle.abort();
  }, [api, pacienteId, familia, tentativa]);
  return {
    estado,
    definirEstado,
    tentarNovamente: () => tentar((valor) => valor + 1),
  };
}

/** Revisão (J9) e progresso (FR-117) da equipe, com uma única leitura do progresso. */
export function RevisaoEProgresso({
  api,
  pacienteId,
  nomeDoUsuario,
  aoConsultar,
}: {
  api: ClienteFFCM;
  pacienteId: string;
  nomeDoUsuario?: (usuarioId: string) => string | undefined;
  aoConsultar?: (podeAplicar: boolean) => void;
}) {
  const { estado, definirEstado, tentarNovamente } = useProgresso(api, pacienteId, false);
  return (
    <>
      <RevisaoDoPlano
        api={api}
        pacienteId={pacienteId}
        aoConsultar={aoConsultar}
        progresso={estado.fase === 'pronto' ? estado.dados : undefined}
        aoRegistrarProgresso={(dados) => definirEstado({ fase: 'pronto', dados })}
      />
      <ProgressoDosObjetivos
        estado={estado}
        nomeDoUsuario={nomeDoUsuario}
        tentarNovamente={tentarNovamente}
      />
    </>
  );
}

/** Na família, só o publicado; nada aparece enquanto não houver medida ou nível publicado. */
export function ProgressoFamilia({ api, pacienteId }: { api: ClienteFFCM; pacienteId: string }) {
  const { estado, tentarNovamente } = useProgresso(api, pacienteId, true);
  if (estado.fase === 'lendo') return null;
  return <ProgressoDosObjetivos estado={estado} familia tentarNovamente={tentarNovamente} />;
}
