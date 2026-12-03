import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  atividadesTurno,
  limiteDescricaoTurno,
  type RegistroTurno,
  type SalvarRegistroTurno,
  salvarRegistroTurnoSchema,
} from '../packages/contracts/src/registro-turno.js';
import { FalhaApi, resultadoIncerto } from './api.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { SelecaoSimples } from './componentes/ui/selecao-simples.js';
import { Superficie } from './componentes/ui/superficie.js';
import type { ServicoTurnoHttp } from './servico-turno-http.js';
import { Formulario } from './telas/formulario.js';

type Edicao = { tipo_atividade: string; descricao: string; compartilhar_com_familia: boolean };

export function RegistroTurnoTela({
  pacienteId,
  turnoId,
  servico,
  aberto,
  contexto,
  acompanharRevalidacao,
  revalidarTurno,
  alteracaoPendente,
  acessoPerdido,
}: {
  pacienteId: string;
  turnoId: string;
  servico: ServicoTurnoHttp;
  aberto: boolean;
  contexto: ReactNode;
  acompanharRevalidacao(revalidar: (sinal: AbortSignal) => Promise<void>): () => void;
  revalidarTurno(sinal: AbortSignal): Promise<'aberto' | 'encerrado'>;
  alteracaoPendente(valor: boolean): void;
  acessoPerdido(erro: unknown): void;
}) {
  const [registro, definirRegistro] = useState<RegistroTurno | null>();
  const [leitura, definirLeitura] = useState<'consultando' | 'confirmada' | 'falhou'>(
    'consultando',
  );
  const [ocupado, definirOcupado] = useState(false);
  const registroRef = useRef<RegistroTurno | null | undefined>(undefined);
  const [erro, definirErro] = useState('');
  const [confirmacao, definirConfirmacao] = useState('');
  const [incerto, definirIncerto] = useState(false);
  const [edicao, definirEdicao] = useState<Edicao | null>(null);
  const edicaoRef = useRef<Edicao | null>(null);
  const [conflito, definirConflito] = useState(false);
  const [turnoInconclusivo, definirTurnoInconclusivo] = useState(false);
  const tentativa = useRef<SalvarRegistroTurno | null>(null);
  const salvamento = useRef<Promise<RegistroTurno> | null>(null);
  const consultaAtiva = useRef<AbortController | null>(null);
  const ciclo = useRef<AbortController | null>(null);
  const tratarAcesso = useCallback(
    (falha: unknown) => {
      if (
        falha instanceof FalhaApi &&
        (falha.codigo === 'nao_autenticado' || falha.codigo === 'sem_permissao')
      ) {
        acessoPerdido(falha);
        return true;
      }
      return false;
    },
    [acessoPerdido],
  );

  const editar = useCallback(
    (valor: Edicao | null) => {
      edicaoRef.current = valor;
      definirEdicao(valor);
      alteracaoPendente(valor !== null);
    },
    [alteracaoPendente],
  );

  const consultar = useCallback(
    async (sinal: AbortSignal) => {
      consultaAtiva.current?.abort();
      const controlador = new AbortController();
      consultaAtiva.current = controlador;
      const vigente = AbortSignal.any([sinal, controlador.signal]);
      definirLeitura('consultando');
      try {
        if (salvamento.current) await salvamento.current.catch(() => undefined);
        vigente.throwIfAborted();
        const dados = await servico.consultarRegistro(pacienteId, turnoId, vigente);
        vigente.throwIfAborted();
        if (
          edicaoRef.current &&
          !tentativa.current &&
          registroRef.current?.versao !== dados?.versao
        )
          definirConflito(true);
        if (registroRef.current?.versao !== dados?.versao) definirConfirmacao('');
        registroRef.current = dados;
        definirRegistro(dados);
        definirLeitura('confirmada');
      } catch (falha) {
        if (vigente.aborted) return;
        definirLeitura('falhou');
        tratarAcesso(falha);
      }
    },
    [servico, pacienteId, turnoId, tratarAcesso],
  );

  useEffect(() => {
    const controlador = new AbortController();
    ciclo.current = controlador;
    void consultar(controlador.signal);
    const parar = acompanharRevalidacao((sinal) => {
      definirTurnoInconclusivo(false);
      return consultar(AbortSignal.any([sinal, controlador.signal]));
    });
    return () => {
      parar();
      controlador.abort();
    };
  }, [acompanharRevalidacao, consultar]);

  const campos = edicao ??
    registro ?? { tipo_atividade: '', descricao: '', compartilhar_com_familia: false };

  async function salvar() {
    const sinal = ciclo.current?.signal;
    if (!sinal || salvamento.current || !aberto || conflito || leitura !== 'confirmada') return;
    const entrada =
      tentativa.current ??
      salvarRegistroTurnoSchema.safeParse({
        tipo_atividade: campos.tipo_atividade,
        descricao: campos.descricao,
        compartilhar_com_familia: campos.compartilhar_com_familia,
        comando_id: crypto.randomUUID(),
        versao_esperada: registro?.versao ?? 0,
      }).data;
    if (!entrada) {
      definirErro('Escolha uma atividade e preencha a descrição.');
      return;
    }
    tentativa.current = entrada;
    definirOcupado(true);
    definirErro('');
    definirConfirmacao('');
    editar(campos);
    try {
      salvamento.current = servico.salvarRegistro(pacienteId, turnoId, entrada, sinal);
      const salvo = await salvamento.current;
      sinal.throwIfAborted();
      tentativa.current = null;
      definirIncerto(false);
      editar(null);
      registroRef.current = salvo;
      definirRegistro(salvo);
      definirConfirmacao(
        salvo.compartilhar_com_familia
          ? 'Registro salvo e compartilhado com a família.'
          : 'Registro salvo.',
      );
    } catch (falha) {
      if (sinal.aborted || tratarAcesso(falha)) return;
      const divergente = falha instanceof FalhaApi && falha.codigo === 'conflito_versao';
      const incerta = resultadoIncerto(falha);
      if (!incerta) tentativa.current = null;
      definirConflito(divergente);
      definirIncerto(incerta);
      if (divergente) {
        definirTurnoInconclusivo(true);
        try {
          const situacao = await revalidarTurno(sinal);
          sinal.throwIfAborted();
          definirTurnoInconclusivo(false);
          if (situacao === 'encerrado') {
            definirConflito(false);
            definirErro('O turno foi encerrado. Revise e descarte a edição local.');
          } else {
            await consultar(sinal);
          }
        } catch (falhaTurno) {
          if (!sinal.aborted && !tratarAcesso(falhaTurno))
            definirErro('Não foi possível confirmar o turno. Atualize para revisar sua edição.');
        }
      } else {
        definirErro(
          incerta
            ? 'O salvamento ficou sem confirmação. Reenvie o mesmo registro para confirmar.'
            : 'Não foi possível salvar. Confira os campos e tente novamente.',
        );
      }
    } finally {
      salvamento.current = null;
      if (!sinal.aborted) definirOcupado(false);
    }
  }

  const recarregar = () => {
    const sinal = ciclo.current?.signal;
    if (sinal) void consultar(sinal);
  };
  const resolverFechado = !aberto && edicao !== null;
  const descartar = () => {
    tentativa.current = null;
    editar(null);
    definirIncerto(false);
    definirConflito(false);
    definirErro('');
    definirConfirmacao('');
    recarregar();
  };
  const atualizar = (valor: Edicao) => {
    editar(valor);
    definirConfirmacao('');
  };

  return (
    <Superficie>
      <h3 className="m-0 font-serifada text-secao">Registro de turno</h3>
      {contexto}
      {leitura === 'consultando' ? <output>Consultando o registro…</output> : null}
      {leitura === 'falhou' ? (
        <EstadoErro
          titulo="Não foi possível consultar o registro do turno."
          acao={<Botao aoAtivar={recarregar}>Tentar consultar novamente</Botao>}
        />
      ) : null}
      {leitura === 'confirmada' ? (
        <>
          {erro ? <EstadoErro titulo={erro} /> : null}
          {conflito && aberto ? (
            <EstadoErro
              tom="atencao"
              titulo="Há uma versão mais recente do registro."
              texto="Sua edição continua abaixo. Confira a versão atual antes de usá-la ou descartar."
            />
          ) : null}
          {conflito && aberto && registro ? (
            <div className="meu-turno-registro-versao">
              <strong>
                Versão salva · {registro.compartilhar_com_familia ? 'Compartilhada' : 'Privada'}
              </strong>
              <p>{registro.descricao}</p>
            </div>
          ) : null}
          {conflito || resolverFechado ? (
            <div className="meu-turno-registro-acoes">
              <Botao aria-disabled={ocupado || turnoInconclusivo} aoAtivar={descartar}>
                Descartar edição e consultar
              </Botao>
              {conflito && aberto && edicao && !turnoInconclusivo ? (
                <Botao
                  aoAtivar={() => {
                    editar({ ...edicao, compartilhar_com_familia: false });
                    definirConflito(false);
                    definirErro('');
                  }}
                >
                  Revisar minha edição
                </Botao>
              ) : null}
            </div>
          ) : null}
          {!aberto && registro === null && !edicao ? (
            <p>Não há registro de atividade neste turno.</p>
          ) : null}
          {registro || edicao || aberto ? (
            <Formulario className="meu-turno-registro-form" aoEnviar={() => void salvar()}>
              <SelecaoSimples
                id="turno-tipo-atividade"
                name="tipo_atividade"
                rotulo="Tipo de atividade"
                required
                value={campos.tipo_atividade}
                disabled={ocupado || incerto || conflito || !aberto}
                onChange={({ currentTarget }) =>
                  atualizar({ ...campos, tipo_atividade: currentTarget.value })
                }
              >
                <option value="">Selecione uma atividade</option>
                {Object.entries(atividadesTurno).map(([valor, rotulo]) => (
                  <option key={valor} value={valor}>
                    {rotulo}
                  </option>
                ))}
              </SelecaoSimples>
              <AreaTexto
                id="turno-descricao"
                name="descricao"
                rotulo="Descrição"
                required
                maxLength={limiteDescricaoTurno}
                value={campos.descricao}
                readOnly={ocupado || incerto || conflito || !aberto}
                onChange={({ currentTarget }) =>
                  atualizar({
                    ...campos,
                    descricao: currentTarget.value,
                    compartilhar_com_familia: false,
                  })
                }
              />
              <div className="meu-turno-registro-audiencia">
                <label className="meu-turno-confirmacao">
                  <input
                    className="meu-turno-registro-chave"
                    type="checkbox"
                    name="compartilhar"
                    aria-describedby={aberto ? 'turno-descricao-audiencia' : undefined}
                    checked={campos.compartilhar_com_familia}
                    disabled={ocupado || incerto || conflito || !aberto}
                    onChange={({ currentTarget }) =>
                      atualizar({ ...campos, compartilhar_com_familia: currentTarget.checked })
                    }
                  />
                  Compartilhar com a família
                </label>
                {aberto ? (
                  <p id="turno-descricao-audiencia" className="meu-turno-nota">
                    {edicao && registro?.compartilhar_com_familia
                      ? 'A família vê a versão salva até você salvar esta edição.'
                      : 'Ao salvar com a chave ligada, a família vinculada verá esta descrição.'}
                  </p>
                ) : null}
              </div>
              {aberto ? (
                <div className="meu-turno-registro-acoes">
                  <Botao tipo="submit" peso="principal" salvando={ocupado} aria-disabled={conflito}>
                    {incerto ? 'Reenviar registro' : 'Salvar registro'}
                  </Botao>
                  <Botao
                    peso="discreto"
                    aria-disabled={ocupado || incerto || conflito || !edicao}
                    aoAtivar={() => {
                      editar(null);
                      definirErro('');
                    }}
                  >
                    Limpar alterações
                  </Botao>
                </div>
              ) : null}
            </Formulario>
          ) : null}
          <output className="meu-turno-status">{confirmacao}</output>
        </>
      ) : null}
    </Superficie>
  );
}
