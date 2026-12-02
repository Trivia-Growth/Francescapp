import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { z } from 'zod';
import {
  type andamentoCasoSchema,
  type etapaCasoEquipeSchema,
  etapaCasoSchema,
  type historicoEtapaCasoSchema,
  registrarEtapaCasoSchema,
} from '../packages/contracts/src/etapas-caso.js';
import { exigeNovoAcesso, FalhaApi, mensagemFalha, resultadoIncerto, semPermissao } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { dataDeInstante } from './datas.js';

type Etapa = z.infer<typeof etapaCasoSchema>;
type EtapaAtual = z.infer<typeof etapaCasoEquipeSchema>;
type Andamento = z.infer<typeof andamentoCasoSchema>;
type Historico = z.infer<typeof historicoEtapaCasoSchema>;
type Comando = z.infer<typeof registrarEtapaCasoSchema>;
type Executar = <T>(operacao: () => Promise<T>, sinal: AbortSignal) => Promise<T>;

const rotulos: Record<Etapa, string> = {
  diagnostico: 'Diagnóstico',
  planejamento: 'Planejamento',
  implementacao: 'Implementação',
  coordenacao: 'Coordenação',
  monitoramento: 'Monitoramento',
};

type Leitura<T> = {
  ler: (sinal: AbortSignal) => Promise<T>;
  lido?: () => T | undefined;
};

export type FontesEtapaEAndamento = {
  etapa: Leitura<EtapaAtual>;
  andamento: Leitura<Andamento>;
  historico: (sinal: AbortSignal, antes?: number) => Promise<Historico>;
  registrar: (comando: Comando, chave: string, sinal: AbortSignal) => Promise<void>;
  invalidarEtapa: () => void;
  confirmarVinculo: (sinal: AbortSignal) => Promise<unknown>;
};

type Estado<T> =
  | { fase: 'carregando'; anterior?: T | undefined }
  | { fase: 'pronto'; dado: T }
  | { fase: 'erro'; erro: unknown };

function usarLeitura<T>({ ler, lido }: Leitura<T>, executar: Executar) {
  const [estado, definirEstado] = useState<Estado<T>>(() => ({
    fase: 'carregando',
    anterior: lido?.(),
  }));
  const [tentativa, definirTentativa] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: o botão de recuperação solicita outra leitura.
  useEffect(() => {
    const controle = new AbortController();
    const { signal } = controle;
    void executar(() => ler(signal), signal).then(
      (dado) => {
        if (!signal.aborted) definirEstado({ fase: 'pronto', dado });
      },
      (erro) => {
        if (!signal.aborted) definirEstado({ fase: 'erro', erro });
      },
    );
    return () => controle.abort();
  }, [executar, ler, tentativa]);
  return {
    estado,
    reler: () => {
      definirEstado({ fase: 'carregando' });
      definirTentativa((anterior) => anterior + 1);
    },
  };
}

function fechado(erro: unknown) {
  return erro instanceof FalhaApi && erro.status === 404 && erro.codigo === 'nao_encontrado';
}

function Bloco<T>({
  titulo,
  leitura,
  children,
}: {
  titulo: string;
  leitura: ReturnType<typeof usarLeitura<T>>;
  children: (dado: T) => ReactNode;
}) {
  const id = useId();
  const { estado, reler } = leitura;
  if (estado.fase === 'erro' && fechado(estado.erro)) return null;

  const dado =
    estado.fase === 'pronto'
      ? estado.dado
      : estado.fase === 'carregando'
        ? estado.anterior
        : undefined;
  return (
    <section
      aria-labelledby={id}
      className="grid min-w-0 gap-sistema-2 rounded-cartao border border-sistema-contorno bg-sistema-superficie p-sistema-4"
    >
      <h3 id={id} className="m-0 font-sans text-item">
        {titulo}
      </h3>
      {estado.fase === 'erro' ? (
        semPermissao(estado.erro) ? (
          <output>Esta área não está disponível para o seu acesso.</output>
        ) : (
          <div>
            <p role="alert">{mensagemFalha(estado.erro)}</p>
            <Botao aoAtivar={reler}>Tentar novamente</Botao>
          </div>
        )
      ) : (
        <Esqueleto
          ocupado={estado.fase === 'carregando'}
          aria-label={`Carregando ${titulo.toLowerCase()}…`}
        >
          {dado === undefined ? null : children(dado)}
        </Esqueleto>
      )}
    </section>
  );
}

function PaginaHistorico({
  consultar,
  executar,
  antes,
  avancar,
}: {
  consultar: FontesEtapaEAndamento['historico'];
  executar: Executar;
  antes?: number | undefined;
  avancar: (antes?: number) => void;
}) {
  const ler = useCallback((sinal: AbortSignal) => consultar(sinal, antes), [consultar, antes]);
  const leitura = usarLeitura({ ler }, executar);
  return (
    <Bloco titulo="Histórico de etapas" leitura={leitura}>
      {({ itens, proxima_versao }) => (
        <>
          {itens.length ? (
            <ol className="m-0 grid gap-sistema-2 pl-sistema-4">
              {itens.map((item) => (
                <li key={item.id} className="wrap-anywhere">
                  <strong>{rotulos[item.etapa]}</strong>
                  {item.etapa_anterior ? ` · De ${rotulos[item.etapa_anterior]}` : ''}
                  <p className="m-0">{dataDeInstante(item.criada_em)}</p>
                  {item.motivo ? <p className="m-0">{item.motivo}</p> : null}
                </li>
              ))}
            </ol>
          ) : (
            <p>Nenhuma mudança de etapa registrada.</p>
          )}
          <div className="flex flex-wrap gap-sistema-2">
            {antes ? <Botao aoAtivar={() => avancar()}>Voltar ao início do histórico</Botao> : null}
            {proxima_versao ? (
              <Botao aoAtivar={() => avancar(proxima_versao)}>Mudanças anteriores</Botao>
            ) : null}
          </div>
        </>
      )}
    </Bloco>
  );
}

type Resultado = 'confirmada' | 'conflito' | 'recusada' | 'indisponivel';

function EditorEtapa({
  atual,
  registrar,
  executar,
  finalizar,
  cancelar,
  alteracaoPendente,
}: {
  atual: EtapaAtual;
  registrar: FontesEtapaEAndamento['registrar'];
  executar: Executar;
  finalizar: (resultado: Resultado) => void;
  cancelar: () => void;
  alteracaoPendente: (pendente: boolean) => void;
}) {
  const campo = useRef<HTMLSelectElement>(null);
  const requisicao = useRef<AbortController | null>(null);
  const intencao = useRef<{ comando: Comando; chave: string } | null>(null);
  const [etapa, definirEtapa] = useState('');
  const [motivo, definirMotivo] = useState('');
  const [salvando, definirSalvando] = useState(false);
  const [incerta, definirIncerta] = useState(false);
  const [falha, definirFalha] = useState('');

  useLayoutEffect(() => {
    campo.current?.focus();
    return () => requisicao.current?.abort();
  }, []);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (requisicao.current) return;
    if (!intencao.current) {
      const validado = registrarEtapaCasoSchema.safeParse({
        etapa,
        versao_esperada: atual.versao,
        ...(motivo.trim() ? { motivo } : {}),
      });
      if (!validado.success || validado.data.etapa === atual.etapa) return;
      intencao.current = { comando: validado.data, chave: crypto.randomUUID() };
    }
    const { comando, chave } = intencao.current;
    const controle = new AbortController();
    requisicao.current = controle;
    alteracaoPendente(true);
    definirSalvando(true);
    definirFalha('');
    try {
      await executar(() => registrar(comando, chave, controle.signal), controle.signal);
      if (!controle.signal.aborted) finalizar('confirmada');
    } catch (erro) {
      if (controle.signal.aborted || (exigeNovoAcesso(erro) && !semPermissao(erro))) return;
      if (semPermissao(erro)) finalizar('recusada');
      else if (fechado(erro)) finalizar('indisponivel');
      else if (erro instanceof FalhaApi && erro.status === 409) finalizar('conflito');
      else if (resultadoIncerto(erro)) {
        definirIncerta(true);
        definirFalha(
          'Não foi possível confirmar a mudança. Confira a mesma solicitação antes de registrar outra.',
        );
      } else {
        intencao.current = null;
        definirIncerta(false);
        definirFalha(mensagemFalha(erro));
      }
    } finally {
      requisicao.current = null;
      if (!controle.signal.aborted) definirSalvando(false);
    }
  }

  return (
    <form className="grid gap-sistema-2" onSubmit={(evento) => void enviar(evento)}>
      <fieldset
        disabled={salvando || incerta}
        className="m-0 grid min-w-0 gap-sistema-2 border-0 p-0"
      >
        <label className="grid gap-1">
          Nova etapa
          <select
            ref={campo}
            required
            value={etapa}
            className="min-h-alvo-toque rounded border border-sistema-contorno"
            onChange={(evento) => {
              definirEtapa(evento.currentTarget.value);
              alteracaoPendente(true);
            }}
          >
            <option value="">Escolha a etapa</option>
            {etapaCasoSchema.options
              .filter((opcao) => opcao !== atual.etapa)
              .map((opcao) => (
                <option key={opcao} value={opcao}>
                  {rotulos[opcao]}
                </option>
              ))}
          </select>
        </label>
        <label className="grid gap-1">
          Motivo (opcional)
          <textarea
            value={motivo}
            maxLength={500}
            className="min-h-alvo-toque rounded border border-sistema-contorno"
            onChange={(evento) => {
              definirMotivo(evento.currentTarget.value);
              alteracaoPendente(true);
            }}
          />
        </label>
      </fieldset>
      {falha ? <p role="alert">{falha}</p> : null}
      <div className="flex flex-wrap gap-sistema-2">
        <Botao tipo="submit" peso="principal" salvando={salvando}>
          {incerta ? 'Conferir a mesma solicitação' : 'Salvar etapa'}
        </Botao>
        {incerta ? null : (
          <Botao disabled={salvando} aoAtivar={cancelar}>
            Cancelar
          </Botao>
        )}
      </div>
    </form>
  );
}

export function EtapaEAndamento({
  fontes,
  acessoPerdido,
  alteracaoPendente,
}: {
  fontes: FontesEtapaEAndamento;
  acessoPerdido: (erro: unknown) => boolean;
  alteracaoPendente: (pendente: boolean) => void;
}) {
  const escopo = useRef<AbortController | null>(null);
  const reconfirmacao = useRef<Promise<void> | null>(null);
  const [acesso, definirAcesso] = useState<'livre' | 'confirmando' | 'inconclusivo'>('livre');
  const [historico, abrirHistorico] = useState(false);
  const [antes, definirAntes] = useState<number>();
  const [editando, definirEditando] = useState(false);
  const [resultado, definirResultado] = useState<Resultado>();
  const focoResultado = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const controle = new AbortController();
    escopo.current = controle;
    return () => {
      controle.abort();
      reconfirmacao.current = null;
    };
  }, []);

  const reconfirmar = useCallback(() => {
    if (reconfirmacao.current) return reconfirmacao.current;
    const sinal = escopo.current?.signal;
    if (!sinal || sinal.aborted) return Promise.resolve();
    definirAcesso('confirmando');
    const leitura = fontes
      .confirmarVinculo(sinal)
      .then(
        () => {
          if (!sinal.aborted) definirAcesso('livre');
        },
        (erro: unknown) => {
          if (sinal.aborted) return;
          definirAcesso('inconclusivo');
          if (exigeNovoAcesso(erro)) acessoPerdido(erro);
        },
      )
      .finally(() => {
        if (!sinal.aborted) reconfirmacao.current = null;
      });
    reconfirmacao.current = leitura;
    return leitura;
  }, [fontes, acessoPerdido]);

  const executar = useCallback<Executar>(
    async (operacao, sinal) => {
      try {
        sinal.throwIfAborted();
        const dado = await operacao();
        sinal.throwIfAborted();
        return dado;
      } catch (erro) {
        sinal.throwIfAborted();
        if (semPermissao(erro)) await reconfirmar();
        else if (exigeNovoAcesso(erro)) acessoPerdido(erro);
        sinal.throwIfAborted();
        throw erro;
      }
    },
    [acessoPerdido, reconfirmar],
  );

  const etapa = usarLeitura(fontes.etapa, executar);
  const andamento = usarLeitura(fontes.andamento, executar);
  useEffect(() => {
    if (resultado) focoResultado.current?.focus();
  }, [resultado]);

  function finalizar(confirmacao: Resultado) {
    alteracaoPendente(false);
    definirEditando(false);
    definirResultado(confirmacao);
    if (confirmacao === 'recusada') return;
    fontes.invalidarEtapa();
    definirAntes(undefined);
    etapa.reler();
  }

  if (
    acesso === 'livre' &&
    etapa.estado.fase === 'erro' &&
    fechado(etapa.estado.erro) &&
    andamento.estado.fase === 'erro' &&
    fechado(andamento.estado.erro)
  )
    return null;

  return (
    <>
      {acesso === 'confirmando' ? <output>Confirmando acesso ao caso…</output> : null}
      {acesso === 'inconclusivo' ? (
        <div>
          <p role="alert">Não foi possível confirmar o acesso ao caso.</p>
          <Botao aoAtivar={() => void reconfirmar()}>Confirmar acesso novamente</Botao>
        </div>
      ) : null}
      <div hidden={acesso !== 'livre'}>
        <div className="grid gap-sistema-4">
          <Bloco titulo="Etapa atual" leitura={etapa}>
            {(atual) => (
              <>
                <p className="m-0">
                  {atual.etapa ? rotulos[atual.etapa] : 'Sem etapa registrada.'}
                </p>
                {atual.motivos_atencao.length ? (
                  <>
                    <h4 className="m-0">Motivos de atenção</h4>
                    <ul className="m-0 list-disc pl-sistema-4">
                      {Array.from(new Set(atual.motivos_atencao), (motivo) => (
                        <li key={motivo} className="wrap-anywhere">
                          {motivo}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {etapa.estado.fase === 'pronto' ? (
                  <div className="flex flex-wrap gap-sistema-2">
                    <Botao
                      aria-expanded={historico}
                      aoAtivar={() => {
                        abrirHistorico(!historico);
                        definirAntes(undefined);
                      }}
                    >
                      {historico ? 'Fechar histórico' : 'Ver histórico de etapas'}
                    </Botao>
                    {atual.pode_alterar &&
                    atual.versao < 2147483647 &&
                    !editando &&
                    resultado !== 'recusada' ? (
                      <Botao
                        aoAtivar={() => {
                          definirResultado(undefined);
                          definirEditando(true);
                        }}
                      >
                        Alterar etapa
                      </Botao>
                    ) : null}
                  </div>
                ) : null}
                {editando && etapa.estado.fase === 'pronto' ? (
                  <EditorEtapa
                    atual={atual}
                    registrar={fontes.registrar}
                    executar={executar}
                    alteracaoPendente={alteracaoPendente}
                    finalizar={finalizar}
                    cancelar={() => {
                      definirEditando(false);
                      alteracaoPendente(false);
                    }}
                  />
                ) : null}
              </>
            )}
          </Bloco>
          {resultado && (resultado !== 'indisponivel' || etapa.estado.fase === 'carregando') ? (
            <p
              ref={focoResultado}
              tabIndex={-1}
              role={resultado === 'confirmada' ? 'status' : 'alert'}
            >
              {
                {
                  confirmada: 'Etapa registrada.',
                  conflito:
                    'A mudança não foi confirmada. Confira a etapa atual antes de registrar outra.',
                  recusada: 'A alteração da etapa não está disponível para o seu acesso.',
                  indisponivel: 'A alteração da etapa está indisponível.',
                }[resultado]
              }
            </p>
          ) : null}
          <Bloco titulo="Andamento do plano" leitura={andamento}>
            {({ andamento: progresso }) =>
              progresso ? (
                <>
                  <p className="m-0">
                    {progresso.concluidos} de {progresso.total} objetivos vigentes atingidos
                  </p>
                  <progress
                    className="w-full"
                    aria-label="Objetivos vigentes atingidos"
                    value={progresso.concluidos}
                    max={progresso.total}
                  />
                </>
              ) : (
                <p className="m-0">Sem objetivos vigentes.</p>
              )
            }
          </Bloco>
          {historico && etapa.estado.fase === 'pronto' ? (
            <PaginaHistorico
              key={antes ?? 'inicio'}
              consultar={fontes.historico}
              executar={executar}
              antes={antes}
              avancar={definirAntes}
            />
          ) : null}
        </div>
      </div>
    </>
  );
}
