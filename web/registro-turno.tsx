import { useCallback, useEffect, useRef, useState } from 'react';
import {
  atividadesTurno,
  limiteDescricaoTurno,
  type RegistroTurno,
  type SalvarRegistroTurno,
  salvarRegistroTurnoSchema,
} from '../packages/contracts/src/registro-turno.js';
import { FalhaApi } from './api.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { SelecaoSimples } from './componentes/ui/selecao-simples.js';
import { Superficie } from './componentes/ui/superficie.js';
import type { ServicoTurnoHttp } from './servico-turno-http.js';
import { Formulario, marcado, valorDe } from './telas/formulario.js';

export function RegistroTurnoTela({
  pacienteId,
  turnoId,
  servico,
  aberto,
  alteracaoPendente,
  acessoPerdido,
}: {
  pacienteId: string;
  turnoId: string;
  servico: ServicoTurnoHttp;
  aberto: boolean;
  alteracaoPendente(valor: boolean): void;
  acessoPerdido(erro: unknown): void;
}) {
  const [registro, definirRegistro] = useState<RegistroTurno | null>();
  const [ocupado, definirOcupado] = useState(true);
  const [erro, definirErro] = useState('');
  const [confirmacao, definirConfirmacao] = useState('');
  const [incerto, definirIncerto] = useState(false);
  const [editado, definirEditado] = useState(false);
  const [conflito, definirConflito] = useState(false);
  const [revisaoFormulario, remontarFormulario] = useState(0);
  const tentativa = useRef<SalvarRegistroTurno | null>(null);
  const emCurso = useRef(false);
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

  const consultar = useCallback(
    async (sinal: AbortSignal) => {
      if (emCurso.current) return;
      emCurso.current = true;
      definirOcupado(true);
      definirErro('');
      definirConfirmacao('');
      try {
        const dados = await servico.consultarRegistro(pacienteId, turnoId, sinal);
        sinal.throwIfAborted();
        definirRegistro(dados);
        tentativa.current = null;
        definirIncerto(false);
        definirEditado(false);
        definirConflito(false);
        remontarFormulario((anterior) => anterior + 1);
        alteracaoPendente(false);
      } catch (falha) {
        if (!sinal.aborted && !tratarAcesso(falha))
          definirErro('Não foi possível consultar o registro do turno.');
      } finally {
        if (!sinal.aborted) {
          emCurso.current = false;
          definirOcupado(false);
        }
      }
    },
    [servico, pacienteId, turnoId, tratarAcesso, alteracaoPendente],
  );

  useEffect(() => {
    const controlador = new AbortController();
    ciclo.current = controlador;
    emCurso.current = false;
    void consultar(controlador.signal);
    return () => controlador.abort();
  }, [consultar]);

  async function salvar(formulario: HTMLFormElement) {
    const sinal = ciclo.current?.signal;
    if (!sinal || emCurso.current || !aberto || conflito || registro === undefined) return;
    const entrada =
      tentativa.current ??
      salvarRegistroTurnoSchema.safeParse({
        tipo_atividade: valorDe(formulario, 'tipo_atividade'),
        descricao: valorDe(formulario, 'descricao'),
        compartilhar_com_familia: marcado(formulario, 'compartilhar'),
        comando_id: crypto.randomUUID(),
        versao_esperada: registro?.versao ?? 0,
      }).data;
    if (!entrada) {
      definirErro('Escolha uma atividade e preencha a descrição.');
      return;
    }
    tentativa.current = entrada;
    emCurso.current = true;
    definirOcupado(true);
    definirErro('');
    definirConfirmacao('');
    definirEditado(true);
    alteracaoPendente(true);
    try {
      const salvo = await servico.salvarRegistro(pacienteId, turnoId, entrada, sinal);
      sinal.throwIfAborted();
      tentativa.current = null;
      definirIncerto(false);
      definirEditado(false);
      definirRegistro(salvo);
      alteracaoPendente(false);
      definirConfirmacao(
        salvo.compartilhar_com_familia
          ? 'Registro salvo e compartilhado com a família.'
          : 'Registro salvo.',
      );
    } catch (falha) {
      if (sinal.aborted || tratarAcesso(falha)) return;
      const divergente = falha instanceof FalhaApi && falha.codigo === 'conflito_versao';
      const resultadoIncerto = !(falha instanceof FalhaApi) || falha.codigo === 'pendencia_externa';
      if (!resultadoIncerto) tentativa.current = null;
      definirConflito(divergente);
      definirIncerto(resultadoIncerto);
      definirErro(
        divergente
          ? 'O turno ou o registro mudou. Descarte a edição local para consultar a versão atual.'
          : resultadoIncerto
            ? 'O salvamento ficou sem confirmação. Reenvie o mesmo registro para confirmar.'
            : 'Não foi possível salvar. Confira os campos e tente novamente.',
      );
    } finally {
      if (!sinal.aborted) {
        emCurso.current = false;
        definirOcupado(false);
      }
    }
  }

  const recarregar = () => {
    const sinal = ciclo.current?.signal;
    if (sinal) void consultar(sinal);
  };
  const resolverFechado = !aberto && editado;
  return (
    <Superficie>
      <h3 className="m-0 font-serifada text-secao">Registro de turno</h3>
      {registro === undefined && ocupado ? <output>Consultando o registro…</output> : null}
      {erro ? <EstadoErro titulo={erro} /> : null}
      {(registro === undefined && !ocupado) || conflito || resolverFechado ? (
        <Botao aoAtivar={recarregar} aria-disabled={ocupado}>
          {conflito || resolverFechado
            ? 'Descartar edição e consultar'
            : 'Tentar consultar novamente'}
        </Botao>
      ) : null}
      {!aberto && registro === null ? <p>Não há registro de atividade neste turno.</p> : null}
      {registro || (aberto && registro === null) ? (
        <Formulario
          key={revisaoFormulario}
          className="meu-turno-registro-form"
          aoEnviar={(formulario) => void salvar(formulario)}
          onChange={() => {
            definirEditado(true);
            alteracaoPendente(true);
            definirConfirmacao('');
          }}
        >
          <SelecaoSimples
            id="turno-tipo-atividade"
            name="tipo_atividade"
            rotulo="Tipo de atividade"
            required
            defaultValue={registro?.tipo_atividade ?? ''}
            disabled={ocupado || incerto || !aberto}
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
            defaultValue={registro?.descricao ?? ''}
            readOnly={ocupado || incerto || !aberto}
          />
          <div className="meu-turno-registro-audiencia">
            <label className="meu-turno-confirmacao">
              <input
                className="meu-turno-registro-chave"
                type="checkbox"
                name="compartilhar"
                aria-describedby={aberto ? 'turno-descricao-audiencia' : undefined}
                defaultChecked={registro?.compartilhar_com_familia ?? false}
                disabled={ocupado || incerto || !aberto}
              />
              Compartilhar com a família
            </label>
            {aberto ? (
              <p id="turno-descricao-audiencia" className="meu-turno-nota">
                Ao salvar com a chave ligada, a família vinculada verá esta descrição.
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
                aria-disabled={ocupado || incerto || conflito}
                aoAtivar={() => {
                  remontarFormulario((anterior) => anterior + 1);
                  definirEditado(false);
                  definirErro('');
                  alteracaoPendente(false);
                }}
              >
                Limpar alterações
              </Botao>
            </div>
          ) : null}
        </Formulario>
      ) : null}
      <output className="meu-turno-status">{confirmacao}</output>
    </Superficie>
  );
}
