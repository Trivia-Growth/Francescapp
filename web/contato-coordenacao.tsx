import { Phone } from 'lucide-react';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import {
  type EntradaContato,
  entradaContatoSchema,
  rotulosMeioContato,
} from '../packages/contracts/src/contato-coordenacao.js';
import {
  documentoRedeCuidadoSchema,
  type PessoaRede,
} from '../packages/contracts/src/rede-cuidado.js';
import {
  type ClienteFFCM,
  FalhaApi,
  exigeNovoAcesso,
  mensagemFalha,
  resultadoIncerto,
  semPermissao,
} from './api.js';
import { criarCicloTarefaCuidado } from './ciclo-tarefa-cuidado.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo, classesCampo, EnvelopeCampo } from './componentes/ui/campo.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { confirmarDescarte } from './confirmacao.js';
import { criarServicoDocumentoPacienteHttp } from './servico-documento-paciente-http.js';

type Identidade = { usuario_id: string; session_id: string };
export type PortasContato = {
  api: ClienteFFCM;
  identidadeAtual: () => Identidade | null;
  acessoPerdido: (erro: unknown) => void;
  sugerirResponsavel?: () => string | undefined;
  aoConfirmar: (pacienteId: string) => void;
};

function agoraLocal() {
  const agora = new Date();
  return new Date(agora.getTime() - agora.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function FormularioContato({
  pacienteId,
  portas,
  aoConcluir,
  aoCancelar,
}: {
  pacienteId: string;
  portas: PortasContato;
  aoConcluir: (aviso: string) => void;
  aoCancelar?: () => void;
}) {
  const { api, identidadeAtual, acessoPerdido, sugerirResponsavel, aoConfirmar } = portas;
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const requisicao = useRef<AbortController | null>(null);
  const tentativa = useRef<{ entrada: EntradaContato; chave: string } | null>(null);
  const [rede, definirRede] = useState<PessoaRede[]>([]);
  const [quando] = useState(agoraLocal);
  const [gerarTarefa, definirGerarTarefa] = useState(false);
  const [ocupado, definirOcupado] = useState(false);
  const [recusado, definirRecusado] = useState(false);
  const [aviso, definirAviso] = useState('');
  const [alterado, definirAlterado] = useState(false);

  useEffect(() => {
    const controle = new AbortController();
    requisicao.current = controle;
    void Promise.resolve()
      .then(() =>
        criarServicoDocumentoPacienteHttp(
          identidadeAtual,
          'rede-cuidado',
          documentoRedeCuidadoSchema,
          'pessoas',
        ).consultar(pacienteId, controle.signal),
      )
      .then(
        (dados) => {
          if (!controle.signal.aborted) definirRede(dados?.conteudo ?? []);
        },
        () => {
          /* O contato também pode ser preenchido com nome livre. */
        },
      );
    return () => controle.abort();
  }, [identidadeAtual, pacienteId]);

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const controle = requisicao.current;
    if (ocupado || recusado || !controle || controle.signal.aborted) return;
    const identidade = identidadeAtual();
    if (!identidade) return acessoPerdido(new FalhaApi('nao_autenticado', 401));

    const dados = new FormData(evento.currentTarget);
    const ler = (nome: string) => String(dados.get(nome) ?? '').trim();
    const comQuem = ler('comQuem');
    const noMapa = rede.filter((pessoa) => pessoa.nome === comQuem);
    const instante = new Date(ler('quando'));
    const dataContato = Number.isNaN(instante.getTime()) ? '' : instante.toISOString();
    const entrada = entradaContatoSchema.safeParse(
      tentativa.current?.entrada ?? {
        quando: dataContato,
        comQuem,
        pessoaRedeId: noMapa.length === 1 ? noMapa[0]?.id : undefined,
        meio: ler('meio'),
        resumo: ler('resumo'),
        duracaoMinutos: ler('duracao') ? Number(ler('duracao')) : undefined,
        proximoPasso: ler('proximoPasso') || undefined,
      },
    );
    const responsavel = ler('responsavel');
    const prazo = ler('prazo');
    if (
      !entrada.success ||
      (gerarTarefa && !tentativa.current && (!responsavel || !prazo || !entrada.data.proximoPasso))
    ) {
      definirAviso(
        'Confira a data, o meio e o resumo do contato. Para criar tarefa, informe o próximo passo, o responsável e o prazo.',
      );
      return;
    }

    const identidadeVigente = () => {
      const atual = identidadeAtual();
      return !controle.signal.aborted &&
        atual?.session_id === identidade.session_id &&
        atual.usuario_id === identidade.usuario_id
        ? atual
        : null;
    };
    const enviar = async (comando: EntradaContato, chave: string) => {
      tentativa.current = { entrada: comando, chave };
      await api.registrarContatoCoordenacao(pacienteId, comando, chave, controle.signal);
    };
    definirOcupado(true);
    definirAviso('');
    try {
      if (tentativa.current) {
        await enviar(tentativa.current.entrada, tentativa.current.chave);
      } else if (gerarTarefa && entrada.data.proximoPasso) {
        const ciclo = criarCicloTarefaCuidado({
          identidadeAtual: identidadeVigente,
          consultar: () => api.consultarBarreiraTarefa(),
          reservar: async (reserva) => (await api.reservarBarreiraTarefa(reserva)).estado,
          encerrar: async (comando) => (await api.encerrarBarreiraTarefa(comando)).estado,
          reconhecer: async (comando) => (await api.reconhecerBarreiraTarefa(comando)).estado,
          gravar: (reserva) =>
            enviar(
              {
                ...entrada.data,
                tarefa: {
                  tarefaId: reserva.tarefa_id,
                  reservaId: reserva.reserva_id,
                  geracaoReserva: reserva.epoca,
                  responsavel,
                  prazo,
                },
              },
              reserva.chave,
            ),
        });
        const anterior = await ciclo.consultar();
        if (anterior.reserva || anterior.resultado_pendente) {
          definirAviso('Confira o envio anterior em Tarefas antes de criar outra tarefa.');
          return;
        }
        await ciclo.encerrar();
        await ciclo.consultar();
        ciclo.liberar();
        await ciclo.gravar(pacienteId, crypto.randomUUID(), 0, {
          descricao: entrada.data.proximoPasso,
          responsavel,
          prazo,
          prioridade: 'media',
          estado: 'pendente',
        });
      } else {
        await enviar(entrada.data, crypto.randomUUID());
      }
      if (identidadeVigente()) {
        const tarefaConfirmada = tentativa.current?.entrada.tarefa;
        if (tarefaConfirmada) {
          try {
            const barreira = await api.consultarBarreiraTarefa();
            if (identidadeVigente() && barreira.reserva?.id === tarefaConfirmada.reservaId) {
              await api.encerrarBarreiraTarefa({
                epoca: barreira.epoca,
                reserva_id: tarefaConfirmada.reservaId,
                comando_id: crypto.randomUUID(),
              });
              const resultado = await api.consultarBarreiraTarefa();
              if (
                identidadeVigente() &&
                resultado.resultado_pendente?.tarefa_id === tarefaConfirmada.tarefaId &&
                resultado.resultado_pendente.resultado === 'confirmada'
              ) {
                await api.reconhecerBarreiraTarefa({
                  comando_id: resultado.resultado_pendente.recibo_id,
                });
              }
            }
          } catch {
            /* A tarefa já foi confirmada na gravação; Tarefas pode conferir a barreira. */
          }
        }
        if (!identidadeVigente()) return;
        const criouTarefa = Boolean(tarefaConfirmada);
        tentativa.current = null;
        form.current?.reset();
        definirAlterado(false);
        definirGerarTarefa(false);
        aoConfirmar(pacienteId);
        aoConcluir(
          criouTarefa ? 'Contato registrado e tarefa criada.' : 'Contato registrado para a equipe.',
        );
      }
    } catch (erro) {
      if (controle.signal.aborted) return;
      if (exigeNovoAcesso(erro)) acessoPerdido(erro);
      if (semPermissao(erro)) {
        definirRecusado(true);
        definirRede([]);
        definirAviso('O acesso ao caso foi recusado. Seu rascunho continua aqui para copiar.');
      } else if (tentativa.current && resultadoIncerto(erro)) {
        definirAviso('O envio ficou sem confirmação. Tente confirmar o mesmo contato.');
      } else {
        if (!tentativa.current?.entrada.tarefa) tentativa.current = null;
        definirAviso(mensagemFalha(erro));
      }
    } finally {
      if (!controle.signal.aborted) definirOcupado(false);
    }
  }

  const bloqueado = ocupado || recusado || tentativa.current !== null;
  return (
    <form
      ref={form}
      className="grid min-w-0 gap-sistema-2"
      onChange={() => definirAlterado(true)}
      onSubmit={(evento) => void salvar(evento)}
    >
      <fieldset className="min-w-0 border-0 p-0" disabled={bloqueado}>
        <div className="grid min-w-0 gap-x-sistema-3 sm:grid-cols-2">
          <Campo
            id={`${id}-quem`}
            rotulo="Com quem"
            name="comQuem"
            list={`${id}-rede`}
            maxLength={200}
            autoComplete="off"
            required
          />
          <datalist id={`${id}-rede`}>
            {rede.map(({ id, nome }) => (
              <option key={id} value={nome} />
            ))}
          </datalist>
          <EnvelopeCampo id={`${id}-meio`} rotulo="Meio">
            <select
              id={`${id}-meio`}
              name="meio"
              className={classesCampo(false, 'rounded-sistema-controle')}
              required
            >
              <option value="">Selecione o meio</option>
              {Object.entries(rotulosMeioContato).map(([chave, rotulo]) => (
                <option key={chave} value={chave}>
                  {rotulo}
                </option>
              ))}
            </select>
          </EnvelopeCampo>
        </div>
        <AreaTexto
          id={`${id}-resumo`}
          rotulo="Resumo"
          name="resumo"
          maxLength={1000}
          required
          placeholder="O que foi alinhado?"
        />
        <Campo
          id={`${id}-quando`}
          rotulo="Data e hora do contato"
          name="quando"
          tipo="datetime-local"
          defaultValue={quando}
          required
        />
        <details className="mb-sistema-3 rounded-sistema-controle border border-sistema-divisor p-sistema-3">
          <summary className="cursor-pointer font-medium">Duração e próximo passo</summary>
          <div className="mt-sistema-3">
            <Campo
              id={`${id}-duracao`}
              rotulo="Duração em minutos"
              name="duracao"
              tipo="number"
              min={1}
              max={1440}
            />
            <AreaTexto
              id={`${id}-proximo`}
              rotulo="Próximo passo"
              name="proximoPasso"
              maxLength={400}
              required={gerarTarefa}
            />
            <label className="flex min-h-alvo-toque items-center gap-sistema-2">
              <input
                type="checkbox"
                checked={gerarTarefa}
                onChange={(evento) => definirGerarTarefa(evento.target.checked)}
              />
              Criar tarefa para o próximo passo
            </label>
            {gerarTarefa ? (
              <div className="grid gap-x-sistema-3 sm:grid-cols-2">
                <Campo
                  id={`${id}-responsavel`}
                  rotulo="Responsável"
                  name="responsavel"
                  maxLength={200}
                  defaultValue={sugerirResponsavel?.() ?? 'Autor do contato'}
                  required
                />
                <Campo id={`${id}-prazo`} rotulo="Prazo" name="prazo" tipo="date" required />
              </div>
            ) : null}
          </div>
        </details>
      </fieldset>
      <p className="m-0 text-meta text-sistema-texto-secundario">
        Visível somente para a equipe do caso.
      </p>
      <output aria-live="polite" className="empty:hidden">
        {aviso}
      </output>
      <div className="flex flex-wrap items-center gap-sistema-2">
        <Botao peso="principal" tipo="submit" disabled={ocupado || recusado}>
          {ocupado ? 'Registrando…' : tentativa.current ? 'Confirmar envio' : 'Registrar contato'}
        </Botao>
        {aoCancelar ? (
          <Botao
            peso="discreto"
            disabled={ocupado}
            aoAtivar={() =>
              void (async () => {
                if (!alterado || (await confirmarDescarte('o rascunho deste contato')))
                  aoCancelar();
              })()
            }
          >
            Cancelar
          </Botao>
        ) : null}
      </div>
    </form>
  );
}

export function AcaoRegistrarContato({
  pacienteId,
  portas,
}: {
  pacienteId: string;
  portas: PortasContato;
}) {
  const [aberto, definirAberto] = useState(false);
  const [mensagem, definirMensagem] = useState('');
  return (
    <>
      <Botao peso="secundario" aoAtivar={() => definirAberto(true)}>
        <Phone size={17} aria-hidden="true" /> Registrar contato
      </Botao>
      <output className="empty:hidden">{mensagem}</output>
      {aberto ? (
        <Dialogo aberto titulo="Contato de coordenação" aoFechar={() => {}} comFechar={false}>
          <FormularioContato
            pacienteId={pacienteId}
            portas={portas}
            aoCancelar={() => definirAberto(false)}
            aoConcluir={(aviso) => {
              definirMensagem(aviso);
              definirAberto(false);
            }}
          />
        </Dialogo>
      ) : null}
    </>
  );
}
