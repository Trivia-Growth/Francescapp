import { type FormEvent, useEffect, useRef, useState } from 'react';
import { exigeNovoAcesso } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import {
  criarPedidoConviteFamiliar,
  type criarServicoConviteFamiliaHttp,
  mensagemEnvioConvite,
  mensagemFalhaConvite,
} from './servico-convite-familia-http.js';

type Servico = ReturnType<typeof criarServicoConviteFamiliaHttp>;
type Convites = Awaited<ReturnType<Servico['listar']>>;

export function TelaConvitesFamilia({
  pacienteId,
  servico,
  acessoPerdido,
}: {
  pacienteId: string;
  servico: Servico;
  acessoPerdido: (erro: unknown) => boolean;
}) {
  const [itens, definirItens] = useState<Convites | null>(null);
  const [ocupado, definirOcupado] = useState(false);
  const [aviso, definirAviso] = useState('');
  const trava = useRef(false);
  const ativa = useRef(false);
  const formulario = useRef<HTMLFormElement>(null);

  useEffect(() => {
    ativa.current = true;
    void servico.listar(pacienteId).then(
      (lista) => {
        if (ativa.current) definirItens(lista);
      },
      (erro: unknown) => {
        if (ativa.current && exigeNovoAcesso(erro)) acessoPerdido(erro);
      },
    );
    return () => {
      ativa.current = false;
    };
  }, [pacienteId, servico, acessoPerdido]);

  async function executar(operacao: () => Promise<string>) {
    if (trava.current) return;
    trava.current = true;
    definirOcupado(true);
    definirAviso('Aguardando confirmação…');
    try {
      const mensagem = await operacao();
      if (!ativa.current) return;
      definirAviso(mensagem);
      try {
        const atualizados = await servico.listar(pacienteId);
        if (ativa.current) definirItens(atualizados);
      } catch (erro) {
        if (ativa.current && !acessoPerdido(erro))
          definirAviso(`${mensagem} Reabra Acesso da família para atualizar a lista.`);
      }
    } catch (erro) {
      if (ativa.current && !acessoPerdido(erro))
        definirAviso('Operação sem confirmação. Reabra Acesso da família e confira a situação.');
    } finally {
      trava.current = false;
      if (ativa.current) definirOcupado(false);
    }
  }

  function autorizar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = new FormData(evento.currentTarget);
    if (dados.get('autorizar') !== 'on') return;
    const pedido = criarPedidoConviteFamiliar(String(dados.get('email')), pacienteId);
    void executar(async () => {
      const resultado = await servico.autorizar(pedido).catch((erro: unknown) => {
        if (exigeNovoAcesso(erro)) throw erro;
        return mensagemFalhaConvite(erro);
      });
      if (typeof resultado === 'string') return resultado;
      formulario.current?.reset();
      return mensagemEnvioConvite(resultado.envio);
    });
  }

  if (!itens) return null;
  return (
    <section className="grid gap-sistema-3" aria-labelledby="convites-familia-titulo">
      <h3 id="convites-familia-titulo">Convites da família</h3>
      <form ref={formulario} onSubmit={autorizar} className="grid gap-sistema-2">
        <fieldset disabled={ocupado} className="grid gap-sistema-2">
          <label className="grid gap-sistema-1">
            E-mail do responsável
            <input name="email" type="email" required maxLength={254} autoComplete="off" />
          </label>
          <label>
            <input name="autorizar" type="checkbox" required /> Autorizar este responsável a
            acompanhar o caso
          </label>
          <div>
            <Botao tipo="submit">Autorizar e enviar convite</Botao>
          </div>
        </fieldset>
      </form>
      <output>{aviso}</output>
      {itens.length > 0 && (
        <ul className="grid gap-sistema-3">
          {itens.map((item) => {
            const acesso = item.acesso_preautorizado_id;
            const encerrado = item.acesso_revogado_em !== null;
            return (
              <li
                key={item.convite_id}
                className="grid gap-sistema-1 border-t border-sistema-divisor py-sistema-2"
              >
                <p className="m-0 wrap-anywhere">{item.email}</p>
                <p className="m-0 text-meta text-sistema-texto-secundario">
                  {encerrado
                    ? 'Acesso encerrado'
                    : item.estado === 'ativado'
                      ? 'Convite aceito'
                      : item.envio_em_andamento
                        ? 'Envio sem confirmação'
                        : item.estado === 'enviado'
                          ? 'Convite enviado'
                          : 'Convite não enviado'}
                </p>
                {!encerrado && acesso && (
                  <>
                    {item.estado !== 'ativado' && (
                      <div>
                        <Botao
                          disabled={ocupado || !item.reenvio_disponivel}
                          peso="discreto"
                          aoAtivar={() => {
                            const tentativa = crypto.randomUUID();
                            void executar(async () =>
                              mensagemEnvioConvite(
                                (await servico.reenviar(item.convite_id, tentativa)).envio,
                              ),
                            );
                          }}
                        >
                          Reenviar convite
                        </Botao>
                      </div>
                    )}
                    <form
                      onSubmit={(evento) => {
                        evento.preventDefault();
                        const dados = new FormData(evento.currentTarget);
                        const motivo = String(dados.get('motivo')).trim();
                        if (!motivo) return;
                        const chave = crypto.randomUUID();
                        void executar(async () => {
                          await servico.cancelar(
                            { convite_id: item.convite_id, acesso_id: acesso, motivo },
                            chave,
                          );
                          return item.estado === 'ativado'
                            ? 'Acesso encerrado.'
                            : 'Convite cancelado.';
                        });
                      }}
                      className="grid gap-sistema-1"
                    >
                      <label className="grid gap-sistema-1">
                        Motivo
                        <input name="motivo" required maxLength={500} disabled={ocupado} />
                      </label>
                      <div>
                        <Botao tipo="submit" peso="discreto" disabled={ocupado}>
                          {item.estado === 'ativado'
                            ? 'Revogar acesso do convite'
                            : 'Cancelar convite'}
                        </Botao>
                      </div>
                    </form>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
