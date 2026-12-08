/** Turno próprio com execução do cuidado e consentimento de localização, numa árvore só
 *  (VIS-018).
 *
 *  Era o último módulo imperativo do bloco: criava duas `div`, montava o consentimento numa
 *  e o turno na outra, e entregava ao turno uma função que montava a execução numa terceira
 *  `div` criada pelo React. Agora consentimento, turno, execução e passagem são componentes
 *  da mesma árvore, e nenhum deles monta DOM em contêiner alheio.
 *
 *  O que continua igual: a pendência agregada (consentimento OU turno OU execução) é o que
 *  chega a quem hospeda; o consentimento é o mesmo controlador, entregue ao turno para a
 *  coleta na abertura e no encerramento; e desmontar encerra também o serviço da execução. */
import { useCallback, useRef, useState } from 'react';
import type { ServicoTurnoExecucao } from './servico-turno-execucao-http.ts';
import type { Turno } from '../packages/contracts/src/turno.ts';
import type { ServicoTurnoHttp } from './servico-turno-http.ts';
import type { PortasConversaoOcorrencia } from './turno-execucao-conversao.js';
import { ConsentimentoTurno, usarConsentimentoTurno } from './turno-execucao-localizacao.js';
import { ExecucaoTurno } from './turno-execucao.js';
import { TelaTurnoProprio } from './turno-proprio.js';
import { FichaPlantao, type ServicosFichaPlantao } from './ficha-plantao.js';

type Opcoes = {
  usuarioId: string;
  administrador: boolean;
  diarioNoTurno?: boolean;
  acessoPerdido(erro?: unknown): void;
  alteracaoPendente(valor: boolean): void;
  acompanharRevalidacao?(revalidar: (sinal: AbortSignal) => Promise<void>): () => void;
  conversao?: PortasConversaoOcorrencia;
  criarServicosFicha?(): ServicosFichaPlantao;
  confirmarAberturaNoBotao?: boolean;
  turnoParaEncerrar?: string;
  nomeDoCaso?(pacienteId: string): Promise<string | undefined>;
  /** Repassado a `ExecucaoTurno`: só CM responsável vigente e Administradora exportam o caso. */
  exportaCaso?: boolean;
};

export function TurnoComExecucao({
  pacienteId,
  nomeCaso,
  turno,
  execucao,
  opcoes,
}: {
  pacienteId: string;
  nomeCaso?: string;
  turno: ServicoTurnoHttp;
  execucao: ServicoTurnoExecucao;
  opcoes: Opcoes;
}) {
  const opcoesRef = useRef(opcoes);
  const servicosFicha = useRef<ServicosFichaPlantao | null>(null);
  opcoesRef.current = opcoes;
  const pendencias = useRef(new Map<string, boolean>());
  const pendente = useCallback(
    (origem: string) => (valor: boolean) => {
      pendencias.current.set(origem, valor);
      opcoesRef.current.alteracaoPendente([...pendencias.current.values()].some(Boolean));
    },
    [],
  );
  const pendenteLocalizacao = useRef(pendente('localizacao'));
  const pendenteTurno = useRef(pendente('turno'));
  const [localizacaoAberta, definirLocalizacaoAberta] = useState(false);
  const localizacao = usarConsentimentoTurno(
    {
      consultar: () => execucao.consentimento(),
      gravar: (entrada, chave) => execucao.gravarConsentimento(entrada, chave),
      registrar: (entrada, chave) => execucao.registrarLocalizacao(entrada, chave),
    },
    {
      acessoPerdido: (erro) => opcoesRef.current.acessoPerdido(erro),
      alteracaoPendente: pendenteLocalizacao.current,
    },
  );
  return (
    <TelaTurnoProprio
      pacienteId={pacienteId}
      nomeCaso={nomeCaso}
      servico={turno}
      opcoes={{
        acessoPerdido: (erro) => opcoesRef.current.acessoPerdido(erro),
        alteracaoPendente: pendenteTurno.current,
        ...(opcoes.acompanharRevalidacao
          ? { acompanharRevalidacao: opcoes.acompanharRevalidacao }
          : {}),
        localizacao,
        confirmarAberturaNoBotao: opcoes.confirmarAberturaNoBotao,
        turnoParaEncerrar: opcoes.turnoParaEncerrar,
        nomeDoCaso: opcoes.nomeDoCaso,
        painelLocalizacao: (
          <details
            className="meu-turno-localizacao"
            onToggle={({ currentTarget }) => {
              if (!currentTarget.open) return;
              definirLocalizacaoAberta(true);
              localizacao.iniciar();
            }}
          >
            <summary>Localização opcional</summary>
            {localizacaoAberta ? <ConsentimentoTurno controle={localizacao} /> : null}
          </details>
        ),
        ...(opcoes.diarioNoTurno && opcoes.criarServicosFicha
          ? {
              renderizarDiario: (
                atual: Turno,
                alteracaoPendente: (valor: boolean) => void,
                aoPublicar: () => Promise<unknown>,
              ) => {
                servicosFicha.current ??= opcoesRef.current.criarServicosFicha?.() ?? null;
                return servicosFicha.current ? (
                  <FichaPlantao
                    key={atual.turno_id}
                    servicos={servicosFicha.current}
                    pacienteId={pacienteId}
                    nomeCaso={nomeCaso}
                    aoPublicar={aoPublicar}
                    turno={atual}
                    acessoPerdido={opcoes.acessoPerdido}
                    alteracaoPendente={alteracaoPendente}
                  />
                ) : null;
              },
            }
          : {}),
        renderizarExecucao: (atual, alteracaoPendente, acompanharRevalidacao) => (
          <ExecucaoTurno
            pacienteId={pacienteId}
            turno={atual}
            servico={execucao}
            opcoes={{
              ...opcoes,
              nomeCaso,
              acessoPerdido: (erro) => opcoesRef.current.acessoPerdido(erro),
              alteracaoPendente,
              acompanharRevalidacao,
            }}
          />
        ),
      }}
    />
  );
}
